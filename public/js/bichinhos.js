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

/** O que vai atrás do corpo (orelhas, rabo, asas) — por espécie. c = cor, e = escura, l = clara. */
const ATRAS = {
  gato: (c, e) => `<path d="M24 38 L28 12 L46 30 Z" fill="${c}"/><path d="M76 38 L72 12 L54 30 Z" fill="${c}"/><path d="M29 31 L31 19 L40 28 Z" fill="${tom(c, 0.45)}"/><path d="M71 31 L69 19 L60 28 Z" fill="${tom(c, 0.45)}"/><path d="M80 78 q16 -4 12 -22" stroke="${e}" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  cachorro: (c, e) => `<ellipse cx="22" cy="44" rx="10" ry="19" fill="${e}" transform="rotate(18 22 44)"/><ellipse cx="78" cy="44" rx="10" ry="19" fill="${e}" transform="rotate(-18 78 44)"/><path d="M80 80 q14 -2 12 -16" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  raposa: (c, e) => `<path d="M22 42 L24 8 L46 30 Z" fill="${c}"/><path d="M78 42 L76 8 L54 30 Z" fill="${c}"/><path d="M27 32 L28 17 L39 28 Z" fill="#2b1d1a"/><path d="M73 32 L72 17 L61 28 Z" fill="#2b1d1a"/><path d="M76 84 q26 -6 18 -30 q-12 10 -20 18 Z" fill="${c}"/><path d="M92 58 q2 -6 2 -4 q-6 6 -10 8 Z" fill="#fff"/>`,
  coelho: (c, e) => `<ellipse cx="38" cy="16" rx="7" ry="20" fill="${c}"/><ellipse cx="62" cy="16" rx="7" ry="20" fill="${c}"/><ellipse cx="38" cy="18" rx="3.5" ry="14" fill="${tom(c, 0.5)}"/><ellipse cx="62" cy="18" rx="3.5" ry="14" fill="${tom(c, 0.5)}"/><circle cx="82" cy="80" r="7" fill="${tom(c, 0.6)}"/>`,
  panda: () => `<circle cx="27" cy="30" r="10" fill="#26262e"/><circle cx="73" cy="30" r="10" fill="#26262e"/>`,
  dragao: (c, e) => `<path d="M12 50 q6 -24 26 -12 q-10 4 -12 16 q-8 -6 -14 -4 Z" fill="${tom(c, 0.25)}"/><path d="M88 50 q-6 -24 -26 -12 q10 4 12 16 q8 -6 14 -4 Z" fill="${tom(c, 0.25)}"/><path d="M36 26 l4 -14 l6 12 Z" fill="${e}"/><path d="M64 26 l-4 -14 l-6 12 Z" fill="${e}"/><path d="M80 82 q16 2 14 -12 l-6 4" stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  pinguim: (c) => `<ellipse cx="17" cy="62" rx="7" ry="16" fill="${c}" transform="rotate(20 17 62)"/><ellipse cx="83" cy="62" rx="7" ry="16" fill="${c}" transform="rotate(-20 83 62)"/>`,
  axolote: (c, e) => `<g fill="${tom(c, -0.15)}"><ellipse cx="16" cy="36" rx="10" ry="4" transform="rotate(-25 16 36)"/><ellipse cx="14" cy="47" rx="10" ry="4"/><ellipse cx="17" cy="58" rx="10" ry="4" transform="rotate(25 17 58)"/><ellipse cx="84" cy="36" rx="10" ry="4" transform="rotate(25 84 36)"/><ellipse cx="86" cy="47" rx="10" ry="4"/><ellipse cx="83" cy="58" rx="10" ry="4" transform="rotate(-25 83 58)"/></g>`,
};

/** O que vai na frente do corpo (barriga, focinho, manchas) — por espécie. */
const FRENTE = {
  gato: (c) => `<ellipse cx="50" cy="74" rx="17" ry="12" fill="${tom(c, 0.4)}"/>`,
  cachorro: (c) => `<ellipse cx="50" cy="61" rx="13" ry="9" fill="${tom(c, 0.45)}"/><ellipse cx="50" cy="76" rx="16" ry="10" fill="${tom(c, 0.35)}"/>`,
  raposa: () => `<path d="M30 56 q20 26 40 0 q-6 22 -20 24 q-14 -2 -20 -24 Z" fill="#fff" opacity=".9"/>`,
  coelho: (c) => `<ellipse cx="50" cy="74" rx="16" ry="12" fill="${tom(c, 0.55)}"/>`,
  panda: () => `<ellipse cx="38" cy="50" rx="8" ry="10" fill="#26262e" transform="rotate(-20 38 50)"/><ellipse cx="62" cy="50" rx="8" ry="10" fill="#26262e" transform="rotate(20 62 50)"/>`,
  dragao: (c) => `<ellipse cx="50" cy="74" rx="16" ry="13" fill="${tom(c, 0.5)}"/><path d="M40 68 h20 M38 75 h24 M41 82 h18" stroke="${tom(c, 0.2)}" stroke-width="1.6"/>`,
  pinguim: () => `<ellipse cx="50" cy="64" rx="22" ry="24" fill="#fbfbff"/><path d="M45 58 l5 5 l5 -5 Z" fill="#ffb347"/>`,
  axolote: (c) => `<ellipse cx="50" cy="74" rx="17" ry="11" fill="${tom(c, 0.4)}"/>`,
};
