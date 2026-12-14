// Disputa (só na versão online): grupos com nome e link de convite, o resumo de
// cada pessoa (macros + resumo), os bichinhos, os eventos ao vivo e o troféu da semana.
//
// Tempo real: o navegador pergunta a cada poucos segundos passando a "versão" que
// já tem; se nada mudou, a resposta é curtinha ({ igual: true }).
import { randomBytes } from 'node:crypto';
import { somaDias, inicioSemana } from '../public/js/util.js';
import { resumoPublico } from '../public/js/resumo.js';
import { placarDaSemana, vencedores } from '../public/js/placar.js';
import { bichinhoValido, MAX_BICHINHOS } from '../public/js/bichinhos-dados.js';
import { MACROS } from '../public/js/macros.js';

export const FUSO = 'America/Sao_Paulo';
export const MAX_MEMBROS = 20;
export const MAX_GRUPOS = 10;

/** Hoje (AAAA-MM-DD) no horário de Brasília: é ele que fecha dias e semanas. */
export const hojeNoFuso = (agora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
export const horaNoFuso = (agora = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(agora));

const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789'; // sem 0/o, 1/l/i: dá pra ditar o código

/** Código do link de convite: 10 letras/números aleatórios. */
export function novoCodigo() {
  const b = randomBytes(10);
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}

/** Nome de grupo: 1 a 40 caracteres, sem espaços sobrando. */
export const nomeDeGrupo = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || null;

/** O erro que vira resposta HTTP com status e mensagem. */
export class ErroDisputa extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

// ---------- resumo de cada pessoa ----------

/**
 * O que mudou de bom entre dois resumos do mesmo dia (vira evento ao vivo no grupo):
 * macro que passou da meta do dia e o dia perfeito (os 3 em 100%).
 * Sem resumo anterior nenhum (primeira vez), não anuncia nada.
 */
export function conquistasNovas(antes, novo) {
  if (!antes || !novo) return [];
  const mesmoDia = antes.hoje === novo.hoje;
  const lim = Number(novo.limiar) || 0.7;
  const eventos = [];
  for (const { id } of MACROS) {
    const n = novo.macros?.[id];
    const a = mesmoDia ? Number(antes.macros?.[id]?.hoje) || 0 : 0;
    if (n?.tem && n.hoje >= lim - 1e-9 && a < lim - 1e-9) eventos.push({ tipo: 'garantiu', dados: { macro: id, ofensiva: n.ofensiva } });
  }
  const tres = (r) => MACROS.every(({ id }) => r?.macros?.[id]?.tem && Number(r.macros[id].hoje) >= 0.999);
  if (tres(novo) && !(mesmoDia && tres(antes))) eventos.push({ tipo: 'perfeito', dados: {} });
  return eventos;
}

/** Um evento em todos os grupos da pessoa. */
async function anunciar(c, usuarioId, tipo, dados) {
  await c.query(
    `INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados)
     SELECT grupo_id, $1, $2, $3 FROM grupo_membros WHERE usuario_id = $1`,
    [usuarioId, tipo, dados],
  );
}

/**
 * Recalcula e grava o resumo público da pessoa a partir do estado dela.
 * Nunca derruba quem chamou: se a conta falhar, loga e segue (o estado já foi salvo).
 */
export async function atualizarResumo(c, usuarioId, estado, hoje = hojeNoFuso()) {
  let novo;
  try {
    novo = resumoPublico(estado, hoje);
  } catch (e) {
    console.error('[ofensiva/disputa] resumo', e?.message);
    return null;
  }
  const antes = (await c.query('SELECT resumo FROM resumos WHERE usuario_id = $1', [usuarioId])).rows[0]?.resumo ?? null;
  await c.query(
    `INSERT INTO resumos (usuario_id, hoje, resumo, atualizado_em) VALUES ($1, $2, $3, now())
     ON CONFLICT (usuario_id) DO UPDATE SET hoje = EXCLUDED.hoje, resumo = EXCLUDED.resumo, atualizado_em = now()`,
    [usuarioId, hoje, novo],
  );
  for (const ev of conquistasNovas(antes, novo)) await anunciar(c, usuarioId, ev.tipo, ev.dados);
  return novo;
}

// ---------- grupos ----------

/** A pessoa está no grupo? (e o grupo existe) → a linha do grupo ou erro 404 */
export async function grupoDaPessoa(c, grupoId, usuarioId) {
  const g = (await c.query(
    `SELECT g.* FROM grupos g JOIN grupo_membros m ON m.grupo_id = g.id WHERE g.id = $1 AND m.usuario_id = $2`,
    [Number(grupoId) || 0, usuarioId],
  )).rows[0];
  if (!g) throw new ErroDisputa(404, 'Grupo não encontrado (ou você não está nele).');
  return g;
}

/** Cria um grupo com a pessoa dentro (e como dona). */
export async function criarGrupo(c, usuarioId, nome) {
  const n = nomeDeGrupo(nome);
  if (!n) throw new ErroDisputa(400, 'Dê um nome pro grupo.');
  const qtd = (await c.query('SELECT count(*) AS n FROM grupo_membros WHERE usuario_id = $1', [usuarioId])).rows[0].n;
  if (qtd >= MAX_GRUPOS) throw new ErroDisputa(422, `Dá pra estar em até ${MAX_GRUPOS} grupos.`);
  const g = (await c.query('INSERT INTO grupos (nome, codigo, dono_id) VALUES ($1, $2, $3) RETURNING *', [n, novoCodigo(), usuarioId])).rows[0];
  await c.query('INSERT INTO grupo_membros (grupo_id, usuario_id) VALUES ($1, $2)', [g.id, usuarioId]);
  await c.query(`INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados) VALUES ($1, $2, 'criou', $3)`, [g.id, usuarioId, { nome: n }]);
  return g;
}

/** O convite visto antes de aceitar: nome do grupo, quem já está e se a pessoa já é membro. */
export async function verConvite(c, codigo, usuarioId) {
  const g = (await c.query('SELECT * FROM grupos WHERE codigo = $1', [String(codigo ?? '').toLowerCase()])).rows[0];
  if (!g) throw new ErroDisputa(404, 'Esse link de convite não vale mais. Peça um novo pra quem te chamou.');
  const membros = (await c.query(
    `SELECT u.id, u.nome, u.foto FROM grupo_membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.grupo_id = $1 ORDER BY m.entrou_em`,
    [g.id],
  )).rows;
  return {
    grupo: { id: g.id, nome: g.nome },
    membros: membros.map((m) => ({ nome: m.nome || 'Alguém', foto: m.foto })),
    jaMembro: membros.some((m) => m.id === usuarioId),
    cheio: membros.length >= MAX_MEMBROS,
  };
}

/** Aceita o convite: entra no grupo (de novo não faz nada). */
export async function aceitarConvite(c, codigo, usuarioId) {
  const g = (await c.query('SELECT * FROM grupos WHERE codigo = $1 FOR UPDATE', [String(codigo ?? '').toLowerCase()])).rows[0];
  if (!g) throw new ErroDisputa(404, 'Esse link de convite não vale mais. Peça um novo pra quem te chamou.');
  const ja = (await c.query('SELECT 1 FROM grupo_membros WHERE grupo_id = $1 AND usuario_id = $2', [g.id, usuarioId])).rows[0];
  if (ja) return { grupo: g, novo: false };
  const n = (await c.query('SELECT count(*) AS n FROM grupo_membros WHERE grupo_id = $1', [g.id])).rows[0].n;
  if (n >= MAX_MEMBROS) throw new ErroDisputa(422, `Esse grupo já tem ${MAX_MEMBROS} pessoas.`);
  const meus = (await c.query('SELECT count(*) AS n FROM grupo_membros WHERE usuario_id = $1', [usuarioId])).rows[0].n;
  if (meus >= MAX_GRUPOS) throw new ErroDisputa(422, `Dá pra estar em até ${MAX_GRUPOS} grupos. Saia de algum antes.`);
  await c.query('INSERT INTO grupo_membros (grupo_id, usuario_id) VALUES ($1, $2)', [g.id, usuarioId]);
  await c.query(`INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo) VALUES ($1, $2, 'entrou')`, [g.id, usuarioId]);
  return { grupo: g, novo: true };
}

/** Só o dono mexe no nome, no link e em quem está no grupo. */
function soDono(g, usuarioId) {
  if (g.dono_id !== usuarioId) throw new ErroDisputa(403, 'Só quem criou o grupo pode fazer isso.');
}

export async function renomearGrupo(c, grupoId, usuarioId, nome) {
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  soDono(g, usuarioId);
  const n = nomeDeGrupo(nome);
  if (!n) throw new ErroDisputa(400, 'Dê um nome pro grupo.');
  await c.query('UPDATE grupos SET nome = $2 WHERE id = $1', [g.id, n]);
  await c.query(`INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados) VALUES ($1, $2, 'renomeou', $3)`, [g.id, usuarioId, { nome: n }]);
}

/** Link novo: o antigo para de valer (pra quando ele vazou). */
export async function novoLink(c, grupoId, usuarioId) {
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  soDono(g, usuarioId);
  const codigo = novoCodigo();
  await c.query('UPDATE grupos SET codigo = $2 WHERE id = $1', [g.id, codigo]);
  return codigo;
}

/** Tira alguém do grupo. Se era o dono, o mais antigo herda; se ninguém sobrou, o grupo acaba. */
async function tirar(c, g, usuarioId, tipo, autorId) {
  // o nome vai junto no evento: depois de sair, a pessoa não está mais na lista do grupo
  const nome = nomeCurto((await c.query('SELECT nome FROM usuarios WHERE id = $1', [usuarioId])).rows[0]?.nome);
  await c.query('DELETE FROM grupo_membros WHERE grupo_id = $1 AND usuario_id = $2', [g.id, usuarioId]);
  const resto = (await c.query('SELECT usuario_id FROM grupo_membros WHERE grupo_id = $1 ORDER BY entrou_em LIMIT 1', [g.id])).rows[0];
  if (!resto) {
    await c.query('DELETE FROM grupos WHERE id = $1', [g.id]);
    return { acabou: true };
  }
  if (g.dono_id === usuarioId) await c.query('UPDATE grupos SET dono_id = $2 WHERE id = $1', [g.id, resto.usuario_id]);
  await c.query('INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados) VALUES ($1, $2, $3, $4)', [g.id, autorId, tipo, { quem: usuarioId, nome }]);
  return { acabou: false };
}

export async function sairDoGrupo(c, grupoId, usuarioId) {
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  return tirar(c, g, usuarioId, 'saiu', usuarioId);
}

export async function removerMembro(c, grupoId, usuarioId, alvoId) {
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  soDono(g, usuarioId);
  if (Number(alvoId) === usuarioId) throw new ErroDisputa(400, 'Pra sair do grupo, use Sair.');
  const alvo = (await c.query('SELECT 1 FROM grupo_membros WHERE grupo_id = $1 AND usuario_id = $2', [g.id, Number(alvoId) || 0])).rows[0];
  if (!alvo) throw new ErroDisputa(404, 'Essa pessoa não está no grupo.');
  return tirar(c, g, Number(alvoId), 'removido', usuarioId);
}

// ---------- bichinhos ----------

const bichoPublico = (b) => ({ id: b.id, dono: b.usuario_id, especie: b.especie, nome: b.nome, cor: b.cor, acessorio: b.acessorio || 'nenhum', criadoEm: b.criado_em });

export async function meusBichinhos(c, usuarioId) {
  return (await c.query('SELECT * FROM bichinhos WHERE usuario_id = $1 ORDER BY criado_em', [usuarioId])).rows.map(bichoPublico);
}

export async function criarBichinho(c, usuarioId, corpo) {
  const b = bichinhoValido(corpo);
  if (!b) throw new ErroDisputa(400, 'Escolha a espécie, a cor e um nome (até 20 letras).');
  const n = (await c.query('SELECT count(*) AS n FROM bichinhos WHERE usuario_id = $1', [usuarioId])).rows[0].n;
  if (n >= MAX_BICHINHOS) throw new ErroDisputa(422, `Cada pessoa cuida de até ${MAX_BICHINHOS} bichinhos.`);
  const novo = (await c.query(
    'INSERT INTO bichinhos (usuario_id, especie, nome, cor, acessorio) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [usuarioId, b.especie, b.nome, b.cor, b.acessorio],
  )).rows[0];
  await anunciar(c, usuarioId, 'adotou', { nome: b.nome, especie: b.especie });
  return bichoPublico(novo);
}

export async function editarBichinho(c, usuarioId, id, corpo) {
  const b = bichinhoValido(corpo);
  if (!b) throw new ErroDisputa(400, 'Escolha a espécie, a cor e um nome (até 20 letras).');
  const r = (await c.query(
    'UPDATE bichinhos SET especie = $3, nome = $4, cor = $5, acessorio = $6, atualizado_em = now() WHERE id = $1 AND usuario_id = $2 RETURNING *',
    [Number(id) || 0, usuarioId, b.especie, b.nome, b.cor, b.acessorio],
  )).rows[0];
  if (!r) throw new ErroDisputa(404, 'Bichinho não encontrado.');
  return bichoPublico(r);
}

export async function soltarBichinho(c, usuarioId, id) {
  const r = await c.query('DELETE FROM bichinhos WHERE id = $1 AND usuario_id = $2', [Number(id) || 0, usuarioId]);
  if (!r.rowCount) throw new ErroDisputa(404, 'Bichinho não encontrado.');
  // o "atualizado_em" de quem ficou muda pra versão do grupo perceber que um saiu
  await c.query('UPDATE bichinhos SET atualizado_em = now() WHERE usuario_id = $1', [usuarioId]);
}

// ---------- interações ao vivo ----------

/** O que dá pra fazer com os bichinhos dos outros (e com o seu). */
export const INTERACOES = {
  carinho: '💕 fez carinho em',
  cutucar: '👉 cutucou',
  torcer: '📣 torceu por',
  provocar: '😜 provocou',
  festa: '🎉 fez festa com',
};

/** Uma interação: aparece ao vivo pra todo mundo do grupo. No máximo uma a cada 2 s por pessoa. */
export async function interagir(c, grupoId, usuarioId, corpo) {
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  const tipo = String(corpo?.tipo ?? '');
  if (!(tipo in INTERACOES)) throw new ErroDisputa(400, 'Interação desconhecida.');
  const alvo = Number(corpo?.alvo) || null;
  if (alvo) {
    const ok = (await c.query('SELECT 1 FROM grupo_membros WHERE grupo_id = $1 AND usuario_id = $2', [g.id, alvo])).rows[0];
    if (!ok) throw new ErroDisputa(404, 'Essa pessoa não está no grupo.');
  }
  const recente = (await c.query(
    `SELECT 1 FROM grupo_eventos WHERE grupo_id = $1 AND usuario_id = $2 AND tipo = ANY($3) AND em > now() - interval '2 seconds'`,
    [g.id, usuarioId, Object.keys(INTERACOES)],
  )).rows[0];
  if (recente) throw new ErroDisputa(429, 'Calma! Uma de cada vez.');
  const bicho = Number(corpo?.bicho) || null;
  const r = (await c.query(
    'INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados) VALUES ($1, $2, $3, $4) RETURNING id',
    [g.id, usuarioId, tipo, { alvo, bicho }],
  )).rows[0];
  return { id: r.id };
}

// ---------- tempo real ----------

/**
 * Uma impressão digital barata de tudo que o painel do grupo mostra: se ela não
 * mudou, o navegador já está em dia. Muda quando alguém grava, entra, sai, adota,
 * interage, ganha troféu ou o dia vira.
 */
export async function versaoDoGrupo(c, grupoId, hoje = hojeNoFuso()) {
  const r = (await c.query(
    `SELECT g.nome, g.codigo, g.dono_id,
       (SELECT count(*) FROM grupo_membros m WHERE m.grupo_id = g.id) AS membros,
       (SELECT max(r.atualizado_em) FROM resumos r JOIN grupo_membros m ON m.usuario_id = r.usuario_id WHERE m.grupo_id = g.id) AS resumos,
       (SELECT count(*) FROM bichinhos b JOIN grupo_membros m ON m.usuario_id = b.usuario_id WHERE m.grupo_id = g.id) AS bichos,
       (SELECT max(b.atualizado_em) FROM bichinhos b JOIN grupo_membros m ON m.usuario_id = b.usuario_id WHERE m.grupo_id = g.id) AS bichos_em,
       (SELECT max(e.id) FROM grupo_eventos e WHERE e.grupo_id = g.id) AS evento,
       (SELECT count(*) FROM trofeus t WHERE t.grupo_id = g.id) AS trofeus
     FROM grupos g WHERE g.id = $1`,
    [grupoId],
  )).rows[0];
  if (!r) return null;
  const t = (v) => (v ? new Date(v).getTime() : 0);
  return [hoje, r.nome, r.codigo, r.dono_id, r.membros, t(r.resumos), r.bichos, t(r.bichos_em), r.evento ?? 0, r.trofeus].join('.');
}

/**
 * Quem não abriu o app hoje ainda tem o resumo de outro dia (ofensiva e % velhos).
 * Antes de mostrar o grupo, refaz o resumo dessas pessoas a partir do estado salvo.
 */
export async function refrescarResumos(c, usuarioIds, hoje = hojeNoFuso()) {
  if (!usuarioIds.length) return 0;
  const velhos = (await c.query(
    `SELECT e.usuario_id, e.estado FROM estados e LEFT JOIN resumos r ON r.usuario_id = e.usuario_id
     WHERE e.usuario_id = ANY($1) AND (r.hoje IS NULL OR r.hoje <> $2)`,
    [usuarioIds, hoje],
  )).rows;
  for (const v of velhos) await atualizarResumo(c, v.usuario_id, v.estado, hoje);
  return velhos.length;
}

// ---------- troféu da semana ----------

const diaDe = (instante) => hojeNoFuso(new Date(instante));

/**
 * Fecha as semanas que já terminaram (as duas últimas, que o resumo ainda cobre
 * por inteiro) e ainda não têm troféu. Conta quem já estava no grupo até o
 * domingo. → as semanas fechadas agora
 */
export async function fecharSemanas(c, g, membros, hoje = hojeNoFuso()) {
  const fechadas = [];
  const desde = inicioSemana(diaDe(g.criado_em));
  for (const k of [2, 1]) {
    const segunda = somaDias(inicioSemana(hoje), -7 * k);
    const domingo = somaDias(segunda, 6);
    if (domingo < desde) continue;
    const ja = (await c.query('SELECT 1 FROM trofeus WHERE grupo_id = $1 AND semana = $2', [g.id, segunda])).rows[0];
    if (ja) continue;
    const quem = membros.filter((m) => diaDe(m.entrou_em) <= domingo);
    if (!quem.length) continue;
    const placar = placarDaSemana(quem, segunda, domingo).map(({ porDia, ...l }) => l);
    const ganhou = vencedores(placar);
    const r = await c.query(
      'INSERT INTO trofeus (grupo_id, semana, resultado) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [g.id, segunda, { segunda, domingo, placar, vencedores: ganhou }],
    );
    if (r.rowCount) {
      await c.query(`INSERT INTO grupo_eventos (grupo_id, usuario_id, tipo, dados) VALUES ($1, NULL, 'trofeu', $2)`, [g.id, { semana: segunda, vencedores: ganhou }]);
      fechadas.push(segunda);
    }
  }
  return fechadas;
}

// ---------- o painel ----------

/** Os grupos da pessoa (pra escolher na aba). */
export async function listarGrupos(c, usuarioId) {
  return (await c.query(
    `SELECT g.id, g.nome, g.dono_id = $1 AS dono, (SELECT count(*) FROM grupo_membros x WHERE x.grupo_id = g.id) AS membros
     FROM grupos g JOIN grupo_membros m ON m.grupo_id = g.id WHERE m.usuario_id = $1 ORDER BY m.entrou_em`,
    [usuarioId],
  )).rows;
}

const nomeCurto = (n) => String(n || 'Alguém').trim().split(/\s+/)[0];

/**
 * Tudo que a aba Disputa mostra de um grupo. Se o navegador mandou a versão que
 * já tem e nada mudou → { igual: true } (a pergunta de tempo real fica barata).
 */
export async function painelDoGrupo(c, grupoId, usuarioId, versaoCliente = null, agora = new Date()) {
  const hoje = hojeNoFuso(agora);
  const g = await grupoDaPessoa(c, grupoId, usuarioId);
  const antes = await versaoDoGrupo(c, g.id, hoje);
  if (versaoCliente && versaoCliente === antes) return { igual: true, versao: antes };

  const membros = (await c.query(
    `SELECT u.id, u.nome, u.foto, m.entrou_em FROM grupo_membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.grupo_id = $1 ORDER BY m.entrou_em`,
    [g.id],
  )).rows;
  const ids = membros.map((m) => m.id);
  await refrescarResumos(c, ids, hoje);
  const resumos = new Map((await c.query('SELECT usuario_id, resumo FROM resumos WHERE usuario_id = ANY($1)', [ids])).rows.map((r) => [r.usuario_id, r.resumo]));
  const bichos = (await c.query('SELECT * FROM bichinhos WHERE usuario_id = ANY($1) ORDER BY criado_em', [ids])).rows.map(bichoPublico);
  const comResumo = membros.map((m) => ({ ...m, nome: nomeCurto(m.nome), resumo: resumos.get(m.id) ?? null }));
  await fecharSemanas(c, g, comResumo, hoje);

  const trofeus = (await c.query('SELECT semana, resultado FROM trofeus WHERE grupo_id = $1 ORDER BY semana DESC LIMIT 30', [g.id])).rows;
  const eventos = (await c.query(
    `SELECT e.id, e.usuario_id AS autor, e.tipo, e.dados, e.em FROM grupo_eventos e WHERE e.grupo_id = $1 ORDER BY e.id DESC LIMIT 40`,
    [g.id],
  )).rows;
  return {
    versao: await versaoDoGrupo(c, g.id, hoje),
    hoje,
    hora: horaNoFuso(agora),
    eu: usuarioId,
    grupo: { id: g.id, nome: g.nome, codigo: g.codigo, dono: g.dono_id, criadoEm: g.criado_em },
    membros: comResumo.map((m) => ({ id: m.id, nome: m.nome, foto: m.foto, entrouEm: m.entrou_em, resumo: m.resumo, bichinhos: bichos.filter((b) => b.dono === m.id) })),
    trofeus,
    eventos,
  };
}

// ---------- rotas (/api/disputa/…) ----------

/**
 * Atende uma rota da Disputa já com a pessoa identificada, dentro de uma transação.
 * → { status, corpo }. Erros esperados viram ErroDisputa (status + mensagem).
 */
export async function rotaDisputa(c, metodo, rota, url, usuarioId, corpo) {
  const p = rota.replace(/^\/api\/disputa/, '') || '/';
  let m;
  if (p === '/' && metodo === 'GET') return { status: 200, corpo: { grupos: await listarGrupos(c, usuarioId), bichinhos: await meusBichinhos(c, usuarioId) } };
  if (p === '/grupos' && metodo === 'POST') return { status: 201, corpo: { grupo: await criarGrupo(c, usuarioId, corpo?.nome) } };
  if ((m = /^\/grupos\/(\d+)$/.exec(p)) && metodo === 'GET') return { status: 200, corpo: await painelDoGrupo(c, m[1], usuarioId, url.searchParams.get('v')) };
  if ((m = /^\/grupos\/(\d+)$/.exec(p)) && metodo === 'PATCH') { await renomearGrupo(c, m[1], usuarioId, corpo?.nome); return { status: 200, corpo: { ok: true } }; }
  if ((m = /^\/grupos\/(\d+)\/link$/.exec(p)) && metodo === 'POST') return { status: 200, corpo: { codigo: await novoLink(c, m[1], usuarioId) } };
  if ((m = /^\/grupos\/(\d+)\/sair$/.exec(p)) && metodo === 'POST') return { status: 200, corpo: await sairDoGrupo(c, m[1], usuarioId) };
  if ((m = /^\/grupos\/(\d+)\/membros\/(\d+)$/.exec(p)) && metodo === 'DELETE') return { status: 200, corpo: await removerMembro(c, m[1], usuarioId, m[2]) };
  if ((m = /^\/grupos\/(\d+)\/interacoes$/.exec(p)) && metodo === 'POST') return { status: 201, corpo: await interagir(c, m[1], usuarioId, corpo) };
  if ((m = /^\/convites\/([a-z0-9]{6,20})$/i.exec(p)) && metodo === 'GET') return { status: 200, corpo: await verConvite(c, m[1], usuarioId) };
  if ((m = /^\/convites\/([a-z0-9]{6,20})$/i.exec(p)) && metodo === 'POST') {
    const r = await aceitarConvite(c, m[1], usuarioId);
    return { status: 200, corpo: { grupo: { id: r.grupo.id, nome: r.grupo.nome }, novo: r.novo } };
  }
  if (p === '/bichinhos' && metodo === 'POST') return { status: 201, corpo: { bichinho: await criarBichinho(c, usuarioId, corpo) } };
  if ((m = /^\/bichinhos\/(\d+)$/.exec(p)) && metodo === 'PATCH') return { status: 200, corpo: { bichinho: await editarBichinho(c, usuarioId, m[1], corpo) } };
  if ((m = /^\/bichinhos\/(\d+)$/.exec(p)) && metodo === 'DELETE') { await soltarBichinho(c, usuarioId, m[1]); return { status: 200, corpo: { ok: true } }; }
  return { status: 404, corpo: { erro: 'rota desconhecida' } };
}
