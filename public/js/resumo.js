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
