import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PASTA_DADOS = path.join(RAIZ, "dados");
const ARQ_ESTADO = path.join(PASTA_DADOS, "estado.json");
const ARQ_CONFIG = path.join(RAIZ, "config", "casal.json");

fs.mkdirSync(PASTA_DADOS, { recursive: true });

const PADRAO = {
  historicoChat: [], // [{ role: "user"|"assistant", content: string }]
  sugestoesEnviadas: [], // [{ data, categoria, resumo }]
  anotacoes: [], // [{ data, texto }] — o que o agente aprendeu sobre o casal
  ultimoSlot: null, // chave do último horário agendado já atendido
  indicados: [], // [{ data, titulo }] filmes/séries já indicados
  usosRecentes: [], // itens do perfil citados nas últimas respostas (para não repetir)
  pendente: null, // mensagem gerada que não conseguiu ser entregue (reenvia ao reconectar)
};

export function carregarConfig() {
  return JSON.parse(fs.readFileSync(ARQ_CONFIG, "utf8"));
}

export function carregarEstado() {
  try {
    return { ...PADRAO, ...JSON.parse(fs.readFileSync(ARQ_ESTADO, "utf8")) };
  } catch {
    return structuredClone(PADRAO);
  }
}

export function salvarEstado(estado) {
  // limita o tamanho para o arquivo não crescer para sempre
  estado.historicoChat = estado.historicoChat.slice(-40);
  estado.sugestoesEnviadas = estado.sugestoesEnviadas.slice(-60);
  estado.anotacoes = estado.anotacoes.slice(-100);
  estado.indicados = estado.indicados.slice(-80);
  const tmp = ARQ_ESTADO + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(estado, null, 2));
  fs.renameSync(tmp, ARQ_ESTADO);
}

export function log(...args) {
  const agora = new Date().toLocaleString("pt-BR");
  console.log(`[${agora}]`, ...args);
}
