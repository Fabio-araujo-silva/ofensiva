// O que os amigos do grupo veem de você na Disputa ("macros + resumo"):
//   - por macro: ofensiva, recorde, % de hoje e o % de cada dia das últimas semanas;
//   - um resumo curto: kcal do dia vs meta (e o saldo), o treino do dia e o tempo de estudo.
// Hábitos, comidas e séries ficam privados: nada daqui sai com nome de hábito.
// Puro (sem DOM): o servidor da versão online gera isto a cada gravação.
import { somaDias } from './util.js';
import { normalizar, limparCache } from './habitos.js';
import { MACROS, habitosDoMacro, notaMacro, ofensivaMacro, recordeMacro } from './macros.js';
import { saldoDoDia, aguaDoDia, creatinaDoDia } from './nutri.js';
import { treinoDoDia } from './treino.js';

/** Quantos dias pra trás o resumo leva (dá pra fechar a semana passada inteira). */
export const DIAS_NO_RESUMO = 21;

/** Minutos de estudo no dia: as métricas de tempo (min ou h) dos hábitos de Estudo. */
export function minutosDeEstudo(e, dia) {
  let min = 0, meta = 0;
  for (const h of habitosDoMacro(e, 'estudo')) {
    for (const m of h.metricas ?? []) {
      const u = String(m.unidade ?? '').toLowerCase();
      const fator = u === 'min' ? 1 : u === 'h' || u === 'horas' ? 60 : 0;
      if (!fator) continue;
      min += (Number(e.dias?.[dia]?.[h.id]?.[m.id]) || 0) * fator;
      meta += (Number(m.meta) || 0) * fator;
    }
  }
  return { min: Math.round(min), meta: Math.round(meta) };
}

/** O treino do dia em uma linha: { feito, descanso, nome } (nome = rotina escolhida ou a etiqueta do hábito). */
export function treinoResumido(e, dia) {
  const { rotina, td, descanso } = treinoDoDia(e, dia);
  let feito = !!td?.concluido, folga = false, etiqueta = '';
  for (const h of habitosDoMacro(e, 'treino')) {
    if (h.tipo !== 'simnao') continue;
    const v = e.dias?.[dia]?.[h.id];
    if (v?.feito) { feito = true; etiqueta ||= v.tag || ''; }
    if (v?.descanso) folga = true;
  }
  return { feito, descanso: !feito && (folga || descanso), nome: (td?.titulo || rotina?.titulo || etiqueta || '').slice(0, 60) };
}
