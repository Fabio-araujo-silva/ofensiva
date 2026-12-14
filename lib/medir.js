// Quanto "dado" tem um estado — usado pra nunca trocar dados por um estado vazio
// e pra guardar uma foto de antes quando algo diminui. Serve ao servidor local
// (server.js) e à versão online (nuvem/api.js).
export function medir(estado) {
  let registros = 0;
  for (const d of Object.values(estado?.dias || {})) registros += Object.keys(d || {}).length;
  let assuntos = 0, subtopicos = 0, vistos = 0;
  for (const m of estado?.materias || []) {
    for (const a of m.assuntos || []) {
      assuntos++;
      for (const st of a.subtopicos || []) { subtopicos++; if (st.visto) vistos++; }
    }
  }
  let comidas = 0;
  for (const d of Object.values(estado?.nutricao?.dias || {})) comidas += (Array.isArray(d?.itens) ? d.itens.length : 0) + (d?.shape ? 1 : 0);
  const n = (k) => (Array.isArray(estado?.[k]) ? estado[k].length : 0);
  const treinos = (Array.isArray(estado?.treino?.rotinas) ? estado.treino.rotinas.length : 0) + (Array.isArray(estado?.treino?.historico) ? estado.treino.historico.length : 0);
  return { habitos: n('habitos'), registros, comidas, treinos, materias: n('materias'), assuntos, subtopicos, vistos, semanais: n('semanais'), todos: n('todos'), sessoes: n('sessoes'), eventos: n('eventos'), filmes: n('filmes') };
}
export const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
/** Quantos "itens" sumiram de um estado para o outro (só conta o que diminuiu). */
export const perda = (a, n) => Object.keys(a).reduce((s, k) => s + Math.max(0, a[k] - n[k]), 0);
