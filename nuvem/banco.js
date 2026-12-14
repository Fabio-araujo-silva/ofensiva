// Banco da versão online (Postgres/Neon). O modo local (npm start) não usa nada daqui.
import pg from 'pg';

pg.types.setTypeParser(20, (v) => Number(v)); // BIGINT/COUNT(*) como número

const MIGRACAO = `
CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  sub TEXT UNIQUE,
  email TEXT UNIQUE NOT NULL,
  nome TEXT,
  foto TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  primeiro_login TIMESTAMPTZ,
  ultimo_acesso TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS estados (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  estado JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS estados_historico (
  id BIGSERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  estado JSONB NOT NULL,
  motivo TEXT NOT NULL,
  em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estados_historico_usuario ON estados_historico(usuario_id, em DESC);
CREATE TABLE IF NOT EXISTS acessos (
  id BIGSERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  em TIMESTAMPTZ NOT NULL DEFAULT now(),
  como TEXT NOT NULL,
  pais TEXT,
  regiao TEXT,
  cidade TEXT,
  navegador TEXT,
  dispositivo TEXT
);
CREATE INDEX IF NOT EXISTS acessos_em ON acessos(em DESC);
CREATE TABLE IF NOT EXISTS chaves_pc (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  hash TEXT UNIQUE NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_em TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS hsk_mapas (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  mapa JSONB NOT NULL,
  enviado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS integracao_shape (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  dados JSONB NOT NULL,
  em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, dia)
);
CREATE TABLE IF NOT EXISTS resumos (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  hoje TEXT NOT NULL,
  resumo JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grupos (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  codigo TEXT UNIQUE NOT NULL,
  dono_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grupo_membros (
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  entrou_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (grupo_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS grupo_membros_usuario ON grupo_membros(usuario_id);
CREATE TABLE IF NOT EXISTS bichinhos (
  id SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  especie TEXT NOT NULL,
  nome TEXT NOT NULL,
  cor TEXT NOT NULL,
  acessorio TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bichinhos_usuario ON bichinhos(usuario_id);
CREATE TABLE IF NOT EXISTS trofeus (
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  semana TEXT NOT NULL,
  resultado JSONB NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (grupo_id, semana)
);
CREATE TABLE IF NOT EXISTS grupo_eventos (
  id BIGSERIAL PRIMARY KEY,
  grupo_id INTEGER NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  usuario_id INTEGER REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  dados JSONB NOT NULL DEFAULT '{}',
  em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS grupo_eventos_grupo ON grupo_eventos(grupo_id, id DESC);
-- fotos do corpo: só a própria pessoa vê (nunca entram no estado, no resumo nem na Disputa)
CREATE TABLE IF NOT EXISTS fotos (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  tipo TEXT NOT NULL,
  dados BYTEA NOT NULL,
  tipo_mini TEXT NOT NULL,
  mini BYTEA NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fotos_usuario ON fotos(usuario_id, dia DESC);
`;

let pool = null;
let pronto = null;

export function banco() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada');
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.OFENSIVA_PG_CONEXOES) || 3, // cada função da Vercel tem o próprio pool
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: /sslmode=disable/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: true },
  });
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query('SELECT pg_advisory_lock(4848)');
      await c.query(MIGRACAO);
    } finally {
      await c.query('SELECT pg_advisory_unlock(4848)').catch(() => {});
      c.release();
    }
  })().catch((e) => {
    pronto = null;
    throw e;
  });
  return pronto.then(() => pool);
}

/** Roda f dentro de uma transação. */
export async function transacao(f) {
  const p = await banco();
  const c = await p.connect();
  try {
    await c.query('BEGIN');
    const r = await f(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
