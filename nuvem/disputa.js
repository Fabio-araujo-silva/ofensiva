// Disputa (só na versão online): grupos com nome e link de convite, o resumo de
// cada pessoa (macros + resumo), os bichinhos, os eventos ao vivo e o troféu da semana.
//
// Tempo real: o navegador pergunta a cada poucos segundos passando a "versão" que
// já tem; se nada mudou, a resposta é curtinha ({ igual: true }).
import { randomBytes } from 'node:crypto';
import { somaDias, inicioSemana } from '../public/js/util.js';
import { resumoPublico } from '../public/js/resumo.js';
import { placarDaSemana, vencedores } from '../public/js/placar.js';
import { bichinhoValido, MAX_BICHINHOS } from '../public/js/bichinhos-dados.js';
import { MACROS } from '../public/js/macros.js';

export const FUSO = 'America/Sao_Paulo';
export const MAX_MEMBROS = 20;
export const MAX_GRUPOS = 10;

/** Hoje (AAAA-MM-DD) no horário de Brasília: é ele que fecha dias e semanas. */
export const hojeNoFuso = (agora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
export const horaNoFuso = (agora = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(agora));

const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789'; // sem 0/o, 1/l/i: dá pra ditar o código

/** Código do link de convite: 10 letras/números aleatórios. */
export function novoCodigo() {
  const b = randomBytes(10);
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}

/** Nome de grupo: 1 a 40 caracteres, sem espaços sobrando. */
export const nomeDeGrupo = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || null;

/** O erro que vira resposta HTTP com status e mensagem. */
export class ErroDisputa extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}
