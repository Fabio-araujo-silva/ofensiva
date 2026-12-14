// Teste da ligação com o Shape (npm run test:nuvem): as regras puras de nuvem/shape.js e a
// rota de verdade em cima de um Postgres em memória (PGlite).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { acharHabitos, aplicarShape, lerPedido, segredoConfere } from './shape.js';

const DIA = '2026-12-13';
const PESSOA = 'pessoa@exemplo.com';
const SEGREDO = 'segredo-de-teste-entre-os-dois-apps';

/** Hábitos de exemplo, no formato que o app cria (os ids são inventados). */
const habitos = () => [
  { id: 'hAgua', nome: 'Água', tipo: 'numero', combinar: 'max', metricas: [{ id: 'ml', nome: 'Água', meta: 3000, unidade: 'ml' }] },
  {
    id: 'hCardio',
    nome: 'Cardio',
    tipo: 'numero',
    combinar: 'soma',
    total: { meta: 600, unidade: 'kcal' },
    metricas: [
      { id: 'passos', nome: 'Passos', meta: 12000, unidade: 'passos', vale: 0.04 },
      { id: 'andares', nome: 'Andares de escada', meta: 100, unidade: 'andares', vale: 3 },
    ],
  },
  { id: 'hDieta', nome: 'Dieta', tipo: 'numero', combinar: 'max', metricas: [{ id: 'kcal', nome: 'Calorias', meta: 2200, unidade: 'kcal', limite: true }] },
  { id: 'hAcademia', nome: 'Academia', tipo: 'simnao', permiteDescanso: true, tags: ['Push', 'Pull', 'Legs'] },
  { id: 'hSono', nome: 'Dormir 8h', tipo: 'numero', combinar: 'max', metricas: [{ id: 'h', nome: 'Sono', meta: 8, unidade: 'h' }] },
  { id: 'hVelho', nome: 'Água antiga', tipo: 'numero', arquivado: true, metricas: [{ id: 'ml', nome: 'Água', meta: 2000, unidade: 'ml' }] },
];
const estado = (dias = {}) => ({ versao: 1, habitos: habitos(), dias, todos: [], materias: [], semanais: [] });

// ---------- regras puras ----------

test('acha os hábitos pelo formato, sem id fixo, e ignora os arquivados', () => {
  const a = acharHabitos(estado());
  assert.equal(a.kcal.h.id, 'hDieta');
  assert.equal(a.agua.h.id, 'hAgua');
  assert.deepEqual([a.passos.h.id, a.passos.m.id], ['hCardio', 'passos']);
  assert.deepEqual([a.andares.h.id, a.andares.m.id], ['hCardio', 'andares']);
  assert.equal(a.treino.id, 'hAcademia');
  // sem hábito nenhum, não acha nada (e não quebra)
  assert.deepEqual(acharHabitos({ habitos: [] }), { kcal: null, agua: null, passos: null, andares: null, treino: null });
  // um hábito de "calorias gastas" não é a dieta
  const gasto = { habitos: [{ id: 'g', nome: 'Gasto calórico', tipo: 'numero', metricas: [{ id: 'kcal', nome: 'Queimadas', meta: 500, unidade: 'kcal' }] }] };
  assert.equal(acharHabitos(gasto).kcal, null);
});

test('primeiro envio do dia marca tudo; o treino ganha a etiqueta que casa com o nome', () => {
  const e = estado();
  const r = aplicarShape(e, DIA, { kcal: 1850, ml: 2850, passos: 12480, andares: 14, treino: { feito: true, nomes: ['Push 1'] } }, null);
  assert.equal(r.mudou, true);
  assert.deepEqual(e.dias[DIA], {
    hDieta: { kcal: 1850 },
    hAgua: { ml: 2850 },
    hCardio: { passos: 12480, andares: 14 },
    hAcademia: { feito: true, descanso: false, tag: 'Push' },
  });
  assert.deepEqual(r.habitos.map((h) => h.nome), ['Dieta', 'Água', 'Cardio', 'Cardio', 'Academia']);
  assert.match(r.habitos[0].valor, /1\.850 kcal/);
  // mandar de novo os mesmos totais não muda nada
  assert.equal(aplicarShape(e, DIA, { kcal: 1850, ml: 2850, passos: 12480, andares: 14, treino: { feito: true, nomes: ['Push 1'] } }, { kcal: 1850, ml: 2850, passos: 12480, andares: 14, treino: { feito: true } }).mudou, false);
});

test('o Shape corrige pra menos só o que ele mesmo mandou', () => {
  const e = estado();
  aplicarShape(e, DIA, { ml: 1900, kcal: 600 }, null);
  // desfez uma água no Shape: a Ofensiva acompanha
  aplicarShape(e, DIA, { ml: 950, kcal: 600 }, { ml: 1900, kcal: 600 });
  assert.equal(e.dias[DIA].hAgua.ml, 950);
  // a pessoa marcou mais água direto na Ofensiva: o Shape não diminui
  e.dias[DIA].hAgua.ml = 2850;
  aplicarShape(e, DIA, { ml: 1900, kcal: 600 }, { ml: 950, kcal: 600 });
  assert.equal(e.dias[DIA].hAgua.ml, 2850);
  // mas se o Shape passar disso, vale o maior
  aplicarShape(e, DIA, { ml: 3800, kcal: 600 }, { ml: 1900, kcal: 600 });
  assert.equal(e.dias[DIA].hAgua.ml, 3800);
});

test('o dia do Shape (kcal, macros, gasto e meta) fica guardado pra aba Dieta', () => {
  const pedido = lerPedido({ email: 'a@b.c', dia: DIA, kcal: 1800, ml: 2000, macros: { p: 160.4, c: 180, g: 55 }, gasto: 2900, meta: 2000 });
  assert.deepEqual(pedido.totais.dieta, { p: 160, c: 180, g: 55, gasto: 2900, meta: 2000 });
  const e = estado();
  assert.equal(aplicarShape(e, DIA, pedido.totais, null).mudou, true);
  assert.deepEqual(e.nutricao.dias[DIA].shape, { kcal: 1800, p: 160, c: 180, g: 55, gasto: 2900, meta: 2000, ml: 2000 });
  // o mesmo dia de novo: nada muda
  assert.equal(aplicarShape(e, DIA, pedido.totais, { ...pedido.totais }).mudou, false);
  // sem macros (Shape antigo): só as kcal
  const velho = estado();
  aplicarShape(velho, DIA, lerPedido({ email: 'a@b.c', dia: DIA, kcal: 900 }).totais, null);
  assert.deepEqual(velho.nutricao.dias[DIA].shape, { kcal: 900 });
});

test('zerar no Shape apaga o registro que ele criou, e o dia vazio some', () => {
  const e = estado();
  aplicarShape(e, DIA, { kcal: 500, ml: 950 }, null);
  aplicarShape(e, DIA, { kcal: 0, ml: 0 }, { kcal: 500, ml: 950 });
  assert.equal(e.dias[DIA], undefined);
});

test('treino: não desmarca o que a pessoa marcou na mão, nem o descanso', () => {
  // marcado na mão (o Shape nunca disse que tinha treino): continua
  const e = estado({ [DIA]: { hAcademia: { feito: true, descanso: false, tag: 'Legs' } } });
  assert.equal(aplicarShape(e, DIA, { treino: { feito: false, nomes: [] } }, null).mudou, false);
  assert.deepEqual(e.dias[DIA].hAcademia, { feito: true, descanso: false, tag: 'Legs' });
  // dia de descanso: sem treino no Shape, fica descanso; com treino, vira feito
  const d = estado({ [DIA]: { hAcademia: { feito: false, tag: '', descanso: true } } });
  assert.equal(aplicarShape(d, DIA, { treino: { feito: false, nomes: [] } }, null).mudou, false);
  aplicarShape(d, DIA, { treino: { feito: true, nomes: ['Corrida leve'] } }, null);
  assert.deepEqual(d.dias[DIA].hAcademia, { feito: true, descanso: false, tag: '' });
  // tirou o treino no Shape (e foi ele que marcou): desmarca
  aplicarShape(d, DIA, { treino: { feito: false, nomes: [] } }, { treino: { feito: true } });
  assert.equal(d.dias[DIA], undefined);
});

test('água em litros é convertida; pedido estranho é recusado ou cortado', () => {
  const e = { habitos: [{ id: 'a', nome: 'Beber água', tipo: 'numero', metricas: [{ id: 'l', nome: 'Litros', meta: 3, unidade: 'L' }] }], dias: {} };
  aplicarShape(e, DIA, { ml: 2850 }, null);
  assert.equal(e.dias[DIA].a.l, 2.9);

  assert.equal(lerPedido({ dia: 'ontem', email: PESSOA }), null);
  assert.equal(lerPedido({ dia: DIA, email: 'sem-arroba' }), null);
  const p = lerPedido({ dia: DIA, email: ' Pessoa@Exemplo.com ', em: 5, kcal: 99999999, ml: -3, passos: '12480', andares: 'x', treino: { feito: 1, nomes: ['Push'] }, outro: 1 });
  assert.deepEqual(p, { dia: DIA, email: PESSOA, em: 5, totais: { kcal: 30000, ml: 0, passos: 12480, treino: { feito: false, nomes: ['Push'] } } });

  assert.equal(segredoConfere(SEGREDO, SEGREDO), true);
  assert.equal(segredoConfere('outro', SEGREDO), false);
  assert.equal(segredoConfere('', ''), false);
});

// ---------- a rota, com banco ----------

let pglite, socket, servidor, base, pool;
before(async () => {
  pglite = await PGlite.create();
  const porta = 15_900 + Math.floor(Math.random() * 300);
  socket = new PGLiteSocketServer({ db: pglite, port: porta, maxConnections: 1 });
  await socket.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`;
  process.env.OFENSIVA_PG_CONEXOES = '1';
  process.env.OFENSIVA_SHAPE_SEGREDO = SEGREDO;
  const { tratar } = await import('./api.js');
  const { banco } = await import('./banco.js');
  pool = await banco();
  const { rows } = await pool.query("INSERT INTO usuarios (sub, email, nome) VALUES ('google:teste', $1, 'Pessoa') RETURNING id", [PESSOA]);
  await pool.query('INSERT INTO estados (usuario_id, rev, estado) VALUES ($1, 7, $2)', [rows[0].id, estado({ '2026-12-12': { hSono: { h: 8 } } })]);
  await pool.query("INSERT INTO usuarios (sub, email, nome) VALUES ('google:nova', 'nova@exemplo.com', 'Nova')");
  servidor = http.createServer(tratar);
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => {
  servidor?.close();
  await pool?.end().catch(() => {});
  await socket?.stop();
  await pglite?.close();
});

async function mandar(corpo, segredo = SEGREDO) {
  const r = await fetch(`${base}/api/integracao/shape`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(segredo ? { authorization: `Bearer ${segredo}` } : {}) },
    body: JSON.stringify(corpo),
  });
  return { status: r.status, json: await r.json() };
}
const guardado = async () => (await pool.query('SELECT e.rev, e.estado FROM estados e JOIN usuarios u ON u.id = e.usuario_id WHERE u.email = $1', [PESSOA])).rows[0];

test('rota: sem o segredo certo ninguém escreve', async () => {
  assert.equal((await mandar({ email: PESSOA, dia: DIA, kcal: 1 }, null)).status, 401);
  assert.equal((await mandar({ email: PESSOA, dia: DIA, kcal: 1 }, 'errado')).status, 401);
  assert.equal((await mandar({ email: PESSOA, dia: 'x' })).status, 400);
  assert.equal((await guardado()).rev, 7);
});

test('rota: marca os hábitos, sobe a revisão e guarda o que foi mandado', async () => {
  const r = await mandar({ email: PESSOA, dia: DIA, em: 1000, kcal: 1850, ml: 1900, passos: 9000, andares: 10, treino: { feito: true, nomes: ['Pull 2'] } });
  assert.equal(r.status, 200);
  assert.equal(r.json.mudou, true);
  assert.equal(r.json.rev, 8);
  assert.deepEqual(r.json.habitos.map((h) => h.nome), ['Dieta', 'Água', 'Cardio', 'Cardio', 'Academia']);
  const g = await guardado();
  assert.equal(g.rev, 8);
  assert.deepEqual(g.estado.dias[DIA], { hDieta: { kcal: 1850 }, hAgua: { ml: 1900 }, hCardio: { passos: 9000, andares: 10 }, hAcademia: { feito: true, descanso: false, tag: 'Pull' } });
  assert.deepEqual(g.estado.dias['2026-12-12'], { hSono: { h: 8 } }); // o resto do estado fica igual
  assert.equal(g.estado.habitos.length, 6);

  // o mesmo envio de novo: nada muda e a revisão não sobe
  const de_novo = await mandar({ email: PESSOA, dia: DIA, em: 1001, kcal: 1850, ml: 1900, passos: 9000, andares: 10, treino: { feito: true, nomes: ['Pull 2'] } });
  assert.equal(de_novo.json.mudou, false);
  assert.equal((await guardado()).rev, 8);
});

test('rota: envio mais velho que o último é ignorado; o mais novo corrige pra menos', async () => {
  const velho = await mandar({ email: PESSOA, dia: DIA, em: 500, kcal: 100, ml: 0, passos: 0, andares: 0 });
  assert.equal(velho.json.motivo, 'antigo');
  assert.equal((await guardado()).estado.dias[DIA].hDieta.kcal, 1850);
  const novo = await mandar({ email: PESSOA, dia: DIA, em: 2000, kcal: 1500, ml: 950, passos: 9000, andares: 10, treino: { feito: true, nomes: ['Pull 2'] } });
  assert.equal(novo.json.mudou, true);
  const g = await guardado();
  assert.equal(g.estado.dias[DIA].hDieta.kcal, 1500);
  assert.equal(g.estado.dias[DIA].hAgua.ml, 950);
  assert.equal(g.rev, 9);
});

test('rota: conta que não existe = 404; conta sem hábitos não quebra', async () => {
  assert.equal((await mandar({ email: 'ninguem@exemplo.com', dia: DIA, kcal: 1 })).status, 404);
  const r = await mandar({ email: 'nova@exemplo.com', dia: DIA, kcal: 1 });
  assert.equal(r.status, 200);
  assert.equal(r.json.motivo, 'sem-habitos');
});

test('rota: sem o segredo configurado no servidor, a ligação fica desligada', async () => {
  delete process.env.OFENSIVA_SHAPE_SEGREDO;
  assert.equal((await mandar({ email: PESSOA, dia: DIA, kcal: 1 })).status, 503);
  process.env.OFENSIVA_SHAPE_SEGREDO = SEGREDO;
});
