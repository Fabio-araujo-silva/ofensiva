// Mapa do HSK: lê a coleção do Anki e diz, palavra por palavra, o que já foi estudado.
// Só LÊ, e numa cópia: copia collection.anki2 (+ o -wal, se o Anki estiver aberto) pra uma pasta
// temporária e abre a cópia como somente leitura. Nunca toca na coleção de verdade.
//
// Cada nota com uma etiqueta `<prefixo><nível>` (ex.: HSK3.0::1, HSK3.0::7-9) vira uma palavra.
// Estado da palavra (pelo cartão mais adiantado da nota):
//   n = nova (nunca vista) · a = aprendendo (intervalo < 21 dias) · m = madura (intervalo ≥ 21 dias)
// Precisa do node:sqlite (Node 22.5+).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MADURA = 21; // dias de intervalo: o "sei mesmo" do Anki
const CJK = /[㐀-鿿]/;
const semHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\[sound:[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

/** ordem dos níveis: 1, 2, … 6, 7-9 (pelo primeiro número; texto no fim) */
const chaveNivel = (n) => { const m = /^\d+/.exec(n); return m ? Number(m[0]) : 1e9; };

/** Data local (YYYY-MM-DD) de um instante em ms, com o dia do Anki virando às `virada` horas. */
function diaLocal(ms, virada = 4) {
  const d = new Date(ms - virada * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Assinatura da coleção (tamanho + data dos arquivos): muda quando o Anki grava algo. */
export async function assinaturaColecao(arq) {
  const partes = [];
  for (const ext of ['', '-wal']) {
    try { const s = await fs.stat(arq + ext); partes.push(`${s.size}:${Math.round(s.mtimeMs)}`); } catch { partes.push('-'); }
  }
  return partes.join('|');
}

/**
 * Lê o mapa. `arq`: caminho do collection.anki2; `prefixo`: começo da etiqueta de nível.
 * Devolve { geradoEm, ultimaRevisao, niveis: [{ nivel, total, estudadas, maduras, palavras: [[hanzi, pinyin, estado, significado]] }],
 *           novasPorDia: { 'YYYY-MM-DD': n } } — novasPorDia = palavras vistas pela 1ª vez em cada dia.
 */
export async function lerMapaHsk(arq, prefixo = 'HSK3.0::') {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import('node:sqlite')); } catch { throw new Error('o mapa do HSK precisa do Node 22.5 ou mais novo (node:sqlite)'); }
  await fs.access(arq).catch(() => { throw new Error(`não achei a coleção do Anki em ${arq}`); });

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ofensiva-anki-'));
  let db;
  try {
    const copia = path.join(tmp, 'collection.anki2');
    await fs.copyFile(arq, copia);
    await fs.copyFile(arq + '-wal', copia + '-wal').catch(() => {});
    db = new DatabaseSync(copia);

    // que campo de cada modelo tem o hanzi, o pinyin e o significado
    const campos = new Map(); // mid → { hanzi, pinyin, sig } (índices)
    for (const f of db.prepare('select ntid, ord, name from fields order by ntid, ord').all()) {
      const c = campos.get(f.ntid) || { nomes: [] };
      c.nomes[f.ord] = String(f.name);
      campos.set(f.ntid, c);
    }
    for (const c of campos.values()) {
      const acha = (re) => c.nomes.findIndex((n) => re.test(n || ''));
      c.hanzi = acha(/^(simplified|simplificado|hanzi|汉字|简体|word|palavra|chinese|chinês)$/i);
      c.pinyin = acha(/pinyin/i);
      c.sig = acha(/^(meaning|significado|tradução|traducao|definition|definição|english|portugu)/i);
    }

    const like = `%${prefixo.replace(/[%_]/g, '')}%`;
    const re = new RegExp(`(?:^|\\s)${prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\S+)`);
    const notas = db.prepare(`
      select n.id, n.mid, n.flds, n.tags,
             max(c.type) as tipo, max(case when c.type = 2 then c.ivl else 0 end) as ivl,
             min(c.due) as fila, min(c.id) as cid,
             (select min(r.id) from revlog r join cards c2 on c2.id = r.cid where c2.nid = n.id and r.type in (0, 1, 2, 3)) as primeira
      from notes n join cards c on c.nid = n.id
      where n.tags like ?
      group by n.id`).all(like);

    const ultima = db.prepare('select max(id) as m from revlog').get()?.m;
    const porNivel = new Map();
    const novasPorDia = {};
    for (const x of notas) {
      const nivel = re.exec(` ${x.tags} `)?.[1];
      if (!nivel) continue;
      const fl = String(x.flds).split('\x1f');
      const c = campos.get(x.mid) || {};
      const hanzi = semHtml(fl[c.hanzi >= 0 ? c.hanzi : fl.findIndex((v) => CJK.test(v))] || '');
      if (!hanzi) continue;
      const tipo = Number(x.tipo) || 0;
      const estado = tipo === 0 ? 'n' : tipo === 2 && Number(x.ivl) >= MADURA ? 'm' : 'a';
      const primeira = x.primeira != null ? Number(x.primeira) : null;
      if (estado !== 'n' && primeira) { const d = diaLocal(primeira); novasPorDia[d] = (novasPorDia[d] || 0) + 1; }
      const l = porNivel.get(nivel) || [];
      l.push({
        p: [hanzi, c.pinyin >= 0 ? semHtml(fl[c.pinyin]) : '', estado, c.sig >= 0 ? semHtml(fl[c.sig]).slice(0, 60) : ''],
        // ordem no mapa: as estudadas primeiro (na ordem em que foram vistas), depois a fila de novas
        o: estado === 'n' ? [1, Number(x.fila) || 0] : [0, primeira ?? Number(x.cid)],
      });
      porNivel.set(nivel, l);
    }

    const niveis = [...porNivel.entries()]
      .sort(([a], [b]) => chaveNivel(a) - chaveNivel(b) || a.localeCompare(b))
      .map(([nivel, l]) => {
        l.sort((a, b) => a.o[0] - b.o[0] || a.o[1] - b.o[1]);
        const palavras = l.map((w) => w.p);
        return {
          nivel,
          total: palavras.length,
          estudadas: palavras.filter((w) => w[2] !== 'n').length,
          maduras: palavras.filter((w) => w[2] === 'm').length,
          palavras,
        };
      });
    return { geradoEm: Date.now(), ultimaRevisao: ultima ? Number(ultima) : null, prefixo, niveis, novasPorDia };
  } finally {
    try { db?.close(); } catch {}
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
