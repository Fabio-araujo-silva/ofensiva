// Treinos do Hevy: CSV, API, rotinas, importação sem duplicar e o treino do dia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../public/js/habitos.js';
import {
  lerCsv, dataDoCsv, treinosDoCsv, rotinasDosTreinos, rotinaDaApi, treinoDaApi, importarTreinos, treinoDoDia, resumoSeries, volume, totalSeries,
} from '../public/js/treino.js';

const CSV = [
  'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
  '"Push 1","10 Dec 2026, 07:30","10 Dec 2026, 08:40","","Supino Reto (Barra)",,"",0,warmup,40,10,,,',
  '"Push 1","10 Dec 2026, 07:30","10 Dec 2026, 08:40","","Supino Reto (Barra)",,"",1,normal,80,8,,,',
  '"Push 1","10 Dec 2026, 07:30","10 Dec 2026, 08:40","","Supino Reto (Barra)",,"",2,normal,80,6,,,',
  '"Push 1","10 Dec 2026, 07:30","10 Dec 2026, 08:40","","Elevação lateral, com ""halter""",,"",0,normal,12,15,,,',
  '"Pull 1","11 Dec 2026, 18:00","11 Dec 2026, 19:05","","Remada",,"",0,normal,70,10,,,',
  '"Push 1","3 Dec 2026, 07:30","3 Dec 2026, 08:30","","Supino Reto (Barra)",,"",0,normal,75,8,,,',
].join('\n');

test('lê CSV com aspas e vírgulas dentro do campo', () => {
  const l = lerCsv('a,"b, c","d ""e"""\n1,2,3');
  assert.deepEqual(l, [['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
});

test('datas do Hevy nos dois formatos', () => {
  assert.deepEqual(dataDoCsv('10 Dec 2026, 07:30'), { dia: '2026-12-10', minutos: 450 });
  assert.deepEqual(dataDoCsv('2026-12-10 18:05:00'), { dia: '2026-12-10', minutos: 1085 });
  assert.equal(dataDoCsv('ontem'), null);
});

test('CSV vira treinos do mais novo pro mais antigo, e as rotinas guardam a última vez', () => {
  const ts = treinosDoCsv(CSV);
  assert.deepEqual(ts.map((t) => t.dia), ['2026-12-11', '2026-12-10', '2026-12-03']);
  const push = ts[1];
  assert.equal(push.duracaoMin, 70);
  assert.equal(push.exercicios[1].titulo, 'Elevação lateral, com "halter"');
  const rs = rotinasDosTreinos(ts);
  assert.equal(rs[0].titulo, 'Push 1');
  assert.equal(rs[0].vezes, 2);
  assert.equal(rs[0].ultima, '2026-12-10');
  assert.equal(resumoSeries(rs[0].exercicios[0]), '2 × 6–8 · até 80 kg');
  assert.equal(volume(rs[0].exercicios), 80 * 8 + 80 * 6 + 12 * 15);
  assert.equal(totalSeries(rs[0].exercicios), 3);
});

test('arquivo que não é do Hevy é recusado', () => {
  assert.throws(() => treinosDoCsv('nome,idade\nA,1'), /Hevy/);
});

test('API do Hevy: faixa de repetições vira o meio e o dia sai no fuso', () => {
  const r = rotinaDaApi({ id: 'x', title: 'Legs', exercises: [{ title: 'Agachamento', sets: [{ type: 'normal', weight_kg: 100, rep_range: { start: 8, end: 12 } }] }] });
  assert.equal(r.id, 'hevy:x');
  assert.equal(r.exercicios[0].series[0].reps, 10);
  const w = treinoDaApi({ id: 'w', title: 'Legs', start_time: '2026-12-12T01:30:00Z', end_time: '2026-12-12T02:30:00Z', exercises: [] }, 'America/Sao_Paulo');
  assert.equal(w.dia, '2026-12-11');
  assert.equal(w.duracaoMin, 60);
});

test('importar duas vezes não duplica, e o treino do dia vem do plano ou da escolha', () => {
  const e = normalizar({});
  const ts = treinosDoCsv(CSV);
  assert.equal(importarTreinos(e, { treinos: ts, rotinas: rotinasDosTreinos(ts) }).novosTreinos, 3);
  assert.equal(importarTreinos(e, { treinos: ts, rotinas: rotinasDosTreinos(ts) }).novosTreinos, 0);
  assert.equal(e.treino.historico.length, 3);
  assert.equal(e.treino.rotinas.length, 2);
  e.treino.plano = { 0: 'r:push-1', 6: 'descanso' };
  assert.equal(treinoDoDia(e, '2026-12-14').rotina.titulo, 'Push 1'); // segunda
  assert.equal(treinoDoDia(e, '2026-12-14').doPlano, true);
  assert.equal(treinoDoDia(e, '2026-12-13').descanso, true); // domingo
  e.treino.dias['2026-12-14'] = { rotinaId: 'r:pull-1' };
  assert.equal(treinoDoDia(e, '2026-12-14').rotina.titulo, 'Pull 1');
  assert.equal(treinoDoDia(e, '2026-12-14').doPlano, false);
});
