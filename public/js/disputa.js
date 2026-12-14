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
