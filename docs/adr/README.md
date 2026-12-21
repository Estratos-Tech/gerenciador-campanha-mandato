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
- [ADR 008 — Frontend SPA em React e Vite (substituído)](ADR-008-frontend-spa-react-vite.md)
- [ADR 009 — Observabilidade estruturada e rastreável](ADR-009-observabilidade-rastreavel.md)
- [ADR 010 — Visão materializada de emendas por tenant](ADR-010-visao-materializada-emendas.md)
- [ADR 014 — Credenciais de integrações no Firestore HML](ADR-014-credenciais-firestore-hml.md)

- [ADR 015 — Emendas com fontes públicas e complemento autenticado](ADR-015-emendas-fontes-publicas.md)

- [ADR 016 — Frontend e Functions FNS no Docker Compose](ADR-016-compose-functions-fns.md)
- [ADR 017 — Leitura individual de alertas](ADR-017-leitura-individual-de-alertas.md)
- [ADR 018 — Preferências e entregas de alertas](ADR-018-preferencias-e-entregas-de-alertas.md)

- [ADR 019 — Diagnóstico de valores de emendas em desenvolvimento](ADR-019-diagnostico-dev-emendas.md)

- [ADR 020 — Governança de gabinete e permissões por ação (aceito)](ADR-020-governanca-gabinete-permissoes.md)
- [ADR 021 — Sessões temporárias de suporte da plataforma](ADR-021-sessoes-temporarias-de-suporte.md)
- [ADR 022 — App Check no console da plataforma](ADR-022-app-check-plataforma.md)
- [ADR 023 — Ciclo de vida, pausa e cancelamento de tenants](ADR-023-ciclo-de-vida-de-tenants.md)

- [ADR 024 — Planos, implantação e faturamento do Mandato](ADR-024-planos-implantacao-faturamento-mandato.md)

Novos ADRs usam [o modelo](../templates/adr.md), numeração sequencial e nome curto em kebab-case.

- [ADR 025 — Destinatário recuperável da implantação](ADR-025-destinatario-recuperavel-implantacao.md)

- [ADR 026 — Cadastro Auth pelo convidado](ADR-026-cadastro-auth-pelo-convidado.md)

- [ADR 027 — E-mail do convite na ativação](ADR-027-email-do-convite-na-ativacao.md)

- [ADR 028 — E-mail no fragmento do convite](ADR-028-email-no-fragmento-do-convite.md)

- [ADR 029 — App Check da ativação no emulador](ADR-029-app-check-ativacao-emulador.md)

- [ADR 030 — Ativação automática após aceite verificado](ADR-030-ativacao-automatica-apos-aceite.md)

- [ADR 031 — Reutilização da conta de gabinete cancelado](ADR-031-reutilizacao-conta-gabinete-cancelado.md)

- [ADR 032 — CPF do parlamentar na implantação](ADR-032-cpf-parlamentar-implantacao.md)

- [ADR 033 — App Check da governança no emulador](ADR-033-app-check-governanca-emulador.md)

- [ADR 034 — App Check no chat com IA](ADR-034-app-check-chat-ia.md)

- [ADR 035 — Reconciliação do administrador único em HML](ADR-035-reconciliacao-admin-unico-hml.md)

- [ADR 036 — Gemini no chat factual](ADR-036-gemini-chat-factual.md)

- [ADR 037 — Leituras múltiplas no chat factual](ADR-037-leituras-multiplas-chat-factual.md)

- [ADR 038 — Invocação sem checagem IAM nas Functions de produção](ADR-038-invocacao-sem-checagem-iam-producao.md)
- [ADR 039 — Retirada do Vite e transição para Next.js](ADR-039-retirada-vite-transicao-nextjs.md)

- [ADR 040 — Next.js em containers de desenvolvimento e produção](ADR-040-nextjs-docker-dev-prod.md)

- [ADR 041 — Administração global vinculada ao IAM (aceito)](ADR-041-superadmin-iam.md)
- [ADR 042 — Gestão delegada do IAM do projeto](ADR-042-gestao-iam-delegada.md)
- [ADR 043 — Inspeção de convite sem App Check](ADR-043-inspecao-convite-sem-app-check.md)
- [ADR 044 — Envio por e-mail do convite de implantação](ADR-044-envio-email-convite-implantacao.md)

- [ADR 045 — Central de e-mails pela Hostinger](ADR-045-central-emails-hostinger.md)

- [ADR 046 — Contato parlamentar e contas da implantação](ADR-046-contato-parlamentar-contas-implantacao.md)
- [ADR 047 — Aceite antes da confirmação do e-mail](ADR-047-aceite-antes-da-confirmacao.md)
- [ADR 048 — Desativação do App Check nas Callables](ADR-048-desativacao-app-check.md)

- [ADR 049 — Arquivamento de perfis de sistema](ADR-049-arquivamento-perfis-sistema.md)

- [ADR 050 — Meu Resultado no gabinete C02](ADR-050-meu-resultado-c02.md)

- [ADR 051 — Permissões de Meu Resultado em homologação](ADR-051-permissoes-meu-resultado-hml.md)

- [ADR 052 — Candidatura do parlamentar por exercício](ADR-052-candidatura-do-parlamentar-por-exercicio.md)

- [ADR 053 — Território e Instagram em Meu Resultado](ADR-053-meu-resultado-territorio-e-instagram.md)
- [ADR 054 — Autogestão do administrador do plano](ADR-054-autogestao-administrador-plano.md)
- [ADR 055 — Percentual eleitoral histórico com denominador do TSE](ADR-055-percentual-eleitoral-historico.md)
- [ADR 056 — Cargo eleitoral por exercício do parlamentar](ADR-056-cargo-eleitoral-por-exercicio.md)
- [ADR 057 — Delegação pelo administrador do plano](ADR-057-delegacao-administrador-plano.md)
- [ADR 058 — Acesso ao Mapa Territorial em homologação](ADR-058-mapa-territorial-hml.md)
- [ADR 059 — Estratégias para assessoria legislativa](ADR-059-estrategias-assessoria-legislativa.md)
- [ADR 060 — Leitura de planos eleitorais em homologação](ADR-060-leitura-planos-eleitorais-hml.md)
- [ADR 061 — Antecipação do acesso ao plano agendado](ADR-061-antecipacao-acesso-plano.md)
- [ADR 062 — Credencial SIOP por usuário](ADR-062-credencial-siop-por-usuario.md)

- [ADR 063 — Central de Alertas e saúde administrativa de entregas](ADR-063-central-alertas-saude-entregas.md)
- [ADR 064 — Next.js em Hosting e Cloud Run na homologação](ADR-064-nextjs-hosting-cloud-run-hml.md)
- [ADR 065 — Primeira leitura privada de emendas no Next.js](ADR-065-ssr-emendas.md)
- [ADR 066 — Classificação pública compartilhada da Câmara](ADR-066-classificacao-publica-camara.md)

- [ADR 067 — Administração delegada Guarda-Chuva](ADR-067-administracao-delegada-guarda-chuva.md)

- [ADR 068 — Permissões atuais do plano](ADR-068-permissoes-atuais-do-plano.md)

- [ADR 069 — Guarda-Chuva sem confirmação de e-mail](ADR-069-guarda-chuva-sem-confirmacao-email.md)

- [ADR 070 — Stitch como fonte única de verdade visual](ADR-070-stitch-fonte-visual.md)
- [ADR 071 — Edição de perfis pelo gestor do gabinete](ADR-071-edicao-perfis-pelo-gestor.md)
