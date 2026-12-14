// Desenho dos bichinhos (SVG feito à mão, viewBox 0 0 100 100): corpo redondinho,
// orelhas/detalhes de cada espécie, a cor escolhida, o acessório e a carinha do
// humor. Sem imagens externas: leve e nítido em qualquer tamanho.
import { ESPECIES } from './bichinhos-dados.js';

/** Clareia (f > 0) ou escurece (f < 0) uma cor #rrggbb. */
export function tom(hex, f) {
  const n = parseInt(String(hex).slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f)));
  return `#${ch.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
