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
