// Calcula qual foi o último horário agendado (ex.: "segunda 12:00") que já passou.
// Assim, se o computador estava desligado na hora, o lembrete sai assim que ele ligar.

const DIAS = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};

function normalizar(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace("-feira", "").trim();
}

export function ultimoSlot(agenda, agora = new Date()) {
  let melhor = null;
  for (let d = 0; d <= 7; d++) {
    const dia = new Date(agora);
    dia.setDate(agora.getDate() - d);
    for (const item of agenda) {
      if (DIAS[normalizar(item.dia)] !== dia.getDay()) continue;
      const [h, m] = item.hora.split(":").map(Number);
      const quando = new Date(dia);
      quando.setHours(h, m || 0, 0, 0);
      if (quando <= agora && (!melhor || quando > melhor)) melhor = quando;
    }
  }
  return melhor ? { quando: melhor, chave: melhor.toISOString() } : null;
}

export function slotPendente(config, estado, agora = new Date()) {
  const slot = ultimoSlot(config.agenda, agora);
  if (!slot || slot.chave === estado.ultimoSlot) return null;
  const atrasoH = (agora - slot.quando) / 3_600_000;
  if (atrasoH > (config.janelaAtrasoHoras ?? 48)) return null; // velho demais, ignora
  const { inicio = 8, fim = 22 } = config.horarioPermitido ?? {};
  const hora = agora.getHours();
  if (hora < inicio || hora >= fim) return null; // espera um horário decente
  return slot;
}
