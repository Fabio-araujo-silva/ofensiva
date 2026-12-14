// Dieta do dia: o que entrou (comida e macros), o que o corpo gastou e o saldo.
// As contas de gasto seguem as do Shape (o app da dieta): basal pela fórmula de
// Mifflin-St Jeor, um tanto do dia a dia, a digestão de cada macro e o exercício.
// Tudo puro (sem DOM): também roda no servidor da versão online.
//
// Onde fica no estado:
//   e.nutricao.corpo  = { sexo, pesoKg, alturaCm }   (a idade sai do perfil.nascimento)
//   e.nutricao.metas  = { kcal, p, c, g, aguaMl, creatinaG }
//   e.nutricao.dias[dia] = { itens: [{ id, nome, kcal, p, c, g, refeicao, em }], shape: { kcal, p, c, g, gasto, meta, em } }
import { diffDias } from './util.js';

/** 1 kg de gordura corporal ≈ 7.700 kcal. */
export const KCAL_POR_KG = 7700;

export const METAS_PADRAO = { kcal: 2000, p: 150, c: 200, g: 60, aguaMl: 3000, creatinaG: 5 };

/** Deixa e.nutricao no formato atual (sem apagar nada do que já existe). */
export function normalizarNutricao(e) {
  const n = e.nutricao && typeof e.nutricao === 'object' ? e.nutricao : {};
  n.corpo = n.corpo && typeof n.corpo === 'object' ? n.corpo : {};
  n.metas = { ...METAS_PADRAO, ...(n.metas && typeof n.metas === 'object' ? n.metas : {}) };
  n.dias = n.dias && typeof n.dias === 'object' ? n.dias : {};
  for (const d of Object.values(n.dias)) if (d && !Array.isArray(d.itens)) d.itens = [];
  e.nutricao = n;
  return n;
}

/** Idade completa num dia, pela data de nascimento (AAAA-MM-DD). */
export function idadeEm(nascimento, dia) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento || '') || !dia) return null;
  let anos = Number(dia.slice(0, 4)) - Number(nascimento.slice(0, 4));
  if (dia.slice(5) < nascimento.slice(5)) anos--;
  return anos >= 10 && anos <= 110 ? anos : null;
}

/** O corpo tem o bastante pra fórmula? (peso, altura, sexo e idade) */
export const corpoCompleto = (corpo, idade) => corpo?.pesoKg > 0 && corpo?.alturaCm > 0 && (corpo.sexo === 'm' || corpo.sexo === 'f') && idade > 0;

/** Basal em 24 h — Mifflin-St Jeor (1990). */
export const basal = ({ sexo, pesoKg, alturaCm }, idade) => Math.round(10 * pesoKg + 6.25 * alturaCm - 5 * idade + (sexo === 'f' ? -161 : 5));
