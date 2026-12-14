// O cartão da ofensiva quebrado em 3: Estudo, Treino e Dieta, cada um com a
// própria chama, o % do dia e o recorde, comparados entre si em %.
import { h, ICONES, somaDias, inicioSemana, LETRAS_SEMANA, dataLonga, pct } from './util.js';
import { MACROS, painelMacros, compararMacros, macroPorId } from './macros.js';

const fogo = (aceso, extra = '') => h('span', { class: `fogo ${aceso ? 'aceso' : ''} ${extra}`, html: ICONES.fogo });

/** Onde cada macro leva quando clicado. */
const DESTINO = { estudo: '#materias', treino: '#treino', dieta: '#dieta' };

/** Uma coluna do trio: chama + dias, o nome, a barra do dia e o recorde. */
function colunaMacro(m, info, { passado }) {
  const aceso = info.ofensiva > 0 || info.garantido;
  return h('a', {
    class: `macro ${info.tem ? '' : 'sem'} ${info.garantido ? 'garantido' : ''} ${aceso ? 'aceso' : 'frio'}`,
    href: DESTINO[m.id],
    style: { '--c': m.cor, '--p': Math.min(1, info.hoje).toFixed(3) },
    title: info.tem
      ? `${m.nome}: ${info.ofensiva} ${info.ofensiva === 1 ? 'dia' : 'dias'} seguidos · ${pct(info.hoje)} ${passado ? 'nesse dia' : 'hoje'} · recorde ${info.recorde}`
      : `Nenhum hábito no macro ${m.nome} ainda (dá pra escolher no editor de cada hábito)`,
  },
    h('div', { class: 'macro-chama of-chama' }, fogo(aceso, info.garantido ? 'vivo' : '')),
    h('div', { class: 'macro-num' }, info.tem ? String(info.ofensiva) : '–'),
    h('div', { class: 'macro-nome' }, h('span', { 'aria-hidden': 'true' }, m.emoji), ' ', m.nome),
    h('div', { class: 'macro-barra', role: 'img', 'aria-label': `${pct(info.hoje)} do dia` }, h('i')),
    h('div', { class: 'macro-rodape' },
      h('b', null, info.tem ? pct(info.hoje) : '—'),
      h('span', null, info.garantido ? '🔥 garantido' : info.tem ? `recorde ${info.recorde}` : 'sem hábitos')));
}
