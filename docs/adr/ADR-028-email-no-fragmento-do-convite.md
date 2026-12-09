# ADR 028 — E-mail no fragmento do convite

- Estado: aceito
- Data: 2026-12-06
- Substitui: restrição do ADR 027 de não incluir o endereço no link. Os controles de validade e identidade permanecem.

## Contexto

O link emitido deve transportar também o e-mail relativo ao convite e preencher o cadastro, inclusive quando o acordo antigo contém apenas HMAC.

## Opções consideradas

- Parâmetro de query: enviado ao servidor junto do caminho HTTP.
- Parâmetro no fragmento junto do token: permite codificar endereço e token sem enviá-los na requisição inicial da página.

## Decisão

Emitir `/ativar-mandato#convite=TOKEN&email=EMAIL_CODIFICADO`, usando URLSearchParams. Aplicar em criação e reemissão C10. Endereço é normalizado; caracteres como `@` e `+` são codificados e decodificados sem perda.

A página envia o endereço como `recipient` opcional somente na inspeção C10. O backend confere o HMAC contra o destinatário persistido e todos os critérios de validade do token. Se houver divergência, responde indisponível sem dados pessoais. Com envelope ausente e endereço correspondente, pode retornar esse endereço validado por HMAC, sem inferência ou migração de dados. Com envelope existente, mantém validação de integridade da cifra. Aceite não recebe endereço da URL, continua usando a identidade Auth verificada e recusa o campo extra.

## Consequências

O fragmento contém dado pessoal visível a quem possui o link. Não registrar URL, fragmento, token ou e-mail em logs, analytics ou recibos. Codificação não é criptografia. A posse do link não confirma identidade nem concede acesso. O frontend bloqueia a edição do endereço validado e remove o fragmento após o aceite. Links anteriores continuam compatíveis com inspeção sem recipient; não há reemissão ou deploy implícitos.
