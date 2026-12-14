// Aba "Disputa": grupos de amigos (nome + link de convite, 2 a 20 pessoas), o
// placar da semana ao vivo (média % dos 3 macros), você × um amigo macro a
// macro, os bichinhos de todo mundo andando e interagindo na arena, o mural do
// que acontece, a estante de troféus e a cerimônia de premiação.
// Tempo real: pergunta a versão do grupo a cada 4 s com a aba à vista
// (a resposta "nada mudou" é barata) e a cada 30 s com ela fora da tela.
// Só existe na versão online (precisa de contas pra ter amigos).
import { h, ICONES, pct, fmt, dataMedia, somaDias, inicioSemana, LETRAS_SEMANA } from './util.js';
import { S, abrirModal, avisar, botaoConfirmar } from './store.js';
import { NUVEM, apiFetch, chaveLocal } from './nuvem.js';
import { MACROS } from './macros.js';
import { placarDaSemana, diasDaSemana } from './placar.js';
import { ESPECIES, CORES, ACESSORIOS, MAX_BICHINHOS, estagioDe, humorDe, HUMORES } from './bichinhos-dados.js';
import { svgBichinho } from './bichinhos.js';
import { confete, som } from './efeitos.js';

const V = {
  grupos: null, // [{ id, nome, dono, membros }]
  meus: [], // meus bichinhos
  grupoId: null,
  painel: null, // o que o servidor mandou do grupo aberto
  versao: null,
  amigo: null, // id do amigo na comparação
  erro: null,
  vivoEm: 0, // última resposta do servidor
  eventosVistos: new Set(),
  timer: null,
  visivel: false, // a seção está na tela?
};
const LS_GRUPO = () => chaveLocal('ofensiva:disputa-grupo');
const LS_TROFEUS = () => chaveLocal('ofensiva:trofeus-vistos');
const LS_CONVITE = 'ofensiva:convite-pendente';

// o convite chega como …/#convite=CODIGO: guarda antes do login (a página pode recarregar)
const doLink = /^#convite=([a-z0-9]{6,20})$/i.exec(location.hash);
if (doLink) {
  try { localStorage.setItem(LS_CONVITE, doLink[1].toLowerCase()); } catch {}
  history.replaceState(null, '', location.pathname + location.search + '#disputa');
}

class ErroApi extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/** Chamada à API da Disputa → JSON (ou ErroApi com a mensagem do servidor). */
async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const r = await apiFetch(`/api/disputa${caminho}`, {
    method: metodo, cache: 'no-store',
    headers: corpo ? { 'content-type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  // erros de login vêm como { erro: 'entrar', mensagem }: a mensagem é o que dá pra mostrar
  if (!r.ok) throw new ErroApi(r.status, j.mensagem || j.erro || `Erro ${r.status}`);
  return j;
}

// ---------------------------------------------------------------------
// carregar e acompanhar ao vivo
// ---------------------------------------------------------------------

/** Lista de grupos e meus bichinhos; escolhe o grupo aberto (o último usado). */
async function carregarLista() {
  const j = await api('');
  V.grupos = j.grupos ?? [];
  V.meus = j.bichinhos ?? [];
  const salvo = Number(localStorage.getItem(LS_GRUPO())) || null;
  if (!V.grupos.some((g) => g.id === V.grupoId)) V.grupoId = V.grupos.some((g) => g.id === salvo) ? salvo : V.grupos[0]?.id ?? null;
}

function abrirGrupo(id) {
  if (V.grupoId === id) return;
  V.grupoId = id;
  V.painel = null; V.versao = null; V.amigo = null; V.eventosVistos = new Set();
  try { localStorage.setItem(LS_GRUPO(), String(id)); } catch {}
  renderDisputa();
  atualizar();
}

let emVoo = false;
/** Pergunta ao servidor se o grupo mudou; se mudou, redesenha e toca o que for novo. */
async function atualizar({ forcar = false } = {}) {
  if (!NUVEM || emVoo) return;
  emVoo = true;
  try {
    if (V.grupos == null || forcar) await carregarLista();
    if (!V.grupoId) { V.painel = null; V.erro = null; renderDisputa(); return; }
    const j = await api(`/grupos/${V.grupoId}${V.versao && !forcar ? `?v=${encodeURIComponent(V.versao)}` : ''}`);
    V.vivoEm = Date.now();
    V.erro = null;
    if (j.igual) { marcarVivo(); return; }
    const primeira = !V.painel;
    V.painel = j;
    V.versao = j.versao;
    if (!V.amigo || !j.membros.some((m) => m.id === V.amigo)) V.amigo = j.membros.find((m) => m.id !== j.eu)?.id ?? null;
    renderDisputa();
    tocarEventos(j.eventos, primeira);
    conferirTrofeu(j);
  } catch (err) {
    if (err.status === 404 || err.status === 403) { V.grupos = null; V.versao = null; V.painel = null; } // saiu do grupo / grupo apagado
    V.erro = err.message;
    renderDisputa();
  } finally {
    emVoo = false;
  }
}

/** O ritmo do tempo real: 4 s com a aba à vista, 30 s fora dela, parado com o app escondido. */
function agendar() {
  clearTimeout(V.timer);
  if (!NUVEM) return;
  const ms = document.visibilityState !== 'visible' ? null : V.visivel ? 4000 : 30_000;
  if (ms == null) return;
  V.timer = setTimeout(async () => { await atualizar(); agendar(); }, ms);
}

function marcarVivo() {
  const el = document.querySelector('#disputa .ds-vivo');
  if (!el) return;
  el.classList.remove('pulso'); void el.offsetWidth; el.classList.add('pulso');
}

// ---------------------------------------------------------------------
// grupos: criar, convidar, entrar, renomear, sair
// ---------------------------------------------------------------------
const linkDe = (codigo) => `${location.origin}/#convite=${codigo}`;

async function criarGrupo(nome) {
  try {
    const { grupo } = await api('/grupos', { metodo: 'POST', corpo: { nome } });
    await carregarLista();
    abrirGrupo(grupo.id);
    avisar(`Grupo "${grupo.nome}" criado: agora mande o link pros amigos`, 5000);
  } catch (err) { avisar(err.message); }
}

async function copiarLink(codigo, nome) {
  const url = linkDe(codigo);
  const texto = `Bora disputar quem mantém a ofensiva (estudo, treino e dieta)? Entra no grupo "${nome}":`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Ofensiva · Disputa', text: texto, url }); return; }
  } catch (err) { if (err?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${texto} ${url}`); avisar('Link do convite copiado'); }
  catch { avisar(url, 8000); }
}

/** O convite pendente (do link): mostra o grupo e pergunta se quer entrar. */
export async function conferirConvite() {
  if (!NUVEM) return;
  let codigo;
  try { codigo = localStorage.getItem(LS_CONVITE); } catch {}
  if (!codigo) return;
  try { localStorage.removeItem(LS_CONVITE); } catch {}
  let info;
  try { info = await api(`/convites/${codigo}`); } catch (err) { avisar(err.message, 6000); return; }
  if (info.jaMembro) { await carregarLista(); abrirGrupo(info.grupo.id); irParaDisputa(); return; }
  const corpo = h('div', { class: 'ds-convite' },
    h('div', { class: 'ds-convite-trofeu', 'aria-hidden': 'true' }, '🏆'),
    h('p', null, 'Você foi chamado pra disputa do grupo ', h('b', null, info.grupo.nome), '.'),
    h('div', { class: 'ds-rostos' }, info.membros.slice(0, 8).map((m) => rosto(m))),
    h('p', { class: 'ajuda' }, `${info.membros.length} ${info.membros.length === 1 ? 'pessoa' : 'pessoas'} no grupo. Eles vão ver suas 3 ofensivas, o % de cada macro e um resumo (kcal do dia × meta, nome do treino, horas de estudo). Os hábitos e as comidas continuam só seus.`),
    info.cheio ? h('p', { class: 'ajuda erro' }, 'O grupo está cheio (20 pessoas).') : null);
  const modal = abrirModal('Convite pra Disputa', corpo, {
    pe: [
      h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Agora não'),
      h('button', { class: 'btn-primario', disabled: info.cheio, onClick: async () => {
        try {
          const r = await api(`/convites/${codigo}`, { metodo: 'POST' });
          modal.fechar();
          await carregarLista();
          abrirGrupo(r.grupo.id);
          irParaDisputa();
          avisar(`🔥 Você entrou em "${r.grupo.nome}"`, 4500);
        } catch (err) { avisar(err.message); }
      } }, 'Entrar no grupo'),
    ],
  });
}

/** Abre a tela da Disputa (ela fica fora do feed, no #disputa); já nela, volta pro topo. */
const irParaDisputa = () => setTimeout(() => {
  if (location.hash === '#disputa') window.scrollTo({ top: 0, behavior: 'smooth' });
  else location.hash = '#disputa';
}, 120);

/** Ajustes do grupo: nome (dono), link novo (dono), tirar alguém (dono) e sair. */
function abrirAjustesGrupo(p) {
  const souDono = p.grupo.dono === p.eu;
  let nome = p.grupo.nome;
  const area = h('div', { class: 'ds-ajustes' },
    souDono ? h('div', { class: 'campo' }, h('label', null, 'Nome do grupo'),
      h('div', { class: 'linha' },
        h('input', { type: 'text', class: 'cresce', value: nome, maxlength: '40', onInput: (ev) => (nome = ev.target.value) }),
        h('button', { class: 'btn-primario', onClick: async () => {
          try { await api(`/grupos/${p.grupo.id}`, { metodo: 'PATCH', corpo: { nome } }); modal.fechar(); avisar('Nome trocado'); atualizar({ forcar: true }); } catch (err) { avisar(err.message); }
        } }, 'Salvar'))) : h('p', { class: 'ajuda' }, `Quem manda no grupo: ${p.membros.find((m) => m.id === p.grupo.dono)?.nome ?? '—'}.`),
    h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Link de convite'),
      h('div', { class: 'ds-link' }, h('code', null, linkDe(p.grupo.codigo))),
      h('div', { class: 'linha' },
        h('button', { class: 'btn-secundario', onClick: () => copiarLink(p.grupo.codigo, p.grupo.nome) }, 'Copiar / compartilhar'),
        souDono ? botaoConfirmar('Trocar o link', 'O link antigo para de valer. Trocar?', async () => {
          try { await api(`/grupos/${p.grupo.id}/link`, { metodo: 'POST' }); modal.fechar(); avisar('Link novo pronto (o antigo não vale mais)'); atualizar({ forcar: true }); } catch (err) { avisar(err.message); }
        }, 'btn-texto') : null)),
    h('div', { class: 'campo' }, h('span', { class: 'rot' }, `Pessoas (${p.membros.length})`),
      h('ul', { class: 'ds-pessoas' }, p.membros.map((m) => h('li', null,
        rosto(m), h('span', null, m.nome, m.id === p.grupo.dono ? ' 👑' : '', m.id === p.eu ? ' (você)' : ''),
        souDono && m.id !== p.eu ? botaoConfirmar('tirar', `Tirar ${m.nome}?`, async () => {
          try { await api(`/grupos/${p.grupo.id}/membros/${m.id}`, { metodo: 'DELETE' }); avisar(`${m.nome} saiu do grupo`); modal.fechar(); atualizar({ forcar: true }); } catch (err) { avisar(err.message); }
        }, 'btn-texto btn-perigo') : null)))),
    h('div', { class: 'ds-sair' }, botaoConfirmar('Sair do grupo', souDono && p.membros.length > 1 ? 'Sair? A coroa passa pra quem entrou primeiro.' : p.membros.length === 1 ? 'Sair? O grupo é apagado.' : 'Sair do grupo?', async () => {
      try {
        await api(`/grupos/${p.grupo.id}/sair`, { metodo: 'POST' });
        modal.fechar();
        V.grupoId = null; V.painel = null; V.versao = null;
        await atualizar({ forcar: true });
        avisar('Você saiu do grupo');
      } catch (err) { avisar(err.message); }
    })));
  const modal = abrirModal(p.grupo.nome, area);
}

/** Criar mais um grupo (já tem algum). */
function abrirNovoGrupo() {
  let nome = '';
  const area = h('div', { class: 'ds-ajustes' },
    h('div', { class: 'campo' }, h('label', null, 'Nome do grupo'), h('input', { type: 'text', maxlength: '40', placeholder: 'ex.: Os Imparáveis', onInput: (ev) => (nome = ev.target.value), onKeydown: (ev) => { if (ev.key === 'Enter') ok(); } })));
  const ok = () => { modal.fechar(); criarGrupo(nome); };
  const modal = abrirModal('Novo grupo', area, { pe: [h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Cancelar'), h('button', { class: 'btn-primario', onClick: ok }, 'Criar')] });
}

// ---------------------------------------------------------------------
// pedacinhos
// ---------------------------------------------------------------------
const CORES_PESSOA = ['#ff9a3c', '#8ec5f5', '#a6dd8f', '#f4a3b0', '#d6a6e6', '#f0dc82', '#86d0c5', '#ef8a8a'];
const corDe = (p, id) => CORES_PESSOA[Math.max(0, p?.membros.findIndex((m) => m.id === id)) % CORES_PESSOA.length];

/** Foto do Google (sem mandar de onde veio) ou a inicial do nome. */
function rosto(m, cor = '#ff9a3c') {
  const ini = h('span', { class: 'ds-rosto', style: { '--c': cor }, title: m.nome }, (m.nome || '?').slice(0, 1).toUpperCase());
  if (!m.foto) return ini;
  const img = h('img', { class: 'ds-rosto', src: m.foto, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy', title: m.nome, style: { '--c': cor } });
  img.addEventListener('error', () => img.replaceWith(ini), { once: true });
  return img;
}

/** "agora", "há 5 min", "há 2 h", "ontem"… */
function haQuanto(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 50) return 'agora';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return s < 172800 ? 'ontem' : `há ${Math.round(s / 86400)} dias`;
}

const nomeDe = (p, id) => (id === p.eu ? 'Você' : p.membros.find((m) => m.id === id)?.nome ?? 'Alguém');
const macroOf = (resumo, id) => resumo?.macros?.[id] ?? { tem: false, ofensiva: 0, hoje: 0, dias: {} };

// ---------------------------------------------------------------------
// placar da semana (ao vivo)
// ---------------------------------------------------------------------
const MEDALHA = ['🥇', '🥈', '🥉'];

function cartaoPlacar(p) {
  const seg = inicioSemana(p.hoje);
  const placar = placarDaSemana(p.membros, seg, p.hoje);
  const diasFaltam = 6 - diasDaSemana(seg, p.hoje).length + 1;
  const lider = placar[0];
  return h('div', { class: 'card ds-placar' },
    h('div', { class: 'dt-cab' },
      h('h3', null, '🏆 Placar da semana'),
      h('span', { class: 'dt-pilula' }, diasFaltam > 0 ? `fecha domingo · faltam ${diasFaltam} ${diasFaltam === 1 ? 'dia' : 'dias'}` : 'fecha hoje à meia-noite')),
    h('ol', { class: 'ds-ranking' }, placar.map((l) => {
      const eu = l.id === p.eu;
      return h('li', { class: `${eu ? 'eu' : ''} ${l.posicao === 1 && l.media > 0 ? 'lider' : ''}`, style: { '--c': corDe(p, l.id) } },
        h('span', { class: 'ds-pos' }, l.media > 0 && l.posicao <= 3 ? MEDALHA[l.posicao - 1] : `${l.posicao}º`),
        rosto(l, corDe(p, l.id)),
        h('div', { class: 'ds-rk-meio' },
          h('b', null, eu ? 'Você' : l.nome),
          h('div', { class: 'ds-rk-macros' }, MACROS.map((m) => h('span', { title: `${m.nome}: ${pct(l.macros[m.id])} na semana`, style: { '--c': m.cor } }, h('i', { style: { width: `${Math.round(l.macros[m.id] * 100)}%` } }))))),
        h('div', { class: 'ds-rk-media' }, h('b', null, pct(l.media)), h('small', null, 'média')));
    })),
    lider && lider.media > 0 && placar.length > 1
      ? h('p', { class: 'ajuda' }, placar.filter((l) => l.posicao === 1).length > 1 ? 'Empate no topo: se ficar assim, o troféu é dividido.' : `${lider.id === p.eu ? 'Você está' : `${lider.nome} está`} na frente com ${pct(lider.media)}. Conta: média do % de Estudo, Treino e Dieta em cada dia da semana (dia sem registro = 0).`)
      : h('p', { class: 'ajuda' }, placar.length < 2 ? 'Chame alguém pelo link pra disputa começar.' : 'Ninguém pontuou ainda nesta semana.'));
}

// ---------------------------------------------------------------------
// você × amigo
// ---------------------------------------------------------------------

/** O resumo curto do dia de alguém: kcal × meta, treino e estudo. */
function resumoDoDia(r) {
  const d = r?.dia ?? {};
  const partes = [];
  if (d.dieta?.kcal) partes.push(`🥗 ${fmt(d.dieta.kcal, 0)}${d.dieta.meta ? `/${fmt(d.dieta.meta, 0)}` : ''} kcal${d.dieta.tipo === 'deficit' ? ' · déficit' : d.dieta.tipo === 'superavit' ? ' · superávit' : ''}`);
  if (d.dieta?.aguaMl) partes.push(`💧 ${fmt(d.dieta.aguaMl / 1000, 1)} L`);
  if (d.dieta?.creatina) partes.push('💊 creatina');
  if (d.treino?.feito) partes.push(`🏋️ ${d.treino.nome || 'treinou'}`);
  else if (d.treino?.descanso) partes.push('😴 descanso');
  else if (d.treino?.nome) partes.push(`🏋️ hoje: ${d.treino.nome}`);
  if (d.estudo?.min) partes.push(`📚 ${d.estudo.min >= 60 ? `${fmt(d.estudo.min / 60, 1)} h` : `${d.estudo.min} min`} de estudo`);
  return partes;
}

function cartaoVersus(p) {
  const eu = p.membros.find((m) => m.id === p.eu);
  const outros = p.membros.filter((m) => m.id !== p.eu);
  if (!eu || !outros.length) return null;
  const amigo = outros.find((m) => m.id === V.amigo) ?? outros[0];
  const seg = inicioSemana(p.hoje);
  const dias = diasDaSemana(seg, p.hoje);
  const semana = (r, id) => { const m = macroOf(r, id); return m.tem ? dias.reduce((s, d) => s + (Number(m.dias?.[d]) || 0), 0) / dias.length : 0; };
  const lado = (m, cls) => h('div', { class: `vs-lado ${cls}` }, rosto(m, corDe(p, m.id)), h('b', null, m.id === p.eu ? 'Você' : m.nome),
    h('span', { class: 'vs-humor' }, HUMORES[humorDe(m.resumo, p.hora)].emoji, ' ', HUMORES[humorDe(m.resumo, p.hora)].frase));
  return h('div', { class: 'card ds-versus' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Você × amigo'),
      outros.length > 1 ? h('div', { class: 'ds-escolher' }, outros.map((m) => h('button', { class: m.id === amigo.id ? 'on' : '', onClick: () => { V.amigo = m.id; renderDisputa(); } }, m.nome))) : null),
    h('div', { class: 'vs-topo' }, lado(eu, 'va'), h('span', { class: 'vs-x' }, 'VS'), lado(amigo, 'vb')),
    h('div', { class: 'vs-macros' }, MACROS.map((m) => {
      const a = macroOf(eu.resumo, m.id), b = macroOf(amigo.resumo, m.id);
      const sa = semana(eu.resumo, m.id), sb = semana(amigo.resumo, m.id);
      const quem = (x, y) => (x > y + 0.005 ? 'ganha' : x < y - 0.005 ? 'perde' : '');
      return h('div', { class: 'vs-linha', style: { '--c': m.cor } },
        h('div', { class: `vs-val va ${quem(a.hoje, b.hoje)}` },
          h('span', { class: 'vs-fogo' }, `🔥${a.ofensiva}`),
          h('b', null, a.tem ? pct(a.hoje) : '–'),
          h('div', { class: 'vs-barra va' }, h('i', { style: { width: `${Math.min(100, a.hoje * 100)}%` } }))),
        h('div', { class: 'vs-meio' }, h('span', null, m.emoji), h('small', null, m.nome), h('small', { class: 'vs-sem' }, `${pct(sa)} × ${pct(sb)}`)),
        h('div', { class: `vs-val vb ${quem(b.hoje, a.hoje)}` },
          h('div', { class: 'vs-barra vb' }, h('i', { style: { width: `${Math.min(100, b.hoje * 100)}%` } })),
          h('b', null, b.tem ? pct(b.hoje) : '–'),
          h('span', { class: 'vs-fogo' }, `🔥${b.ofensiva}`)));
    })),
    h('p', { class: 'vs-legenda' }, 'hoje em %, 🔥 = dias seguidos · no meio: a semana (você × ', amigo.nome, ')'),
    h('div', { class: 'vs-resumos' },
      [eu, amigo].map((m) => h('div', { class: 'vs-resumo' }, h('b', null, m.id === p.eu ? 'Seu dia' : `Dia de ${m.nome}`),
        resumoDoDia(m.resumo).length ? h('ul', null, resumoDoDia(m.resumo).map((t) => h('li', null, t))) : h('p', { class: 'ajuda' }, m.resumo ? 'Nada registrado hoje ainda.' : 'Ainda não abriu o app online.')))));
}

// ---------------------------------------------------------------------
// a arena: os bichinhos de todo mundo andando e interagindo
// ---------------------------------------------------------------------
const INTERACOES = [
  { id: 'carinho', emoji: '💕', nome: 'Carinho', verbo: 'fez carinho em' },
  { id: 'cutucar', emoji: '👉', nome: 'Cutucar', verbo: 'cutucou' },
  { id: 'torcer', emoji: '📣', nome: 'Torcer', verbo: 'torceu por' },
  { id: 'provocar', emoji: '😜', nome: 'Provocar', verbo: 'provocou' },
  { id: 'festa', emoji: '🎉', nome: 'Festa', verbo: 'fez festa com' },
];
const BRINCADEIRAS = ['💕', '⚽', '🎵', '✨', '💬', '🍪', '🫶', '❓'];

const arena = { el: null, bichos: new Map(), timer: null, menu: null };

/** Um ponto aleatório dentro da arena (em %), longe das bordas. */
const pontoQualquer = () => ({ x: 8 + Math.random() * 84, y: 22 + Math.random() * 62 });

function moverPara(b, x, y) {
  b.x = Math.max(6, Math.min(94, x)); b.y = Math.max(18, Math.min(88, y));
  b.el.style.left = `${b.x}%`;
  b.el.style.top = `${b.y}%`;
  b.el.classList.toggle('vira', x < b.xAntes);
  b.xAntes = b.x;
}

/** Um emoji que sobe de cima de um bichinho e some. */
function estourar(b, emoji, n = 1) {
  for (let i = 0; i < n; i++) {
    const s = h('span', { class: 'ar-emoji', style: { '--dx': `${(Math.random() - 0.5) * 40}px`, animationDelay: `${i * 90}ms` } }, emoji);
    b.el.append(s);
    setTimeout(() => s.remove(), 1700 + i * 90);
  }
}

/** Uma fala curtinha em cima do bichinho. */
function falar(b, texto, ms = 2600) {
  b.el.querySelector('.ar-fala')?.remove();
  const f = h('span', { class: 'ar-fala' }, texto);
  b.el.append(f);
  setTimeout(() => f.remove(), ms);
}

/** Põe na arena quem chegou, tira quem saiu e atualiza o humor/tamanho de todos (sem perder a posição). */
function sincronizarArena(p) {
  arena.el ??= h('div', { class: `ar-chao ${V.visivel ? '' : 'pausado'}`, role: 'list', 'aria-label': 'Arena dos bichinhos' });
  const vivos = new Set();
  for (const m of p.membros) {
    const humor = humorDe(m.resumo, p.hora);
    const est = estagioDe(m.resumo);
    for (const bicho of m.bichinhos) {
      vivos.add(bicho.id);
      let b = arena.bichos.get(bicho.id);
      const assinatura = `${bicho.especie}|${bicho.cor}|${bicho.acessorio}|${humor}|${est.id}|${bicho.nome}`;
      if (!b) {
        const el = h('button', { class: 'ar-bicho', role: 'listitem', onClick: (ev) => { ev.stopPropagation(); abrirMenuBicho(V.painel, arena.bichos.get(bicho.id)); } });
        b = { id: bicho.id, dono: m.id, el, x: 50, y: 50, xAntes: 50 };
        arena.bichos.set(bicho.id, b);
        arena.el.append(el);
        const pt = pontoQualquer();
        moverPara(b, pt.x, pt.y);
      }
      Object.assign(b, { dono: m.id, nome: bicho.nome, humor, donoNome: m.id === p.eu ? 'você' : m.nome, especie: bicho.especie });
      if (b.assinatura !== assinatura) {
        b.assinatura = assinatura;
        b.el.className = `ar-bicho h-${humor} est-${est.id} ${m.id === p.eu ? 'meu' : ''}`;
        b.el.style.setProperty('--esc', est.escala);
        b.el.style.setProperty('--c', corDe(p, m.id));
        b.el.setAttribute('aria-label', `${bicho.nome}, ${ESPECIES.find((x) => x.id === bicho.especie)?.nome ?? ''} de ${b.donoNome}, ${HUMORES[humor].nome}`);
        b.el.replaceChildren(
          h('span', { class: 'ar-corpo', html: svgBichinho(bicho, humor, { titulo: bicho.nome }) }),
          h('span', { class: 'ar-nome' }, bicho.nome, h('small', null, m.id === p.eu ? 'seu' : m.nome)));
      }
    }
  }
  for (const [id, b] of arena.bichos) if (!vivos.has(id)) { b.el.remove(); arena.bichos.delete(id); }
  if (!arena.timer) arena.timer = setInterval(passearTodos, 3400);
  return arena.el;
}

/** A cada passo: cada bichinho anda um pouco; às vezes dois se encontram e brincam. */
function passearTodos() {
  if (document.visibilityState !== 'visible' || !V.visivel || !arena.el?.isConnected) return;
  const lista = [...arena.bichos.values()];
  for (const b of lista) {
    if (b.ocupadoAte > Date.now()) continue;
    if (b.humor === 'sonolento' && Math.random() < 0.7) continue; // dormindo quase não anda
    const passo = b.humor === 'radiante' ? 26 : b.humor === 'triste' || b.humor === 'cansado' ? 9 : 18;
    moverPara(b, b.x + (Math.random() - 0.5) * passo * 2, b.y + (Math.random() - 0.5) * passo);
  }
  if (lista.length >= 2 && Math.random() < 0.35) {
    const a = lista[Math.floor(Math.random() * lista.length)];
    const outros = lista.filter((x) => x !== a);
    const b = outros[Math.floor(Math.random() * outros.length)];
    if (a.ocupadoAte > Date.now() || b.ocupadoAte > Date.now()) return;
    a.ocupadoAte = b.ocupadoAte = Date.now() + 3000;
    moverPara(a, b.x + (a.x < b.x ? -9 : 9), b.y);
    setTimeout(() => estourar(b, BRINCADEIRAS[Math.floor(Math.random() * BRINCADEIRAS.length)]), 900);
  }
}

/** O menu de interações ao tocar num bichinho (no seu: carinho e festa). */
function abrirMenuBicho(p, b) {
  fecharMenu();
  if (!p || !b) return;
  const meu = b.dono === p.eu;
  const opcoes = INTERACOES.filter((i) => !meu || i.id === 'carinho' || i.id === 'festa');
  // perto do teto o menu abre pra baixo; perto das laterais ele encosta pra dentro
  const menu = h('div', { class: `ar-menu ${b.y < 55 ? 'abaixo' : ''}`, role: 'menu', style: { left: `${Math.max(22, Math.min(78, b.x))}%`, top: `${b.y}%` }, onClick: (ev) => ev.stopPropagation() },
    h('div', { class: 'ar-menu-tit' }, h('b', null, b.nome), h('small', null, `${meu ? 'seu' : `de ${b.donoNome}`} · ${HUMORES[b.humor].emoji} ${HUMORES[b.humor].frase}`)),
    h('div', { class: 'ar-menu-ops' }, opcoes.map((i) => h('button', { role: 'menuitem', onClick: () => { fecharMenu(); interagir(p, b, i); } }, h('span', null, i.emoji), i.nome))));
  arena.el.append(menu);
  arena.menu = menu;
  setTimeout(() => addEventListener('click', fecharMenu, { once: true }), 0);
}
function fecharMenu() { arena.menu?.remove(); arena.menu = null; }

/** Manda a interação pro grupo e já anima aqui (os outros veem no próximo tique do tempo real). */
async function interagir(p, alvo, i) {
  animarInteracao(p.eu, alvo, i);
  try {
    const r = await api(`/grupos/${p.grupo.id}/interacoes`, { metodo: 'POST', corpo: { tipo: i.id, alvo: alvo.dono, bicho: alvo.id } });
    if (r?.id) V.eventosVistos.add(r.id);
  } catch (err) { avisar(err.message); }
}

/** Um bichinho do autor corre até o alvo e solta os emojis da interação. */
function animarInteracao(autorId, alvo, i) {
  if (!alvo) return;
  const meus = [...arena.bichos.values()].filter((b) => b.dono === autorId && b !== alvo);
  const vai = meus[Math.floor(Math.random() * meus.length)];
  const agora = Date.now();
  alvo.ocupadoAte = agora + 2600;
  if (vai) {
    vai.ocupadoAte = agora + 2600;
    moverPara(vai, alvo.x + (vai.x < alvo.x ? -10 : 10), alvo.y);
    setTimeout(() => { estourar(alvo, i.emoji, i.id === 'festa' ? 5 : 3); alvo.el.classList.add(`fx-${i.id}`); setTimeout(() => alvo.el.classList.remove(`fx-${i.id}`), 1200); }, 750);
  } else {
    estourar(alvo, i.emoji, i.id === 'festa' ? 5 : 3);
    alvo.el.classList.add(`fx-${i.id}`); setTimeout(() => alvo.el.classList.remove(`fx-${i.id}`), 1200);
  }
}

// ---------------------------------------------------------------------
// o que acontece no grupo (mural + animações ao vivo)
// ---------------------------------------------------------------------
const macroNome = (id) => MACROS.find((m) => m.id === id) ?? { nome: id, emoji: '🔥' };

/** O texto de um evento do mural. */
function textoEvento(p, ev) {
  const quem = nomeDe(p, ev.autor);
  const d = ev.dados ?? {};
  const i = INTERACOES.find((x) => x.id === ev.tipo);
  if (i) {
    const alvoNome = d.alvo === p.eu ? 'você' : d.alvo ? nomeDe(p, d.alvo) : 'todo mundo';
    const bicho = d.bicho ? p.membros.flatMap((m) => m.bichinhos).find((b) => b.id === d.bicho) : null;
    return `${i.emoji} ${quem} ${i.verbo} ${bicho ? `${bicho.nome} (${d.alvo === p.eu ? 'seu' : `de ${alvoNome}`})` : alvoNome}`;
  }
  switch (ev.tipo) {
    case 'garantiu': return `🔥 ${quem} garantiu ${macroNome(d.macro).emoji} ${macroNome(d.macro).nome} hoje · ${d.ofensiva} ${d.ofensiva === 1 ? 'dia' : 'dias'}`;
    case 'perfeito': return `💯 ${quem} fechou os 3 macros hoje!`;
    case 'entrou': return `👋 ${quem} entrou no grupo`;
    case 'saiu': return `🚪 ${d.nome ?? quem} saiu do grupo`;
    case 'removido': return `🚪 ${d.nome ?? 'Alguém'} foi tirado do grupo`;
    case 'criou': return `✨ ${quem} criou o grupo`;
    case 'adotou': return `🐾 ${quem} adotou ${d.nome ?? 'um bichinho'}`;
    case 'trofeu': return `🏆 Troféu da semana de ${dataMedia(d.semana)}: ${(d.vencedores ?? []).map((id) => nomeDe(p, id)).join(' e ') || 'ninguém pontuou'}`;
    default: return `${quem}: ${ev.tipo}`;
  }
}

/** Anima o que chegou desde a última pergunta (na primeira carga só marca tudo como visto). */
function tocarEventos(eventos, primeira) {
  const p = V.painel;
  const novos = (eventos ?? []).filter((ev) => !V.eventosVistos.has(ev.id)).sort((a, b) => a.id - b.id);
  for (const ev of novos) V.eventosVistos.add(ev.id);
  if (primeira || !p) return;
  novos.forEach((ev, k) => setTimeout(() => {
    const d = ev.dados ?? {};
    const i = INTERACOES.find((x) => x.id === ev.tipo);
    if (i && ev.autor !== p.eu) {
      const alvo = arena.bichos.get(d.bicho) ?? [...arena.bichos.values()].find((b) => b.dono === d.alvo);
      animarInteracao(ev.autor, alvo, i);
      if (alvo) falar(alvo, `${nomeDe(p, ev.autor)} ${i.emoji}`);
      if (d.alvo === p.eu) avisar(textoEvento(p, ev), 4000);
    } else if (ev.tipo === 'garantiu' || ev.tipo === 'perfeito') {
      for (const b of arena.bichos.values()) if (b.dono === ev.autor) { estourar(b, ev.tipo === 'perfeito' ? '💯' : macroNome(d.macro).emoji, 3); b.el.classList.add('fx-festa'); setTimeout(() => b.el.classList.remove('fx-festa'), 1200); }
      if (ev.autor !== p.eu) avisar(textoEvento(p, ev), 4000);
    } else if (ev.tipo === 'entrou' || ev.tipo === 'adotou') {
      if (ev.autor !== p.eu) avisar(textoEvento(p, ev), 4000);
    }
  }, k * 700));
}

function cartaoMural(p) {
  const lista = (p.eventos ?? []).slice(0, 25);
  return h('div', { class: 'card ds-mural' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Mural'), h('span', { class: `ds-vivo ${Date.now() - V.vivoEm < 15000 ? 'on' : ''}`, title: 'Atualiza sozinho' }, h('i'), 'ao vivo')),
    lista.length ? h('ul', { class: 'ds-eventos' }, lista.map((ev) => h('li', { class: `ev-${ev.tipo}` },
      h('span', null, textoEvento(p, ev)), h('small', null, haQuanto(ev.em))))) : h('p', { class: 'ajuda' }, 'Quando alguém garantir um macro, adotar um bichinho ou cutucar alguém, aparece aqui na hora.'));
}

// ---------------------------------------------------------------------
// troféus: estante e cerimônia
// ---------------------------------------------------------------------
function cartaoTrofeus(p) {
  const tr = p.trofeus ?? [];
  const conta = new Map();
  for (const t of tr) for (const id of t.resultado?.vencedores ?? []) conta.set(id, (conta.get(id) ?? 0) + 1);
  return h('div', { class: 'card ds-trofeus' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Estante de troféus'), tr.length ? h('span', { class: 'dt-pilula' }, `${tr.length} ${tr.length === 1 ? 'semana' : 'semanas'}`) : null),
    tr.length ? h('div', { class: 'ds-estante' }, p.membros.map((m) => h('div', { class: 'ds-prateleira', style: { '--c': corDe(p, m.id) } },
      rosto(m, corDe(p, m.id)),
      h('span', { class: 'ds-taças', 'aria-label': `${conta.get(m.id) ?? 0} troféus` }, (conta.get(m.id) ?? 0) ? '🏆'.repeat(Math.min(conta.get(m.id), 8)) + (conta.get(m.id) > 8 ? ` ×${conta.get(m.id)}` : '') : h('small', null, 'nenhum ainda')),
      h('b', null, m.id === p.eu ? 'Você' : m.nome)))) : null,
    tr.length ? h('ul', { class: 'ds-semanas' }, tr.slice(0, 6).map((t) => h('li', null,
      h('span', null, `${dataMedia(t.resultado.segunda)} – ${dataMedia(t.resultado.domingo)}`),
      h('b', null, (t.resultado.vencedores ?? []).map((id) => nomeDe(p, id)).join(' e ') || '—'),
      h('button', { class: 'btn-texto', onClick: () => cerimonia(p, t) }, 'rever')))) : h('p', { class: 'ajuda' }, 'O primeiro troféu sai no domingo à meia-noite: quem tiver a maior média dos 3 macros na semana leva. Empate divide.'));
}

/** Mostra a cerimônia do troféu mais novo que eu ainda não vi. */
function conferirTrofeu(p) {
  const t = p.trofeus?.[0];
  if (!t) return;
  const chave = `${p.grupo.id}:${t.semana}`;
  let vistos;
  try { vistos = JSON.parse(localStorage.getItem(LS_TROFEUS()) || '[]'); } catch { vistos = []; }
  if (vistos.includes(chave)) return;
  // quem entrou depois do fim da semana não participou: só registra
  vistos = [...vistos.slice(-60), chave];
  try { localStorage.setItem(LS_TROFEUS(), JSON.stringify(vistos)); } catch {}
  if ((t.resultado?.placar ?? []).some((l) => l.id === p.eu)) setTimeout(() => cerimonia(p, t), 600);
}

/** A premiação: tela escura, holofote, o troféu cai, o pódio sobe com os bichinhos e chove confete. */
function cerimonia(p, t) {
  document.querySelector('.cer-fundo')?.remove();
  const placar = t.resultado?.placar ?? [];
  const venc = new Set(t.resultado?.vencedores ?? []);
  const top = placar.slice(0, 3);
  const ordemPodio = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top; // 2º, 1º, 3º
  const ganhei = venc.has(p.eu);
  const bichoDe = (id) => p.membros.find((m) => m.id === id)?.bichinhos?.[0] ?? null;
  const fechar = () => { fundo.classList.add('saindo'); setTimeout(() => fundo.remove(), 400); removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') fechar(); };
  const fundo = h('div', { class: `cer-fundo ${ganhei ? 'ganhei' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Premiação da semana', onClick: fechar },
    h('div', { class: 'cer-luz' }),
    h('div', { class: 'cer-cena', onClick: (ev) => ev.stopPropagation() },
      h('p', { class: 'cer-semana' }, `Semana de ${dataMedia(t.resultado.segunda)} a ${dataMedia(t.resultado.domingo)}`),
      h('div', { class: 'cer-trofeu', 'aria-hidden': 'true' }, '🏆'),
      h('h2', { class: 'cer-tit' }, venc.size ? (ganhei ? (venc.size > 1 ? 'Troféu dividido — e um é seu!' : 'O troféu é seu! 🎉') : `${[...venc].map((id) => nomeDe(p, id)).join(' e ')} ${venc.size > 1 ? 'dividem' : 'leva'} o troféu`) : 'Ninguém pontuou nessa semana'),
      h('div', { class: 'cer-podio' }, ordemPodio.map((l) => {
        const lugar = top.indexOf(l) + 1;
        const b = bichoDe(l.id);
        return h('div', { class: `cer-degrau d${l.posicao}`, style: { '--c': corDe(p, l.id), '--atraso': `${(4 - lugar) * 0.25 + 0.6}s` } },
          h('div', { class: 'cer-quem' },
            b ? h('span', { class: 'cer-bicho', html: svgBichinho(b, l.posicao === 1 ? 'radiante' : 'feliz') }) : rosto(l, corDe(p, l.id)),
            h('b', null, l.id === p.eu ? 'Você' : l.nome),
            h('small', null, pct(l.media))),
          h('div', { class: 'cer-bloco' }, h('span', null, MEDALHA[l.posicao - 1] ?? `${l.posicao}º`)));
      })),
      placar.length > 3 ? h('p', { class: 'cer-resto' }, placar.slice(3).map((l) => `${l.posicao}º ${l.id === p.eu ? 'você' : l.nome} ${pct(l.media)}`).join(' · ')) : null,
      h('button', { class: 'btn-primario cer-ok', onClick: fechar }, ganhei ? 'Bora defender o título 💪' : 'Bora pra próxima semana 🔥')));
  document.body.append(fundo);
  addEventListener('keydown', esc);
  if (S.estado?.perfil?.som !== false) setTimeout(() => som('ofensiva'), 700);
  const chuva = () => { if (!fundo.isConnected) return; confete(innerWidth / 2, innerHeight * 0.3, ['#ffc857', '#ff9a3c', '#fff6d5', '#8ec5f5', '#f4a3b0'], 90); };
  setTimeout(chuva, 1300);
  setTimeout(chuva, 2300);
  if (ganhei) setTimeout(chuva, 3300);
}

// ---------------------------------------------------------------------
// meus bichinhos: adotar, editar, soltar
// ---------------------------------------------------------------------
function abrirBichinho(atual = null) {
  const w = atual ? { ...atual } : { especie: ESPECIES[Math.floor(Math.random() * ESPECIES.length)].id, cor: CORES[Math.floor(Math.random() * CORES.length)], acessorio: 'nenhum', nome: '' };
  const meuResumo = V.painel?.membros.find((m) => m.id === V.painel.eu)?.resumo ?? null;
  const humor = humorDe(meuResumo, new Date().getHours());
  const area = h('div', { class: 'bc-editor' });
  const previa = h('div', { class: 'bc-previa' });
  const pintar = () => { previa.innerHTML = svgBichinho(w, humor, { titulo: w.nome || 'prévia' }); };
  const desenhar = () => {
    pintar();
    area.replaceChildren(
      previa,
      h('div', { class: 'campo' }, h('label', null, 'Nome'), h('input', { type: 'text', value: w.nome, maxlength: '20', placeholder: 'ex.: Biscoito', onInput: (ev) => (w.nome = ev.target.value) })),
      h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Espécie'),
        h('div', { class: 'bc-especies' }, ESPECIES.map((x) => h('button', { class: w.especie === x.id ? 'on' : '', title: x.nome, 'aria-label': x.nome, onClick: () => { w.especie = x.id; desenhar(); } },
          h('span', { html: svgBichinho({ ...w, especie: x.id }, 'feliz') }), h('small', null, x.nome))))),
      h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Cor'),
        h('div', { class: 'cores' }, CORES.map((c) => h('button', { class: `cor ${w.cor === c ? 'on' : ''}`, style: { background: c }, 'aria-label': `cor ${c}`, onClick: () => { w.cor = c; desenhar(); } })))),
      h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Acessório'),
        h('div', { class: 'segmentos bc-acess' }, ACESSORIOS.map((a) => h('button', { class: w.acessorio === a.id ? 'on' : '', onClick: () => { w.acessorio = a.id; desenhar(); } }, a.nome)))),
      h('p', { class: 'ajuda' }, `Ele cresce com a soma das suas 3 ofensivas (filhote → jovem aos 6 → adulto aos 18 → lenda aos 45) e fica com o humor do seu dia. Agora: ${HUMORES[humor].emoji} ${HUMORES[humor].nome}.`));
  };
  desenhar();
  const salvar = async () => {
    if (!w.nome.trim()) return avisar('Dê um nome pro bichinho');
    try {
      if (atual) await api(`/bichinhos/${atual.id}`, { metodo: 'PATCH', corpo: w });
      else await api('/bichinhos', { metodo: 'POST', corpo: w });
      modal.fechar();
      avisar(atual ? 'Bichinho atualizado' : `🐾 ${w.nome.trim()} chegou na arena!`);
      atualizar({ forcar: true });
    } catch (err) { avisar(err.message); }
  };
  const pe = [h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Cancelar')];
  if (atual) pe.unshift(botaoConfirmar('Soltar', `Soltar ${atual.nome}? Ele sai da arena.`, async () => {
    try { await api(`/bichinhos/${atual.id}`, { metodo: 'DELETE' }); modal.fechar(); avisar(`${atual.nome} foi passear pra sempre 🥲`); atualizar({ forcar: true }); } catch (err) { avisar(err.message); }
  }));
  pe.push(h('button', { class: 'btn-primario', onClick: salvar }, atual ? 'Salvar' : 'Adotar'));
  const modal = abrirModal(atual ? `Editar ${atual.nome}` : 'Adotar um bichinho', area, { largo: true, pe });
}

// ---------------------------------------------------------------------
// cartões do grupo e a seção
// ---------------------------------------------------------------------
function cartaoArena(p) {
  const meus = p.membros.find((m) => m.id === p.eu)?.bichinhos ?? [];
  const algum = p.membros.some((m) => m.bichinhos.length);
  const chao = sincronizarArena(p);
  return h('div', { class: 'card ds-arena' },
    h('div', { class: 'dt-cab' },
      h('h3', null, 'Arena'),
      h('div', { class: 'ds-meus' },
        meus.map((b) => h('button', { class: 'ds-meu', title: `Editar ${b.nome}`, onClick: () => abrirBichinho(b) }, h('span', { html: svgBichinho(b, 'feliz') }), b.nome)),
        meus.length < MAX_BICHINHOS ? h('button', { class: 'btn-secundario ds-adotar', onClick: () => abrirBichinho() }, h('span', { html: ICONES.mais }), meus.length ? 'Adotar' : 'Adotar um bichinho') : null)),
    h('div', { class: 'ar-palco' }, chao,
      !algum ? h('div', { class: 'ar-vazio' }, h('b', null, 'A arena está vazia'), h('span', null, 'Adote um bichinho: ele anda por aqui com os dos amigos, cresce com sua ofensiva e fica feliz ou triste conforme o seu dia.')) : null),
    algum ? h('p', { class: 'ajuda' }, 'Toque num bichinho pra fazer carinho, cutucar, torcer, provocar ou festa — o dono vê na hora.') : null);
}

function cabecalho(p) {
  const multi = (V.grupos?.length ?? 0) > 1;
  return h('div', { class: 'cabecalho-secao ds-cab' },
    h('h2', { class: 'secao' }, 'Disputa'),
    p ? h('button', { class: 'ds-grupo-nome', onClick: () => abrirAjustesGrupo(p), title: 'Ajustes do grupo' }, p.grupo.nome, h('small', null, `${p.membros.length} ${p.membros.length === 1 ? 'pessoa' : 'pessoas'}`)) : null,
    p ? h('span', { class: `ds-vivo ${Date.now() - V.vivoEm < 15000 ? 'on' : ''}`, title: 'Atualiza sozinho a cada poucos segundos' }, h('i'), 'ao vivo') : null,
    h('div', { class: 'ds-cab-acoes' },
      multi ? h('select', { class: 'ds-sel-grupo', 'aria-label': 'Grupo', onChange: (ev) => abrirGrupo(Number(ev.target.value)) },
        V.grupos.map((g) => h('option', { value: String(g.id), selected: g.id === V.grupoId }, `${g.nome} (${g.membros})`))) : null,
      p ? h('button', { class: 'btn-secundario', onClick: () => copiarLink(p.grupo.codigo, p.grupo.nome) }, h('span', { html: ICONES.mais }), 'Convidar') : null,
      V.grupos?.length ? h('button', { class: 'btn-texto', onClick: abrirNovoGrupo }, 'novo grupo') : null));
}

/** Sem grupo ainda: criar um ou explicar o link. */
function cartaoComecar() {
  let nome = '';
  const criar = () => criarGrupo(nome);
  return h('div', { class: 'card ds-comecar' },
    h('div', { class: 'ds-comecar-arte', 'aria-hidden': 'true' }, '🏆'),
    h('h3', null, 'Dispute a ofensiva com os amigos'),
    h('p', null, 'Crie um grupo, mande o link e acompanhem ao vivo quem está mantendo Estudo, Treino e Dieta. Domingo à meia-noite, quem tiver a maior média dos 3 macros na semana leva o troféu.'),
    h('div', { class: 'linha ds-criar' },
      h('input', { type: 'text', class: 'cresce', maxlength: '40', placeholder: 'Nome do grupo (ex.: Os Imparáveis)', 'data-campo': 'ds-nome-grupo', onInput: (ev) => (nome = ev.target.value), onKeydown: (ev) => { if (ev.key === 'Enter') criar(); } }),
      h('button', { class: 'btn-primario', onClick: criar }, 'Criar grupo')),
    h('p', { class: 'ajuda' }, 'Recebeu um link? É só abrir: o convite aparece aqui depois do login.'));
}

export function renderDisputa() {
  const raiz = document.getElementById('disputa');
  if (!raiz) return;
  if (!NUVEM) {
    raiz.replaceChildren(
      h('div', { class: 'cabecalho-secao' }, h('h2', { class: 'secao' }, 'Disputa')),
      h('div', { class: 'card ds-comecar' },
        h('div', { class: 'ds-comecar-arte', 'aria-hidden': 'true' }, '🏆'),
        h('h3', null, 'A Disputa é da versão online'),
        h('p', null, 'Ela precisa de contas pra ter amigos: grupos com link de convite, placar ao vivo, bichinhos e troféu da semana. Abra o Ofensiva online (com login do Google) pra disputar — aqui no computador o resto funciona igual.')));
    return;
  }
  const p = V.painel && V.painel.grupo.id === V.grupoId ? V.painel : null;
  let corpo;
  if (V.grupos == null && !V.erro) corpo = h('div', { class: 'card ds-carregando' }, h('span', { class: 'ds-vivo on' }, h('i')), 'Carregando a disputa…');
  else if (!V.grupoId) corpo = cartaoComecar();
  else if (!p) corpo = h('div', { class: 'card ds-carregando' }, V.erro ? h('span', null, `⚠️ ${V.erro} `, h('button', { class: 'btn-texto', onClick: () => atualizar({ forcar: true }) }, 'tentar de novo')) : 'Carregando o grupo…');
  else {
    corpo = h('div', { class: 'ds-grade' },
      h('div', { class: 'ds-col-a' }, cartaoArena(p), cartaoVersus(p), cartaoMural(p)),
      h('div', { class: 'ds-col-b' }, cartaoPlacar(p), cartaoTrofeus(p)));
  }
  raiz.replaceChildren(...[cabecalho(p), V.erro && p ? h('p', { class: 'ajuda ds-erro' }, `⚠️ ${V.erro}`) : null, corpo].filter(Boolean));
}

/** Liga a Disputa: primeira carga, convite pendente, ritmo do tempo real. */
export function iniciarDisputa() {
  renderDisputa();
  if (!NUVEM) return;
  const raiz = document.getElementById('disputa');
  if ('IntersectionObserver' in window && raiz) {
    new IntersectionObserver((ents) => {
      const antes = V.visivel;
      V.visivel = ents.some((x) => x.isIntersecting);
      arena.el?.classList.toggle('pausado', !V.visivel);
      if (V.visivel && !antes) { atualizar(); agendar(); }
    }, { rootMargin: '200px 0px' }).observe(raiz);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') atualizar(); agendar(); });
  atualizar().then(() => { conferirConvite(); agendar(); });
}
