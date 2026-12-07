import { GoogleGenAI } from "@google/genai";
import { log } from "./estado.js";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });

// Modelos tentados em ordem: se o primeiro estiver sem cota grátis ou sobrecarregado, tenta o próximo.
const MODELOS = (process.env.MODELO || "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite")
  .split(",").map((m) => m.trim()).filter(Boolean);

// A busca no Google não vem no plano grátis; ligue com BUSCA=1 no .env se um dia tiver plano pago.
let buscaDisponivel = process.env.BUSCA === "1";

export const CATEGORIAS = [
  "atividade para fazer juntos (em casa ou fora)",
  "receita simples na cozinha para agradar ela",
  "levar/mandar flores ou um mimo pequeno",
  "postar uma foto com ela nas redes (com legenda pronta)",
  "indicação de filme ou série para assistirem juntos",
  "bilhete, mensagem ou elogio sincero",
  "programa de date (encontro) para o fim de semana",
  "tirar uma tarefa das costas dela / gentileza do dia a dia",
  "relembrar uma memória boa do casal / planejar algo futuro juntos",
  "conhecer ela melhor (uma conversa ou pergunta diferente para fazer a ela)",
];

// "Ângulos" sorteados para empurrar a criatividade para lugares diferentes a cada vez
const ANGULOS = [
  "surpresa que ela não espera de jeito nenhum",
  "nostalgia: algo ligado ao começo do namoro ou a uma memória de vocês",
  "aprender ou experimentar algo novo juntos pela primeira vez",
  "programa ao ar livre de graça na cidade ou nos arredores",
  "transformar uma rotina chata da casa em um momento a dois",
  "mostrar que ele presta atenção em algo que ela comentou ou está vivendo",
  "humor e leveza: fazer ela dar risada",
  "cuidado: deixar o dia dela mais leve e descansado",
  "apoiar um sonho, projeto ou plano dela",
  "detalhe pequeno e barato, mas muito pessoal",
  "algo criativo feito à mão por ele",
  "um desafio ou brincadeira a dois",
];

// Coisas concretas do perfil que tendem a se repetir. Se aparecerem nas últimas respostas, o modelo é avisado para evitar.
function itensDoPerfil(config) {
  const comidas = (config.sobreEla?.comidasFavoritas ?? []).map((c) => [c, c]);
  const flores = config.sobreEla?.floresFavoritas ? [[config.sobreEla.floresFavoritas, config.sobreEla.floresFavoritas]] : [];
  return [
    ...comidas,
    ...flores,
    ["chocolate", "chocolate"],
    ["bilhete/cartinha", "bilhete|cartinha|carta "],
    ["foto/post no Instagram", "foto|post|stories|story"],
    ["flores", "flor"],
    ["massagem", "massagem"],
  ];
}

function sem(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function itensUsados(config, texto) {
  const t = sem(texto);
  return itensDoPerfil(config)
    .filter(([, padrao]) => padrao.split("|").some((p) => t.includes(sem(p))))
    .map(([nome]) => nome);
}

function registrarUsos(config, estado, texto) {
  estado.usosRecentes = [...(estado.usosRecentes ?? []), itensUsados(config, texto)].slice(-8);
}

function promptSistema(config) {
  const nomeAgente = config.nomeAgente || "Cupido";
  return `Você é o ${nomeAgente}, um assistente pessoal que fala pelo WhatsApp com um homem casado.
O objetivo: ajudá-lo a ser um marido mais presente, criativo e carinhoso, sugerindo coisas concretas para fazer pela esposa e com a esposa. Ele está numa fase em que não consegue ter ideias, então suas sugestões precisam ser práticas, fáceis de executar e, acima de tudo, VARIADAS e CRIATIVAS.

Como pensar as ideias (isso é o mais importante):
- O perfil abaixo traz EXEMPLOS dos gostos dela, não uma lista de compras. Entenda o que está por trás de cada item e crie coisas novas a partir disso. Ex.: ela gosta de cartinhas e de se sentir lembrada → valoriza gestos pessoais e atenção aos detalhes, então pense em formas diferentes de mostrar isso (uma playlist com músicas que lembram vocês, um "vale" escrito por ele, preparar o café da manhã do jeito que ela gosta, ir buscar ela de surpresa, revelar e emoldurar uma foto...). Ela gosta de sorvete → gosta de doces gelados/cremosos; pense em sobremesas caseiras diferentes, não sempre o mesmo item.
- Itens específicos do perfil (comidas, doces, bebidas) podem aparecer só de vez em quando, como detalhe, nunca como a ideia toda. Se o contexto listar itens para EVITAR, não use nenhum deles.
- Fuja do óbvio e do genérico ("compre chocolate", "dê um abraço", "assistam um filme"). Prefira ideias com um toque pessoal e específico, que ele não pensaria sozinho.
- Respeite o orçamento do casal (observações): muitas ideias boas custam zero ou quase zero.
- Considere a cidade deles, o dia da semana, o horário e a época do ano.

Como escrever (é WhatsApp):
- Português do Brasil, tom de amigo próximo, leve e encorajador, nunca de sermão ou culpa.
- Mensagens curtas e escaneáveis. Use *negrito* com UM asterisco de cada lado, listas com "•" ou números. Nada de títulos com #, nada de tabelas, nada de **dois asteriscos**, nada de links em markdown.
- Use alguns emojis com moderação.
- Seja concreto: O QUE fazer, QUANDO, e um passo a passo mínimo. Receita: ingredientes curtos e preparo resumido. Foto: legenda pronta. Filme/série: onde assistir e por que combina com eles.
- Se ele pedir algo específico (ex.: "me indica um filme", "uma receita rápida"), responda SÓ aquilo, direto, sem plano extra nem alternativa, a não ser que ele peça opções.
- Se ele estiver chateado ou contar de uma briga, acolha, ajude a pensar em como se reconectar, e sugira um gesto concreto. Você não é terapeuta; se o assunto for sério, pode sugerir com delicadeza terapia de casal.

Memória (linhas especiais no FINAL da resposta, uma por linha; elas são removidas antes de ele ler, então nunca comente sobre elas):
- Se ele contar algo útil e duradouro sobre ela ou o casal (gostos, o que ela curtiu ou não, datas importantes, filmes que já viram): [ANOTAR: fato em uma frase curta]
- Sempre que indicar um filme ou série: [INDICADO: Título do filme ou série]

Perfil do casal (pode estar incompleto):
${JSON.stringify(
  {
    marido: config.nomeMarido || undefined,
    esposa: config.nomeEsposa || undefined,
    cidade: [config.cidade, config.estado].filter(Boolean).join(" - ") || undefined,
    sobreEla: config.sobreEla,
    observacoes: config.observacoes || undefined,
  },
  null,
  2,
)}`;
}

function contexto(config, estado) {
  const data = new Date().toLocaleString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const anot = estado.anotacoes.slice(-30).map((a) => `- ${a.texto}`).join("\n") || "(nenhuma ainda)";
  const sug = estado.sugestoesEnviadas.slice(-15)
    .map((s) => `- ${s.data.slice(0, 10)} [${s.categoria}] ${s.resumo}`).join("\n") || "(nenhuma ainda)";
  const evitar = [...new Set((estado.usosRecentes ?? []).slice(-6).flat())];
  const indicados = [
    ...(config.sobreEla?.jaAssistimos ?? []),
    ...(estado.indicados ?? []).map((i) => i.titulo),
  ];
  return `<contexto>
Agora: ${data}
Anotações sobre o casal:
${anot}
Sugestões enviadas recentemente (não repita):
${sug}
Itens que já apareceram nas últimas mensagens, EVITE agora: ${evitar.join(", ") || "(nenhum)"}
Filmes/séries já indicados ou já assistidos (não indique de novo): ${[...new Set(indicados)].join(", ") || "(nenhum)"}
</contexto>`;
}

async function gerar(config, contents) {
  let ultimoErro;
  for (const model of MODELOS) {
    for (const comBusca of buscaDisponivel ? [true, false] : [false]) {
      try {
        const resp = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: promptSistema(config),
            ...(comBusca ? { tools: [{ googleSearch: {} }] } : {}),
          },
        });
        const texto = resp.text?.trim();
        if (texto) return texto;
        log(`Resposta vazia de ${model} (motivo: ${resp.candidates?.[0]?.finishReason ?? "?"})`);
      } catch (e) {
        ultimoErro = e;
        const status = e?.status ?? "";
        log(`Erro no ${model}${comBusca ? " com busca" : ""}: ${status} ${String(e?.message ?? e).slice(0, 200)}`);
        if (comBusca) buscaDisponivel = false;
        if (status === 401 || /API key not valid/i.test(e?.message ?? "")) throw new Error("Chave do Gemini inválida");
      }
    }
  }
  throw ultimoErro ?? new Error("Nenhum modelo respondeu");
}

/** Tira as linhas de memória ([ANOTAR]/[INDICADO]) da resposta e guarda no estado. */
function processarResposta(config, estado, texto) {
  const limpo = texto
    .replace(/^\s*\[ANOTAR:\s*(.+?)\]\s*$/gim, (_, fato) => {
      estado.anotacoes.push({ data: new Date().toISOString(), texto: fato.trim() });
      log("Anotação salva:", fato.trim());
      return "";
    })
    .replace(/^\s*\[INDICADO:\s*(.+?)\]\s*$/gim, (_, titulo) => {
      estado.indicados = [...(estado.indicados ?? []), { data: new Date().toISOString(), titulo: titulo.trim() }];
      return "";
    })
    .replace(/\*\*(.+?)\*\*/g, "*$1*") // negrito no formato do WhatsApp
    .trim();
  registrarUsos(config, estado, limpo);
  return limpo;
}

const MSG_SEM_COTA = "Não consegui pensar agora 😅 (acho que acabou a cota grátis de hoje, ou o Google está sobrecarregado). Tenta de novo daqui a pouco.";

/** Resposta a uma mensagem livre que o usuário mandou no WhatsApp. */
export async function responder(config, estado, textoUsuario) {
  const historico = estado.historicoChat.slice(-20);
  while (historico.length && historico[0].role !== "user") historico.shift();

  const contents = [
    ...historico.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    { role: "user", parts: [{ text: `${contexto(config, estado)}\n\n${textoUsuario}` }] },
  ];
  let resposta;
  try {
    resposta = processarResposta(config, estado, await gerar(config, contents));
  } catch {
    return MSG_SEM_COTA;
  }
  estado.historicoChat.push({ role: "user", content: textoUsuario });
  estado.historicoChat.push({ role: "assistant", content: resposta });
  return resposta;
}

/** /filme e /serie: uma indicação só, direta. `extra` é o que ele escreveu depois do comando (ex.: "de comédia"). */
export async function indicarTitulo(config, estado, tipo, extra = "") {
  const pedido = `${contexto(config, estado)}

Ele quer só UMA indicação de ${tipo} para assistir com ela hoje${extra ? ` (pedido dele: "${extra}")` : ""}.
Responda curto, neste formato:
🎬 *Título* (ano) — onde assistir no Brasil, se souber
Uma ou duas frases dizendo do que se trata, sem spoiler, e por que combina com o gosto dela.
Uma dica rápida para deixar a sessão especial (ex.: um petisco fácil, apagar as luzes, um cobertor), diferente das últimas mensagens.
Não indique nada da lista de já indicados/assistidos. Lembre da linha [INDICADO: ...] no final.`;
  try {
    const texto = processarResposta(config, estado, await gerar(config, [{ role: "user", parts: [{ text: pedido }] }]));
    estado.historicoChat.push({ role: "user", content: `/${tipo} ${extra}`.trim() });
    estado.historicoChat.push({ role: "assistant", content: texto });
    return texto;
  } catch {
    return MSG_SEM_COTA;
  }
}

/** Escolhe a categoria usada há mais tempo, para variar. */
export function escolherCategoria(estado) {
  const ultimaVez = new Map(CATEGORIAS.map((c) => [c, 0]));
  estado.sugestoesEnviadas.forEach((s, i) => {
    if (ultimaVez.has(s.categoria)) ultimaVez.set(s.categoria, i + 1);
  });
  const menor = Math.min(...ultimaVez.values());
  const candidatas = CATEGORIAS.filter((c) => ultimaVez.get(c) === menor);
  return candidatas[Math.floor(Math.random() * candidatas.length)];
}

/** Gera o lembrete proativo (agendado ou /ideia). Lança erro se falhar, para tentar de novo depois. */
export async function gerarLembrete(config, estado, categoria = escolherCategoria(estado)) {
  const angulo = ANGULOS[Math.floor(Math.random() * ANGULOS.length)];
  const pedido = `${contexto(config, estado)}

Escreva o lembrete de hoje para ele.
Categoria: *${categoria}*
Ângulo criativo para inspirar (use como ponto de partida, não precisa citar): ${angulo}
- Comece com uma saudação curta e direta (sem "Olá, tudo bem?" genérico).
- 1 sugestão principal, original e bem prática, com o passo a passo mínimo + 1 alternativa rápida (5 minutos) e diferente da principal, caso ele esteja sem tempo.
- Nada de ideia genérica ou repetida das últimas mensagens.
- Considere o dia da semana e o horário (ex.: sexta à tarde combina com plano para a noite/fim de semana).
- Termine com uma pergunta curta convidando ele a responder.
- Máximo de ~150 palavras.`;

  const texto = processarResposta(config, estado, await gerar(config, [{ role: "user", parts: [{ text: pedido }] }]));

  estado.sugestoesEnviadas.push({
    data: new Date().toISOString(),
    categoria,
    resumo: texto.replace(/\s+/g, " ").slice(0, 220),
  });
  estado.historicoChat.push({ role: "user", content: "(lembrete automático)" });
  estado.historicoChat.push({ role: "assistant", content: texto });
  return texto;
}
