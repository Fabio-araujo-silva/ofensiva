// Monta .vercel/output (Build Output API v3) da versão online da Ofensiva:
//   - public/ como estático, com o index.html marcado como "nuvem" e o login.js da vitrine;
//   - a /api inteira numa função Node (nuvem/vercel.js), empacotada com esbuild.
// Uso: npm run build:vercel  →  npx vercel deploy --prebuilt --prod --yes
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const saida = join(raiz, '.vercel', 'output');
const estatico = join(saida, 'static');
const funcao = join(saida, 'functions', 'api.func');
rmSync(saida, { recursive: true, force: true });
mkdirSync(funcao, { recursive: true });

// 1. estáticos (o modo local continua servindo public/ como está)
cpSync(join(raiz, 'public'), estatico, { recursive: true });
const NUVEM = '<meta name="ofensiva-nuvem" content="1">\n  <script src="https://fabio-araujo.vercel.app/login.js"></script>\n  ';
const indice = readFileSync(join(estatico, 'index.html'), 'utf8');
if (!indice.includes('<link rel="stylesheet" href="estilo.css">')) throw new Error('index.html mudou: ajuste o ponto de injeção');
writeFileSync(join(estatico, 'index.html'), indice.replace('<link rel="stylesheet" href="estilo.css">', `${NUVEM}<link rel="stylesheet" href="estilo.css">`));

// 2. a API numa função
await build({
  entryPoints: [join(raiz, 'nuvem', 'vercel.js')],
  outfile: join(funcao, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['pg-native'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
writeFileSync(
  join(funcao, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2),
);

// 3. rotas
writeFileSync(
  join(saida, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/(.*)$', headers: { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' }, continue: true },
        { src: '^/api(/.*)?$', dest: '/api' },
        { src: '^/admin/?$', dest: '/admin.html' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('pronto:', saida);
