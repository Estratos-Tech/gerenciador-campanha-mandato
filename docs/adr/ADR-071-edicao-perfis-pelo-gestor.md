# ADR 071 — Edição de perfis pelo gestor do gabinete

- Estado: aceito por solicitação explícita do usuário
- Data: 2026-12-21
- Substitui parcialmente: [ADR 049](ADR-049-arquivamento-perfis-sistema.md), somente quanto à edição de perfis de sistema

## Contexto

O administrador operacional do gabinete (`gestor_gabinete`) precisa corrigir e manter todos os perfis disponíveis no próprio gabinete. A implementação permitia editar somente perfis `custom` e bloqueava `updateProfile` para perfis `system`, deixando o administrador sem manutenção dos perfis base.

## Decisão

O `gestor_gabinete` recebe os grants de administração de perfis e pode editar perfis `system` e `custom` do próprio gabinete. A permissão efetiva continua limitada pelo teto do plano e pelo catálogo delegável vigente.

O administrador não pode alterar a própria atribuição de perfis por essa operação; a proteção contra autoelevação permanece. O arquivamento de perfis continua seguindo o ADR 049, incluindo a proteção do perfil `gestor_gabinete`.

## Consequências

- A UI exibe edição para perfis de sistema quando o usuário tem `gabinete.perfis.update`.
- O backend revalida tenant, revisão, catálogo, teto do plano e delegabilidade em transação.
- A alteração não concede acesso aos módulos: ela somente permite manter os grants explícitos dos perfis.
- Os testes de governança devem cobrir edição de perfil de sistema e bloqueio da própria atribuição.
