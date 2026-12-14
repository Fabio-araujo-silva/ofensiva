// Os bichinhos de estimação da Disputa: o que dá pra escolher e como eles
// crescem e ficam de humor. Só dados e contas (sem DOM): o servidor usa pra
// conferir o que chega e o navegador pra desenhar.

export const ESPECIES = [
  { id: 'gato', nome: 'Gato', som: 'miau' },
  { id: 'cachorro', nome: 'Cachorro', som: 'au au' },
  { id: 'raposa', nome: 'Raposa', som: 'yip' },
  { id: 'coelho', nome: 'Coelho', som: 'nhac' },
  { id: 'panda', nome: 'Panda', som: 'mmm' },
  { id: 'dragao', nome: 'Dragão', som: 'rawr' },
  { id: 'pinguim', nome: 'Pinguim', som: 'quá' },
  { id: 'axolote', nome: 'Axolote', som: 'blub' },
];

export const CORES = ['#ff9a3c', '#f4a3b0', '#8ec5f5', '#a6dd8f', '#d6a6e6', '#f0dc82', '#c9b79c', '#86d0c5', '#ef8a8a', '#b3b3ec', '#f2f2f6', '#5c5c6e'];

export const ACESSORIOS = [
  { id: 'nenhum', nome: 'Nada' },
  { id: 'laco', nome: 'Laço' },
  { id: 'oculos', nome: 'Óculos' },
  { id: 'bone', nome: 'Boné' },
  { id: 'cachecol', nome: 'Cachecol' },
  { id: 'fone', nome: 'Fone' },
  { id: 'faixa', nome: 'Faixa de treino' },
];

export const MAX_BICHINHOS = 3;

/** Fases da vida do bichinho, pela soma das ofensivas dos 3 macros do dono. */
export const ESTAGIOS = [
  { id: 'filhote', nome: 'Filhote', desde: 0, escala: 0.78 },
  { id: 'jovem', nome: 'Jovem', desde: 6, escala: 0.92 },
  { id: 'adulto', nome: 'Adulto', desde: 18, escala: 1.05 },
  { id: 'lenda', nome: 'Lenda', desde: 45, escala: 1.18 },
];

const somaOfensivas = (resumo) => ['estudo', 'treino', 'dieta'].reduce((s, id) => s + (Number(resumo?.macros?.[id]?.ofensiva) || 0), 0);

/** A fase do bichinho e quanto falta pra próxima. → { ...estagio, pontos, proximo, falta } */
export function estagioDe(resumo) {
  const pontos = somaOfensivas(resumo);
  let i = 0;
  for (let k = 0; k < ESTAGIOS.length; k++) if (pontos >= ESTAGIOS[k].desde) i = k;
  const proximo = ESTAGIOS[i + 1] ?? null;
  return { ...ESTAGIOS[i], pontos, proximo, falta: proximo ? proximo.desde - pontos : 0 };
}

export const HUMORES = {
  radiante: { nome: 'radiante', emoji: '🤩', frase: 'fechou tudo hoje!' },
  feliz: { nome: 'feliz', emoji: '😄', frase: 'a chama tá garantida' },
  focado: { nome: 'focado', emoji: '😤', frase: 'no meio do caminho' },
  cansado: { nome: 'cansado', emoji: '😮‍💨', frase: 'começou devagar' },
  sonolento: { nome: 'sonolento', emoji: '😴', frase: 'ainda acordando' },
  triste: { nome: 'triste', emoji: '🥺', frase: 'quer que você volte' },
};

/**
 * O humor do bichinho agora, pela média de hoje dos 3 macros do dono.
 * De manhã, dia vazio é sono; à tarde e à noite, dia vazio é tristeza.
 */
export function humorDe(resumo, hora = 12) {
  const ids = ['estudo', 'treino', 'dieta'];
  const tem = ids.filter((id) => resumo?.macros?.[id]?.tem);
  if (!tem.length) return 'sonolento';
  const media = tem.reduce((s, id) => s + (Number(resumo.macros[id].hoje) || 0), 0) / ids.length;
  const limiar = Number(resumo?.limiar) || 0.7;
  if (media >= 0.999) return 'radiante';
  if (media >= limiar) return 'feliz';
  if (media >= 0.35) return 'focado';
  if (media > 0) return 'cansado';
  return hora < 12 ? 'sonolento' : 'triste';
}

/** Confere um bichinho que chegou do navegador e devolve só o que vale (ou null). */
export function bichinhoValido(b) {
  const nome = String(b?.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!nome) return null;
  if (!ESPECIES.some((x) => x.id === b?.especie)) return null;
  const cor = CORES.includes(b?.cor) ? b.cor : null;
  if (!cor) return null;
  const acessorio = ACESSORIOS.some((x) => x.id === b?.acessorio) ? b.acessorio : 'nenhum';
  return { especie: b.especie, nome, cor, acessorio };
}
