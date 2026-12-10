// Aba "Agenda": calendário do mês com os eventos importantes (os que vêm e os que já aconteceram)
// e a lista de filmes pra assistir. Um filme com dia marcado (ou o dia em que foi assistido) também
// aparece no calendário.
import { h, svg, ICONES, uid, somaDias, diffDias, inicioSemana, LETRAS_SEMANA, dataLonga, dataMedia, pad, manterCampos } from './util.js';
import { S, mudar, render, botaoConfirmar } from './store.js';
import { CORES_MATERIA } from './pomodoro.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const COR_FILME = '#d6a6e6';
const MAX_NA_CELULA = 3;

// o que está aberto na tela (não vai pro servidor)
const V = { mes: null, dia: null, assistidosAbertos: false };
const mesDe = (d) => d.slice(0, 7);
const mmdd = (d) => d.slice(5);
const bissexto = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** a data de um evento anual num ano (29/02 cai em 28/02 nos anos que não têm) */
const noAno = (ev, y) => (mmdd(ev.dia) === '02-29' && !bissexto(y) ? `${y}-02-28` : `${y}-${mmdd(ev.dia)}`);

/** O evento acontece no dia `d`? (os anuais repetem todo ano a partir do primeiro) */
export function eventoNoDia(ev, d) {
  if (ev.dia === d) return true;
  return !!ev.anual && d > ev.dia && noAno(ev, Number(d.slice(0, 4))) === d;
}

/** Próxima vez (a partir de `hoje`, inclusive) que o evento acontece; null se já passou de vez. */
export function proximaVez(ev, hoje) {
  if (ev.dia >= hoje) return ev.dia;
  if (!ev.anual) return null;
  const y = Number(hoje.slice(0, 4));
  const c = noAno(ev, y);
  return c >= hoje ? c : noAno(ev, y + 1);
}

/** "hoje", "amanhã", "em 12 dias", "há 3 meses", "em 1 ano e 2 meses" */
export function relativo(d, hoje = S.hoje) {
  const n = diffDias(hoje, d);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  const a = Math.abs(n);
  let t;
  if (a < 45) t = `${a} dias`;
  else if (a < 365) { const m = Math.round(a / 30.44); t = `${m} ${m === 1 ? 'mês' : 'meses'}`; }
  else {
    const y = Math.floor(a / 365.25);
    const m = Math.floor((a - y * 365.25) / 30.44);
    t = `${y} ${y === 1 ? 'ano' : 'anos'}${m ? ` e ${m} ${m === 1 ? 'mês' : 'meses'}` : ''}`;
  }
  return n > 0 ? `em ${t}` : `há ${t}`;
}

/** Próximos eventos (para o Claudinho e o cabeçalho). */
export function proximosEventos(e, hoje, n = 5) {
  return (e.eventos || [])
    .map((ev) => ({ ev, quando: proximaVez(ev, hoje) }))
    .filter((x) => x.quando)
    .sort((a, b) => (a.quando + (a.ev.hora || '')).localeCompare(b.quando + (b.ev.hora || '')))
    .slice(0, n);
}

/** Tudo o que aparece num dia do calendário: eventos e filmes. */
function itensDoDia(e, d) {
  const evs = e.eventos.filter((ev) => eventoNoDia(ev, d))
    .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'))
    .map((ev) => ({ tipo: 'evento', id: ev.id, titulo: ev.titulo, cor: ev.cor, hora: ev.hora, anual: ev.anual && ev.dia !== d }));
  const fms = e.filmes.filter((f) => (f.visto ? f.vistoEm === d : f.dia === d))
    .map((f) => ({ tipo: 'filme', id: f.id, titulo: f.titulo, cor: COR_FILME, visto: f.visto }));
  return [...evs, ...fms];
}

const irPara = (d) => { V.dia = d; V.mes = mesDe(d); renderAgenda(); };

export function renderAgenda() {
  const raiz = document.getElementById('agenda-vista');
  if (!raiz || !document.body.classList.contains('vista-agenda')) return;
  V.dia ??= S.hoje;
  V.mes ??= mesDe(S.hoje);
  manterCampos(raiz, () => desenhar(raiz));
}

function desenhar(raiz) {
  const e = S.estado;
  const prox = proximosEventos(e, S.hoje, 1)[0];
  raiz.replaceChildren(
    h('div', { class: 'cabecalho-secao' },
      h('h2', { class: 'secao' }, 'Agenda'),
      prox ? h('span', { class: 'nota-dia' }, `próximo: ${prox.ev.titulo} · ${relativo(prox.quando)}`) : null),
    h('div', { class: 'ag-grade' },
      cartaoCalendario(e),
      h('div', { class: 'ag-lado' }, cartaoDia(e), cartaoListas(e))),
    cartaoFilmes(e));
}

// ---------------------------------------------------------------------
// calendário do mês
// ---------------------------------------------------------------------
function cartaoCalendario(e) {
  const [y, m] = V.mes.split('-').map(Number);
  const primeiro = `${V.mes}-01`;
  const ultimo = `${V.mes}-${pad(new Date(y, m, 0).getDate())}`;
  const ini = inicioSemana(primeiro);
  const fim = somaDias(inicioSemana(ultimo), 6);
  const mudarMes = (n) => { const d = new Date(y, m - 1 + n, 1); V.mes = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; renderAgenda(); };

  const celulas = [];
  for (let d = ini; d <= fim; d = somaDias(d, 1)) {
    const itens = itensDoDia(e, d);
    const cls = ['ag-cel'];
    if (mesDe(d) !== V.mes) cls.push('fora');
    if (d === S.hoje) cls.push('hoje');
    if (d < S.hoje) cls.push('passado');
    if (d === V.dia) cls.push('sel');
    if (itens.length) cls.push('tem');
    celulas.push(h('button', {
      class: cls.join(' '), 'data-d': d,
      'aria-label': `${dataLonga(d)}${itens.length ? `: ${itens.map((i) => i.titulo).join(', ')}` : ''}`,
      'aria-pressed': String(d === V.dia),
      onClick: () => { V.dia = d; if (mesDe(d) !== V.mes) V.mes = mesDe(d); renderAgenda(); },
    },
      h('span', { class: 'ag-num' }, String(Number(d.slice(8)))),
      itens.length ? h('span', { class: 'ag-itens' },
        itens.slice(0, MAX_NA_CELULA).map((i) => h('span', { class: `ag-item ${i.visto ? 'visto' : ''}`, style: { '--c': i.cor } }, i.tipo === 'filme' ? `🎬 ${i.titulo}` : i.titulo)),
        itens.length > MAX_NA_CELULA ? h('span', { class: 'ag-mais' }, `+${itens.length - MAX_NA_CELULA}`) : null) : null));
  }

  return h('section', { class: 'card ag-cal' },
    h('div', { class: 'ag-cal-cab' },
      h('button', { class: 'mini-btn', 'aria-label': 'Mês anterior', onClick: () => mudarMes(-1) }, svg(ICONES.esq)),
      h('h3', { class: 'ag-mes' }, MESES[m - 1], h('span', null, ` ${y}`)),
      h('button', { class: 'mini-btn', 'aria-label': 'Próximo mês', onClick: () => mudarMes(1) }, svg(ICONES.dir)),
      h('span', { class: 'cresce' }),
      V.mes !== mesDe(S.hoje) || V.dia !== S.hoje ? h('button', { class: 'btn-texto', onClick: () => irPara(S.hoje) }, 'hoje') : null),
    h('div', { class: 'ag-semana' }, LETRAS_SEMANA.map((l) => h('span', null, l))),
    h('div', { class: 'ag-dias' }, celulas));
}

// ---------------------------------------------------------------------
// o dia escolhido: o que tem nele e o formulário de novo evento
// ---------------------------------------------------------------------
function cartaoDia(e) {
  const d = V.dia;
  const evs = e.eventos.filter((ev) => eventoNoDia(ev, d)).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
  const fms = e.filmes.filter((f) => (f.visto ? f.vistoEm === d : f.dia === d));
  const alterar = (id, fn) => mudar((st) => { const ev = st.eventos.find((x) => x.id === id); if (ev) fn(ev); });

  const titulo = h('input', { class: 'entrada cresce', placeholder: d < S.hoje ? 'O que aconteceu? (ex.: entrei na USP)' : 'Novo evento (ex.: prova de Cálculo)', maxlength: '120', 'data-campo': 'ag-novo-titulo' });
  const data = h('input', { class: 'entrada ag-data', type: 'date', value: d, 'aria-label': 'Data do evento' }); // sem data-campo: acompanha o dia escolhido
  const hora = h('input', { class: 'entrada ag-hora', type: 'time', 'aria-label': 'Hora (opcional)', title: 'Hora (opcional)', 'data-campo': 'ag-novo-hora' });
  const anual = h('input', { type: 'checkbox' });
  const criar = () => {
    const t = titulo.value.trim();
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(data.value) ? data.value : d;
    if (!t) { titulo.focus(); return; }
    const ev = { id: 'ev' + uid(), titulo: t, dia, hora: hora.value || '', anual: anual.checked, cor: CORES_MATERIA[e.eventos.length % CORES_MATERIA.length], criado: Date.now() };
    titulo.value = ''; hora.value = ''; anual.checked = false;
    V.dia = dia; V.mes = mesDe(dia);
    mudar((st) => st.eventos.push(ev));
    setTimeout(() => document.querySelector('[data-campo="ag-novo-titulo"]')?.focus(), 0);
  };
  titulo.addEventListener('keydown', (ev) => ev.key === 'Enter' && criar());

  const linhaEvento = (ev) => {
    const repetido = ev.dia !== d; // ocorrência de um evento anual
    return h('li', { class: 'ag-ev', style: { '--c': ev.cor } },
      h('button', { class: 'ag-cor', title: 'Trocar cor', 'aria-label': 'Trocar cor', onClick: () => alterar(ev.id, (x) => (x.cor = CORES_MATERIA[(CORES_MATERIA.indexOf(x.cor) + 1) % CORES_MATERIA.length])) }),
      h('div', { class: 'ag-ev-corpo' },
        h('input', {
          class: 'ag-ev-titulo', value: ev.titulo, maxlength: '120', 'aria-label': 'Nome do evento', 'data-campo': `ag-t-${ev.id}`,
          onChange: (x) => x.target.value.trim() && alterar(ev.id, (y) => (y.titulo = x.target.value.trim())),
          onKeydown: (x) => x.key === 'Enter' && x.target.blur(),
        }),
        h('div', { class: 'ag-ev-meta' },
          repetido
            ? h('span', { class: 'ag-ev-rep' }, `🔁 todo ano desde ${dataMedia(ev.dia)}`)
            : h('input', { class: 'ag-ev-data', type: 'date', value: ev.dia, 'aria-label': 'Mudar a data', onChange: (x) => /^\d{4}-\d{2}-\d{2}$/.test(x.target.value) && (alterar(ev.id, (y) => (y.dia = x.target.value)), irPara(x.target.value)) }),
          h('input', { class: 'ag-ev-hora', type: 'time', value: ev.hora || '', 'aria-label': 'Hora', onChange: (x) => alterar(ev.id, (y) => (y.hora = x.target.value || '')) }),
          h('label', { class: 'ag-anual', title: 'Repetir todo ano (aniversários, datas especiais)' },
            h('input', { type: 'checkbox', checked: !!ev.anual, onChange: (x) => alterar(ev.id, (y) => (y.anual = x.target.checked)) }), 'todo ano'))),
      botaoConfirmar('×', 'apagar?', () => mudar((st) => (st.eventos = st.eventos.filter((x) => x.id !== ev.id)), { forcar: true }), 'mini-btn ag-apagar'));
  };

  const linhaFilme = (f) => h('li', { class: 'ag-ev ag-ev-filme', style: { '--c': COR_FILME } },
    h('span', { class: 'ag-filme-ic' }, '🎬'),
    h('div', { class: 'ag-ev-corpo' },
      h('b', null, f.titulo),
      h('div', { class: 'ag-ev-meta' }, f.visto ? `assistido${f.nota ? ' · ' + '★'.repeat(f.nota) : ''}` : 'filme marcado pra este dia')),
    !f.visto ? h('button', { class: 'btn-texto', onClick: () => marcarAssistido(f.id, d <= S.hoje ? d : S.hoje) }, 'assisti') : null);

  const vazio = !evs.length && !fms.length;
  return h('section', { class: 'card ag-dia' },
    h('div', { class: 'ag-dia-cab' },
      h('h3', null, dataLonga(d), Number(d.slice(0, 4)) !== new Date().getFullYear() ? ` de ${d.slice(0, 4)}` : ''),
      h('span', { class: `ag-rel ${d < S.hoje ? 'passado' : d === S.hoje ? 'hoje' : ''}` }, relativo(d))),
    vazio ? h('p', { class: 'ajuda' }, d < S.hoje ? 'Nada registrado neste dia.' : 'Nada marcado neste dia.') : h('ul', { class: 'ag-evs' }, evs.map(linhaEvento), fms.map(linhaFilme)),
    h('div', { class: 'ag-form' },
      h('div', { class: 'linha' }, titulo, h('button', { class: 'btn-primario', onClick: criar }, svg(ICONES.mais), 'Adicionar')),
      h('div', { class: 'linha ag-form-extra' }, data, hora, h('label', { class: 'ag-anual' }, anual, 'repete todo ano'))));
}

// ---------------------------------------------------------------------
// próximos e os que já aconteceram
// ---------------------------------------------------------------------
function cartaoListas(e) {
  const prox = proximosEventos(e, S.hoje, 6);
  const passados = e.eventos.filter((ev) => ev.dia < S.hoje).sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 6);
  const item = (ev, quando) => h('li', null,
    h('button', { class: 'ag-li', style: { '--c': ev.cor }, onClick: () => irPara(quando) },
      h('i'),
      h('span', { class: 'ag-li-tit' }, ev.titulo, ev.anual ? h('small', null, ' 🔁') : null),
      h('span', { class: 'ag-li-quando' }, `${dataMedia(quando)}${ev.hora ? ' · ' + ev.hora : ''}`),
      h('b', { class: 'ag-li-rel' }, relativo(quando))));
  if (!prox.length && !passados.length) {
    return h('section', { class: 'card ag-listas' }, h('p', { class: 'ajuda' }, 'Escolha um dia no calendário e anote o que vai acontecer (provas, viagens, aniversários) ou o que já aconteceu e você quer lembrar.'));
  }
  return h('section', { class: 'card ag-listas' },
    prox.length ? [h('h4', null, 'Vem aí'), h('ul', { class: 'ag-ul' }, prox.map((x) => item(x.ev, x.quando)))] : null,
    passados.length ? [h('h4', null, 'Já aconteceu'), h('ul', { class: 'ag-ul passados' }, passados.map((ev) => item(ev, ev.dia)))] : null);
}

// ---------------------------------------------------------------------
// filmes pra assistir
// ---------------------------------------------------------------------
function marcarAssistido(id, dia = S.hoje) {
  mudar((st) => { const f = st.filmes.find((x) => x.id === id); if (f) { f.visto = true; f.vistoEm = dia; } });
}

/** Linhas coladas viram vários filmes (tira marcadores como "-", "•", "1."). */
function linhas(txt) {
  const ls = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return ls.map((l) => (ls.length > 1 ? l.replace(/^(?:[-–—•*·]|\d+[.)])\s+/, '') : l).trim().slice(0, 150)).filter(Boolean);
}

function cartaoFilmes(e) {
  const pendentes = e.filmes.filter((f) => !f.visto)
    .sort((a, b) => (a.dia || '9999').localeCompare(b.dia || '9999') || a.criado - b.criado);
  const vistos = e.filmes.filter((f) => f.visto).sort((a, b) => (b.vistoEm || '').localeCompare(a.vistoEm || ''));
  const alterar = (id, fn) => mudar((st) => { const f = st.filmes.find((x) => x.id === id); if (f) fn(f); });
  const apagar = (f) => botaoConfirmar('×', 'apagar?', () => mudar((st) => (st.filmes = st.filmes.filter((x) => x.id !== f.id)), { forcar: true }), 'mini-btn ag-apagar');

  const novo = h('textarea', { class: 'entrada cresce mt-area', rows: '1', placeholder: 'Nome do filme', title: 'Dá pra colar uma lista (um filme por linha)', 'data-campo': 'fm-novo' });
  const criar = () => {
    const ls = linhas(novo.value);
    if (!ls.length) return;
    novo.value = '';
    const agora = Date.now();
    mudar((st) => ls.forEach((titulo, i) => st.filmes.push({ id: 'fm' + uid(), titulo, visto: false, vistoEm: null, dia: null, nota: 0, criado: agora + i })));
    setTimeout(() => document.querySelector('[data-campo="fm-novo"]')?.focus(), 0);
  };
  novo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); criar(); } });
  novo.addEventListener('paste', () => setTimeout(() => { if (novo.value.includes('\n')) criar(); }, 0));

  const nomeEditavel = (f) => {
    const el = h('span', { class: 'fm-nome', title: 'Duplo clique para editar' }, f.titulo);
    el.addEventListener('dblclick', () => {
      const inp = h('input', { class: 'todo-edit', value: f.titulo, maxlength: '150' });
      const ok = () => { const v = inp.value.trim(); if (v && v !== f.titulo) alterar(f.id, (x) => (x.titulo = v)); else render(); };
      inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = f.titulo; inp.blur(); } });
      inp.addEventListener('blur', ok, { once: true });
      el.replaceWith(inp);
      inp.focus();
    });
    return el;
  };

  const linhaPendente = (f) => h('li', { class: 'fm' },
    h('button', { class: 'caixa', title: 'Já assisti', 'aria-label': `Marcar ${f.titulo} como assistido`, onClick: () => marcarAssistido(f.id) }, svg(ICONES.check)),
    nomeEditavel(f),
    f.dia ? h('button', { class: `fm-quando ${f.dia < S.hoje ? 'atrasado' : ''}`, title: 'Ver no calendário', onClick: () => irPara(f.dia) }, `📅 ${relativo(f.dia)}`) : null,
    h('input', { class: 'fm-data', type: 'date', value: f.dia || '', title: 'Marcar um dia pra assistir', 'aria-label': `Dia pra assistir ${f.titulo}`, onChange: (ev) => alterar(f.id, (x) => (x.dia = ev.target.value || null)) }),
    apagar(f));

  const estrelas = (f) => h('span', { class: 'fm-estrelas', role: 'group', 'aria-label': 'Nota' },
    [1, 2, 3, 4, 5].map((n) => h('button', {
      class: n <= (f.nota || 0) ? 'on' : '', 'aria-label': `${n} ${n === 1 ? 'estrela' : 'estrelas'}`, 'aria-pressed': String(n === f.nota),
      onClick: () => alterar(f.id, (x) => (x.nota = x.nota === n ? 0 : n)),
    }, '★')));

  const linhaVisto = (f) => h('li', { class: 'fm visto' },
    h('button', { class: 'caixa', title: 'Desmarcar (ainda não assisti)', 'aria-label': `Desmarcar ${f.titulo}`, onClick: () => alterar(f.id, (x) => { x.visto = false; x.vistoEm = null; }) }, svg(ICONES.check)),
    nomeEditavel(f),
    estrelas(f),
    f.vistoEm ? h('button', { class: 'fm-quando', title: 'Ver no calendário', onClick: () => irPara(f.vistoEm) }, dataMedia(f.vistoEm)) : null,
    apagar(f));

  return h('section', { class: 'card ag-filmes' },
    h('div', { class: 'ag-filmes-cab' },
      h('h3', null, '🎬 Filmes pra assistir'),
      h('span', { class: 'nota-dia' }, `${pendentes.length} na fila${vistos.length ? ` · ${vistos.length} ${vistos.length === 1 ? 'assistido' : 'assistidos'}` : ''}`)),
    h('div', { class: 'linha' }, novo, h('button', { class: 'btn-secundario', onClick: criar }, '+ filme')),
    pendentes.length ? h('ul', { class: 'fm-lista' }, pendentes.map(linhaPendente)) : h('p', { class: 'ajuda' }, vistos.length ? 'Fila vazia: assistiu tudo! 🍿' : 'Nenhum filme na fila ainda. Dá pra colar uma lista inteira, um por linha.'),
    vistos.length ? h('div', { class: 'fm-vistos' },
      h('button', { class: 'btn-texto', 'aria-expanded': String(V.assistidosAbertos), onClick: () => { V.assistidosAbertos = !V.assistidosAbertos; renderAgenda(); } },
        svg(V.assistidosAbertos ? ICONES.baixo : ICONES.dir), `Já assisti (${vistos.length})`),
      V.assistidosAbertos ? h('ul', { class: 'fm-lista' }, vistos.map(linhaVisto)) : null) : null);
}

// o calendário abre no dia de hoje quando a data vira
export function aoVirarDia(antigo, novo) {
  if (V.dia === antigo) V.dia = novo;
  if (V.mes === mesDe(antigo)) V.mes = mesDe(novo);
}

