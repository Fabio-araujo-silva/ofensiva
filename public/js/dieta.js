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

// ---------------------------------------------------------------------
// cartões
// ---------------------------------------------------------------------

/** O saldo do dia em destaque: déficit (verde) ou superávit (laranja), e o que resta da meta. */
function cartaoSaldo(s) {
  const { consumo, gasto, saldo, tipo, meta, resta } = s;
  const max = Math.max(consumo.kcal, gasto?.total ?? 0, meta, 1);
  const rotulo = tipo === 'deficit' ? 'déficit' : tipo === 'superavit' ? 'superávit' : tipo === 'equilibrio' ? 'no zero a zero' : 'saldo';
  const gramas = saldo == null ? null : Math.round((saldo / KCAL_POR_KG) * 1000);
  return h('div', { class: `card dt-saldo ${tipo ?? 'sem-gasto'}` },
    h('div', { class: 'dt-saldo-topo' },
      h('div', null,
        h('div', { class: 'rotulo' }, saldo == null ? 'Comida do dia' : `Saldo · ${rotulo}`),
        h('div', { class: 'dt-saldo-num' }, saldo == null ? kcal(consumo.kcal) : `${sinal(saldo)} kcal`),
        h('p', { class: 'dt-saldo-sub' }, saldo == null
          ? 'Preencha peso, altura e sexo pra ver quanto o corpo gastou e o saldo do dia.'
          : tipo === 'deficit' ? `Comeu menos do que gastou: ≈ ${fmt(Math.abs(gramas), 0)} g de gordura a menos.`
          : tipo === 'superavit' ? `Comeu mais do que gastou: ≈ ${fmt(gramas, 0)} g a mais.`
          : 'Comeu quase exatamente o que gastou.')),
      h('div', { class: `dt-resta ${resta < 0 ? 'passou' : ''}` },
        h('b', null, resta < 0 ? sinal(-resta) : fmt(resta, 0)),
        h('span', null, resta < 0 ? 'kcal acima da meta' : 'kcal ainda cabem'),
        h('small', null, `meta ${fmt(meta, 0)}`))),
    h('div', { class: 'dt-barras' },
      h('div', { class: 'dt-barra comeu' }, h('span', null, 'Comeu'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(consumo.kcal / max) * 100}%` } })), h('b', null, kcal(consumo.kcal))),
      gasto ? h('div', { class: 'dt-barra gastou' }, h('span', null, 'Gastou'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(gasto.total / max) * 100}%` } })), h('b', null, kcal(gasto.total))) : null,
      h('div', { class: 'dt-barra meta' }, h('span', null, 'Meta'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(meta / max) * 100}%` } })), h('b', null, kcal(meta)))),
    saldo == null ? h('button', { class: 'btn-primario dt-cta', onClick: abrirCorpo }, 'Preencher meu corpo') : null);
}
