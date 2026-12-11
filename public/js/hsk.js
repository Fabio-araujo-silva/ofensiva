// Mapa do HSK: um bloco por nível (do tamanho do nível) e uma célula por palavra, acesa conforme o
// que você já estudou no Anki. No PC os dados vêm do servidor local (/api/hsk), que lê o Anki; online
// vêm da sua conta, pra onde o PC envia cada leitura (com a "chave do PC" gerada nos Ajustes).
// Sem mapa (Anki não configurado / nada enviado ainda), o cartão não aparece.
import { h, somaDias, pad } from './util.js';
import { S, avisar } from './store.js';
import { NUVEM, apiFetch } from './nuvem.js';

const CORES = ['#4ade80', '#2dd4bf', '#60a5fa', '#a78bfa', '#f472b6', '#fb923c', '#facc15', '#f87171', '#94a3b8'];
const ESTADO = { m: 'madura', a: 'aprendendo', n: 'nova' };
const RELER_MS = 10 * 60_000;

const D = { resp: null, buscando: false, ultima: 0, desligado: false, erroRede: false, chavePc: null };
let cartao = null; // o elemento fica o mesmo entre redesenhos da aba (o canvas não pisca)
let blocos = []; // retângulos desenhados (para achar a palavra sob o ponteiro)
let observador = null;

const fmt = (n) => n.toLocaleString('pt-BR');
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

async function buscar(forcar = false) {
  if (D.buscando || D.desligado) return;
  D.buscando = true;
  desenharCartao();
  try {
    // online não dá pra reler o Anki (ele está no PC): o botão só busca de novo o que o PC enviou
    const reler = forcar && !NUVEM;
    const r = await apiFetch(reler ? '/api/hsk/atualizar' : '/api/hsk', { method: reler ? 'POST' : 'GET', cache: 'no-store' });
    if (!r.ok) { D.desligado = true; return; }
    const j = await r.json();
    D.chavePc = j.chavePc ?? null;
    if (!j.configurado || !j.mapa) { D.desligado = true; return; }
    D.resp = j;
    D.erroRede = false;
  } catch {
    D.erroRede = true;
  } finally {
    D.buscando = false;
    D.ultima = Date.now();
    desenharCartao();
  }
}

/** Resumo para o Claudinho (null se não tem mapa). */
export function resumoHsk() {
  const m = D.resp?.mapa;
  if (!m) return null;
  const est = m.niveis.reduce((a, n) => a + n.estudadas, 0);
  const tot = m.niveis.reduce((a, n) => a + n.total, 0);
  return { palavrasEstudadas: est, de: tot, maduras: m.niveis.reduce((a, n) => a + n.maduras, 0), novasHoje: m.novasPorDia?.[S.hoje] || 0 };
}

/** O cartão do mapa para a aba Matérias (null se não houver Anki configurado). */
export function cartaoHsk() {
  if (D.desligado) return null;
  if (!cartao) {
    cartao = h('section', { class: 'card hsk-card' });
    desenharCartao();
  }
  if (!D.buscando && Date.now() - D.ultima > RELER_MS) buscar();
  return cartao;
}

// ---------------------------------------------------------------------
// cartão
// ---------------------------------------------------------------------
function desenharCartao() {
  if (!cartao) return;
  if (D.desligado) { cartao.remove(); return; }
  const m = D.resp?.mapa;
  const cab = h('div', { class: 'hsk-cab' },
    h('h3', null, '🀄 Mapa do HSK'),
    m ? h('span', { class: 'nota-dia' }, resumoTexto(m)) : null,
    h('span', { class: 'cresce' }),
    h('button', { class: 'btn-texto', disabled: D.buscando, title: NUVEM ? 'Buscar a última leitura que o PC enviou' : 'Ler o Anki agora', onClick: () => buscar(true) },
      D.buscando ? (NUVEM ? 'buscando…' : 'lendo o Anki…') : '↻ atualizar'));

  if (!m) {
    cartao.replaceChildren(cab, h('p', { class: 'ajuda' },
      D.resp?.erro ? `Não consegui ler o Anki: ${D.resp.erro}` : D.erroRede ? 'Não consegui falar com o servidor.' : 'Lendo o Anki…'));
    return;
  }

  const area = h('div', { class: 'hsk-area' });
  const tela = h('canvas', { class: 'hsk-tela', role: 'img', 'aria-label': `Mapa do HSK: ${resumoTexto(m)}` });
  const dica = h('div', { class: 'hsk-dica', hidden: true });
  area.append(tela, dica);
  ligarDica(tela, dica, area);

  const hoje = m.novasPorDia?.[S.hoje] || 0;
  let semana = 0;
  for (let i = 0; i < 7; i++) semana += m.novasPorDia?.[somaDias(S.hoje, -i)] || 0;
  const lida = new Date(m.geradoEm);
  const ult = m.ultimaRevisao ? new Date(m.ultimaRevisao) : null;

  cartao.replaceChildren(
    cab,
    area,
    h('div', { class: 'hsk-legenda' },
      h('span', null, h('i', { class: 'm' }), 'madura (≥ 21 dias)'),
      h('span', null, h('i', { class: 'a' }), 'aprendendo'),
      h('span', null, h('i', { class: 'n' }), 'nunca vista'),
      h('span', { class: 'cresce' }),
      h('span', { class: 'hsk-ritmo' }, `+${hoje} hoje · +${semana} em 7 dias`)),
    h('div', { class: 'hsk-niveis' }, m.niveis.map((n, i) => h('div', { class: 'hsk-nivel', style: { '--c': CORES[i % CORES.length] } },
      h('b', null, `HSK ${n.nivel}`),
      h('span', null, `${fmt(n.estudadas)}/${fmt(n.total)}`),
      h('div', { class: 'hsk-barra' },
        h('i', { class: 'm', style: { width: `${(100 * n.maduras) / n.total}%` } }),
        h('i', { class: 'a', style: { width: `${(100 * (n.estudadas - n.maduras)) / n.total}%` } }))))),
    h('p', { class: 'ajuda' },
      `Lido do Anki do PC ${quando(lida)}`,
      ult ? ` · última revisão ${ult.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${pad(ult.getHours())}:${pad(ult.getMinutes())}` : '',
      '. ', notaNuvem(),
      ' Estudou no celular? Sincronize o Anki do PC.'));

  // desenha quando o canvas já tem largura (e de novo se a largura mudar)
  observador?.disconnect();
  observador = new ResizeObserver(() => desenharMapa(tela, m));
  observador.observe(area);
}

const quando = (d) => `${d.toDateString() === new Date().toDateString() ? 'hoje' : 'em ' + d.toLocaleDateString('pt-BR')} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;

function notaNuvem() {
  if (NUVEM) return `Chegou aqui ${D.resp.enviadoEm ? quando(new Date(D.resp.enviadoEm)) : ''}: o PC envia quando a Ofensiva dele está aberta e uma vez por dia.`;
  const n = D.resp.nuvem;
  if (!n) return 'O app relê sozinho quando você estuda e todo dia.';
  if (n.erro) return `Não consegui enviar pro app online: ${n.erro}.`;
  return n.enviadoEm ? `Enviado pro app online ${quando(new Date(n.enviadoEm))}.` : 'Ainda não enviado pro app online.';
}

/** Ajustes (online): gerar a chave que deixa o PC enviar o mapa pra esta conta. */
export function blocoChavePc() {
  if (!NUVEM) return null;
  const saida = h('div', { class: 'hsk-chave' });
  const info = D.chavePc
    ? `Já existe uma chave (criada em ${new Date(D.chavePc.criadaEm).toLocaleDateString('pt-BR')}${D.chavePc.usadaEm ? `, último envio ${quando(new Date(D.chavePc.usadaEm))}` : ', ainda não usada'}). Gerar outra desliga a antiga.`
    : 'Gere uma chave e cole no .env da Ofensiva do seu PC. Ela só serve pra enviar o mapa.';
  const gerar = async () => {
    const r = await apiFetch('/api/hsk/chave', { method: 'POST' }).catch(() => null);
    const j = r?.ok ? await r.json() : null;
    if (!j?.chave) return avisar('Não consegui gerar a chave. Tente de novo.');
    const linhas = `OFENSIVA_NUVEM_URL=${location.origin}\nOFENSIVA_NUVEM_TOKEN=${j.chave}`;
    const campo = h('textarea', { class: 'entrada hsk-chave-txt', rows: '2', readonly: true, value: linhas, onFocus: (ev) => ev.target.select() });
    saida.replaceChildren(
      h('p', { class: 'ajuda' }, 'Copie estas duas linhas pro .env da pasta da Ofensiva no PC e reabra a Ofensiva de lá. A chave só aparece agora.'),
      campo,
      h('button', { class: 'btn-secundario', onClick: () => navigator.clipboard?.writeText(linhas).then(() => avisar('Copiado ✔'), () => campo.select()) }, 'Copiar'));
  };
  return h('div', { class: 'bloco' },
    h('h4', null, '🀄 Mapa do HSK (Anki do PC)'),
    h('p', { class: 'ajuda' }, 'O mapa do HSK lê o Anki do seu computador. Pra ele aparecer aqui também, o PC envia cada leitura pra esta conta usando uma chave só dele.'),
    h('p', { class: 'ajuda' }, info),
    h('div', { class: 'linha' }, h('button', { class: 'btn-secundario', onClick: gerar }, D.chavePc ? 'Gerar outra chave' : 'Gerar chave do PC')),
    saida);
}

function resumoTexto(m) {
  const est = m.niveis.reduce((a, n) => a + n.estudadas, 0);
  const tot = m.niveis.reduce((a, n) => a + n.total, 0);
  return `${fmt(est)} de ${fmt(tot)} palavras (${((100 * est) / tot).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)`;
}

// ---------------------------------------------------------------------
// mapa
// ---------------------------------------------------------------------
/** Divide o retângulo entre os níveis (na ordem), cortando sempre no lado mais comprido. */
function dividir(itens, x, y, w, h, saida) {
  if (itens.length === 1) { saida.push({ ...itens[0], x, y, w, h }); return; }
  const tot = itens.reduce((a, b) => a + b.peso, 0);
  let acc = 0, corte = 1, melhor = Infinity;
  for (let i = 1; i < itens.length; i++) {
    acc += itens[i - 1].peso;
    const d = Math.abs(tot / 2 - acc);
    if (d < melhor) { melhor = d; corte = i; }
  }
  const a = itens.slice(0, corte), b = itens.slice(corte);
  const f = a.reduce((s, v) => s + v.peso, 0) / tot;
  if (w >= h) { dividir(a, x, y, w * f, h, saida); dividir(b, x + w * f, y, w * (1 - f), h, saida); }
  else { dividir(a, x, y, w, h * f, saida); dividir(b, x, y + h * f, w, h * (1 - f), saida); }
}

function desenharMapa(tela, m) {
  const W = tela.parentElement.clientWidth;
  if (!W) return;
  const H = Math.round(Math.max(220, Math.min(W / 1.45, 640)));
  const dpr = Math.min(devicePixelRatio || 1, 2);
  tela.style.height = `${H}px`;
  if (tela.width !== Math.round(W * dpr) || tela.height !== Math.round(H * dpr)) {
    tela.width = Math.round(W * dpr);
    tela.height = Math.round(H * dpr);
  }
  const c = tela.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);

  const itens = m.niveis.map((n, i) => ({ n, cor: CORES[i % CORES.length], peso: Math.max(1, n.total) }));
  const rets = [];
  dividir(itens, 0, 0, W, H, rets);
  blocos = [];
  const GAP = 2;
  for (const r of rets) {
    const x = r.x + GAP / 2, y = r.y + GAP / 2, w = r.w - GAP, h = r.h - GAP;
    const n = r.n.palavras.length;
    // grade que preenche o bloco: colunas pela proporção do retângulo
    const cols = Math.max(1, Math.round(Math.sqrt((n * w) / h)));
    const linhas = Math.max(1, Math.ceil(n / cols));
    const cw = w / cols, ch = h / linhas;
    const g = Math.min(cw, ch) >= 5 ? 1 : Math.min(cw, ch) >= 2.5 ? 0.5 : 0;
    blocos.push({ x, y, w, h, cols, cw, ch, nivel: r.n, cor: r.cor });

    c.fillStyle = rgba(r.cor, 0.035);
    c.fillRect(x, y, w, h);
    const tons = { n: rgba(r.cor, 0.1), a: rgba(r.cor, 0.5), m: r.cor };
    for (const est of ['n', 'a', 'm']) { // agrupa por cor: troca o fillStyle 3 vezes, não 11 mil
      c.fillStyle = tons[est];
      r.n.palavras.forEach((p, i) => {
        if (p[2] !== est) return;
        c.fillRect(x + (i % cols) * cw + g / 2, y + Math.floor(i / cols) * ch + g / 2, cw - g, ch - g);
      });
    }
    c.strokeStyle = rgba(r.cor, 0.35);
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    // rótulo do nível, no meio do bloco, do maior tamanho que couber
    const rot = `HSK ${r.n.nivel}`;
    let tam = Math.min(h * 0.3, 72);
    c.font = `900 ${tam}px Nunito, system-ui, sans-serif`;
    const larg = c.measureText(rot).width;
    if (larg > w * 0.82) { tam *= (w * 0.82) / larg; c.font = `900 ${tam}px Nunito, system-ui, sans-serif`; }
    if (tam >= 8) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.shadowColor = 'rgba(0, 0, 0, .75)';
      c.shadowBlur = tam * 0.35;
      c.fillStyle = rgba(r.cor, 0.95);
      c.fillText(rot, x + w / 2, y + h / 2);
      c.shadowBlur = 0;
    }
  }
}

/** Qual palavra está sob o ponto (coordenadas do canvas). */
function palavraEm(px, py) {
  for (const b of blocos) {
    if (px < b.x || py < b.y || px >= b.x + b.w || py >= b.y + b.h) continue;
    const i = Math.floor((py - b.y) / b.ch) * b.cols + Math.floor((px - b.x) / b.cw);
    const p = b.nivel.palavras[i];
    return p ? { p, b } : null;
  }
  return null;
}

function ligarDica(tela, dica, area) {
  const mostrar = (ev) => {
    const r = tela.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const achou = palavraEm(x, y);
    if (!achou) { dica.hidden = true; return; }
    const [hz, py, est, sig] = achou.p;
    dica.replaceChildren(
      h('div', { class: 'hsk-dica-hz' }, hz, py ? h('small', null, py) : null),
      sig ? h('div', null, sig) : null,
      h('div', { class: `hsk-dica-est ${est}`, style: { '--c': achou.b.cor } }, `HSK ${achou.b.nivel.nivel} · ${ESTADO[est]}`));
    dica.hidden = false;
    const dw = dica.offsetWidth, dh = dica.offsetHeight;
    dica.style.left = `${Math.min(Math.max(0, x - dw / 2), area.clientWidth - dw)}px`;
    dica.style.top = `${y - dh - 12 < 0 ? y + 16 : y - dh - 12}px`;
  };
  tela.addEventListener('pointermove', mostrar);
  tela.addEventListener('pointerdown', mostrar);
  tela.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && (dica.hidden = true));
}

