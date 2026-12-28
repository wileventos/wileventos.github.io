# WIL EVENTOS · regras da casa

Leia antes de qualquer trabalho. Valem para o sistema, o sistema on-line e o site.

## Quem é quem
- **WIL EVENTOS**: aluguel de espaço para festas e eventos particulares. Av. Giovane Prado, 4066, Satélite, Teresina-PI. CNPJ 50.135.850/0001-75. Instagram @wileventosoficial.
- **Weligton** é o dono e o administrador do sistema. **Wil** (Wilstefania) cuida das reservas e tem o login dela.
- O único telefone usado em todo lugar é o WhatsApp da Wil: **(61) 99248-8447**.

## Como falar e trabalhar
- **Sempre em português, em linguagem simples.** Nada de termo técnico sem explicar.
- **Mostrar antes de publicar:** desenho, foto ou prévia para aprovação; só depois vai ao ar.
- Trabalhar sozinho e pedir ao Weligton só o que precisa da conta dele (senhas, códigos, aprovações).
- Só ferramentas grátis.
- Conferir o próprio trabalho antes de entregar: rodar os testes e olhar as telas em **1280×800** (computador) e **390×844** (celular).
- Alinhamento é obrigatório: espaços iguais, nenhuma palavra sozinha na última linha, cartões da mesma altura.

## Visual
- Verde **#005335** · amarelo **#FCD800** · creme **#FFEEC3** · fundo **#FFF8E5** · vermelho **#a3231d** · texto **#13261f**.
- Letra **Plus Jakarta Sans** (servida pelo próprio site, em `fontes/`).
- No celular, telas próprias para o dedo (botões de pelo menos 44 px), nunca a tela do computador espremida.

## Padrão de endereços
- O que vem **de fora para dentro** do site leva o nome **antes** do domínio: `sistema.wileventos.com.br`, `contato@wileventos.com.br`.
- O que é **do site** leva o nome **depois** do domínio: `wileventos.com.br/agenda`, `/privacidade`.

## Segurança (nunca quebrar)
- **Dado de cliente (CPF, endereço, telefone) nunca vai para nada público**: nem código, nem site, nem repositório público. Na nuvem só vai trancado (criptografado).
- O CPF da empresa fica só no sistema particular; a montagem on-line troca e **para se sobrar algum CPF**. Antes de enviar o sistema on-line, procurar CPF no código.
- **A frase-chave nunca é guardada nem enviada.** Fica só no papel do Weligton.
- Nunca digitar nem colar senha, chave ou código de verificação. Quem digita é o Weligton.
- Pedir licença antes de mandar mensagem, publicar, criar conta, preencher formulário com dado pessoal ou mudar configuração de segurança.
- Avaliação, depoimento ou número nunca são inventados. Número que o cliente lê tem que fechar a conta.

## Regras do negócio que o sistema segue
- **Orçamento vale 7 dias e não segura a data**: fica com a data quem pagar o sinal primeiro.
- Motivos de "não fechou": achou caro, fechou em outro lugar, desistiu da festa, não respondeu mais.
- O contrato fala em **22 mesas** e 64 cadeiras.
- Preços e horários vêm da mesma tabela da agenda (`agenda.json` / `precos.js`); nunca escrever preço fixo à mão.

## As três partes
- **sistema** (particular): o sistema do computador (Electron). Pasta `app/`. Ramo de trabalho `fase3-interface`; `main` tem os robôs (backup diário às 03:17 de Teresina no ramo `backups`).
- **sistema-web** (público): o sistema on-line em `sistema.wileventos.com.br`. `/computador/` é montado a partir do `sistema` com `node ferramentas/montar-online.js <pasta do sistema-web>`; `sistema/` tem a entrada, a nuvem trancada e as telas do celular (`celular.js`, `celular.css`).
- **wileventos.github.io** (público): o site `wileventos.com.br`, com a agenda pública em `/agenda`.

## Neste repositório
- É **público** e o ramo `main` está no ar em `wileventos.com.br`.
- Mudança grande vai num ramo separado com prévia para o Weligton aprovar (ex.: `site-novo`).
- O ramo `mudar-para-sistema` só entra depois que a Wil testar o login no endereço novo.
- Conferir no computador e no celular sem sobrar página para o lado e sem erro no console.
