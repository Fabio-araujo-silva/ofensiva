// Dieta do dia: o que entrou (comida e macros), o que o corpo gastou e o saldo.
// Gasto = fator de atividade (1,3: a semana de treinos) × basal de Harris-Benedict + o cardio
// do dia (passos e escadas). Treino individual não soma: já está no fator.
// Tudo puro (sem DOM): também roda no servidor da versão online.
//
// Onde fica no estado:
//   e.nutricao.corpo  = { sexo, pesoKg, alturaCm, fator }   (a idade sai do perfil.nascimento; fator padrão 1,3)
//   e.nutricao.metas  = { kcal, p, c, g, aguaMl, creatinaG, deficit }   (deficit = kcal/dia abaixo do gasto: a meta da Dieta)
//   e.nutricao.dias[dia] = { itens: [{ id, nome, kcal, p, c, g, refeicao, em }], shape: { kcal, p, c, g, gasto, meta, em } }
import { somaDias, diffDias } from './util.js';

/** 1 kg de gordura corporal ≈ 7.700 kcal. */
export const KCAL_POR_KG = 7700;

export const METAS_PADRAO = { kcal: 2000, p: 150, c: 200, g: 60, aguaMl: 3000, creatinaG: 5, deficit: 500 };

// ---------- o relógio: quanto do dia já passou ----------
// O déficit de hoje é o de até agora: o basal vai acumulando ao longo do dia (de manhã, sem comer,
// ele ainda não é o do dia inteiro). No navegador vale o relógio de quem usa; no servidor
// (a Vercel roda em UTC) vale o horário de Brasília.
const FUSO = 'America/Sao_Paulo';
function agoraLocal() {
  const d = new Date();
  if (typeof document !== 'undefined') {
    const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { dia, min: d.getHours() * 60 + d.getMinutes() };
  }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
let relogio = agoraLocal;
/** Troca o relógio (testes): f() → { dia: 'AAAA-MM-DD', min: minutos desde a meia-noite }. Sem f, volta o de verdade. */
export const definirRelogio = (f) => { relogio = f ?? agoraLocal; limparCacheNutri(); };
/** Quanto do dia já passou: 1 nos dias que já foram, 0 nos que vêm e a fração do relógio hoje. */
export function fracaoDoDia(dia) {
  const { dia: hoje, min } = relogio();
  return dia < hoje ? 1 : dia > hoje ? 0 : Math.min(1, Math.max(0, min / 1440));
}

/** Deixa e.nutricao no formato atual (sem apagar nada do que já existe). */
export function normalizarNutricao(e) {
  const n = e.nutricao && typeof e.nutricao === 'object' ? e.nutricao : {};
  n.corpo = n.corpo && typeof n.corpo === 'object' ? n.corpo : {};
  n.metas = { ...METAS_PADRAO, ...(n.metas && typeof n.metas === 'object' ? n.metas : {}) };
  n.dias = n.dias && typeof n.dias === 'object' ? n.dias : {};
  for (const d of Object.values(n.dias)) if (d && !Array.isArray(d.itens)) d.itens = [];
  // pesagens: { 'AAAA-MM-DD': kg }
  const pesos = n.pesos && typeof n.pesos === 'object' ? n.pesos : {};
  for (const [d, kg] of Object.entries(pesos)) if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(Number(kg) >= 25 && Number(kg) <= 350)) delete pesos[d];
  n.pesos = pesos;
  e.nutricao = n;
  return n;
}

/** Idade completa num dia, pela data de nascimento (AAAA-MM-DD). */
export function idadeEm(nascimento, dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento || '') || !dia) return null;
  let anos = Number(dia.slice(0, 4)) - Number(nascimento.slice(0, 4));
  if (dia.slice(5) < nascimento.slice(5)) anos--;
  return anos >= 10 && anos <= 110 ? anos : null;
}

/** O corpo tem o bastante pra fórmula? (peso, altura, sexo e idade) */
export const corpoCompleto = (corpo, idade) => corpo?.pesoKg > 0 && corpo?.alturaCm > 0 && (corpo.sexo === 'm' || corpo.sexo === 'f') && idade > 0;

/** Basal em 24 h — Harris-Benedict (1918): 66,47 + 13,75·peso + 5·altura − 6,8·idade (mulheres: 655,1 + 9,563·peso + 1,85·altura − 4,676·idade). */
export const basal = ({ sexo, pesoKg, alturaCm }, idade) => Math.round(sexo === 'f'
  ? 655.1 + 9.563 * pesoKg + 1.85 * alturaCm - 4.676 * idade
  : 66.47 + 13.75 * pesoKg + 5 * alturaCm - 6.8 * idade);

/**
 * O multiplicador de atividade: o corpo gasta mais todo dia (até parado) por treinar a semana toda.
 * 1,3 por padrão (ajustável no corpo). Por isso um treino NÃO soma gasto no dia em que acontece.
 */
export const FATOR_PADRAO = 1.3;
export const fatorDeAtividade = (corpo) => {
  const f = Number(corpo?.fator);
  return f >= 1 && f <= 2.5 ? f : FATOR_PADRAO;
};

/** kcal líquidas por passo: ~0,5 kcal por kg por km, com o passo de ~41,5% da altura. */
export const kcalPorPasso = ({ pesoKg, alturaCm, sexo }) => (0.5 * pesoKg * (alturaCm / 100) * (sexo === 'f' ? 0.413 : 0.415)) / 1000;

/** kcal por andar subido (~3 m), com 25% de eficiência muscular. */
export const kcalPorAndar = ({ pesoKg }) => (pesoKg * 9.81 * 3) / 4184 / 0.25;

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const vivos = (e) => (e.habitos || []).filter((h) => h && !h.arquivado);
function metricaCom(e, teste) {
  for (const h of vivos(e)) for (const m of h.metricas || []) if (m?.id && teste(h, m)) return { h, m };
  return null;
}

/**
 * Os hábitos que conversam com a dieta, achados pelo formato (cada pessoa monta os seus):
 * calorias, água, creatina, passos, andares e o treino de academia.
 */
const CACHE = { e: null, habitos: null, n: -1, achados: null, dieta: new Map(), pesos: null, listaPesos: [] };
/** Esquece o que foi calculado (o estado mudou): chamado junto do limparCache dos hábitos. */
export function limparCacheNutri() { CACHE.e = null; CACHE.achados = null; CACHE.dieta.clear(); CACHE.pesos = null; }

export function habitosDaDieta(e) {
  if (CACHE.achados && CACHE.e === e && CACHE.habitos === e.habitos && CACHE.n === (e.habitos?.length ?? 0)) return CACHE.achados;
  if (CACHE.e !== e) CACHE.dieta.clear();
  Object.assign(CACHE, { e, habitos: e.habitos, n: e.habitos?.length ?? 0, achados: acharHabitosDaDieta(e) });
  return CACHE.achados;
}

function acharHabitosDaDieta(e) {
  const un = (m) => sem(m.unidade);
  const rot = (h, m) => sem(`${h.nome} ${m.nome ?? ''}`);
  const kcal = metricaCom(e, (h, m) => un(m) === 'kcal' && m.limite && !/gast|queim|cardio|exerc|trein|corr/.test(rot(h, m)))
    ?? metricaCom(e, (h, m) => un(m) === 'kcal' && /diet|calor|comid|aliment/.test(rot(h, m)));
  const agua = metricaCom(e, (h, m) => ['ml', 'l', 'litro', 'litros'].includes(un(m)) && /agua|hidrat/.test(rot(h, m)));
  const passos = metricaCom(e, (h, m) => /passo/.test(`${un(m)} ${rot(h, m)}`));
  const andares = metricaCom(e, (h, m) => /andar|escada|degrau/.test(`${un(m)} ${rot(h, m)}`));
  const creatina = vivos(e).find((h) => /creatin/.test(sem(h.nome))) ?? null;
  const treino = vivos(e).find((h) => h.tipo === 'simnao' && /academ|trein|muscul|gym|malha/.test(sem(h.nome))) ?? null;
  return { kcal, agua, passos, andares, creatina, treino };
}

/**
 * Os hábitos que moram numa aba própria e por isso saem da lista de Hábitos (nada aparece duas vezes):
 * água, creatina e as kcal da dieta na aba Dieta; a academia e o cardio (passos/escadas) na aba Treino.
 * → Map(id do hábito → 'dieta' | 'treino')
 */
export function habitosComAba(e) {
  const hs = habitosDaDieta(e);
  const abas = new Map();
  for (const x of [hs.kcal?.h, hs.agua?.h, hs.creatina]) if (x) abas.set(x.id, 'dieta');
  for (const x of habitosDoTreino(e)) abas.set(x.id, 'treino');
  return abas;
}

/** Os hábitos que moram na aba Treino: a academia e o cardio (passos e escadas), sem repetir. */
export function habitosDoTreino(e) {
  const hs = habitosDaDieta(e);
  return [...new Set([hs.treino, hs.passos?.h, hs.andares?.h].filter(Boolean))];
}

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * O que entrou no dia: { kcal, p, c, g, itens, origem }.
 * Soma o que veio do Shape com o que foi lançado aqui. As kcal digitadas direto
 * no hábito da dieta também valem: fica o maior dos dois (nunca conta duas vezes).
 */
export function consumoDoDia(e, dia) {
  const d = e.nutricao?.dias?.[dia];
  const itens = Array.isArray(d?.itens) ? d.itens : [];
  const t = { kcal: 0, p: 0, c: 0, g: 0 };
  for (const fonte of [...itens, d?.shape].filter(Boolean)) for (const k of Object.keys(t)) t[k] += Math.max(0, Number(fonte[k]) || 0);
  const hk = habitosDaDieta(e).kcal;
  const noHabito = hk ? Math.max(0, Number(e.dias?.[dia]?.[hk.h.id]?.[hk.m.id]) || 0) : 0;
  const origem = d?.shape ? 'shape' : itens.length ? 'manual' : noHabito ? 'habito' : null;
  return { kcal: Math.round(Math.max(t.kcal, noHabito)), p: r1(t.p), c: r1(t.c), g: r1(t.g), itens, origem, semMacros: noHabito > t.kcal };
}

/** kcal de uma métrica de movimento: pelo `vale` do hábito (a calibragem da pessoa) ou pela fórmula. */
function kcalMovimento(e, dia, par, formula) {
  if (!par) return { qtd: 0, kcal: 0 };
  const qtd = Math.max(0, Number(e.dias?.[dia]?.[par.h.id]?.[par.m.id]) || 0);
  const porUnidade = par.h.combinar === 'soma' && Number(par.m.vale) > 0 && /kcal/i.test(par.h.total?.unidade || '') ? Number(par.m.vale) : formula;
  return { qtd, kcal: Math.round(qtd * (porUnidade || 0)) };
}

/**
 * Quanto o corpo gastou no dia: { base, basal, fator, passos, andares, total, origem, fracao }.
 *   base  = fator × basal (Harris-Benedict): o gasto de todo dia, que já conta a semana de treinos;
 *   + o cardio do dia: passos e escadas (pela calibragem do hábito de cardio ou pela fórmula).
 * Treino individual não soma (já está no fator). Hoje vale o de até agora: a base acumula com as horas.
 * Precisa do corpo (peso, altura, sexo) e da data de nascimento; sem eles, usa o gasto que o Shape
 * mandou (se mandou) e, sem nada, → null.
 */
export function gastoDoDia(e, dia, { diaInteiro = false } = {}) {
  const f = diaInteiro ? 1 : fracaoDoDia(dia); // diaInteiro = a projeção das 24 h
  // o peso daquele dia (pela balança), não só o do cadastro: o basal acompanha o emagrecimento
  const corpo = e.nutricao?.corpo && { ...e.nutricao.corpo, pesoKg: pesoEm(e, dia) ?? e.nutricao.corpo.pesoKg };
  const idade = idadeEm(e.perfil?.nascimento, dia);
  if (!corpo || !corpoCompleto(corpo, idade)) {
    const shape = e.nutricao?.dias?.[dia]?.shape;
    return Number(shape?.gasto) > 0 ? { total: Math.round(shape.gasto * f), origem: 'shape', fracao: f } : null;
  }
  const hs = habitosDaDieta(e);
  const fator = fatorDeAtividade(corpo);
  const b = Math.round(basal(corpo, idade) * f);
  const base = Math.round(basal(corpo, idade) * fator * f);
  const passos = kcalMovimento(e, dia, hs.passos, kcalPorPasso(corpo));
  const andares = kcalMovimento(e, dia, hs.andares, kcalPorAndar(corpo));
  return {
    basal: b, atividade: base - b, base, fator,
    passos: passos.kcal, qtdPassos: passos.qtd, andares: andares.kcal, qtdAndares: andares.qtd,
    total: base + passos.kcal + andares.kcal,
    origem: 'conta', fracao: f,
  };
}

/**
 * O saldo do dia: comeu − gastou. Negativo = déficit (emagrece), positivo = superávit.
 * → { consumo, gasto, saldo, tipo, meta, resta } (saldo/tipo = null sem gasto conhecido)
 * `resta` segue a ideia do Shape: meta − comida = o que ainda cabe hoje.
 */
export function saldoDoDia(e, dia) {
  const consumo = consumoDoDia(e, dia);
  const gasto = gastoDoDia(e, dia);
  const meta = Number(e.nutricao?.dias?.[dia]?.shape?.meta) || Number(e.nutricao?.metas?.kcal) || METAS_PADRAO.kcal;
  const saldo = gasto ? consumo.kcal - gasto.total : null;
  const tipo = saldo == null ? null : Math.abs(saldo) < 50 ? 'equilibrio' : saldo < 0 ? 'deficit' : 'superavit';
  const metaDeficit = metaDeDeficit(e);
  return { consumo, gasto, saldo, tipo, meta, resta: meta - consumo.kcal, metaDeficit, pDeficit: saldo == null ? null : razaoDeficit(-saldo, metaDeficit) };
}

/** A meta de déficit da pessoa (kcal por dia abaixo do gasto). */
export const metaDeDeficit = (e) => {
  const n = Number(e.nutricao?.metas?.deficit);
  return Number.isFinite(n) && n >= 0 ? n : METAS_PADRAO.deficit;
};
/** Quanto do déficit foi feito (0..1). Meta 0 = manter: não passar do gasto já é 100%. */
export const razaoDeficit = (feito, meta) => (meta > 0 ? Math.min(1, Math.max(0, feito / meta)) : feito >= 0 ? 1 : 0);

/**
 * O progresso do hábito da dieta (as kcal) quando dá pra saber o gasto: déficit feito ÷ meta de déficit,
 * e acende com a mesma meta do dia dos outros hábitos. Hoje vale o déficit de até agora. Um dia que já
 * passou sem nada lançado fica em 0 (sem registro não dá pra saber o que comeu).
 * Sem corpo preenchido (sem gasto) → null: vale o limite de kcal do próprio hábito, como antes.
 */
export function progressoDieta(e, h, dia) {
  const par = habitosDaDieta(e).kcal;
  if (!par || par.h.id !== h.id) return null;
  if (CACHE.dieta.has(dia)) return CACHE.dieta.get(dia);
  const s = saldoDoDia(e, dia);
  let r = null;
  if (s.gasto) {
    const registrou = s.consumo.kcal > 0 || !!e.nutricao?.dias?.[dia]?.shape;
    const jaPassou = dia < relogio().dia;
    r = jaPassou && !registrou ? { p: 0, descanso: false, reg: false } : { p: s.pDeficit, descanso: false, reg: registrou };
  }
  CACHE.dieta.set(dia, r);
  return r;
}

/** Os saldos de uma sequência de dias e quanto isso dá em gordura (7.700 kcal por kg). */
export function saldoAcumulado(e, dias) {
  const lista = dias.map((d) => ({ dia: d, ...saldoDoDia(e, d) }));
  const comConta = lista.filter((x) => x.saldo != null && x.consumo.kcal > 0);
  const soma = comConta.reduce((s, x) => s + x.saldo, 0);
  return { lista, soma, kg: Math.round((soma / KCAL_POR_KG) * 100) / 100, diasComConta: comConta.length };
}

/** Água do dia em ml (o hábito pode estar em litros). → { ml, metaMl, par } */
export function aguaDoDia(e, dia) {
  const par = habitosDaDieta(e).agua;
  const metaMl = Number(e.nutricao?.metas?.aguaMl) || METAS_PADRAO.aguaMl;
  if (!par) {
    // sem hábito de água: vale o que foi marcado na aba Dieta (ou o que o Shape mandou)
    const nd = e.nutricao?.dias?.[dia];
    return { ml: Math.round(Math.max(Number(nd?.aguaMl) || 0, Number(nd?.shape?.ml) || 0)), metaMl, par: null };
  }
  const fator = sem(par.m.unidade) === 'ml' ? 1 : 1000;
  const ml = Math.round((Number(e.dias?.[dia]?.[par.h.id]?.[par.m.id]) || 0) * fator);
  return { ml, metaMl: Math.round(Number(par.m.meta) * fator) || metaMl, par, fator };
}

/** Creatina do dia: tomou? e há quantos dias seguidos. */
export function creatinaDoDia(e, dia) {
  const h = habitosDaDieta(e).creatina;
  // sem hábito de creatina: vale a marca da aba Dieta
  const tomou = h ? (d) => !!e.dias?.[d]?.[h.id]?.feito : (d) => !!e.nutricao?.dias?.[d]?.creatina;
  let seguidos = 0;
  for (let d = tomou(dia) ? dia : somaDias(dia, -1); tomou(d) && seguidos < 3650; d = somaDias(d, -1)) seguidos++;
  return { habito: h, tomou: tomou(dia), seguidos };
}

// ---------------------------------------------------------------------
// peso: pesagens, tendência e a calibragem do gasto pela balança
// ---------------------------------------------------------------------

/** As pesagens em ordem de data: [{ dia, kg }]. */
export function pesosOrdenados(e) {
  const pesos = e.nutricao?.pesos;
  if (!pesos) return [];
  if (CACHE.pesos === pesos) return CACHE.listaPesos;
  CACHE.pesos = pesos;
  CACHE.listaPesos = Object.entries(pesos).filter(([, kg]) => kg > 0).sort(([a], [b]) => (a < b ? -1 : 1)).map(([dia, kg]) => ({ dia, kg: Number(kg) }));
  return CACHE.listaPesos;
}

/** O peso valendo num dia: a última pesagem até ele (antes da primeira, a primeira). Sem pesagens → null. */
export function pesoEm(e, dia) {
  const l = pesosOrdenados(e);
  if (!l.length) return null;
  let r = l[0].kg;
  for (const p of l) {
    if (p.dia > dia) break;
    r = p.kg;
  }
  return r;
}

/**
 * A tendência do peso: reta (mínimos quadrados) pelas pesagens de [dia − janela + 1, dia].
 * Tira o ruído de água e intestino. → { n, primeiro, ultimo, span, kgDia, kgSemana, kgFim } ou null
 * (precisa de 3 pesagens cobrindo 5 dias ou mais).
 */
export function tendenciaPeso(e, dia, janela = 28) {
  const ini = somaDias(dia, -(janela - 1));
  const pts = pesosOrdenados(e).filter((p) => p.dia >= ini && p.dia <= dia);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => diffDias(ini, p.dia));
  const span = xs[xs.length - 1] - xs[0];
  if (span < 5) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = pts.reduce((a, p) => a + p.kg, 0) / pts.length;
  let sxy = 0, sxx = 0;
  pts.forEach((p, i) => { sxy += (xs[i] - mx) * (p.kg - my); sxx += (xs[i] - mx) ** 2; });
  const kgDia = sxy / sxx;
  const kgFim = my + kgDia * (diffDias(ini, pts[pts.length - 1].dia) - mx);
  return { n: pts.length, primeiro: pts[0].dia, ultimo: pts[pts.length - 1].dia, span, kgDia, kgSemana: kgDia * 7, kgFim };
}

/**
 * A calibragem pela balança (o "gasto adaptativo"): no período das pesagens, o gasto real é
 * o que comeu em média menos o que o peso mudou (7.700 kcal por kg). Comparado à fórmula,
 * sai o fator de atividade que faz a conta bater com a balança.
 * Precisa de 14+ dias de pesagens (tendência) e de comida lançada em 80% dos dias do período.
 * → null (pouco dado) | { faltaComida, dias, diasComComida } | { dias, consumo, real, formula, fatorSugerido, kgSemana }
 */
export function calibragem(e, dia, janela = 28) {
  const t = tendenciaPeso(e, dia, janela);
  if (!t || t.span < 14) return null;
  // a comida de [primeira pesagem, última) é a que a balança da última pesagem já mostra
  const dias = Array.from({ length: t.span }, (_, i) => somaDias(t.primeiro, i));
  const comComida = dias.filter((d) => consumoDoDia(e, d).kcal > 0);
  if (comComida.length < dias.length * 0.8) return { faltaComida: true, dias: dias.length, diasComComida: comComida.length };
  const media = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const consumo = media(comComida.map((d) => consumoDoDia(e, d).kcal));
  const real = consumo - t.kgDia * KCAL_POR_KG;
  const gastos = dias.map((d) => gastoDoDia(e, d, { diaInteiro: true }));
  if (gastos.some((g) => !g || g.origem !== 'conta')) return { dias: dias.length, consumo, real, formula: null, fatorSugerido: null, kgSemana: t.kgSemana };
  const formula = media(gastos.map((g) => g.total));
  const cardio = media(gastos.map((g) => g.passos + g.andares));
  const basalMedio = media(gastos.map((g) => g.basal));
  const f = (real - cardio) / basalMedio;
  return {
    dias: dias.length, consumo: Math.round(consumo), real: Math.round(real), formula: Math.round(formula),
    fatorSugerido: Math.round(Math.min(2.5, Math.max(1, f)) * 100) / 100, kgSemana: t.kgSemana,
  };
}
