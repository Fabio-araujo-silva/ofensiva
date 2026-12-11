// Leitura diária do mapa do HSK, sem precisar abrir a Ofensiva: lê o Anki (uma cópia), guarda em
// dados/hsk-mapa.json e envia pro app online se OFENSIVA_NUVEM_URL/TOKEN estiverem no .env.
//
//   npm run hsk:diario            (a tarefa agendada do Windows roda isto uma vez por dia)
//
// Cada execução acrescenta uma linha em dados/hsk-diario.log.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configHsk, criarHsk } from '../lib/hsk-servidor.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(RAIZ, '.env')); } catch { /* sem .env */ }
const DADOS = path.resolve(RAIZ, process.env.OFENSIVA_DADOS || 'dados');
const LOG = path.join(DADOS, 'hsk-diario.log');

const cfg = configHsk(process.env, DADOS);
if (!cfg) {
  console.error('OFENSIVA_ANKI não está no .env: nada a fazer.');
  process.exit(1);
}
const hsk = criarHsk(cfg);
await hsk.carregarCache();
await hsk.atualizar(true);

const st = hsk.estado;
const est = st.mapa ? st.mapa.niveis.reduce((a, n) => a + n.estudadas, 0) : 0;
const tot = st.mapa ? st.mapa.niveis.reduce((a, n) => a + n.total, 0) : 0;
const linha = [
  new Date().toLocaleString('sv-SE'),
  st.erro ? `ERRO ao ler o Anki: ${st.erro}` : `${est}/${tot} palavras estudadas`,
  !cfg.nuvem ? 'app online: não configurado' : st.erroEnvio ? `ERRO ao enviar: ${st.erroEnvio}` : 'enviado pro app online',
].join(' · ');
console.log(linha);

// log curto: só as últimas 400 linhas
let antigo = '';
try { antigo = await fs.readFile(LOG, 'utf8'); } catch {}
const linhas = (antigo + linha + '\n').split('\n').filter(Boolean).slice(-400);
await fs.mkdir(DADOS, { recursive: true });
await fs.writeFile(LOG, linhas.join('\n') + '\n', 'utf8');
process.exit(st.erro || st.erroEnvio ? 1 : 0);
