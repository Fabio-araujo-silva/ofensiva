// Painel do admin da versão online: quem entra, quando, como, de onde.
import { h } from './util.js';

const raiz = document.getElementById('painel');
const fa = window.FaLogin;

const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');
const onde = (a) => [a.cidade, a.regiao, a.pais].filter(Boolean).join(', ') || '—';

function pessoa(p) {
  return h('div', { class: 'pessoa' },
    p.foto ? h('img', { src: p.foto, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'sem' }),
    h('div', null, h('div', null, p.nome || p.email), p.nome && h('div', { class: 'suave' }, p.email)));
}

function aviso(texto, botao) {
  raiz.replaceChildren(h('p', { class: 'aviso' }, texto, botao ? h('br') : null, botao || null));
}

function desenhar(d) {
  const hoje = new Date().toISOString().slice(0, 10);
  const ativosHoje = d.porDia.find((x) => x.dia === hoje)?.pessoas ?? 0;
  const total30 = d.porDia.reduce((s, x) => s + x.acessos, 0);
  const max = Math.max(1, ...d.porDia.map((x) => x.acessos));
  const eu = fa.usuario();

  raiz.replaceChildren(
    h('header', null,
      h('h1', { class: 'cresce' }, '🔥 Ofensiva · admin'),
      h('span', { class: 'suave' }, eu?.email),
      h('a', { href: '/' }, 'voltar pro app')),

    h('div', { class: 'cartoes' },
      h('div', { class: 'cartao' }, h('b', null, d.pessoas.length), h('span', null, 'pessoas')),
      h('div', { class: 'cartao' }, h('b', null, ativosHoje), h('span', null, 'entraram hoje')),
      h('div', { class: 'cartao' }, h('b', null, total30), h('span', null, 'visitas em 30 dias')),
      h('div', { class: 'cartao' }, h('b', null, d.pessoas.filter((p) => p.resumo.habitos > 0).length), h('span', null, 'com hábitos criados'))),

    h('section', null,
      h('h2', null, 'Visitas por dia (30 dias)'),
      d.porDia.length
        ? h('div', { class: 'barras' }, d.porDia.map((x) => h('div', { style: { height: `${(x.acessos / max) * 100}%` }, 'data-t': `${x.dia.slice(8)}/${x.dia.slice(5, 7)}: ${x.acessos} visitas, ${x.pessoas} pessoas` })))
        : h('p', { class: 'suave' }, 'Ninguém entrou ainda.')),

    h('section', null,
      h('h2', null, 'Como entram'),
      h('div', { class: 'chips' }, d.como.map((c) => h('span', { class: 'chip' }, `${c.como}: ${c.n}`))),
      h('p', { class: 'suave' }, '"Google" = passou pela tela do Google agora · "sessão da vitrine" = já tinha entrado em outro app do Fabio · "já estava logado" = voltou com o login guardado neste navegador.')),

    h('section', null,
      h('h2', null, 'Pessoas'),
      h('div', { class: 'rolar' }, h('table', null,
        h('thead', null, h('tr', null, ['Quem', 'Desde', 'Último acesso', 'Visitas', 'Hábitos', 'Dias registrados', 'Última gravação'].map((t) => h('th', null, t)))),
        h('tbody', null, d.pessoas.map((p) => h('tr', null,
          h('td', null, pessoa(p)),
          h('td', null, dia(p.primeiro_login || p.criado_em)),
          h('td', null, quando(p.ultimo_acesso)),
          h('td', null, p.acessos),
          h('td', null, p.resumo.habitos),
          h('td', null, p.diasRegistrados),
          h('td', null, quando(p.ultima_gravacao)))))))),

    h('section', null,
      h('h2', null, 'Últimos acessos'),
      h('div', { class: 'rolar' }, h('table', null,
        h('thead', null, h('tr', null, ['Quando', 'Quem', 'Como', 'De onde', 'Aparelho', 'Navegador'].map((t) => h('th', null, t)))),
        h('tbody', null, d.acessos.map((a) => h('tr', null,
          h('td', null, quando(a.em)),
          h('td', null, a.nome || a.email),
          h('td', null, a.como),
          h('td', null, onde(a)),
          h('td', null, a.dispositivo || '—'),
          h('td', null, a.navegador || '—')))))))),
  );
}

async function iniciar() {
  if (!fa) return aviso('Não consegui carregar o login (sem internet?). Recarregue a página.');
  if (!fa.usuario()) return aviso('Entre com a conta de admin.', h('button', { onClick: () => fa.entrar() }, 'Entrar com Google'));
  const r = await fa.fetch('/api/admin', { cache: 'no-store' });
  if (r.status === 401) return aviso('O login venceu.', h('button', { onClick: () => fa.entrar() }, 'Entrar de novo'));
  if (r.status === 403) return aviso(`${fa.usuario().email} não é admin.`, h('button', { onClick: () => fa.entrar({ trocar: true }) }, 'Trocar de conta'));
  if (!r.ok) return aviso('O servidor não respondeu. Tente de novo em instantes.');
  desenhar(await r.json());
}

iniciar();
