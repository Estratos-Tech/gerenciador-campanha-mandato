# Registros de decisão arquitetural

ADRs registram decisões duradouras, seu contexto e consequências. Eles não são apagados quando uma decisão muda: um novo ADR substitui o anterior e aponta para ele.

## Estado

- Proposto: em discussão.
- Aceito: vigente.
- Substituído: mantido como histórico, com link para a nova decisão.
- Rejeitado: considerado e não adotado.

## Decisões

- [ADR 0001 — Repositório como fonte única de verdade](0001-repository-source-of-truth.md)
- [ADR 0002 — Isolamento multi-tenant](0002-multi-tenant-boundary.md)
- [ADR 0003 — Fronteira de confirmação financeira](0003-financial-confirmation-boundary.md)
- [ADR 004 — Plataforma gerenciada pelo Firebase](ADR-004-plataforma-firebase-gerenciada.md)
- [ADR 005 — Monólito modular com API baseada em Firebase Callable](ADR-005-monolito-modular-e-api-callable.md)
- [ADR 006 — Preservação de evidência de fontes oficiais](ADR-006-evidencia-de-fontes-oficiais.md)
- [ADR 007 — Processamento assíncrono com deduplicação e idempotência](ADR-007-processamento-assincrono-e-idempotencia.md)
- [ADR 008 — Frontend SPA em React e Vite](ADR-008-frontend-spa-react-vite.md)
- [ADR 009 — Observabilidade estruturada e rastreável](ADR-009-observabilidade-rastreavel.md)
- [ADR 010 — Visão materializada de emendas por tenant](ADR-010-visao-materializada-emendas.md)
- [ADR 014 — Credenciais de integrações no Firestore HML](ADR-014-credenciais-firestore-hml.md)

- [ADR 015 — Emendas com fontes públicas e complemento autenticado](ADR-015-emendas-fontes-publicas.md)

- [ADR 016 — Frontend e Functions FNS no Docker Compose](ADR-016-compose-functions-fns.md)
- [ADR 017 — Leitura individual de alertas](ADR-017-leitura-individual-de-alertas.md)
- [ADR 018 — Preferências e entregas de alertas](ADR-018-preferencias-e-entregas-de-alertas.md)

- [ADR 019 — Diagnóstico de valores de emendas em desenvolvimento](ADR-019-diagnostico-dev-emendas.md)

Novos ADRs usam [o modelo](../templates/adr.md), numeração sequencial e nome curto em kebab-case.
