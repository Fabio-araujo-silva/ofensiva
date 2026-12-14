// O "Mais" da barra de abas do celular: abre uma folhinha com as abas que não
// cabem na barra (Tarefas, Ano, Matérias, Agenda), copiando ícone e nome delas.
import { h } from './util.js';

let aberto = null;

function fechar() {
  aberto?.menu.remove();
  aberto?.botao.setAttribute('aria-expanded', 'false');
  removeEventListener('pointerdown', foraDaqui, true);
  removeEventListener('keydown', esc);
  aberto = null;
}
const foraDaqui = (ev) => { if (aberto && !aberto.menu.contains(ev.target) && !aberto.botao.contains(ev.target)) fechar(); };
const esc = (ev) => { if (ev.key === 'Escape') { aberto?.botao.focus(); fechar(); } };

function abrir(botao) {
  const ids = botao.dataset.secs.split(' ');
  const itens = ids.map((id) => document.querySelector(`.nav-abas a[data-sec="${id}"]`)).filter(Boolean);
  const menu = h('nav', { class: 'mais-menu', 'aria-label': 'Mais seções' }, itens.map((a) => {
    const ic = a.querySelector('.nav-ic')?.cloneNode(true);
    return h('a', { href: a.getAttribute('href'), onClick: fechar }, ic, a.querySelector('.nav-tx')?.textContent ?? '');
  }));
  document.body.append(menu);
  botao.setAttribute('aria-expanded', 'true');
  aberto = { menu, botao };
  addEventListener('pointerdown', foraDaqui, true);
  addEventListener('keydown', esc);
  menu.querySelector('a')?.focus({ preventScroll: true });
}

export function iniciarNavMais() {
  const botao = document.querySelector('.nav-mais');
  botao?.addEventListener('click', () => (aberto ? fechar() : abrir(botao)));
  addEventListener('scroll', () => aberto && fechar(), { passive: true });
}
