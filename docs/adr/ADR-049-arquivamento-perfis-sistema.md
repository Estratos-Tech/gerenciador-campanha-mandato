# ADR 049 — Arquivamento de perfis de sistema

- Estado: aceito
- Data: 2026-12-14
- Substitui: a proteção contra arquivamento dos perfis de sistema prevista no C02 v2. Complementa o ADR 020.

## Contexto

O gestor precisa retirar perfis base sem uso da seleção de perfis do gabinete.

## Decisão

Permitir arquivar perfis de sistema sem membros ativos ou convites pendentes válidos, com a mesma autorização, delegação, revisão, recibo e auditoria exigidos para perfis personalizados. As permissões e o identificador dos perfis de sistema continuam protegidos contra edição. O perfil gestor do gabinete permanece ativo para preservar a administração. Perfis arquivados são preservados para histórico e não podem ser atribuídos.

## Consequências

Vínculos de membros inativos com um perfil arquivado precisam ser ajustados antes da reativação. A alteração depende de publicação da Callable `mandatoTeam` no ambiente de destino.
