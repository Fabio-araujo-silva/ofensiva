// Treinos: rotinas importadas do Hevy (exportação em CSV ou a API com a chave do
// Hevy Pro), um plano da semana (qual rotina em cada dia) e o treino escolhido no dia.
// O leitor de CSV vem do Shape (o app da dieta), que já lia a exportação do Hevy.
// Tudo puro (sem DOM).
//
// Onde fica no estado:
//   e.treino.rotinas   = [{ id, titulo, exercicios: [{ titulo, series: [{ tipo, kg, reps, seg, m }] }], vezes, ultima, fonte }]
//   e.treino.historico = [{ id, titulo, dia, duracaoMin, exercicios }]   (os treinos feitos que vieram do Hevy)
//   e.treino.plano     = { 0: rotinaId, …, 6: rotinaId | 'descanso' }  (0 = segunda)
//   e.treino.dias[dia] = { rotinaId, titulo, feitos: { [índice do exercício]: true }, concluido, minutos, kcal }
import { diaSemana } from './util.js';

export function normalizarTreino(e) {
  const t = e.treino && typeof e.treino === 'object' ? e.treino : {};
  t.rotinas = Array.isArray(t.rotinas) ? t.rotinas.filter((r) => r && r.id && r.titulo) : [];
  t.historico = Array.isArray(t.historico) ? t.historico.filter((x) => x && x.dia) : [];
  t.plano = t.plano && typeof t.plano === 'object' ? t.plano : {};
  t.dias = t.dias && typeof t.dias === 'object' ? t.dias : {};
  e.treino = t;
  return t;
}

// ---------- CSV do Hevy (Perfil → Configurações → Exportar dados) ----------

/** CSV com aspas, vírgulas e quebras de linha dentro do campo → linhas de células. */
export function lerCsv(texto) {
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
  return linhas;
}

const MESES = { jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12 };
const dois = (n) => String(n).padStart(2, '0');

/** "28 Nov 2026, 07:30" ou "2026-11-28 07:30:00" → { dia, minutos } (hora local de quem treinou) */
export function dataDoCsv(texto) {
  const s = String(texto ?? '').trim();
  let m = /^(\d{1,2}) (\w{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/.exec(s);
  if (m && MESES[m[2].toLowerCase()]) return { dia: `${m[3]}-${dois(MESES[m[2].toLowerCase()])}-${dois(m[1])}`, minutos: Number(m[4]) * 60 + Number(m[5]) };
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(s);
  if (m) return { dia: `${m[1]}-${m[2]}-${m[3]}`, minutos: Number(m[4]) * 60 + Number(m[5]) };
  return null;
}

const LB = 0.45359237;
const MILHA = 1609.344;
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

/** Uma série limpa: { tipo, kg, reps, seg, m } (só números de verdade, com teto). */
export function serieLimpa(s) {
  const lim = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(max, Math.round(v * 10) / 10) : null);
  return {
    tipo: ['warmup', 'normal', 'failure', 'dropset'].includes(s?.tipo) ? s.tipo : 'normal',
    kg: lim(s?.kg, 1000), reps: lim(s?.reps, 1000), seg: lim(s?.seg, 86400), m: lim(s?.m, 1e6),
  };
}

/**
 * O CSV inteiro do Hevy → treinos feitos [{ id, titulo, dia, minuto, duracaoMin, exercicios }],
 * do mais novo pro mais antigo.
 */
export function treinosDoCsv(texto) {
  const linhas = lerCsv(texto);
  if (linhas.length < 2) return [];
  const col = Object.fromEntries(linhas[0].map((nome, i) => [nome.trim().toLowerCase(), i]));
  if (!('exercise_title' in col) || !('start_time' in col)) throw new Error('Este arquivo não parece a exportação do Hevy (faltam as colunas exercise_title e start_time).');
  const pega = (l, nome) => (nome in col ? l[col[nome]] ?? '' : '');
  const treinos = new Map();
  for (const l of linhas.slice(1)) {
    const inicio = pega(l, 'start_time');
    const data = dataDoCsv(inicio);
    if (!data) continue;
    const titulo = (pega(l, 'title') || 'Treino').slice(0, 80);
    const chave = `${titulo}|${inicio}`;
    let t = treinos.get(chave);
    if (!t) {
      const fim = dataDoCsv(pega(l, 'end_time'));
      let duracaoMin = fim ? fim.minutos - data.minutos + (fim.dia > data.dia ? 1440 : 0) : null;
      if (!(duracaoMin > 0 && duracaoMin < 1440)) duracaoMin = null;
      t = { id: `csv:${data.dia}:${data.minutos}:${titulo}`.slice(0, 90), titulo, dia: data.dia, minuto: data.minutos, duracaoMin, porEx: new Map() };
      treinos.set(chave, t);
    }
    const nome = pega(l, 'exercise_title').slice(0, 80);
    if (!nome) continue;
    if (!t.porEx.has(nome)) t.porEx.set(nome, []);
    const kg = num(pega(l, 'weight_kg')) ?? (num(pega(l, 'weight_lbs')) != null ? num(pega(l, 'weight_lbs')) * LB : null);
    const m = num(pega(l, 'distance_km')) != null ? num(pega(l, 'distance_km')) * 1000 : num(pega(l, 'distance_miles')) != null ? num(pega(l, 'distance_miles')) * MILHA : null;
    t.porEx.get(nome).push(serieLimpa({ tipo: pega(l, 'set_type'), kg, reps: num(pega(l, 'reps')), seg: num(pega(l, 'duration_seconds')), m }));
  }
  return [...treinos.values()]
    .map(({ porEx, ...t }) => ({ ...t, exercicios: [...porEx].map(([titulo, series]) => ({ titulo, series: series.slice(0, 40) })) }))
    .sort((a, b) => (a.dia === b.dia ? b.minuto - a.minuto : a.dia < b.dia ? 1 : -1));
}

const chaveTitulo = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'treino';

/**
 * Os treinos feitos viram rotinas: uma por título ("Push 1", "Pull 1"…), com os
 * exercícios e cargas da última vez. → [{ id, titulo, exercicios, vezes, ultima, fonte: 'csv' }]
 */
export function rotinasDosTreinos(treinos) {
  const porTitulo = new Map();
  for (const t of treinos) {
    const k = chaveTitulo(t.titulo);
    const r = porTitulo.get(k);
    if (!r) porTitulo.set(k, { id: `r:${k}`, titulo: t.titulo, exercicios: t.exercicios, vezes: 1, ultima: t.dia, fonte: 'csv' });
    else {
      r.vezes++;
      if (t.dia > r.ultima) Object.assign(r, { ultima: t.dia, exercicios: t.exercicios, titulo: t.titulo });
    }
  }
  return [...porTitulo.values()].sort((a, b) => b.vezes - a.vezes || a.titulo.localeCompare(b.titulo, 'pt-BR'));
}

// ---------- API do Hevy (developers.hevy.com: Routine, Workout) ----------

const serieDaApi = (s) => {
  const faixa = s?.rep_range && (s.rep_range.start || s.rep_range.end) ? ((s.rep_range.start ?? s.rep_range.end) + (s.rep_range.end ?? s.rep_range.start)) / 2 : null;
  return serieLimpa({ tipo: s?.type, kg: s?.weight_kg, reps: s?.reps ?? faixa, seg: s?.duration_seconds, m: s?.distance_meters });
};
const exerciciosDaApi = (lista) => (Array.isArray(lista) ? lista : []).slice(0, 40).map((x) => ({ titulo: String(x?.title ?? 'Exercício').slice(0, 80), series: (x?.sets ?? []).slice(0, 40).map(serieDaApi) }));

/** Uma rotina da API do Hevy → rotina do app. */
export const rotinaDaApi = (r) => ({ id: `hevy:${r?.id}`, titulo: String(r?.title ?? 'Rotina').slice(0, 80), exercicios: exerciciosDaApi(r?.exercises), vezes: 0, ultima: null, fonte: 'api' });

/** O dia (AAAA-MM-DD) de um instante, num fuso. */
export const diaNoFuso = (instante, fuso = 'America/Sao_Paulo') => new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instante));

/** Um treino feito da API do Hevy → treino do app (o dia sai no fuso de quem treinou). */
export function treinoDaApi(w, fuso) {
  const ini = Date.parse(w?.start_time ?? '');
  const fim = Date.parse(w?.end_time ?? '');
  if (!Number.isFinite(ini)) return null;
  const min = Number.isFinite(fim) ? Math.round((fim - ini) / 60000) : null;
  return { id: `hevy:${w?.id}`, titulo: String(w?.title ?? 'Treino').slice(0, 80), dia: diaNoFuso(ini, fuso), minuto: null, duracaoMin: min > 0 && min < 1440 ? min : null, exercicios: exerciciosDaApi(w?.exercises) };
}

// ---------- importar e escolher ----------

const MAX_HISTORICO = 150;

/**
 * Junta o que veio do Hevy no estado, sem duplicar: treinos pelo id, rotinas pelo id.
 * Rotinas de mesma origem que sumiram do Hevy ficam (podem estar no plano da semana).
 * → { novosTreinos, rotinas } (quantos treinos eram novos, quantas rotinas há agora)
 */
export function importarTreinos(e, { treinos = [], rotinas = [] }) {
  const t = normalizarTreino(e);
  const porId = new Map(t.historico.map((x) => [x.id, x]));
  let novos = 0;
  for (const x of treinos) {
    if (!x?.id) continue;
    if (!porId.has(x.id)) novos++;
    porId.set(x.id, x);
  }
  t.historico = [...porId.values()]
    .sort((a, b) => (a.dia === b.dia ? (b.minuto ?? 0) - (a.minuto ?? 0) : a.dia < b.dia ? 1 : -1))
    .slice(0, MAX_HISTORICO);
  for (const r of rotinas) {
    const i = t.rotinas.findIndex((x) => x.id === r.id);
    if (i >= 0) t.rotinas[i] = { ...t.rotinas[i], ...r };
    else t.rotinas.push(r);
  }
  t.importadoEm = Date.now();
  return { novosTreinos: novos, rotinas: t.rotinas.length };
}

/**
 * O treino de um dia: o escolhido nesse dia ou, se nada foi escolhido, o do plano da semana.
 * → { rotina, td, doPlano, descanso }
 */
export function treinoDoDia(e, dia) {
  const t = e.treino ?? {};
  const td = t.dias?.[dia] ?? null;
  const planejado = t.plano?.[diaSemana(dia)] ?? null;
  const id = td?.rotinaId ?? (planejado !== 'descanso' ? planejado : null);
  const rotina = (t.rotinas ?? []).find((r) => r.id === id) ?? null;
  return { rotina, td, doPlano: !td?.rotinaId && !!rotina, descanso: !td?.rotinaId && planejado === 'descanso' };
}

// ---------- textos e números ----------

const fmtKg = (kg) => `${String(Math.round(kg * 10) / 10).replace('.', ',')} kg`;

/** "4 × 8–10 · até 80 kg" (aquecimento não conta) */
export function resumoSeries(ex) {
  const validas = (ex?.series ?? []).filter((s) => s.tipo !== 'warmup');
  if (!validas.length) return 'sem séries';
  const reps = validas.map((s) => s.reps).filter((r) => r > 0);
  const kgs = validas.map((s) => s.kg).filter((k) => k > 0);
  const seg = validas.map((s) => s.seg).filter((k) => k > 0);
  const faixa = reps.length ? (Math.min(...reps) === Math.max(...reps) ? `${Math.round(reps[0])}` : `${Math.round(Math.min(...reps))}–${Math.round(Math.max(...reps))}`) : seg.length ? `${Math.round(Math.max(...seg))} s` : '';
  return `${validas.length} × ${faixa || '—'}${kgs.length ? ` · até ${fmtKg(Math.max(...kgs))}` : ''}`;
}

/** Volume (kg × reps somados, sem aquecimento) de uma lista de exercícios. */
export const volume = (exercicios) => Math.round((exercicios ?? []).reduce((s, ex) => s + (ex.series ?? []).filter((x) => x.tipo !== 'warmup').reduce((a, x) => a + (x.kg || 0) * (x.reps || 0), 0), 0));

/** Quantas séries de trabalho tem a rotina. */
export const totalSeries = (exercicios) => (exercicios ?? []).reduce((s, ex) => s + (ex.series ?? []).filter((x) => x.tipo !== 'warmup').length, 0);
