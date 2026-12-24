# Arquitetura

O chat factual C11 usa Gemini Interactions API e credenciais protegidas, conforme o [ADR 036](adr/ADR-036-gemini-chat-factual.md). O [ADR 037](adr/ADR-037-leituras-multiplas-chat-factual.md) limita e autoriza as leituras múltiplas por pergunta.

A reconciliação administrativa C02 v1 do gabinete HML com administrador único segue o [ADR 035](adr/ADR-035-reconciliacao-admin-unico-hml.md); não constitui ativação da migração v2.

## Central de Alertas e entregas

O [ADR 063](adr/ADR-063-central-alertas-saude-entregas.md) define a leitura compartilhada entre sininho, Central e páginas por origem, com contagens independentes e recibos individuais. `mandatoDeliveryHealth` projeta metadados dos históricos canônicos de e-mail/WhatsApp e registra apenas os caminhos sem histórico. Autorizações administrativas, revisão por versão, idempotência dos testes e cobertura histórica seguem o [contrato](specs/delivery-health-contract.md). Abrir essas superfícies não coleta fontes nem dispara mensagens.

## Permissões atuais dos planos

O [ADR 068](adr/ADR-068-permissoes-atuais-do-plano.md) separa o catálogo funcional atual do histórico comercial C10. A autorização transacional resolve o plano de acesso vigente e lê suas permissões atuais, preservando perfis, preços e faturas. Remover Guarda-Chuva bloqueia a delegação imediatamente e suspende os vínculos na reconciliação.

## Visão geral

A árvore ativa contém um backend Firebase multi-tenant. Firebase Auth identifica o usuário, Firestore armazena dados operacionais e Cloud Functions concentra autorização, integrações externas e tarefas agendadas. O Next.js em `frontend/` consome os contratos deste backend e possui imagens Docker de desenvolvimento/produção conforme o [ADR 040](adr/ADR-040-nextjs-docker-dev-prod.md). [ADR 039](adr/ADR-039-retirada-vite-transicao-nextjs.md)

| Componente | Responsabilidade | Fonte |
| --- | --- | --- |
| Autenticação | Sessão e identidade | Firebase Auth |
| Dados | Persistência e isolamento por gabinete | Firestore e [regras](../firestore.rules) |
| Backend | Autorização privilegiada e processamento | `functions/src/`, região `southamerica-east1` |
| Arquivos | Objetos controlados pelo backend | Cloud Storage e [regras](../storage.rules) |
| Publicação | Functions, regras e índices | `firebase.json` e [CI/CD](ci-cd.md) |

Os destinos de navegação e os contratos para a interface estão no [guia do Next.js](specs/stitch-mapa-de-rotas.md).

## Modos do produto

Um tenant pode operar em `campaign` ou `mandate`, conforme `Tenant.systemMode`.

- Campanha: apoiadores, rede, líderes, agenda, grupos, financeiro, pagamentos, resultados e mobilização.
- Mandato: resultado eleitoral, território, agenda pública/privada, emendas, pesquisa legislativa, propostas, comunicação e reembolsos.

O modo altera navegação e disponibilidade de seções, mas não substitui a autorização. Links diretos continuam sujeitos ao perfil, ao status do tenant e às verificações do backend.

O ciclo administrativo de tenant é `onboarding`, `active`, `paused` ou `cancelled`. Pausa pode ser revertida; cancelamento é terminal e preserva os dados e a auditoria. O serviço de plataforma executa a transição com revisão, recibo idempotente e auditoria; os guards operacionais continuam exigindo status ativo. O ID do tenant usa slug do parlamentar no formato `{nome-do-parlamentar}-mandato`, com sufixo numérico em colisões. A identidade parlamentar pode ser reutilizada em uma nova ativação somente depois que o tenant anterior estiver cancelado. Consulte o [ADR 023](adr/ADR-023-ciclo-de-vida-de-tenants.md) e o [contrato C02](specs/mandato-prime-governance-contract.md#listagem-e-catálogo-oficial-da-plataforma).

Em Mandato, `/alertas` reúne as listas de emendas, programas, comunicação oficial e notícias. Cada monitor continua dono de seus eventos e coleta. A leitura individual usa recibos privados compartilhados entre as Callables, conforme o [ADR 017](adr/ADR-017-leitura-individual-de-alertas.md). Preferências e intenções de entrega usam uma outbox comum, com jobs de e-mail e WhatsApp específicos, conforme o [ADR 018](adr/ADR-018-preferencias-e-entregas-de-alertas.md).

## Fluxos de acesso

### Suporte temporário da plataforma

O superadmin pode abrir uma sessão explicitamente vinculada a um gabinete ativo, com justificativa, expiração e permissões C02 selecionadas. O vínculo permanente da conta não muda. Cada Callable adaptada revalida a sessão e a permissão no backend; o token não é autorização para SDK direto. `mandatoPlatform` e `mandatoTeam` não exigem App Check, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md); Firebase Auth e autorização persistida continuam obrigatórios. Consumidores sem suporte explícito negam a chamada. Consulte o [ADR 021](adr/ADR-021-sessoes-temporarias-de-suporte.md) e o [contrato C02](specs/mandato-prime-governance-contract.md#sessões-temporárias-de-suporte-da-plataforma).

### Acesso direto ao Firestore

O frontend consulta algumas coleções diretamente. As regras exigem autenticação, tenant ativo, papel compatível e correspondência de `tenantId`. Coleções sensíveis são bloqueadas para o navegador e só podem ser acessadas pelo backend.

### Operações privilegiadas

O frontend chama Cloud Functions para criar usuários, importar dados, executar integrações, pesquisar fontes oficiais e operar pagamentos. Cada handler deve reconstruir a autorização a partir de `request.auth` e do perfil salvo; parâmetros enviados pelo navegador não são prova de identidade ou permissão.

### Processamento assíncrono

O monitor diário de Comunicação e Notícias segue o mesmo backend Firebase: agendamento → jobs por tenant/fonte com checkpoint → eventos internos privados → outbox comum de intenções → jobs WhatsApp e e-mail opt-in. Pagamentos de Emendas também entram nessa outbox após o monitor registrar o evento. A primeira leitura é linha de base; falhas parciais permanecem visíveis. O contrato e os limites estão no [Módulo Comunicação](modules/communications.md#monitor-diário-de-comunicação-e-notícias).

Monitores de emendas, alertas, Instagram e mobilização executam por agenda ou fila. Webhooks de WhatsApp e Banco do Brasil entram por endpoints HTTP e precisam validar assinatura, segredo ou vínculo antes de alterar estado.

O monitor de emendas alimenta uma visão de leitura por tenant, exercício e código oficial do autor em `amendmentMonitors/{tenantId}/scopes/{scopeHash}`. A busca usa essa visão e expõe frescor e cobertura; coletas externas ocorrem no monitor ou em atualização solicitada. Veja o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

O resumo executivo do Dashboard é materializado e publicado na mesma revisão imutável dos cartões, detalhes e evidências. A Callable lê esse resumo e mantém compatibilidade com retratos anteriores, conforme o [contrato C05](specs/mandato-prime-budget-contract.md#leitura-materializada-do-dashboard). O diagnóstico de cobertura por emenda também é publicado nessa revisão, em envelope compactado próprio; sua listagem paginada e seu PDF leem o retrato sem coleta, mantendo falhas gerais separadas de impactos individualizados. A navegação compartilha o contexto autorizado em memória entre Dashboard e Consulta. O mesmo escopo guarda até doze observações mensais dos retratos publicados; sua atualização é atômica com o marcador da revisão. A leitura deriva indicadores sobre populações pareadas e distingue observações de séries mensais oficiais, sem criar coleta na navegação.

A consulta de beneficiários em `/emendas/beneficiarios` usa a mesma Firebase Callable e visão materializada. Ela filtra o CNPJ exato após validar tenant, autor e exercício; o cadastro empresarial complementar é obtido por um adapter servidor com cache privado por tenant. O modal dos CNPJs da área Emendas reutiliza esse contrato.

O submenu `/emendas/acompanhamento` usa a Callable de Emendas para guardar planejamento e anotações por tenant e código oficial. A página resolve o contexto público na visão materializada e mantém as anotações internas em coleção separada, sem modificar a coleta ou a execução financeira.

### Observabilidade

Operações instrumentadas recebem um `operationId` no backend e podem receber um `clientRequestId` do frontend. Eventos técnicos estruturados seguem para o Cloud Logging; `operationRuns` mantém somente o resumo da execução e suas etapas de API ou linhagem para inspeção administrativa no Firestore. Auditoria de negócio, evidência bruta e observabilidade possuem ciclos de vida separados. A adoção inicial cobre o módulo de emendas, conforme o [ADR 009](adr/ADR-009-observabilidade-rastreavel.md).

## Fronteiras arquiteturais

- `tenantId` é a fronteira primária de dados do cliente.
- O navegador não recebe credenciais de integrações nem chaves de criptografia.
- Dados oficiais externos podem ser incompletos ou indisponíveis; falha técnica não equivale a ausência factual.
- Pagamento enviado, aceito ou consistente não equivale a crédito concluído.
- Catálogos públicos estáticos não devem conter CPF, contato ou outros campos pessoais desnecessários.
- O backend usa `southamerica-east1` como região principal das Functions.

## Implantação

Push validado em `developer` publica Functions nomeadas, regras e índices em HML. As verificações e comandos manuais estão em [Operação](operations.md) e [CI/CD](ci-cd.md). A release de Hosting segue independente. A transição de frontend deve preservar o encaminhamento de contratos financeiros e os links públicos documentados no [guia de integração](specs/stitch-mapa-de-rotas.md).

## Origem das credenciais em homologação

As integrações HML leem suas configurações protegidas no Firestore remoto pelo backend. A identidade inicial do Admin SDK e a raiz de criptografia continuam entregues pela infraestrutura antes do acesso ao banco. A leitura não possui fallback de projeto, ambiente ou tenant e não mantém cache de valores. Produção preserva a origem anterior. A decisão está no [ADR 014](adr/ADR-014-credenciais-firestore-hml.md), com contrato em [Integrações](integrations.md#credenciais-no-firestore-remoto-de-homologação).

## Emendas: coleta pública e materialização

A posição na Câmara usa uma classificação pública compartilhada por exercício e uma projeção pessoal autorizada, conforme o [ADR 066](adr/ADR-066-classificacao-publica-camara.md).

A abertura de documento do Dashboard e da Consulta usa o retrato autorizado conforme o [ADR 065](adr/ADR-065-ssr-emendas.md). A coleta periódica continua no backend.

A consulta e os alertas de Emendas reutilizam Callables com a fronteira descrita no [modelo de segurança](security-model.md). Os destinos da interface constam no [guia do Next.js](specs/stitch-mapa-de-rotas.md).

O [ADR 015](adr/ADR-015-emendas-fontes-publicas.md) mantém a arquitetura existente: adapters de fontes oficiais → validação de escopo/integridade → snapshots por tenant/autor/exercício → reconciliação → visão materializada e notificações. O frontend consulta a visão via Callable. Complemento autenticado e cobertura setorial permanecem separados da base pública. Datas de posição e consulta são distintas; o preenchimento histórico é progressivo.

No C03, a credencial SIOP GraphQL pertence ao UID autenticado dentro do gabinete. A coleta agendada não usa essa credencial; a atualização manual autorizada pode usá-la para complementar o retrato compartilhado. O [ADR 062](adr/ADR-062-credencial-siop-por-usuario.md) define o escopo, a migração e os limites desse fluxo.

## Execução local

`npm run dev` inicia Next.js, Functions e Emulator UI em Docker Compose usando Auth, Firestore e Storage remotos de HML. `npm run dev:backend` usa emuladores no projeto demo. Veja [Operação](operations.md#desenvolvimento-com-docker-compose).

## Diagnóstico de valores em desenvolvimento

O painel de Emendas combina memória financeira, snapshots e operações registradas por uma leitura administrativa da Callable, limitada ao Functions Emulator. Não há acesso direto do navegador a `operationRuns`. A projeção reutiliza `projectAmendmentFinancials` e a composição territorial reutiliza `summarizeMunicipalityIndicators`; referências históricas inexistentes permanecem ausentes. Contrato, proteção e limites: [ADR 019](adr/ADR-019-diagnostico-dev-emendas.md).

## Evolução proposta de identidade e governança

O [ADR 020, aceito](adr/ADR-020-governanca-gabinete-permissoes.md) descreve a evolução para catálogo de ações/perfis, vínculo único por assessor e provisionamento idempotente no Firebase existente. Ainda não altera a arquitetura executada nem habilita permissões novas. Contratos e pré-requisitos de migração estão na [matriz Mandato Prime](specs/mandato-prime-requirements-matrix.md) e no [C02](specs/mandato-prime-governance-contract.md). A [evolução v2](specs/mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação) define perfis personalizados por gabinete e uma projeção versionada para o shell Mandato.

## Legislativo C06 aditivo

O módulo `mandato-legislative` mantém minutas e consultas temáticas em coleção privada por tenant, dentro do monólito modular com Firebase Callable. Reutiliza política C02 e a pesquisa oficial existente, mantendo sua ativação desabilitada. O agendador enfileira agendas vencidas com deduplicação transacional; jobs persistentes conciliam recibos e revalidam o operador e o tenant. A leitura de produção oficial mantém cache privado e capturas de origem. Revisões, recibos, auditoria e leases preservam a distinção entre preparação interna e registro oficial. Interesses persistem no mesmo domínio. Monitores com seleção explícita reutilizam os leitores oficiais sob orçamento por execução; os registros anteriores preservam seu coletor até configuração explícita. Eventos de monitores optantes enfileiram jobs idempotentes no transporte WhatsApp existente; o processador revalida consentimento e autorização antes do provedor. Contrato e fronteiras pendentes: [Legislativo C06](specs/mandato-prime-legislative-contract.md).

## Diretório e recepção C07 aditivos

`mandato-political` complementa origens de liderança existentes com metadados versionados, notas e atendimentos internos. Usa Callable, política C02 e transações no mesmo backend, sem alterar tenant/árvore ou ativar os perfis. A projeção de recepção é independente do dossiê completo. Contrato: [C07](specs/mandato-prime-political-contract.md).

## Eventos e resumos C08–C09 aditivos

`mandato-events`, `mandato-event-media` e `mandato-event-notices` usam Callables, Firestore e Storage existentes para inscrições, consentimentos, presença interna, acervo e preparação operacional de avisos. Reservas/recibos conciliam escrita entre serviços; o transporte real não tem trigger habilitado. `mandato-briefs` compõe fatos dos retratos C05, referências C06 e contagens internas C08, com exportação inline e fila de exportação privada. Trigger/recovery de `mandato-brief-exports` usam leases e artefatos por geração no Storage, dentro do mesmo backend e sob o gate C09 desativado. Não introduzem API, plataforma ou modelo de execução diferente do monólito modular. Contratos: [C08](specs/mandato-prime-events-contract.md) e [C09](specs/mandato-prime-briefs-contract.md).

O perfil próprio aditivo `mandato-self` persiste preferências em coleção privada separada dos dados de autoridade legados. Coach e exportações C09 reutilizam contexto autorizado e cálculos canônicos: modelo só prioriza candidatos de conferência, e jobs fixam dono/tenant/hash antes de gerar artefato privado. Permanecem no backend modular/Callables existente, com gates desativados. Contratos: [C02](specs/mandato-prime-governance-contract.md) e [C09](specs/mandato-prime-briefs-contract.md).

`mandato-intake` e `mandato-event-surveys` continuam no monólito Callable/Firestore: credenciais opacas distinguem submissão/retirada, emissores são revalidados e transações mantêm cotas/recibos/contagens. Não criam endpoint HTTP livre, conta, transporte, pessoa ou efeito político implícito. Contratos locais [C07](specs/mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) e [C08](specs/mandato-prime-events-contract.md#pesquisas-operacionais-rf-29); gates permanecem desativados.

A implementação C02 v2 adiciona política de perfis personalizados, operações transacionais e projeção de navegação no backend Callable existente, sob gate desativado. O preparador produz plano privado sem aplicar migração. Não converte contas v1; a compatibilidade operacional limita-se aos consumidores e ações descritos na fronteira comum abaixo. Esquema e rollout: [C02 v2](specs/mandato-prime-governance-contract.md#implementação-local-do-backend-v2), conforme o ADR 020 aceito.

`mandato-authorization` integra os resolvedores v1/v2 aos consumidores operacionais, mantendo os envelopes de domínio e o monólito modular. A versão de autorização é derivada dos documentos persistidos; não há fallback para v1. Entradas legadas adaptadas sem equivalência recebem uma barreira de versão e os destinos disponíveis são configurados pelo servidor por família/gate. Escopo e pendências constam no [C02](specs/mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2); nenhuma migração ou ativação foi incorporada a esses leitores.

`mandato-membership-v2` confirma convite/estado em Firestore sem efeito em Auth; `mandato-initial-governance` atribui explicitamente o primeiro gestor após a ativação verificada. Os adaptadores de plataforma/ativação/onboarding permanecem Callables do monólito. `mandato-cutover-v2` implementa ensaio interno paginado com fechamento do guard, posições duráveis e rollback conservador; é recusado fora do emulador demo. Não introduzem plataforma ou arquitetura diferente. Contrato e preparação operacional no [C02](specs/mandato-prime-governance-contract.md#ensaio-local-de-aplicação-e-rollback).

A rota `/ativar-mandato` monta a ativação fora do shell operacional. A página autentica com Firebase e consome `mandatoDeploymentActivation` para C10 ou `mandatoActivation` para convite legado C02. O aceite C10 aceita e-mail Auth ainda não confirmado quando corresponde ao destinatário e ao token; C02 conserva sua exigência de verificação. A confirmação C10 passa a Meu Perfil após a entrada. Os gates de backend continuam controlando a integração por ambiente.

## Plataforma Mandato C10

O módulo `functions/src/mandato-platform-billing.ts` concentra planos versionados, implantação independente do aceite e faturamento manual. A política comum v2 lê o teto do acordo no mesmo contexto transacional; a navegação recebe a mesma interseção. SDK direto das coleções C10 é negado. Callables, snapshots, calendário e limites no [contrato C10 v1](specs/mandato-prime-platform-billing-contract.md), decisão no [ADR 024](adr/ADR-024-planos-implantacao-faturamento-mandato.md). Não há gateway nem scheduler financeiro nesta versão.

O [ADR 061](adr/ADR-061-antecipacao-acesso-plano.md) permite antecipar apenas o teto de acesso do próximo plano aditivo já agendado. O acordo mantém uma referência privada `earlyAccess`; a autorização C02 a lê na mesma transação e avança a revisão de política. Termos comerciais e faturas continuam usando a competência e o dia de vencimento originais.

A autogestão de perfis e a autodesativação do administrador do plano são exceções C02 v2 verificadas no servidor pelo acordo C10 e pelo perfil `plan_administrator`. Continuam transacionais, sujeitas ao teto do plano, à delegação e à permanência de outro gestor ativo. A tela usa uma indicação de capacidade retornada pela Callable, sem decidir a autorização. Decisão no [ADR 054](adr/ADR-054-autogestao-administrador-plano.md).

O [ADR 057](adr/ADR-057-delegacao-administrador-plano.md) permite ao administrador vinculado delegar as ações permitidas pelo plano e pelo guard, sem exigir que as possua; a autorização para executar cada operação continua baseada nos próprios perfis.

O [ADR 058](adr/ADR-058-mapa-territorial-hml.md) registra uma exceção administrativa específica de homologação para liberar a consulta territorial no plano vigente e ao administrador inicial do gabinete Fernando Máximo.

O [ADR 059](adr/ADR-059-estrategias-assessoria-legislativa.md) inclui leitura, escrita e análise de Estratégias no perfil de sistema C02 `assessor_legislativo`. O teto efetivo dos planos C10 inclui essas ações sem reescrever termos comerciais; a atribuição ativa do perfil e a autorização por tenant continuam necessárias.

O [ADR 025](adr/ADR-025-destinatario-recuperavel-implantacao.md) define o endereço de convite recuperável: envelope AES-GCM privado no acordo C10, consulta exclusiva do superadmin em detalhes e HMAC mantido para validar o aceite. O [ADR 047](adr/ADR-047-aceite-antes-da-confirmacao.md) coloca a confirmação de e-mail após o aceite C10.

O [ADR 026](adr/ADR-026-cadastro-auth-pelo-convidado.md) permite cadastro de senha pelo convidado diretamente no Firebase Auth. Inspeção C10/C02 seleciona a família do convite; o aceite C10 confere e-mail Auth e HMAC sem exigir verificação prévia, conforme ADR 047. Login após aceite C10 não usa o onboarding legado de configuração.

O [ADR 027](adr/ADR-027-email-do-convite-na-ativacao.md) permite consultar o destinatário pelo token válido do convite C10. A ativação preenche e bloqueia o endereço retornado; tokens indisponíveis não revelam e-mail. Sem envelope em cadastro antigo, reemitir o convite. O aceite exige e-mail correspondente ao HMAC.

O [ADR 028](adr/ADR-028-email-no-fragmento-do-convite.md) define o e-mail codificado no fragmento do link C10. A inspeção valida o endereço contra HMAC antes de retornar ou preencher o campo; alteração na URL não altera o destinatário nem concede acesso. Aceite usa exclusivamente a identidade Auth. Sem envelope em acordo antigo, o endereço fornecido no link e correspondente ao HMAC permite recuperar o campo sem migrar dados.

O [ADR 048](adr/ADR-048-desativacao-app-check.md) dispensa App Check em todas as Callables, inclusive ativação C10/C02, após a publicação do backend atualizado. A inspeção continua validando o convite e o aceite exige Auth com e-mail correspondente ao destinatário; login CLI não autentica o navegador.

O [ADR 030](adr/ADR-030-ativacao-automatica-apos-aceite.md) ativa automaticamente implantações C10 prontas no aceite. Convites já aceitos podem retomar a ativação por uma mutação autenticada exclusiva do administrador vinculado; o login relê C01 após sucesso. C01 permanece read-only e implantação incompleta/pausada/cancelada não libera acesso. A data de ativação efetiva conserva a regra comercial da primeira competência no mês seguinte.

O [ADR 031](adr/ADR-031-reutilizacao-conta-gabinete-cancelado.md) registra a reutilização da conta Auth do administrador de gabinete C10 cancelado no novo aceite. O ADR 047 restringe a criação de implantações a destinatários sem conta preexistente. Perfil/binding são substituídos atomicamente, sem herdar permissões antigas; o vínculo anterior é arquivado em `mandatoBillingAgreements/{oldTenant}/formerAdministrators/{actorHash}`. Não reassociar conta de gabinete ativo, onboarding ou pausado, plataforma, legado, perfil desativado ou vínculo inconsistente.

`mandatoTeam` não exige atestação em nenhum ambiente na versão atual do código; preserva Firebase Auth e autorização C02, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md).

## Frontend Next.js em integração

A inspeção dos convites C10/C02 é pública mediante token. Aceite e retomada exigem Firebase Auth e validação do destinatário, sem App Check, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md).

O código importado está em `frontend/`, com sessão Firebase e adapters Callable conectados às telas originais do ZIP. A adaptação visual e funcional é parcial; veja a [análise por tela](specs/mandato-prime-frontend-integration.md). O empacotamento e a execução Docker usam `frontend/Dockerfile`, `compose.yaml` (dev) e `compose.prod.yaml` (standalone de produção), conforme o [ADR 040](adr/ADR-040-nextjs-docker-dev-prod.md). Em HML, a configuração preparada pelo [ADR 064](adr/ADR-064-nextjs-hosting-cloud-run-hml.md) mantém os sites Firebase Hosting e encaminha as rotas ao Next.js standalone no Cloud Run, preservando o webhook financeiro. O backend publicado permanece Firebase; nenhum corte de Hosting ocorreu e a publicação de produção continua pendente.


A transição da administração global para grants vinculados ao IAM está em implementação local e descrita no [ADR 041](adr/ADR-041-superadmin-iam.md). O gate permanece desligado; a arquitetura vigente só muda após validação e corte autorizados. A manutenção de perfis do gabinete pelo `gestor_gabinete`, inclusive perfis de sistema, segue o [ADR 071](adr/ADR-071-edicao-perfis-pelo-gestor.md).

A edição da política IAM do projeto usa autorização delegada da conta proprietária via Resource Manager. A identidade de execução consulta a política e o Google Cloud executa a alteração em nome do proprietário. [ADR 042](adr/ADR-042-gestao-iam-delegada.md)

O envio explícito de convites C10 usa recibo transacional antes do SMTP Hostinger, com estados `accepted`, `failed` e `delivery_unknown`. Criação/reemissão continuam separadas da comunicação externa; verificação de titularidade continua no Firebase Auth. Consulte o [ADR 044](adr/ADR-044-envio-email-convite-implantacao.md).

## Central de e-mails

A central registra novos envios pela Hostinger em `platformEmailDeliveries`, com destinatário cifrado, metadados e estados de tentativa. A leitura global ocorre pela Callable C10 autorizada; SDK direto é negado. A confirmação da própria conta usa `mandatoAccountEmail` e links gerados pelo Firebase Admin SDK, sem conceder acesso ao gabinete. Contratos, dados e limites: [Central de e-mails](specs/platform-email-delivery-contract.md) · [ADR 045](adr/ADR-045-central-emails-hostinger.md).

O [ADR 046](adr/ADR-046-contato-parlamentar-contas-implantacao.md) acrescenta contato parlamentar cifrado obrigatório para novas implantações e consulta de contas Auth por vínculos do gabinete, exclusivamente pela plataforma. Cadastro permanece no Firebase Auth com unicidade por e-mail; existência da conta não concede acesso ao gabinete. Contrato e limites: [C10](specs/mandato-prime-platform-billing-contract.md#contato-parlamentar-e-consulta-de-contas-v110).

O arquivamento de perfis de sistema sem vínculos ativos segue o [ADR 049](adr/ADR-049-arquivamento-perfis-sistema.md).

A integração de Meu Resultado usa projeção C02 por gabinete, definida no [ADR 050](adr/ADR-050-meu-resultado-c02.md) e no [contrato v1](specs/mandato-prime-my-result-contract.md).

A liberação administrativa de Meu Resultado em homologação foi autorizada no recorte do [ADR 051](adr/ADR-051-permissoes-meu-resultado-hml.md).

O vínculo automático ao parlamentar oficial, a persistência por exercício e a seleção inicial da candidatura mais recente confirmada seguem o [ADR 052](adr/ADR-052-candidatura-do-parlamentar-por-exercicio.md).

Território histórico, leitura/OAuth C02 do Instagram e análise pontual seguem o [ADR 053](adr/ADR-053-meu-resultado-territorio-e-instagram.md). Meu Resultado não contém conversa; sua integração futura pertence ao AI Mandato Coach, conforme o C09.

O percentual histórico consulta o denominador oficial por cargo/turno/UF em arquivo TSE separado, nos limites do leitor ZIP existente, conforme o [ADR 055](adr/ADR-055-percentual-eleitoral-historico.md).

O cargo eleitoral da candidatura pode variar por exercício sem alterar a identidade parlamentar do gabinete; a busca nos cargos parlamentares e a renovação de evidências seguem o [ADR 056](adr/ADR-056-cargo-eleitoral-por-exercicio.md).

## Guarda-Chuva Parlamentar C12

A administração delegada por vínculo, recurso do plano e contexto revogável segue o [ADR 067](adr/ADR-067-administracao-delegada-guarda-chuva.md) e o [contrato C12](specs/mandato-prime-umbrella-contract.md). A primeira superfície operacional permite gerenciar vínculos, convites, pagador e equipe do membro, revalidando o contexto no backend. A expansão aos demais módulos e a homologação real permanecem pendentes. A funcionalidade inicia desativada pela flag `MANDATO_UMBRELLA_ENABLED`.

O [ADR 069](adr/ADR-069-guarda-chuva-sem-confirmacao-email.md) remove o requisito `emailVerified` dos fluxos C12, mantendo autenticação, plano, perfil e destinatário. Não altera os atributos Auth nem as políticas de outros módulos.

## Autoridade visual

O [ADR 070](adr/ADR-070-stitch-fonte-visual.md) integra o projeto original Stitch DESIGN_V2 como fonte única da apresentação. [DESIGN.md](../DESIGN.md) define geração, exportação, transposição e comparação obrigatória. Componentes, tokens e referências Figma existentes são implementação e histórico; regras de negócio, segurança e contratos continuam canônicos no Git.
