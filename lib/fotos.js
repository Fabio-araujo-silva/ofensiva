// Fotos do corpo: o que vale pro servidor local (dados/fotos) e pro online (tabela fotos).
// O navegador já manda a foto reduzida e re-codificada (sem EXIF/GPS): a grande (até ~1600 px)
// e a miniatura (~360 px), em WebP ou JPEG, como base64. Aqui só se confere e se decodifica.
import { randomBytes } from 'node:crypto';

export const MAX_FOTO = 2_500_000; // bytes da foto grande
export const MAX_MINI = 300_000; // bytes da miniatura
export const MAX_FOTOS_POR_CONTA = 300;
export const LIMITE_PEDIDO = 4_200_000; // o JSON com as duas em base64 (a Vercel aceita até 4,5 MB)

export const RX_ID = /^\d{4}-\d{2}-\d{2}_[a-z0-9]{10}$/;
const RX_DIA = /^\d{4}-\d{2}-\d{2}$/;

export class ErroFoto extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

/** Que imagem é pelos primeiros bytes (não confia no que o pedido diz). */
export function tipoDaImagem(buf) {
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

const decodificar = (b64, max, nome) => {
  if (typeof b64 !== 'string' || !b64) throw new ErroFoto(400, `${nome} ausente`);
  const buf = Buffer.from(b64.replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw new ErroFoto(400, `${nome} vazia`);
  if (buf.length > max) throw new ErroFoto(413, `${nome} grande demais`);
  if (!tipoDaImagem(buf)) throw new ErroFoto(415, `${nome}: só WebP ou JPEG`);
  return buf;
};

/** { dia, dados, mini } do pedido → { id, dia, tipo, dados: Buffer, mini: Buffer } (ou ErroFoto). */
export function lerFotoNova(corpo) {
  const dia = String(corpo?.dia ?? '');
  if (!RX_DIA.test(dia)) throw new ErroFoto(400, 'dia inválido');
  const dados = decodificar(corpo.dados, MAX_FOTO, 'foto');
  const mini = decodificar(corpo.mini, MAX_MINI, 'miniatura');
  return { id: novoId(dia), dia, tipo: tipoDaImagem(dados), tipoMini: tipoDaImagem(mini), dados, mini };
}

export function novoId(dia) {
  const letras = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return `${dia}_${[...randomBytes(10)].map((b) => letras[b % letras.length]).join('')}`;
}

/** /api/fotos/<id> → id (ou null). */
export function idDaRota(rota) {
  const m = /^\/api\/fotos\/([^/]+)$/.exec(rota);
  return m && RX_ID.test(m[1]) ? m[1] : null;
}
