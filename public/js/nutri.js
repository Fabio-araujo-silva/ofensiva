// Dieta do dia: o que entrou (comida e macros), o que o corpo gastou e o saldo.
// As contas de gasto seguem as do Shape (o app da dieta): basal pela fórmula de
// Mifflin-St Jeor, um tanto do dia a dia, a digestão de cada macro e o exercício.
// Tudo puro (sem DOM): também roda no servidor da versão online.
//
// Onde fica no estado:
//   e.nutricao.corpo  = { sexo, pesoKg, alturaCm }   (a idade sai do perfil.nascimento)
//   e.nutricao.metas  = { kcal, p, c, g, aguaMl, creatinaG }
//   e.nutricao.dias[dia] = { itens: [{ id, nome, kcal, p, c, g, refeicao, em }], shape: { kcal, p, c, g, gasto, meta, em } }
import { somaDias } from './util.js';

/** 1 kg de gordura corporal ≈ 7.700 kcal. */
export const KCAL_POR_KG = 7700;

export const METAS_PADRAO = { kcal: 2000, p: 150, c: 200, g: 60, aguaMl: 3000, creatinaG: 5 };

/** Deixa e.nutricao no formato atual (sem apagar nada do que já existe). */
export function normalizarNutricao(e) {
  const n = e.nutricao && typeof e.nutricao === 'object' ? e.nutricao : {};
  n.corpo = n.corpo && typeof n.corpo === 'object' ? n.corpo : {};
  n.metas = { ...METAS_PADRAO, ...(n.metas && typeof n.metas === 'object' ? n.metas : {}) };
  n.dias = n.dias && typeof n.dias === 'object' ? n.dias : {};
  for (const d of Object.values(n.dias)) if (d && !Array.isArray(d.itens)) d.itens = [];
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

/** Basal em 24 h — Mifflin-St Jeor (1990). */
export const basal = ({ sexo, pesoKg, alturaCm }, idade) => Math.round(10 * pesoKg + 6.25 * alturaCm - 5 * idade + (sexo === 'f' ? -161 : 5));

/** Fração de cada macro que vira calor na digestão (proteína custa caro pra digerir). */
export const EFEITO_TERMICO = { p: 0.25, c: 0.08, g: 0.03 };

/** kcal gastas digerindo o que entrou. O que veio só em kcal (sem macros) entra pela média de 10%. */
export function digestao({ kcal = 0, p = 0, c = 0, g = 0 } = {}) {
  const dosMacros = p * 4 * EFEITO_TERMICO.p + c * 4 * EFEITO_TERMICO.c + g * 9 * EFEITO_TERMICO.g;
  return Math.round(dosMacros + Math.max(0, kcal - (p * 4 + c * 4 + g * 9)) * 0.1);
}

/** kcal líquidas por passo: ~0,5 kcal por kg por km, com o passo de ~41,5% da altura. */
export const kcalPorPasso = ({ pesoKg, alturaCm, sexo }) => (0.5 * pesoKg * (alturaCm / 100) * (sexo === 'f' ? 0.413 : 0.415)) / 1000;

/** kcal por andar subido (~3 m), com 25% de eficiência muscular. */
export const kcalPorAndar = ({ pesoKg }) => (pesoKg * 9.81 * 3) / 4184 / 0.25;

/** Musculação: ~2,5 kcal por kg por hora além do repouso (MET ~3,5). */
export const kcalDeMusculacao = ({ pesoKg }, minutos) => Math.round(2.5 * pesoKg * (minutos / 60));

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
export function habitosDaDieta(e) {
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
 * água, creatina, as kcal da dieta e o cardio (passos/escadas) na aba Dieta; a academia na aba Treino.
 * → Map(id do hábito → 'dieta' | 'treino')
 */
export function habitosComAba(e) {
  const hs = habitosDaDieta(e);
  const abas = new Map();
  for (const x of [hs.kcal?.h, hs.agua?.h, hs.creatina, hs.passos?.h, hs.andares?.h]) if (x) abas.set(x.id, 'dieta');
  if (hs.treino) abas.set(hs.treino.id, 'treino');
  return abas;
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
 * Quanto o corpo gastou no dia, em parcelas: { basal, diaADia, digestao, passos, andares, treino, total, origem }.
 * O Shape já manda o gasto pronto (origem 'shape'). Sem ele, a conta é feita aqui e
 * precisa do corpo (peso, altura, sexo) e da data de nascimento; sem isso → null.
 */
export function gastoDoDia(e, dia) {
  const shape = e.nutricao?.dias?.[dia]?.shape;
  if (Number(shape?.gasto) > 0) return { total: Math.round(shape.gasto), origem: 'shape' };
  const corpo = e.nutricao?.corpo;
  const idade = idadeEm(e.perfil?.nascimento, dia);
  if (!corpo || !corpoCompleto(corpo, idade)) return null;
  const hs = habitosDaDieta(e);
  const b = basal(corpo, idade);
  const diaADia = Math.round(b * 0.1);
  const dig = digestao(consumoDoDia(e, dia));
  const passos = kcalMovimento(e, dia, hs.passos, kcalPorPasso(corpo));
  const andares = kcalMovimento(e, dia, hs.andares, kcalPorAndar(corpo));
  const td = e.treino?.dias?.[dia];
  const feito = hs.treino && e.dias?.[dia]?.[hs.treino.id]?.feito;
  const treino = Number(td?.kcal) > 0 ? Math.round(td.kcal) : feito || td?.concluido ? kcalDeMusculacao(corpo, Number(td?.minutos) || 60) : 0;
  return {
    basal: b, diaADia, digestao: dig, passos: passos.kcal, qtdPassos: passos.qtd, andares: andares.kcal, qtdAndares: andares.qtd, treino,
    total: b + diaADia + dig + passos.kcal + andares.kcal + treino,
    origem: 'conta',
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
  return { consumo, gasto, saldo, tipo, meta, resta: meta - consumo.kcal };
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
