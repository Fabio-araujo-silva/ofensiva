// Os 3 macros (Estudo, Treino, Dieta): qual hábito cai em qual e as contas de cada um.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../public/js/habitos.js';
import { macroSugerido, macroDe, ofensivaMacro, notaMacro, painelMacros, compararMacros, mediaTres } from '../public/js/macros.js';

const hab = (nome, extra = {}) => ({ id: 'h' + nome.replace(/\W/g, ''), nome, tipo: 'simnao', criadoEm: '2026-12-01', ...extra });

test('o nome do hábito sugere o macro', () => {
  assert.equal(macroSugerido(hab('Academia')), 'treino');
  assert.equal(macroSugerido(hab('Cardio', { tipo: 'numero', metricas: [{ id: 'k', unidade: 'kcal' }] })), 'treino');
  assert.equal(macroSugerido(hab('Água')), 'dieta');
  assert.equal(macroSugerido(hab('Creatina')), 'dieta');
  assert.equal(macroSugerido(hab('Chinês')), 'estudo');
  assert.equal(macroSugerido(hab('Leitura')), 'estudo');
  assert.equal(macroSugerido(hab('Dormir 8h')), null);
  assert.equal(macroSugerido(hab('Vibecodar algo inútil')), null);
});

test('as unidades decidem quando o nome não diz nada', () => {
  assert.equal(macroSugerido(hab('Rotina', { tipo: 'numero', metricas: [{ id: 'p', unidade: 'passos' }] })), 'treino');
  assert.equal(macroSugerido(hab('Copo', { tipo: 'numero', metricas: [{ id: 'm', unidade: 'ml' }] })), 'dieta');
});

test('a escolha da pessoa vale mais que a sugestão', () => {
  assert.equal(macroDe(hab('Academia', { macro: 'estudo' })), 'estudo');
  assert.equal(macroDe(hab('Academia', { macro: 'fora' })), null);
  assert.equal(macroDe(hab('Academia', { macro: 'qualquer' })), 'treino');
});
