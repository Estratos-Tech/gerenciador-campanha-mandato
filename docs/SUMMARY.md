# Sumário

## Visão geral

- [Início](README.md)

## Fundamentos

- [Arquitetura](architecture.md)
- [Modelo de domínio](domain-model.md)
- [Mapa de fontes e linhagem de dados](data-lineage.md)
- [Matriz de conformidade por CNPJ](compliance-cnpj.md)
- [Modelo de segurança](security-model.md)
- [Integrações](integrations.md)

## Módulos

- [Plataforma](modules/platform.md)
- [Campanha](modules/campaign.md)
- [Mandato](modules/mandate.md)
- [Financeiro](modules/finance.md)
- [Emendas e pesquisa legislativa](modules/amendments.md)
- [Comunicação e WhatsApp](modules/communications.md)
- [Estratégia e Analytics](modules/strategy.md)
- [Mobilização musical](modules/music.md)

## Specs reconstruídas

- [Plataforma e gestão de tenants](specs/plataforma-e-tenants.md)
- [Campanha, rede e mobilização](specs/campanha-rede-e-mobilizacao.md)
- [Financeiro, pagamentos e reembolsos](specs/financeiro-pagamentos-e-reembolsos.md)
- [Mandato e fontes públicas](specs/mandato-fontes-publicas.md)
- [Emendas e pesquisa legislativa](specs/emendas-e-pesquisa-legislativa.md)
- [Comunicação e assistente WhatsApp](specs/comunicacao-e-whatsapp.md)
- [Estratégia, IA e Instagram](specs/estrategia-e-instagram.md)
- [Mobilização musical e missas](specs/mobilizacao-musical-e-missas.md)
- [Matriz de conformidade por CNPJ](specs/conformidade-cnpj.md)

## Operação

- [Operação do sistema](operations.md)
- [CI/CD — homologação e produção](ci-cd.md)
- [Testes](testing.md)

## Governança

- [Decisões arquiteturais](adr/README.md)
  - [ADR 0001 — Repositório como fonte única de verdade](adr/0001-repository-source-of-truth.md)
  - [ADR 0002 — Isolamento multi-tenant](adr/0002-multi-tenant-boundary.md)
  - [ADR 0003 — Fronteira de confirmação financeira](adr/0003-financial-confirmation-boundary.md)
  - [ADR 004 — Plataforma gerenciada pelo Firebase](adr/ADR-004-plataforma-firebase-gerenciada.md)
  - [ADR 005 — Monólito modular com API baseada em Firebase Callable](adr/ADR-005-monolito-modular-e-api-callable.md)
  - [ADR 006 — Preservação de evidência de fontes oficiais](adr/ADR-006-evidencia-de-fontes-oficiais.md)
  - [ADR 007 — Processamento assíncrono e idempotência](adr/ADR-007-processamento-assincrono-e-idempotencia.md)
  - [ADR 008 — Frontend SPA em React e Vite](adr/ADR-008-frontend-spa-react-vite.md)
  - [ADR 009 — Observabilidade estruturada e rastreável](adr/ADR-009-observabilidade-rastreavel.md)
  - [ADR 010 — Visão materializada de emendas por tenant](adr/ADR-010-visao-materializada-emendas.md)
  - [ADR 011 — Ambientes Firebase remotos explícitos](adr/ADR-011-ambientes-firebase-remotos.md)
  - [ADR 012 — Consultas temáticas efêmeras](adr/ADR-012-consultas-tematicas-efemeras.md)
  - [ADR 013 — Ciclo efêmero e acesso técnico](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md)
  - [ADR 014 — Prévia isolada do Assistente com emuladores](adr/ADR-014-previa-assistente-emuladores.md)
  - [ADR 015 — OpenAI na prévia local do Assistente](adr/ADR-015-openai-previa-assistente.md)
  - [ADR 016 — Esquema estrito das ferramentas OpenAI](adr/ADR-016-openai-schema-estrito.md)
  - [ADR 017 — OpenAI na Callable do Assistente](adr/ADR-017-openai-callable-assistente.md)
- [Constituição e guardrails](constitution.md)
- [Plano de ação da auditoria](plano-de-acao.md)
- [Plano local — Stitch e tramitação](stitch-tramitacao-plano-local.md)
- [Plano de correção das leituras da Câmara](camara-plano-correcao-leitura.md)
- [Plano local — chat no site e WhatsApp, Gemini e MCP](chat-whatsapp-leitura-plano-local.md)
- [Chat de leitura — contrato local e limites](chat-leitura-contrato-local.md)
- [Registro de validações](validation-log.md)
- [Modelo de módulo](templates/module.md)
- [Modelo de ADR](templates/adr.md)

## Referências históricas

- [Emendas e pesquisa legislativa — outubro de 2026](emendas-e-pesquisa-legislativa.md)
- [Fontes públicas do mandato](mandato-fontes-publicas.md)
- [Interface e histórico do mandato](mandato-layout.md)
