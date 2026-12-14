// Aba "Treino": as rotinas importadas do Hevy, o plano da semana (qual rotina em
// cada dia), o treino do dia aberto com os exercícios pra ir marcando e o
// "Concluir treino", que marca o hábito da academia (com a rotina como tag).
// GymRats não tem API pública: a ponte é o check-in pronto (imagem + texto) pra
// postar lá pelo compartilhar do celular.
import { h, ICONES, somaDias, dataMedia, fmt, diaSemana, inicioSemana, LETRAS_SEMANA, manterCampos } from './util.js';
import { S, mudar, abrirModal, avisar, cartaoHabito } from './store.js';
import { apiFetch, chaveLocal } from './nuvem.js';
import {
  treinosDoCsv, rotinasDosTreinos, rotinaDaApi, treinoDaApi, importarTreinos, treinoDoDia, resumoSeries, volume, totalSeries,
  rotinasDoTexto, chaveTitulo,
} from './treino.js';
import { habitosDaDieta, habitosDoTreino } from './nutri.js';
import { ofensivaHabito, recordeHabito } from './habitos.js';

const NOMES_DIA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const chaveHevy = () => chaveLocal('ofensiva:hevy-chave'); // a chave da API do Hevy fica só neste aparelho (e por conta)
const V = { aberto: null }; // id da rotina aberta na lista (detalhes)

const kgTxt = (kg) => `${fmt(kg, 1)} kg`;
const descansoTxt = (seg) => (seg >= 60 ? `${Math.floor(seg / 60)} min${seg % 60 ? ` ${seg % 60} s` : ''}` : `${seg} s`);
/** "6 × 8–10 · descanso 3 min" (o que vem do link do Hevy traz o descanso) */
const detalheEx = (ex) => [resumoSeries(ex), ex.descansoSeg ? `descanso ${descansoTxt(ex.descansoSeg)}` : null].filter(Boolean).join(' · ');
const notaEx = (ex) => (ex.nota ? h('em', { class: 'tr-nota' }, ex.nota) : null);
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

/**
 * O texto copiado da página de rotina do Hevy (o link de compartilhar, sem Pro).
 * Rotina com o mesmo nome de uma que já existe a substitui (mantém o id: o plano da semana continua apontando pra ela).
 */
function importarTexto(texto) {
  const rotinas = rotinasDoTexto(texto);
  if (!rotinas.length) return null;
  mudar((e) => {
    for (const r of rotinas) {
      const igual = e.treino.rotinas.find((x) => chaveTitulo(x.titulo) === chaveTitulo(r.titulo));
      if (igual) Object.assign(r, { id: igual.id, vezes: igual.vezes ?? 0, ultima: igual.ultima ?? null });
    }
    importarTreinos(e, { rotinas });
  });
  return rotinas;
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
/**
 * Marca o hábito da academia no dia aberto sem passar por uma rotina:
 * 'feito', 'descanso' (não quebra a ofensiva) ou null (desfaz).
 */
function marcarAcademia(estado) {
  mudar((e) => {
    const hab = habitosDaDieta(e).treino;
    if (!hab) return;
    const d = (e.dias[S.dia] ??= {});
    if (estado === 'feito') d[hab.id] = { ...(d[hab.id] ?? {}), feito: true, descanso: false };
    else if (estado === 'descanso') d[hab.id] = { feito: false, tag: '', descanso: true };
    else delete d[hab.id];
    if (!Object.keys(d).length) delete e.dias[S.dia];
  });
}

/**
 * O treino do dia, num cartão só: a rotina com os exercícios e o "Concluir treino", e também
 * o que era do cartão do hábito da academia (a ofensiva, marcar feito sem rotina e o descanso).
 */
function cartaoDoDia(e) {
  const { rotina, td, doPlano, descanso: descansoDoPlano } = treinoDoDia(e, S.dia);
  const rotinas = e.treino.rotinas;
  const passado = S.dia !== S.hoje;
  const hab = habitosDaDieta(e).treino; // o hábito da academia: é ele que guarda a ofensiva do treino
  const v = hab ? e.dias[S.dia]?.[hab.id] : null;
  const descansou = !!v?.descanso && !v?.feito;
  const concluido = !!td?.concluido;
  const feitoSemRotina = !!v?.feito && !concluido;
  const seq = hab ? ofensivaHabito(e, hab, S.hoje) : 0;
  const rec = hab ? recordeHabito(e, hab, S.hoje) : 0;

  const seletor = rotinas.length ? h('select', {
    class: 'tr-sel', 'aria-label': 'Treino do dia',
    onChange: (ev) => escolherRotina(ev.target.value || null),
  },
    h('option', { value: '', selected: !td?.rotinaId }, doPlano ? `Do plano: ${rotina.titulo}` : descansoDoPlano ? 'Descanso (do plano)' : 'Escolha o treino…'),
    rotinas.map((r) => h('option', { value: r.id, selected: td?.rotinaId === r.id }, r.titulo))) : null;

  const titulo = descansou ? '😴 Dia de descanso'
    : rotina ? rotina.titulo
      : feitoSemRotina ? '✅ Treino feito'
        : descansoDoPlano ? '😴 Descanso (do plano)'
          : rotinas.length ? 'Nenhum treino escolhido' : 'Treino';

  const feitos = td?.feitos ?? {};
  const qtd = rotina ? rotina.exercicios.filter((_, i) => feitos[i]).length : 0;
  const total = rotina?.exercicios.length ?? 0;
  let minutos = td?.minutos ?? rotina?.duracaoMin ?? 60; // a rotina do link do Hevy traz a duração estimada

  // o rodapé: concluir a rotina, ou marcar direto (feito / descanso), ou o que já foi marcado
  let rodape = null;
  if (descansou) {
    rodape = h('div', { class: 'tr-feito descanso' },
      h('span', null, 'Descanso marcado: a ofensiva do treino segue.'),
      h('button', { class: 'btn-texto', onClick: () => marcarAcademia(null) }, 'desfazer'));
  } else if (concluido) {
    rodape = h('div', { class: 'tr-feito' },
      h('span', null, `✅ Treino concluído · ${td.minutos ?? 60} min`),
      h('button', { class: 'btn-texto', onClick: desfazerConcluido }, 'desfazer'),
      rotina ? h('button', { class: 'btn-secundario', onClick: () => compartilharGymRats(e, rotina, td) }, 'Check-in pro GymRats') : null);
  } else if (rotina) {
    rodape = h('div', { class: 'tr-concluir' },
      hab ? h('button', { class: 'btn-texto', title: 'Dia de descanso não quebra a ofensiva', onClick: () => marcarAcademia('descanso') }, '😴 hoje é descanso') : null,
      h('label', { class: 'tr-min' }, h('input', { type: 'number', min: '5', max: '300', step: '5', value: String(minutos), 'aria-label': 'minutos de treino', 'data-campo': 'tr-min', onInput: (ev) => (minutos = Number(ev.target.value)) }), ' min'),
      h('button', { class: 'btn-primario', onClick: () => { concluir(rotina, minutos); avisar(`💪 ${rotina.titulo} concluído!`); } }, 'Concluir treino'));
  } else if (feitoSemRotina) {
    rodape = h('div', { class: 'tr-feito' },
      h('span', null, `✅ Feito${v.tag ? ` · ${v.tag}` : ''}`),
      h('button', { class: 'btn-texto', onClick: () => marcarAcademia(null) }, 'desfazer'));
  } else if (hab) {
    rodape = h('div', { class: 'tr-dia-acoes' },
      descansoDoPlano
        ? [h('button', { class: 'btn-primario', onClick: () => marcarAcademia('descanso') }, '😴 Confirmar descanso'),
          h('button', { class: 'btn-secundario', onClick: () => marcarAcademia('feito') }, 'Treinei mesmo assim')]
        : [h('button', { class: 'btn-primario', onClick: () => marcarAcademia('feito') }, 'Marcar como feito'),
          h('button', { class: 'btn-secundario', title: 'Dia de descanso não quebra a ofensiva', onClick: () => marcarAcademia('descanso') }, '😴 Descanso')]);
  }

  return h('div', { class: `card tr-dia ${concluido || feitoSemRotina ? 'concluido' : ''} ${descansou ? 'descanso' : ''}` },
    h('div', { class: 'tr-dia-cab' },
      h('div', null,
        h('div', { class: 'rotulo' }, passado ? dataMedia(S.dia) : 'Treino de hoje',
          hab ? h('span', { class: 'tr-seq', title: `Recorde: ${rec} ${rec === 1 ? 'dia' : 'dias'}` }, `🔥 ${seq} ${seq === 1 ? 'dia' : 'dias'}`) : null),
        h('h3', { class: 'tr-dia-tit' }, titulo)),
      descansou ? null : seletor),
    !rotinas.length ? h('p', { class: 'tr-dia-ajuda' }, 'Importe suas rotinas do Hevy pra escolher o treino do dia e ir marcando os exercícios — ou marque direto aqui.') : null,
    rotina && !descansou ? h('div', { class: 'tr-prog' },
      h('div', { class: 'tr-prog-barra' }, h('i', { style: { width: `${total ? (qtd / total) * 100 : 0}%` } })),
      h('span', null, `${qtd}/${total} exercícios · ${totalSeries(rotina.exercicios)} séries`)) : null,
    rotina && !descansou ? h('ol', { class: 'tr-exs' }, rotina.exercicios.map((ex, i) => h('li', null,
      h('button', { class: `tr-ex ${feitos[i] ? 'on' : ''}`, 'aria-pressed': String(!!feitos[i]), onClick: () => alternarExercicio(rotina, i) },
        h('span', { class: 'tr-ex-check', html: feitos[i] ? ICONES.check : '' }),
        h('span', { class: 'tr-ex-txt' }, h('b', null, ex.titulo), h('small', null, detalheEx(ex)), notaEx(ex)))))) : null,
    rodape,
    !rotinas.length ? h('button', { class: 'btn-secundario tr-importar', onClick: abrirImportar }, 'Importar do Hevy') : null);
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
  if (!rotinas.length) return null; // sem rotinas, o cartão do dia já chama pra importar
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
          h('small', null, [`${r.exercicios.length} exercícios`, r.vezes ? `feita ${r.vezes}×` : null, r.ultima ? `última ${dataMedia(r.ultima)}` : null, r.fonte === 'api' || r.fonte === 'link' ? 'rotina do Hevy' : null, r.duracaoMin ? `~${r.duracaoMin} min` : null].filter(Boolean).join(' · '))),
        aberto ? h('ol', { class: 'tr-rot-exs' }, r.exercicios.map((ex) => h('li', null, h('span', null, ex.titulo, notaEx(ex)), h('small', null, detalheEx(ex))))) : null,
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
  let texto = '';
  const area = h('div', { class: 'tr-imp' });
  const desenhar = () => area.replaceChildren(
    h('section', { class: 'tr-imp-bloco' },
      h('h4', null, '1. Pelo link da rotina (grátis)'),
      h('p', { class: 'ajuda' }, 'No Hevy: abra a rotina → Compartilhar → Copiar link. Abra o link no navegador, selecione tudo (Ctrl+A ou "Selecionar tudo"), copie e cole aqui. Dá pra colar várias páginas, uma atrás da outra: vêm os exercícios, séries, repetições, descanso e anotações.'),
      h('textarea', { class: 'tr-colar', rows: 5, value: texto, placeholder: 'Cole aqui o texto da página da rotina…', 'aria-label': 'Texto copiado da página da rotina do Hevy', 'data-campo': 'tr-colar', onInput: (ev) => (texto = ev.target.value) }),
      h('button', { class: 'btn-primario', onClick: () => {
        const rotinas = importarTexto(texto);
        if (!rotinas) return avisar('Não achei exercícios aí. Copie a página inteira da rotina (com as linhas "3 séries · 10 repetições").', 6000);
        modal.fechar();
        avisar(`🏋️ ${rotinas.length === 1 ? `Rotina ${rotinas[0].titulo}` : `${rotinas.length} rotinas: ${rotinas.map((r) => r.titulo).join(', ')}`}`, 5000);
      } }, 'Importar rotina')),
    h('section', { class: 'tr-imp-bloco' },
      h('h4', null, '2. Pelo arquivo (grátis)'),
      h('p', { class: 'ajuda' }, 'No Hevy: Perfil → ⚙ Configurações → Exportar e importar dados → Exportar treinos. Escolha o .csv aqui: as rotinas saem dos treinos que você já fez (cada título vira uma rotina).'),
      h('label', { class: 'btn-primario tr-arquivo' }, 'Escolher o CSV do Hevy',
        h('input', { type: 'file', accept: '.csv,text/csv', onChange: async (ev) => { const f = ev.target.files?.[0]; if (f) { modal.fechar(); await importarCsv(f); } } }))),
    h('section', { class: 'tr-imp-bloco' },
      h('h4', null, '3. Pela API (Hevy Pro)'),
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

// ---------------------------------------------------------------------
// ponte com o GymRats: imagem + texto do check-in
// ---------------------------------------------------------------------

/** Desenha o cartão do check-in (1080×1350, o tamanho de post) num canvas. */
function imagemCheckin(rotina, td, quando) {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1b1020'); g.addColorStop(0.55, '#0d0d14'); g.addColorStop(1, '#2a1408');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const brilho = c.createRadialGradient(W * 0.85, 120, 10, W * 0.85, 120, 520);
  brilho.addColorStop(0, 'rgba(255,138,101,.45)'); brilho.addColorStop(1, 'rgba(255,138,101,0)');
  c.fillStyle = brilho; c.fillRect(0, 0, W, H);
  const fonte = (peso, tam) => `${peso} ${tam}px Nunito, system-ui, sans-serif`;
  c.fillStyle = '#ff8a65'; c.font = fonte(900, 40); c.fillText('🏋️  CHECK-IN', 80, 130);
  c.fillStyle = '#f2f2f6'; c.font = fonte(900, 88);
  // título quebrado em até 2 linhas (o resto vira reticências)
  const linhas = [''];
  for (const p of rotina.titulo.split(/\s+/)) {
    const t = linhas.at(-1) ? `${linhas.at(-1)} ${p}` : p;
    if (c.measureText(t).width > W - 160 && linhas.at(-1)) linhas.push(p);
    else linhas[linhas.length - 1] = t;
  }
  if (linhas.length > 2) { linhas.length = 2; linhas[1] += '…'; }
  let y = 250;
  linhas.forEach((l, i) => { if (i) y += 96; c.fillText(l, 80, y); });
  c.fillStyle = '#aaaab9'; c.font = fonte(800, 38);
  c.fillText(`${quando} · ${td.minutos ?? 60} min · ${totalSeries(rotina.exercicios)} séries`, 80, y + 70);
  c.font = fonte(800, 36);
  let yy = y + 160;
  for (const ex of rotina.exercicios.slice(0, 9)) {
    c.fillStyle = '#ff8a65'; c.fillText('●', 80, yy);
    c.fillStyle = '#f2f2f6'; c.fillText(ex.titulo.length > 34 ? ex.titulo.slice(0, 33) + '…' : ex.titulo, 130, yy);
    c.fillStyle = '#77778a'; c.textAlign = 'right'; c.fillText(resumoSeries(ex).split(' · ')[0], W - 80, yy); c.textAlign = 'left';
    yy += 64;
  }
  if (rotina.exercicios.length > 9) { c.fillStyle = '#77778a'; c.fillText(`+ ${rotina.exercicios.length - 9} exercícios`, 130, yy); }
  c.fillStyle = 'rgba(255,255,255,.5)'; c.font = fonte(800, 30); c.fillText('feito com o Ofensiva 🔥', 80, H - 70);
  return cv;
}

async function compartilharGymRats(e, rotina, td) {
  const quando = S.dia === S.hoje ? 'hoje' : dataMedia(S.dia);
  const texto = `🏋️ ${rotina.titulo} — ${td.minutos ?? 60} min\n${rotina.exercicios.map((ex) => `• ${ex.titulo} (${resumoSeries(ex)})`).join('\n')}`;
  const cv = imagemCheckin(rotina, td, quando);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  const arquivo = blob ? new File([blob], `checkin-${S.dia}.png`, { type: 'image/png' }) : null;
  try {
    if (arquivo && navigator.canShare?.({ files: [arquivo] })) {
      await navigator.share({ files: [arquivo], title: rotina.titulo, text: texto });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  // computador: baixa a imagem e copia o texto
  if (blob) {
    const a = h('a', { href: URL.createObjectURL(blob), download: `checkin-${S.dia}.png` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  try { await navigator.clipboard.writeText(texto); avisar('Imagem baixada e texto copiado: é só postar no check-in do GymRats', 5000); }
  catch { avisar('Imagem baixada: é só postar no check-in do GymRats', 5000); }
}

// ---------------------------------------------------------------------
// a seção
// ---------------------------------------------------------------------
export function renderTreino() {
  const raiz = document.getElementById('treino');
  if (!raiz) return;
  const e = S.estado;
  const passado = S.dia !== S.hoje;
  const { rotina } = treinoDoDia(e, S.dia);
  // manterCampos guarda os minutos digitados enquanto o resto redesenha
  manterCampos(raiz, () => raiz.replaceChildren(
    h('div', { class: 'cabecalho-secao' },
      h('h2', { class: 'secao' }, 'Treino'),
      h('span', { class: 'nota-dia' }, passado ? dataMedia(S.dia) : rotina ? `hoje: ${rotina.titulo}` : 'hoje')),
    h('div', { class: 'tr-grade' },
      // a academia vive dentro do cartão do treino do dia (sem cartão próprio); o cardio tem o dele
      h('div', { class: 'tr-col-a' }, cartaoDoDia(e), ...habitosDoTreino(e).filter((x) => x.id !== habitosDaDieta(e).treino?.id).map((x) => cartaoHabito(x)), cartaoPlano(e)),
      h('div', { class: 'tr-col-b' }, cartaoRotinas(e), cartaoHistorico(e)))));
}
