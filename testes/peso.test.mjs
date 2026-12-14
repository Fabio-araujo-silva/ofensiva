// Peso: pesagens, o peso de cada dia no gasto, a tendência e a calibragem pela balança.
// E a validação das fotos do corpo (lib/fotos.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../public/js/habitos.js';
import {
  normalizarNutricao, basal, gastoDoDia, definirRelogio, pesoEm, pesosOrdenados, tendenciaPeso, calibragem,
} from '../public/js/nutri.js';
import { somaDias } from '../public/js/util.js';
import { lerFotoNova, tipoDaImagem, idDaRota, ErroFoto } from '../lib/fotos.js';

definirRelogio(() => ({ dia: '2026-12-15', min: 600 }));

function estado() {
  const e = normalizar({ perfil: { nascimento: '2000-06-01' }, habitos: [], dias: {} });
  normalizarNutricao(e);
  e.nutricao.corpo = { sexo: 'm', pesoKg: 100, alturaCm: 180 };
  return e;
}

/** Pesagens diárias de `ini` por `n` dias, começando em `kg0` e mudando `porDia`. */
function pesar(e, ini, n, kg0, porDia) {
  for (let i = 0; i < n; i++) e.nutricao.pesos[somaDias(ini, i)] = Math.round((kg0 + porDia * i) * 100) / 100;
}

test('pesagens: normaliza, ordena e acha o peso de cada dia', () => {
  const e = estado();
  e.nutricao.pesos = { '2026-12-08': 102, '2026-12-01': 103, '2026-12-14': 101, ruim: 90, '2026-12-02': 9000 };
  normalizarNutricao(e);
  assert.deepEqual(pesosOrdenados(e).map((p) => p.dia), ['2026-12-01', '2026-12-08', '2026-12-14']);
  assert.equal(pesoEm(e, '2026-11-30'), 103); // antes da primeira: a primeira
  assert.equal(pesoEm(e, '2026-12-10'), 102);
  assert.equal(pesoEm(e, '2026-12-20'), 101);
  assert.equal(pesoEm(estado(), '2026-12-10'), null);
});

test('o gasto de cada dia usa o peso da balança daquele dia', () => {
  const e = estado();
  e.nutricao.pesos = { '2026-12-01': 110 };
  const g = gastoDoDia(e, '2026-12-10');
  assert.equal(g.basal, basal({ sexo: 'm', pesoKg: 110, alturaCm: 180 }, 26));
  assert.equal(gastoDoDia(estado(), '2026-12-10').basal, basal({ sexo: 'm', pesoKg: 100, alturaCm: 180 }, 26));
});

test('tendência: a reta das pesagens tira o ruído', () => {
  const e = estado();
  pesar(e, '2026-11-24', 21, 103, -0.1);
  e.nutricao.pesos['2026-12-05'] += 1.2; // um dia de retenção
  const t = tendenciaPeso(e, '2026-12-14');
  assert.ok(Math.abs(t.kgSemana - -0.7) < 0.1, `kg/semana = ${t.kgSemana}`);
  assert.equal(t.n, 21);
  assert.equal(tendenciaPeso(estado(), '2026-12-14'), null);
});

test('calibragem: o gasto real é o que comeu menos o que o peso mudou (7.700 kcal/kg)', () => {
  const e = estado();
  pesar(e, '2026-11-22', 22, 103, -0.1); // 22 pesagens: −0,1 kg por dia
  for (let i = 0; i < 21; i++) e.nutricao.dias[somaDias('2026-11-22', i)] = { itens: [{ id: `c${i}`, nome: 'comida', kcal: 2500 }] };
  const c = calibragem(e, '2026-12-13');
  assert.equal(c.dias, 21);
  assert.equal(c.consumo, 2500);
  assert.equal(c.real, 3270); // 2500 + 0,1 × 7700
  const dias = Array.from({ length: 21 }, (_, i) => somaDias('2026-11-22', i));
  const basalMedio = dias.reduce((a, d) => a + basal({ sexo: 'm', pesoKg: pesoEm(e, d), alturaCm: 180 }, 26), 0) / 21;
  assert.ok(Math.abs(c.fatorSugerido - 3270 / basalMedio) < 0.01, `fator ${c.fatorSugerido}`);
  assert.ok(c.formula > 0);
});

test('calibragem: sem comida na maioria dos dias avisa; com pouca pesagem não calibra', () => {
  const e = estado();
  pesar(e, '2026-11-22', 22, 103, -0.1);
  for (let i = 0; i < 10; i++) e.nutricao.dias[somaDias('2026-11-22', i)] = { itens: [{ id: `c${i}`, nome: 'comida', kcal: 2500 }] };
  assert.deepEqual(calibragem(e, '2026-12-13'), { faltaComida: true, dias: 21, diasComComida: 10 });
  const pouco = estado();
  pesar(pouco, '2026-12-05', 8, 100, -0.1);
  assert.equal(calibragem(pouco, '2026-12-13'), null);
});

test('fotos: só WebP/JPEG de verdade, dentro do limite, com dia válido', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(50)]);
  assert.equal(tipoDaImagem(jpeg), 'image/jpeg');
  assert.equal(tipoDaImagem(webp), 'image/webp');
  assert.equal(tipoDaImagem(Buffer.from('<svg>')), null);
  const f = lerFotoNova({ dia: '2026-12-14', dados: `data:image/webp;base64,${webp.toString('base64')}`, mini: jpeg.toString('base64') });
  assert.match(f.id, /^2026-12-14_[a-z0-9]{10}$/);
  assert.equal(f.tipo, 'image/webp');
  assert.equal(f.tipoMini, 'image/jpeg');
  const erro = (corpo) => { try { lerFotoNova(corpo); return null; } catch (e) { assert.ok(e instanceof ErroFoto); return e.status; } };
  assert.equal(erro({ dia: '14/12', dados: jpeg.toString('base64'), mini: jpeg.toString('base64') }), 400);
  assert.equal(erro({ dia: '2026-12-14', dados: Buffer.from('<svg/>').toString('base64'), mini: jpeg.toString('base64') }), 415);
  assert.equal(erro({ dia: '2026-12-14', dados: Buffer.concat([jpeg, Buffer.alloc(2_600_000)]).toString('base64'), mini: jpeg.toString('base64') }), 413);
  assert.equal(idDaRota(`/api/fotos/${f.id}`), f.id);
  assert.equal(idDaRota('/api/fotos/../../estado'), null);
});
