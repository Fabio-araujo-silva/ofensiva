// O Claudinho (incentivos curtos) e o horóscopo do dia pela Claude API.
// Usado pelo servidor local (server.js, chave em dados/segredos.json ou no .env) e pela versão
// online (nuvem/api.js, chave na Vercel e só pras contas liberadas).
import Anthropic from '@anthropic-ai/sdk';

const SISTEMA = `Você é o Claudinho: um mini Claude que flutua pela tela da Ofensiva, um app pessoal de hábitos com ofensivas no estilo Duolingo.
Seu papel é dar incentivo curto, caloroso e específico para a pessoa cumprir os hábitos dela.

Regras:
- Português do Brasil, tom de amigo animado e leve. Nada de sermão, culpa ou frases de coach genéricas.
- No máximo 2 frases curtas (até ~40 palavras), a não ser que a pessoa peça mais na conversa.
- Use os dados do contexto: cite números reais, o que falta, a ofensiva em jogo. Nunca invente dados.
- Considere o horário: de manhã, ajude a começar; de noite, foque no que ainda dá para fechar; de madrugada, incentive dormir.
- Se tudo já estiver feito, comemore e sugira descansar.
- No máximo 1 emoji. Sem markdown, sem listas.`;

function limparHistorico(historico) {
  const msgs = [];
  for (const m of Array.isArray(historico) ? historico.slice(-8) : []) {
    if ((m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim()) {
      msgs.push({ role: m.role, content: m.content.slice(0, 2000) });
    }
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

const SISTEMA_HOROSCOPO = `Você escreve o horóscopo chinês do dia num app pessoal de hábitos, a partir dos fatos tradicionais do calendário 干支 que receber (signo da pessoa, pilar do dia, relações entre os ramos como 六合/三合/冲/刑/害 e a interação dos cinco elementos).

Regras:
- Português do Brasil, tom leve, caloroso e prático. É tradição cultural e diversão, não previsão: nada de promessas, medo ou conselhos médicos/financeiros.
- Baseie-se só nos fatos recebidos; não invente outras regras astrológicas.
- Conecte com os hábitos e tarefas da pessoa quando fizer sentido.
- Responda EXATAMENTE em 4 linhas, sem markdown, cada uma com até 24 palavras:
Geral: ...
Foco: ...
Corpo: ...
Conselho: ...`;

/**
 * obterChave: () => Promise<string> | string (a chave da Anthropic, ou '' sem chave)
 * modelo: o id do modelo
 * → { falarComClaudinho({ contexto, evento, historico }), escreverHoroscopo({ fatos, contexto }) }
 */
export function criarClaude({ obterChave, modelo }) {
  const MODELO = modelo;
  let cliente = null;
  let chaveDoCliente = '';
  async function clienteClaude() {
    const chave = await obterChave();
    if (!chave) return null;
    if (!cliente || chave !== chaveDoCliente) {
      cliente = new Anthropic({ apiKey: chave, maxRetries: 1, timeout: 45_000 });
      chaveDoCliente = chave;
    }
    return cliente;
  }

  async function falarComClaudinho({ contexto, evento, historico }) {
    const client = await clienteClaude();
    if (!client) return { erro: 'sem-chave' };
    const messages = limparHistorico(historico);
    messages.push({
      role: 'user',
      content: `Contexto do app agora (JSON):\n${JSON.stringify(contexto ?? {}).slice(0, 8000)}\n\n${String(evento || 'Me dá um incentivo.').slice(0, 1500)}`,
    });
    try {
      const resp = await client.beta.messages.create({
        model: MODELO,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: SISTEMA,
        messages,
      });
      if (resp.stop_reason === 'refusal') return { erro: 'recusa' };
      const texto = resp.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('')
        .trim();
      return texto ? { texto } : { erro: 'vazio' };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return { erro: 'chave-invalida' };
      if (e instanceof Anthropic.PermissionDeniedError) return { erro: 'sem-permissao' };
      if (e instanceof Anthropic.RateLimitError) return { erro: 'limite' };
      if (e instanceof Anthropic.APIError) {
        console.error('[claudinho] erro da API', e.status, e.message);
        return { erro: 'api' };
      }
      console.error('[claudinho] falha', e?.message);
      return { erro: 'rede' };
    }
  }

  async function escreverHoroscopo({ fatos, contexto }) {
    const client = await clienteClaude();
    if (!client) return { erro: 'sem-chave' };
    try {
      const resp = await client.beta.messages.create({
        model: MODELO,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: SISTEMA_HOROSCOPO,
        messages: [{
          role: 'user',
          content: `Fatos do dia (JSON):\n${JSON.stringify(fatos ?? {}).slice(0, 6000)}\n\nHábitos e tarefas de hoje (JSON):\n${JSON.stringify(contexto ?? {}).slice(0, 4000)}`,
        }],
      });
      if (resp.stop_reason === 'refusal') return { erro: 'recusa' };
      const texto = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      const leitura = {};
      for (const linha of texto.split('\n')) {
        const m = linha.trim().replace(/^\*+|\*+$/g, '').match(/^(Geral|Foco|Corpo|Conselho)\s*:\s*(.+)$/i);
        if (m) leitura[m[1].toLowerCase()] = m[2].replace(/\*+/g, '').trim();
      }
      return leitura.geral ? { leitura } : { erro: 'formato' };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return { erro: 'chave-invalida' };
      if (e instanceof Anthropic.RateLimitError) return { erro: 'limite' };
      if (e instanceof Anthropic.APIError) {
        console.error('[horoscopo] erro da API', e.status, e.message);
        return { erro: 'api' };
      }
      return { erro: 'rede' };
    }
  }

  return { falarComClaudinho, escreverHoroscopo };
}
