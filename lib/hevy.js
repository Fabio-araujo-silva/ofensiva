// Ponte pra API pública do Hevy (v1). O navegador não fala direto com o Hevy
// (CORS), então o servidor (do PC ou o online) busca e devolve como veio.
// A chave é de cada pessoa (Hevy Pro → Configurações → Desenvolvedor), vem no
// cabeçalho x-hevy-chave a cada pedido e NÃO é guardada no servidor.
// Mesmo jeito do cliente do Shape (o app da dieta).

const BASE = 'https://api.hevyapp.com';

export class ErroHevy extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

async function pedir(chave, caminho, buscar) {
  let r;
  try {
    r = await buscar(BASE + caminho, { headers: { 'api-key': chave, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new ErroHevy(504, 'Não deu pra falar com o Hevy agora. Tente de novo daqui a pouco.');
  }
  if (r.status === 401 || r.status === 403) throw new ErroHevy(401, 'O Hevy recusou essa chave. Confira se copiou inteira (a API exige o Hevy Pro).');
  if (r.status === 429) throw new ErroHevy(429, 'O Hevy pediu pra esperar um pouco. Tente de novo em 5 minutos.');
  if (!r.ok) throw new ErroHevy(502, `O Hevy respondeu com erro (${r.status}).`);
  return r.json();
}

/** Lê a primeira página, descobre quantas são e busca o resto junto. */
async function paginas(chave, caminho, campo, tamanho, maximo, buscar) {
  const primeira = await pedir(chave, `${caminho}?page=1&pageSize=${tamanho}`, buscar);
  const total = Math.min(maximo, Number(primeira.page_count) || 1);
  const resto = await Promise.all(Array.from({ length: Math.max(0, total - 1) }, (_, i) => pedir(chave, `${caminho}?page=${i + 2}&pageSize=${tamanho}`, buscar)));
  return [primeira, ...resto].flatMap((p) => p[campo] ?? []);
}

/** As rotinas e os últimos treinos da pessoa, crus, como o Hevy manda. */
export async function buscarNoHevy(chave, buscar = globalThis.fetch) {
  if (!/^[\w-]{10,80}$/.test(String(chave ?? ''))) throw new ErroHevy(400, 'Cole a chave da API do Hevy.');
  const [rotinas, treinos] = await Promise.all([
    paginas(chave, '/v1/routines', 'routines', 10, 8, buscar),
    paginas(chave, '/v1/workouts', 'workouts', 10, 4, buscar),
  ]);
  return { rotinas, treinos };
}
