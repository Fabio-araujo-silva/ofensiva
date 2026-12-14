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

function estadoDeTeste() {
  const e = normalizar({
    habitos: [hab('Academia'), hab('Chinês'), hab('Água')],
    dias: {
      '2026-12-10': { hAcademia: { feito: true }, hgua: { feito: true } },
      '2026-12-11': { hAcademia: { feito: true }, hChins: { feito: true } },
      '2026-12-12': { hAcademia: { feito: true } },
    },
  });
  e.habitos[2].id = 'hgua';
  return e;
}

test('cada macro tem a própria ofensiva', () => {
  const e = estadoDeTeste();
  assert.equal(ofensivaMacro(e, 'treino', '2026-12-12', 0.7), 3);
  assert.equal(ofensivaMacro(e, 'estudo', '2026-12-12', 0.7), 1); // hoje em aberto não quebra
  assert.equal(ofensivaMacro(e, 'estudo', '2026-12-13', 0.7), 0);
  assert.equal(ofensivaMacro(e, 'estudo', '2026-12-11', 0.7), 1);
  assert.equal(ofensivaMacro(e, 'dieta', '2026-12-12', 0.7), 0);
  assert.equal(notaMacro(e, 'treino', '2026-12-12').media, 1);
});

test('o painel compara os macros em % e a média dos 3 conta 0 pro que falta', () => {
  const e = estadoDeTeste();
  const p = painelMacros(e, '2026-12-11', '2026-12-11', 0.7);
  assert.equal(p.treino.hoje, 1);
  assert.equal(p.estudo.hoje, 1);
  assert.equal(p.dieta.hoje, 0);
  const c = compararMacros(p);
  assert.equal(c.lanterna.id, 'dieta');
  assert.equal(c.diferenca, 1);
  assert.equal(mediaTres({ estudo: 1, treino: 0.5 }), 0.5);
});
