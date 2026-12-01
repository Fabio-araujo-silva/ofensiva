// Função da Vercel: toda a /api da versão online.
import { tratar } from './api.js';

export default function handler(req, res) {
  return tratar(req, res);
}
