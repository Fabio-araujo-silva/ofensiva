# 🔥 Ofensiva

Rastreador de hábitos **local**, em tema escuro, com ofensivas no estilo Duolingo e o ano inteiro num mapa de calor: cada hábito tem o seu gráfico, e cada quadradinho fica mais colorido conforme o quanto você cumpriu naquele dia.

![Ofensiva](docs/tela.png)

## O que tem

- **Onboarding**: cada pessoa monta os próprios hábitos. Dá pra partir de sugestões (água, passos, estudo, treino, leitura, sono, meditação, idioma, projeto pessoal…) e ajustar as metas, ou criar do zero.
- **4 tipos de hábito**:
  - **Número com meta**: água em ml, passos, minutos de estudo, horas de sono. Tem botões de `+`, valor exato com um clique e cronômetro opcional. Aceita métricas alternativas (ex.: *ler 2 páginas **ou** ouvir 10 min de audiobook*). A meta também pode ser um **teto** com o total **digitado** do dia (ex.: dieta de *até 2.000 kcal*: ficou dentro, conta; passou, a barra fica vermelha e a ofensiva não fecha). Ou as métricas podem **somar para uma meta única**, cada uma valendo um tanto (ex.: *cardio de 500 kcal* com passos × 0,04 + andares de escada × 3): o cartão mostra o total, quanto cada uma rendeu e quanto ainda falta em cada.
  - **Checklist**: um hábito com várias partes (ex.: idioma = app + flashcards + leitura). Quanto mais você marca, mais colorido fica o dia.
  - **Sim ou não**: com etiquetas opcionais (ex.: Push/Pull/Legs) e **dia de descanso**, que não quebra a ofensiva.
  - **Níveis**: nada / um pouco / tudo, com campo de anotação.
- **Três ofensivas: Estudo, Treino e Dieta**: cada hábito conta para um macro (o app adivinha pelo nome e pela unidade — Chinês, Estudar e Leitura → Estudo; Academia e Cardio → Treino; Dieta, Água e Creatina → Dieta — e dá pra trocar ou deixar de fora no editor do hábito). Cada macro tem a própria chama, o próprio recorde e o % do dia; o cartão compara os três (quem puxa e quem segura o dia) e a semana mostra três barrinhas por dia. No topo ficam as três chamas pequenas. A ofensiva de cada hábito continua nos chips.
- **Dieta**: uma aba com o **saldo do dia** (déficit ou superávit: comeu × gastou × meta, e quanto isso vale em gordura, 7.700 kcal = 1 kg), o **gasto em parcelas** (basal pela Mifflin-St Jeor, dia a dia, digestão por macro, passos, escadas e treino), os **macros** em anéis contra as metas (com cálculo pelo peso: 2 g/kg de proteína, 0,8 g/kg de gordura), a **água** num copo que enche, a **creatina** com os dias seguidos, as **comidas** por refeição e a semana com o acumulado. As contas vêm do Shape; se o Shape mandar o dia, vale o dele.
- **Treino**: importe as rotinas do **Hevy** — pelo CSV da exportação (grátis) ou pela API com a chave do Hevy Pro (a chave fica só no aparelho) —, monte o **plano da semana**, escolha o treino do dia, marque os exercícios e **conclua**: o hábito da academia é marcado com a rotina como etiqueta. O **GymRats** não tem API aberta: o botão "Check-in pro GymRats" monta a imagem e o texto do treino e abre o compartilhar do celular.
- **Disputa** (só no app online): grupos com **nome e link de convite** (2 a 20 pessoas). Cada um vê as 3 ofensivas e o % de cada macro dos outros, mais um resumo do dia (kcal × meta, nome do treino, horas de estudo) — os hábitos e as comidas continuam privados. Tem o **placar da semana ao vivo** (média do % dos 3 macros em cada dia, de segunda a domingo; macro sem hábito conta 0), **você × amigo** macro a macro, o **mural** do que acontece e a **arena dos bichinhos**: cada pessoa adota até 3 (8 espécies, cores e acessórios), que crescem com a soma das ofensivas (filhote → jovem → adulto → lenda), ficam de humor conforme o dia do dono e brincam entre si; tocar num bichinho faz carinho, cutuca, torce, provoca ou faz festa, e o dono vê na hora. Domingo à meia-noite quem tiver a maior média leva o **troféu** (empate divide), com **cerimônia de premiação** no pódio. Tudo atualiza sozinho a cada poucos segundos.
- **Ofensiva estilo Duolingo**: a semana com as chamas, recorde, dias perfeitos e a ofensiva de cada hábito.
- **Ano em revisão**: um mapa de calor por hábito, mais um da ofensiva geral. Passe o mouse para ver o detalhe do dia, clique para abrir e editar aquele dia.
- **Voltar no tempo**: esqueceu de registrar ontem? O seletor de dia no topo (`‹ dia ›`, calendário ou as bolinhas da semana) abre qualquer dia passado: o registro e as tarefas passam a ser os daquele dia, o cartão da ofensiva passa a mostrar o progresso daquele dia (quanto falta para ele acender e até onde a chama iria), a ofensiva se recalcula na hora e o botão **+ sessão** lança o estudo que ficou sem pomodoro, com a matéria. **Voltar pra hoje** fica sempre à vista.
- **Tarefas do dia**: elas somem à meia-noite. Só segue para o dia seguinte a tarefa em que você clicar no 📌 (e o 📌 vale por uma virada; no outro dia você decide de novo). O botão **→S** manda uma tarefa para a semana.
- **Tarefas da semana**: valem de segunda a domingo e vão **ficando mais vermelhas** conforme a semana passa. No fim da semana, só seguem para a próxima as que você marcar com **↻**; as que acumulam já começam mais "quentes". O botão **→H** traz uma tarefa para hoje.
- **Pomodoro com tags de matéria**: modo foco em tela cheia, com anel animado, ciclos, pausa curta e longa, modo livre (cronômetro), presets 25/5, 50/10 e 90/15, **pausa rápida 🚻** (pausa alguns minutos e retoma sozinha), notificação, título da aba com o tempo e uma pílula flutuante quando minimizado. O botão **■ encerrar** termina a fase antes do tempo: o foco registra os minutos feitos e conta o ciclo (menos de 1 min não conta), e um aviso diz o que aconteceu. Cada sessão registra a matéria (e o assunto), e os minutos somam sozinhos no seu hábito de estudo. Tem estatísticas de hoje e da semana por matéria.
- **Estéticas por matéria**: Chinês (vermelho e dourado, mostrador com as 12 horas chinesas 子丑寅卯…, 专注/休息), Matemática (papel quadriculado e ∑∫π flutuando), Código/IA (terminal neon), Bio/DNA (A·T·C·G) e Visualização (cores vivas). O tema é escolhido automaticamente pelo nome da matéria e dá pra trocar.
- **Visual de vidro líquido, pensado primeiro para o celular**: no celular o menu vira uma barra de abas flutuante no rodapé (que se recolhe ao descer) e as janelas viram folhas que sobem; no computador fica uma cápsula no topo, com uma lente que desliza até a seção da vez. Ao rolar, os cartões sobem e aparecem e o fundo de luz desliza devagar. Tudo foi medido para rodar a 60 fps num notebook com Intel UHD, inclusive com a aceleração de hardware do Chrome desligada.
- **Matérias**: uma seção (`#materias`) para organizar cada matéria da faculdade em assuntos e subtópicos, marcando o que já viu. Colar uma lista cria vários de uma vez (útil para copiar a ementa). O 🍅 de um assunto abre o modo foco direto nele.
- **Agenda**: uma seção (`#agenda`) com o calendário do mês para anotar eventos importantes, tanto os que vêm ("em 12 dias") quanto os que já aconteceram ("há 2 anos"), com hora opcional e repetição anual para aniversários. Junto fica a lista de **filmes pra assistir**: dá pra marcar um dia (ele aparece no calendário), marcar como assistido e dar nota de 1 a 5 ★.
- **Mapa do HSK** (opcional, na seção Matérias): as 11.000 palavras do HSK 3.0 num mapa, um bloco por nível e uma célula por palavra, acesa conforme você estuda no Anki (madura, aprendendo ou nunca vista). Passe o mouse ou toque numa célula pra ver a palavra. Pra ligar, aponte `OFENSIVA_ANKI` no `.env` para o `collection.anki2` do seu perfil (as notas precisam da etiqueta de nível `HSK3.0::1` … `HSK3.0::7-9`). O servidor só lê uma cópia da coleção: ao abrir e depois a cada 15 min, se o Anki mudou ou o dia virou. `npm run hsk:diario` faz uma leitura avulsa (bom pra uma tarefa agendada diária). Pra ver o mapa **no app online**, gere a chave do PC em Ajustes no app online e cole `OFENSIVA_NUVEM_URL`/`OFENSIVA_NUVEM_TOKEN` no `.env`: o PC passa a enviar cada leitura pra sua conta. Precisa do Node 22.5+.
- **Ligação com o Shape** (opcional, só no app online): o [Shape](https://github.com/Fabio-araujo-silva/shape), um diário de dieta, manda os totais do dia e a Ofensiva marca sozinha os hábitos que combinam: as calorias da dieta, a água, os passos e os andares do cardio e o treino. Os hábitos são achados pelo formato (a unidade da métrica e o nome), então funciona com os que você criou. O que você marcar direto aqui nunca diminui por causa dele. Pra ligar, grave o mesmo segredo em `OFENSIVA_SHAPE_SEGREDO` no servidor da Ofensiva e em `SHAPE_OFENSIVA_SEGREDO` no do Shape.
- **Horóscopo chinês do dia**: seu animal e elemento pelo ano de nascimento (o ano vira no 立春, ~4/fev); o pilar do dia (干支); as relações tradicionais entre o animal do dia e o seu (六合, 三合, 冲, 刑, 害); e a interação dos cinco elementos. Com chave da API, o Claudinho escreve a leitura do dia ligando com os seus hábitos.
- **Provérbio chinês do dia**: hanzi, pinyin, tradução e uma lição pra levar pra vida. Tem o modo "tentar ler primeiro", que borra o pinyin e a tradução até você clicar.
- **Claudinho**: um mini Claude que passeia pela tela. Ele reage quando você fecha um hábito ou garante a ofensiva, e você pode conversar com ele. Com uma chave da API da Anthropic ele lê o seu dia e responde de forma específica; sem chave, usa frases prontas.

## Seus dados (e como não perder nada)

Tudo fica no seu computador, em `dados/estado.json` (nunca vai para o git). Para não perder nada:

- **Gravação atômica**: escreve num arquivo temporário e troca de uma vez; se o PC desligar no meio, o arquivo anterior continua inteiro.
- **Backups em `dados/backups/`**: um por dia (últimos 120 dias) e **um por mês para sempre**.
- **Snapshot de proteção** (`protecao-*.json`) antes de qualquer gravação que diminua os dados, como apagar um hábito ou um import errado.
- **Nunca troca dados por um estado vazio**: o servidor recusa.
- **Arquivo corrompido?** Ele é separado e o app se recupera sozinho do backup mais novo.
- **Servidor fora do ar?** O navegador guarda suas mudanças e as reenvia quando ele voltar.
- **Cópia em outro lugar**: defina `OFENSIVA_BACKUP_EXTRA` (por exemplo, uma pasta do OneDrive ou do Google Drive) para espelhar o estado e os backups lá também.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 20.12 ou mais novo.

```bash
git clone https://github.com/Fabio-araujo-silva/ofensiva.git
cd ofensiva
npm install
npm start
```

Abra **http://localhost:4848**. No Windows, dá pra dar dois cliques em `iniciar.bat`: se o servidor já estiver no ar, ele só abre a página; se não, sobe o servidor e abre o navegador assim que estiver pronto. Para um atalho na Área de Trabalho, aponte para o `iniciar.bat` (o ícone está em `docs/ofensiva.ico`).

### Claudinho com a Claude API (opcional)

Cole sua chave em **Ajustes → Claudinho**, ou crie um `.env` a partir do `.env.example`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

A chave fica só na sua máquina e as chamadas saem do servidor local, nunca do navegador. O modelo padrão é o `claude-opus-5-5` (troque com `CLAUDE_MODELO`). Cada fala é curta, então o custo por mensagem é de frações de centavo.

### Ver com dados de exemplo

```bash
npm run demo
```

Sobe em **http://localhost:4849** com uns 10 meses de dados inventados, numa pasta separada (`dados-demo/`). Seus dados de verdade não são tocados.

### Ver a Disputa no computador

```bash
npm run disputa:dev
```

Sobe a versão online inteira em **http://localhost:4850/?quem=ana**, com banco em memória e três contas de mentira (`?quem=ana`, `?quem=bia`, `?quem=caio`; abra duas abas pra ver o tempo real). O Caio é um robô que marca hábitos e cutuca os bichinhos de tempos em tempos. Nada vai pro banco de verdade.

## Configuração

| Variável | Padrão | Para quê |
|---|---|---|
| `PORTA` | `4848` | porta do servidor |
| `HOST` | `127.0.0.1` | troque para `0.0.0.0` para abrir no celular pela rede local (sem senha!) |
| `OFENSIVA_DADOS` | `dados` | pasta dos dados |
| `ANTHROPIC_API_KEY` | — | chave do Claudinho |
| `CLAUDE_MODELO` | `claude-opus-5-5` | modelo do Claudinho |
| `OFENSIVA_BACKUP_EXTRA` | — | pasta extra para espelhar estado e backups (ex.: OneDrive) |

## Estrutura

```
server.js            servidor HTTP (estáticos + /api/estado + /api/claudinho)
public/
  index.html, estilo.css
  js/app.js          telas: ofensiva, provérbio, registro, tarefas, ano
  js/habitos.js      modelo: progresso, ofensivas, descrições (sem DOM)
  js/onboarding.js   boas-vindas e escolha dos hábitos
  js/ajustes.js      ajustes e editor de hábito
  js/claudinho.js    o mascote e as falas
  js/semana.js       tarefas da semana
  js/pomodoro.js     pomodoro, modo foco e estatísticas
  js/movimento.js    movimento ao rolar: menu com lente, fundo que desliza, cartões que surgem
  js/temas.js        estéticas do modo foco por matéria
  js/materias.js     aba de matérias, assuntos e subtópicos
  js/agenda.js       aba agenda: calendário de eventos e filmes pra assistir
  js/macros.js       os 3 macros (Estudo, Treino, Dieta): % do dia, ofensivas, comparação (sem DOM)
  js/trio.js         o cartão das 3 ofensivas
  js/nutri.js        contas da dieta: consumo, gasto, saldo, água e creatina (sem DOM)
  js/dieta.js        aba Dieta
  js/treino.js       Hevy (CSV e API), plano e treino do dia (sem DOM)
  js/treino-ui.js    aba Treino e o check-in pro GymRats
  js/resumo.js       o resumo público que os amigos veem (sem DOM)
  js/placar.js       placar e troféu da semana (sem DOM)
  js/bichinhos*.js   os bichinhos: dados, humor, crescimento e o desenho em SVG
  js/disputa.js      aba Disputa: grupos, convite, arena, placar, mural, troféus, cerimônia
  js/hsk.js          mapa do HSK (lê o Anki pelo servidor)
  js/horoscopo.js    calendário 干支 e relações do horóscopo chinês
  js/proverbios.js   70+ provérbios com pinyin e tradução
  js/sugestoes.js    sugestões do onboarding
scripts/demo.mjs     dados de exemplo
scripts/disputa-dev.mjs  a versão online no computador, pra testar a Disputa
nuvem/disputa.js     grupos, convites, bichinhos, tempo real e troféus no servidor
```

## Licença

MIT
