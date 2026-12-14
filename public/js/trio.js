// O cartão da ofensiva quebrado em 3: Estudo, Treino e Dieta, cada um com a
// própria chama, o % do dia e o recorde, comparados entre si em %.
import { h, ICONES, somaDias, inicioSemana, LETRAS_SEMANA, dataLonga, pct } from './util.js';
import { MACROS, painelMacros, compararMacros, macroPorId } from './macros.js';

const fogo = (aceso, extra = '') => h('span', { class: `fogo ${aceso ? 'aceso' : ''} ${extra}`, html: ICONES.fogo });

/** Onde cada macro leva quando clicado. */
const DESTINO = { estudo: '#materias', treino: '#treino', dieta: '#dieta' };
