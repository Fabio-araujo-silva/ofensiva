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

// ---------------------------------------------------------------------
// mudanças (sempre no dia aberto)
// ---------------------------------------------------------------------
const diaNut = (e) => (e.nutricao.dias[S.dia] ??= { itens: [] });

/** Soma (ou tira) kcal no hábito da dieta, pra ele acompanhar o que foi lançado aqui. */
function somarNoHabito(e, delta) {
  const par = habitosDaDieta(e).kcal;
  if (!par || !delta) return;
  const d = (e.dias[S.dia] ??= {});
  const atual = Number(d[par.h.id]?.[par.m.id]) || 0;
  const novo = Math.max(0, Math.round(atual + delta));
  if (novo) d[par.h.id] = { ...(d[par.h.id] ?? {}), [par.m.id]: novo };
  else delete d[par.h.id];
  if (!Object.keys(d).length) delete e.dias[S.dia];
}

function lancar(item) {
  mudar((e) => {
    diaNut(e).itens.push({ id: 'c' + uid(), em: Date.now(), ...item });
    somarNoHabito(e, item.kcal);
  });
}

function apagarItem(id) {
  mudar((e) => {
    const nd = diaNut(e);
    const item = nd.itens.find((i) => i.id === id);
    if (!item) return;
    nd.itens = nd.itens.filter((i) => i.id !== id);
    somarNoHabito(e, -item.kcal);
  });
}

/** Água em ml (negativo tira). Vai no hábito de água (na unidade dele) ou, sem hábito, na própria dieta. */
function somarAgua(ml) {
  mudar((e) => {
    const { par, fator } = aguaDoDia(e, S.dia);
    if (par) {
      const d = (e.dias[S.dia] ??= {});
      const atual = Number(d[par.h.id]?.[par.m.id]) || 0;
      const novo = Math.max(0, Math.round((atual + ml / fator) * 100) / 100);
      if (novo) d[par.h.id] = { ...(d[par.h.id] ?? {}), [par.m.id]: novo };
      else delete d[par.h.id];
      if (!Object.keys(d).length) delete e.dias[S.dia];
    } else {
      const nd = diaNut(e);
      nd.aguaMl = Math.max(0, (Number(nd.aguaMl) || 0) + ml);
    }
  });
}

/** Creatina do dia: marca/desmarca no hábito (ou na dieta, sem hábito). */
function alternarCreatina() {
  mudar((e) => {
    const h = habitosDaDieta(e).creatina;
    if (h) {
      const d = (e.dias[S.dia] ??= {});
      if (d[h.id]?.feito) delete d[h.id];
      else d[h.id] = { feito: true };
      if (!Object.keys(d).length) delete e.dias[S.dia];
    } else {
      const nd = diaNut(e);
      nd.creatina = !nd.creatina;
    }
  });
}
