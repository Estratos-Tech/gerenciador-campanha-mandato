# ADR 054 — Autogestão do administrador do plano

- Estado: aceito
- Data: 2026-12-14
- Substitui: parcialmente a vedação de autogestão do contrato C02 associado ao ADR 020; preserva os demais limites dos ADRs 020 e 024.

## Contexto

O administrador inicial de um plano C10 precisa gerir as próprias atribuições e pode precisar desativar o próprio acesso. A vedação geral de autoalteração C02 impede ambas as ações. Um perfil isolado não identifica com segurança o administrador vinculado ao plano.

## Opções consideradas

- Liberar toda autogestão a quem possua `plan_administrator`: o perfil poderia ser atribuído a outro membro.
- Liberar por campo enviado pelo cliente ou por papel legado: não constitui autoridade confiável.
- Conferir, na transação, o UID do administrador no acordo C10 e seu perfil ativo: preserva a identidade do titular e os limites existentes.

## Decisão

Adotar a terceira opção apenas no C02 v2. O titular vinculado em `mandatoBillingAgreements/{tenantId}.administratorUid` e portador de `plan_administrator` pode alterar as próprias atribuições, editar perfil personalizado que usa e desativar o próprio vínculo. Cada ação ainda exige o grant operacional correspondente, revisão, delegação de cada diferença e teto do plano. Remover `gestor_gabinete` ou desativar a conta exige outro gestor ativo real. Perfis de sistema mantêm proteção. O backend resolve UID e tenant da sessão; o cliente recebe apenas uma indicação de capacidade para exibir os controles.

## Consequências

- A autodesativação corta o acesso operacional do titular; outro gestor autorizado precisa reativá-lo.
- A exceção não atribui automaticamente permissões, nem altera o plano ou a política v1.
- Recibos, geração de política e auditoria continuam transacionais; tentativas sem vínculo C10 permanecem recusadas.
