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
  if (!r.ok) throw new ErroApi(r.status, j.erro || j.mensagem || `Erro ${r.status}`);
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

const irParaDisputa = () => setTimeout(() => document.getElementById('disputa')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
