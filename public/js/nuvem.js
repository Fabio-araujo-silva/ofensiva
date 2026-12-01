// Versão online: login com Google (pela vitrine fabio-araujo) e chamadas autenticadas.
// No modo local (npm start) NUVEM é false e nada daqui muda o comportamento.
import { h, ICONES, svg } from './util.js';

/** O build da Vercel marca o index.html com <meta name="ofensiva-nuvem">. */
export const NUVEM = !!document.querySelector('meta[name="ofensiva-nuvem"]');

export class SemLogin extends Error {}

const fa = () => (NUVEM ? window.FaLogin : null);

export function contaAtual() {
  return fa()?.usuario() ?? null;
}

/** fetch que leva o token quando online. */
export function apiFetch(url, init) {
  const f = fa();
  return f ? f.fetch(url, init) : fetch(url, init);
}

/** Chave de localStorage separada por conta (duas pessoas no mesmo navegador não se misturam). */
export function chaveLocal(base) {
  const u = contaAtual();
  return u ? `${base}:${u.email}` : base;
}

export function entrar(op) {
  fa()?.entrar(op);
}

export function sair() {
  fa()?.sair({ tudo: true });
}

/** Avisa o servidor que esta visita começou (vai pro painel do admin: quem, quando, como). */
export function registrarEntrada() {
  const f = fa();
  if (!f) return;
  apiFetch('/api/entrada', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ acabouDeEntrar: !!f.acabouDeEntrar }),
  }).catch(() => {});
}

const G = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>';

/** Tela de entrada (no lugar do app) quando não há login. */
export function telaEntrar() {
  const f = fa();
  const erro = f?.erro === 'cancelado' ? 'Login cancelado. Quando quiser, é só tentar de novo.' : null;
  const botao = h('button', { class: 'btn-primario btn-google', onClick: () => entrar() });
  botao.innerHTML = `${G}<span>Entrar com Google</span>`;
  const fogo = h('span', { class: 'marca-fogo fogo aceso entrar-fogo' });
  fogo.innerHTML = ICONES.fogo;
  document.body.replaceChildren(
    h('main', { class: 'tela-entrar' },
      h('div', { class: 'entrar-cartao' },
        fogo,
        h('h1', null, 'ofensiva'),
        h('p', { class: 'entrar-frase' }, 'Seus hábitos, a sua chama e o ano inteiro num mapa de calor. Entre pra ver a sua.'),
        f ? botao : h('p', { class: 'ajuda' }, 'Não consegui carregar o login (sem internet?). Recarregue a página.'),
        erro && h('p', { class: 'ajuda' }, erro),
        h('p', { class: 'ajuda entrar-nota' }, 'Cada conta tem a própria ofensiva, salva na nuvem. Ninguém vê os hábitos de ninguém.'))),
  );
}

/** Bloco "Conta" dos Ajustes (só online). */
export function blocoConta(conta) {
  const u = contaAtual();
  if (!u) return null;
  const foto = u.foto ? h('img', { class: 'conta-foto', src: u.foto, alt: '', referrerpolicy: 'no-referrer' }) : null;
  return h('div', { class: 'bloco' },
    h('h4', null, 'Conta'),
    h('div', { class: 'linha conta-linha' }, foto, h('div', { class: 'cresce' }, h('b', null, u.nome || u.email), h('div', { class: 'ajuda' }, u.email))),
    h('div', { class: 'linha' },
      h('button', { class: 'btn-secundario', onClick: () => entrar({ trocar: true }) }, 'Trocar de conta'),
      h('button', { class: 'btn-texto btn-perigo', onClick: () => sair() }, svg(ICONES.x), 'Sair'),
      conta?.admin && h('a', { class: 'btn-secundario', href: '/admin' }, 'Painel do admin')));
}
