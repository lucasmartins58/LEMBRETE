<p align="center">
  <img src="docs/logo.svg" alt="Lembrete Casal" width="110">
</p>

<h1 align="center">Lembrete Casal</h1>

<p align="center">
  <b>Um agente de IA no WhatsApp que lembra o marido de cuidar do casamento, com ideias novas toda semana e sem repetir o óbvio.</b>
</p>

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black">
  <img alt="WhatsApp" src="https://img.shields.io/badge/whatsapp--web.js-1.34-25D366?logo=whatsapp&logoColor=white">
  <img alt="Google Gemini" src="https://img.shields.io/badge/Google%20Gemini-plano%20gr%C3%A1tis-8E75B2?logo=googlegemini&logoColor=white">
  <img alt="Puppeteer" src="https://img.shields.io/badge/Puppeteer-Chrome-40B5A4?logo=puppeteer&logoColor=white">
  <img alt="Windows" src="https://img.shields.io/badge/Windows-inicia%20com%20o%20PC-0078D4?logo=windows&logoColor=white">
</p>

---

## O problema

A vida corrida faz o casal cair na rotina, e muita gente quer agradar o parceiro mas simplesmente não tem a ideia na hora. Aplicativos de lembrete só avisam o que você mesmo escreveu, e listas de "100 ideias para casais" são genéricas e se repetem.

O **Lembrete Casal** resolve isso com um agente que mora no WhatsApp, o app que já fica aberto o dia inteiro:

- **manda sozinho**, nos dias e horários configurados, uma ideia concreta e personalizada (atividade a dois, receita, bilhete, foto com legenda pronta, filme, programa de fim de semana...);
- **conversa** quando o usuário pede ajuda ("me dá uma ideia barata pra hoje", `/filme de suspense`);
- **aprende** com o que o usuário conta e evita repetir sugestões e itens recentes;
- **custa zero**: usa o plano gratuito do Gemini e roda no próprio computador.

### Uso real

O agente foi usado no dia a dia por um casal durante pouco mais de três semanas:

| Indicador | Valor |
|---|---|
| Dias com atividade | 21 |
| Lembretes agendados disparados | 19 |
| Categorias de sugestão diferentes usadas | 10 de 10 |
| Reconexões automáticas ao WhatsApp (ex.: PC voltando da suspensão) | 8 |
| Mensagens que falharam e foram reentregues depois | 3 |
| Vezes em que o modelo principal estava sobrecarregado e o agente passou para o próximo | 16 |

## Destaques

| Recurso | Como funciona |
|---|---|
| 💬 Conversa pelo WhatsApp | Usa o WhatsApp Web via `whatsapp-web.js`. Funciona no chat "Você" (mensagem para si mesmo) ou com um número separado só para o bot. |
| ⏰ Agenda que não perde lembrete | Dias e horários no `config/casal.json`. Se o PC estava desligado na hora, o lembrete sai quando ele ligar (até 48h depois, só entre 8h e 22h). |
| 🎲 Variedade de verdade | Rodízio de 10 categorias (sempre a usada há mais tempo), um "ângulo criativo" sorteado a cada lembrete e uma lista de itens do perfil citados recentemente que o modelo deve evitar. |
| 🧠 Memória | O modelo marca fatos novos (`[ANOTAR: ...]`) e filmes indicados (`[INDICADO: ...]`). O código tira essas linhas da resposta, guarda no estado e reusa no próximo pedido. |
| 🎬 Comandos rápidos | `/filme`, `/serie`, `/ideia [tipo]`, `/proximo`, `/esquecer`, `/ajuda`. |
| 🔁 Resiliente | Checa a conexão a cada 2 min, reinicia sozinho se o WhatsApp Web travar e guarda mensagens não entregues para reenviar ao reconectar. |
| 🆓 Custo zero | Tenta vários modelos do Gemini em ordem, e o próximo assume quando um está sem cota ou sobrecarregado. |
| 🪟 Sobe com o Windows | Um `.vbs` abre o agente escondido na inicialização, e um `.bat` o reabre se ele cair. |

## Como funciona

```mermaid
flowchart LR
    U["Usuário no WhatsApp"] -->|"mensagem ou comando"| WA["WhatsApp Web (whatsapp-web.js + Puppeteer)"]
    WA --> IDX["index.js: filtra o chat e trata comandos"]
    AG["agenda.js: horário pendente?"] -->|"a cada minuto"| IDX
    IDX --> CER["agente.js: monta o prompt"]
    CFG["config/casal.json: perfil e agenda"] --> CER
    EST["dados/estado.json: memória, histórico e sugestões"] <--> CER
    CER -->|"tenta os modelos em ordem"| GEM["Google Gemini (plano grátis)"]
    GEM --> CER
    CER -->|"tira [ANOTAR] e [INDICADO]"| IDX
    IDX -->|"resposta"| WA
    WA --> U
    BAT["iniciar.bat: reabre se cair"] -.-> IDX
```

## Decisões técnicas

| Decisão | Por quê |
|---|---|
| **WhatsApp Web (`whatsapp-web.js`) em vez da API oficial** | A API oficial pede conta comercial, número verificado e aprovação de modelos de mensagem. Para uso pessoal, o WhatsApp Web com login por QR code é grátis e imediato. |
| **Chat "Você" como interface** | Não precisa de um segundo chip. O bot marca as próprias mensagens com 💌 e reconhece o chat pelos dois ids que o WhatsApp usa (número e "lid"), para não responder a si mesmo nem ler outras conversas. |
| **Google Gemini no plano gratuito** | Requisito de custo zero. O código tenta uma lista de modelos em ordem, porque o plano grátis tem cota diária e às vezes fica sobrecarregado. |
| **Memória por marcadores no texto, não por *function calling*** | Marcadores simples (`[ANOTAR: ...]`) funcionam em qualquer modelo da lista de reserva, dispensam o laço de chamada de ferramenta e são fáceis de tirar da resposta antes de enviar. |
| **Estado em um arquivo JSON** | Pouco dado, um único processo, sem servidor. A gravação usa arquivo temporário + `rename` para não corromper o JSON se o PC desligar no meio. |
| **Agenda "último horário pendente" em vez de cron** | Um cron perderia o lembrete se o PC estivesse desligado na hora. A agenda calcula o último horário que já passou e envia se ainda não foi atendido. |
| **Anti-repetição no código, não só no prompt** | Só pedir "não repita" não bastou, porque o modelo voltava sempre aos mesmos itens do perfil. O código conta quais itens apareceram nas últimas respostas e manda a lista explícita do que evitar. |
| **`ping` em vez de `timeout` no `.bat`** | O `timeout` do Windows trava quando roda numa janela escondida, e o agente não voltava depois de cair. |
| **Uma instância por vez (arquivo `.pid`)** | Evita dois processos respondendo em dobro quando o PC liga e alguém também abre o agente na mão. |

## Estrutura

```
lembrete-casal-whatsapp/
├── config/
│   └── casal.json        # perfil do casal (exemplo fictício), agenda e horários
├── docs/
│   └── logo.svg
├── src/
│   ├── index.js          # WhatsApp, comandos, agenda, reconexão e reenvio
│   ├── agente.js         # prompts, chamada ao Gemini, memória e anti-repetição
│   ├── agenda.js         # cálculo do lembrete pendente
│   ├── estado.js         # leitura/gravação de config e estado
│   └── teste.js          # testa o "cérebro" sem WhatsApp
├── iniciar.bat           # mantém o agente rodando (reabre se cair)
├── iniciar-oculto.vbs    # abre o iniciar.bat sem janela (para a inicialização do Windows)
├── .env.example
└── package.json
```

A pasta `dados/` (estado, registro e página do QR code) e a sessão do WhatsApp (`.wwebjs_auth/`) são criadas na primeira execução e ficam fora do git.

## Como rodar localmente

Pré-requisitos: **Node.js 22 ou mais novo**, Google Chrome instalado (o agente usa o Chrome do sistema; se ele estiver em outro lugar, informe o caminho em `CHROME_PATH` no `.env`) e uma conta Google para a chave do Gemini.

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Copie `.env.example` para `.env` e cole sua chave grátis do Gemini, criada em [aistudio.google.com/apikey](https://aistudio.google.com/apikey), em `GEMINI_API_KEY`.
3. Edite `config/casal.json` com o perfil real do casal, a agenda e os horários permitidos.
4. Teste o "cérebro" sem WhatsApp:
   ```bash
   npm run teste
   npm run teste -- /filme comédia
   npm run teste -- "me dá uma ideia barata pra hoje à noite"
   ```
5. Ligue o agente e escaneie o QR code que abre no navegador (no celular: WhatsApp > Aparelhos conectados > Conectar aparelho):
   ```bash
   npm start
   ```
6. No WhatsApp, abra o chat "Você" e mande `/ajuda`.

> No Windows, se o PowerShell bloquear o `npm`, use `npm.cmd` ou `node src/index.js`.

**Iniciar junto com o Windows:** aperte `Win + R`, digite `shell:startup` e crie nessa pasta um atalho para `iniciar-oculto.vbs`. O registro fica em `dados/log.txt`.

**Usar um número separado para o bot:** escaneie o QR code com o WhatsApp do bot e preencha `MEU_NUMERO` no `.env` com o seu número (55 + DDD + número).

## Sobre esta cópia

Este repositório é uma cópia de portfólio de um projeto pessoal em uso. Antes de publicar, foram removidos:

- o perfil real do casal (nomes, cidade, gostos e observações), trocado por um perfil fictício em `config/casal.json`;
- o arquivo `.env` com a chave da API;
- a pasta `dados/`, com o histórico de conversas, as sugestões enviadas, as anotações e o registro;
- a sessão do WhatsApp (`.wwebjs_auth/`) e os ids de conta que apareciam no registro;
- exemplos do prompt que vinham do perfil real.

O código é o mesmo da versão em uso. O histórico do git começa do zero nesta cópia.

---

<p align="center">Desenvolvido por Lucas Martins, com o Claude Code como apoio no desenvolvimento.</p>
