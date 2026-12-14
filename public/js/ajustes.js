// Ajustes, editor de hábito e "novo hábito".
import { blocoConta, NUVEM } from './nuvem.js';
import { blocoChavePc } from './hsk.js';
import { h, svg, ICONES, uid, numeroLivre, hojeISO, fmt } from './util.js';
import { S, mudar, render, abrirModal, avisar, botaoConfirmar, copiaRecuperavel, restaurarRecuperavel, descartarRecuperavel } from './store.js';
import { TIPOS, PALETA, instanciar, descricaoMeta, normalizar } from './habitos.js';
import { SUGESTOES, modeloVazio } from './sugestoes.js';
import { MACROS, macroSugerido, macroDe } from './macros.js';
import { abrirCorpo, abrirMetas, definirMetaDeDeficit } from './dieta.js';
import { METAS_PADRAO, metaDeDeficit, fatorDeAtividade } from './nutri.js';

const EMOJIS = ['💧', '👟', '📚', '🏋️', '📖', '😴', '🧘', '🗣️', '💻', '🥗', '✍️', '🤸', '🏮', '🎸', '🧠', '🏃', '🚴', '🍎', '☀️', '🧹', '💊', '📵', '🎨', '⭐'];

// =====================================================================
// editor de hábito (criar / editar)
// =====================================================================
/**
 * @param {object} base hábito existente (editar) ou modelo (criar)
 * @param {{novo?: boolean, aoSalvar: (h) => void}} op
 */
export function abrirEditor(base, { novo = false, aoSalvar }) {
  const w = structuredClone(base);
  const area = h('div', { class: 'modal-corpo-interno', style: { display: 'flex', flexDirection: 'column', gap: '18px' } });

  const desenhar = () => {
    const nome = h('input', { type: 'text', value: w.nome, placeholder: 'ex.: Beber água', maxlength: '40', onInput: (e) => (w.nome = e.target.value) });
    const emoji = h('input', { type: 'text', value: w.emoji, maxlength: '4', style: { width: '64px', textAlign: 'center', fontSize: '20px' }, onInput: (e) => (w.emoji = e.target.value) });
    const cores = h('div', { class: 'cores' }, PALETA.map((c) =>
      h('button', { class: `cor ${w.cor === c ? 'on' : ''}`, style: { background: c }, 'aria-label': `cor ${c}`, onClick: () => { w.cor = c; desenhar(); } })));
    const emojis = h('div', { class: 'emojis' }, EMOJIS.map((em) => h('button', { onClick: () => { w.emoji = em; emoji.value = em; } }, em)));

    area.replaceChildren(
      h('div', { class: 'linha' },
        h('div', { class: 'campo cresce' }, h('label', null, 'Nome'), nome),
        h('div', { class: 'campo' }, h('label', null, 'Emoji'), emoji)),
      emojis,
      h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Cor do gráfico'), cores),
      escolhaMacro(w, desenhar),
      novo
        ? h('div', { class: 'campo' }, h('span', { class: 'rot' }, 'Tipo'),
            h('div', { class: 'tipos' }, Object.entries(TIPOS).map(([k, t]) =>
              h('button', {
                class: `tipo ${w.tipo === k ? 'on' : ''}`,
                onClick: () => {
                  if (w.tipo === k) return;
                  const vazio = modeloVazio(k);
                  for (const chave of ['metricas', 'itens', 'niveis', 'tags', 'permiteDescanso', 'nota', 'combinar', 'total']) delete w[chave];
                  Object.assign(w, { ...vazio, nome: w.nome, emoji: w.emoji, cor: w.cor });
                  desenhar();
                },
              }, h('b', null, t.nome), h('span', null, t.exemplo)))))
        : h('p', { class: 'ajuda' }, `Tipo: ${TIPOS[w.tipo].nome} (não dá pra trocar depois de criado, para não bagunçar o histórico).`),
      configTipo(w, desenhar)
    );
  };
  desenhar();

  const salvar = () => {
    const erro = validar(w);
    if (erro) { avisar(erro); return; }
    limpar(w);
    aoSalvar(w);
    modal.fechar();
  };
  const modal = abrirModal(novo ? 'Novo hábito' : `Editar ${base.nome || 'hábito'}`, area, {
    pe: [h('button', { class: 'btn-secundario', onClick: () => modal.fechar() }, 'Cancelar'), h('button', { class: 'btn-primario', onClick: salvar }, 'Salvar')],
  });
}

/**
 * Em qual dos 3 macros (Estudo, Treino, Dieta) o hábito conta, ou fora deles.
 * "Automático" segue o nome do hábito (w.macro fica sem valor).
 */
function escolhaMacro(w, desenhar) {
  const sugerido = macroSugerido(w);
  const atual = w.macro ?? 'auto';
  const nomeSug = MACROS.find((m) => m.id === sugerido)?.nome ?? 'fora';
  const opcoes = [
    { id: 'auto', rot: `Automático (${nomeSug})`, cor: '#aaaab9' },
    ...MACROS.map((m) => ({ id: m.id, rot: `${m.emoji} ${m.nome}`, cor: m.cor })),
    { id: 'fora', rot: 'Fora', cor: '#77778a' },
  ];
  return h('div', { class: 'campo' },
    h('span', { class: 'rot' }, 'Conta pra qual ofensiva?'),
    h('div', { class: 'segmentos macros-seg' }, opcoes.map((o) => h('button', {
      class: atual === o.id ? 'on' : '',
      style: { '--c': o.cor },
      onClick: () => { if (o.id === 'auto') delete w.macro; else w.macro = o.id; desenhar(); },
    }, o.rot))),
    h('p', { class: 'ajuda' }, macroDe(w)
      ? `Entra no % do dia de ${MACROS.find((m) => m.id === macroDe(w)).nome} e na Disputa.`
      : 'Fica fora das 3 ofensivas e da Disputa (continua no registro e no mapa do ano).'));
}

/** "0,049" ou "0.049" → 0.049 (fatores pequenos: aqui o ponto nunca é separador de milhar). */
const decimal = (txt) => { const n = Number(String(txt).trim().replace(',', '.')); return Number.isFinite(n) ? n : null; };

function configTipo(w, desenhar) {
  if (w.tipo === 'numero') {
    const soma = w.combinar === 'soma' && w.metricas.length > 1;
    if (soma) w.total ||= { meta: null, unidade: '' };
    // no modo soma, cada métrica vale um tanto da meta única (ex.: 1 andar de escada = 3 kcal)
    const sozinha = h('span', { class: 'ajuda' });
    const mostrarSozinhas = () => {
      const mt = Number(w.total?.meta), partes = w.metricas.filter((m) => m.vale > 0).map((m) => `${fmt(Math.ceil(mt / m.vale), 0)} ${m.unidade || m.nome || ''}`.trim());
      sozinha.textContent = soma && mt > 0 && partes.length ? `Só com uma delas, a meta seria: ${partes.join(' ou ')}. Misturando, vale a soma.` : '';
    };
    const metricas = w.metricas.map((m, i) =>
      h('div', { class: 'metrica' },
        w.metricas.length > 1 && h('button', { class: 'mini-btn remover', 'aria-label': 'Remover métrica', onClick: () => { w.metricas.splice(i, 1); desenhar(); } }, svg(ICONES.x)),
        h('div', { class: 'campo' }, h('label', null, 'O que medir'), h('input', { type: 'text', value: m.nome, placeholder: 'ex.: Água', onInput: (e) => (m.nome = e.target.value) })),
        soma
          ? h('div', { class: 'campo' }, h('label', null, `Cada 1 vale${w.total.unidade ? ` (${w.total.unidade})` : ''}`), h('input', { type: 'text', inputmode: 'decimal', value: String(m.vale ?? '').replace('.', ','), placeholder: 'ex.: 0,04', onInput: (e) => { m.vale = decimal(e.target.value); mostrarSozinhas(); } }))
          : h('div', { class: 'campo' }, h('label', null, 'Meta por dia'), h('input', { type: 'text', inputmode: 'decimal', value: String(m.meta ?? '').replace('.', ','), onInput: (e) => (m.meta = numeroLivre(e.target.value)) })),
        h('div', { class: 'campo' }, h('label', null, 'Unidade'), h('input', { type: 'text', value: m.unidade, placeholder: 'ml, passos, min, h, pág', onInput: (e) => (m.unidade = e.target.value.trim()) })),
        h('div', { class: 'campo' }, h('label', null, 'Botões de +'), h('input', {
          type: 'text', value: (m.passos || []).join('; ').replace(/\./g, ','), placeholder: 'ex.: 250; 500',
          onInput: (e) => (m.passos = e.target.value.split(';').map((x) => numeroLivre(x)).filter((x) => x > 0)),
        })),
        h('div', { class: 'campo' }, h('label', null, 'Botões de −'), h('input', {
          type: 'text', value: (m.menos || []).join('; ').replace(/\./g, ','), placeholder: 'vazio = o 1º botão de +',
          onInput: (e) => (m.menos = e.target.value.split(';').map((x) => numeroLivre(x)).filter((x) => x > 0)),
        })),
        !soma && h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!m.limite, onChange: (e) => (m.limite = e.target.checked) }), 'a meta é um teto (no máximo — ex.: calorias)'),
        !soma && h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!m.digitar, onChange: (e) => (m.digitar = e.target.checked) }), 'digitar o total do dia (sem botões)'),
        h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!m.decimal, onChange: (e) => (m.decimal = e.target.checked) }), 'aceita decimais'),
        !soma && h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!m.cronometro, onChange: (e) => (m.cronometro = e.target.checked) }), 'cronômetro (unidade min)')));
    mostrarSozinhas();
    return h('div', { class: 'bloco' },
      h('h4', null, 'Métricas'),
      h('p', { class: 'ajuda' }, 'Uma métrica basta. Use duas quando valer uma OU outra (ex.: ler 2 páginas ou ouvir 10 min de audiobook), ou quando elas somarem para uma meta só (ex.: passos + andares de escada = calorias de cardio). Separe os botões de + e de − com ponto e vírgula (se o − ficar vazio, ele usa o 1º valor do +).'),
      w.metricas.length > 1 && h('div', { class: 'campo' }, h('label', null, 'Como combinar'),
        h('select', { onChange: (e) => { w.combinar = e.target.value; desenhar(); } },
          h('option', { value: 'max', selected: w.combinar !== 'media' && w.combinar !== 'soma' }, 'Basta uma bater a meta'),
          h('option', { value: 'media', selected: w.combinar === 'media' }, 'Média das métricas'),
          h('option', { value: 'soma', selected: w.combinar === 'soma' }, 'Somam para uma meta única (cada uma vale um tanto)'))),
      soma && h('div', { class: 'metrica total' },
        h('div', { class: 'campo' }, h('label', null, 'Meta única por dia'), h('input', { type: 'text', inputmode: 'decimal', value: String(w.total.meta ?? '').replace('.', ','), placeholder: 'ex.: 500', onInput: (e) => { w.total.meta = numeroLivre(e.target.value); mostrarSozinhas(); } })),
        h('div', { class: 'campo' }, h('label', null, 'Unidade da meta'), h('input', { type: 'text', value: w.total.unidade, placeholder: 'ex.: kcal, pontos', onInput: (e) => (w.total.unidade = e.target.value.trim()), onChange: desenhar })),
        sozinha),
      metricas,
      h('div', null, h('button', { class: 'btn-texto', onClick: () => { w.metricas.push({ nome: '', meta: 1, unidade: '', passos: [1] }); desenhar(); } }, svg(ICONES.mais), 'métrica alternativa')));
  }
  if (w.tipo === 'checklist') {
    return h('div', { class: 'bloco' },
      h('h4', null, 'Partes do hábito'),
      h('p', { class: 'ajuda' }, 'Cada parte marcada deixa o quadradinho do dia mais colorido. Todas marcadas = 100%.'),
      // partes que já saíram (`ate`) ficam guardadas para o histórico, mas não aparecem aqui
      w.itens.filter((it) => !it.ate).map((it, i, atuais) => h('div', { class: 'item-linha' },
        h('input', { class: 'entrada', type: 'text', value: it.nome, placeholder: `Parte ${i + 1}`, onInput: (e) => (it.nome = e.target.value) }),
        h('button', { class: 'mini-btn', 'aria-label': 'Remover', disabled: atuais.length <= 1, onClick: () => { removerParte(w, it); desenhar(); } }, svg(ICONES.x)))),
      h('div', null, h('button', { class: 'btn-texto', onClick: () => { w.itens.push(w.criadoEm ? { nome: '', desde: hojeISO() } : { nome: '' }); desenhar(); } }, svg(ICONES.mais), 'parte')));
  }
  if (w.tipo === 'simnao') {
    return h('div', { class: 'bloco' },
      h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!w.permiteDescanso, onChange: (e) => (w.permiteDescanso = e.target.checked) }), 'Permitir dia de descanso (não quebra a ofensiva)'),
      h('div', { class: 'campo' }, h('label', null, 'Etiquetas opcionais (separe por vírgula)'),
        h('input', { type: 'text', value: (w.tags || []).join(', '), placeholder: 'ex.: Push, Pull, Legs', onInput: (e) => (w.tags = e.target.value.split(',').map((x) => x.trim()).filter(Boolean)) })),
      h('p', { class: 'ajuda' }, 'Etiquetas servem para anotar o que foi feito (ex.: o treino do dia).'));
  }
  return h('div', { class: 'bloco' },
    h('h4', null, 'Níveis'),
    h('p', { class: 'ajuda' }, 'Do menor para o maior. O último normalmente vale 100%.'),
    w.niveis.map((n, i) => h('div', { class: 'linha' },
      h('input', { class: 'entrada cresce', type: 'text', value: n.nome, placeholder: `Nível ${i + 1}`, onInput: (e) => (n.nome = e.target.value) }),
      h('select', { class: 'entrada', onChange: (e) => (n.valor = Number(e.target.value)) },
        [0.25, 0.5, 0.75, 1].map((v) => h('option', { value: String(v), selected: n.valor === v }, `${v * 100}%`))),
      h('button', { class: 'mini-btn', 'aria-label': 'Remover', disabled: w.niveis.length <= 1, onClick: () => { w.niveis.splice(i, 1); desenhar(); } }, svg(ICONES.x)))),
    h('div', null, h('button', { class: 'btn-texto', onClick: () => { w.niveis.push({ nome: '', valor: 1 }); desenhar(); } }, svg(ICONES.mais), 'nível')),
    h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: !!w.nota, onChange: (e) => (w.nota = e.target.checked) }), 'Campo de anotação ("o que você fez?")'));
}

/**
 * Tirar uma parte de um hábito que já existia não apaga: ela sai a partir de hoje (`ate`),
 * e os dias passados continuam contando com ela. Parte nova (sem id ou que entrou hoje) sai de vez.
 */
function removerParte(w, it) {
  const hoje = hojeISO();
  if (!it.id || !w.criadoEm || w.criadoEm >= hoje || it.desde === hoje) w.itens.splice(w.itens.indexOf(it), 1);
  else it.ate = hoje;
}

function validar(w) {
  if (!w.nome?.trim()) return 'Dê um nome ao hábito.';
  if (w.tipo === 'numero') {
    if (!w.metricas.length) return 'Adicione ao menos uma métrica.';
    if (w.combinar === 'soma' && w.metricas.length > 1) {
      if (!(w.total?.meta > 0)) return 'Diga qual é a meta única do dia.';
      for (const m of w.metricas) if (!(m.vale > 0)) return 'Diga quanto vale cada unidade de cada métrica.';
    } else for (const m of w.metricas) if (!(m.meta > 0)) return 'Toda métrica precisa de uma meta maior que zero.';
  }
  if (w.tipo === 'checklist' && !w.itens.some((i) => !i.ate && i.nome.trim())) return 'Dê nome a pelo menos uma parte.';
  if (w.tipo === 'niveis' && !w.niveis.some((n) => n.nome.trim())) return 'Dê nome a pelo menos um nível.';
  return null;
}
function limpar(w) {
  w.nome = w.nome.trim();
  w.emoji = (w.emoji || '⭐').trim() || '⭐';
  if (w.tipo === 'numero') {
    w.metricas.forEach((m, i) => {
      m.id ||= 'm' + uid();
      m.nome = (m.nome || '').trim() || (w.metricas.length > 1 ? `Métrica ${i + 1}` : w.nome);
      if (!m.passos?.length) m.passos = [m.decimal ? 0.5 : 1];
    });
    w.combinar ||= 'max';
    if (w.combinar === 'soma' && w.metricas.length < 2) w.combinar = 'max';
    if (w.combinar === 'soma') {
      w.total = { meta: Number(w.total.meta), unidade: (w.total.unidade || '').trim() };
      // "meta" de cada métrica = quanto dela, sozinha, bate a meta única (usado onde só existe meta por métrica)
      for (const m of w.metricas) { m.meta = Math.ceil(w.total.meta / m.vale); delete m.limite; delete m.digitar; delete m.cronometro; }
    } else {
      delete w.total;
      for (const m of w.metricas) delete m.vale;
    }
  }
  if (w.tipo === 'checklist') w.itens = w.itens.filter((i) => i.nome.trim()).map((i) => ({ ...i, nome: i.nome.trim(), id: i.id || 'i' + uid() }));
  if (w.tipo === 'niveis') w.niveis = w.niveis.filter((n) => n.nome.trim()).map((n) => ({ ...n, nome: n.nome.trim() }));
}

// =====================================================================
// novo hábito: sugestões ou do zero
// =====================================================================
export function abrirNovoHabito() {
  const usados = new Set(S.estado.habitos.filter((x) => !x.arquivado).map((x) => x.nome.toLowerCase()));
  const adicionar = (modelo, novo) => abrirEditor(modelo, {
    novo,
    aoSalvar: (w) => {
      mudar((e) => e.habitos.push(instanciar(w, hojeISO())));
      avisar(`${w.emoji} ${w.nome} criado!`);
    },
  });
  const grade = h('div', { class: 'sugestoes' },
    SUGESTOES.map((s) => h('button', {
      class: 'sug', style: { '--c': s.cor, opacity: usados.has(s.nome.toLowerCase()) ? '.45' : null },
      onClick: () => { modal.fechar(); adicionar(s, false); },
    }, h('span', { class: 'em' }, s.emoji), h('b', null, s.nome), h('span', { class: 'ds' }, s.descricao), h('span', { class: 'mt' }, descricaoMeta(s)))),
    h('button', { class: 'sug novo', onClick: () => { modal.fechar(); adicionar(modeloVazio('numero'), true); } },
      h('span', { class: 'em' }, '✨'), h('b', null, 'Criar do zero'), h('span', { class: 'ds' }, 'Escolha o tipo e as metas')));
  const modal = abrirModal('Novo hábito', [h('p', { class: 'ajuda' }, 'Comece de uma sugestão (dá pra ajustar tudo) ou crie do zero.'), grade], { largo: true });
}

// =====================================================================
// ajustes
// =====================================================================
/** Dieta nos Ajustes: o corpo (pro gasto) e as metas — déficit (acende a ofensiva), calorias e macros. */
function blocoDieta(e, fecharAjustes, redesenhar) {
  const c = e.nutricao?.corpo ?? {};
  const m = { ...METAS_PADRAO, ...(e.nutricao?.metas ?? {}) };
  // a meta de déficit direto aqui: digita e salva (as calorias pra comer acompanham)
  const salvarDeficit = (ev) => {
    ev.preventDefault();
    const n = numeroLivre(ev.target.elements.deficit.value);
    const r = n == null ? null : definirMetaDeDeficit(n);
    if (!r) return avisar('Meta de déficit entre 0 e 2.000 kcal por dia');
    avisar(`Meta de déficit: −${fmt(r.deficit, 0)} kcal/dia${r.kcal ? ` · comer ≈ ${fmt(r.kcal, 0)} kcal` : ''}`);
    redesenhar?.();
  };
  const corpoTxt = c.pesoKg ? `${fmt(c.pesoKg)} kg · ${c.alturaCm} cm · ${c.sexo === 'f' ? 'feminino' : 'masculino'} · fator ${fmt(fatorDeAtividade(c), 2)}` : 'não preenchido (sem ele não dá pra saber o gasto nem o déficit)';
  return h('div', { class: 'bloco' },
    h('h4', null, 'Dieta'),
    h('form', { class: 'linha aj-deficit', onSubmit: salvarDeficit },
      h('label', { for: 'aj-deficit' }, 'Meta de déficit'),
      h('span', { class: 'aj-deficit-campo' }, '−', h('input', { id: 'aj-deficit', name: 'deficit', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: fmt(metaDeDeficit(e), 0).replace(/\./g, '') }), 'kcal/dia'),
      h('button', { class: 'btn-primario', type: 'submit' }, 'Salvar meta')),
    h('p', { class: 'ajuda' }, `Comer ≈ ${fmt(m.kcal, 0)} kcal · proteína ${fmt(m.p, 0)} g, carbo ${fmt(m.c, 0)} g, gordura ${fmt(m.g, 0)} g. Ao salvar o déficit, as calorias pra comer acompanham (gasto do dia − déficit). 500 kcal/dia ≈ 0,45 kg de gordura por semana.`),
    h('p', { class: 'ajuda' }, `Corpo: ${corpoTxt}. A ofensiva da Dieta acende pelo déficit do dia (gasto = basal × fator da semana de treinos + passos e escadas).`),
    h('div', { class: 'linha' },
      h('button', { class: 'btn-secundario', onClick: () => { fecharAjustes(); abrirMetas(); } }, 'Metas (déficit, calorias, macros)'),
      h('button', { class: 'btn-secundario', onClick: () => { fecharAjustes(); abrirCorpo(); } }, 'Corpo')));
}

export function abrirAjustes() {
  const corpo = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } });
  let modal;

  const desenhar = () => {
    const e = S.estado;
    const ativosL = e.habitos.filter((x) => !x.arquivado);
    const arquivados = e.habitos.filter((x) => x.arquivado);

    const mover = (id, delta) => mudar((st) => {
      const vis = st.habitos.filter((x) => !x.arquivado);
      const i = vis.findIndex((x) => x.id === id), j = i + delta;
      if (j < 0 || j >= vis.length) return;
      [vis[i], vis[j]] = [vis[j], vis[i]];
      st.habitos = [...vis, ...st.habitos.filter((x) => x.arquivado)];
    });

    const itemHab = (x, arquivado) => h('div', { class: 'lista-hab-item' },
      h('span', { class: 'em' }, x.emoji),
      h('div', { class: 'nm' }, x.nome, h('small', null, descricaoMeta(x))),
      !arquivado && h('button', { class: 'mini-btn', 'aria-label': 'Subir', onClick: () => { mover(x.id, -1); desenhar(); } }, svg(ICONES.cima)),
      !arquivado && h('button', { class: 'mini-btn', 'aria-label': 'Descer', onClick: () => { mover(x.id, 1); desenhar(); } }, svg(ICONES.baixo)),
      !arquivado && h('button', {
        class: 'mini-btn', 'aria-label': 'Editar',
        onClick: () => abrirEditor(x, { aoSalvar: (w) => { mudar((st) => { const i = st.habitos.findIndex((y) => y.id === x.id); st.habitos[i] = w; }); desenhar(); } }),
      }, svg(ICONES.editar)),
      h('button', {
        class: 'btn-texto', onClick: () => { mudar((st) => { st.habitos.find((y) => y.id === x.id).arquivado = !arquivado; }); desenhar(); },
        title: arquivado ? 'Voltar a mostrar' : 'Esconde o hábito, mas guarda o histórico',
      }, arquivado ? 'restaurar' : 'arquivar'),
      arquivado && botaoConfirmar('excluir', 'certeza?', () => {
        mudar((st) => {
          st.habitos = st.habitos.filter((y) => y.id !== x.id);
          for (const d of Object.keys(st.dias)) { delete st.dias[d][x.id]; if (!Object.keys(st.dias[d]).length) delete st.dias[d]; }
        }, { forcar: true });
        desenhar();
      }, 'btn-texto btn-perigo'));

    const chave = h('input', { type: 'password', placeholder: 'sk-ant-…', autocomplete: 'off', class: 'entrada cresce' });
    const salvarChave = async (valor) => {
      try {
        const r = await fetch('/api/chave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave: valor }) });
        const j = await r.json();
        S.claude.configurada = j.configurada;
        avisar(valor ? 'Chave salva. O Claudinho agora fala de verdade!' : 'Chave removida do app.');
        desenhar();
      } catch { avisar('Não consegui salvar a chave.'); }
    };

    const limiarAtual = Math.round((e.perfil.limiar ?? 0.7) * 100);
    const rotLimiar = h('b', null, `${limiarAtual}%`);

    corpo.replaceChildren(
      NUVEM && blocoConta(S.conta),
      NUVEM && blocoChavePc(),
      h('div', { class: 'bloco' },
        h('h4', null, 'Você'),
        h('div', { class: 'campo' }, h('label', null, 'Como o Claudinho te chama'),
          h('input', { type: 'text', value: e.perfil.nome, maxlength: '30', placeholder: 'seu nome ou apelido', onChange: (ev) => mudar((st) => (st.perfil.nome = ev.target.value.trim())) })),
        h('div', { class: 'campo' }, h('label', null, 'Data de nascimento (para o horóscopo chinês)'),
          h('input', { type: 'date', class: 'entrada', value: e.perfil.nascimento || '', max: hojeISO(), min: '1900-01-01', onChange: (ev) => mudar((st) => (st.perfil.nascimento = ev.target.value || '')) })),
        h('p', { class: 'ajuda' }, 'O signo chinês vira no 立春 (~4 de fevereiro), como na astrologia BaZi. Deixe em branco para esconder a leitura.')),

      h('div', { class: 'bloco' },
        h('h4', null, 'Ofensiva geral'),
        h('div', { class: 'campo' }, h('label', null, 'Quanto do dia precisa estar feito para manter a chama: ', rotLimiar),
          h('input', {
            type: 'range', min: '30', max: '100', step: '5', value: String(limiarAtual), style: { accentColor: 'var(--fogo)' },
            onInput: (ev) => (rotLimiar.textContent = `${ev.target.value}%`),
            onChange: (ev) => mudar((st) => (st.perfil.limiar = Number(ev.target.value) / 100)),
          })),
        h('p', { class: 'ajuda' }, 'A média é de todos os hábitos do dia. Cada hábito também tem a própria ofensiva, que conta só os dias em que bateu 100% (ou descanso).'),
        h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: e.perfil.som !== false, onChange: (ev) => mudar((st) => (st.perfil.som = ev.target.checked)) }), 'Sons de comemoração')),

      blocoDieta(e, () => modal.fechar(), () => desenhar()),

      h('div', { class: 'bloco' },
        h('div', { class: 'linha' }, h('h4', { class: 'cresce' }, 'Hábitos'), h('button', { class: 'btn-primario', onClick: () => { modal.fechar(); abrirNovoHabito(); } }, svg(ICONES.mais), 'Novo hábito')),
        ativosL.length ? h('div', { class: 'lista-hab' }, ativosL.map((x) => itemHab(x, false))) : h('p', { class: 'ajuda' }, 'Nenhum hábito ativo.'),
        arquivados.length ? [h('span', { class: 'rotulo' }, 'Arquivados'), h('div', { class: 'lista-hab' }, arquivados.map((x) => itemHab(x, true)))] : null),

      h('div', { class: 'bloco' },
        h('div', { class: 'linha' }, h('h4', { class: 'cresce' }, 'Claudinho (Claude API)'),
          h('span', { class: `status-chave ${S.claude.configurada ? 'ok' : 'nao'}` }, S.claude.configurada ? '● chave configurada' : '○ modo offline')),
        h('label', { class: 'alternar' }, h('input', { type: 'checkbox', checked: e.perfil.claudinho !== false, onChange: (ev) => mudar((st) => (st.perfil.claudinho = ev.target.checked)) }), 'Mostrar o Claudinho flutuando'),
        !NUVEM && h('div', { class: 'linha' }, chave, h('button', { class: 'btn-secundario', onClick: () => chave.value.trim() && salvarChave(chave.value.trim()) }, 'Salvar chave')),
        !NUVEM && S.claude.configurada && h('div', null, botaoConfirmar('remover chave salva no app', 'clique de novo para remover', () => salvarChave(''), 'btn-texto btn-perigo')),
        NUVEM ? h('p', { class: 'ajuda' }, S.claude.configurada
          ? `Na sua conta o Claudinho usa a Claude de verdade (${S.claude.modelo}): lê o seu dia, fala coisas específicas e escreve o horóscopo.`
          : 'Na versão online o Claudinho usa frases prontas. Com a chave da Claude, ele lê o seu dia no app do PC (npm start).') : h('p', { class: 'ajuda' }, `A chave fica só neste computador (dados/segredos.json ou .env) e as chamadas saem do servidor local. Modelo: ${S.claude.modelo || 'claude-opus-5-5'}. Sem chave, o Claudinho usa frases prontas.`)),

      (() => {
        const c = copiaRecuperavel();
        if (!c?.estado) return null;
        const q = new Date(c.quando);
        return h('div', { class: 'bloco', style: { borderColor: 'rgba(255, 154, 60, .5)' } },
          h('h4', null, 'Recuperar alterações'),
          h('p', { class: 'ajuda' }, `Tem uma versão guardada no navegador de ${q.toLocaleString('pt-BR')} (${c.motivo || 'não salva'}): ${c.estado.habitos?.length || 0} hábitos, ${Object.keys(c.estado.dias || {}).length} dias registrados, ${c.estado.materias?.length || 0} matérias. Restaurar troca os dados atuais por ela (os atuais ficam no backup de proteção do servidor).`),
          h('div', { class: 'linha' },
            botaoConfirmar('restaurar esta versão', 'clique de novo para restaurar', () => { restaurarRecuperavel(); desenhar(); }, 'btn-secundario'),
            botaoConfirmar('descartar', 'descartar mesmo?', () => { descartarRecuperavel(); desenhar(); }, 'btn-texto btn-perigo')));
      })(),

      h('div', { class: 'bloco' },
        h('h4', null, 'Backup'),
        h('div', { class: 'linha' },
          h('button', { class: 'btn-secundario', onClick: exportar }, 'Exportar JSON'),
          h('label', { class: 'btn-secundario', style: { cursor: 'pointer' } }, 'Importar JSON',
            h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onChange: importar }))),
        h('p', { class: 'ajuda' }, 'O servidor também guarda uma cópia por dia em dados/backups (últimos 21 dias).'),
        h('div', null, botaoConfirmar('refazer o onboarding', 'clique de novo (seus dados ficam)', () => {
          modal.fechar();
          mudar((st) => (st.onboardingFeito = false));
          import('./onboarding.js').then((m) => m.abrirOnboarding());
        }, 'btn-texto'))));
  };
  desenhar();
  modal = abrirModal('Ajustes', corpo, { largo: true });
}

function exportar() {
  const blob = new Blob([JSON.stringify(S.estado, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ofensiva-backup-${hojeISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function importar(ev) {
  const arq = ev.target.files?.[0];
  if (!arq) return;
  try {
    const dados = JSON.parse(await arq.text());
    if (!Array.isArray(dados.habitos) || typeof dados.dias !== 'object') throw new Error();
    mudar((st) => Object.assign(st, normalizar(dados)), { forcar: true });
    avisar('Backup importado!');
    render();
  } catch {
    avisar('Esse arquivo não parece um backup da Ofensiva.');
  }
}
