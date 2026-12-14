// Aba "Treino": as rotinas importadas do Hevy, o plano da semana (qual rotina em
// cada dia), o treino do dia aberto com os exercícios pra ir marcando e o
// "Concluir treino", que marca o hábito da academia (com a rotina como tag).
// GymRats não tem API pública: a ponte é o check-in pronto (imagem + texto) pra
// postar lá pelo compartilhar do celular.
import { h, ICONES, somaDias, dataMedia, fmt, diaSemana, inicioSemana, LETRAS_SEMANA } from './util.js';
import { S, mudar, abrirModal, avisar, apiFetch } from './store.js';
import { NUVEM } from './nuvem.js';
import {
  treinosDoCsv, rotinasDosTreinos, rotinaDaApi, treinoDaApi, importarTreinos, treinoDoDia, resumoSeries, volume, totalSeries,
} from './treino.js';
import { habitosDaDieta } from './nutri.js';

const NOMES_DIA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const CHAVE_HEVY = 'ofensiva:hevy-chave'; // a chave da API do Hevy fica só neste aparelho
const V = { aberto: null }; // id da rotina aberta na lista (detalhes)

const kgTxt = (kg) => `${fmt(kg, 1)} kg`;
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
