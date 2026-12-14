// Aba "Dieta": o dia da comida inteiro numa tela — saldo calórico (déficit ou
// superávit), de onde vem o gasto, os macros, a água e a creatina, as comidas
// lançadas e a semana. Conceitos do Shape (o app da dieta): meta − comida = o que
// resta, gasto em parcelas e saldo virando gordura (7.700 kcal por kg).
// Mostra o dia aberto (S.dia): voltar no tempo também corrige a dieta.
import { h, svg, ICONES, uid, somaDias, dataMedia, fmt, pct, numeroLivre, manterCampos, LETRAS_SEMANA, inicioSemana } from './util.js';
import { S, mudar, abrirModal, avisar } from './store.js';
import {
  METAS_PADRAO, consumoDoDia, gastoDoDia, saldoDoDia, saldoAcumulado, aguaDoDia, creatinaDoDia, habitosDaDieta, idadeEm, corpoCompleto, KCAL_POR_KG,
} from './nutri.js';

const kcal = (n) => `${fmt(Math.round(n), 0)} kcal`;
const sinal = (n) => (n > 0 ? `+${fmt(Math.round(n), 0)}` : n < 0 ? `−${fmt(Math.abs(Math.round(n)), 0)}` : '0');
const REFEICOES = [
  { id: 'cafe', nome: 'Café da manhã' },
  { id: 'almoco', nome: 'Almoço' },
  { id: 'lanche', nome: 'Lanche' },
  { id: 'jantar', nome: 'Jantar' },
  { id: 'ceia', nome: 'Ceia' },
];
const refeicaoAgora = () => { const hr = new Date().getHours(); return hr < 10 ? 'cafe' : hr < 15 ? 'almoco' : hr < 18 ? 'lanche' : hr < 22 ? 'jantar' : 'ceia'; };
