// Gera a chave do PC de uma conta direto no banco online e grava no .env deste computador
// (OFENSIVA_NUVEM_URL + OFENSIVA_NUVEM_TOKEN), sem mostrar a chave na tela.
// É o mesmo que "Gerar chave do PC" nos Ajustes do app online, pra quem tem o banco (dono do app).
//
//   node scripts/chave-pc.mjs --url https://seu-app.vercel.app [email]
//
// Sem e-mail, usa o primeiro admin (OFENSIVA_ADMINS). Lê DATABASE_URL do .env.local (vercel env pull).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['.env.local', '.env']) { try { process.loadEnvFile(path.join(RAIZ, f)); } catch {} }

const args = process.argv.slice(2);
const iUrl = args.indexOf('--url');
const url = (iUrl >= 0 ? args[iUrl + 1] : process.env.OFENSIVA_NUVEM_URL || '').replace(/\/+$/, '');
const emailArg = args.filter((a, i) => !a.startsWith('--') && i !== iUrl + 1)[0];
if (!/^https:\/\//.test(url)) {
  console.error('uso: node scripts/chave-pc.mjs --url https://seu-app.vercel.app [email]');
  process.exit(1);
}

const { ADMINS } = await import('../nuvem/api.js');
const { banco, transacao } = await import('../nuvem/banco.js');
const { gerarChavePc } = await import('../nuvem/chaves.js');
const email = (emailArg || [...ADMINS][0] || '').toLowerCase();

const chave = await transacao(async (c) => {
  const u = (await c.query('SELECT id FROM usuarios WHERE email = $1', [email])).rows[0];
  if (!u) throw new Error('essa conta ainda não entrou no app online');
  return gerarChavePc(c, u.id);
});
await (await banco()).end();

// grava no .env (troca as linhas se já existirem)
const arq = path.join(RAIZ, '.env');
let env = fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8') : '';
const definir = (k, v) => {
  const re = new RegExp(`^${k}=.*$`, 'm');
  env = re.test(env) ? env.replace(re, `${k}=${v}`) : `${env.replace(/\n?$/, '\n')}${k}=${v}\n`;
};
if (!/OFENSIVA_NUVEM_TOKEN=/.test(env)) env = `${env.replace(/\n?$/, '\n')}\n# mapa do HSK: o PC envia a leitura do Anki pra sua conta no app online\n`;
definir('OFENSIVA_NUVEM_URL', url);
definir('OFENSIVA_NUVEM_TOKEN', chave);
fs.writeFileSync(arq, env, 'utf8');
console.log(`✓ chave do PC gerada e gravada no .env (envia pra ${url}). A chave antiga, se havia, parou de valer.`);
