# ADR 027 — E-mail do convite na ativação

- Estado: aceito
- Data: 2026-12-06
- Substitui: restrição dos ADRs 025/026 de nunca retornar destinatário na inspeção do convite C10. Demais controles permanecem.

## Contexto

O cadastro do convidado precisa pressupor o endereço escolhido na implantação, sem pedir que a pessoa digite ou altere o destinatário.

## Opções consideradas

- Pedir e-mail digitado: permite escolher conta incompatível e só descobrir no aceite.
- Incluir endereço no link: expõe dado pessoal em URL e não assegura a origem do dado.
- Retornar destinatário somente ao portador do token válido: usa o envelope privado e mantém a URL sem e-mail.

## Decisão

`mandatoDeploymentActivation.inspect` retorna `{version:1,state:'available',recipient:string|null}` somente com token atual, pendente, não expirado, tenant não cancelado e sem administrador vinculado. Endereço é decifrado e validado contra HMAC como no ADR 025. Token inválido, antigo, expirado, aceito ou revogado retorna apenas `{version:1,state:'unavailable'}`. App Check permanece obrigatório. Sem token não há consulta por e-mail ou tenant.

A página preenche e bloqueia o endereço retornado e usa esse valor no SDK Auth, sem confiar no campo editado ou em parâmetros de URL. Enquanto a inspeção não terminar, cadastro/login C10 ficam bloqueados. Registros sem envelope retornam null e exigem reemissão pelo superadmin, sem inventar destinatário. Legado C02 mantém seu contrato e validação de identidade no aceite.

## Consequências

O link é uma credencial bearer: seu portador pode visualizar o endereço convidado enquanto válido. Não registrar token/endereço em logs, recibos ou listagens. Link compartilhado continua sem e-mail na URL. O retorno do endereço não verifica a identidade: o aceite ainda exige sessão com e-mail verificado correspondente ao HMAC. A página evita solicitar verificação para outra conta já autenticada. Não há aceite automático nem alteração de senha de conta existente.

O [ADR 028](ADR-028-email-no-fragmento-do-convite.md) substitui a restrição de endereço na URL e define o parâmetro no fragmento, validado pelo HMAC na inspeção.

O [ADR 043](ADR-043-inspecao-convite-sem-app-check.md) libera a ação de inspeção da exigência de App Check.
