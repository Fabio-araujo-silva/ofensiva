// Ligação com o Shape (o app da dieta): ele manda os totais do dia e a Ofensiva
// marca os hábitos que combinam: as calorias da dieta, a água, os passos e os
// andares do cardio e o treino.
//
// Os hábitos são achados pelo FORMATO (unidade da métrica, tipo, nome), nunca
// por id fixo: cada pessoa monta os seus.
//
// Quem manda em cada número:
//   - o que a pessoa marcou direto aqui nunca DIMINUI por causa do Shape;
//   - o que o próprio Shape mandou, ele corrige (desfez uma água lá, some aqui).
// Pra saber a diferença, guardamos o último total que o Shape mandou de cada dia.
import { createHash, timingSafeEqual } from 'node:crypto';

const sem = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O segredo que o Shape manda confere com o deste servidor? (comparação em tempo constante) */
export function segredoConfere(recebido, esperado) {
  if (!recebido || !esperado) return false;
  const a = createHash('sha256').update(String(recebido)).digest();
  const b = createHash('sha256').update(String(esperado)).digest();
  return timingSafeEqual(a, b);
}

/** Confere o que o Shape mandou e corta o que não for esperado. Devolve null se não der pra usar. */
export function lerPedido(corpo) {
  const dia = String(corpo?.dia ?? '');
  const email = String(corpo?.email ?? '').trim().toLowerCase();
  if (!DIA.test(dia) || !/^[^@\s]+@[^@\s]+$/.test(email) || email.length > 200) return null;
  const numero = (v, max) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Math.round(Number(v)))) : null);
  const totais = {};
  for (const [campo, max] of [['kcal', 30000], ['ml', 30000], ['passos', 300000], ['andares', 5000]]) {
    const v = numero(corpo[campo], max);
    if (v != null) totais[campo] = v;
  }
  // a dieta do dia por inteiro (aba Dieta): macros em gramas, o gasto e a meta de kcal
  const dieta = {};
  for (const [campo, max] of [['p', 3000], ['c', 5000], ['g', 3000], ['gasto', 20000], ['meta', 20000]]) {
    const v = numero(corpo.macros?.[campo] ?? corpo[campo], max);
    if (v != null) dieta[campo] = v;
  }
  if (Object.keys(dieta).length) totais.dieta = dieta;
  if (corpo.treino && typeof corpo.treino === 'object') {
    totais.treino = {
      feito: corpo.treino.feito === true,
      nomes: (Array.isArray(corpo.treino.nomes) ? corpo.treino.nomes : []).slice(0, 8).map((n) => String(n ?? '').slice(0, 80)),
    };
  }
  return { dia, email, em: Number(corpo.em) > 0 ? Number(corpo.em) : Date.now(), totais };
}

/** Entre os hábitos ativos, quais recebem cada número do Shape. */
export function acharHabitos(estado) {
  const ativos = (estado?.habitos ?? []).filter((h) => h && h.id && !h.arquivado);
  const numericos = ativos.filter((h) => h.tipo === 'numero' && Array.isArray(h.metricas));
  const unidade = (m) => sem(m.unidade);
  const rotulo = (h, m) => sem(`${h.nome} ${m.nome ?? ''} ${m.id}`);
  const escolher = (serve, nota = () => 0) => {
    let melhor = null;
    for (const h of numericos) {
      for (const m of h.metricas) {
        if (!m?.id || !serve(h, m)) continue;
        const n = nota(h, m);
        if (!melhor || n > melhor.n) melhor = { h, m, n };
      }
    }
    return melhor ? { h: melhor.h, m: melhor.m } : null;
  };

  // dieta: uma métrica em kcal que não seja de gasto (o cardio também fala em kcal)
  const kcal = escolher(
    (h, m) => unidade(m) === 'kcal' && !/gast|queim|cardio|exerc|treino|corrid/.test(rotulo(h, m)),
    (h, m) => (m.limite ? 2 : 0) + (/diet|calor|comid|aliment|refeic/.test(rotulo(h, m)) ? 1 : 0),
  );
  // água: em ml ou litros, com "água" no nome; sem isso, só se houver um único hábito em ml
  const liquido = (m) => ['ml', 'l', 'litro', 'litros'].includes(unidade(m));
  let agua = escolher((h, m) => liquido(m) && /agua|hidrat|water/.test(rotulo(h, m)), (h, m) => (unidade(m) === 'ml' ? 1 : 0));
  if (!agua) {
    const emMl = numericos.filter((h) => h.metricas.some((m) => m?.id && unidade(m) === 'ml'));
    if (emMl.length === 1) agua = { h: emMl[0], m: emMl[0].metricas.find((m) => m?.id && unidade(m) === 'ml') };
  }
  const passos = escolher((h, m) => /passo|step/.test(`${unidade(m)} ${rotulo(h, m)}`));
  const andares = escolher((h, m) => /andar|escada|degrau|lance/.test(`${unidade(m)} ${rotulo(h, m)}`));
  const treino = ativos.find((h) => h.tipo === 'simnao' && /academia|treino|muscula|gym|malha|workout/.test(sem(h.nome))) ?? null;
  return { kcal, agua, passos, andares, treino };
}

const vazio = (r) => !r || Object.values(r).every((v) => v === 0 || v === false || v === '' || v == null);
const igual = (a, b) => Math.abs(a - b) < 1e-6;

/**
 * Aplica os totais do Shape no dia (muda `estado` no lugar).
 * `anterior` = os totais que o Shape mandou da última vez pra esse dia (ou null).
 * → { mudou, habitos: [{ nome, valor }] } — o que ficou marcado em cada hábito achado
 */
export function aplicarShape(estado, dia, totais, anterior) {
  estado.dias = estado.dias && typeof estado.dias === 'object' ? estado.dias : {};
  const alvo = acharHabitos(estado);
  const d = (estado.dias[dia] ??= {});
  const habitos = [];
  let mudou = false;

  const gravar = (h, novo) => {
    if (vazio(novo)) delete d[h.id];
    else d[h.id] = novo;
    mudou = true;
  };
  const registro = (h) => (d[h.id] && typeof d[h.id] === 'object' ? d[h.id] : null);

  function numero(par, campo, converter = (v) => v) {
    if (!par || !(campo in totais)) return;
    const { h, m } = par;
    const rec = registro(h);
    const atual = Number(rec?.[m.id]) || 0;
    const novo = converter(totais[campo]);
    const antes = anterior && campo in anterior ? converter(anterior[campo]) : null;
    // ninguém mexeu aqui desde o último envio: vale o do Shape, inclusive pra menos
    const final = antes != null && igual(atual, antes) ? novo : Math.max(atual, novo);
    if (!igual(final, atual)) gravar(h, { ...(rec ?? {}), [m.id]: final });
    if (final > 0) habitos.push({ nome: h.nome, valor: `${final.toLocaleString('pt-BR')} ${m.unidade ?? ''}`.trim() });
  }

  numero(alvo.kcal, 'kcal');
  const emLitros = alvo.agua && sem(alvo.agua.m.unidade) !== 'ml';
  numero(alvo.agua, 'ml', emLitros ? (ml) => Math.round(ml / 100) / 10 : undefined);
  numero(alvo.passos, 'passos');
  numero(alvo.andares, 'andares');

  if (alvo.treino && totais.treino) {
    const h = alvo.treino;
    const rec = registro(h);
    if (totais.treino.feito) {
      // "Push 1" casa com a etiqueta "Push" do hábito
      const etiqueta = (Array.isArray(h.tags) ? h.tags : []).find((t) => totais.treino.nomes.some((n) => sem(n).includes(sem(t)))) ?? rec?.tag ?? '';
      if (!rec?.feito || rec.descanso || (etiqueta && rec.tag !== etiqueta)) gravar(h, { ...(rec ?? {}), feito: true, descanso: false, tag: etiqueta });
      habitos.push({ nome: h.nome, valor: etiqueta ? `feito · ${etiqueta}` : 'feito' });
    } else if (anterior?.treino?.feito && rec?.feito) {
      // o treino foi tirado no Shape, e tinha sido ele que marcou
      gravar(h, { ...rec, feito: false, tag: '' });
    }
  }

  // a aba Dieta mostra o dia do Shape inteiro (kcal, macros, gasto, meta): fica guardado à parte,
  // e é sempre a última versão que o Shape mandou (lá é a fonte da verdade da comida)
  if ('kcal' in totais || totais.dieta) {
    estado.nutricao = estado.nutricao && typeof estado.nutricao === 'object' ? estado.nutricao : {};
    estado.nutricao.dias = estado.nutricao.dias && typeof estado.nutricao.dias === 'object' ? estado.nutricao.dias : {};
    const nd = (estado.nutricao.dias[dia] ??= { itens: [] });
    const novo = { kcal: totais.kcal ?? 0, ...(totais.dieta ?? {}), ...('ml' in totais ? { ml: totais.ml } : {}) };
    // o JSONB do Postgres reordena as chaves: compara campo a campo, não o texto
    const ordenado = (o) => JSON.stringify(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
    if (ordenado(nd.shape) !== ordenado(novo)) {
      nd.shape = novo;
      mudou = true;
    }
  }

  if (!Object.keys(d).length) delete estado.dias[dia];
  return { mudou, habitos };
}
