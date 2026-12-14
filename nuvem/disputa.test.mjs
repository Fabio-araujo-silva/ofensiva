// Teste da Disputa (npm run test:nuvem): API de verdade + Postgres em memória (PGlite),
// com tokens assinados como a vitrine assina. Três pessoas: Bia cria o grupo, Caio e
// Duda entram pelo link; resumos, bichinhos, tempo real e o troféu da semana.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { somaDias, inicioSemana } from '../public/js/util.js';
import { hojeNoFuso } from './disputa.js';

const APP = 'https://ofensiva-fabio-araujo.vercel.app';
const HUB = 'https://fabio-araujo.vercel.app';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function token(sub, email, nome) {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'EdDSA', typ: 'JWT', kid: 'teste' })}.${b64({ iss: HUB, aud: APP, sub, email, nome, foto: null, iat: agora, exp: agora + 3600, amr: 'google' })}`;
  return `${corpo}.${sign(null, Buffer.from(corpo), privateKey).toString('base64url')}`;
}

const fetchDeVerdade = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url) === `${HUB}/.well-known/jwks.json`
    ? new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'teste', alg: 'EdDSA' }] }))
    : fetchDeVerdade(url, init);

let pglite, socket, servidor, base;
before(async () => {
  pglite = await PGlite.create();
  const porta = 15_900 + Math.floor(Math.random() * 300);
  socket = new PGLiteSocketServer({ db: pglite, port: porta, maxConnections: 1 });
  await socket.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`;
  process.env.OFENSIVA_PG_CONEXOES = '1';
  const { tratar } = await import('./api.js');
  servidor = http.createServer(tratar);
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => {
  servidor?.close();
  const { banco } = await import('./banco.js');
  await (await banco()).end().catch(() => {});
  await socket?.stop();
  await pglite?.close();
});

async function api(caminho, { metodo = 'GET', tk, corpo } = {}) {
  const r = await fetchDeVerdade(`${base}${caminho}`, {
    method: metodo,
    headers: { 'x-forwarded-host': 'ofensiva-fabio-araujo.vercel.app', 'content-type': 'application/json', ...(tk ? { authorization: `Bearer ${tk}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: await r.json() };
}

const BIA = token('google:bia', 'bia@exemplo.com', 'Bia Souza');
const CAIO = token('google:caio', 'caio@exemplo.com', 'Caio Lima');
const DUDA = token('google:duda', 'duda@exemplo.com', 'Duda');
const HOJE = hojeNoFuso();

/** Estado com Estudar (min), Academia e Dieta (kcal), e o que foi feito em cada dia. */
function estado(feitos) {
  const dias = {};
  for (const [dia, f] of Object.entries(feitos)) {
    dias[dia] = {};
    if (f.estudo) dias[dia].hest = { min: f.estudo };
    if (f.treino) dias[dia].hacad = { feito: true, tag: 'Push' };
    if (f.kcal) dias[dia].hdieta = { kcal: f.kcal };
  }
  return {
    perfil: { nome: 'x', limiar: 0.7 },
    habitos: [
      { id: 'hest', nome: 'Estudar', tipo: 'numero', criadoEm: '2026-01-01', metricas: [{ id: 'min', unidade: 'min', meta: 60 }] },
      { id: 'hacad', nome: 'Academia', tipo: 'simnao', criadoEm: '2026-01-01', tags: ['Push'] },
      { id: 'hdieta', nome: 'Dieta', tipo: 'numero', criadoEm: '2026-01-01', metricas: [{ id: 'kcal', unidade: 'kcal', meta: 2000, limite: true }] },
    ],
    dias,
  };
}

async function gravar(tk, e) {
  const atual = (await api('/api/estado', { tk })).json;
  const r = await api('/api/estado', { metodo: 'PUT', tk, corpo: { rev: atual.rev, estado: e } });
  assert.equal(r.status, 200);
}

let grupo, codigo;

test('Bia cria um grupo com nome e ganha o link de convite', async () => {
  await gravar(BIA, estado({ [HOJE]: { estudo: 60, treino: true } }));
  const r = await api('/api/disputa/grupos', { metodo: 'POST', tk: BIA, corpo: { nome: '  Monstros   do Shape ' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.grupo.nome, 'Monstros do Shape');
  assert.match(r.json.grupo.codigo, /^[a-z2-9]{10}$/);
  grupo = r.json.grupo.id;
  codigo = r.json.grupo.codigo;
  assert.equal((await api('/api/disputa/grupos', { metodo: 'POST', tk: BIA, corpo: { nome: '   ' } })).status, 400);
});

test('Caio vê o convite, aceita, e o grupo aceita mais de duas pessoas', async () => {
  const v = await api(`/api/disputa/convites/${codigo}`, { tk: CAIO });
  assert.equal(v.status, 200);
  assert.equal(v.json.grupo.nome, 'Monstros do Shape');
  assert.equal(v.json.jaMembro, false);
  assert.equal(v.json.membros[0].nome, 'Bia Souza');
  assert.equal((await api(`/api/disputa/convites/${codigo}`, { metodo: 'POST', tk: CAIO })).json.novo, true);
  assert.equal((await api(`/api/disputa/convites/${codigo}`, { metodo: 'POST', tk: CAIO })).json.novo, false);
  assert.equal((await api(`/api/disputa/convites/${codigo}`, { metodo: 'POST', tk: DUDA })).status, 200);
  assert.equal((await api('/api/disputa/convites/naoexiste99', { tk: CAIO })).status, 404);
});

test('quem não é do grupo não vê nada dele', async () => {
  const fora = token('google:eva', 'eva@exemplo.com', 'Eva');
  assert.equal((await api(`/api/disputa/grupos/${grupo}`, { tk: fora })).status, 404);
});

test('o painel mostra macros + resumo de todos, sem nome de hábito nem e-mail', async () => {
  await gravar(CAIO, estado({ [HOJE]: { kcal: 1800 } }));
  const r = await api(`/api/disputa/grupos/${grupo}`, { tk: CAIO });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.membros.map((m) => m.nome), ['Bia', 'Caio', 'Duda']);
  const bia = r.json.membros.find((m) => m.nome === 'Bia');
  assert.equal(bia.resumo.macros.estudo.hoje, 1);
  assert.equal(bia.resumo.macros.treino.hoje, 1);
  assert.equal(bia.resumo.dia.treino.nome, 'Push');
  const duda = r.json.membros.find((m) => m.nome === 'Duda');
  assert.equal(duda.resumo, null); // ainda não montou os hábitos
  const texto = JSON.stringify(r.json);
  for (const segredo of ['Estudar', 'hest', '@exemplo.com']) assert.ok(!texto.includes(segredo), `vazou ${segredo}`);
});

test('tempo real: mesma versão = resposta curta; alguém grava = versão nova e evento', async () => {
  const r = await api(`/api/disputa/grupos/${grupo}`, { tk: BIA });
  const igual = await api(`/api/disputa/grupos/${grupo}?v=${encodeURIComponent(r.json.versao)}`, { tk: BIA });
  assert.deepEqual(igual.json, { igual: true, versao: r.json.versao });
  await gravar(CAIO, estado({ [HOJE]: { kcal: 1800, treino: true } }));
  const novo = await api(`/api/disputa/grupos/${grupo}?v=${encodeURIComponent(r.json.versao)}`, { tk: BIA });
  assert.notEqual(novo.json.versao, r.json.versao);
  const garantiu = novo.json.eventos.find((e) => e.tipo === 'garantiu' && e.dados.macro === 'treino');
  assert.ok(garantiu, 'o Caio garantiu o treino e todo mundo vê');
});

test('bichinhos: até 3 por pessoa, conferidos, e aparecem no painel', async () => {
  const b = await api('/api/disputa/bichinhos', { metodo: 'POST', tk: BIA, corpo: { especie: 'dragao', nome: '  Brasa ', cor: '#ff9a3c', acessorio: 'oculos' } });
  assert.equal(b.status, 201);
  assert.equal(b.json.bichinho.nome, 'Brasa');
  assert.equal((await api('/api/disputa/bichinhos', { metodo: 'POST', tk: BIA, corpo: { especie: 'unicornio', nome: 'X', cor: '#ff9a3c' } })).status, 400);
  await api('/api/disputa/bichinhos', { metodo: 'POST', tk: BIA, corpo: { especie: 'gato', nome: 'Mimi', cor: '#f4a3b0' } });
  await api('/api/disputa/bichinhos', { metodo: 'POST', tk: BIA, corpo: { especie: 'pinguim', nome: 'Pingo', cor: '#8ec5f5' } });
  assert.equal((await api('/api/disputa/bichinhos', { metodo: 'POST', tk: BIA, corpo: { especie: 'panda', nome: 'Po', cor: '#f2f2f6' } })).status, 422);
  const ed = await api(`/api/disputa/bichinhos/${b.json.bichinho.id}`, { metodo: 'PATCH', tk: BIA, corpo: { especie: 'dragao', nome: 'Brasinha', cor: '#a6dd8f', acessorio: 'bone' } });
  assert.equal(ed.json.bichinho.nome, 'Brasinha');
  assert.equal((await api(`/api/disputa/bichinhos/${b.json.bichinho.id}`, { metodo: 'PATCH', tk: CAIO, corpo: { especie: 'dragao', nome: 'Meu', cor: '#a6dd8f' } })).status, 404);
  const p = await api(`/api/disputa/grupos/${grupo}`, { tk: DUDA });
  assert.equal(p.json.membros.find((m) => m.nome === 'Bia').bichinhos.length, 3);
  assert.ok(p.json.eventos.some((e) => e.tipo === 'adotou'));
});

test('interações ao vivo, com freio de 2 segundos', async () => {
  const caio = (await api(`/api/disputa/grupos/${grupo}`, { tk: BIA })).json.membros.find((m) => m.nome === 'Caio');
  const r = await api(`/api/disputa/grupos/${grupo}/interacoes`, { metodo: 'POST', tk: BIA, corpo: { tipo: 'cutucar', alvo: caio.id } });
  assert.equal(r.status, 201);
  assert.equal((await api(`/api/disputa/grupos/${grupo}/interacoes`, { metodo: 'POST', tk: BIA, corpo: { tipo: 'festa' } })).status, 429);
  assert.equal((await api(`/api/disputa/grupos/${grupo}/interacoes`, { metodo: 'POST', tk: CAIO, corpo: { tipo: 'chutar' } })).status, 400);
  const ev = (await api(`/api/disputa/grupos/${grupo}`, { tk: CAIO })).json.eventos[0];
  assert.equal(ev.tipo, 'cutucar');
  assert.equal(ev.dados.alvo, caio.id);
});

test('dono renomeia e troca o link; os outros não podem', async () => {
  assert.equal((await api(`/api/disputa/grupos/${grupo}`, { metodo: 'PATCH', tk: CAIO, corpo: { nome: 'Meu' } })).status, 403);
  assert.equal((await api(`/api/disputa/grupos/${grupo}`, { metodo: 'PATCH', tk: BIA, corpo: { nome: 'Os Brabos' } })).status, 200);
  const l = await api(`/api/disputa/grupos/${grupo}/link`, { metodo: 'POST', tk: BIA });
  assert.notEqual(l.json.codigo, codigo);
  assert.equal((await api(`/api/disputa/convites/${codigo}`, { tk: DUDA })).status, 404);
  codigo = l.json.codigo;
});

test('troféu: a semana passada fecha com a maior média dos 3 macros', async () => {
  const seg = somaDias(inicioSemana(HOJE), -7);
  const semana = Array.from({ length: 7 }, (_, i) => somaDias(seg, i));
  // Bia: tudo todo dia. Caio: só treino. Duda: nada.
  await gravar(BIA, estado(Object.fromEntries(semana.map((d) => [d, { estudo: 60, treino: true, kcal: 1900 }]))));
  await gravar(CAIO, estado(Object.fromEntries(semana.map((d) => [d, { treino: true }]))));
  await pglite.query(`UPDATE grupos SET criado_em = now() - interval '30 days'`);
  await pglite.query(`UPDATE grupo_membros SET entrou_em = now() - interval '30 days'`);
  const r = await api(`/api/disputa/grupos/${grupo}`, { tk: DUDA });
  const t = r.json.trofeus.find((x) => x.semana === seg);
  assert.ok(t, 'a semana passada foi fechada');
  const bia = r.json.membros.find((m) => m.nome === 'Bia').id;
  assert.deepEqual(t.resultado.vencedores, [bia]);
  assert.equal(t.resultado.placar[0].media, 1);
  assert.ok(r.json.eventos.some((e) => e.tipo === 'trofeu'));
  // abrir de novo não fecha a mesma semana duas vezes
  const de2 = await api(`/api/disputa/grupos/${grupo}`, { tk: BIA });
  assert.equal(de2.json.trofeus.filter((x) => x.semana === seg).length, 1);
});

test('sair: o dono sai e o grupo passa pro mais antigo; o último a sair apaga o grupo', async () => {
  assert.equal((await api(`/api/disputa/grupos/${grupo}/sair`, { metodo: 'POST', tk: BIA })).status, 200);
  const lista = await api('/api/disputa', { tk: CAIO });
  assert.equal(lista.json.grupos[0].dono, true);
  assert.equal((await api(`/api/disputa/grupos/${grupo}/sair`, { metodo: 'POST', tk: DUDA })).status, 200);
  assert.equal((await api(`/api/disputa/grupos/${grupo}/sair`, { metodo: 'POST', tk: CAIO })).json.acabou, true);
  assert.equal((await api('/api/disputa', { tk: CAIO })).json.grupos.length, 0);
});
