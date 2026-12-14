// Corpo, na aba Dieta: o peso de cada dia (com a tendência e a calibragem do gasto pela
// balança) e as fotos do corpo. As pesagens ficam no estado (e.nutricao.pesos); as fotos,
// fora dele (dados/fotos no PC, tabela própria online): só a própria pessoa vê, e elas não
// entram no backup do estado, no resumo da Disputa nem no Claudinho.
import { h, fmt, numeroLivre, dataMedia, dataCurta, somaDias, diffDias } from './util.js';
import { S, mudar, abrirModal, avisar, botaoConfirmar, render } from './store.js';
import { pesosOrdenados, pesoEm, tendenciaPeso, calibragem, fatorDeAtividade } from './nutri.js';
import { apiFetch } from './nuvem.js';

const kg = (n, casas = 1) => `${fmt(n, casas)} kg`;
const comSinal = (n, casas = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n), casas)}`;

// ---------------------------------------------------------------------
// peso
// ---------------------------------------------------------------------

function salvarPeso(dia, txt) {
  const v = numeroLivre(txt);
  if (!(v >= 25 && v <= 350)) return avisar('Peso entre 25 e 350 kg');
  const valor = Math.round(v * 10) / 10;
  mudar((st) => {
    st.nutricao.pesos ??= {};
    st.nutricao.pesos[dia] = valor;
    // a pesagem mais recente vira o peso do corpo (metas por kg, cadastro)
    if (Object.keys(st.nutricao.pesos).sort().at(-1) === dia) st.nutricao.corpo = { ...st.nutricao.corpo, pesoKg: valor };
  });
  avisar(`Peso de ${dia === S.hoje ? 'hoje' : dataMedia(dia)}: ${kg(valor)}`);
}

function apagarPeso(dia) {
  mudar((st) => {
    delete st.nutricao.pesos?.[dia];
    const ultimo = Object.entries(st.nutricao.pesos ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).at(-1);
    if (ultimo) st.nutricao.corpo = { ...st.nutricao.corpo, pesoKg: ultimo[1] };
  });
}

/** Média das pesagens dos 7 dias até cada pesagem: a linha que mostra a tendência sem o sobe-e-desce. */
function mediaMovel(lista) {
  return lista.map((p, i) => {
    const ini = somaDias(p.dia, -6);
    const janela = lista.slice(0, i + 1).filter((x) => x.dia >= ini);
    return { dia: p.dia, kg: janela.reduce((a, x) => a + x.kg, 0) / janela.length };
  });
}

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...filhos) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) el.setAttribute(k, String(v));
  for (const f of filhos.flat()) if (f != null) el.append(f);
  return el;
}

/** O gráfico das pesagens dos últimos 60 dias: pontos (cada pesagem) e a média de 7 dias. */
function grafico(lista) {
  const fim = S.hoje;
  // de 2 semanas a 60 dias, terminando hoje
  const ini = [somaDias(fim, -59), [lista[0].dia, somaDias(fim, -13)].sort()[0]].sort().at(-1);
  const pts = lista.filter((p) => p.dia >= ini && p.dia <= fim);
  if (pts.length < 2) return null;
  const W = 320, H = 120, esq = 34, dir = 6, cima = 8, baixo = 18;
  const dias = diffDias(ini, fim);
  const kgs = pts.map((p) => p.kg);
  const min = Math.floor(Math.min(...kgs) - 0.3), max = Math.ceil(Math.max(...kgs) + 0.3);
  const x = (d) => esq + (diffDias(ini, d) / dias) * (W - esq - dir);
  const y = (v) => cima + (1 - (v - min) / (max - min || 1)) * (H - cima - baixo);
  const media = mediaMovel(pts);
  const ultimo = pts.at(-1);
  return h('div', { class: 'dt-peso-graf', role: 'img', 'aria-label': `Pesagens de ${dataMedia(pts[0].dia)} a ${dataMedia(ultimo.dia)}: de ${kg(pts[0].kg)} a ${kg(ultimo.kg)}` },
    s('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
      [max, (max + min) / 2, min].map((v) => s('g', null,
        s('line', { x1: esq, x2: W - dir, y1: y(v), y2: y(v), class: 'grade' }),
        s('text', { x: esq - 5, y: y(v) + 3.5, 'text-anchor': 'end' }, fmt(v, v % 1 ? 1 : 0)))),
      s('text', { x: esq, y: H - 4 }, dataCurta(ini)),
      s('text', { x: W - dir, y: H - 4, 'text-anchor': 'end' }, fim === ultimo.dia ? 'hoje' : dataCurta(fim)),
      pts.map((p) => s('circle', { cx: x(p.dia), cy: y(p.kg), r: 2.6, class: 'ponto' }, s('title', null, `${dataMedia(p.dia)}: ${kg(p.kg)}`))),
      s('polyline', { points: media.map((p) => `${x(p.dia).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' '), class: 'media' }),
      s('circle', { cx: x(ultimo.dia), cy: y(media.at(-1).kg), r: 4, class: 'fim' })));
}

/** A calibragem: a balança dizendo quanto o corpo gasta de verdade, e o fator que faz a conta bater. */
function blocoCalibragem(e) {
  const c = calibragem(e, S.hoje);
  const atual = fatorDeAtividade(e.nutricao.corpo);
  if (!c) return h('p', { class: 'ajuda' }, 'Com 2 semanas de pesagens e a comida lançada, a balança calibra o seu gasto: o app compara o que você comeu com o que o peso fez e ajusta o fator de atividade.');
  if (c.faltaComida) return h('p', { class: 'ajuda' }, `Calibragem pela balança: faltam dias com comida lançada (${c.diasComComida} de ${c.dias}). Lançando tudo, dá pra ver o seu gasto real.`);
  const linha = `Pela balança, nos últimos ${c.dias} dias você gastou ≈ ${fmt(c.real, 0)} kcal/dia (comeu ${fmt(c.consumo, 0)} em média)${c.formula ? `; a fórmula diz ${fmt(c.formula, 0)}` : ''}.`;
  if (c.fatorSugerido == null) return h('div', { class: 'dt-calib' }, h('p', null, linha));
  const perto = Math.abs(c.fatorSugerido - atual) < 0.03;
  return h('div', { class: `dt-calib ${perto ? 'ok' : ''}` },
    h('p', null, linha),
    perto ? h('p', { class: 'ajuda' }, `✓ A conta está batendo com a balança (fator ${fmt(atual, 2)}).`)
      : h('button', { class: 'btn-secundario', onClick: () => {
        mudar((st) => (st.nutricao.corpo = { ...st.nutricao.corpo, fator: c.fatorSugerido }));
        avisar(`Fator de atividade: ${fmt(atual, 2)} → ${fmt(c.fatorSugerido, 2)}`);
      } }, `Ajustar o fator: ${fmt(atual, 2)} → ${fmt(c.fatorSugerido, 2)}`),
    h('p', { class: 'ajuda' }, 'Água e intestino mexem no peso de um dia pro outro; a tendência de 2–4 semanas é que vale. Recalibre de vez em quando.'));
}

export function cartaoPeso(e) {
  const dia = S.dia;
  const doDia = e.nutricao.pesos?.[dia];
  const lista = pesosOrdenados(e);
  const t = tendenciaPeso(e, dia < S.hoje ? dia : S.hoje);
  const primeiro = lista[0];
  const agora = pesoEm(e, S.hoje);
  return h('div', { class: 'card dt-peso' },
    h('div', { class: 'dt-cab' },
      h('h3', null, '⚖️ Peso'),
      t ? h('span', { class: `dt-pilula ${t.kgSemana < 0 ? 'deficit' : t.kgSemana > 0 ? 'superavit' : ''}`, title: `Pela reta das ${t.n} pesagens das últimas 4 semanas` }, `${comSinal(t.kgSemana, 2)} kg/semana`) : null),
    h('form', { class: 'dt-peso-form', onSubmit: (ev) => { ev.preventDefault(); salvarPeso(dia, ev.target.elements.peso.value); } },
      h('label', { for: 'dt-peso-kg' }, dia === S.hoje ? 'Hoje' : dataMedia(dia)),
      h('input', { id: 'dt-peso-kg', name: 'peso', 'data-campo': `peso-${dia}`, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: agora ? fmt(agora) : 'ex.: 80', value: doDia ? fmt(doDia) : '' }),
      h('span', { class: 'dt-peso-un' }, 'kg'),
      h('button', { class: 'btn-primario', type: 'submit' }, doDia ? 'Corrigir' : 'Salvar'),
      doDia ? h('button', { class: 'btn-texto', type: 'button', title: 'Apagar a pesagem do dia', onClick: () => apagarPeso(dia) }, 'apagar') : null),
    lista.length >= 2 ? grafico(lista) : null,
    lista.length
      ? h('p', { class: 'ajuda' },
        t ? `Tendência ≈ ${kg(t.kgFim)}. ` : '',
        primeiro.dia < S.hoje && agora ? `Desde ${dataMedia(primeiro.dia)}: ${comSinal(agora - primeiro.kg)} kg (de ${kg(primeiro.kg)}).` : 'Pese-se de manhã, depois do banheiro e antes de comer: assim os dias se comparam.')
      : h('p', { class: 'ajuda' }, 'Pese-se todo dia de manhã, depois do banheiro e antes de comer. O gasto do dia passa a usar o peso da balança, e a tendência tira o sobe-e-desce de água.'),
    lista.length ? blocoCalibragem(e) : null);
}

// ---------------------------------------------------------------------
// fotos do corpo
// ---------------------------------------------------------------------

const FOTOS = { lista: null, carregando: false, erro: null, enviando: 0, urls: new Map(), pedidos: new Map() };

async function carregarFotos() {
  if (FOTOS.carregando) return;
  FOTOS.carregando = true;
  try {
    const r = await apiFetch('/api/fotos');
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.mensagem || j.erro || `erro ${r.status}`);
    FOTOS.lista = j.fotos ?? [];
    FOTOS.erro = null;
  } catch (err) {
    FOTOS.erro = err.message || 'sem conexão';
    FOTOS.lista ??= [];
  } finally {
    FOTOS.carregando = false;
    render();
  }
}

/** A URL (blob) de uma foto: online o pedido leva o login, então não dá pra pôr o endereço direto no <img>. */
function urlDaFoto(id, mini) {
  const chave = `${id}${mini ? ':mini' : ''}`;
  if (!FOTOS.pedidos.has(chave)) {
    FOTOS.pedidos.set(chave, apiFetch(`/api/fotos/${id}${mini ? '?mini=1' : ''}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        const u = URL.createObjectURL(b);
        FOTOS.urls.set(chave, u);
        return u;
      })
      .catch((err) => {
        FOTOS.pedidos.delete(chave);
        throw err;
      }));
  }
  return FOTOS.pedidos.get(chave);
}

function imagem(id, mini, alt) {
  const chave = `${id}${mini ? ':mini' : ''}`;
  const img = h('img', { alt, decoding: 'async', src: FOTOS.urls.get(chave) ?? null });
  if (!FOTOS.urls.has(chave)) urlDaFoto(id, mini).then((u) => (img.src = u), () => img.classList.add('falhou'));
  return img;
}

/** Reduz e re-codifica no navegador (sai sem EXIF/GPS): o lado maior com `lado` px. */
async function reduzir(arquivo, lado, qualidade) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const comoBlob = (tipo) => new Promise((ok) => c.toBlob(ok, tipo, qualidade));
  let b = await comoBlob('image/webp');
  if (!b || b.type !== 'image/webp') b = await comoBlob('image/jpeg');
  return b;
}

const base64 = (blob) => new Promise((ok, falha) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => falha(r.error);
  r.readAsDataURL(blob);
});

async function enviarFoto(arquivo, dia) {
  let grande = await reduzir(arquivo, 1600, 0.82);
  if (grande.size > 2_300_000) grande = await reduzir(arquivo, 1200, 0.72);
  const mini = await reduzir(arquivo, 360, 0.7);
  const r = await apiFetch('/api/fotos', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ dia, dados: await base64(grande), mini: await base64(mini) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `erro ${r.status}`);
  return j;
}

async function adicionarFotos(arquivos) {
  const dia = S.dia;
  const lista = [...arquivos].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
  if (!lista.length) return;
  FOTOS.enviando += lista.length;
  render();
  let ok = 0;
  for (const f of lista) {
    try {
      await enviarFoto(f, dia);
      ok++;
    } catch (err) {
      avisar(/createImageBitmap|decode|source/i.test(String(err?.message)) ? `Não consegui abrir "${f.name}" (tente JPG ou PNG).` : `Foto não enviada: ${err.message}`, 6000);
    } finally {
      FOTOS.enviando--;
    }
  }
  if (ok) avisar(ok === 1 ? `Foto salva em ${dia === S.hoje ? 'hoje' : dataMedia(dia)}.` : `${ok} fotos salvas.`);
  FOTOS.lista = null;
  await carregarFotos();
}

async function apagarFoto(id) {
  const r = await apiFetch(`/api/fotos/${id}`, { method: 'DELETE' });
  if (!r.ok) return avisar('Não consegui apagar a foto.');
  for (const k of [id, `${id}:mini`]) {
    const u = FOTOS.urls.get(k);
    if (u) URL.revokeObjectURL(u);
    FOTOS.urls.delete(k);
    FOTOS.pedidos.delete(k);
  }
  FOTOS.lista = (FOTOS.lista ?? []).filter((f) => f.id !== id);
  avisar('Foto apagada.');
  render();
}

const pesoNoDia = (e, dia) => {
  const exato = e.nutricao.pesos?.[dia];
  if (exato) return kg(exato);
  const aprox = pesoEm(e, dia);
  return aprox ? `≈ ${kg(aprox)}` : null;
};

function verFoto(foto) {
  const e = S.estado;
  const p = pesoNoDia(e, foto.dia);
  let m;
  const corpo = h('div', { class: 'dt-foto-ver' },
    imagem(foto.id, false, `Foto do corpo de ${dataMedia(foto.dia)}`),
    h('p', { class: 'ajuda' }, `${dataMedia(foto.dia)}${p ? ` · ${p}` : ''}`));
  const pe = [
    (FOTOS.lista?.length ?? 0) > 1 ? h('button', { class: 'btn-secundario', onClick: () => { m.fechar(); comparar(foto.id); } }, 'Comparar') : null,
    botaoConfirmar('Apagar foto', 'Apagar mesmo?', async () => { m.fechar(); await apagarFoto(foto.id); }),
  ];
  m = abrirModal('Foto do corpo', corpo, { largo: true, pe });
}

/** Lado a lado: por padrão a primeira foto e a mais recente (dá pra trocar as duas). */
function comparar(idB) {
  const e = S.estado;
  const lista = FOTOS.lista ?? [];
  if (lista.length < 2) return;
  const antigas = [...lista].reverse();
  const escolha = { a: antigas[0].id === idB ? antigas[1].id : antigas[0].id, b: idB ?? lista[0].id };
  const area = h('div', { class: 'dt-comparar' });
  const opcoes = (sel) => lista.map((f) => h('option', { value: f.id, selected: f.id === sel }, `${dataMedia(f.dia)}${e.nutricao.pesos?.[f.dia] ? ` · ${kg(e.nutricao.pesos[f.dia])}` : ''}`));
  const lado = (qual) => {
    const f = lista.find((x) => x.id === escolha[qual]);
    return h('figure', null,
      imagem(f.id, false, `Foto de ${dataMedia(f.dia)}`),
      h('select', { 'aria-label': qual === 'a' ? 'Foto da esquerda' : 'Foto da direita', onChange: (ev) => { escolha[qual] = ev.target.value; desenhar(); } }, opcoes(f.id)));
  };
  const desenhar = () => {
    const fa = lista.find((x) => x.id === escolha.a), fb = lista.find((x) => x.id === escolha.b);
    const pa = pesoEm(e, fa.dia), pb = pesoEm(e, fb.dia);
    const dias = Math.abs(diffDias(fa.dia, fb.dia));
    area.replaceChildren(
      h('div', { class: 'dt-comparar-lados' }, lado('a'), lado('b')),
      h('p', { class: 'ajuda' }, `${dias} ${dias === 1 ? 'dia' : 'dias'} entre as duas${pa && pb && fa.dia !== fb.dia ? ` · ${comSinal(fa.dia < fb.dia ? pb - pa : pa - pb)} kg` : ''}.`));
  };
  desenhar();
  abrirModal('Comparar fotos', area, { largo: true });
}

export function cartaoFotos() {
  if (FOTOS.lista == null && !FOTOS.carregando) queueMicrotask(carregarFotos);
  const lista = FOTOS.lista ?? [];
  const entrada = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onChange: (ev) => { adicionarFotos(ev.target.files); ev.target.value = ''; } });
  return h('div', { class: 'card dt-fotos' },
    h('div', { class: 'dt-cab' },
      h('h3', null, '📸 Fotos do corpo'),
      lista.length > 1 ? h('button', { class: 'btn-texto', onClick: () => comparar() }, 'comparar') : null),
    FOTOS.lista == null ? h('p', { class: 'ajuda' }, 'Carregando…')
      : lista.length ? h('div', { class: 'dt-fotos-grade' }, lista.map((f) => h('button', { class: 'dt-foto', title: dataMedia(f.dia), onClick: () => verFoto(f) },
        imagem(f.id, true, `Foto de ${dataMedia(f.dia)}`),
        h('span', null, dataCurta(f.dia)))))
        : h('p', { class: 'ajuda' }, 'Tire de frente, de lado e de costas, sempre no mesmo lugar e com a mesma luz: a diferença aparece nas fotos antes de aparecer no espelho.'),
    FOTOS.erro ? h('p', { class: 'ajuda erro' }, `Não consegui ver as fotos (${FOTOS.erro}).`) : null,
    entrada,
    h('div', { class: 'dt-fotos-pe' },
      h('button', { class: 'btn-secundario', disabled: FOTOS.enviando > 0, onClick: () => entrada.click() },
        FOTOS.enviando ? `Enviando ${FOTOS.enviando}…` : `Adicionar foto${S.dia === S.hoje ? '' : ` (${dataMedia(S.dia)})`}`),
      h('small', null, 'Só você vê. Não entram na Disputa nem no Claudinho, e saem sem a localização da câmera.')));
}
