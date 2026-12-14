// API da versão online (Vercel + Postgres + login com Google da vitrine fabio-araujo).
//
// Mesmas regras do servidor local, mas por pessoa:
//   - conflito de revisão (409) quando outra aba/aparelho salvou antes;
//   - nunca troca um estado com dados por um vazio (422);
//   - foto de antes (estados_historico) sempre que algo diminui e uma por dia;
// mais o que só existe online: quem entra (acessos) e o painel do admin.
import { medir, perda, total } from '../lib/medir.js';
import { banco, transacao } from './banco.js';
import { usuarioDoPedido } from './verificar-login.mjs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { hashChave, gerarChavePc } from './chaves.js';
import { aplicarShape, lerPedido, segredoConfere } from './shape.js';
import { atualizarResumo, rotaDisputa, ErroDisputa } from './disputa.js';
import { buscarNoHevy, ErroHevy } from '../lib/hevy.js';
import { criarClaude } from '../lib/claude.js';
import { lerFotoNova, idDaRota, ErroFoto, LIMITE_PEDIDO, MAX_FOTOS_POR_CONTA } from '../lib/fotos.js';

export const ADMINS = new Set(
  (process.env.OFENSIVA_ADMINS || 'araujo.fabio@usp.br').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
);
const HISTORICO_MANTIDO = 120;

// O Claudinho com a Claude de verdade só nas contas liberadas (OFENSIVA_CLAUDINHO_IA, separadas por
// vírgula; padrão: os admins), pra a chave (ANTHROPIC_API_KEY, na Vercel) não pagar a conversa de todo
// visitante. Os outros seguem com as frases prontas.
const COM_IA = process.env.OFENSIVA_CLAUDINHO_IA
  ? new Set(process.env.OFENSIVA_CLAUDINHO_IA.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))
  : ADMINS;
const MODELO = process.env.CLAUDE_MODELO || 'claude-opus-5-5';
const claude = criarClaude({ obterChave: () => process.env.ANTHROPIC_API_KEY || '', modelo: MODELO });
export const temIA = (conta) => !!process.env.ANTHROPIC_API_KEY && COM_IA.has(String(conta ?? '').toLowerCase());

// ---------- http ----------

function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(obj));
}

/** JSON grande (o mapa do HSK) vai comprimido quando o navegador aceita. */
function jsonGrande(req, res, obj) {
  const corpo = JSON.stringify(obj);
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  if (corpo.length > 4096 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    res.setHeader('content-encoding', 'gzip');
    return res.end(gzipSync(corpo));
  }
  res.end(corpo);
}

/** Corpo JSON, aceitando gzip (o PC manda o mapa do HSK comprimido). */
function lerCorpo(req, limite = 8 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    let tam = 0;
    const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > limite) {
        falha(new Error('grande-demais'));
        req.destroy();
      } else partes.push(c);
    });
    req.on('end', () => {
      try {
        let buf = Buffer.concat(partes);
        if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf, { maxOutputLength: 32 * 1024 * 1024 });
        ok(JSON.parse(buf.toString('utf8') || '{}'));
      } catch {
        falha(new Error('json-invalido'));
      }
    });
    req.on('error', falha);
  });
}

/** O token tem que ter sido emitido pra ESTE endereço (aud = origem da página). */
function origemDoPedido(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${host}`;
}

// ---------- pessoas ----------

/**
 * Acha (ou cria) a pessoa do token. Procura pelo `sub` do Google; se não
 * achar, liga pelo e-mail — é assim que um estado importado antes do primeiro
 * login (ex.: a ofensiva do Fabio, que veio do PC) encontra o dono.
 */
export async function pessoaDoToken(c, t) {
  const porSub = await c.query('SELECT * FROM usuarios WHERE sub = $1', [t.sub]);
  if (porSub.rows[0]) {
    const u = porSub.rows[0];
    if (u.email !== t.email || u.nome !== t.nome || u.foto !== t.foto) {
      await c.query('UPDATE usuarios SET email = $2, nome = $3, foto = $4 WHERE id = $1', [u.id, t.email, t.nome, t.foto]);
    }
    return { ...u, email: t.email, nome: t.nome, foto: t.foto };
  }
  const r = await c.query(
    `INSERT INTO usuarios (sub, email, nome, foto, primeiro_login) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE SET sub = EXCLUDED.sub, nome = EXCLUDED.nome, foto = EXCLUDED.foto,
       primeiro_login = COALESCE(usuarios.primeiro_login, now())
     RETURNING *`,
    [t.sub, t.email, t.nome, t.foto],
  );
  return r.rows[0];
}

async function autenticar(req, res) {
  try {
    return await usuarioDoPedido(req.headers.authorization, origemDoPedido(req));
  } catch {
    json(res, 401, { erro: 'entrar', mensagem: 'Entre com o Google pra ver a sua ofensiva.' });
    return null;
  }
}

// ---------- acessos ----------

function resumoDoNavegador(ua = '') {
  const navegador = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'outro';
  const sistema = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'outro';
  const dispositivo = /Mobi|Android|iPhone/.test(ua) ? 'celular' : /iPad|Tablet/.test(ua) ? 'tablet' : 'computador';
  return { navegador: `${navegador} · ${sistema}`, dispositivo };
}

const cabecalho = (req, k) => {
  const v = req.headers[k];
  try {
    return v ? decodeURIComponent(String(v)) : null;
  } catch {
    return String(v);
  }
};

/** Uma linha por visita: como entrou (Google agora, sessão da vitrine ou já estava), de onde, em quê. */
async function registrarAcesso(c, usuario, req, como) {
  const { navegador, dispositivo } = resumoDoNavegador(req.headers['user-agent']);
  await c.query(
    `INSERT INTO acessos (usuario_id, como, pais, regiao, cidade, navegador, dispositivo) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [usuario.id, como, cabecalho(req, 'x-vercel-ip-country'), cabecalho(req, 'x-vercel-ip-country-region'), cabecalho(req, 'x-vercel-ip-city'), navegador, dispositivo],
  );
  await c.query('UPDATE usuarios SET ultimo_acesso = now() WHERE id = $1', [usuario.id]);
}

// ---------- estado ----------

async function guardarHistorico(c, usuarioId, rev, estado, motivo) {
  await c.query('INSERT INTO estados_historico (usuario_id, rev, estado, motivo) VALUES ($1, $2, $3, $4)', [usuarioId, rev, estado, motivo]);
  await c.query(
    `DELETE FROM estados_historico WHERE usuario_id = $1 AND id NOT IN
       (SELECT id FROM estados_historico WHERE usuario_id = $1 ORDER BY em DESC LIMIT ${HISTORICO_MANTIDO})`,
    [usuarioId],
  );
}

export async function salvarEstado(c, usuario, revCliente, estado, forcar) {
  const atual = (await c.query('SELECT rev, estado FROM estados WHERE usuario_id = $1 FOR UPDATE', [usuario.id])).rows[0] ?? { rev: 0, estado: null };
  if (!forcar && typeof revCliente === 'number' && revCliente !== atual.rev) return { conflito: true, ...atual };
  const a = medir(atual.estado), n = medir(estado);
  if (!forcar && total(n) === 0 && total(a) > 0) {
    return { recusado: true, motivo: 'o app tentou gravar um estado vazio por cima dos seus dados; nada foi alterado' };
  }
  if (atual.estado) {
    const ultimo = (await c.query("SELECT em FROM estados_historico WHERE usuario_id = $1 AND motivo = 'diario' ORDER BY em DESC LIMIT 1", [usuario.id])).rows[0];
    if (!ultimo || Date.now() - new Date(ultimo.em).getTime() > 20 * 3600_000) await guardarHistorico(c, usuario.id, atual.rev, atual.estado, 'diario');
    if (perda(a, n) > 0) await guardarHistorico(c, usuario.id, atual.rev, atual.estado, 'antes de diminuir');
  }
  const rev = atual.rev + 1;
  await c.query(
    `INSERT INTO estados (usuario_id, rev, estado, atualizado_em) VALUES ($1, $2, $3, now())
     ON CONFLICT (usuario_id) DO UPDATE SET rev = EXCLUDED.rev, estado = EXCLUDED.estado, atualizado_em = now()`,
    [usuario.id, rev, estado],
  );
  // o resumo que os amigos veem na Disputa acompanha cada gravação; se falhar, o estado já está salvo
  await c.query('SAVEPOINT resumo');
  try {
    await atualizarResumo(c, usuario.id, estado);
    await c.query('RELEASE SAVEPOINT resumo');
  } catch (e) {
    console.error('[ofensiva/nuvem] resumo', e?.message);
    await c.query('ROLLBACK TO SAVEPOINT resumo');
  }
  return { conflito: false, rev };
}

// ---------- mapa do HSK (enviado pelo PC) ----------

/** Confere o formato do mapa que o PC mandou (e corta o que não for esperado). */
function mapaValido(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.niveis) || m.niveis.length > 20) return null;
  let palavras = 0;
  const niveis = m.niveis.map((n) => {
    if (!n || !Array.isArray(n.palavras)) throw new Error('nível sem palavras');
    palavras += n.palavras.length;
    const ps = n.palavras.map((p) => [String(p?.[0] ?? '').slice(0, 40), String(p?.[1] ?? '').slice(0, 60), ['m', 'a', 'n'].includes(p?.[2]) ? p[2] : 'n', String(p?.[3] ?? '').slice(0, 80)]);
    return { nivel: String(n.nivel).slice(0, 12), total: ps.length, estudadas: ps.filter((p) => p[2] !== 'n').length, maduras: ps.filter((p) => p[2] === 'm').length, palavras: ps };
  });
  if (palavras > 40_000) return null;
  const novasPorDia = {};
  for (const [d, n] of Object.entries(m.novasPorDia || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(n)) novasPorDia[d] = Math.max(0, Math.round(n));
  return { geradoEm: Number(m.geradoEm) || Date.now(), ultimaRevisao: Number(m.ultimaRevisao) || null, niveis, novasPorDia };
}

/** POST /api/hsk/enviar com "Authorization: Bearer ofk_…" (a chave do PC, não o login do Google). */
async function receberMapaDoPc(req, res) {
  const chave = /^Bearer\s+(ofk_[\w-]+)$/.exec(req.headers.authorization || '')?.[1];
  if (!chave) return json(res, 401, { erro: 'chave do PC ausente' });
  const p = await banco();
  const dono = (await p.query('SELECT usuario_id FROM chaves_pc WHERE hash = $1', [hashChave(chave)])).rows[0];
  if (!dono) return json(res, 401, { erro: 'chave do PC inválida (gere outra nos Ajustes do app online)' });
  const corpo = await lerCorpo(req, 8 * 1024 * 1024);
  let mapa;
  try { mapa = mapaValido(corpo.mapa); } catch { mapa = null; }
  if (!mapa) return json(res, 400, { erro: 'mapa inválido' });
  const r = await p.query(
    `INSERT INTO hsk_mapas (usuario_id, mapa, enviado_em) VALUES ($1, $2, now())
     ON CONFLICT (usuario_id) DO UPDATE SET mapa = EXCLUDED.mapa, enviado_em = now() RETURNING enviado_em`,
    [dono.usuario_id, mapa],
  );
  await p.query('UPDATE chaves_pc SET usado_em = now() WHERE usuario_id = $1', [dono.usuario_id]);
  return json(res, 200, { ok: true, enviadoEm: r.rows[0].enviado_em });
}

// ---------- Shape (o app da dieta) ----------

/**
 * POST /api/integracao/shape, de servidor pra servidor, com
 * "Authorization: Bearer <OFENSIVA_SHAPE_SEGREDO>" (o mesmo segredo nos dois apps).
 * Corpo: { email, dia, em, kcal, ml, passos, andares, treino: { feito, nomes } } — os totais do dia.
 */
async function receberDoShape(req, res) {
  const esperado = process.env.OFENSIVA_SHAPE_SEGREDO;
  if (!esperado) return json(res, 503, { erro: 'integracao-desligada' });
  const recebido = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '')?.[1];
  if (!segredoConfere(recebido, esperado)) return json(res, 401, { erro: 'segredo' });
  const pedido = lerPedido(await lerCorpo(req, 16 * 1024));
  if (!pedido) return json(res, 400, { erro: 'pedido inválido' });

  const r = await transacao(async (c) => {
    const u = (await c.query('SELECT * FROM usuarios WHERE lower(email) = $1', [pedido.email])).rows[0];
    if (!u) return { status: 404, corpo: { erro: 'sem-conta', mensagem: 'Essa pessoa ainda não entrou na Ofensiva.' } };
    const atual = (await c.query('SELECT rev, estado FROM estados WHERE usuario_id = $1 FOR UPDATE', [u.id])).rows[0];
    if (!atual?.estado) return { status: 200, corpo: { ok: true, mudou: false, habitos: [], motivo: 'sem-habitos' } };
    const ultimo = (await c.query('SELECT dados FROM integracao_shape WHERE usuario_id = $1 AND dia = $2', [u.id, pedido.dia])).rows[0]?.dados ?? null;
    // dois envios do mesmo dia podem chegar fora de ordem: o mais velho não desfaz o mais novo
    if (ultimo && Number(ultimo.em) > pedido.em) return { status: 200, corpo: { ok: true, mudou: false, habitos: [], motivo: 'antigo' } };

    const { mudou, habitos } = aplicarShape(atual.estado, pedido.dia, pedido.totais, ultimo);
    let rev = atual.rev;
    if (mudou) {
      const s = await salvarEstado(c, u, atual.rev, atual.estado, false);
      if (s.recusado || s.conflito) return { status: 409, corpo: { erro: 'conflito' } };
      rev = s.rev;
    }
    await c.query(
      `INSERT INTO integracao_shape (usuario_id, dia, dados, em) VALUES ($1, $2, $3, now())
       ON CONFLICT (usuario_id, dia) DO UPDATE SET dados = EXCLUDED.dados, em = now()`,
      [u.id, pedido.dia, { ...pedido.totais, em: pedido.em }],
    );
    // só os últimos meses interessam pra saber "o que o Shape mandou da última vez"
    const corte = new Date(Date.parse(`${pedido.dia}T12:00:00Z`) - 120 * 86_400_000).toISOString().slice(0, 10);
    await c.query('DELETE FROM integracao_shape WHERE usuario_id = $1 AND dia < $2', [u.id, corte]);
    return { status: 200, corpo: { ok: true, mudou, rev, habitos } };
  });
  return json(res, r.status, r.corpo);
}

// ---------- admin ----------

async function painelAdmin(p) {
  const pessoas = (
    await p.query(`
      SELECT u.id, u.email, u.nome, u.foto, u.criado_em, u.primeiro_login, u.ultimo_acesso,
             (SELECT count(*) FROM acessos a WHERE a.usuario_id = u.id) AS acessos,
             e.atualizado_em AS ultima_gravacao, e.rev, e.estado
      FROM usuarios u LEFT JOIN estados e ON e.usuario_id = u.id
      ORDER BY u.ultimo_acesso DESC NULLS LAST`)
  ).rows.map(({ estado, ...u }) => ({ ...u, resumo: medir(estado), diasRegistrados: Object.keys(estado?.dias || {}).length }));
  const acessos = (
    await p.query(`
      SELECT a.em, a.como, a.pais, a.regiao, a.cidade, a.navegador, a.dispositivo, u.email, u.nome
      FROM acessos a JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.em DESC LIMIT 300`)
  ).rows;
  const porDia = (
    await p.query(`
      SELECT to_char(date_trunc('day', em AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS dia,
             count(*) AS acessos, count(DISTINCT usuario_id) AS pessoas
      FROM acessos WHERE em > now() - interval '30 days' GROUP BY 1 ORDER BY 1`)
  ).rows;
  const como = (await p.query('SELECT como, count(*) AS n FROM acessos GROUP BY como ORDER BY n DESC')).rows;
  return { pessoas, acessos, porDia, como };
}

// ---------- fotos do corpo ----------

/** Lista, envia, mostra e apaga as fotos da própria conta. Foto de outra conta = 404. */
async function rotaFotos(req, res, rota, t) {
  try {
    const p = await banco();
    const dono = (n) => `SELECT id FROM usuarios WHERE sub = $${n}`; // a conta do token ($n = t.sub)
    if (rota === '/api/fotos' && req.method === 'GET') {
      const r = await p.query(`SELECT id, dia, criado_em, octet_length(dados) AS tam FROM fotos WHERE usuario_id = (${dono(1)}) ORDER BY dia DESC, criado_em DESC`, [t.sub]);
      return json(res, 200, { fotos: r.rows.map((x) => ({ id: x.id, dia: x.dia, criadaEm: x.criado_em, tam: x.tam })) });
    }
    if (rota === '/api/fotos' && req.method === 'POST') {
      const f = lerFotoNova(await lerCorpo(req, LIMITE_PEDIDO).catch(() => { throw new ErroFoto(413, 'foto grande demais'); }));
      const id = await transacao(async (c) => {
        const u = await pessoaDoToken(c, t);
        const n = (await c.query('SELECT count(*) AS n FROM fotos WHERE usuario_id = $1', [u.id])).rows[0].n;
        if (n >= MAX_FOTOS_POR_CONTA) throw new ErroFoto(422, `Limite de ${MAX_FOTOS_POR_CONTA} fotos: apague alguma antes.`);
        await c.query('INSERT INTO fotos (id, usuario_id, dia, tipo, dados, tipo_mini, mini) VALUES ($1, $2, $3, $4, $5, $6, $7)', [f.id, u.id, f.dia, f.tipo, f.dados, f.tipoMini, f.mini]);
        return f.id;
      });
      return json(res, 200, { id, dia: f.dia });
    }
    const id = idDaRota(rota);
    if (!id) return json(res, 404, { erro: 'foto não encontrada' });
    if (req.method === 'GET') {
      const mini = new URL(req.url, 'http://x').searchParams.has('mini');
      const r = (await p.query(`SELECT ${mini ? 'tipo_mini AS tipo, mini AS dados' : 'tipo, dados'} FROM fotos WHERE id = $1 AND usuario_id = (${dono(2)})`, [id, t.sub])).rows[0];
      if (!r) return json(res, 404, { erro: 'foto não encontrada' });
      res.statusCode = 200;
      res.setHeader('content-type', r.tipo);
      res.setHeader('cache-control', 'private, max-age=86400');
      return res.end(r.dados);
    }
    if (req.method === 'DELETE') {
      await p.query(`DELETE FROM fotos WHERE id = $1 AND usuario_id = (${dono(2)})`, [id, t.sub]);
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { erro: 'método não aceito' });
  } catch (e) {
    if (e instanceof ErroFoto) return json(res, e.status, { erro: e.message });
    throw e;
  }
}

// ---------- rotas ----------

export async function tratar(req, res) {
  const rota = new URL(req.url, 'http://x').pathname;
  try {
    if (rota === '/api/saude') {
      await banco();
      return json(res, 200, { ok: true });
    }
    if (rota === '/api/chave') return json(res, 403, { erro: 'Na versão online a chave da Claude fica no servidor.' });

    if (rota === '/api/hsk/enviar' && req.method === 'POST') return await receberMapaDoPc(req, res);
    if (rota === '/api/integracao/shape' && req.method === 'POST') return await receberDoShape(req, res);

    const t = await autenticar(req, res);
    if (!t) return;

    if ((rota === '/api/claudinho' || rota === '/api/horoscopo') && req.method === 'POST') {
      // só nas contas liberadas; nas outras o app usa as frases prontas (sem custo de API por visitante)
      if (!temIA(t.email)) return json(res, 200, { erro: 'sem-chave' });
      const corpo = await lerCorpo(req, 256 * 1024);
      return json(res, 200, rota === '/api/claudinho' ? await claude.falarComClaudinho(corpo) : await claude.escreverHoroscopo(corpo));
    }

    if (rota === '/api/hsk' && req.method === 'GET') {
      const p = await banco();
      const u = await transacao((c) => pessoaDoToken(c, t));
      const m = (await p.query('SELECT mapa, enviado_em FROM hsk_mapas WHERE usuario_id = $1', [u.id])).rows[0];
      const ch = (await p.query('SELECT criado_em, usado_em FROM chaves_pc WHERE usuario_id = $1', [u.id])).rows[0];
      return jsonGrande(req, res, {
        configurado: !!m,
        mapa: m?.mapa ?? null,
        enviadoEm: m?.enviado_em ?? null,
        chavePc: ch ? { criadaEm: ch.criado_em, usadaEm: ch.usado_em } : null,
      });
    }
    if (rota === '/api/hsk/chave' && req.method === 'POST') {
      const chave = await transacao(async (c) => gerarChavePc(c, (await pessoaDoToken(c, t)).id));
      return json(res, 200, { chave });
    }
    if (rota === '/api/hsk/chave' && req.method === 'DELETE') {
      await transacao(async (c) => c.query('DELETE FROM chaves_pc WHERE usuario_id = $1', [(await pessoaDoToken(c, t)).id]));
      return json(res, 200, { ok: true });
    }

    if (rota === '/api/estado/rev' && req.method === 'GET') {
      // pergunta barata do tempo real: o Shape ou outro aparelho gravou desde a última vez?
      const p = await banco();
      const e = (await p.query('SELECT e.rev FROM estados e JOIN usuarios u ON u.id = e.usuario_id WHERE u.sub = $1', [t.sub])).rows[0];
      return json(res, 200, { rev: e?.rev ?? 0 });
    }

    if (rota === '/api/estado' && req.method === 'GET') {
      const p = await banco();
      const u = await transacao((c) => pessoaDoToken(c, t));
      const e = (await p.query('SELECT rev, estado FROM estados WHERE usuario_id = $1', [u.id])).rows[0];
      return json(res, 200, {
        rev: e?.rev ?? 0,
        estado: e?.estado ?? null,
        claude: { configurada: temIA(u.email), modelo: temIA(u.email) ? MODELO : '' },
        conta: { email: u.email, nome: u.nome, foto: u.foto, admin: ADMINS.has(u.email) },
      });
    }

    if (rota === '/api/estado' && (req.method === 'PUT' || req.method === 'POST')) {
      const corpo = await lerCorpo(req);
      if (!corpo.estado || typeof corpo.estado !== 'object') return json(res, 400, { erro: 'estado ausente' });
      const r = await transacao(async (c) => salvarEstado(c, await pessoaDoToken(c, t), corpo.rev, corpo.estado, !!corpo.forcar));
      if (r.recusado) return json(res, 422, { erro: r.motivo });
      if (r.conflito) return json(res, 409, { rev: r.rev, estado: r.estado });
      return json(res, 200, { rev: r.rev });
    }

    if (rota === '/api/entrada' && req.method === 'POST') {
      const { acabouDeEntrar } = await lerCorpo(req, 4096).catch(() => ({}));
      await transacao(async (c) => registrarAcesso(c, await pessoaDoToken(c, t), req, acabouDeEntrar ? (t.amr === 'sessao' ? 'sessão da vitrine' : 'Google') : 'já estava logado'));
      return json(res, 200, { ok: true });
    }

    if (rota === '/api/hevy' && req.method === 'POST') {
      // só pra quem entrou (a ponte não fica aberta pro mundo); a chave não é guardada
      try {
        return json(res, 200, await buscarNoHevy(req.headers['x-hevy-chave']));
      } catch (e) {
        if (e instanceof ErroHevy) return json(res, e.status, { erro: e.message });
        throw e;
      }
    }

    if (rota === '/api/disputa' || rota.startsWith('/api/disputa/')) {
      const corpo = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await lerCorpo(req, 16 * 1024).catch(() => ({})) : null;
      try {
        const r = await transacao(async (c) => rotaDisputa(c, req.method, rota, new URL(req.url, 'http://x'), (await pessoaDoToken(c, t)).id, corpo));
        return json(res, r.status, r.corpo);
      } catch (e) {
        if (e instanceof ErroDisputa) return json(res, e.status, { erro: e.message });
        throw e;
      }
    }

    if (rota === '/api/fotos' || rota.startsWith('/api/fotos/')) return await rotaFotos(req, res, rota, t);

    if (rota === '/api/admin' && req.method === 'GET') {
      if (!ADMINS.has(String(t.email).toLowerCase())) return json(res, 403, { erro: 'Só o admin vê isso.' });
      return json(res, 200, await painelAdmin(await banco()));
    }

    return json(res, 404, { erro: 'rota desconhecida' });
  } catch (e) {
    console.error('[ofensiva/nuvem]', e?.name, e?.message);
    return json(res, 500, { erro: 'erro no servidor' });
  }
}
