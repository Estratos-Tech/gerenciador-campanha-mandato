# ADR 068 — Permissões atuais do plano

- Estado: aceito por solicitação explícita do usuário
- Data: 2026-12-21
- Substitui: somente o uso de `Terms.permissionIds` como teto operacional no ADR 024; complementa ADRs 057, 061 e 067.

## Contexto

Habilitar Guarda-Chuva no catálogo não disponibilizava o recurso aos gabinetes existentes, que conservavam as permissões da revisão contratada. O usuário solicitou propagação automática de funcionalidades, preservando preços e cobranças.

## Opções consideradas

- Reescrever acordos e revisões históricas: mistura alteração funcional com histórico comercial.
- Copiar permissões para cada gabinete por job: cria atraso e estados parciais de autorização.
- Resolver o catálogo atual do plano dentro da transação de autorização: atualiza todos os contratos vinculados sem alterar condições comerciais.

## Decisão

A política seleciona o `planId` pelo termo de acesso vigente, respeitando a competência civil e a antecipação válida do ADR 061. O teto usa `mandatoPlans/{planId}.permissionIds` atual, inclusive para contratos com revisões antigas. Arquivamento impede novas seleções, mas mantém os contratos existentes. Ausência, revisão inválida ou permissões desconhecidas no catálogo falham fechadas. Gabinetes legados sem marcação C10 mantêm o caminho anterior.

Salvar o plano já exige autoridade de plataforma, revisão e recibo idempotente. A alteração funcional passa a valer na próxima autorização, sem cópias ou escritas em acordos, membros e cobranças. A união de perfis atribuídos continua sendo intersectada com o teto; novas ações comuns não criam concessões pessoais. Guarda-Chuva continua exclusivo do gestor elegível e do gate C12.

Remover Guarda-Chuva bloqueia imediatamente as operações delegadas. A reconciliação suspende vínculos ativos sem destruí-los; convites pendentes perdem a autoridade e são invalidados. Uma política explícita de desvinculação por troca de plano continua obedecendo sua competência. Reabilitar o recurso não retoma automaticamente vínculos já suspensos.

`Terms`, revisões históricas do plano, preços negociados, vencimentos, `earlyAccess` e faturas permanecem intactos. A cobrança continua consultando exclusivamente o snapshot comercial por competência. A navegação usa a autorização atual na próxima atualização de sessão; o cliente existente revalida por prazo e ao retornar à aba.

## Consequências

- Alterar as permissões do catálogo afeta imediatamente a autorização dos gabinetes daquele plano, preservando a exigência de perfil e isolamento por tenant.
- Cada autorização C10 lê um documento adicional; a transação conflita corretamente com alterações simultâneas do catálogo.
- O histórico comercial preserva as permissões da contratação como evidência, mas deixa de definir sozinho o acesso operacional.
- Nenhuma implantação remota é executada por esta decisão.
