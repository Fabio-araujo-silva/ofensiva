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

const OLHO = '#1d1b22';
/** A carinha de cada humor: olhos, boca e extras (bochecha, lágrima, zzz). */
const CARAS = {
  radiante: (boca) => `<path d="M40 43 l1.6 3.4 3.6.4 -2.7 2.4.8 3.6 -3.3-1.9 -3.3 1.9.8-3.6 -2.7-2.4 3.6-.4Z" fill="${OLHO}"/><path d="M60 43 l1.6 3.4 3.6.4 -2.7 2.4.8 3.6 -3.3-1.9 -3.3 1.9.8-3.6 -2.7-2.4 3.6-.4Z" fill="${OLHO}"/>${boca ? `<path d="M42 57 q8 10 16 0 Z" fill="#7a2730"/><path d="M45 61 q5 3 10 0" stroke="#ff8a8a" stroke-width="2" fill="none"/>` : ''}<circle cx="32" cy="56" r="4" fill="#ff8a8a" opacity=".55"/><circle cx="68" cy="56" r="4" fill="#ff8a8a" opacity=".55"/>`,
  feliz: (boca) => `<path d="M35 49 q5 -6 10 0" stroke="${OLHO}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M55 49 q5 -6 10 0" stroke="${OLHO}" stroke-width="3" fill="none" stroke-linecap="round"/>${boca ? `<path d="M43 57 q7 7 14 0" stroke="${OLHO}" stroke-width="2.6" fill="none" stroke-linecap="round"/>` : ''}<circle cx="32" cy="56" r="3.5" fill="#ff8a8a" opacity=".45"/><circle cx="68" cy="56" r="3.5" fill="#ff8a8a" opacity=".45"/>`,
  focado: (boca) => `<circle cx="40" cy="49" r="3.6" fill="${OLHO}"/><circle cx="60" cy="49" r="3.6" fill="${OLHO}"/><circle cx="41.2" cy="47.8" r="1.2" fill="#fff"/><circle cx="61.2" cy="47.8" r="1.2" fill="#fff"/><path d="M34 41 l11 3 M66 41 l-11 3" stroke="${OLHO}" stroke-width="2.6" stroke-linecap="round"/>${boca ? `<path d="M45 59 h10" stroke="${OLHO}" stroke-width="2.6" stroke-linecap="round"/>` : ''}`,
  cansado: (boca) => `<path d="M35 49 h10 M55 49 h10" stroke="${OLHO}" stroke-width="3" stroke-linecap="round"/><path d="M36 46 q4 -2 8 0 M56 46 q4 -2 8 0" stroke="${OLHO}" stroke-width="1.6" fill="none" opacity=".5"/>${boca ? `<path d="M44 59 q3 -2 6 0 q3 2 6 0" stroke="${OLHO}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : ''}<path d="M70 36 q3 5 0 7 q-3 -2 0 -7Z" fill="#8ec5f5"/>`,
  sonolento: (boca) => `<path d="M35 49 q5 4 10 0 M55 49 q5 4 10 0" stroke="${OLHO}" stroke-width="2.8" fill="none" stroke-linecap="round"/>${boca ? `<ellipse cx="50" cy="60" rx="3" ry="2.4" fill="${OLHO}"/>` : ''}<text x="70" y="30" font-size="11" font-weight="900" fill="#b3b3ec" font-family="system-ui">z</text><text x="78" y="21" font-size="8" font-weight="900" fill="#b3b3ec" font-family="system-ui">z</text>`,
  triste: (boca) => `<circle cx="40" cy="50" r="3.4" fill="${OLHO}"/><circle cx="60" cy="50" r="3.4" fill="${OLHO}"/><path d="M34 44 l10 -3 M66 44 l-10 -3" stroke="${OLHO}" stroke-width="2.4" stroke-linecap="round"/>${boca ? `<path d="M43 61 q7 -6 14 0" stroke="${OLHO}" stroke-width="2.6" fill="none" stroke-linecap="round"/>` : ''}<path d="M37 55 q2 5 0 7 q-2 -2 0 -7Z" fill="#8ec5f5"/>`,
};

/** Acessórios por cima de tudo. */
const ACESSORIO = {
  nenhum: () => '',
  laco: () => `<g transform="translate(66 24) rotate(18)"><path d="M0 0 L-11 -7 L-11 7 Z M0 0 L11 -7 L11 7 Z" fill="#ff5d8f"/><circle r="3.4" fill="#ff8fb1"/></g>`,
  oculos: () => `<g fill="none" stroke="#1d1b22" stroke-width="2.4"><circle cx="40" cy="49" r="7.5" fill="rgba(142,197,245,.25)"/><circle cx="60" cy="49" r="7.5" fill="rgba(142,197,245,.25)"/><path d="M47.5 49 h5 M32.5 47 l-6 -2 M67.5 47 l6 -2"/></g>`,
  bone: () => `<path d="M28 32 q22 -22 44 0 Z" fill="#e2453c"/><path d="M60 30 q16 -2 22 6 q-12 2 -24 -1 Z" fill="#b8322b"/><circle cx="50" cy="17" r="2.6" fill="#b8322b"/>`,
  cachecol: () => `<path d="M27 64 q23 12 46 0 l-1 8 q-22 10 -44 0 Z" fill="#4fa8e8"/><path d="M60 70 l4 18 l8 -2 l-4 -16 Z" fill="#3a8fd0"/><path d="M33 67 v6 M41 69 v6 M49 70 v6 M57 69 v6 M65 67 v6" stroke="#fff" stroke-width="1.6" opacity=".55"/>`,
  fone: () => `<path d="M24 50 q0 -34 26 -34 q26 0 26 34" stroke="#2b2b33" stroke-width="4.5" fill="none"/><rect x="17" y="44" width="11" height="16" rx="5" fill="#ff9a3c"/><rect x="72" y="44" width="11" height="16" rx="5" fill="#ff9a3c"/>`,
  faixa: () => `<path d="M24 36 q26 -10 52 0 l0 7 q-26 -10 -52 0 Z" fill="#ff5252"/><path d="M76 38 l10 6 l-3 4 Z M76 40 l8 12 l-4 2 Z" fill="#e23b3b"/>`,
};

/**
 * SVG do bichinho. b = { especie, cor, acessorio }, humor = id do humor.
 * → string SVG (pronta pra innerHTML)
 */
export function svgBichinho(b, humor = 'feliz', { titulo = '' } = {}) {
  const especie = ESPECIES.some((x) => x.id === b?.especie) ? b.especie : 'gato';
  const c = especie === 'panda' ? '#f4f4f8' : b?.cor ?? '#ff9a3c';
  const e = tom(c, -0.22);
  const corpo = especie === 'pinguim' ? '#2c2c38' : c;
  const caraDe = CARAS[humor] ?? CARAS.feliz;
  return `<svg viewBox="0 0 100 100" class="bicho-svg esp-${especie}" role="img" aria-label="${esc(titulo)}">`
    + `<ellipse cx="50" cy="94" rx="26" ry="4.5" fill="rgba(0,0,0,.28)" class="bicho-sombra"/>`
    + `<g class="bicho-corpo">`
    + (ATRAS[especie]?.(especie === 'pinguim' ? corpo : c, e) ?? '')
    + `<ellipse cx="50" cy="58" rx="32" ry="33" fill="${corpo}"/>`
    + `<ellipse cx="40" cy="38" rx="12" ry="7" fill="#fff" opacity=".18" transform="rotate(-20 40 38)"/>`
    + (FRENTE[especie]?.(c) ?? '')
    + `<ellipse cx="36" cy="90" rx="8" ry="4.5" fill="${especie === 'pinguim' ? '#ffb347' : e}"/><ellipse cx="64" cy="90" rx="8" ry="4.5" fill="${especie === 'pinguim' ? '#ffb347' : e}"/>`
    + `<g class="bicho-cara">${caraDe(especie !== 'pinguim')}</g>`
    + (ACESSORIO[b?.acessorio] ?? ACESSORIO.nenhum)()
    + `</g></svg>`;
}
