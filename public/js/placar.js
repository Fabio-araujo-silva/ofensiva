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

/** Diferença abaixo disso é empate (0,05 ponto percentual). */
const EMPATE = 0.0005;

/**
 * O placar do grupo: membros = [{ id, nome, foto, resumo }].
 * → [{ id, nome, foto, ...notaDaSemana, posicao }] do maior pro menor; empatados dividem a posição.
 */
export function placarDaSemana(membros, segunda, ate) {
  const linhas = membros.map((m) => ({ id: m.id, nome: m.nome, foto: m.foto ?? null, ...notaDaSemana(m.resumo, segunda, ate) }))
    .sort((a, b) => b.media - a.media || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  let pos = 0, anterior = null;
  linhas.forEach((l, i) => {
    if (anterior == null || anterior - l.media > EMPATE) pos = i + 1;
    l.posicao = pos;
    anterior = l.media;
  });
  return linhas;
}

/** Quem leva o troféu: todo mundo na 1ª posição, se alguém fez alguma coisa na semana. */
export const vencedores = (placar) => (placar.length && placar[0].media > 0 ? placar.filter((l) => l.posicao === 1).map((l) => l.id) : []);
