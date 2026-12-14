// Disputa: o resumo público (só macros + resumo) e o placar da semana.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumoPublico, minutosDeEstudo, treinoResumido } from '../public/js/resumo.js';
import { notaDaSemana, placarDaSemana, vencedores, diasDaSemana } from '../public/js/placar.js';
import { normalizar } from '../public/js/habitos.js';

const HOJE = '2026-12-16'; // quarta

function estado() {
  return {
    perfil: { limiar: 0.7 },
    habitos: [
      { id: 'hest', nome: 'Estudar', tipo: 'numero', criadoEm: '2026-12-01', metricas: [{ id: 'min', unidade: 'min', meta: 120 }] },
      { id: 'hacad', nome: 'Academia', tipo: 'simnao', criadoEm: '2026-12-01', tags: ['Push', 'Pull'] },
      { id: 'hdieta', nome: 'Dieta', tipo: 'numero', criadoEm: '2026-12-01', metricas: [{ id: 'kcal', unidade: 'kcal', meta: 2000, limite: true }] },
      { id: 'hsono', nome: 'Dormir 8h', tipo: 'numero', criadoEm: '2026-12-01', metricas: [{ id: 'h', unidade: 'h', meta: 8 }] },
    ],
    dias: {
      '2026-12-14': { hest: { min: 120 }, hacad: { feito: true, tag: 'Push' }, hdieta: { kcal: 1900 } },
      '2026-12-15': { hest: { min: 60 }, hacad: { feito: true, tag: 'Pull' } },
      [HOJE]: { hest: { min: 30 }, hsono: { h: 8 }, hdieta: { kcal: 1500 } },
    },
  };
}

test('o resumo leva só números por macro — nenhum nome de hábito', () => {
  const r = resumoPublico(estado(), HOJE);
  assert.equal(r.macros.estudo.dias['2026-12-14'], 1);
  assert.equal(r.macros.estudo.dias['2026-12-15'], 0.5);
  assert.equal(r.macros.treino.ofensiva, 2);
  assert.equal(r.macros.dieta.hoje, 1);
  assert.equal(Object.keys(r.macros.estudo.dias).length, 21);
  const texto = JSON.stringify(r);
  for (const segredo of ['Estudar', 'Dormir', 'hest', 'hsono', 'Academia']) assert.ok(!texto.includes(segredo), `vazou ${segredo}`);
});

test('o dia em poucas linhas: kcal, treino e estudo', () => {
  const r = resumoPublico(estado(), HOJE);
  assert.equal(r.dia.dieta.kcal, 1500);
  assert.equal(r.dia.dieta.saldo, null); // sem corpo, sem gasto inventado
  assert.deepEqual(r.dia.estudo, { min: 30, meta: 120 });
  assert.equal(r.dia.treino.feito, false);
  const e = normalizar(estado());
  assert.deepEqual(treinoResumido(e, '2026-12-15'), { feito: true, descanso: false, nome: 'Pull' });
  assert.deepEqual(minutosDeEstudo(e, '2026-12-14'), { min: 120, meta: 120 });
});

test('a nota da semana conta só os dias que já passaram e 0 pro macro que falta', () => {
  const r = resumoPublico(estado(), HOJE);
  assert.deepEqual(diasDaSemana('2026-12-14', HOJE), ['2026-12-14', '2026-12-15', HOJE]);
  const n = notaDaSemana(r, '2026-12-14', HOJE);
  assert.ok(Math.abs(n.macros.estudo - (1 + 0.5 + 0.25) / 3) < 1e-3);
  assert.ok(Math.abs(n.macros.treino - 2 / 3) < 1e-9);
  assert.ok(Math.abs(n.macros.dieta - 2 / 3) < 1e-9);
  const semDieta = structuredClone(r);
  semDieta.macros.dieta.tem = false;
  assert.equal(notaDaSemana(semDieta, '2026-12-14', HOJE).macros.dieta, 0);
});

test('placar: maior média leva; empate divide; semana zerada não dá troféu', () => {
  const r = resumoPublico(estado(), HOJE);
  const p = placarDaSemana([{ id: 1, nome: 'Ana', resumo: r }, { id: 2, nome: 'Bia', resumo: r }, { id: 3, nome: 'Caio', resumo: null }], '2026-12-14', HOJE);
  assert.deepEqual(p.map((l) => l.posicao), [1, 1, 3]);
  assert.deepEqual(vencedores(p), [1, 2]);
  assert.deepEqual(vencedores(placarDaSemana([{ id: 3, nome: 'Caio', resumo: null }], '2026-12-14', HOJE)), []);
});
