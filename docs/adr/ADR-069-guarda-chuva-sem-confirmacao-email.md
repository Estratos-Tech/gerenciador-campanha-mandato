# ADR 069 — Guarda-Chuva sem confirmação de e-mail

- Estado: aceito por solicitação explícita do usuário
- Data: 2026-12-21
- Substitui: somente a exigência de e-mail verificado nos fluxos C12 do ADR 067.

## Contexto

O usuário solicitou retirar a confirmação de e-mail como condição para acessar e utilizar o Guarda-Chuva.

## Opções consideradas

- Alterar artificialmente `emailVerified` no Firebase: modifica a identidade da conta e afeta outros módulos.
- Remover o requisito somente na interface: mantém o bloqueio no servidor.
- Retirar o requisito C12 na interface e nos pontos de autorização, preservando os demais controles.

## Decisão

Adotar a terceira opção. Navegação, operações do gabinete administrador e aceite dos convites C12 existentes/novos exigem autenticação, mas não `emailVerified`. Permanecem o gate, plano elegível, gestor ativo, isolamento por tenant, destinatário do convite, validade do token, consentimento e revalidação transacional. O cadastro iniciado pelo convite C12 não solicita automaticamente envio de confirmação.

Não alterar atributos do Firebase Auth nem políticas de confirmação de outros módulos. A confirmação de e-mail continua disponível no perfil como função independente.

## Consequências

- Contas autenticadas elegíveis podem administrar o Guarda-Chuva antes da confirmação do e-mail.
- A identidade do destinatário continua sendo comparada ao e-mail da conta para novas implantações e ao administrador vinculado para gabinetes existentes; essa comparação deixa de comprovar posse da caixa postal.
- Convite com conta/destinatário incompatível ou sem autenticação continua recusado.
- Não há implantação remota implícita.
