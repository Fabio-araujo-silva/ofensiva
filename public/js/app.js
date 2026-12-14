import {
  h, $, svg, ICONES, manterCampos, hojeISO, somaDias, parseISO, iso, diaSemana, inicioSemana, LETRAS_SEMANA,
  dataLonga, dataMedia, dataCurta, diffDias, nomeMes, fmt, pct, uid, comAlfa, numeroLivre, pad,
} from './util.js';
import {
  progresso, prog, okDia, ativos, inicioHabito, ofensivaHabito, recordeHabito, notaDia, okGeral, inicioGeral,
  ofensivaGeral, ofensivaGeralSe, recordeGeral, diasPerfeitos, pctHabito, descricaoMeta, detalheValor, fmtMetrica, rolarTodos, limparCache, valorDe,
  ehSoma, parcela, totalSoma, metricaTotal, itensNoDia,
} from './habitos.js';
import { S, carregar, definirRender, definirCartaoHabito, render, mudar, avisar, temPendencia } from './store.js';
import { registrarEntrada, SemLogin, telaEntrar, apiFetch } from './nuvem.js';
import { proverbioDoDia } from './proverbios.js';
import { horoscopoDoDia, leituraOffline } from './horoscopo.js';
import { renderSemana, rolarSemanais } from './semana.js';
import { renderFoco, renderPilula, abrirFoco, alvoPomodoro, materia, sessoesDoDia, resumoHojePorMateria, temaAtual, abrirSessoesDoDia } from './pomodoro.js';
import { renderMaterias } from './materias.js';
import { renderAgenda, proximosEventos, relativo, aoVirarDia } from './agenda.js';
import { renderDieta } from './dieta.js';
import { renderTreino } from './treino-ui.js';
import { renderDisputa, iniciarDisputa } from './disputa.js';
import { resumoHsk } from './hsk.js';
import { temaDe } from './temas.js';
import { iniciarClaudinho, reagir, mostrarClaudinho } from './claudinho.js';
import { confete, som, celebrarOfensiva } from './efeitos.js';
import { abrirOnboarding } from './onboarding.js';
import { abrirAjustes, abrirNovoHabito } from './ajustes.js';
import { iniciarMovimento, aposDesenhar } from './movimento.js';
import { renderTrio } from './trio.js';
import { iniciarNavMais } from './nav-mais.js';
import { macroDe, macroPorId, MACROS, painelMacros } from './macros.js';
import { habitosComAba } from './nutri.js';

// quadradinhos do mapa de calor: a cor do hábito fica mais opaca quanto mais do dia foi feito
const tomCelula = (cor, p) => comAlfa(cor, 0.16 + 0.84 * Math.min(1, p));
const fogo = (aceso, extra = '') => h('span', { class: `fogo ${aceso ? 'aceso' : ''} ${extra}`, html: ICONES.fogo });
const limiar = () => S.estado.perfil.limiar ?? 0.7;
const lerLS = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravarLS = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

// =====================================================================
// render geral
// =====================================================================
let foto = null; // o que estava completo no último render (para comemorar só mudanças)

function renderTudo() {
  limparCache();
  // o clima do fundo (html) e os detalhes que mudam no passado (body)
  const passado = S.dia !== S.hoje;
  const acesa = okGeral(notaDia(S.estado, S.hoje), limiar()) || ofensivaGeral(S.estado, S.hoje, limiar()) > 0;
  for (const el of [document.documentElement, document.body]) {
    el.classList.toggle('no-passado', passado);
    el.classList.toggle('chama-acesa', acesa);
  }
  renderTopo();
  renderNavTempo();
  renderOfensiva();
  renderProverbio();
  renderHoroscopo();
  renderRegistro();
  aplicarVista();
  renderTodos();
  renderSemana();
  renderAno();
  renderMaterias();
  renderAgenda();
  renderDieta();
  renderTreino();
  renderDisputa();
  renderFoco();
  renderPilula();
  renderBotaoPomodoro();
  mostrarClaudinho(S.estado.perfil.claudinho !== false && S.estado.onboardingFeito);
  detectarConquistas();
}
definirRender(renderTudo);
definirCartaoHabito(cardHabito);

function detectarConquistas() {
  const e = S.estado, d = S.hoje;
  const completos = new Set(ativos(e).filter((x) => prog(e, x, d).p >= 0.999).map((x) => x.id));
  const nd = notaDia(e, d);
  const geral = okGeral(nd, limiar());
  const dias = ofensivaGeral(e, d, limiar());
  const aberto = { dia: S.dia, ok: okGeral(notaDia(e, S.dia), limiar()) };
  const pm = painelMacros(e, d, d, limiar());
  const macrosOk = new Set(MACROS.filter((m) => pm[m.id].garantido).map((m) => m.id));
  const antes = foto;
  foto = { dia: d, completos, geral, perfeito: nd.perfeito, dias, aberto, macrosOk };
  if (!antes || antes.dia !== d) return;
  // um macro passou da meta do dia: a chama dele acende (com confete saindo da coluna dele)
  for (const m of MACROS.filter((x) => macrosOk.has(x.id) && !antes.macrosOk?.has(x.id))) {
    if (e.perfil.som !== false) som('ofensiva');
    avisar(`🔥 ${m.nome} garantido hoje · ${pm[m.id].ofensiva} ${pm[m.id].ofensiva === 1 ? 'dia' : 'dias'} seguidos`, 4500);
    const col = document.querySelector(`#ofensiva .macro[href="${{ estudo: '#materias', treino: '#treino', dieta: '#dieta' }[m.id]}"]`)?.getBoundingClientRect();
    if (col && col.width) confete(col.left + col.width / 2, col.top + 30, [m.cor, '#ffffff', '#ffc857'], 60);
  }
  // a chama cresceu sem ser por hoje: um dia passado foi corrigido
  if (dias > antes.dias && geral === antes.geral) {
    if (e.perfil.som !== false) som('ofensiva');
    avisar(`🔥 Ofensiva recuperada: ${antes.dias} → ${dias} ${dias === 1 ? 'dia' : 'dias'}`, 5000);
    const chama = $('#ofensiva .of-chama')?.getBoundingClientRect();
    if (chama) confete(chama.left + chama.width / 2, chama.top + chama.height / 2, ['#ff7a1f', '#ffc857', '#ffffff'], 60);
  } else if (aberto.dia !== d && aberto.dia === antes.aberto?.dia && aberto.ok && !antes.aberto.ok) {
    // o dia passado atingiu a meta, mas há outro buraco no caminho: avisa que ele já conta
    if (e.perfil.som !== false) som('ok');
    avisar(`🔥 ${dataLonga(aberto.dia)} agora conta pra ofensiva`, 4500);
  }

  const novos = [...completos].filter((id) => !antes.completos.has(id));
  const tocar = e.perfil.som !== false;
  for (const id of novos) {
    const hab = e.habitos.find((x) => x.id === id);
    const card = document.querySelector(`.hcard[data-hid="${id}"]`);
    if (card && S.dia === d && card.offsetParent) {
      const r = card.getBoundingClientRect();
      confete(r.left + r.width / 2, r.top + 40, [hab.cor, '#ffffff', '#ffc857'], 50);
      card.classList.add('pulo');
    }
  }
  if (geral && !antes.geral) {
    const n = ofensivaGeral(e, d, limiar());
    if (tocar) som('ofensiva');
    celebrarOfensiva(n, recordeGeral(e, d, limiar()));
    reagir('ofensiva', { dias: n });
  } else if (nd.perfeito && !antes.perfeito) {
    if (tocar) som('ofensiva');
    reagir('tudo');
  } else if (novos.length) {
    if (tocar) som('ok');
    const hab = e.habitos.find((x) => x.id === novos[0]);
    reagir('completou', { nome: hab.nome });
  }
}

// =====================================================================
// topo
// =====================================================================
function renderTopo() {
  const e = S.estado;
  const painel = painelMacros(e, S.hoje, S.hoje, limiar());
  const el = $('#topo-chama');
  const acesos = MACROS.filter((m) => painel[m.id].ofensiva > 0 || painel[m.id].garantido);
  el.className = `topo-chama trio-mini ${acesos.length ? '' : 'apagada'}`;
  el.title = MACROS.map((m) => `${m.nome}: ${painel[m.id].ofensiva} ${painel[m.id].ofensiva === 1 ? 'dia' : 'dias'}${painel[m.id].garantido ? ' (hoje garantido)' : ''}`).join(' · ');
  el.replaceChildren(...MACROS.filter((m) => painel[m.id].tem).map((m) => {
    const p = painel[m.id];
    return h('span', { class: `tm ${p.ofensiva || p.garantido ? '' : 'apagada'}`, style: { '--c': m.cor } }, fogo(p.garantido || p.ofensiva > 0, p.garantido ? 'vivo' : ''), h('b', null, String(p.ofensiva)));
  }));
}

// =====================================================================
// ofensiva (estilo Duolingo)
// =====================================================================
/** "12%" que falta para a meta (arredonda pra cima: nunca diz "faltam 0%" com a meta ainda aberta). */
const faltaPct = (media, lim) => `${Math.max(1, Math.ceil((lim - media) * 100 - 1e-6))}%`;
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function renderOfensiva() {
  const e = S.estado, hoje = S.hoje, dia = S.dia;
  const chips = ativos(e).length ? h('div', { class: 'chips-ofensiva' }, ativos(e).map((x) => {
    const k = ofensivaHabito(e, x, hoje);
    const m = macroPorId(macroDe(x));
    return h('span', { class: `chip-of ${k ? '' : 'zero'}`, style: m ? { '--c': m.cor } : null, title: `${x.nome}: ${k} ${k === 1 ? 'dia' : 'dias'} seguidos${m ? ` · macro ${m.nome}` : ' · fora dos macros'}` }, x.emoji, ' ', fogo(k > 0), String(k));
  })) : null;
  const nomeDia = maiuscula(nomeRelativo(dia) || dataMedia(dia));
  renderTrio($('#ofensiva'), { e, dia, hoje, limiar: limiar(), nomeDia, irPara: (d) => irPara(d, { rolar: true }), rodape: chips });
}

// =====================================================================
// provérbio do dia
// =====================================================================
function renderProverbio() {
  const p = proverbioDoDia(S.hoje);
  const leitura = lerLS('ofensiva.modoLeitura') === '1';
  const raiz = $('#proverbio');
  raiz.className = `card proverbio ${leitura ? 'modo-leitura' : ''}`;
  const revelar = (e) => e.currentTarget.classList.add('revelado');
  raiz.replaceChildren(
    h('div', { class: 'pv-topo' },
      h('div', { class: 'pv-selo' }, h('span', { class: 'carimbo' }, '谚语'), h('span', { class: 'rotulo' }, `provérbio do dia · ${dataCurta(S.hoje)}`)),
      h('button', {
        class: `btn-texto ${leitura ? 'ativo' : ''}`,
        title: 'Esconde pinyin e tradução para você tentar ler primeiro',
        onClick: () => { gravarLS('ofensiva.modoLeitura', leitura ? '0' : '1'); renderProverbio(); },
      }, svg(ICONES.olho), leitura ? 'modo leitura: on' : 'tentar ler primeiro')),
    h('p', { class: 'pv-hanzi', lang: 'zh-CN' }, p.h.split('，').map((parte, i, arr) => h('span', { class: 'pv-frase' }, parte + (i < arr.length - 1 ? '，' : '')))),
    h('div', { class: 'pv-pinyin borravel', onClick: revelar }, p.p),
    h('p', { class: 'pv-lit borravel', onClick: revelar }, `“${p.lit}”`),
    h('p', { class: 'pv-sent borravel', onClick: revelar }, p.sent),
    h('p', { class: 'pv-vida' }, h('b', null, 'pra levar pra vida'), p.vida)
  );
}

// =====================================================================
// horóscopo chinês do dia
// =====================================================================
const COR_ELEMENTO = { madeira: '#8fd18f', fogo: '#ff8a65', terra: '#d9b26f', metal: '#cfd6e0', 'água': '#7fb7ff' };
const COR_TOM = { 'favorável': '#8fdc8f', 'atenção': '#ff8a7a', misto: '#f6c98b', neutro: '#a1a1ad' };
let horoscopoPedido = null; // dia+nascimento já pedido ao Claude (evita repetir)

function fatosHoroscopo(hz) {
  return {
    signo: { pilar: hz.signo.hanzi, nome: hz.signo.nome, anoAstrologico: hz.signo.anoAstro, tracos: hz.signo.tracos },
    dia: { data: S.hoje, pilar: hz.dia.hanzi, pinyin: hz.dia.pinyin, nome: hz.dia.nome },
    relacoesEntreRamos: hz.ramos.map((r) => `${r.zh} (${r.nome}): ${r.texto}`),
    cincoElementos: `${hz.elementos.zh}, ${hz.elementos.nome}: ${hz.elementos.texto}`,
    tomDoDia: hz.tom,
    notaDe1a5: hz.nota,
    anoChines: `${hz.ano.nome} ${hz.ano.hanzi}`,
  };
}

async function pedirHoroscopo(hz, nasc) {
  const dia = S.hoje;
  horoscopoPedido = dia + nasc;
  try {
    const r = await apiFetch('/api/horoscopo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fatos: fatosHoroscopo(hz), contexto: contextoClaudinho() }),
    });
    const j = await r.json();
    if (j.leitura && S.hoje === dia && S.estado.perfil.nascimento === nasc) mudar((e) => (e.horoscopo = { dia, nasc, leitura: j.leitura }));
  } catch {
    /* fica a leitura offline */
  }
}

function renderHoroscopo() {
  const raiz = $('#horoscopo');
  const nasc = S.estado.perfil.nascimento;
  const selo = (txt) => h('div', { class: 'pv-selo' }, h('span', { class: 'carimbo' }, '生肖'), h('span', { class: 'rotulo' }, txt));
  if (!nasc) {
    const data = h('input', { type: 'date', class: 'entrada', max: S.hoje, min: '1900-01-01', 'aria-label': 'Data de nascimento' });
    raiz.replaceChildren(
      h('div', { class: 'hs-topo' }, selo('horóscopo chinês do dia')),
      h('div', { class: 'hs-vazio' },
        h('div', { class: 'hs-roda' }, ['🐀', '🐂', '🐅', '🐇', '🐉', '🐍', '🐎', '🐐', '🐒', '🐓', '🐕', '🐖'].map((a) => h('span', null, a))),
        h('p', null, 'Qual é a sua data de nascimento? Com ela eu descubro seu animal e elemento no zodíaco chinês e leio como o dia de hoje conversa com você.'),
        h('div', { class: 'linha' }, data, h('button', { class: 'btn-primario', onClick: () => data.value && mudar((e) => (e.perfil.nascimento = data.value)) }, 'Ver meu horóscopo'))));
    return;
  }

  const hz = horoscopoDoDia(nasc, S.hoje);
  const salvo = S.estado.horoscopo;
  const doClaude = salvo && salvo.dia === S.hoje && salvo.nasc === nasc ? salvo.leitura : null;
  const leitura = doClaude || leituraOffline(hz);
  if (!doClaude && S.claude.configurada && horoscopoPedido !== S.hoje + nasc) pedirHoroscopo(hz, nasc);

  const s = hz.signo, d = hz.dia;
  const bolinhas = h('span', { class: 'hs-nota', title: `energia do dia: ${hz.nota} de 5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= hz.nota ? 'on' : '' })));
  const elem = (nome, zh) => h('span', { class: 'hs-el', style: { '--e': COR_ELEMENTO[nome] } }, `${zh} ${nome}`);
  const fonte = doClaude
    ? '✦ leitura escrita pelo Claudinho a partir do calendário'
    : S.claude.configurada ? 'o Claudinho está escrevendo a leitura de hoje…' : 'leitura offline · com chave da API, o Claudinho escreve uma personalizada';

  raiz.replaceChildren(
    h('div', { class: 'hs-topo' },
      selo(`horóscopo chinês · ${dataCurta(S.hoje)}`),
      h('div', { class: 'hs-tom', style: { '--t': COR_TOM[hz.tom] } }, h('span', null, hz.tom), bolinhas)),
    h('div', { class: 'hs-grade' },
      h('div', { class: 'hs-bloco hs-signo' },
        h('span', { class: 'rotulo' }, 'seu signo'),
        h('div', { class: 'hs-animal' }, h('span', { class: 'hs-emoji' }, s.emoji), h('span', { class: 'hs-zh', lang: 'zh-CN' }, s.animalZh)),
        h('b', { class: 'hs-nome' }, s.nome),
        h('span', { class: 'hs-pilar' }, h('span', { lang: 'zh-CN' }, s.hanzi), ` · ${s.pinyin} · ano ${s.anoAstro}`),
        h('div', { class: 'hs-tracos' }, s.tracos.map((t) => h('span', null, t)))),
      h('div', { class: 'hs-bloco hs-dia' },
        h('span', { class: 'rotulo' }, 'hoje é dia do'),
        h('div', { class: 'hs-animal' }, h('span', { class: 'hs-emoji' }, d.emoji), h('span', { class: 'hs-zh', lang: 'zh-CN' }, `${d.hanzi}日`)),
        h('b', { class: 'hs-nome' }, d.nome),
        h('span', { class: 'hs-pilar' }, d.pinyin),
        h('div', { class: 'hs-rels' },
          hz.ramos.length
            ? hz.ramos.map((r) => h('span', { class: `hs-rel ${r.tom}`, title: r.texto }, h('b', { lang: 'zh-CN' }, r.zh), r.nome))
            : h('span', { class: 'hs-rel neutro', title: 'Sem relação tradicional forte entre os dois animais' }, h('b', null, '—'), 'sem relação forte com o seu animal'),
          h('span', { class: 'hs-rel elementos', title: hz.elementos.texto }, elem(d.elemento, d.elementoZh), '→', elem(s.elemento, s.elementoZh), hz.elementos.nome))),
      h('div', { class: 'hs-bloco hs-leitura' },
        [['Geral', leitura.geral], ['Foco', leitura.foco], ['Corpo', leitura.corpo], ['Conselho', leitura.conselho]]
          .filter(([, t]) => t).map(([k, t]) => h('p', null, h('b', null, k), t)),
        h('span', { class: 'hs-fonte' }, fonte))),
    h('div', { class: 'hs-pe' },
      `Ano chinês: ${hz.ano.emoji} `, h('span', { lang: 'zh-CN' }, hz.ano.hanzi), ` ${hz.ano.nome}`,
      hz.relAno.length ? ` · com o seu ${s.animal}: ${hz.relAno.map((r) => `${r.zh} ${r.nome}`).join(', ')}` : '',
      s.limiar || s.antesDoAnoNovo ? h('span', { class: 'hs-nota-ano' }, ' · o signo vira no 立春 (~4/fev); quem nasceu em jan/fev pode ter outro animal pelo Ano Novo Lunar') : null)
  );
}

// =====================================================================
// registro do dia
// =====================================================================
/** "💧 Água, 💊 Creatina e 🥗 Dieta estão na aba Dieta · 🏋️ Academia na aba Treino" (com link pras abas). */
function avisoDasAbas(e, abas) {
  const nomes = { dieta: [], treino: [] };
  for (const x of ativos(e)) if (abas.has(x.id)) nomes[abas.get(x.id)].push(`${x.emoji} ${x.nome}`);
  const lista = (n) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0]);
  const partes = [['dieta', 'Dieta'], ['treino', 'Treino']].filter(([id]) => nomes[id].length)
    .map(([id, rot]) => [`${lista(nomes[id])} ${nomes[id].length > 1 ? 'estão' : 'está'} na `, h('a', { href: `#${id}` }, `aba ${rot}`)]);
  if (!partes.length) return null;
  return h('p', { class: 'ajuda registro-abas' }, partes.flatMap((p, i) => (i ? [' · ', ...p] : p)), '.');
}

function renderRegistro() {
  const e = S.estado, dia = S.dia;
  const raiz = $('#registro');
  // o que tem aba própria (água, dieta, cardio, academia…) fica só lá: nada aparece duas vezes
  const abas = habitosComAba(e);
  const todos = ativos(e);
  const lista = todos.filter((x) => !abas.has(x.id));
  const nd = notaDia(e, dia);
  const eHoje = dia === S.hoje;

  const nav = h('div', { class: 'nav-dia' },
    !eHoje && h('button', { class: 'voltar-hoje', onClick: () => irPara(S.hoje) }, 'voltar pra hoje'),
    h('button', { class: 'btn-icone', 'aria-label': 'Dia anterior', onClick: () => irPara(somaDias(dia, -1)) }, svg(ICONES.esq)),
    h('div', { class: 'nav-dia-data' }, eHoje ? 'Hoje' : dataLonga(dia).split(',')[0], h('small', null, eHoje ? dataLonga(dia) : dataLonga(dia).split(', ')[1])),
    h('button', { class: 'btn-icone', 'aria-label': 'Próximo dia', disabled: eHoje, onClick: () => irPara(somaDias(dia, 1)) }, svg(ICONES.dir)));

  raiz.replaceChildren(
    h('div', { class: 'cabecalho-secao' },
      h('h2', { class: 'secao' }, nomeRelativo(dia) ? `Registro de ${nomeRelativo(dia)}` : 'Registro'),
      todos.length ? h('span', { class: 'nota-dia' }, `${pct(nd.media)} do dia`,
        okGeral(nd, limiar())
          ? h('span', { class: 'selo-dia ok' }, '🔥 conta pra ofensiva')
          : h('span', { class: 'selo-dia' }, `faltam ${faltaPct(nd.media, limiar())} pra 🔥`)) : null,
      nav),
    !eHoje && todos.length ? h('p', { class: 'aviso-passado' },
      h('b', null, `Você está em ${dataLonga(dia)}.`), ' O que marcar aqui vale pra esse dia, e a ofensiva se recalcula.',
      antesDoComeco(dia) ? ` Esse dia é de antes do seu começo (${dataMedia(inicioGeral(e))}): os dias vazios no meio entram na média.` : '') : '',
    lista.length
      ? h('div', { class: 'grade-habitos' }, lista.map(cardHabito))
      : abas.size ? null
      : h('div', { class: 'card vazio-estado' },
          h('p', null, 'Nenhum hábito por aqui ainda.'),
          h('button', { class: 'btn-primario', onClick: () => abrirNovoHabito() }, svg(ICONES.mais), 'Criar hábito')),
    avisoDasAbas(e, abas)
  );
}

// =====================================================================
// voltar no tempo: o dia aberto (S.dia) vale para o registro e para as tarefas
// =====================================================================
function nomeRelativo(d) {
  const n = diffDias(d, S.hoje);
  return n === 0 ? 'hoje' : n === 1 ? 'ontem' : n === 2 ? 'anteontem' : null;
}
const antesDoComeco = (d) => { const ini = inicioGeral(S.estado); return !!ini && d < ini; };

/** Abre um dia (hoje ou passado). `rolar`: leva até o registro se ele não estiver na tela. */
function irPara(d, { rolar = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '') || d > S.hoje) return;
  S.dia = d;
  render();
  if (!rolar) return;
  // trocou o dia pelo topo estando na Disputa: volta pro feed, no registro desse dia
  if (naDisputa()) { location.hash = '#registro'; return; }
  const r = $('#registro').getBoundingClientRect();
  if (r.top > innerHeight - 140 || r.bottom < 90) $('#registro').scrollIntoView({ behavior: 'smooth' });
}

/** Seletor de dia do topo: ‹ dia ›, calendário e a volta pra hoje. */
function renderNavTempo() {
  const raiz = $('#nav-tempo');
  const dia = S.dia, eHoje = dia === S.hoje;
  const seletor = h('input', {
    type: 'date', class: 'nt-data', max: S.hoje, value: dia, tabindex: '-1', 'aria-hidden': 'true',
    onChange: (ev) => irPara(ev.target.value, { rolar: true }),
  });
  const abrirCalendario = () => { try { seletor.showPicker(); } catch { seletor.focus(); } };
  raiz.className = `nav-tempo ${eHoje ? '' : 'passado'}`;
  raiz.replaceChildren(
    h('button', { class: 'nt-seta', title: 'Dia anterior', 'aria-label': 'Dia anterior', onClick: () => irPara(somaDias(dia, -1), { rolar: true }) }, svg(ICONES.esq)),
    h('button', { class: `nt-dia ${nomeRelativo(dia) ? 'rel' : ''}`, title: 'Escolher um dia para ver e corrigir', 'aria-label': `Dia aberto: ${dataLonga(dia)}. Escolher outro dia`, onClick: abrirCalendario },
      h('span', { class: 'nt-ic' }, eHoje ? '📅' : '⏪'),
      eHoje ? null : h('b', null, nomeRelativo(dia) || `há ${diffDias(dia, S.hoje)} dias`),
      h('span', null, dataMedia(dia))),
    seletor,
    h('button', { class: 'nt-seta', title: 'Próximo dia', 'aria-label': 'Próximo dia', disabled: eHoje, onClick: () => irPara(somaDias(dia, 1), { rolar: true }) }, svg(ICONES.dir)),
    eHoje ? '' : h('button', { class: 'nt-hoje', onClick: () => irPara(S.hoje) }, h('span', { class: 'nt-hoje-longo' }, 'voltar pra '), 'hoje'));
}

// Animação do progresso: cada anel/barra lembra o último valor desenhado e anima dele até o novo
// (o cartão é recriado a cada mudança, então sem isso ele "pularia" direto pro valor final).
const ULTIMO = new Map();
const reduzMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
const depoisDoPintar = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));
const suave = (t) => 1 - Math.pow(1 - t, 3);

function contarPct(span, de, para, ms = 750) {
  const ini = performance.now();
  const passo = (agora) => {
    if (!span.isConnected) return;
    const t = Math.min(1, (agora - ini) / ms);
    const v = de + (para - de) * suave(t);
    span.textContent = t >= 1 && para >= 0.999 ? '✓' : pct(v);
    if (t < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function anel(p, descanso, chave) {
  const R = 18, C = 2 * Math.PI * R;
  const alvo = Math.min(1, p);
  const de = reduzMovimento ? alvo : ULTIMO.has(chave) ? ULTIMO.get(chave) : 0;
  ULTIMO.set(chave, alvo);
  const cheio = alvo >= 0.999;
  const rotulo = h('span', null, descanso ? '💤' : de === alvo ? (cheio ? '✓' : pct(alvo)) : pct(de));
  const el = h('div', {
    class: `anel ${cheio ? 'cheio' : ''}`,
    html: `<svg viewBox="0 0 44 44"><circle class="anel-fundo" cx="22" cy="22" r="${R}"/><circle class="anel-frente" cx="22" cy="22" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - de)}"/></svg>`,
  }, rotulo);
  if (de !== alvo) {
    depoisDoPintar(() => {
      el.querySelector('.anel-frente')?.setAttribute('stroke-dashoffset', String(C * (1 - alvo)));
      if (!descanso) contarPct(rotulo, de, alvo);
      if (cheio && de < 0.999) setTimeout(() => el.classList.add('estourou'), 650);
    });
  }
  return el;
}

/** Barra de progresso que anima do valor anterior até o novo. */
function barraAnimada(frac, chave) {
  const alvo = Math.max(0, Math.min(1, frac));
  const de = reduzMovimento ? alvo : ULTIMO.has(chave) ? ULTIMO.get(chave) : 0;
  ULTIMO.set(chave, alvo);
  const preench = h('div', { style: { width: pct(de) } });
  if (de !== alvo) depoisDoPintar(() => (preench.style.width = `${alvo * 100}%`));
  return h('div', { class: `barra ${alvo >= 0.999 ? 'cheia' : ''}` }, preench);
}

/** Muda o valor de um hábito no dia aberto. */
function definir(hab, fn) {
  mudar((e) => {
    const d = (e.dias[S.dia] ??= {});
    const novo = fn(structuredClone(d[hab.id] ?? {}));
    const vazio = !novo || Object.values(novo).every((v) => v === 0 || v === false || v === '' || v == null);
    if (vazio) delete d[hab.id];
    else d[hab.id] = novo;
    if (!Object.keys(d).length) delete e.dias[S.dia];
  });
}

function cardHabito(hab) {
  const e = S.estado;
  const v = valorDe(e, hab, S.dia);
  const r = prog(e, hab, S.dia); // prog: a Dieta vai pelo déficit
  const k = ofensivaHabito(e, hab, S.hoje);
  const corpo =
    hab.tipo === 'numero' ? corpoNumero(hab, v)
    : hab.tipo === 'checklist' ? corpoChecklist(hab, v)
    : hab.tipo === 'simnao' ? corpoSimNao(hab, v)
    : corpoNiveis(hab, v);
  return h('article', { class: `hcard ${okDia(r) && !r.descanso ? 'completo' : ''}`, 'data-hid': hab.id, style: { '--c': hab.cor } },
    h('div', { class: 'hc-topo' },
      h('div', { class: 'hc-emoji' }, hab.emoji),
      h('div', { class: 'hc-tit' }, h('div', { class: 'hc-nome' }, hab.nome), h('div', { class: 'hc-meta', title: descricaoMeta(hab) }, descricaoMeta(hab))),
      anel(r.p, r.descanso, `${hab.id}|${S.dia}`)),
    corpo,
    h('div', { class: 'hc-rodape' },
      h('span', { class: `chip-of ${k ? '' : 'zero'}` }, fogo(k > 0), `${k} ${k === 1 ? 'dia' : 'dias'}`),
      h('span', null, `recorde ${recordeHabito(e, hab, S.hoje)}`)));
}

// ---------- tipo número ----------
/** Métrica de "digitar o total do dia" (ex.: kcal): um campo direto, sem botões de + e −. */
function metricaDigitada(hab, m, val) {
  const inp = h('input', {
    class: 'valor-input total', type: 'text', inputmode: 'decimal', placeholder: S.dia === S.hoje ? 'quanto foi hoje?' : 'quanto foi?',
    value: val ? String(val).replace('.', ',') : '', 'aria-label': `${m.nome} do dia`,
  });
  inp.dataset.campo = `total-${hab.id}-${m.id}-${S.dia}`;
  const salvar = () => {
    const txt = inp.value.trim();
    const n = txt === '' ? 0 : numeroLivre(txt);
    if (n == null || n < 0) { inp.value = val ? String(val).replace('.', ',') : ''; return; }
    if (n !== val) definir(hab, (o) => ({ ...o, [m.id]: n }));
  };
  inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = val ? String(val).replace('.', ',') : ''; inp.blur(); } });
  inp.addEventListener('blur', salvar);
  const sobra = m.meta - val;
  const status = !val ? null
    : m.limite
      ? sobra >= 0 ? h('span', { class: 'met-status ok' }, `dentro · sobram ${fmtMetrica(sobra, m)}`) : h('span', { class: 'met-status passou' }, `passou ${fmtMetrica(-sobra, m)}`)
      : sobra > 0 ? h('span', { class: 'met-status' }, `faltam ${fmtMetrica(sobra, m)}`) : h('span', { class: 'met-status ok' }, 'meta batida');
  const barra = barraAnimada(Math.min(val / m.meta, 1), `${hab.id}|${m.id}|${S.dia}`);
  if (m.limite && val > m.meta) barra.classList.add('passou');
  return h('div', { class: 'met' },
    hab.metricas.length > 1 && h('div', { class: 'met-nome' }, m.nome),
    h('div', { class: 'met-val' }, inp, h('span', { class: 'met-meta' }, `/ ${m.limite ? 'até ' : ''}${fmtMetrica(m.meta, m)}`), status),
    barra,
    m.dica && h('div', { class: 'dica-hab' }, m.dica));
}

/** O número grande de uma métrica: clique para digitar o valor exato. */
function botaoValor(hab, m, val, classe = '') {
  const emHoras = m.unidade === 'min' && m.meta >= 60;
  const valorEl = h('button', { class: `valor-btn ${classe}`, title: `Clique para digitar o valor exato${emHoras ? ' (em minutos)' : ''}` },
    emHoras ? fmtMetrica(val, m) : fmt(val, m.decimal ? 1 : 0));
  valorEl.addEventListener('click', () => {
    const inp = h('input', { class: `valor-input ${classe}`, type: 'text', inputmode: 'decimal', value: String(val).replace('.', ',') });
    const confirmar = () => {
      const n = numeroLivre(inp.value);
      if (n != null && n >= 0 && n !== val) definir(hab, (o) => ({ ...o, [m.id]: n }));
      else render();
    };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = String(val); inp.blur(); } });
    inp.addEventListener('blur', confirmar, { once: true });
    valorEl.replaceWith(inp);
    inp.focus();
    inp.select();
  });
  return valorEl;
}
const somarNa = (hab, m) => (q) => definir(hab, (o) => ({ ...o, [m.id]: Math.max(0, Math.round(((Number(o[m.id]) || 0) + q) * 100) / 100) }));
const passosDe = (m) => (m.passos?.length ? m.passos : [1]).filter((x) => x > 0);
const menosDe = (m) => (m.menos?.filter((x) => x > 0).length ? m.menos.filter((x) => x > 0) : [passosDe(m)[0]]);

/** Barra empilhada: um trecho por métrica, somando até a meta (anima do valor anterior). */
function barraPilha(fracs, chave) {
  let resto = 1;
  const trechos = fracs.map((f, i) => {
    const alvo = Math.max(0, Math.min(resto, f));
    resto -= alvo;
    const k = `${chave}|${i}`;
    const de = reduzMovimento ? alvo : ULTIMO.has(k) ? ULTIMO.get(k) : 0;
    ULTIMO.set(k, alvo);
    const el = h('div', { class: `trecho t${i % 3}`, style: { width: `${de * 100}%` } });
    if (de !== alvo) depoisDoPintar(() => (el.style.width = `${alvo * 100}%`));
    return el;
  });
  return h('div', { class: `barra pilha ${resto <= 0.001 ? 'cheia' : ''}` }, trechos);
}

/**
 * Métricas que somam para uma meta única (ex.: cardio em kcal = passos + andares de escada):
 * o total em cima, e cada métrica embaixo com seus botões e quanto ela já rendeu.
 */
function corpoSoma(hab, v) {
  const mt = metricaTotal(hab);
  const total = totalSoma(hab, v);
  const falta = mt.meta - total;
  const casas = (x) => fmt(x, x < 10 ? 1 : 0);
  const partes = hab.metricas.map((m) => {
    const val = Number(v?.[m.id]) || 0;
    const rendeu = parcela(m, val);
    return h('div', { class: 'soma-parte' },
      h('div', { class: 'soma-linha' },
        h('span', { class: 'soma-nome' }, m.nome),
        botaoValor(hab, m, val, 'pequeno'),
        h('span', { class: 'soma-rende', title: `cada ${m.unidade || 'unidade'} vale ${fmt(m.vale, 3)} ${mt.unidade}` }, val ? `= ${casas(rendeu)} ${mt.unidade}` : `${fmt(m.vale, 3)} ${mt.unidade} cada`)),
      h('div', { class: 'botoes' },
        menosDe(m).map((q) => h('button', { class: 'b menos', disabled: val <= 0, onClick: () => somarNa(hab, m)(-q), 'aria-label': `Tirar ${q}` }, `−${fmt(q, 2)}`)),
        passosDe(m).map((q) => h('button', { class: 'b mais', onClick: () => somarNa(hab, m)(q) }, `+${fmt(q, 2)}`))));
  });
  // o que ainda falta, traduzido em cada métrica: "≈ 11.600 passos ou 142 andares"
  const redondo = (m) => (m.vale < 1 ? 100 : 1);
  const equivalentes = falta > 0
    ? hab.metricas.filter((m) => m.vale > 0).map((m) => fmtMetrica(Math.ceil(falta / m.vale / redondo(m)) * redondo(m), m))
    : [];
  return [
    h('div', { class: 'met' },
      h('div', { class: 'met-val' },
        h('span', { class: 'valor-total' }, fmt(total, 0)),
        h('span', { class: 'met-meta' }, `/ ${fmtMetrica(mt.meta, mt)}`),
        !total ? null : falta > 0
          ? h('span', { class: 'met-status' }, `faltam ${fmtMetrica(Math.ceil(falta), mt)}`)
          : h('span', { class: 'met-status ok' }, 'meta batida')),
      barraPilha(hab.metricas.map((m) => parcela(m, v?.[m.id]) / mt.meta), `${hab.id}|soma|${S.dia}`),
      equivalentes.length ? h('div', { class: 'dica-hab' }, `${total ? 'falta' : 'meta'} ≈ ${equivalentes.join(' ou ')}`) : null),
    h('div', { class: 'soma-partes' }, partes),
  ];
}

function corpoNumero(hab, v) {
  if (ehSoma(hab)) return corpoSoma(hab, v);
  return hab.metricas.map((m) => {
    const val = Number(v?.[m.id]) || 0;
    if (m.digitar) return metricaDigitada(hab, m, val);
    const passos = passosDe(m);
    const somar = somarNa(hab, m);
    const valorEl = botaoValor(hab, m, val);
    const alvo = alvoPomodoro();
    const ehAlvo = alvo && alvo.hab.id === hab.id && alvo.m.id === m.id;
    const cronAqui = S.estado.cronometro?.habitoId === hab.id && S.estado.cronometro?.metricaId === m.id;
    const eHoje = S.dia === S.hoje;
    const cron = ehAlvo
      ? [eHoje ? botaoPomodoro() : botaoSessaoDoDia(), cronAqui ? botaoCronometro(hab, m) : null]
      : m.cronometro && (eHoje || cronAqui) ? botaoCronometro(hab, m) : null;
    const porMat = ehAlvo ? resumoPorMateriaDoDia() : null;
    return h('div', { class: 'met' },
      hab.metricas.length > 1 && h('div', { class: 'met-nome' }, m.nome),
      h('div', { class: 'met-val' }, valorEl, h('span', { class: 'met-meta' }, `/ ${fmtMetrica(m.meta, m)}`)),
      barraAnimada(val / m.meta, `${hab.id}|${m.id}|${S.dia}`),
      h('div', { class: 'botoes' },
        menosDe(m).map((q) =>
          h('button', { class: 'b menos', disabled: val <= 0, onClick: () => somar(-q), 'aria-label': `Tirar ${q}` }, `−${fmt(q, 2)}`)),
        passos.map((q) => h('button', { class: 'b mais', onClick: () => somar(q) }, `+${fmt(q, 2)}`)),
        cron),
      porMat,
      m.dica && h('div', { class: 'dica-hab' }, m.dica));
  });
}

function botaoPomodoro() {
  const t = S.estado.pomodoro.timer;
  const tema = temaAtual();
  return h('button', { class: `b cron pomo ${t ? 'rodando' : ''}`, title: 'Abrir o modo foco (pomodoro)', onClick: abrirFoco },
    h('span', null, tema.marca), t ? h('span', { 'data-pomo-tempo': '' }, '…') : 'pomodoro');
}
/** Dia passado: no lugar do pomodoro, lança (ou apaga) sessões de estudo daquele dia. */
function botaoSessaoDoDia() {
  return h('button', { class: 'b cron', title: 'Lançar uma sessão de estudo que ficou sem registrar (com a matéria)', onClick: () => abrirSessoesDoDia(S.dia) },
    svg(ICONES.mais), 'sessão');
}
function resumoPorMateriaDoDia() {
  const ss = S.dia === S.hoje ? sessoesDoDia() : sessoesDoDia(S.dia);
  if (!ss.length) return null;
  const mapa = new Map();
  for (const s of ss) mapa.set(s.tag || '_', (mapa.get(s.tag || '_') || 0) + s.minutos);
  return h('div', { class: 'pomo-resumo' }, [...mapa.entries()].sort((a, b) => b[1] - a[1]).map(([tag, min]) => {
    const mt = materia(tag);
    return h('span', { style: { '--m': mt?.cor || '#6c6c78' } }, h('i'), `${mt?.nome || 'sem matéria'} · ${min} min`);
  }));
}

function botaoCronometro(hab, m) {
  const c = S.estado.cronometro;
  const meu = c && c.habitoId === hab.id && c.metricaId === m.id;
  if (meu) {
    return h('button', { class: 'b cron rodando', 'data-cron': String(c.inicio), onClick: pararCronometro, title: 'Parar e somar o tempo' },
      svg(ICONES.stop), h('span', { class: 'cron-t' }, tempoDecorrido(c.inicio)));
  }
  return h('button', { class: 'b cron', title: 'Cronômetro: soma os minutos quando você parar', onClick: () => iniciarCronometro(hab, m) }, svg(ICONES.play), 'cronômetro');
}
function tempoDecorrido(inicio) {
  const s = Math.max(0, Math.floor((Date.now() - inicio) / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
function iniciarCronometro(hab, m) {
  if (S.estado.cronometro) pararCronometro();
  mudar((e) => { e.cronometro = { habitoId: hab.id, metricaId: m.id, dia: S.dia, inicio: Date.now() }; });
}
function pararCronometro() {
  const c = S.estado.cronometro;
  if (!c) return;
  const minutos = Math.round((Date.now() - c.inicio) / 60000);
  mudar((e) => {
    e.cronometro = null;
    const hab = e.habitos.find((x) => x.id === c.habitoId);
    if (!hab || minutos <= 0) return;
    const d = (e.dias[c.dia] ??= {});
    const o = (d[hab.id] ??= {});
    o[c.metricaId] = (Number(o[c.metricaId]) || 0) + minutos;
  });
  avisar(minutos > 0 ? `+${minutos} min registrados` : 'Menos de 1 minuto — nada somado');
}
setInterval(() => {
  for (const b of document.querySelectorAll('[data-cron]')) b.querySelector('.cron-t').textContent = tempoDecorrido(Number(b.dataset.cron));
}, 1000);

// ---------- tipo checklist ----------
function corpoChecklist(hab, v) {
  // só as partes que valiam no dia aberto (voltar no tempo mostra as antigas)
  return h('div', { class: 'chk-lista' }, itensNoDia(hab, S.dia).map((it) => {
    const on = !!v?.[it.id];
    return h('button', { class: `chk ${on ? 'on' : ''}`, 'aria-pressed': String(on), onClick: () => definir(hab, (o) => ({ ...o, [it.id]: !on })) },
      h('span', { class: 'caixa' }, svg(ICONES.check)), it.nome);
  }));
}

// ---------- tipo sim/não ----------
function corpoSimNao(hab, v) {
  const feito = !!v?.feito;
  const tags = hab.tags || [];
  return h('div', { class: 'met' },
    h('button', {
      class: `sn-feito ${feito ? 'on' : ''}`,
      onClick: () => definir(hab, (o) => (feito ? { ...o, feito: false, tag: '' } : { ...o, feito: true, descanso: false })),
    }, feito ? `✓ Feito${v?.tag ? ' · ' + v.tag : ''}` : 'Marcar como feito'),
    (tags.length || hab.permiteDescanso) && h('div', { class: 'tags' },
      tags.map((t) => h('button', {
        class: `tag ${v?.tag === t ? 'on' : ''}`,
        onClick: () => definir(hab, (o) => (o.tag === t ? { ...o, tag: '' } : { ...o, feito: true, descanso: false, tag: t })),
      }, t)),
      hab.permiteDescanso && h('button', {
        class: `tag descanso ${v?.descanso ? 'on' : ''}`,
        title: 'Dia de descanso não quebra a ofensiva',
        onClick: () => definir(hab, (o) => (o.descanso ? { ...o, descanso: false } : { feito: false, tag: '', descanso: true })),
      }, '😴 descanso')));
}

// ---------- tipo níveis ----------
function corpoNiveis(hab, v) {
  const nivel = v?.nivel || 0;
  const nota = hab.nota
    ? h('input', {
        class: 'nota-input', placeholder: S.dia === S.hoje ? 'o que você fez hoje?' : 'o que você fez nesse dia?', value: v?.nota || '', maxlength: '200',
        onChange: (ev) => definir(hab, (o) => ({ ...o, nota: ev.target.value.trim() })),
        onKeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); },
      })
    : null;
  return h('div', { class: 'met' },
    h('div', { class: 'segmentos' },
      h('button', { class: nivel === 0 ? 'on' : '', onClick: () => definir(hab, (o) => ({ ...o, nivel: 0 })) }, 'Nada'),
      hab.niveis.map((n, i) => h('button', { class: nivel === i + 1 ? 'on' : '', onClick: () => definir(hab, (o) => ({ ...o, nivel: i + 1 })) }, n.nome))),
    nota);
}

// =====================================================================
// tarefas do dia
// =====================================================================
function renderTodos() {
  manterCampos($('#todos'), desenharTodos);
}
// O card mostra as tarefas do dia aberto (S.dia): o ‹ volta pra achar o que ficou esquecido.
const nomeDiaTodos = (d) => `Tarefas de ${nomeRelativo(d) || dataMedia(d)}`;

/** Traz uma tarefa de um dia passado para hoje (conta como adiada). */
function trazerPraHoje(t, hoje) {
  t.dia = hoje;
  t.manter = false;
  t.adiado = (t.adiado || 0) + 1;
}

function desenharTodos() {
  const e = S.estado, hoje = S.hoje;
  if (S.dia < hoje) return desenharTodosPassado(S.dia);
  const raiz = $('#todos');
  const lista = e.todos.filter((t) => t.dia === hoje).sort((a, b) => (a.feito - b.feito) || (b.manter - a.manter) || (a.criado - b.criado));
  const feitas = lista.filter((t) => t.feito).length;
  const focoAntes = document.activeElement?.id === 'todo-nova';

  const entrada = h('input', { id: 'todo-nova', placeholder: 'Adicionar tarefa de hoje…', maxlength: '200', autocomplete: 'off', 'data-campo': 'todo-nova' });
  const form = h('form', {
    class: 'todo-form',
    onSubmit: (ev) => {
      ev.preventDefault();
      const texto = entrada.value.trim();
      if (!texto) return;
      entrada.value = '';
      mudar((st) => st.todos.push({ id: 't' + uid(), texto, feito: false, dia: hoje, manter: false, adiado: 0, criado: Date.now() }));
      $('#todo-nova')?.focus();
    },
  }, entrada, h('button', { type: 'submit', 'aria-label': 'Adicionar' }, svg(ICONES.mais)));

  const voltar = h('button', {
    class: 'todos-nav', title: 'Voltar para ontem', 'aria-label': 'Voltar para ontem',
    onClick: () => irPara(somaDias(hoje, -1)),
  }, svg(ICONES.esq));

  raiz.replaceChildren(
    h('div', { class: 'todos-topo' }, h('h2', null, voltar, 'Tarefas de hoje'), h('span', { class: 'todos-conta' }, lista.length ? `${feitas}/${lista.length}` : '')),
    form,
    lista.length
      ? h('ul', { class: 'todo-lista' }, lista.map(itemTodo))
      : h('div', { class: 'todos-vazio' }, 'Nada por aqui. O que precisa sair hoje?'),
    h('p', { class: 'todos-pe' }, 'As tarefas valem só pra hoje: à meia-noite elas somem. Clique no ', h('b', null, '📌'), ' de uma tarefa para ela ficar até amanhã.')
  );
  if (focoAntes) entrada.focus();
}

/** Um dia passado: dá pra conferir, marcar como feita (se esqueceu de marcar) ou trazer pra hoje. */
function desenharTodosPassado(dia) {
  const e = S.estado, hoje = S.hoje;
  const raiz = $('#todos');
  const lista = e.todos.filter((t) => t.dia === dia).sort((a, b) => (a.feito - b.feito) || (a.criado - b.criado));
  const feitas = lista.filter((t) => t.feito).length;
  const pendentes = lista.filter((t) => !t.feito).length;
  const ir = (d) => irPara(d > hoje ? hoje : d);
  const focoAntes = document.activeElement?.id === 'todo-passada';

  // o que foi feito e ficou sem registrar entra já marcado
  const entrada = h('input', { id: 'todo-passada', placeholder: 'Registrar algo que você fez nesse dia…', maxlength: '200', autocomplete: 'off', 'data-campo': `todo-passada-${dia}` });
  const form = h('form', {
    class: 'todo-form',
    onSubmit: (ev) => {
      ev.preventDefault();
      const texto = entrada.value.trim();
      if (!texto) return;
      entrada.value = '';
      mudar((st) => st.todos.push({ id: 't' + uid(), texto, feito: true, dia, manter: false, adiado: 0, criado: Date.now() }));
      $('#todo-passada')?.focus();
    },
  }, entrada, h('button', { type: 'submit', 'aria-label': 'Registrar' }, svg(ICONES.mais)));

  const nav = h('div', { class: 'todos-navs' },
    h('button', { class: 'todos-nav', title: 'Dia anterior', 'aria-label': 'Dia anterior', onClick: () => ir(somaDias(dia, -1)) }, svg(ICONES.esq)),
    h('button', { class: 'todos-nav', title: 'Próximo dia', 'aria-label': 'Próximo dia', onClick: () => ir(somaDias(dia, 1)) }, svg(ICONES.dir)));

  const item = (t) => {
    const alterar = (fn) => mudar((st) => { const x = st.todos.find((y) => y.id === t.id); if (x) fn(x); });
    return h('li', { class: `todo passado ${t.feito ? 'feito' : ''}` },
      h('button', {
        class: 'caixa', 'aria-label': t.feito ? 'Desmarcar' : 'Marcar como feita',
        onClick: () => { alterar((x) => (x.feito = !x.feito)); if (!t.feito && S.estado.perfil.som !== false) som('tique'); },
      }, svg(ICONES.check)),
      h('div', { class: 'todo-corpo' }, h('div', { class: 'todo-texto' }, t.texto)),
      h('div', { class: 'todo-acoes' },
        !t.feito && h('button', {
          class: 'mover', title: 'Trazer pra hoje', 'aria-label': 'Trazer pra hoje',
          onClick: () => alterar((x) => trazerPraHoje(x, hoje)),
        }, h('span', { class: 'ic-txt' }, '→H')),
        h('button', { title: 'Apagar', 'aria-label': 'Apagar tarefa', onClick: () => mudar((st) => (st.todos = st.todos.filter((y) => y.id !== t.id))) }, svg(ICONES.x))));
  };

  raiz.replaceChildren(
    h('div', { class: 'todos-topo' },
      h('h2', null, nomeDiaTodos(dia)),
      h('span', { class: 'todos-conta' }, lista.length ? `${feitas}/${lista.length}` : ''),
      nav),
    form,
    lista.length
      ? h('ul', { class: 'todo-lista' }, lista.map(item))
      : h('div', { class: 'todos-vazio' }, 'Nenhuma tarefa nesse dia.'),
    pendentes > 1 ? h('button', {
      class: 'todos-trazer',
      onClick: () => mudar((st) => { for (const x of st.todos) if (x.dia === dia && !x.feito) trazerPraHoje(x, hoje); }),
    }, `Trazer as ${pendentes} pendentes pra hoje`) : '',
    h('p', { class: 'todos-pe' }, 'Esqueceu alguma? Clique em ', h('b', null, '→H'), ' para trazer pra hoje. ',
      h('a', { href: '#', class: 'todos-volta', onClick: (ev) => { ev.preventDefault(); ir(hoje); } }, 'Voltar pra hoje'))
  );
  if (focoAntes) entrada.focus();
}

function itemTodo(t) {
  const alterar = (fn) => mudar((e) => { const x = e.todos.find((y) => y.id === t.id); if (x) fn(x); });
  const texto = h('div', { class: 'todo-texto', title: 'Duplo clique para editar' }, t.texto);
  texto.addEventListener('dblclick', () => {
    const inp = h('input', { class: 'todo-edit', value: t.texto, maxlength: '200' });
    const ok = () => { const v = inp.value.trim(); if (v && v !== t.texto) alterar((x) => (x.texto = v)); else render(); };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = t.texto; inp.blur(); } });
    inp.addEventListener('blur', ok, { once: true });
    texto.replaceWith(inp);
    inp.focus();
  });
  const meta = [];
  if (t.adiado) meta.push(h('span', { class: 'adiado' }, `↻ ${t.adiado === 1 ? 'veio de ontem' : `adiada ${t.adiado}x`}`));
  if (t.manter && !t.feito) meta.push(h('span', { class: 'vai' }, '📌 fica pra amanhã'));
  return h('li', { class: `todo ${t.feito ? 'feito' : ''} ${t.manter && !t.feito ? 'fixo' : ''}` },
    h('button', {
      class: 'caixa', 'aria-label': t.feito ? 'Desmarcar' : 'Concluir',
      onClick: () => { alterar((x) => (x.feito = !x.feito)); if (!t.feito && S.estado.perfil.som !== false) som('tique'); },
    }, svg(ICONES.check)),
    h('div', { class: 'todo-corpo' }, texto, meta.length ? h('div', { class: 'todo-meta' }, meta) : null),
    h('div', { class: 'todo-acoes' },
      !t.feito && h('button', {
        class: `pin ${t.manter ? 'on' : ''}`,
        title: t.manter ? 'Não levar pra amanhã' : 'Levar pra amanhã (se não terminar hoje)',
        'aria-pressed': String(!!t.manter),
        onClick: () => alterar((x) => (x.manter = !x.manter)),
      }, svg(ICONES.pin)),
      !t.feito && h('button', {
        class: 'mover', title: 'Mover para as tarefas da semana', 'aria-label': 'Mover para a semana',
        onClick: () => mudar((e) => {
          e.todos = e.todos.filter((y) => y.id !== t.id);
          e.semanais.push({ id: 's' + uid(), texto: t.texto, feito: false, semana: inicioSemana(S.hoje), acumular: false, adiada: 0, criado: Date.now() });
        }),
      }, h('span', { class: 'ic-txt' }, '→S')),
      h('button', { title: 'Apagar', 'aria-label': 'Apagar tarefa', onClick: () => mudar((e) => (e.todos = e.todos.filter((y) => y.id !== t.id))) }, svg(ICONES.x))));
}

// =====================================================================
// ano em revisão (mapa de calor)
// =====================================================================
let assinaturaAno = '';
function renderAno() {
  const e = S.estado, ano = S.ano;
  const raiz = $('#ano');
  const lista = ativos(e);
  // tudo o que o mapa mostra; se nada disso mudou, o mapa desenhado continua certo
  const assinatura = JSON.stringify([ano, S.hoje, S.dia, limiar(), lista, e.dias]);
  if (assinatura === assinaturaAno && raiz.firstChild) return;
  assinaturaAno = assinatura;
  if (!lista.length) { raiz.replaceChildren(); return; }

  const primeiro = `${ano}-01-01`, ultimo = `${ano}-12-31`;
  const ini = inicioSemana(primeiro);
  const fim = somaDias(inicioSemana(ultimo), 6);
  const dias = [];
  for (let d = ini; d <= fim; d = somaDias(d, 1)) dias.push(d);
  const cols = dias.length / 7;

  const meses = h('div', { class: 'meses', style: { '--cols': cols } });
  for (let m = 0; m < 12; m++) {
    const d1 = `${ano}-${pad(m + 1)}-01`;
    const col = Math.floor((parseISO(d1) - parseISO(ini)) / 86400000 / 7);
    meses.append(h('span', { style: { gridColumn: `${col + 1} / span 4` } }, nomeMes(m)));
  }

  const lim = limiar();
  const geral = {
    id: '_geral', nome: 'Ofensiva geral', emoji: '🔥', cor: '#ff9a3c',
    descr: `dias com ${pct(lim)} ou mais`,
    celula: (d) => { const nd = notaDia(e, d); return { p: nd.reg ? nd.media : 0, descanso: false, reg: nd.reg }; },
    inicio: inicioGeral(e),
    pct: (() => { let s = 0, n = 0; for (let d = inicioGeral(e); d <= S.hoje; d = somaDias(d, 1)) { const nd = notaDia(e, d); if (d === S.hoje && !nd.reg) continue; s += nd.media; n++; } return n ? s / n : 0; })(),
    ofensiva: ofensivaGeral(e, S.hoje, lim),
  };
  const blocos = [geral, ...lista.map((x) => ({
    id: x.id, nome: x.nome, emoji: x.emoji, cor: x.cor, descr: descricaoMeta(x),
    celula: (d) => prog(e, x, d), inicio: inicioHabito(e, x), pct: pctHabito(e, x, S.hoje), ofensiva: ofensivaHabito(e, x, S.hoje),
  }))];

  const mapas = blocos.map((b) => {
    const grade = h('div', { class: 'grade-ano', style: { '--cols': cols } });
    const frag = document.createDocumentFragment();
    for (const d of dias) {
      let cls = 'cel';
      let bg = null;
      if (d < primeiro || d > ultimo) cls += ' fora';
      else if (d > S.hoje) cls += ' futuro';
      else if (d < b.inicio) cls += ' antes';
      else {
        const r = b.celula(d);
        if (r.descanso) cls += ' descanso';
        else if (r.p > 0) bg = tomCelula(b.cor, r.p);
      }
      if (d === S.hoje) cls += ' hoje';
      if (d === S.dia && S.dia !== S.hoje) cls += ' sel';
      const c = document.createElement('div');
      c.className = cls;
      if (bg) c.style.background = bg;
      if (!cls.includes('fora')) { c.dataset.d = d; c.dataset.h = b.id; }
      frag.append(c);
    }
    grade.append(frag);
    return h('div', { class: 'mapa', style: { '--c': b.cor } },
      h('div', { class: 'mapa-barra' },
        h('span', { class: 'mapa-ponto' }),
        h('div', { class: 'mapa-nome', title: `${b.nome} — ${b.descr}` }, `${b.emoji} ${b.nome} `, h('span', null, `— ${b.descr}`)),
        h('div', { class: 'mapa-dir' },
          h('span', { class: `mapa-of ${b.ofensiva ? '' : 'zero'}`, title: 'ofensiva atual' }, fogo(b.ofensiva > 0), String(b.ofensiva)),
          h('span', { class: 'mapa-pct', title: 'média de cumprimento desde o início' }, pct(b.pct)))),
      h('div', { class: 'mapa-rolagem' }, h('div', { class: 'mapa-interno' }, meses.cloneNode(true), grade)));
  });

  const anoAtual = new Date().getFullYear();
  raiz.replaceChildren(
    h('div', { class: 'cabecalho-secao ano-cab' },
      h('button', { class: 'btn-icone', 'aria-label': 'Ano anterior', onClick: () => { S.ano--; renderAno(); } }, svg(ICONES.esq)),
      h('h2', { class: 'secao' }, `${ano} em revisão`),
      h('button', { class: 'btn-icone', 'aria-label': 'Próximo ano', disabled: ano >= anoAtual + 1, onClick: () => { S.ano++; renderAno(); } }, svg(ICONES.dir)),
      h('div', { class: 'legenda' }, 'menos',
        [0, 0.25, 0.5, 0.75, 1].map((p) => h('i', { style: { background: p ? tomCelula('#c4c4d0', p) : 'var(--vazio)' } })),
        'mais', h('span', { class: 'sep' }), h('i', { class: 'leg-descanso' }), 'descanso')),
    h('div', { class: 'mapas' }, mapas));

  // rola cada mapa até o mês atual (útil em telas estreitas)
  requestAnimationFrame(() => {
    for (const r of raiz.querySelectorAll('.mapa-rolagem')) {
      const hoje = r.querySelector('.cel.hoje');
      if (hoje && r.scrollWidth > r.clientWidth) r.scrollLeft = hoje.offsetLeft - r.clientWidth * 0.7;
    }
  });
}

// dica (tooltip) e clique nas células — delegação
const dica = $('#dica');
$('#ano').addEventListener('mouseover', (ev) => {
  const c = ev.target.closest('.cel[data-d]');
  if (!c) { dica.hidden = true; return; }
  const d = c.dataset.d;
  const e = S.estado;
  let titulo = dataLonga(d), linha;
  if (d > S.hoje) linha = 'ainda não chegou';
  else if (c.dataset.h === '_geral') {
    const nd = notaDia(e, d);
    linha = nd.reg ? `${pct(nd.media)} do dia${okGeral(nd, limiar()) ? ' · 🔥 ofensiva' : ''}` : 'nada registrado';
  } else {
    const hab = e.habitos.find((x) => x.id === c.dataset.h);
    if (!hab) return;
    const v = valorDe(e, hab, d);
    const r = prog(e, hab, d);
    linha = `${r.descanso ? 'descanso' : pct(r.p)} · ${detalheValor(hab, v)}`;
  }
  dica.replaceChildren(h('b', null, titulo), h('span', null, linha));
  dica.hidden = false;
  const rc = c.getBoundingClientRect();
  const w = dica.offsetWidth;
  dica.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, rc.left + rc.width / 2 - w / 2))}px`;
  dica.style.top = `${rc.top - dica.offsetHeight - 8 < 70 ? rc.bottom + 8 : rc.top - dica.offsetHeight - 8}px`;
});
$('#ano').addEventListener('mouseleave', () => (dica.hidden = true));
$('#ano').addEventListener('click', (ev) => {
  const c = ev.target.closest('.cel[data-d]');
  if (!c || c.dataset.d > S.hoje) return;
  dica.hidden = true;
  S.dia = c.dataset.d;
  render();
  $('#registro').scrollIntoView({ behavior: 'smooth' });
});

// =====================================================================
// página única: o menu leva às seções pelo # (hoje, tarefas, hábitos, ano, matérias, agenda);
// a Disputa é a exceção: #disputa abre uma tela só dela, fora do feed
// =====================================================================
const naDisputa = () => location.hash === '#disputa';

/**
 * Mostra a tela certa pro # atual (o feed ou a Disputa). Devolve true se trocou de tela:
 * aí a rolagem é daqui (a Disputa abre no topo; voltando pro feed, vai direto à seção do #),
 * porque o navegador não consegue rolar até uma seção que estava escondida.
 */
function aplicarTela() {
  const disputa = naDisputa();
  if (document.body.classList.contains('tela-disputa') === disputa) return false;
  document.body.classList.toggle('tela-disputa', disputa);
  const alvo = !disputa && location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (alvo) alvo.scrollIntoView({ behavior: 'instant' });
  else window.scrollTo({ top: 0, behavior: 'instant' });
  aposDesenhar();
  return true;
}

/** Botão "Pomodoro" do topo: vira um mini relógio na cor da matéria quando o timer está rodando. */
function renderBotaoPomodoro() {
  const b = $('#btn-foco');
  const t = S.estado.pomodoro?.timer;
  const tema = temaAtual();
  const [c1, c2] = tema.cores[t?.fase || 'foco'] || tema.cores.foco;
  b.style.setProperty('--f1', c1);
  b.style.setProperty('--f2', c2);
  b.classList.toggle('rodando', !!t);
  b.classList.toggle('pausado', !!t?.pausadoEm);
  b.querySelector('.bp-marca').textContent = t?.fase === 'curta' || t?.fase === 'longa' ? '☕' : tema.marca;
  const txt = b.querySelector('.bp-txt');
  if (t) txt.setAttribute('data-pomo-tempo', '');
  else { txt.removeAttribute('data-pomo-tempo'); txt.textContent = 'Pomodoro'; }
  b.title = t ? 'Voltar para o modo foco' : 'Abrir o modo foco (pomodoro)';
}

function aplicarVista() {
  aposDesenhar(); // a aba ativa e a lente do menu acompanham a seção que está na tela
}

// =====================================================================
// contexto para o Claudinho
// =====================================================================
function contextoClaudinho() {
  const e = S.estado, d = S.hoje, lim = limiar();
  const nd = notaDia(e, d);
  const ontem = somaDias(d, -1);
  const p = proverbioDoDia(d);
  const pend = e.todos.filter((t) => t.dia === d && !t.feito);
  return {
    nome: e.perfil.nome || null,
    agora: new Date().toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    ofensiva: { dias: ofensivaGeral(e, d, lim), recorde: recordeGeral(e, d, lim), garantidaHoje: okGeral(nd, lim), metaDoDia: pct(lim), feitoHoje: pct(nd.media) },
    habitos: ativos(e).map((x) => {
      const r = prog(e, x, d);
      return {
        nome: x.nome,
        meta: descricaoMeta(x),
        hoje: r.descanso ? 'dia de descanso' : detalheValor(x, valorDe(e, x, d)),
        progresso: Math.round(r.p * 100),
        ofensivaDias: ofensivaHabito(e, x, d),
        ontem: pct(prog(e, x, ontem).p),
      };
    }),
    tarefasDeHoje: { feitas: e.todos.filter((t) => t.dia === d && t.feito).length, pendentes: pend.slice(0, 6).map((t) => t.texto) },
    tarefasDaSemana: {
      faltamDias: 6 - ((new Date().getDay() + 6) % 7),
      pendentes: e.semanais.filter((t) => t.semana === inicioSemana(d) && !t.feito).slice(0, 6).map((t) => t.texto),
      feitas: e.semanais.filter((t) => t.semana === inicioSemana(d) && t.feito).length,
    },
    estudoHojePorMateria: resumoHojePorMateria() || 'nada ainda',
    pomodoroRodando: e.pomodoro.timer ? `${e.pomodoro.timer.fase}${e.pomodoro.timer.tag ? ' de ' + (materia(e.pomodoro.timer.tag)?.nome || '') : ''}` : null,
    proverbioDoDia: `${p.h} (${p.p}) — ${p.sent}`,
    agenda: {
      proximosEventos: proximosEventos(e, d, 4).map((x) => `${x.ev.titulo} (${relativo(x.quando, d)})`),
      filmesNaFila: e.filmes.filter((f) => !f.visto).length,
    },
    hskNoAnki: resumoHsk(),
  };
}

// =====================================================================
// virada do dia, foco e início
// =====================================================================
function verificarDia() {
  const agora = hojeISO();
  if (agora === S.hoje) return;
  const estavaHoje = S.dia === S.hoje;
  aoVirarDia(S.hoje, agora);
  S.hoje = agora;
  if (estavaHoje) S.dia = agora;
  if (S.ano < new Date().getFullYear()) S.ano = new Date().getFullYear();
  foto = null;
  mudar((e) => { rolarTodos(e, agora); rolarSemanais(e, agora); });
}

async function iniciar() {
  $('#btn-ajustes').append(svg(ICONES.engrenagem));
  $('#marca-fogo').innerHTML = ICONES.fogo;
  $('#btn-ajustes').addEventListener('click', () => abrirAjustes());
  $('#btn-foco').addEventListener('click', () => abrirFoco());
  // o navegador já rola até o # (com scroll-behavior: smooth); "Hoje" (#) volta pro topo.
  // A Disputa (#disputa) é uma tela à parte: trocar de tela dá a rolagem pra aplicarTela.
  aplicarTela();
  addEventListener('hashchange', () => {
    if (aplicarTela()) return;
    if (location.hash.length <= 1) window.scrollTo({ top: 0 });
  });
  try {
    await carregar();
  } catch (e) {
    // versão online sem login: tela de entrar com Google
    if (e instanceof SemLogin) return telaEntrar();
    document.body.replaceChildren(h('div', { class: 'vazio-estado' }, h('h2', null, 'Não consegui falar com o servidor.'), h('p', null, 'Rode "npm start" na pasta do projeto e recarregue.')));
    return;
  }
  registrarEntrada();
  rolarTodos(S.estado, S.hoje);
  rolarSemanais(S.estado, S.hoje);
  iniciarClaudinho({ contexto: contextoClaudinho, temChave: () => S.claude.configurada });
  render();
  // abriu já com #agenda, #materias…: o conteúdo só existe agora, então rola até ele
  if (location.hash.length > 1 && !naDisputa()) requestAnimationFrame(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' }));
  iniciarMovimento();
  iniciarNavMais();
  iniciarDisputa();
  if (!S.estado.onboardingFeito) abrirOnboarding();
  else setTimeout(() => reagir('abriu'), 2500);

  setInterval(verificarDia, 30_000);
  setInterval(() => { if (document.visibilityState === 'visible') reagir('parado'); }, 50 * 60_000);
  // tempo real: se outro aparelho (ou o Shape) gravou, a revisão muda e o app se atualiza sozinho
  setInterval(async () => {
    if (document.visibilityState !== 'visible' || temPendencia()) return;
    try {
      const r = await apiFetch('/api/estado/rev', { cache: 'no-store' });
      if (!r.ok) return;
      const { rev } = await r.json();
      if (rev == null || rev === S.rev || temPendencia()) return;
      await carregar();
      rolarTodos(S.estado, S.hoje); rolarSemanais(S.estado, S.hoje); render();
    } catch {}
  }, 15_000);
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    verificarDia();
    if (temPendencia()) return;
    const revAntes = S.rev;
    try {
      await carregar();
      if (S.rev !== revAntes) { rolarTodos(S.estado, S.hoje); rolarSemanais(S.estado, S.hoje); render(); }
    } catch {}
  });
}

iniciar();
