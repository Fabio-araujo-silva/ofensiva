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

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const PISTAS = {
  treino: /academ|trein|muscul|gym|cardio|corr(i|e)|passo|caminh|bike|pedal|nata|yoga|alonga|esporte|futebol|luta|crossfit|escada|flex(ao|oes)|abdomin|malha|pilates/,
  dieta: /diet|calor|kcal|comid|aliment|agua|hidrat|creatin|whey|prote|suplem|refei|jejum|fruta|verdura|legume|doce|acucar|refri|marmita|nutri/,
  estudo: /estud|chin|ingl|espanh|frances|japon|alema|idioma|leitur|\bler\b|livro|anki|hsk|curso|aula|facul|prova|revis|matemat|fisica|quimic|program|pomodoro|redac|vestibul|concurso|licao|exercicios de/,
};

/**
 * O macro que o nome (e as unidades) do hábito sugerem, ou null se não parecer
 * de nenhum (dormir, meditar, vibecodar…). Treino vem antes da dieta: "Cardio"
 * fala em kcal, mas é treino.
 */
export function macroSugerido(h) {
  const nome = sem(`${h?.nome ?? ''} ${(h?.tags ?? []).join(' ')}`);
  for (const id of ['treino', 'dieta', 'estudo']) if (PISTAS[id].test(nome)) return id;
  const unidades = (h?.metricas ?? []).map((m) => sem(m?.unidade));
  if (unidades.some((u) => /passo|andar|km/.test(u))) return 'treino';
  if (unidades.some((u) => u === 'kcal' || u === 'ml' || u === 'g')) return 'dieta';
  if (unidades.some((u) => /pag|cap|palavra|questo|exerc/.test(u))) return 'estudo';
  return null;
}

/**
 * O macro do hábito: o escolhido no editor (`h.macro`), ou o sugerido pelo nome
 * enquanto a pessoa não escolheu. `h.macro === 'fora'` = fica fora dos macros.
 */
export function macroDe(h) {
  if (IDS_MACROS.includes(h?.macro)) return h.macro;
  if (h?.macro === 'fora') return null;
  return macroSugerido(h);
}

/** Os hábitos ativos de um macro. */
export const habitosDoMacro = (e, macro) => ativos(e).filter((h) => macroDe(h) === macro);

/** A nota do dia só com os hábitos do macro: { media, reg, perfeito } (igual à notaDia). */
export const notaMacro = (e, macro, dia) => notaDia(e, dia, (h) => macroDe(h) === macro);

/** O primeiro dia que conta pro macro (o começo do hábito mais antigo dele). */
export function inicioMacro(e, macro) {
  const hs = habitosDoMacro(e, macro);
  return hs.length ? hs.map((h) => inicioHabito(e, h)).sort()[0] : null;
}

/** Dias seguidos em que o macro passou da meta do dia (o mesmo limiar da ofensiva geral). */
export function ofensivaMacro(e, macro, hoje, limiar) {
  const ini = inicioMacro(e, macro);
  if (!ini) return 0;
  return contaSequencia(hoje, ini, (d) => okGeral(notaMacro(e, macro, d), limiar));
}

/** A maior ofensiva que o macro já teve. */
export function recordeMacro(e, macro, hoje, limiar) {
  const ini = inicioMacro(e, macro);
  if (!ini) return 0;
  return maiorSequencia(hoje, ini, (d) => okGeral(notaMacro(e, macro, d), limiar));
}

/**
 * O % de cada dia da semana (segunda a domingo) de `dia` pro macro.
 * Dia futuro = null. Dia sem nada registrado = 0.
 */
export function semanaMacro(e, macro, dia, hoje) {
  const seg = inicioSemana(dia);
  return Array.from({ length: 7 }, (_, i) => {
    const d = somaDias(seg, i);
    return d > hoje ? null : notaMacro(e, macro, d).media;
  });
}

/** Média dos dias que já passaram (hoje incluso) numa lista da semanaMacro. */
export const mediaDosDias = (dias) => {
  const vale = dias.filter((p) => p != null);
  return vale.length ? vale.reduce((a, b) => a + b, 0) / vale.length : 0;
};

/**
 * Os 3 macros lado a lado num dia: { estudo: { tem, hoje, ofensiva, recorde, semana, mediaSemana }, … }
 * `tem` = a pessoa tem algum hábito nesse macro.
 */
export function painelMacros(e, dia, hoje, limiar) {
  const r = {};
  for (const { id } of MACROS) {
    const tem = habitosDoMacro(e, id).length > 0;
    const semana = tem ? semanaMacro(e, id, dia, hoje) : Array(7).fill(null);
    r[id] = {
      tem,
      hoje: tem ? notaMacro(e, id, dia).media : 0,
      garantido: tem && okGeral(notaMacro(e, id, dia), limiar),
      ofensiva: tem ? ofensivaMacro(e, id, hoje, limiar) : 0,
      recorde: tem ? recordeMacro(e, id, hoje, limiar) : 0,
      semana,
      mediaSemana: tem ? mediaDosDias(semana) : 0,
    };
  }
  return r;
}

/**
 * Compara os macros entre si em %: quem puxa e quem segura o dia.
 * → { ordem: [{ id, p }] do maior pro menor, lider, lanterna, diferenca } (só macros que a pessoa tem)
 */
export function compararMacros(painel, campo = 'hoje') {
  const ordem = MACROS.filter((m) => painel[m.id]?.tem).map((m) => ({ id: m.id, p: painel[m.id][campo] })).sort((a, b) => b.p - a.p);
  if (!ordem.length) return { ordem, lider: null, lanterna: null, diferenca: 0 };
  return { ordem, lider: ordem[0], lanterna: ordem[ordem.length - 1], diferenca: ordem[0].p - ordem[ordem.length - 1].p };
}

/** A média dos 3 macros (o placar da Disputa). Macro sem hábito conta 0%: todo mundo joga os 3. */
export const mediaTres = (valores) => IDS_MACROS.reduce((s, id) => s + (Number(valores?.[id]) || 0), 0) / IDS_MACROS.length;
