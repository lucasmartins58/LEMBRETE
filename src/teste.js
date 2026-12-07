// Testa o "cérebro" sem WhatsApp (não salva nada):
//   node src/teste.js                 -> gera um lembrete
//   node src/teste.js /filme comédia  -> indica um filme
//   node src/teste.js "o que faço hoje com ela?"
import "dotenv/config";
import { carregarConfig, carregarEstado } from "./estado.js";
import { responder, gerarLembrete, indicarTitulo } from "./agente.js";

const config = carregarConfig();
const estado = carregarEstado();
const [primeiro = "", ...resto] = process.argv.slice(2);

if (!primeiro) console.log(await gerarLembrete(config, estado));
else if (/^\/(filme|serie)$/.test(primeiro)) {
  console.log(await indicarTitulo(config, estado, primeiro === "/filme" ? "filme" : "série", resto.join(" ")));
} else console.log(await responder(config, estado, [primeiro, ...resto].join(" ")));
