# ADR 020 — Governança de gabinete e permissões por ação

- Estado: aceito
- Aceitação: 2026-12-09, por decisão explícita do usuário.
- Data: 2026-12-03
- Substitui: nenhum; complementa os ADRs 0002, 004, 005 e 007 com a aceitação desta decisão.

## Contexto

O usuário confirmou gabinete 1:N assessores e solicitou múltiplos perfis por assessor, convites, onboarding e recepção com acesso mínimo. O modelo atual combina papel e escopo simples; há exceções legadas e a resolução de entrada C01 não é uma política operacional granular. Frontend e backend precisam de contrato antes de implementar telas.

## Opções consideradas

- Ampliar somente rótulos do menu: não impõe autorização no backend/regras.
- Criar vínculos N:N: contraria a decisão expressa do usuário.
- Conservar UID Firebase e vínculo único, introduzindo catálogo versionado de ações/perfis com migração por módulo: permite evolução controlada no backend existente.

## Decisão

Adotar a terceira opção, detalhada no [contrato C02](../specs/mandato-prime-governance-contract.md). Preservar Firebase/Callables e fronteira por tenant. União de perfis só concede ações conhecidas/delegáveis; recepção tem projeção específica. Convites e provisionamento são processos idempotentes com revisão, auditoria e recuperação de falha parcial. Separar acesso limitado ao onboarding da entrada operacional em tenant ativo.

Este ADR não ativa grants nem altera regras atuais. A aceitação registra a arquitetura; mapa legado, schemas persistidos e implementação/testes continuam sendo pré-requisitos da migração. Não substitui a decisão vigente de isolamento, plataforma ou monólito modular.

## Consequências

- Frontend não infere permissões de nomes de papel ou DTO de navegação.
- Callables e leituras diretas precisam convergir para a mesma política antes de habilitar atribuições novas.
- Dados legados exigem inventário e migração controlada; não promover campo ausente a grant universal.
- Revogação deve ser revalidada em operações, cache, filas e exportações.
- O avanço das telas segue a autorização vigente e as condições de contrato/verificação em [AGENTS.md](../../AGENTS.md#avanço-do-frontend-por-etapa); avanço contínuo não constitui aceite visual individual ou autorização de implantação.
- Armazenamento/índices, integração de conta convidada e política operacional de convites precisam detalhamento e verificação antes da ativação.

O [C02 v2](../specs/mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação) distingue o catálogo estável de ações dos perfis personalizados por gabinete. Preserva perfis de sistema, versiona a política e fornece ao shell uma projeção revogável de navegação. A aceitação e a migração operacional continuam etapas distintas.

## Implementação aditiva local v2

A implementação local mantém o monólito Firebase e a decisão de isolamento vigentes: perfis/nomes/recibos/planos privados sob `mandatoGovernance`, associação de membro com tenant explícito e revisões transacionais. A semente preserva IDs e ações v1; grants administrativos novos exigem provisionamento explícito. O preparo de migração não altera usuários ou habilita a política. A Callable v2 permanece desativada e anuncia somente destinos com adapter compatível. Esquemas, limites e condições de aplicação no [contrato implementado](../specs/mandato-prime-governance-contract.md#implementação-local-do-backend-v2). A aceitação deste registro não constitui convergência operacional ou implantação; gates, grants e migrações exigem suas verificações e autorização próprias.

A autoridade global de plataforma foi revista pelo [ADR 041](ADR-041-superadmin-iam.md); os demais limites deste ADR permanecem. O corte remoto ocorre separadamente.

O [ADR 054](ADR-054-autogestao-administrador-plano.md) substitui apenas a vedação de autogestão para o administrador vinculado ao acordo C10 e portador de `plan_administrator`; os demais limites de delegação e isolamento permanecem.
