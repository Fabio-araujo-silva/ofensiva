// Dieta do dia: consumo, gasto em parcelas, saldo, água e creatina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../public/js/habitos.js';
import {
  normalizarNutricao, idadeEm, basal, digestao, consumoDoDia, gastoDoDia, saldoDoDia, saldoAcumulado, aguaDoDia, creatinaDoDia, habitosDaDieta,
} from '../public/js/nutri.js';

const DIA = '2026-12-14';

function estado() {
  const e = normalizar({
    perfil: { nascimento: '2000-06-01' },
    habitos: [
      { id: 'hd', nome: 'Dieta', tipo: 'numero', criadoEm: '2026-12-01', metricas: [{ id: 'kcal', unidade: 'kcal', meta: 2000, limite: true }] },
      { id: 'ha', nome: 'Água', tipo: 'numero', criadoEm: '2026-12-01', metricas: [{ id: 'l', unidade: 'L', meta: 3.5 }] },
      { id: 'hc', nome: 'Cardio', tipo: 'numero', combinar: 'soma', total: { meta: 900, unidade: 'kcal' }, criadoEm: '2026-12-01',
        metricas: [{ id: 'passos', unidade: 'passos', meta: 20000, vale: 0.05 }, { id: 'andares', unidade: 'andares', meta: 100, vale: 3 }] },
      { id: 'hk', nome: 'Creatina', tipo: 'simnao', criadoEm: '2026-12-01' },
      { id: 'hg', nome: 'Academia', tipo: 'simnao', criadoEm: '2026-12-01' },
    ],
    dias: {
      [DIA]: { ha: { l: 2 }, hc: { passos: 10000, andares: 10 }, hk: { feito: true }, hg: { feito: true } },
      '2026-12-13': { hk: { feito: true } },
    },
  });
  normalizarNutricao(e);
  e.nutricao.corpo = { sexo: 'm', pesoKg: 100, alturaCm: 180 };
  e.nutricao.dias[DIA] = { itens: [{ id: 'a', nome: 'Frango', kcal: 500, p: 50, c: 0, g: 10 }, { id: 'b', nome: 'Arroz', kcal: 300, p: 6, c: 65, g: 1 }] };
  return e;
}

test('acha os hábitos pelo formato', () => {
  const hs = habitosDaDieta(estado());
  assert.equal(hs.kcal.h.id, 'hd');
  assert.equal(hs.agua.h.id, 'ha');
  assert.equal(hs.passos.m.id, 'passos');
  assert.equal(hs.andares.m.id, 'andares');
  assert.equal(hs.creatina.id, 'hk');
  assert.equal(hs.treino.id, 'hg');
});

test('idade e basal', () => {
  assert.equal(idadeEm('2000-06-01', '2026-05-31'), 25);
  assert.equal(idadeEm('2000-06-01', '2026-06-01'), 26);
  assert.equal(idadeEm('', DIA), null);
  assert.equal(basal({ sexo: 'm', pesoKg: 100, alturaCm: 180 }, 26), 1000 + 1125 - 130 + 5);
});

test('digestão cobra mais da proteína', () => {
  assert.equal(digestao({ kcal: 400, p: 100 }), 100);
  assert.equal(digestao({ kcal: 1000 }), 100);
});

test('consumo soma os lançamentos e o maior entre eles e o hábito', () => {
  const e = estado();
  const c = consumoDoDia(e, DIA);
  assert.deepEqual([c.kcal, c.p, c.c, c.g, c.origem], [800, 56, 65, 11, 'manual']);
  e.dias[DIA].hd = { kcal: 1200 };
  assert.equal(consumoDoDia(e, DIA).kcal, 1200);
  e.nutricao.dias[DIA].shape = { kcal: 900, p: 10, c: 10, g: 10 };
  assert.equal(consumoDoDia(e, DIA).kcal, 1700);
  assert.equal(consumoDoDia(e, DIA).origem, 'shape');
});

test('gasto usa a calibragem do cardio e marca o treino', () => {
  const g = gastoDoDia(estado(), DIA);
  assert.equal(g.passos, 500);
  assert.equal(g.andares, 30);
  assert.equal(g.treino, 250);
  assert.equal(g.total, g.basal + g.diaADia + g.digestao + 500 + 30 + 250);
});

test('saldo negativo é déficit; sem corpo não inventa gasto', () => {
  const e = estado();
  const s = saldoDoDia(e, DIA);
  assert.equal(s.tipo, 'deficit');
  assert.equal(s.saldo, 800 - s.gasto.total);
  assert.equal(s.resta, 1200);
  e.nutricao.corpo = {};
  assert.equal(saldoDoDia(e, DIA).saldo, null);
  e.nutricao.dias[DIA].shape = { kcal: 0, gasto: 3000 };
  assert.equal(saldoDoDia(e, DIA).saldo, 800 - 3000);
});

test('acumulado em kg só conta dias com comida', () => {
  const a = saldoAcumulado(estado(), ['2026-12-13', DIA]);
  assert.equal(a.diasComConta, 1);
  assert.equal(a.kg, Math.round((a.soma / 7700) * 100) / 100);
});

test('água em litros vira ml e a creatina conta a sequência', () => {
  const e = estado();
  assert.deepEqual([aguaDoDia(e, DIA).ml, aguaDoDia(e, DIA).metaMl], [2000, 3500]);
  assert.equal(creatinaDoDia(e, DIA).seguidos, 2);
  assert.equal(creatinaDoDia(e, DIA).tomou, true);
});
