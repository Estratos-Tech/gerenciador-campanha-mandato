# Sumário

## Visão geral

- [Início](README.md)

## Fundamentos

- [Arquitetura](architecture.md)
- [Firebase Functions por jornada do usuário](functions-por-jornada.md)
- [Navegação por módulos](frontend-navigation.md)
- [Design system do Figma](frontend-design-system.md)
- [Modelo de domínio](domain-model.md)
- [Mapa de fontes e linhagem de dados](data-lineage.md)
- [Mapa do backend para chat com IA](ai-chat-backend-map.md)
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

- [Integração do Next.js com o backend Firebase](specs/stitch-mapa-de-rotas.md)
- [Contrato de acompanhamento e anotações C04](specs/mandato-prime-tracking-design.md)
- [Transição financeira para C02 — mapa v1](specs/stitch-financeiro-transicao-c02.md)
- [Resultados, notícias e rotas legadas — transição C02](specs/stitch-resultados-noticias-transicao-c02.md)
- [Agenda Oficial Mandato — contrato C02 v1](specs/stitch-agenda-oficial-api-v1.md)
- [Mobilização da Agenda Oficial — contrato C02 v1 proposto](specs/stitch-agenda-mobilizacao-api-v1.md)
- [API financeira Mandato — contrato local v1](specs/stitch-financeiro-api-v1.md)
- [Contrato de acesso Mandato Prime v1](specs/mandato-prime-access-contract.md)
- [Mandato Prime — matriz de requisitos e dependências](specs/mandato-prime-requirements-matrix.md)
- [Mandato Prime — matriz enxuta de permissões](specs/mandato-prime-permission-matrix.md)
- [Mandato Prime — identidade e governança C02](specs/mandato-prime-governance-contract.md)
- [Mandato Prime — integrações e saúde de fontes C03](specs/mandato-prime-integrations-contract.md)
- [Mandato Prime — resumo executivo C05](specs/mandato-prime-budget-contract.md)
- [Mandato Prime — Legislativo C06](specs/mandato-prime-legislative-contract.md)
- [Mandato Prime — diretório e recepção C07](specs/mandato-prime-political-contract.md)
- [Mandato Prime — eventos e acervo C08](specs/mandato-prime-events-contract.md)
- [Atuação Política — comparação e encomenda visual](specs/atuacao-politica-stitch.md)
- [Atuação Política — contratos e integração](specs/atuacao-politica-backend.md)
- [Atuação Política por rota e cartões do Trello](specs/atuacao-politica/README.md)
  - [Diretório de Lideranças](specs/atuacao-politica/diretorio-liderancas.md)
  - [Cadastro de Liderança](specs/atuacao-politica/cadastro-lideranca.md)
  - [Perfil da Liderança](specs/atuacao-politica/perfil-lideranca.md)
  - [Captação QR (Assessor)](specs/atuacao-politica/cartao-qr-assessor.md)
  - [Modo Recepção](specs/atuacao-politica/modo-recepcao.md)
  - [Agenda Oficial](specs/atuacao-politica/agenda-oficial.md)
  - [Agenda de Eventos](specs/atuacao-politica/agenda-eventos.md)
  - [Cadastro de Evento](specs/atuacao-politica/cadastro-evento.md)
  - [Detalhe de Evento](specs/atuacao-politica/detalhe-evento.md)
  - [Anotações do Evento](specs/atuacao-politica/anotacoes-evento.md)
  - [Acervo de Fotos](specs/atuacao-politica/acervo-fotos.md)
  - [Portaria & Check-in](specs/atuacao-politica/portaria-checkin.md)
- [Estratégias do Mandato por rota e cartões do Trello](specs/estrategias-do-mandato/README.md)
  - [Encomenda visual ao Stitch](specs/estrategias-do-mandato/stitch.md)
  - [Plano de engenharia](specs/estrategias-do-mandato/engenharia.md)
  - [Ficha EST01](specs/estrategias-do-mandato/estrategias.md)
- [Mandato Prime — resumos e relatórios C09](specs/mandato-prime-briefs-contract.md)
- [Chat factual do gabinete — C11 v1](specs/mandato-ai-chat-contract.md)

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

## Desenvolvimento assistido por IA

- [Catálogo de skills e modo de uso](skills/README.md)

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
  - [ADR 014 — Credenciais de integrações no Firestore HML](adr/ADR-014-credenciais-firestore-hml.md)
  - [ADR 016 — Frontend e Functions FNS no Docker Compose](adr/ADR-016-compose-functions-fns.md)
  - [ADR 017 — Leitura individual de alertas](adr/ADR-017-leitura-individual-de-alertas.md)
  - [ADR 018 — Preferências e entregas de alertas](adr/ADR-018-preferencias-e-entregas-de-alertas.md)
  - [ADR 020 — Governança de gabinete e permissões (aceito)](adr/ADR-020-governanca-gabinete-permissoes.md)
  - [ADR 021 — Sessões temporárias de suporte da plataforma](adr/ADR-021-sessoes-temporarias-de-suporte.md)
  - [ADR 022 — App Check no console da plataforma](adr/ADR-022-app-check-plataforma.md)
  - [ADR 023 — Ciclo de vida, pausa e cancelamento de tenants](adr/ADR-023-ciclo-de-vida-de-tenants.md)
- [Constituição e guardrails](constitution.md)
- [Plano de ação da auditoria](plano-de-acao.md)
- [Registro de validações](validation-log.md)
- [Modelo de módulo](templates/module.md)
- [Modelo de ADR](templates/adr.md)

## Referências históricas

- [Emendas e pesquisa legislativa — outubro de 2026](emendas-e-pesquisa-legislativa.md)
- [Fontes públicas do mandato](mandato-fontes-publicas.md)
- [Interface e histórico do mandato](mandato-layout.md)

  - [ADR 015 — Emendas com fontes públicas e complemento autenticado](adr/ADR-015-emendas-fontes-publicas.md)

  - [ADR 019 — Diagnóstico dev de emendas](adr/ADR-019-diagnostico-dev-emendas.md)

- [Preparação local do backend para homologação](specs/mandato-prime-backend-readiness.md)

- [C10 v1.9 — Planos, implantação e faturamento Mandato](specs/mandato-prime-platform-billing-contract.md)
- [Central de e-mails](specs/platform-email-delivery-contract.md)

- [ADR 024 — Planos, implantação e faturamento do Mandato](adr/ADR-024-planos-implantacao-faturamento-mandato.md)

- [ADR 025 — Destinatário recuperável da implantação](adr/ADR-025-destinatario-recuperavel-implantacao.md)

- [ADR 026 — Cadastro Auth pelo convidado](adr/ADR-026-cadastro-auth-pelo-convidado.md)

- [ADR 027 — E-mail do convite na ativação](adr/ADR-027-email-do-convite-na-ativacao.md)

- [ADR 028 — E-mail no fragmento do convite](adr/ADR-028-email-no-fragmento-do-convite.md)

- [ADR 029 — App Check da ativação no emulador](adr/ADR-029-app-check-ativacao-emulador.md)

- [ADR 030 — Ativação automática após aceite verificado](adr/ADR-030-ativacao-automatica-apos-aceite.md)

- [ADR 031 — Reutilização da conta de gabinete cancelado](adr/ADR-031-reutilizacao-conta-gabinete-cancelado.md)

- [ADR 032 — CPF do parlamentar na implantação](adr/ADR-032-cpf-parlamentar-implantacao.md)

- [ADR 033 — App Check da governança no emulador](adr/ADR-033-app-check-governanca-emulador.md)
  - [ADR 034 — App Check no chat com IA](adr/ADR-034-app-check-chat-ia.md)
  - [ADR 035 — Reconciliação do administrador único em HML](adr/ADR-035-reconciliacao-admin-unico-hml.md)
  - [ADR 036 — Gemini no chat factual](adr/ADR-036-gemini-chat-factual.md)
  - [ADR 037 — Leituras múltiplas no chat factual](adr/ADR-037-leituras-multiplas-chat-factual.md)
  - [ADR 038 — Invocação sem checagem IAM nas Functions de produção](adr/ADR-038-invocacao-sem-checagem-iam-producao.md)
  - [ADR 039 — Retirada do Vite e transição para Next.js](adr/ADR-039-retirada-vite-transicao-nextjs.md)
  - [ADR 040 — Next.js em containers de desenvolvimento e produção](adr/ADR-040-nextjs-docker-dev-prod.md)
  - [ADR 041 — Administração global vinculada ao IAM](adr/ADR-041-superadmin-iam.md)
  - [ADR 042 — Gestão delegada do IAM do projeto](adr/ADR-042-gestao-iam-delegada.md)
  - [ADR 043 — Inspeção de convite sem App Check](adr/ADR-043-inspecao-convite-sem-app-check.md)
  - [ADR 044 — Envio por e-mail do convite de implantação](adr/ADR-044-envio-email-convite-implantacao.md)
  - [ADR 045 — Central de e-mails pela Hostinger](adr/ADR-045-central-emails-hostinger.md)
  - [ADR 046 — Contato parlamentar e contas da implantação](adr/ADR-046-contato-parlamentar-contas-implantacao.md)
  - [ADR 047 — Aceite antes da confirmação do e-mail](adr/ADR-047-aceite-antes-da-confirmacao.md)
  - [ADR 048 — Desativação do App Check nas Callables](adr/ADR-048-desativacao-app-check.md)

- [Beneficiários C04-B1 v1](specs/mandato-prime-beneficiaries-contract.md)
- [Alertas de execução — contrato C04-A1 v1](specs/mandato-prime-execution-alerts-contract.md)

- [Consulta e alertas de programas — C04-P1 v1](specs/mandato-prime-programs-contract.md)

* [Integração do frontend Mandato Prime](specs/mandato-prime-frontend-integration.md)

- [ADR 049 — Arquivamento de perfis de sistema](adr/ADR-049-arquivamento-perfis-sistema.md)

- [Meu Resultado — contrato v1](specs/mandato-prime-my-result-contract.md)
- [ADR 050 — Meu Resultado no gabinete C02](adr/ADR-050-meu-resultado-c02.md)

  - [ADR 051 — Permissões de Meu Resultado em homologação](adr/ADR-051-permissoes-meu-resultado-hml.md)
  - [ADR 052 — Candidatura do parlamentar por exercício](adr/ADR-052-candidatura-do-parlamentar-por-exercicio.md)
  - [ADR 053 — Território e Instagram em Meu Resultado](adr/ADR-053-meu-resultado-territorio-e-instagram.md)
  - [ADR 054 — Autogestão do administrador do plano](adr/ADR-054-autogestao-administrador-plano.md)
  - [ADR 055 — Percentual eleitoral histórico com denominador do TSE](adr/ADR-055-percentual-eleitoral-historico.md)
  - [ADR 056 — Cargo eleitoral por exercício do parlamentar](adr/ADR-056-cargo-eleitoral-por-exercicio.md)
  - [ADR 057 — Delegação pelo administrador do plano](adr/ADR-057-delegacao-administrador-plano.md)
  - [ADR 058 — Acesso ao Mapa Territorial em homologação](adr/ADR-058-mapa-territorial-hml.md)
  - [ADR 059 — Estratégias para assessoria legislativa](adr/ADR-059-estrategias-assessoria-legislativa.md)
  - [ADR 060 — Leitura de planos eleitorais em homologação](adr/ADR-060-leitura-planos-eleitorais-hml.md)
  - [ADR 061 — Antecipação do acesso ao plano agendado](adr/ADR-061-antecipacao-acesso-plano.md)
  - [ADR 062 — Credencial SIOP por usuário](adr/ADR-062-credencial-siop-por-usuario.md)

- [Central e saúde de entregas — contrato v1](specs/delivery-health-contract.md)
- [ADR 063 — Central de Alertas e saúde administrativa de entregas](adr/ADR-063-central-alertas-saude-entregas.md)
- [ADR 064 — Next.js em Hosting e Cloud Run na homologação](adr/ADR-064-nextjs-hosting-cloud-run-hml.md)

- [ADR-065-ssr-emendas](adr/ADR-065-ssr-emendas.md)

- [ADR-066-classificacao-publica-camara](adr/ADR-066-classificacao-publica-camara.md)

- [Reconciliação de homologação e otimizações](specs/rollback-hml-reconciliation.md)

- [ADR 067 — Administração delegada Guarda-Chuva](adr/ADR-067-administracao-delegada-guarda-chuva.md)
- [Guarda-Chuva Parlamentar C12](specs/mandato-prime-umbrella-contract.md)
- [Referências Stitch C12](references/stitch/README.md)

- [ADR 068 — Permissões atuais do plano](adr/ADR-068-permissoes-atuais-do-plano.md)

- [ADR 069 — Guarda-Chuva sem confirmação de e-mail](adr/ADR-069-guarda-chuva-sem-confirmacao-email.md)

- [ADR 070 — Stitch como fonte única de verdade visual](adr/ADR-070-stitch-fonte-visual.md)
- [ADR 071 — Edição de perfis pelo gestor do gabinete](adr/ADR-071-edicao-perfis-pelo-gestor.md)

- [Fluxo canônico de design e implementação](../DESIGN.md)
