// Chave do PC: deixa o servidor local da Ofensiva (no seu computador) enviar o mapa do HSK pra
// sua conta online, sem login do Google. Só serve pra isso. No banco fica só o hash (SHA-256);
// a chave em si aparece uma vez, na hora de gerar.
import { createHash, randomBytes } from 'node:crypto';

export const hashChave = (chave) => createHash('sha256').update(String(chave)).digest('hex');

export function novaChave() {
  const chave = `ofk_${randomBytes(24).toString('base64url')}`;
  return { chave, hash: hashChave(chave) };
}

/** Grava (ou troca) a chave do PC da pessoa e devolve a chave nova. */
export async function gerarChavePc(c, usuarioId) {
  const { chave, hash } = novaChave();
  await c.query(
    `INSERT INTO chaves_pc (usuario_id, hash) VALUES ($1, $2)
     ON CONFLICT (usuario_id) DO UPDATE SET hash = EXCLUDED.hash, criado_em = now(), usado_em = NULL`,
    [usuarioId, hash],
  );
  return chave;
}
