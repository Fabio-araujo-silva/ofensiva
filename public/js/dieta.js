// Aba "Dieta": o dia da comida inteiro numa tela — saldo calórico (déficit ou
// superávit), de onde vem o gasto, os macros, a água e a creatina, as comidas
// lançadas e a semana. Conceitos do Shape (o app da dieta): meta − comida = o que
// resta, gasto em parcelas e saldo virando gordura (7.700 kcal por kg).
// Mostra o dia aberto (S.dia): voltar no tempo também corrige a dieta.
import { h, svg, ICONES, uid, somaDias, dataMedia, fmt, pct, numeroLivre, manterCampos, LETRAS_SEMANA, inicioSemana } from './util.js';
import { S, mudar, abrirModal, avisar } from './store.js';
import {
  METAS_PADRAO, consumoDoDia, gastoDoDia, saldoDoDia, saldoAcumulado, aguaDoDia, creatinaDoDia, habitosDaDieta, idadeEm, corpoCompleto, KCAL_POR_KG,
  FATOR_PADRAO, fatorDeAtividade,
} from './nutri.js';
import { cartaoPeso, cartaoFotos } from './corpo.js';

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

/**
 * O saldo do dia em destaque: déficit (verde) ou superávit (laranja) e, à direita, quanto da meta de
 * DÉFICIT já foi feito (é ela que acende a ofensiva da Dieta). Hoje o gasto é o de até agora.
 */
function cartaoSaldo(e, s) {
  const { consumo, gasto, meta, resta, metaDeficit, pDeficit } = s;
  const hoje = S.dia === S.hoje;
  // um dia que já passou sem nada lançado não tem saldo (não dá pra saber o que comeu); hoje é o de até agora
  const saldo = consumo.kcal > 0 || hoje ? s.saldo : null;
  const tipo = saldo == null ? null : s.tipo;
  const max = Math.max(consumo.kcal, gasto?.total ?? 0, meta, 1);
  const rotulo = tipo === 'deficit' ? 'déficit' : tipo === 'superavit' ? 'superávit' : tipo === 'equilibrio' ? 'no zero a zero' : 'saldo';
  const gramas = saldo == null ? null : Math.round((saldo / KCAL_POR_KG) * 1000);
  const parcial = gasto && gasto.fracao < 1;
  const agora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  // pra fechar o dia com a meta de déficit: o gasto do dia inteiro menos a meta
  const inteiro = hoje && gasto ? gastoDoDia(e, S.dia, { diaInteiro: true }) : null;
  const cabe = inteiro ? Math.max(0, inteiro.total - metaDeficit) : null;
  const pd = saldo == null ? null : pDeficit;
  return h('div', { class: `card dt-saldo ${tipo ?? 'sem-gasto'}` },
    h('div', { class: 'dt-saldo-topo' },
      h('div', null,
        h('div', { class: 'rotulo' }, saldo == null ? 'Comida do dia' : `${parcial ? 'Até agora' : 'Saldo'} · ${rotulo}`),
        h('div', { class: 'dt-saldo-num' }, saldo == null ? kcal(consumo.kcal) : `${sinal(saldo)} kcal`),
        h('p', { class: 'dt-saldo-sub' }, saldo == null
          ? gasto ? `O corpo gastou ≈ ${kcal(gasto.total)} nesse dia, mas nada foi lançado.` : 'Preencha peso, altura e sexo pra ver quanto o corpo gastou e o déficit do dia.'
          : [
            parcial ? `Até ${agora} o corpo gastou ≈ ${kcal(gasto.total)}. ` : '',
            tipo === 'deficit' ? `≈ ${fmt(Math.abs(gramas), 0)} g de gordura a menos.`
              : tipo === 'superavit' ? `Comeu mais do que gastou: ≈ ${fmt(gramas, 0)} g a mais.`
              : 'Comeu quase exatamente o que gastou.',
            cabe != null ? ` Pra fechar o dia com −${fmt(metaDeficit, 0)}, dá pra comer até ≈ ${kcal(cabe)} no total.` : '',
          ].join(''))),
      gasto
        ? h('div', { class: `dt-resta deficit ${pd != null && pd >= 1 ? 'batida' : ''}` },
            h('b', null, pd == null ? '—' : pct(pd)),
            h('span', null, 'da meta de déficit'),
            h('small', null, `meta −${fmt(metaDeficit, 0)} kcal`))
        : h('div', { class: `dt-resta ${resta < 0 ? 'passou' : ''}` },
            h('b', null, resta < 0 ? sinal(-resta) : fmt(resta, 0)),
            h('span', null, resta < 0 ? 'kcal acima da meta' : 'kcal ainda cabem'),
            h('small', null, `meta ${fmt(meta, 0)}`))),
    h('div', { class: 'dt-barras' },
      h('div', { class: 'dt-barra comeu' }, h('span', null, 'Comeu'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(consumo.kcal / max) * 100}%` } })), h('b', null, kcal(consumo.kcal))),
      gasto ? h('div', { class: 'dt-barra gastou' }, h('span', null, parcial ? 'Gastou até agora' : 'Gastou'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(gasto.total / max) * 100}%` } })), h('b', null, kcal(gasto.total))) : null,
      h('div', { class: 'dt-barra meta' }, h('span', null, 'Meta de comida'), h('div', { class: 'dt-trilho' }, h('i', { style: { width: `${(meta / max) * 100}%` } })), h('b', null, kcal(meta)))),
    !gasto ? h('button', { class: 'btn-primario dt-cta', onClick: abrirCorpo }, 'Preencher meu corpo') : null);
}

const PARCELAS = [
  { id: 'basal', nome: 'Basal', ajuda: 'o corpo parado (Harris-Benedict)', cor: '#8ec5f5' },
  { id: 'atividade', nome: 'Semana de treinos', ajuda: '', cor: '#ff8a65' },
  { id: 'passos', nome: 'Passos', ajuda: '', cor: '#86d0c5' },
  { id: 'andares', nome: 'Escadas', ajuda: '', cor: '#a6dd8f' },
];

/** De onde veio o gasto: uma barra empilhada com as parcelas e a lista delas. */
function cartaoGasto(gasto) {
  if (!gasto) return null;
  if (gasto.origem === 'shape') {
    return h('div', { class: 'card dt-gasto' },
      h('h3', null, 'Gasto do dia'),
      h('div', { class: 'dt-gasto-total' }, kcal(gasto.total)),
      h('p', { class: 'ajuda' }, 'Veio do Shape. Preencha o corpo aqui pra usar a conta da Ofensiva (basal × fator + passos e escadas).'),
      h('button', { class: 'btn-secundario', onClick: abrirCorpo }, 'Preencher meu corpo'));
  }
  const ajuda = (p) => (p.id === 'passos' ? `${fmt(gasto.qtdPassos, 0)} passos` : p.id === 'andares' ? `${fmt(gasto.qtdAndares, 0)} andares`
    : p.id === 'atividade' ? `basal × ${fmt(gasto.fator, 2)}: treinar a semana toda faz gastar mais todo dia` : p.ajuda);
  const partes = PARCELAS.filter((p) => gasto[p.id] > 0);
  return h('div', { class: 'card dt-gasto' },
    h('div', { class: 'dt-gasto-cab' }, h('h3', null, gasto.fracao < 1 ? 'Gasto até agora' : 'Gasto do dia'), h('div', { class: 'dt-gasto-total' }, kcal(gasto.total))),
    h('div', { class: 'dt-pilha', role: 'img', 'aria-label': partes.map((p) => `${p.nome} ${gasto[p.id]} kcal`).join(', ') },
      partes.map((p) => h('i', { style: { '--c': p.cor, flexGrow: String(gasto[p.id]) }, title: `${p.nome}: ${kcal(gasto[p.id])}` }))),
    h('ul', { class: 'dt-parcelas' }, partes.map((p) => h('li', { style: { '--c': p.cor } },
      h('i'),
      h('span', null, p.nome, h('small', null, ajuda(p))),
      h('b', null, fmt(gasto[p.id], 0))))),
    gasto.fracao < 1 ? h('p', { class: 'ajuda' }, `Até agora: basal e semana de treinos contam ${pct(gasto.fracao)} do dia (o resto vem com as horas). O treino de hoje não soma à parte: já está no fator.`)
      : h('p', { class: 'ajuda' }, 'O treino do dia não soma à parte: já está no fator da semana.'));
}

const MACROS_NUT = [
  { id: 'p', nome: 'Proteína', cor: '#ff8a7a', kcalG: 4 },
  { id: 'c', nome: 'Carboidrato', cor: '#f6c98b', kcalG: 4 },
  { id: 'g', nome: 'Gordura', cor: '#8ec5f5', kcalG: 9 },
];

/** Um anel de progresso (SVG) com o número no meio. */
function anel(valor, meta, cor, rotulo, unidade = 'g') {
  const r = 30, c = 2 * Math.PI * r;
  const f = meta > 0 ? Math.min(1, valor / meta) : 0;
  const passou = meta > 0 && valor > meta * 1.05;
  const el = h('div', { class: `dt-anel ${passou ? 'passou' : ''}`, style: { '--c': cor } });
  el.innerHTML = `<svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="${r}" class="fundo"/><circle cx="36" cy="36" r="${r}" class="cheio" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - f)).toFixed(1)}"/></svg>`;
  el.append(
    h('div', { class: 'dt-anel-meio' }, h('b', null, fmt(Math.round(valor), 0)), h('small', null, `/${fmt(meta, 0)}${unidade}`)),
    h('span', { class: 'dt-anel-rot' }, rotulo));
  return el;
}

/** Os macros do dia contra as metas, e a divisão das kcal entre eles. */
function cartaoMacros(e, consumo) {
  const metas = e.nutricao.metas;
  const kcalDe = MACROS_NUT.map((m) => (consumo[m.id] || 0) * m.kcalG);
  const totalM = kcalDe.reduce((a, b) => a + b, 0);
  return h('div', { class: 'card dt-macros' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Macros'), h('button', { class: 'btn-texto', onClick: abrirMetas }, 'metas')),
    h('div', { class: 'dt-aneis' }, MACROS_NUT.map((m) => anel(consumo[m.id] || 0, metas[m.id], m.cor, m.nome))),
    totalM > 0 ? h('div', { class: 'dt-divisao', role: 'img', 'aria-label': MACROS_NUT.map((m, i) => `${m.nome} ${pct(kcalDe[i] / totalM)} das kcal`).join(', ') },
      MACROS_NUT.map((m, i) => kcalDe[i] ? h('i', { style: { '--c': m.cor, flexGrow: String(kcalDe[i]) } }, h('span', null, pct(kcalDe[i] / totalM))) : null)) : null,
    consumo.semMacros
      ? h('p', { class: 'ajuda' }, consumo.origem === 'habito'
        ? 'As kcal vieram do hábito, sem macros. Lance as comidas aqui (ou pelo Shape) pra ver proteína, carbo e gordura.'
        : 'Algumas comidas não têm macros: o anel mostra só o que foi informado.')
      : null);
}

/** Água: um copo que enche, botões de somar e a meta. */
/** Os botões de água: os passos do hábito (ex.: 250 e 950 ml, a garrafa) ou, sem hábito, 250/500/750. */
function botoesAgua(agua) {
  const m = agua.par?.m;
  const ml = (q) => Math.round(q * (agua.fator || 1));
  const mais = m?.passos?.filter((q) => q > 0).length ? m.passos.filter((q) => q > 0).map(ml) : [250, 500, 750];
  const menos = m?.menos?.filter((q) => q > 0).length ? m.menos.filter((q) => q > 0).map(ml) : [Math.min(...mais)];
  return { mais, menos };
}

function cartaoAgua(agua) {
  const f = agua.metaMl ? Math.min(1, agua.ml / agua.metaMl) : 0;
  const litros = (ml) => `${fmt(ml / 1000, ml % 1000 ? 2 : 0)} L`;
  const { mais, menos } = botoesAgua(agua);
  return h('div', { class: `card dt-agua ${f >= 1 ? 'cheia' : ''}` },
    h('div', { class: 'dt-cab' }, h('h3', null, '💧 Água'), h('span', { class: 'dt-pilula' }, `${pct(f)}`)),
    h('div', { class: 'dt-agua-corpo' },
      h('div', { class: 'dt-copo', style: { '--f': f.toFixed(3) }, role: 'img', 'aria-label': `${litros(agua.ml)} de ${litros(agua.metaMl)}` },
        f > 0 ? h('div', { class: 'dt-copo-agua' }, h('i'), h('i')) : null),
      h('div', { class: 'dt-agua-info' },
        h('div', { class: 'dt-agua-num' }, h('b', null, litros(agua.ml)), h('span', null, ` de ${litros(agua.metaMl)}`)),
        h('p', { class: 'ajuda' }, f >= 1 ? 'Meta batida 🎉' : `Faltam ${litros(agua.metaMl - agua.ml)}${agua.par ? '' : ' (sem hábito de água: fica guardado na dieta)'}.`),
        h('div', { class: 'dt-agua-botoes' },
          mais.map((ml) => h('button', { class: 'btn-secundario', onClick: () => somarAgua(ml) }, `+${fmt(ml, 0)} ml`)),
          menos.map((ml) => h('button', { class: 'btn-texto', title: `Tirar ${fmt(ml, 0)} ml`, 'aria-label': `Tirar ${fmt(ml, 0)} ml`, disabled: agua.ml <= 0, onClick: () => somarAgua(-ml) }, `−${fmt(ml, 0)}`))))));
}

/** Creatina: tomou hoje? e há quantos dias seguidos. */
function cartaoCreatina(cr, e) {
  const g = e.nutricao.metas.creatinaG;
  return h('div', { class: `card dt-creatina ${cr.tomou ? 'tomou' : ''}` },
    h('div', { class: 'dt-cab' }, h('h3', null, '💊 Creatina'), cr.seguidos ? h('span', { class: 'dt-pilula' }, `🔥 ${cr.seguidos} ${cr.seguidos === 1 ? 'dia' : 'dias'}`) : null),
    h('button', { class: `dt-cr-botao ${cr.tomou ? 'on' : ''}`, 'aria-pressed': String(cr.tomou), onClick: alternarCreatina },
      h('span', { class: 'dt-cr-check' }, cr.tomou ? '✓' : ''),
      h('span', null, cr.tomou ? `Tomei ${fmt(g, 0)} g hoje` : `Tomar ${fmt(g, 0)} g`)),
    h('p', { class: 'ajuda' }, 'Todo dia, até no descanso: o que conta é a constância (o músculo satura em ~3–4 semanas).'));
}

/** As comidas do dia por refeição, com o formulário rápido de lançar. */
function cartaoComidas(e, consumo) {
  const nd = e.nutricao.dias[S.dia];
  const itens = nd?.itens ?? [];
  const lancar1 = (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget;
    const nome = f.nome.value.trim();
    const k = numeroLivre(f.kcal.value);
    if (!nome) { avisar('Diga o que comeu'); f.nome.focus(); return; }
    if (k == null || k < 0 || k > 5000) { avisar('Coloque as kcal (0 a 5.000)'); f.kcal.focus(); return; }
    const g = (campo) => { const n = numeroLivre(f[campo].value); return n != null && n >= 0 ? Math.round(n * 10) / 10 : null; };
    const p = g('p'), c = g('c'), gg = g('g');
    lancar({ nome: nome.slice(0, 60), refeicao: f.refeicao.value, kcal: Math.round(k), ...(p != null && { p }), ...(c != null && { c }), ...(gg != null && { g: gg }) });
    f.reset();
    f.refeicao.value = refeicaoAgora();
    f.nome.focus();
  };
  const form = h('form', { class: 'dt-form', onSubmit: lancar1 },
    h('select', { name: 'refeicao', 'aria-label': 'Refeição', 'data-campo': 'dt-ref' }, REFEICOES.map((r) => h('option', { value: r.id, selected: r.id === refeicaoAgora() }, r.nome))),
    h('input', { name: 'nome', type: 'text', placeholder: 'O que comeu? ex.: arroz e frango', maxlength: '60', autocomplete: 'off', 'data-campo': 'dt-nome', class: 'dt-f-nome' }),
    h('input', { name: 'kcal', type: 'text', inputmode: 'decimal', placeholder: 'kcal', 'aria-label': 'kcal', 'data-campo': 'dt-kcal', class: 'dt-f-num' }),
    h('input', { name: 'p', type: 'text', inputmode: 'decimal', placeholder: 'P g', 'aria-label': 'proteína em gramas', 'data-campo': 'dt-p', class: 'dt-f-num' }),
    h('input', { name: 'c', type: 'text', inputmode: 'decimal', placeholder: 'C g', 'aria-label': 'carboidrato em gramas', 'data-campo': 'dt-c', class: 'dt-f-num' }),
    h('input', { name: 'g', type: 'text', inputmode: 'decimal', placeholder: 'G g', 'aria-label': 'gordura em gramas', 'data-campo': 'dt-g', class: 'dt-f-num' }),
    h('button', { class: 'btn-primario dt-f-ok', type: 'submit', 'aria-label': 'Lançar comida', html: ICONES.mais }));
  const grupos = REFEICOES.map((r) => ({ r, lista: itens.filter((i) => (i.refeicao ?? 'lanche') === r.id) })).filter((g) => g.lista.length);
  return h('div', { class: 'card dt-comidas' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Comidas'), h('span', { class: 'dt-pilula' }, kcal(itens.reduce((a, i) => a + (Number(i.kcal) || 0), 0)))),
    form,
    grupos.length ? h('div', { class: 'dt-refeicoes' }, grupos.map(({ r, lista }) => h('div', { class: 'dt-ref' },
      h('div', { class: 'dt-ref-cab' }, h('b', null, r.nome), h('span', null, kcal(lista.reduce((a, i) => a + (Number(i.kcal) || 0), 0)))),
      h('ul', null, lista.map((i) => h('li', null,
        h('span', { class: 'dt-item-nome' }, i.nome),
        h('span', { class: 'dt-item-mac' }, [i.p != null ? `P ${fmt(i.p)}` : null, i.c != null ? `C ${fmt(i.c)}` : null, i.g != null ? `G ${fmt(i.g)}` : null].filter(Boolean).join(' · ')),
        h('b', null, fmt(i.kcal, 0)),
        h('button', { class: 'btn-texto dt-item-x', 'aria-label': `Apagar ${i.nome}`, onClick: () => apagarItem(i.id), html: ICONES.x }))))))) : null,
    consumo.origem === 'shape'
      ? h('p', { class: 'ajuda' }, `Do Shape: ${kcal(e.nutricao.dias[S.dia].shape.kcal)} lançadas lá. O que você lançar aqui soma por cima.`)
      : !itens.length ? h('p', { class: 'ajuda' }, 'Nada lançado ainda. As kcal daqui vão pro hábito da dieta (e pra Disputa).') : null);
}

/** A semana do saldo: barras pra cima (superávit) e pra baixo (déficit), e o acumulado em kg. */
function cartaoSemana(e) {
  const seg = inicioSemana(S.dia);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(seg, i));
  const ac = saldoAcumulado(e, dias.filter((d) => d <= S.hoje));
  const porDia = new Map(ac.lista.map((x) => [x.dia, x]));
  const max = Math.max(300, ...ac.lista.map((x) => Math.abs(x.saldo ?? 0)));
  return h('div', { class: 'card dt-semana' },
    h('div', { class: 'dt-cab' },
      h('h3', null, 'Semana'),
      ac.diasComConta ? h('span', { class: `dt-pilula ${ac.soma < 0 ? 'deficit' : 'superavit'}` }, `${sinal(ac.soma)} kcal · ${ac.kg > 0 ? '+' : ''}${fmt(ac.kg, 2)} kg`) : null),
    h('div', { class: 'dt-grafico', role: 'img', 'aria-label': 'Saldo calórico de cada dia da semana' },
      dias.map((d, i) => {
        const x = porDia.get(d);
        const s = x?.consumo.kcal > 0 ? x.saldo : null;
        const alt = s == null ? 0 : Math.abs(s) / max;
        return h('div', { class: `dt-col ${d === S.dia ? 'sel' : ''} ${d > S.hoje ? 'futuro' : ''}`, title: s == null ? dataMedia(d) : `${dataMedia(d)}: ${sinal(s)} kcal` },
          h('div', { class: 'dt-col-cima' }, s > 0 ? h('i', { class: 'superavit', style: { height: `${alt * 100}%` } }) : null),
          h('div', { class: 'dt-col-baixo' }, s < 0 ? h('i', { class: 'deficit', style: { height: `${alt * 100}%` } }) : null),
          h('span', null, LETRAS_SEMANA[i]));
      })),
    h('p', { class: 'ajuda' }, ac.diasComConta
      ? `${ac.diasComConta} ${ac.diasComConta === 1 ? 'dia' : 'dias'} com conta. ${ac.soma < 0 ? 'Déficit' : 'Superávit'} acumulado ≈ ${fmt(Math.abs(ac.kg), 2)} kg de gordura (7.700 kcal = 1 kg).`
      : 'O saldo aparece quando há comida lançada e o corpo preenchido.'));
}

// ---------------------------------------------------------------------
// ajustes: corpo e metas
// ---------------------------------------------------------------------

/**
 * Troca a meta de déficit (kcal/dia) e, com o corpo preenchido, recalcula as calorias pra comer
 * (gasto do dia − déficit, de 50 em 50), levando junto o teto do hábito da dieta.
 * → null (fora da faixa) ou { deficit, kcal } (kcal = null quando não dá pra saber o gasto).
 */
export function definirMetaDeDeficit(valor) {
  const def = Math.round(Number(valor));
  if (!(def >= 0 && def <= 2000)) return null;
  const gasto = gastoDoDia(S.estado, S.hoje, { diaInteiro: true });
  const kcal = gasto?.total ? Math.max(800, Math.round((gasto.total - def) / 50) * 50) : null;
  mudar((st) => {
    st.nutricao.metas = { ...st.nutricao.metas, deficit: def, ...(kcal ? { kcal } : {}) };
    const par = habitosDaDieta(st).kcal;
    if (kcal && par?.m.limite) par.m.meta = kcal;
  });
  return { deficit: def, kcal };
}

/** Peso, altura, sexo e nascimento: o mínimo pra calcular o gasto do dia. */
export function abrirCorpo() {
  const e = S.estado;
  const c = e.nutricao.corpo ?? {};
  const w = { sexo: c.sexo ?? '', peso: c.pesoKg ? fmt(c.pesoKg) : '', altura: c.alturaCm ? String(c.alturaCm) : '', nasc: e.perfil.nascimento || '', fator: fmt(fatorDeAtividade(c), 2) };
  const area = h('div', { class: 'dt-modal' });
  const desenhar = () => area.replaceChildren(
    h('p', { class: 'ajuda' }, 'Fica só na sua conta. O gasto do dia = fator × basal (Harris-Benedict) + passos e escadas. O fator conta a semana de treinos: quem treina gasta mais todo dia, até parado — por isso o treino do dia não soma à parte.'),
    h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Sexo (pra fórmula do basal)'),
      h('div', { class: 'segmentos' }, [['m', 'Masculino'], ['f', 'Feminino']].map(([v, rot]) =>
        h('button', { class: w.sexo === v ? 'on' : '', onClick: () => { w.sexo = v; desenhar(); } }, rot)))),
    h('div', { class: 'linha' },
      h('div', { class: 'campo cresce' }, h('label', null, 'Peso (kg)'), h('input', { type: 'text', inputmode: 'decimal', value: w.peso, placeholder: 'ex.: 80', onInput: (ev) => (w.peso = ev.target.value) })),
      h('div', { class: 'campo cresce' }, h('label', null, 'Altura (cm)'), h('input', { type: 'text', inputmode: 'numeric', value: w.altura, placeholder: 'ex.: 175', onInput: (ev) => (w.altura = ev.target.value) }))),
    h('div', { class: 'campo' }, h('label', null, 'Data de nascimento'), h('input', { type: 'date', class: 'entrada', value: w.nasc, max: S.hoje, min: '1900-01-01', onChange: (ev) => (w.nasc = ev.target.value) })),
    h('div', { class: 'campo' }, h('label', null, `Fator de atividade (padrão ${fmt(FATOR_PADRAO, 1)}: treina a semana toda)`),
      h('input', { type: 'text', inputmode: 'decimal', value: w.fator, placeholder: fmt(FATOR_PADRAO, 1), onInput: (ev) => (w.fator = ev.target.value) })));
  desenhar();
  const salvar = () => {
    const peso = numeroLivre(w.peso), altura = numeroLivre(w.altura);
    if (!w.sexo) return avisar('Escolha o sexo');
    if (!(peso >= 25 && peso <= 350)) return avisar('Peso entre 25 e 350 kg');
    if (!(altura >= 100 && altura <= 250)) return avisar('Altura entre 100 e 250 cm');
    if (!w.nasc || !(idadeEm(w.nasc, S.hoje) >= 10)) return avisar('Coloque a data de nascimento');
    const fator = w.fator.trim() ? numeroLivre(w.fator) : FATOR_PADRAO;
    if (!(fator >= 1 && fator <= 2.5)) return avisar('Fator de atividade entre 1 e 2,5');
    mudar((st) => {
      st.nutricao.corpo = { ...st.nutricao.corpo, sexo: w.sexo, pesoKg: Math.round(peso * 10) / 10, alturaCm: Math.round(altura), fator: Math.round(fator * 100) / 100 };
      st.perfil.nascimento = w.nasc;
    });
    modal.fechar();
    avisar('Corpo salvo: o saldo do dia já aparece');
  };
  const modal = abrirModal('Seu corpo', area, { pe: [h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Cancelar'), h('button', { class: 'btn-primario', onClick: salvar }, 'Salvar')] });
}

const CAMPOS_META = [
  { id: 'deficit', rot: 'Déficit do dia', un: 'kcal', min: 0, max: 2000 },
  { id: 'kcal', rot: 'Calorias pra comer', un: 'kcal', min: 800, max: 6000 },
  { id: 'p', rot: 'Proteína', un: 'g', min: 0, max: 500 },
  { id: 'c', rot: 'Carboidrato', un: 'g', min: 0, max: 900 },
  { id: 'g', rot: 'Gordura', un: 'g', min: 0, max: 300 },
  { id: 'aguaMl', rot: 'Água', un: 'ml', min: 500, max: 8000 },
  { id: 'creatinaG', rot: 'Creatina', un: 'g', min: 1, max: 20 },
];

/**
 * As metas do dia. A de DÉFICIT é a que acende a ofensiva da Dieta (déficit feito ÷ meta, com a mesma meta
 * do dia dos outros hábitos). "Calcular calorias": o gasto do dia inteiro de hoje menos o déficit.
 * "Calcular pelo peso": 2 g/kg de proteína, 0,8 g/kg de gordura e o resto em carbo.
 */
export function abrirMetas() {
  const e = S.estado;
  const w = Object.fromEntries(CAMPOS_META.map((c) => [c.id, String(e.nutricao.metas[c.id] ?? METAS_PADRAO[c.id])]));
  const area = h('div', { class: 'dt-modal' });
  const peso = e.nutricao.corpo?.pesoKg;
  const gastoHoje = gastoDoDia(e, S.hoje, { diaInteiro: true });
  const desenhar = () => area.replaceChildren(
    h('p', { class: 'ajuda' }, 'A ofensiva da Dieta acende pelo déficit: quanto você comeu abaixo do que o corpo gastou (fator × basal + passos e escadas). Bater a meta do dia (a mesma dos outros hábitos) dessa conta já vale.'),
    h('div', { class: 'dt-metas-grade' }, CAMPOS_META.map((c) => h('div', { class: 'campo' },
      h('label', null, `${c.rot} (${c.un})`),
      h('input', { type: 'text', inputmode: 'decimal', value: w[c.id], onInput: (ev) => (w[c.id] = ev.target.value) })))),
    gastoHoje ? h('button', { class: 'btn-secundario', onClick: () => {
      const def = numeroLivre(w.deficit) ?? METAS_PADRAO.deficit;
      w.kcal = String(Math.max(800, Math.round((gastoHoje.total - def) / 50) * 50));
      desenhar();
    } }, `Calcular calorias pelo déficit (hoje o corpo gasta ≈ ${fmt(gastoHoje.total, 0)} kcal)`) : null,
    peso ? h('button', { class: 'btn-secundario', onClick: () => {
      const kc = numeroLivre(w.kcal) || METAS_PADRAO.kcal;
      const p = Math.round(peso * 2), g = Math.round(peso * 0.8);
      Object.assign(w, { p: String(p), g: String(g), c: String(Math.max(0, Math.round((kc - p * 4 - g * 9) / 4))) });
      desenhar();
    } }, `Calcular macros pelo peso (${fmt(peso)} kg)`) : h('p', { class: 'ajuda' }, 'Preencha o corpo pra calcular os macros pelo peso.'),
    h('p', { class: 'ajuda' }, 'Se o Shape mandar a meta de calorias do dia, ela vale no lugar desta.'));
  desenhar();
  const salvar = () => {
    const novas = {};
    for (const c of CAMPOS_META) {
      const n = numeroLivre(w[c.id]);
      if (n == null || n < c.min || n > c.max) return avisar(`${c.rot}: entre ${fmt(c.min, 0)} e ${fmt(c.max, 0)} ${c.un}`);
      novas[c.id] = Math.round(n);
    }
    mudar((st) => {
      st.nutricao.metas = { ...st.nutricao.metas, ...novas };
      // o hábito da dieta guarda o mesmo teto de kcal (vale quando não dá pra saber o gasto)
      const par = habitosDaDieta(st).kcal;
      if (par?.m.limite) par.m.meta = novas.kcal;
    });
    modal.fechar();
  };
  const modal = abrirModal('Metas da dieta', area, { pe: [h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Cancelar'), h('button', { class: 'btn-primario', onClick: salvar }, 'Salvar')] });
}

// ---------------------------------------------------------------------
// a seção
// ---------------------------------------------------------------------
export function renderDieta() {
  const raiz = document.getElementById('dieta');
  if (!raiz) return;
  manterCampos(raiz, () => desenhar(raiz));
}

function desenhar(raiz) {
  const e = S.estado;
  const s = saldoDoDia(e, S.dia);
  const passado = S.dia !== S.hoje;
  raiz.replaceChildren(
    h('div', { class: 'cabecalho-secao' },
      h('h2', { class: 'secao' }, 'Dieta'),
      h('span', { class: 'nota-dia' }, passado ? dataMedia(S.dia) : 'hoje'),
      h('div', { class: 'dt-acoes' },
        h('button', { class: 'btn-texto', onClick: abrirCorpo }, 'corpo'),
        h('button', { class: 'btn-texto', onClick: abrirMetas }, 'metas'))),
    h('div', { class: 'dt-grade' },
      h('div', { class: 'dt-col-a' }, cartaoSaldo(e, s), cartaoMacros(e, s.consumo), cartaoComidas(e, s.consumo)),
      h('div', { class: 'dt-col-b' }, cartaoPeso(e), cartaoAgua(aguaDoDia(e, S.dia)), cartaoCreatina(creatinaDoDia(e, S.dia), e), cartaoGasto(s.gasto), cartaoSemana(e), cartaoFotos())));
}
