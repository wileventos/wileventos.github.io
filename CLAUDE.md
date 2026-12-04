# Agenda WIL EVENTOS — instruções para o Claude

Site público (GitHub Pages, sem servidor) do espaço WIL EVENTOS em Teresina-PI: https://wileventos.github.io
O cliente vê as datas livres, monta o horário, vê o preço e manda os dados **pelo WhatsApp**. Nada é enviado a este site.

## Regras (inegociáveis)
1. **Primeiro listar as mudanças** em linguagem simples; só executar depois de "pode executar". Mostrar prints
   (celular e computador) antes de enviar qualquer coisa.
2. **`agenda.json` não é editado à mão.** Ele é gerado e enviado pelo sistema WIL EVENTOS
   (Administração → Agenda online). Só pode conter datas e situação (`reservado` / `negociacao`) e as
   regras de preço/horário. **Nenhum dado de cliente** (nome, telefone, CPF, endereço) vai para este repositório.
3. Tudo que for enviado ao `main` vai ao ar na hora (GitHub Pages). Trabalhar em ramo próprio e só juntar
   ao `main` com aprovação do Weligton.
4. Senhas e tokens nunca entram no repositório nem no chat.

## Onde fica cada coisa
- `index.html` — agenda pública (calendário, montar horário, formulário → mensagem de WhatsApp).
- `orcamento/index.html` — link de orçamento (instalável no celular, gera PDF com `vendor/jspdf.umd.min.js`).
- `precos.js` — cálculo de preço e horários. Os valores reais vêm do `agenda.json`; os de `PADRAO` só valem
  se o arquivo não trouxer. Horas contadas a partir da meia-noite do dia do evento (24 = 00h, 26 = 02h).
  Mudou a regra de preço? Conferir que as duas páginas continuam batendo com o sistema.
- `campos.js` — máscaras e validação (nome, CPF, telefone, CEP…), usadas pelas duas páginas.
- Páginas em HTML/JS puro, sem build: abrir o arquivo no navegador ou servir a pasta para testar.

## Cuidados
- Textos em português do Brasil, simples. Pensar primeiro no celular (é por onde o cliente chega).
- Conferir o cálculo de preço com exemplos (diurno, noturno, dia inteiro, virada da meia-noite, valor mínimo e teto).
- Manter `orcamento/manifest.webmanifest` e os ícones se mexer no nome ou nas cores.
