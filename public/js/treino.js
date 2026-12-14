// Treinos: rotinas importadas do Hevy (exportação em CSV ou a API com a chave do
// Hevy Pro), um plano da semana (qual rotina em cada dia) e o treino escolhido no dia.
// O leitor de CSV vem do Shape (o app da dieta), que já lia a exportação do Hevy.
// Tudo puro (sem DOM).
//
// Onde fica no estado:
//   e.treino.rotinas   = [{ id, titulo, exercicios: [{ titulo, series: [{ tipo, kg, reps, seg, m }] }], vezes, ultima, fonte }]
//   e.treino.historico = [{ id, titulo, dia, duracaoMin, exercicios }]   (os treinos feitos que vieram do Hevy)
//   e.treino.plano     = { 0: rotinaId, …, 6: rotinaId | 'descanso' }  (0 = segunda)
//   e.treino.dias[dia] = { rotinaId, titulo, feitos: { [índice do exercício]: true }, concluido, minutos, kcal }
import { diaSemana } from './util.js';

export function normalizarTreino(e) {
  const t = e.treino && typeof e.treino === 'object' ? e.treino : {};
  t.rotinas = Array.isArray(t.rotinas) ? t.rotinas.filter((r) => r && r.id && r.titulo) : [];
  t.historico = Array.isArray(t.historico) ? t.historico.filter((x) => x && x.dia) : [];
  t.plano = t.plano && typeof t.plano === 'object' ? t.plano : {};
  t.dias = t.dias && typeof t.dias === 'object' ? t.dias : {};
  e.treino = t;
  return t;
}

// ---------- CSV do Hevy (Perfil → Configurações → Exportar dados) ----------

/** CSV com aspas, vírgulas e quebras de linha dentro do campo → linhas de células. */
export function lerCsv(texto) {
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
  return linhas;
}

const MESES = { jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, abr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, out: 10, nov: 11, dec: 12, dez: 12 };
const dois = (n) => String(n).padStart(2, '0');

/** "28 Nov 2026, 07:30" ou "2026-11-28 07:30:00" → { dia, minutos } (hora local de quem treinou) */
export function dataDoCsv(texto) {
  const s = String(texto ?? '').trim();
  let m = /^(\d{1,2}) (\w{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/.exec(s);
  if (m && MESES[m[2].toLowerCase()]) return { dia: `${m[3]}-${dois(MESES[m[2].toLowerCase()])}-${dois(m[1])}`, minutos: Number(m[4]) * 60 + Number(m[5]) };
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(s);
  if (m) return { dia: `${m[1]}-${m[2]}-${m[3]}`, minutos: Number(m[4]) * 60 + Number(m[5]) };
  return null;
}
