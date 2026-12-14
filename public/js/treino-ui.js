// Aba "Treino": as rotinas importadas do Hevy, o plano da semana (qual rotina em
// cada dia), o treino do dia aberto com os exercícios pra ir marcando e o
// "Concluir treino", que marca o hábito da academia (com a rotina como tag).
// GymRats não tem API pública: a ponte é o check-in pronto (imagem + texto) pra
// postar lá pelo compartilhar do celular.
import { h, ICONES, somaDias, dataMedia, fmt, diaSemana, inicioSemana, LETRAS_SEMANA } from './util.js';
import { S, mudar, abrirModal, avisar } from './store.js';
import { apiFetch, chaveLocal } from './nuvem.js';
import {
  treinosDoCsv, rotinasDosTreinos, rotinaDaApi, treinoDaApi, importarTreinos, treinoDoDia, resumoSeries, volume, totalSeries,
} from './treino.js';
import { habitosDaDieta } from './nutri.js';

const NOMES_DIA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const chaveHevy = () => chaveLocal('ofensiva:hevy-chave'); // a chave da API do Hevy fica só neste aparelho (e por conta)
const V = { aberto: null }; // id da rotina aberta na lista (detalhes)

const kgTxt = (kg) => `${fmt(kg, 1)} kg`;
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

// ---------------------------------------------------------------------
// importar do Hevy
// ---------------------------------------------------------------------

/** CSV da exportação do Hevy (Perfil → ⚙ → Exportar e importar dados → Exportar treinos). */
async function importarCsv(arquivo) {
  if (!arquivo) return;
  if (arquivo.size > 15 * 1024 * 1024) return avisar('Arquivo grande demais (máx. 15 MB)');
  let treinos;
  try {
    treinos = treinosDoCsv(await arquivo.text());
  } catch (err) {
    return avisar(err.message || 'Não consegui ler esse CSV');
  }
  if (!treinos.length) return avisar('Nenhum treino nesse arquivo');
  const rotinas = rotinasDosTreinos(treinos);
  let r;
  mudar((e) => { r = importarTreinos(e, { treinos, rotinas }); });
  avisar(`🏋️ ${treinos.length} treinos lidos (${r?.novosTreinos ?? 0} novos) · ${rotinas.length} rotinas`, 5000);
}

/** API do Hevy (precisa do Hevy Pro): a chave vai só no cabeçalho, o servidor não guarda. */
async function importarApi(chave) {
  const r = await apiFetch('/api/hevy', { method: 'POST', headers: { 'x-hevy-chave': chave } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `O Hevy respondeu ${r.status}`);
  const rotinas = (j.rotinas ?? []).map(rotinaDaApi);
  const treinos = (j.treinos ?? []).map((w) => treinoDaApi(w, fuso())).filter(Boolean);
  let res;
  mudar((e) => { res = importarTreinos(e, { treinos, rotinas }); });
  return { rotinas: rotinas.length, treinos: treinos.length, novos: res?.novosTreinos ?? 0 };
}

// ---------------------------------------------------------------------
// o dia aberto
// ---------------------------------------------------------------------
const tdDe = (e) => (e.treino.dias[S.dia] ??= {});
const limparTd = (e) => { const td = e.treino.dias[S.dia]; if (td && !Object.keys(td).length) delete e.treino.dias[S.dia]; };

/** Escolhe a rotina do dia (null = volta pro plano da semana). */
function escolherRotina(id) {
  mudar((e) => {
    const td = tdDe(e);
    if (td.rotinaId === id) return;
    const r = e.treino.rotinas.find((x) => x.id === id);
    if (id && r) Object.assign(td, { rotinaId: id, titulo: r.titulo, feitos: {} });
    else { delete td.rotinaId; delete td.titulo; td.feitos = {}; }
    if (!Object.keys(td.feitos ?? {}).length) delete td.feitos;
    limparTd(e);
  });
}

/** Marca/desmarca um exercício do treino do dia. */
function alternarExercicio(rotina, i) {
  mudar((e) => {
    const td = tdDe(e);
    if (!td.rotinaId) Object.assign(td, { rotinaId: rotina.id, titulo: rotina.titulo }); // fixa a rotina do plano no dia
    td.feitos = { ...(td.feitos ?? {}) };
    if (td.feitos[i]) delete td.feitos[i];
    else td.feitos[i] = true;
  });
}

/**
 * Concluir: grava minutos (e kcal, se informadas), e marca o hábito da academia como feito
 * com a rotina como tag (a tag entra na lista do hábito se ainda não estiver lá).
 */
function concluir(rotina, minutos) {
  mudar((e) => {
    const td = tdDe(e);
    Object.assign(td, { rotinaId: rotina.id, titulo: rotina.titulo, concluido: true, minutos: minutos > 0 ? Math.round(minutos) : td.minutos ?? 60 });
    const hab = habitosDaDieta(e).treino;
    if (hab) {
      const tag = rotina.titulo.slice(0, 24);
      hab.tags = Array.isArray(hab.tags) ? hab.tags : [];
      if (!hab.tags.includes(tag) && hab.tags.length < 12) hab.tags.push(tag);
      const d = (e.dias[S.dia] ??= {});
      d[hab.id] = { ...(d[hab.id] ?? {}), feito: true, descanso: false, tag: hab.tags.includes(tag) ? tag : d[hab.id]?.tag ?? '' };
    }
  });
}

function desfazerConcluido() {
  mudar((e) => {
    const td = tdDe(e);
    delete td.concluido;
    const hab = habitosDaDieta(e).treino;
    if (hab && e.dias[S.dia]?.[hab.id]) e.dias[S.dia][hab.id] = { ...e.dias[S.dia][hab.id], feito: false, tag: '' };
    limparTd(e);
  });
}

/** Plano da semana: qual rotina em cada dia (0 = segunda). */
function planejar(dow, valor) {
  mudar((e) => {
    if (valor) e.treino.plano[dow] = valor;
    else delete e.treino.plano[dow];
  });
}

// ---------------------------------------------------------------------
// cartões
// ---------------------------------------------------------------------

/** O treino do dia: rotina escolhida (ou do plano), os exercícios pra marcar e o concluir. */
function cartaoDoDia(e) {
  const { rotina, td, doPlano, descanso } = treinoDoDia(e, S.dia);
  const rotinas = e.treino.rotinas;
  const passado = S.dia !== S.hoje;
  const seletor = h('select', {
    class: 'tr-sel', 'aria-label': 'Treino do dia',
    onChange: (ev) => escolherRotina(ev.target.value || null),
  },
    h('option', { value: '', selected: !td?.rotinaId }, doPlano ? `Do plano: ${rotina.titulo}` : descanso ? 'Descanso (do plano)' : 'Escolha o treino…'),
    rotinas.map((r) => h('option', { value: r.id, selected: td?.rotinaId === r.id }, r.titulo)));

  if (!rotinas.length) {
    return h('div', { class: 'card tr-dia vazio' },
      h('h3', null, passado ? `Treino de ${dataMedia(S.dia)}` : 'Treino de hoje'),
      h('p', null, 'Importe suas rotinas do Hevy pra escolher o treino do dia e ir marcando os exercícios.'),
      h('button', { class: 'btn-primario', onClick: abrirImportar }, 'Importar do Hevy'));
  }
  const feitos = td?.feitos ?? {};
  const qtd = rotina ? rotina.exercicios.filter((_, i) => feitos[i]).length : 0;
  const total = rotina?.exercicios.length ?? 0;
  const concluido = !!td?.concluido;
  let minutos = td?.minutos ?? 60;
  return h('div', { class: `card tr-dia ${concluido ? 'concluido' : ''}` },
    h('div', { class: 'tr-dia-cab' },
      h('div', null,
        h('div', { class: 'rotulo' }, passado ? dataMedia(S.dia) : 'Treino de hoje'),
        h('h3', { class: 'tr-dia-tit' }, rotina ? rotina.titulo : descanso ? '😴 Descanso' : 'Nenhum treino escolhido')),
      seletor),
    rotina ? h('div', { class: 'tr-prog' },
      h('div', { class: 'tr-prog-barra' }, h('i', { style: { width: `${total ? (qtd / total) * 100 : 0}%` } })),
      h('span', null, `${qtd}/${total} exercícios · ${totalSeries(rotina.exercicios)} séries`)) : null,
    rotina ? h('ol', { class: 'tr-exs' }, rotina.exercicios.map((ex, i) => h('li', null,
      h('button', { class: `tr-ex ${feitos[i] ? 'on' : ''}`, 'aria-pressed': String(!!feitos[i]), onClick: () => alternarExercicio(rotina, i) },
        h('span', { class: 'tr-ex-check', html: feitos[i] ? ICONES.check : '' }),
        h('span', { class: 'tr-ex-txt' }, h('b', null, ex.titulo), h('small', null, resumoSeries(ex))))))) : null,
    rotina ? (concluido
      ? h('div', { class: 'tr-feito' },
          h('span', null, `✅ Treino concluído · ${td.minutos ?? 60} min`),
          h('button', { class: 'btn-texto', onClick: desfazerConcluido }, 'desfazer'),
          h('button', { class: 'btn-secundario', onClick: () => compartilharGymRats(e, rotina, td) }, 'Check-in pro GymRats'))
      : h('div', { class: 'tr-concluir' },
          h('label', { class: 'tr-min' }, h('input', { type: 'number', min: '5', max: '300', step: '5', value: String(minutos), 'aria-label': 'minutos de treino', 'data-campo': 'tr-min', onInput: (ev) => (minutos = Number(ev.target.value)) }), ' min'),
          h('button', { class: 'btn-primario', onClick: () => { concluir(rotina, minutos); avisar(`💪 ${rotina.titulo} concluído!`); } }, 'Concluir treino'))) : null);
}

/** O plano da semana: em cada dia, uma rotina, descanso ou nada. */
function cartaoPlano(e) {
  const rotinas = e.treino.rotinas;
  if (!rotinas.length) return null;
  const hojeDow = diaSemana(S.hoje);
  const seg = inicioSemana(S.hoje);
  return h('div', { class: 'card tr-plano' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Plano da semana'), h('span', { class: 'ajuda' }, 'o dia sem escolha usa o plano')),
    h('div', { class: 'tr-plano-grade' }, NOMES_DIA.map((nome, dow) => {
      const v = e.treino.plano[dow] ?? '';
      const d = somaDias(seg, dow);
      const feito = e.treino.dias[d]?.concluido;
      return h('label', { class: `tr-plano-dia ${dow === hojeDow ? 'hoje' : ''} ${feito ? 'feito' : ''}` },
        h('span', { class: 'tr-plano-nome' }, h('b', null, LETRAS_SEMANA[dow]), h('span', null, nome), feito ? ' ✓' : ''),
        h('select', { 'aria-label': `Treino de ${nome}`, onChange: (ev) => planejar(dow, ev.target.value || null) },
          h('option', { value: '', selected: !v }, '—'),
          h('option', { value: 'descanso', selected: v === 'descanso' }, '😴 Descanso'),
          rotinas.map((r) => h('option', { value: r.id, selected: v === r.id }, r.titulo))));
    })));
}

/** As rotinas importadas (toque pra ver os exercícios) e o botão de importar. */
function cartaoRotinas(e) {
  const rotinas = e.treino.rotinas;
  const quando = e.treino.importadoEm ? new Date(e.treino.importadoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : null;
  return h('div', { class: 'card tr-rotinas' },
    h('div', { class: 'dt-cab' },
      h('h3', null, `Rotinas${rotinas.length ? ` (${rotinas.length})` : ''}`),
      h('button', { class: 'btn-secundario', onClick: abrirImportar }, rotinas.length ? 'Atualizar do Hevy' : 'Importar do Hevy')),
    quando ? h('p', { class: 'ajuda' }, `Última importação: ${quando}`) : null,
    rotinas.length ? h('ul', { class: 'tr-lista' }, rotinas.map((r) => {
      const aberto = V.aberto === r.id;
      return h('li', { class: aberto ? 'aberto' : '' },
        h('button', { class: 'tr-rot', 'aria-expanded': String(aberto), onClick: () => { V.aberto = aberto ? null : r.id; renderTreino(); } },
          h('b', null, r.titulo),
          h('small', null, [`${r.exercicios.length} exercícios`, r.vezes ? `feita ${r.vezes}×` : null, r.ultima ? `última ${dataMedia(r.ultima)}` : null, r.fonte === 'api' ? 'rotina do Hevy' : null].filter(Boolean).join(' · '))),
        aberto ? h('ol', { class: 'tr-rot-exs' }, r.exercicios.map((ex) => h('li', null, h('span', null, ex.titulo), h('small', null, resumoSeries(ex))))) : null,
        aberto ? h('div', { class: 'tr-rot-acoes' },
          h('button', { class: 'btn-primario', onClick: () => { escolherRotina(r.id); avisar(`${r.titulo} é o treino de ${S.dia === S.hoje ? 'hoje' : dataMedia(S.dia)}`); } }, S.dia === S.hoje ? 'Treinar hoje' : 'Usar nesse dia'),
          h('button', { class: 'btn-texto btn-perigo', onClick: () => tirarRotina(r.id) }, 'tirar')) : null);
    })) : h('p', { class: 'ajuda' }, 'Nenhuma rotina ainda.'));
}

function tirarRotina(id) {
  mudar((e) => {
    e.treino.rotinas = e.treino.rotinas.filter((r) => r.id !== id);
    for (const k of Object.keys(e.treino.plano)) if (e.treino.plano[k] === id) delete e.treino.plano[k];
  });
  V.aberto = null;
}

/** Os últimos treinos feitos (do Hevy e os concluídos aqui), com volume. */
function cartaoHistorico(e) {
  const doHevy = e.treino.historico.map((x) => ({ dia: x.dia, titulo: x.titulo, min: x.duracaoMin, vol: volume(x.exercicios), series: totalSeries(x.exercicios), fonte: 'Hevy' }));
  const daqui = Object.entries(e.treino.dias).filter(([, td]) => td.concluido).map(([dia, td]) => ({ dia, titulo: td.titulo ?? 'Treino', min: td.minutos, vol: 0, series: 0, fonte: 'aqui' }));
  const vistos = new Set(doHevy.map((x) => `${x.dia}|${x.titulo}`));
  const lista = [...doHevy, ...daqui.filter((x) => !vistos.has(`${x.dia}|${x.titulo}`))].sort((a, b) => (a.dia < b.dia ? 1 : -1)).slice(0, 12);
  if (!lista.length) return null;
  const desde = somaDias(S.hoje, -6);
  const semana = lista.filter((x) => x.dia >= desde).length;
  return h('div', { class: 'card tr-hist' },
    h('div', { class: 'dt-cab' }, h('h3', null, 'Últimos treinos'), h('span', { class: 'dt-pilula' }, `${semana} nos últimos 7 dias`)),
    h('ul', { class: 'tr-hist-lista' }, lista.map((x) => h('li', null,
      h('span', { class: 'tr-hist-dia' }, dataMedia(x.dia)),
      h('b', null, x.titulo),
      h('small', null, [x.min ? `${x.min} min` : null, x.series ? `${x.series} séries` : null, x.vol ? `${fmt(x.vol, 0)} kg` : null, x.fonte === 'Hevy' ? 'Hevy' : null].filter(Boolean).join(' · '))))));
}

// ---------------------------------------------------------------------
// modal de importar
// ---------------------------------------------------------------------
function abrirImportar() {
  let chave = localStorage.getItem(chaveHevy()) ?? '';
  let lembrar = !!chave;
  let ocupado = false;
  const area = h('div', { class: 'tr-imp' });
  const desenhar = () => area.replaceChildren(
    h('section', { class: 'tr-imp-bloco' },
      h('h4', null, '1. Pelo arquivo (grátis)'),
      h('p', { class: 'ajuda' }, 'No Hevy: Perfil → ⚙ Configurações → Exportar e importar dados → Exportar treinos. Escolha o .csv aqui: as rotinas saem dos treinos que você já fez (cada título vira uma rotina).'),
      h('label', { class: 'btn-primario tr-arquivo' }, 'Escolher o CSV do Hevy',
        h('input', { type: 'file', accept: '.csv,text/csv', onChange: async (ev) => { const f = ev.target.files?.[0]; if (f) { modal.fechar(); await importarCsv(f); } } }))),
    h('section', { class: 'tr-imp-bloco' },
      h('h4', null, '2. Pela API (Hevy Pro)'),
      h('p', { class: 'ajuda' }, 'Traz as rotinas como estão no Hevy e os últimos treinos. Pegue a chave em hevy.com/settings?developer. Ela fica só neste aparelho (se marcar lembrar) e só passa pelo servidor na hora de buscar.'),
      h('div', { class: 'linha' },
        h('input', { type: 'password', class: 'cresce', value: chave, placeholder: 'chave da API do Hevy', autocomplete: 'off', 'aria-label': 'Chave da API do Hevy', onInput: (ev) => (chave = ev.target.value.trim()) }),
        h('button', { class: 'btn-primario', disabled: ocupado, onClick: async () => {
          if (!/^[\w-]{10,80}$/.test(chave)) return avisar('Essa chave não parece do Hevy');
          ocupado = true; desenhar();
          try {
            const r = await importarApi(chave);
            if (lembrar) localStorage.setItem(chaveHevy(), chave); else localStorage.removeItem(chaveHevy());
            modal.fechar();
            avisar(`🏋️ ${r.rotinas} rotinas e ${r.treinos} treinos do Hevy (${r.novos} novos)`, 5000);
          } catch (err) {
            avisar(err.message);
          } finally { ocupado = false; if (area.isConnected) desenhar(); }
        } }, ocupado ? 'Buscando…' : 'Buscar')),
      h('label', { class: 'tr-lembrar' }, h('input', { type: 'checkbox', checked: lembrar, onChange: (ev) => (lembrar = ev.target.checked) }), ' lembrar a chave neste aparelho')),
    h('section', { class: 'tr-imp-bloco gymrats' },
      h('h4', null, 'E o GymRats?'),
      h('p', { class: 'ajuda' }, 'O GymRats não tem API aberta, então não dá pra puxar nem mandar dados direto. A ponte: ao concluir um treino aqui, o botão "Check-in pro GymRats" monta a imagem e o texto do treino e abre o compartilhar do celular — é só escolher o GymRats (ou salvar a imagem e postar no check-in).')));
  desenhar();
  const modal = abrirModal('Importar do Hevy', area, { largo: true });
}
