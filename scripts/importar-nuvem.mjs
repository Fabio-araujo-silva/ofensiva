// Leva um estado do PC (dados/estado.json) pra conta de alguém na versão online.
//
//   DATABASE_URL=... node scripts/importar-nuvem.mjs <email> [arquivo] [--forcar]
//
// Cria a pessoa pelo e-mail (sem o id do Google ainda: no primeiro login ela é
// ligada pelo e-mail) e grava o estado. Se a conta já tiver dados online, só
// substitui com --forcar — e mesmo assim guarda uma foto de antes no histórico.
import { readFileSync } from 'node:fs';
import { banco, transacao } from '../nuvem/banco.js';
import { medir, total } from '../lib/medir.js';

const args = process.argv.slice(2);
const forcar = args.includes('--forcar');
const [email, arquivo = 'dados/estado.json'] = args.filter((a) => !a.startsWith('--'));
if (!email || !email.includes('@')) {
  console.error('uso: node scripts/importar-nuvem.mjs <email> [arquivo] [--forcar]');
  process.exit(1);
}
const doArquivo = JSON.parse(readFileSync(arquivo, 'utf8'));
const estado = doArquivo.estado ?? doArquivo; // aceita {rev, estado} do servidor local ou o estado puro
const m = medir(estado);
if (total(m) === 0) {
  console.error('o arquivo não tem dados; nada foi feito');
  process.exit(1);
}

const r = await transacao(async (c) => {
  const u = (
    await c.query(
      `INSERT INTO usuarios (email) VALUES ($1) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id, sub`,
      [email.toLowerCase()],
    )
  ).rows[0];
  const atual = (await c.query('SELECT rev, estado FROM estados WHERE usuario_id = $1 FOR UPDATE', [u.id])).rows[0];
  if (atual && total(medir(atual.estado)) > 0) {
    if (!forcar) return { recusado: true, atual: medir(atual.estado) };
    await c.query(`INSERT INTO estados_historico (usuario_id, rev, estado, motivo) VALUES ($1, $2, $3, 'antes de importar')`, [u.id, atual.rev, atual.estado]);
  }
  const rev = (atual?.rev ?? 0) + 1;
  await c.query(
    `INSERT INTO estados (usuario_id, rev, estado) VALUES ($1, $2, $3)
     ON CONFLICT (usuario_id) DO UPDATE SET rev = EXCLUDED.rev, estado = EXCLUDED.estado, atualizado_em = now()`,
    [u.id, rev, estado],
  );
  return { rev, ligado: !!u.sub };
});

if (r.recusado) {
  console.error(`a conta ${email} já tem dados online (${JSON.stringify(r.atual)}); use --forcar pra substituir`);
  process.exit(1);
}
console.log(`✓ ${email}: ${m.habitos} hábitos, ${m.registros} registros, ${m.materias} matérias (rev ${r.rev})${r.ligado ? '' : ' — liga ao Google no primeiro login'}`);
(await banco()).end();
