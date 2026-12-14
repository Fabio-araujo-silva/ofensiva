// O placar da Disputa: média % dos 3 macros na semana (segunda a domingo).
// Quem tiver a maior média no domingo à noite leva o troféu; empate divide.
// Puro: o navegador mostra o placar ao vivo e o servidor fecha a semana com ele.
import { somaDias } from './util.js';
import { IDS_MACROS, mediaTres } from './macros.js';

/** Os dias da semana que começa em `segunda`, até `ate` (inclusive). */
export function diasDaSemana(segunda, ate) {
  const r = [];
  for (let i = 0; i < 7; i++) {
    const d = somaDias(segunda, i);
    if (d > ate) break;
    r.push(d);
  }
  return r;
}

/**
 * A nota de uma pessoa na semana a partir do resumo dela.
 * Dia que não está no resumo conta 0 (não registrou nada). Macro sem hábito conta 0.
 * → { macros: { estudo, treino, dieta }, media, porDia: [{ dia, media }] }
 */
export function notaDaSemana(resumo, segunda, ate) {
  const dias = diasDaSemana(segunda, ate);
  const macros = {};
  for (const id of IDS_MACROS) {
    const m = resumo?.macros?.[id];
    const vals = dias.map((d) => (m?.tem ? Number(m.dias?.[d]) || 0 : 0));
    macros[id] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  const porDia = dias.map((d) => ({ dia: d, media: mediaTres(Object.fromEntries(IDS_MACROS.map((id) => [id, resumo?.macros?.[id]?.tem ? Number(resumo.macros[id].dias?.[d]) || 0 : 0]))) }));
  return { macros, media: mediaTres(macros), porDia };
}
