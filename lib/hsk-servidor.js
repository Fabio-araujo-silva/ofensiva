// Mapa do HSK do lado do PC: lê o Anki (lib/anki-hsk.js), guarda a última leitura em
// dados/hsk-mapa.json e, se configurado, envia pra sua conta no app online.
// Usado pelo servidor local (server.js) e pela leitura diária (scripts/hsk-diario.mjs).
//
// .env:
//   OFENSIVA_ANKI=…/collection.anki2         coleção do seu perfil do Anki
//   OFENSIVA_ANKI_TAG=HSK3.0::                prefixo da etiqueta de nível (padrão)
//   OFENSIVA_NUVEM_URL=https://…vercel.app    app online (opcional)
//   OFENSIVA_NUVEM_TOKEN=ofk_…                chave do PC, gerada nos Ajustes do app online
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { lerMapaHsk, assinaturaColecao } from './anki-hsk.js';

const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function gravarAtomico(arq, conteudo) {
  await fs.mkdir(path.dirname(arq), { recursive: true });
  const tmp = `${arq}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, conteudo, 'utf8');
  for (let i = 0; ; i++) {
    try { await fs.rename(tmp, arq); return; } catch (e) {
      if (i >= 4 || (e.code !== 'EPERM' && e.code !== 'EBUSY')) { await fs.rm(tmp, { force: true }); throw e; }
      await new Promise((r) => setTimeout(r, 60 * (i + 1)));
    }
  }
}

/** Configuração a partir do ambiente (null se o Anki não estiver configurado). */
export function configHsk(env, pastaDados) {
  if (!env.OFENSIVA_ANKI) return null;
  const url = (env.OFENSIVA_NUVEM_URL || '').replace(/\/+$/, '');
  return {
    anki: path.resolve(env.OFENSIVA_ANKI),
    prefixo: env.OFENSIVA_ANKI_TAG || 'HSK3.0::',
    cache: path.join(pastaDados, 'hsk-mapa.json'),
    nuvem: url && env.OFENSIVA_NUVEM_TOKEN ? { url, token: env.OFENSIVA_NUVEM_TOKEN } : null,
  };
}

export function criarHsk(cfg, log = console) {
  const st = { mapa: null, assinatura: null, dia: null, erro: null, enviado: null, enviadoEm: null, erroEnvio: null };
  let lendo = null;

  const gravarCache = () => gravarAtomico(cfg.cache, JSON.stringify({
    assinatura: st.assinatura, dia: st.dia, enviado: st.enviado, enviadoEm: st.enviadoEm, mapa: st.mapa,
  }));

  async function carregarCache() {
    try {
      const c = JSON.parse(await fs.readFile(cfg.cache, 'utf8'));
      if (c?.mapa) Object.assign(st, { mapa: c.mapa, assinatura: c.assinatura, dia: c.dia, enviado: c.enviado ?? null, enviadoEm: c.enviadoEm ?? null });
    } catch { /* primeira vez */ }
  }

  /** Manda a leitura atual pro app online (só se ainda não mandou esta). */
  async function enviar(forcar) {
    if (!cfg.nuvem || !st.mapa) return;
    const marca = `${st.assinatura}|${st.dia}`;
    if (!forcar && st.enviado === marca) return;
    const r = await fetch(`${cfg.nuvem.url}/api/hsk/enviar`, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.nuvem.token}`, 'content-type': 'application/json' },
      body: gzipSync(JSON.stringify({ mapa: st.mapa })), // o servidor online reconhece o gzip pelo conteúdo
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`o app online recusou (${r.status}): ${(await r.text()).slice(0, 160)}`);
    Object.assign(st, { enviado: marca, enviadoEm: Date.now(), erroEnvio: null });
    await gravarCache();
  }

  /** Relê o Anki se a coleção mudou ou o dia virou (ou sempre, com forcar) e envia pra nuvem. */
  function atualizar(forcar = false) {
    lendo ??= (async () => {
      try {
        const assinatura = await assinaturaColecao(cfg.anki);
        const dia = hojeLocal();
        if (forcar || !st.mapa || st.assinatura !== assinatura || st.dia !== dia) {
          const mapa = await lerMapaHsk(cfg.anki, cfg.prefixo);
          Object.assign(st, { mapa, assinatura, dia, erro: null });
          await gravarCache();
        }
      } catch (e) {
        st.erro = e.message;
        log.error('[hsk]', e.message);
      }
      try {
        await enviar(forcar);
      } catch (e) {
        st.erroEnvio = e.message;
        log.error('[hsk → app online]', e.message);
      }
    })().finally(() => { lendo = null; });
    return lendo;
  }

  /** O que o navegador recebe. */
  const resposta = () => ({
    configurado: true,
    erro: st.erro,
    mapa: st.mapa,
    nuvem: cfg.nuvem ? { enviadoEm: st.enviadoEm, erro: st.erroEnvio } : null,
  });

  return { carregarCache, atualizar, resposta, estado: st };
}
