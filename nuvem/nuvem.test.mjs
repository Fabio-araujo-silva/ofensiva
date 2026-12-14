// Teste da versão online (npm run test:nuvem): API de verdade + Postgres em memória (PGlite)
// + tokens assinados como a vitrine assina (Ed25519), com o jwks servido por um fetch falso.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const APP = 'https://ofensiva-fabio-araujo.vercel.app';
const HUB = 'https://fabio-araujo.vercel.app';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function token(sub, email, { aud = APP, amr = 'google' } = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'EdDSA', typ: 'JWT', kid: 'teste' })}.${b64({ iss: HUB, aud, sub, email, nome: email.split('@')[0], foto: null, iat: agora, exp: agora + 3600, amr })}`;
  return `${corpo}.${sign(null, Buffer.from(corpo), privateKey).toString('base64url')}`;
}

// o kit busca o jwks na vitrine: aqui ele recebe a chave do teste
const fetchDeVerdade = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url) === `${HUB}/.well-known/jwks.json`
    ? new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'teste', alg: 'EdDSA' }] }))
    : fetchDeVerdade(url, init);

let pglite, socket, servidor, base;
before(async () => {
  pglite = await PGlite.create();
  const porta = 15_600 + Math.floor(Math.random() * 300);
  // uma conexão só: o PGlite intercala consultas de conexões diferentes (quebraria as transações)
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
    headers: { 'x-forwarded-host': 'ofensiva-fabio-araujo.vercel.app', 'content-type': 'application/json', 'x-vercel-ip-city': 'S%C3%A3o%20Carlos', 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile', ...(tk ? { authorization: `Bearer ${tk}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: await r.json() };
}

const FABIO = token('google:fabio', 'araujo.fabio@usp.br');
const ANA = token('google:ana', 'ana@exemplo.com');
const estado = (n) => ({ habitos: Array.from({ length: n }, (_, i) => ({ id: `h${i}`, nome: `hábito ${i}` })), dias: { '2026-12-01': { h0: 1 } }, materias: [], todos: [], semanais: [] });

test('sem token = 401; token de outro app = 401', async () => {
  assert.equal((await api('/api/estado')).status, 401);
  assert.equal((await api('/api/estado', { tk: token('google:x', 'x@y.z', { aud: 'https://outro.app' }) })).status, 401);
});

test('o estado importado pelo e-mail é ligado à conta Google no primeiro login', async () => {
  // (roda antes de a API abrir a conexão dela: o PGlite de teste aceita uma por vez)
  const rodar = promisify(execFile);
  const pasta = mkdtempSync(join(tmpdir(), 'ofensiva-'));
  const arq = join(pasta, 'estado.json');
  writeFileSync(arq, JSON.stringify({ rev: 40, estado: estado(5) }));
  const { stdout } = await rodar(process.execPath, ['scripts/importar-nuvem.mjs', 'araujo.fabio@usp.br', arq], { env: process.env });
  assert.match(stdout, /5 hábitos/);
  // de novo sem --forcar: recusa pra não sobrescrever
  await assert.rejects(rodar(process.execPath, ['scripts/importar-nuvem.mjs', 'araujo.fabio@usp.br', arq], { env: process.env }));
  const r = await api('/api/estado', { tk: FABIO });
  assert.equal(r.status, 200);
  assert.equal(r.json.estado.habitos.length, 5);
  assert.deepEqual(r.json.conta.admin, true);
});

test('cada conta vê só o próprio estado', async () => {
  const r = await api('/api/estado', { tk: ANA });
  assert.equal(r.status, 200);
  assert.equal(r.json.estado, null);
  assert.equal(r.json.conta.admin, false);
  const s = await api('/api/estado', { metodo: 'PUT', tk: ANA, corpo: { rev: 0, estado: estado(2) } });
  assert.equal(s.status, 200);
  assert.equal((await api('/api/estado', { tk: FABIO })).json.estado.habitos.length, 5);
});

test('revisão velha = 409 com a versão atual; estado vazio por cima de dados = 422', async () => {
  const atual = (await api('/api/estado', { tk: FABIO })).json;
  const ok = await api('/api/estado', { metodo: 'PUT', tk: FABIO, corpo: { rev: atual.rev, estado: estado(6) } });
  assert.equal(ok.status, 200);
  const velho = await api('/api/estado', { metodo: 'PUT', tk: FABIO, corpo: { rev: atual.rev, estado: estado(7) } });
  assert.equal(velho.status, 409);
  assert.equal(velho.json.estado.habitos.length, 6);
  const vazio = await api('/api/estado', { metodo: 'PUT', tk: FABIO, corpo: { rev: ok.json.rev, estado: { habitos: [], dias: {} } } });
  assert.equal(vazio.status, 422);
});

test('entradas vão pro painel; só o admin vê o painel', async () => {
  assert.equal((await api('/api/entrada', { metodo: 'POST', tk: FABIO, corpo: { acabouDeEntrar: true } })).status, 200);
  assert.equal((await api('/api/entrada', { metodo: 'POST', tk: ANA, corpo: { acabouDeEntrar: false } })).status, 200);
  assert.equal((await api('/api/admin', { tk: ANA })).status, 403);
  const p = await api('/api/admin', { tk: FABIO });
  assert.equal(p.status, 200);
  assert.equal(p.json.pessoas.length, 2);
  const fabio = p.json.pessoas.find((x) => x.email === 'araujo.fabio@usp.br');
  assert.equal(fabio.resumo.habitos, 6);
  assert.equal(p.json.acessos[0].cidade, 'São Carlos');
  assert.equal(p.json.acessos[0].dispositivo, 'celular');
  assert.deepEqual(new Set(p.json.acessos.map((a) => a.como)), new Set(['Google', 'já estava logado']));
});

test('mapa do HSK: o PC envia com a chave do PC (gzip) e só a dona da chave vê', async () => {
  const { gzipSync } = await import('node:zlib');
  const enviar = (chave, mapa) => fetchDeVerdade(`${base}/api/hsk/enviar`, {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: gzipSync(JSON.stringify({ mapa })),
  });
  const mapa = { geradoEm: 1, ultimaRevisao: 2, novasPorDia: { '2026-12-10': 3, lixo: 9 }, niveis: [
    { nivel: '1', palavras: [['爱', 'ài', 'm', 'amar'], ['八', 'bā', 'a', 'oito'], ['吧', 'ba', 'n', 'partícula']] },
    { nivel: '7-9', palavras: [['和', 'hé', 'x', 'harmonioso']] },
  ] };
  assert.equal((await api('/api/hsk', { tk: FABIO })).json.configurado, false);
  assert.equal((await enviar('ofk_inventada', mapa)).status, 401);
  const { chave } = (await api('/api/hsk/chave', { metodo: 'POST', tk: FABIO })).json;
  assert.match(chave, /^ofk_/);
  assert.equal((await enviar(chave, { niveis: 'x' })).status, 400);
  assert.equal((await enviar(chave, mapa)).status, 200);
  const r = (await api('/api/hsk', { tk: FABIO })).json;
  assert.equal(r.configurado, true);
  assert.deepEqual(r.mapa.niveis.map((n) => [n.nivel, n.total, n.estudadas, n.maduras]), [['1', 3, 2, 1], ['7-9', 1, 0, 0]]);
  assert.equal(r.mapa.niveis[1].palavras[0][2], 'n'); // estado desconhecido vira "nova"
  assert.deepEqual(r.mapa.novasPorDia, { '2026-12-10': 3 });
  assert.ok(r.chavePc.usadaEm);
  assert.equal((await api('/api/hsk', { tk: ANA })).json.configurado, false);
  // gerar outra desliga a antiga
  await api('/api/hsk/chave', { metodo: 'POST', tk: FABIO });
  assert.equal((await enviar(chave, mapa)).status, 401);
});

test('online o Claudinho com IA é só das contas liberadas e com a chave no servidor (sem custo por visitante)', async () => {
  assert.equal((await api('/api/claudinho', { metodo: 'POST', corpo: {} })).status, 401); // sem login
  assert.deepEqual((await api('/api/claudinho', { metodo: 'POST', tk: ANA, corpo: {} })).json, { erro: 'sem-chave' });
  // sem ANTHROPIC_API_KEY ninguém tem IA, nem o admin
  assert.deepEqual((await api('/api/horoscopo', { metodo: 'POST', tk: FABIO, corpo: {} })).json, { erro: 'sem-chave' });
  assert.equal((await api('/api/estado', { tk: FABIO })).json.claude.configurada, false);
  // com a chave: o admin (padrão de OFENSIVA_CLAUDINHO_IA) tem, a Ana não
  const { temIA, ADMINS } = await import('./api.js');
  process.env.ANTHROPIC_API_KEY = 'teste-sem-valor';
  try {
    assert.equal(temIA([...ADMINS][0]), true);
    assert.equal(temIA('ana@exemplo.com'), false);
    assert.equal((await api('/api/estado', { tk: ANA })).json.claude.configurada, false);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
  }
  // a chave nunca entra pelo app online
  assert.equal((await api('/api/chave', { metodo: 'POST', corpo: { chave: 'x' } })).status, 403);
});

test('fotos do corpo: cada conta envia, vê e apaga só as próprias', async () => {
  const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]);
  const bruto = (caminho, tk) => fetchDeVerdade(`${base}${caminho}`, { headers: { 'x-forwarded-host': 'ofensiva-fabio-araujo.vercel.app', authorization: `Bearer ${tk}` } });

  assert.equal((await api('/api/fotos')).status, 401); // sem login
  const nova = await api('/api/fotos', { metodo: 'POST', tk: FABIO, corpo: { dia: '2026-12-14', dados: jpeg(5000).toString('base64'), mini: `data:image/jpeg;base64,${jpeg(500).toString('base64')}` } });
  assert.equal(nova.status, 200);
  assert.match(nova.json.id, /^2026-12-14_[a-z0-9]{10}$/);
  const { id } = nova.json;

  // não é imagem, ou dia inválido
  assert.equal((await api('/api/fotos', { metodo: 'POST', tk: FABIO, corpo: { dia: '2026-12-14', dados: Buffer.from('oi').toString('base64'), mini: jpeg(10).toString('base64') } })).status, 415);
  assert.equal((await api('/api/fotos', { metodo: 'POST', tk: FABIO, corpo: { dia: 'ontem', dados: jpeg(10).toString('base64'), mini: jpeg(10).toString('base64') } })).status, 400);

  const lista = (await api('/api/fotos', { tk: FABIO })).json.fotos;
  assert.deepEqual(lista.map((f) => [f.id, f.dia, f.tam]), [[id, '2026-12-14', 5004]]);
  assert.deepEqual((await api('/api/fotos', { tk: ANA })).json.fotos, []); // a Ana não vê

  const grande = await bruto(`/api/fotos/${id}`, FABIO);
  assert.equal(grande.status, 200);
  assert.equal(grande.headers.get('content-type'), 'image/jpeg');
  assert.match(grande.headers.get('cache-control'), /private/);
  assert.equal(Buffer.from(await grande.arrayBuffer()).length, 5004);
  assert.equal(Buffer.from(await (await bruto(`/api/fotos/${id}?mini=1`, FABIO)).arrayBuffer()).length, 504);
  assert.equal((await bruto(`/api/fotos/${id}`, ANA)).status, 404);

  // a Ana não apaga a foto dele; ele apaga
  await api(`/api/fotos/${id}`, { metodo: 'DELETE', tk: ANA });
  assert.equal((await api('/api/fotos', { tk: FABIO })).json.fotos.length, 1);
  assert.equal((await api(`/api/fotos/${id}`, { metodo: 'DELETE', tk: FABIO })).status, 200);
  assert.deepEqual((await api('/api/fotos', { tk: FABIO })).json.fotos, []);
  assert.equal((await api('/api/fotos/nao-e-id', { tk: FABIO })).status, 404);
});
