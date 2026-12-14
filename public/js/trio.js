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

/** A frase que compara os macros: quem puxa o dia e quem está segurando. */
export function fraseComparacao(painel, quando = 'hoje') {
  const c = compararMacros(painel);
  if (!c.lider) return 'Escolha o macro de cada hábito pra acender as 3 chamas.';
  if (c.ordem.length === 1) return `Só ${macroPorId(c.lider.id).nome} tem hábitos por enquanto.`;
  if (c.lider.p <= 0) return quando === 'hoje' ? 'Nada marcado ainda hoje: o primeiro registro acende a disputa entre os três.' : 'Nada marcado nesse dia.';
  const l = macroPorId(c.lider.id), t = macroPorId(c.lanterna.id);
  if (c.diferenca < 0.05) return c.lider.p >= 0.999 ? `Os três fechados ${quando} 🔥` : `Os três empatados em ${pct(c.lider.p)} ${quando}: tudo equilibrado.`;
  return `${l.emoji} ${l.nome} puxa ${quando} (${pct(c.lider.p)}) e ${t.emoji} ${t.nome} segura (${pct(c.lanterna.p)}): ${Math.round(c.diferenca * 100)} pontos de diferença.`;
}

/** As 3 barras lado a lado, em % (a comparação entre os macros). */
function duelo(painel) {
  return h('div', { class: 'duelo', role: 'img', 'aria-label': MACROS.map((m) => `${m.nome} ${pct(painel[m.id].hoje)}`).join(', ') },
    MACROS.map((m) => h('div', { class: `duelo-col ${painel[m.id].tem ? '' : 'sem'}`, style: { '--c': m.cor, '--p': Math.min(1, painel[m.id].hoje).toFixed(3) } },
      h('span', { class: 'duelo-pct' }, painel[m.id].tem ? pct(painel[m.id].hoje) : '–'),
      h('div', { class: 'duelo-tubo' }, h('i')),
      h('span', { class: 'duelo-em' }, m.emoji))));
}

/** A semana: cada dia com 3 barrinhas (uma por macro); clicar abre o dia. */
function semanaTrio(e, dia, hoje, painel, irPara) {
  const seg = inicioSemana(dia);
  return h('div', { class: 'semana-trio' }, LETRAS_SEMANA.map((letra, i) => {
    const d = somaDias(seg, i);
    const futuro = d > hoje;
    const vals = MACROS.map((m, k) => ({ m, p: futuro || !painel[m.id].tem ? null : painel[m.id].semana[i] ?? 0, k }));
    const todos = vals.every((v) => v.p == null || v.p >= 0.999) && vals.some((v) => v.p != null);
    const titulo = futuro ? dataLonga(d) : `${dataLonga(d)} · ${vals.filter((v) => v.p != null).map((v) => `${v.m.nome} ${pct(v.p)}`).join(' · ')}`;
    return h(futuro ? 'div' : 'button', {
      class: `st-dia ${d === hoje ? 'hoje' : ''} ${d === dia && d !== hoje ? 'sel' : ''} ${futuro ? 'futuro' : ''} ${todos ? 'cheio' : ''}`,
      title: titulo,
      onClick: futuro ? null : () => irPara(d),
    },
      h('span', { class: 'st-letra' }, letra),
      h('div', { class: 'st-barras' }, vals.map((v) => h('i', { style: { '--c': v.m.cor, '--p': (v.p ?? 0).toFixed(3) }, class: v.p == null ? 'vazio' : '' }))));
  }));
}

/**
 * Desenha o cartão inteiro em `raiz`.
 * opcoes = { e, dia, hoje, limiar, nomeDia, irPara, rodape } — `rodape` são os chips por hábito.
 */
export function renderTrio(raiz, { e, dia, hoje, limiar, nomeDia, irPara, rodape = null }) {
  const passado = dia !== hoje;
  const painel = painelMacros(e, dia, hoje, limiar);
  const algum = MACROS.some((m) => painel[m.id].tem);
  const acesos = MACROS.filter((m) => painel[m.id].ofensiva > 0 || painel[m.id].garantido).length;
  raiz.className = `card ofensiva trio-card ${acesos ? '' : 'fria'} ${passado ? 'passado' : ''}`;
  raiz.replaceChildren(
    h('div', { class: 'trio-cab' },
      h('h2', { class: 'trio-tit' }, 'Suas 3 ofensivas'),
      h('span', { class: 'trio-meta', title: 'Cada macro acende quando passa dessa porcentagem no dia' }, `meta do dia ${pct(limiar)}`)),
    h('div', { class: 'trio' }, MACROS.map((m) => colunaMacro(m, painel[m.id], { passado }))),
    algum ? h('div', { class: 'trio-comparar' },
      duelo(painel),
      h('p', { class: 'trio-frase' }, passado ? [h('b', null, nomeDia), ': ', fraseComparacao(painel, 'nesse dia')] : fraseComparacao(painel))) : null,
    h('div', { class: 'semana-trio-cx' }, semanaTrio(e, dia, hoje, painel, irPara)),
    rodape);
  return painel;
}
