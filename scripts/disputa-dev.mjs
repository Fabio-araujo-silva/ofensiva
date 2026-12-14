// npm run disputa:dev — a versão online inteira rodando no computador, pra ver a
// Disputa funcionando sem tocar no banco de verdade: API da nuvem + Postgres em
// memória (PGlite) + login de mentira com 3 contas inventadas (Ana, Bia e Caio).
//
//   http://localhost:4850/?quem=ana   (abra outra aba com ?quem=bia pra ver o tempo real)
//
// O Caio é um robô: de tempos em tempos ele marca hábitos e cutuca os bichinhos,
// pra dar pra ver o placar, o mural e a arena mudando sozinhos.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { somaDias } from '../public/js/util.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = Number(process.env.PORTA) || 4850;
const ORIGEM = `http://localhost:${PORTA}`;
const HUB = 'https://fabio-araujo.vercel.app';

// ---------- login de mentira (tokens assinados como a vitrine assina) ----------
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const PESSOAS = {
  ana: { sub: 'dev:ana', email: 'ana@exemplo.test', nome: 'Ana Teste' },
  bia: { sub: 'dev:bia', email: 'bia@exemplo.test', nome: 'Bia Teste' },
  caio: { sub: 'dev:caio', email: 'caio@exemplo.test', nome: 'Caio Robô' },
};
function token(quem) {
  const p = PESSOAS[quem];
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'EdDSA', typ: 'JWT', kid: 'dev' })}.${b64({ iss: HUB, aud: ORIGEM, sub: p.sub, email: p.email, nome: p.nome, foto: null, iat: agora, exp: agora + 12 * 3600, amr: 'google' })}`;
  return `${corpo}.${sign(null, Buffer.from(corpo), privateKey).toString('base64url')}`;
}
const fetchDeVerdade = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url) === `${HUB}/.well-known/jwks.json`
    ? new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'dev', alg: 'EdDSA' }] }))
    : fetchDeVerdade(url, init);

// ---------- banco em memória ----------
const pglite = await PGlite.create();
const portaPg = 16_400 + Math.floor(Math.random() * 300);
const socket = new PGLiteSocketServer({ db: pglite, port: portaPg, maxConnections: 1 });
await socket.start();
process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${portaPg}/postgres?sslmode=disable`;
process.env.OFENSIVA_PG_CONEXOES = '1';
const { tratar } = await import('../nuvem/api.js');
const { banco } = await import('../nuvem/banco.js');

// ---------- o login.js de mentira que a página carrega ----------
const LOGIN_JS = `(() => {
  const q = new URLSearchParams(location.search).get('quem');
  if (q) localStorage.setItem('dev:quem', q);
  const quem = localStorage.getItem('dev:quem') || 'ana';
  const pessoas = ${JSON.stringify(Object.fromEntries(Object.entries(PESSOAS).map(([k, p]) => [k, { email: p.email, nome: p.nome, foto: null }])))};
  let tk = null;
  const pegar = async () => (tk ??= (await (await fetch('/dev/token?quem=' + quem)).json()).token);
  window.FaLogin = {
    usuario: () => pessoas[quem],
    fetch: async (url, init = {}) => fetch(url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + (await pegar()) } }),
    entrar: () => location.reload(),
    sair: () => { localStorage.removeItem('dev:quem'); location.search = ''; },
    acabouDeEntrar: false,
  };
})();`;

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGEM);
  if (url.pathname === '/dev/token') {
    const quem = PESSOAS[url.searchParams.get('quem')] ? url.searchParams.get('quem') : 'ana';
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ token: token(quem) }));
  }
  if (url.pathname === '/dev/login.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(LOGIN_JS);
  }
  if (url.pathname.startsWith('/api/')) {
    req.headers['x-forwarded-proto'] = 'http';
    return tratar(req, res);
  }
  // estáticos de public/, com o index marcado como "nuvem" (igual ao build da Vercel)
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const arq = path.join(raiz, 'public', rel);
  if (!arq.startsWith(path.join(raiz, 'public')) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end('não achei'); }
  let corpo = fs.readFileSync(arq);
  if (rel === 'index.html') corpo = corpo.toString('utf8').replace('<link rel="stylesheet" href="estilo.css">', '<meta name="ofensiva-nuvem" content="1">\n  <script src="/dev/login.js"></script>\n  <link rel="stylesheet" href="estilo.css">');
  res.writeHead(200, { 'content-type': TIPOS[path.extname(arq)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(corpo);
});
await new Promise((ok) => servidor.listen(PORTA, ok));

// ---------- dados de exemplo ----------
async function api(quem, caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetchDeVerdade(`${ORIGEM}${caminho}`, {
    method: metodo,
    headers: { authorization: `Bearer ${token(quem)}`, 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status} ${JSON.stringify(j)}`);
  return j;
}

const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
let semente = 7;
const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);

/** Um estado com os hábitos dos 3 macros e ~3 semanas de registros (força = quanto a pessoa cumpre). */
function estadoDe(forca, { hojeTambem = true } = {}) {
  const habitos = [
    { id: 'hest', nome: 'Estudar', emoji: '📚', cor: '#8ec5f5', tipo: 'numero', criadoEm: somaDias(hoje, -30), metricas: [{ id: 'min', nome: 'Estudar', unidade: 'min', meta: 120, passos: [15] }] },
    { id: 'hzh', nome: 'Chinês', emoji: '🏮', cor: '#ff8a7a', tipo: 'simnao', criadoEm: somaDias(hoje, -30) },
    { id: 'hacad', nome: 'Academia', emoji: '🏋️', cor: '#ff8a65', tipo: 'simnao', criadoEm: somaDias(hoje, -30), tags: ['Push', 'Pull', 'Legs'], permiteDescanso: true },
    { id: 'hpassos', nome: 'Passos', emoji: '👟', cor: '#86d0c5', tipo: 'numero', criadoEm: somaDias(hoje, -30), metricas: [{ id: 'p', nome: 'Passos', unidade: 'passos', meta: 8000, passos: [1000] }] },
    { id: 'hdieta', nome: 'Dieta', emoji: '🥗', cor: '#a6dd8f', tipo: 'numero', criadoEm: somaDias(hoje, -30), metricas: [{ id: 'kcal', nome: 'Calorias', unidade: 'kcal', meta: 2000, limite: true, passos: [100] }] },
    { id: 'hagua', nome: 'Água', emoji: '💧', cor: '#8ec5f5', tipo: 'numero', criadoEm: somaDias(hoje, -30), metricas: [{ id: 'l', nome: 'Água', unidade: 'L', meta: 3, decimal: true, passos: [0.25] }] },
    { id: 'hcreat', nome: 'Creatina', emoji: '💊', cor: '#d6a6e6', tipo: 'simnao', criadoEm: somaDias(hoje, -30) },
  ];
  const dias = {};
  for (let i = 21; i >= (hojeTambem ? 0 : 1); i--) {
    const d = somaDias(hoje, -i);
    const f = i === 0 ? forca * 0.6 : forca;
    const v = {};
    if (rnd() < f) v.hest = { min: Math.round((60 + rnd() * 90) / 15) * 15 };
    if (rnd() < f) v.hzh = { feito: true };
    if (rnd() < f) v.hacad = { feito: true, tag: ['Push', 'Pull', 'Legs'][i % 3] };
    if (rnd() < f) v.hpassos = { p: Math.round(5000 + rnd() * 6000) };
    if (rnd() < f) v.hdieta = { kcal: Math.round(1700 + rnd() * 500) };
    if (rnd() < f) v.hagua = { l: Math.round((1.5 + rnd() * 2) * 4) / 4 };
    if (rnd() < f) v.hcreat = { feito: true };
    if (Object.keys(v).length) dias[d] = v;
  }
  return { perfil: { nome: '', limiar: 0.7 }, habitos, dias, onboardingFeito: true };
}

async function semear(quem, forca) {
  const { rev } = await api(quem, '/api/estado');
  await api(quem, '/api/estado', { metodo: 'PUT', corpo: { rev, estado: estadoDe(forca) } });
}

await semear('ana', 0.75);
await semear('bia', 0.85);
await semear('caio', 0.6);
const { grupo } = await api('bia', '/api/disputa/grupos', { metodo: 'POST', corpo: { nome: 'Os Imparáveis' } });
const { grupo: g2 } = await api('bia', `/api/disputa/grupos/${grupo.id}`);
await api('ana', `/api/disputa/convites/${g2.codigo}`, { metodo: 'POST' });
await api('caio', `/api/disputa/convites/${g2.codigo}`, { metodo: 'POST' });
await api('bia', '/api/disputa/bichinhos', { metodo: 'POST', corpo: { especie: 'raposa', nome: 'Pipoca', cor: '#ff9a3c', acessorio: 'laco' } });
await api('bia', '/api/disputa/bichinhos', { metodo: 'POST', corpo: { especie: 'pinguim', nome: 'Gelinho', cor: '#8ec5f5', acessorio: 'cachecol' } });
await api('caio', '/api/disputa/bichinhos', { metodo: 'POST', corpo: { especie: 'dragao', nome: 'Faísca', cor: '#a6dd8f', acessorio: 'faixa' } });
await api('ana', '/api/disputa/bichinhos', { metodo: 'POST', corpo: { especie: 'gato', nome: 'Mingau', cor: '#f4a3b0', acessorio: 'oculos' } });
// todo mundo "entrou" há 3 semanas: assim as semanas passadas fecham com troféu
const pg = await banco();
await pg.query(`UPDATE grupo_membros SET entrou_em = now() - interval '20 days'`);
await pg.query(`UPDATE grupos SET criado_em = now() - interval '20 days'`);
await api('bia', `/api/disputa/grupos/${grupo.id}`); // fecha as semanas passadas

// ---------- o Caio robô ----------
const ACOES = ['carinho', 'cutucar', 'torcer', 'provocar', 'festa'];
setInterval(async () => {
  try {
    const painel = await api('caio', `/api/disputa/grupos/${grupo.id}`);
    if (rnd() < 0.5) {
      const outros = painel.membros.filter((m) => m.id !== painel.eu && m.bichinhos.length);
      const m = outros[Math.floor(rnd() * outros.length)];
      if (m) await api('caio', `/api/disputa/grupos/${grupo.id}/interacoes`, { metodo: 'POST', corpo: { tipo: ACOES[Math.floor(rnd() * ACOES.length)], alvo: m.id, bicho: m.bichinhos[0].id } });
    } else {
      const { rev, estado } = await api('caio', '/api/estado');
      const d = (estado.dias[hoje] ??= {});
      const opcoes = [() => (d.hest = { min: Math.min(180, (d.hest?.min ?? 0) + 30) }), () => (d.hacad = { feito: true, tag: 'Pull' }), () => (d.hdieta = { kcal: 1900 }), () => (d.hagua = { l: Math.min(3, (d.hagua?.l ?? 0) + 0.5) }), () => (d.hcreat = { feito: true }), () => (d.hzh = { feito: true }), () => (d.hpassos = { p: Math.min(12000, (d.hpassos?.p ?? 0) + 2500) })];
      opcoes[Math.floor(rnd() * opcoes.length)]();
      await api('caio', '/api/estado', { metodo: 'PUT', corpo: { rev, estado } });
    }
  } catch (err) { console.error('robô:', err.message); }
}, 9000);

console.log(`Disputa de teste no ar: ${ORIGEM}/?quem=ana  (outras contas: ?quem=bia, ?quem=caio)`);
