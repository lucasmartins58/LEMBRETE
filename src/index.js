import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import wweb from "whatsapp-web.js";
import qrcodeTerminal from "qrcode-terminal";
import QRCode from "qrcode";
import { RAIZ, PASTA_DADOS, carregarConfig, carregarEstado, salvarEstado, log } from "./estado.js";
import { responder, gerarLembrete, indicarTitulo, CATEGORIAS } from "./agente.js";
import { slotPendente } from "./agenda.js";

const { Client, LocalAuth } = wweb;
const MARCA = "💌"; // toda mensagem do bot começa com isso (evita responder a si mesmo)

// ---------- só uma instância por vez ----------
const ARQ_LOCK = path.join(PASTA_DADOS, "rodando.pid");
try {
  const pid = Number(fs.readFileSync(ARQ_LOCK, "utf8"));
  if (pid && pid !== process.pid) {
    process.kill(pid, 0); // lança erro se o processo não existe
    log(`Já existe uma instância rodando (PID ${pid}). Saindo.`);
    process.exit(3);
  }
} catch { /* sem lock ou processo morto: segue */ }
fs.writeFileSync(ARQ_LOCK, String(process.pid));
const limparLock = () => { try { if (fs.readFileSync(ARQ_LOCK, "utf8") === String(process.pid)) fs.unlinkSync(ARQ_LOCK); } catch {} };
process.on("exit", limparLock);
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

if (!process.env.GEMINI_API_KEY) {
  log("ERRO: falta GEMINI_API_KEY no arquivo .env");
  process.exit(1);
}

// ---------- estado ----------
let config = carregarConfig();
const estado = carregarEstado();

// fila: processa uma coisa por vez para não embaralhar o estado
let fila = Promise.resolve();
const enfileirar = (fn) => (fila = fila.then(fn).catch((e) => log("Erro:", e?.message ?? e)));

// ---------- WhatsApp ----------
// usa o Chrome já instalado no PC (se não achar, o puppeteer usa o dele)
const CHROME = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  path.join(process.env.LOCALAPPDATA ?? "", "Google\\Chrome\\Application\\chrome.exe"),
].find((p) => p && fs.existsSync(p));

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: path.join(RAIZ, ".wwebjs_auth") }),
  puppeteer: {
    headless: true,
    ...(CHROME ? { executablePath: CHROME } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

let destino = null; // chat para onde o bot manda mensagens
const meusIds = new Set(); // ids do chat "Você"
const enviadosPeloBot = new Set();

// Erros que significam que o WhatsApp Web "morreu" (ex.: o PC dormiu). A saída é reiniciar.
const ERRO_NAVEGADOR = /detached Frame|Session closed|Target closed|Protocol error|Execution context was destroyed|browser has disconnected/i;

function reiniciar(motivo) {
  log(`Conexão com o WhatsApp Web perdida (${motivo}). Reiniciando...`);
  salvarEstado(estado);
  process.exit(1); // o iniciar.bat reabre em ~30s
}

async function enviar(texto) {
  try {
    const msg = await client.sendMessage(destino, `${MARCA} ${texto}`);
    if (msg?.id?._serialized) enviadosPeloBot.add(msg.id._serialized); // às vezes o WhatsApp não devolve a mensagem
  } catch (e) {
    // guarda para entregar assim que reconectar: nenhuma mensagem se perde
    estado.pendente = [estado.pendente, texto].filter(Boolean).join("\n\n");
    salvarEstado(estado);
    if (ERRO_NAVEGADOR.test(e?.message ?? "")) reiniciar(e.message);
    throw e;
  }
}

// a cada 2 min confere se o WhatsApp Web continua vivo (depois de suspender o PC ele costuma travar)
async function checarConexao() {
  try {
    const estadoWa = await Promise.race([
      client.getState(),
      new Promise((_, rej) => setTimeout(() => rej(new Error("sem resposta em 30s")), 30_000)),
    ]);
    if (!estadoWa) reiniciar("estado vazio");
  } catch (e) {
    reiniciar(e?.message ?? e);
  }
}

// Página que mostra o QR e se atualiza sozinha (o WhatsApp troca o QR a cada ~20s)
const ARQ_QR_HTML = path.join(PASTA_DADOS, "qr.html");
function paginaQr(conteudo) {
  fs.writeFileSync(ARQ_QR_HTML, `<!doctype html><meta charset="utf-8"><title>Conectar WhatsApp</title>
<body style="font-family:sans-serif;text-align:center;padding:24px;background:#fff;color:#111">${conteudo}</body>`);
}
let paginaAberta = false;

client.on("qr", async (qr) => {
  log("Escaneie o QR code com o WhatsApp (Aparelhos conectados > Conectar aparelho):");
  qrcodeTerminal.generate(qr, { small: true });
  const dataUrl = await QRCode.toDataURL(qr, { width: 400 });
  paginaQr(`<h2>💌 Conectar o Lembrete Casal</h2>
<p>No celular: WhatsApp &gt; <b>Aparelhos conectados</b> &gt; <b>Conectar aparelho</b> e aponte para o código.</p>
<img src="${dataUrl}" width="400" height="400"><p style="color:#666">A página se atualiza sozinha.</p>
<script>setTimeout(() => location.reload(), 4000)</script>`);
  if (!paginaAberta) {
    paginaAberta = true;
    exec(`start "" "${ARQ_QR_HTML}"`); // abre no navegador padrão
  }
});

client.on("authenticated", () => log("WhatsApp autenticado."));
client.on("auth_failure", (m) => log("Falha na autenticação:", m));
client.on("disconnected", (motivo) => {
  log("WhatsApp desconectado:", motivo, "- reiniciando em 30s");
  setTimeout(() => process.exit(1), 30_000); // o iniciar.bat reabre
});

client.on("ready", async () => {
  const eu = client.info.wid._serialized;
  if (process.env.MEU_NUMERO) {
    const id = await client.getNumberId(process.env.MEU_NUMERO.replace(/\D/g, ""));
    if (!id) { log("MEU_NUMERO não encontrado no WhatsApp."); process.exit(1); }
    destino = id._serialized;
    log(`Pronto! Modo número separado. Falando com ${destino}`);
  } else {
    destino = eu;
    meusIds.add(eu);
    try {
      const lid = await client.pupPage.evaluate(
        () => window.require("WAWebUserPrefsMeUser").getMaybeMeLidUser()?._serialized,
      );
      if (lid) meusIds.add(lid);
    } catch (e) {
      log("Não consegui ler o id 'lid':", e?.message ?? e);
    }
    log(`Pronto! Modo "mensagem para mim mesmo" (${[...meusIds].join(", ")}).`);
  }
  if (paginaAberta) paginaQr("<h2>✅ WhatsApp conectado!</h2><p>Pode fechar esta página. Mande /ajuda no chat \"Você\" do WhatsApp.</p>");
  if (estado.pendente) {
    const texto = estado.pendente;
    estado.pendente = null;
    log("Entregando mensagem que tinha ficado pendente.");
    enfileirar(() => enviar(texto));
  }
  verificarAgenda();
  setInterval(verificarAgenda, 60_000);
  setInterval(checarConexao, 2 * 60_000);
});

async function ehMensagemDoDono(msg) {
  if (msg.isStatus) return false;
  if (process.env.MEU_NUMERO) {
    if (msg.fromMe) return false;
    const contato = await msg.getContact();
    return contato?.number === process.env.MEU_NUMERO.replace(/\D/g, "") || msg.from === destino;
  }
  // só mensagens que VOCÊ mandou para o chat "Você" (o WhatsApp usa dois tipos de id: número e "lid")
  return msg.fromMe && meusIds.has(msg.to);
}

client.on("message_create", (msg) => {
  tratarMensagem(msg).catch((e) => log("Erro ao ler mensagem:", e?.message ?? e));
});

async function tratarMensagem(msg) {
  if (!destino || msg.type !== "chat") return;
  if (enviadosPeloBot.has(msg.id._serialized) || msg.body.startsWith(MARCA)) return;
  if (!(await ehMensagemDoDono(msg))) return;

  const texto = msg.body.trim();
  log("Mensagem recebida:", texto);
  enfileirar(async () => {
    config = carregarConfig(); // pega edições no casal.json sem reiniciar
    const cmd = texto.toLowerCase();

    if (cmd === "/ajuda") {
      await enviar(
        "*Comandos*\n• /filme — uma indicação de filme (ex.: _/filme de suspense_)\n• /serie — uma indicação de série\n• /ideia — uma sugestão de algo pra fazer por ela agora\n• /ideia receita (ou flor, foto, date...) — sugestão de um tipo\n• /proximo — quando é o próximo lembrete\n• /esquecer — limpa o histórico da conversa\n\nOu só me escreve normalmente, tipo _\"me dá uma ideia de sobremesa barata\"_ ou _\"já assistimos Round 6\"_ 😉",
      );
    } else if (/^\/(filme|serie|série)\b/.test(cmd)) {
      const tipo = cmd.startsWith("/filme") ? "filme" : "série";
      const extra = texto.replace(/^\/\S+\s*/, "").trim();
      await enviar(await indicarTitulo(config, estado, tipo, extra));
    } else if (cmd.startsWith("/ideia")) {
      const filtro = cmd.replace("/ideia", "").trim();
      const cat = filtro ? CATEGORIAS.find((c) => c.includes(filtro)) ?? filtro : undefined;
      try {
        await enviar(await gerarLembrete(config, estado, cat));
      } catch {
        await enviar("Não consegui pensar agora 😅 (acho que acabou a cota grátis de hoje). Tenta de novo mais tarde.");
      }
    } else if (cmd === "/proximo") {
      await enviar(`Os lembretes saem: ${config.agenda.map((a) => `${a.dia} ${a.hora}`).join(", ")}.`);
    } else if (cmd === "/esquecer") {
      estado.historicoChat = [];
      await enviar("Pronto, comecei uma conversa nova. (As anotações sobre ela continuam guardadas.)");
    } else {
      await enviar(await responder(config, estado, texto));
    }
    salvarEstado(estado);
  });
}

// ---------- lembretes agendados ----------
let enviandoLembrete = false;
function verificarAgenda() {
  if (enviandoLembrete) return;
  config = carregarConfig();
  const slot = slotPendente(config, estado);
  if (!slot) return;
  enviandoLembrete = true;
  log("Enviando lembrete agendado de", slot.quando.toLocaleString("pt-BR"));
  enfileirar(async () => {
    const texto = await gerarLembrete(config, estado); // se a IA falhar, tenta de novo no próximo minuto
    estado.ultimoSlot = slot.chave; // a partir daqui conta como enviado: nunca repete o mesmo lembrete
    salvarEstado(estado);
    await enviar(texto);
  }).finally(() => (enviandoLembrete = false));
}

log("Iniciando WhatsApp...");
client.initialize().catch((e) => {
  // ex.: PC acabou de ligar e a internet ainda não conectou. O iniciar.bat tenta de novo em 30s.
  log("Não consegui abrir o WhatsApp Web:", e?.message ?? e);
  process.exit(1);
});
