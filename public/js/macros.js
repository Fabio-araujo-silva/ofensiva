// Os 3 macros da ofensiva: Estudo, Treino e Dieta.
// Cada hábito cai em um macro (ou fica de fora, como dormir). Cada macro tem a
// própria ofensiva e o próprio % do dia, e é isso que a Disputa compara.
// Tudo aqui é puro (sem DOM): roda no navegador e no servidor da versão online.
import { somaDias, inicioSemana } from './util.js';
import { ativos, notaDia, okGeral, inicioHabito, contaSequencia, maiorSequencia } from './habitos.js';

export const MACROS = [
  { id: 'estudo', nome: 'Estudo', emoji: '📚', cor: '#8ec5f5' },
  { id: 'treino', nome: 'Treino', emoji: '🏋️', cor: '#ff8a65' },
  { id: 'dieta', nome: 'Dieta', emoji: '🥗', cor: '#a6dd8f' },
];
export const IDS_MACROS = MACROS.map((m) => m.id);
export const macroPorId = (id) => MACROS.find((m) => m.id === id) ?? null;
