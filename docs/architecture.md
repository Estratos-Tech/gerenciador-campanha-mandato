# Arquitetura

## Visão geral

O sistema é uma aplicação web React/TypeScript multi-tenant, com frontend compilado pelo Vite e publicado no Firebase Hosting. Firebase Authentication identifica o usuário. O Firestore armazena dados operacionais e o Cloud Functions concentra operações privilegiadas, integrações externas e tarefas agendadas.

```mermaid
flowchart LR
  U[Usuário] --> H[Firebase Hosting]
  H --> F[React + Vite]
  F --> A[Firebase Auth]
  F --> D[(Firestore)]
  F --> C[Cloud Functions\nsouthamerica-east1]
  C --> D
  C --> S[(Cloud Storage)]
  C --> E[Serviços externos]
  Q[Cloud Scheduler / eventos] --> C
  W[Webhooks externos] --> C
```

## Componentes

| Componente | Responsabilidade | Fontes principais |
| --- | --- | --- |
| Frontend | navegação, formulários, consultas em tempo real e apresentação | `app/`, `components/`, `hooks/`, `lib/` |
| Entrada Vite | inicialização do aplicativo publicado | `firebase-app/main.tsx`, `vite.firebase.config.ts` |
| Autenticação | sessão e identidade do usuário | Firebase Auth, `lib/firebase.ts` |
| Dados | persistência operacional e isolamento por `tenantId` | Firestore, `lib/tenant.ts`, `firestore.rules` |
| Backend | autorização privilegiada, integrações e processamento | `functions/src/` |
| Arquivos | propostas públicas arquivadas e outros objetos controlados pelo backend | Cloud Storage, `storage.rules` |
| Publicação | Hosting, Functions, regras e índices | `firebase.json`, `.firebaserc` |

### Navegação e carregamento do frontend

O frontend usa `BrowserRouter`; a URL é a fonte de verdade da seção ativa. `lib/app-routes.ts` concentra os caminhos, a resolução das seções, as rotas públicas e os escopos de dados necessários por área. O Firebase Hosting direciona as rotas da SPA para `index.html`, preservando links diretos, atualização da página e histórico do navegador.

Áreas funcionais externas ao shell são carregadas com `React.lazy` e `Suspense`. Os listeners de coleções operacionais do Firestore são abertos apenas quando a seção ativa declara que consome aquele conjunto de dados; tenant, perfil e autorização continuam sendo carregados no shell. Essa otimização não altera as regras de segurança nem transforma a presença de um link em autorização.

## Modos do produto

Um tenant pode operar em `campaign` ou `mandate`, conforme `Tenant.systemMode`.

- Campanha: apoiadores, rede, líderes, agenda, grupos, financeiro, pagamentos, resultados e mobilização.
- Mandato: resultado eleitoral, território, agenda pública/privada, emendas, pesquisa legislativa, propostas, comunicação e reembolsos.

O modo altera navegação e disponibilidade de seções, mas não substitui a autorização. Links diretos continuam sujeitos ao perfil, ao status do tenant e às verificações do backend.

Em Mandato, `/alertas` reúne as listas de emendas, programas, comunicação oficial e notícias. Cada monitor continua dono de seus eventos e coleta. A leitura individual usa recibos privados compartilhados entre as Callables, conforme o [ADR 017](adr/ADR-017-leitura-individual-de-alertas.md). Preferências e intenções de entrega usam uma outbox comum, com jobs de e-mail e WhatsApp específicos, conforme o [ADR 018](adr/ADR-018-preferencias-e-entregas-de-alertas.md).

## Fluxos de acesso

### Acesso direto ao Firestore

O frontend consulta algumas coleções diretamente. As regras exigem autenticação, tenant ativo, papel compatível e correspondência de `tenantId`. Coleções sensíveis são bloqueadas para o navegador e só podem ser acessadas pelo backend.

### Operações privilegiadas

O frontend chama Cloud Functions para criar usuários, importar dados, executar integrações, pesquisar fontes oficiais e operar pagamentos. Cada handler deve reconstruir a autorização a partir de `request.auth` e do perfil salvo; parâmetros enviados pelo navegador não são prova de identidade ou permissão.

### Processamento assíncrono

O monitor diário de Comunicação e Notícias segue o mesmo backend Firebase: agendamento → jobs por tenant/fonte com checkpoint → eventos internos privados → outbox comum de intenções → jobs WhatsApp e e-mail opt-in. Pagamentos de Emendas também entram nessa outbox após o monitor registrar o evento. A primeira leitura é linha de base; falhas parciais permanecem visíveis. O contrato e os limites estão no [Módulo Comunicação](modules/communications.md#monitor-diário-de-comunicação-e-notícias).

Monitores de emendas, alertas, Instagram e mobilização executam por agenda ou fila. Webhooks de WhatsApp e Banco do Brasil entram por endpoints HTTP e precisam validar assinatura, segredo ou vínculo antes de alterar estado.

O monitor de emendas alimenta uma visão de leitura por tenant, exercício e código oficial do autor em `amendmentMonitors/{tenantId}/scopes/{scopeHash}`. A busca usa essa visão e expõe frescor e cobertura; coletas externas ocorrem no monitor ou em atualização solicitada. Veja o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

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

`npm run deploy` compila frontend e backend e publica Hosting, Functions, regras e índices. O Firebase não garante atomicidade entre todos esses serviços. Em falha parcial, o operador deve conferir quais recursos foram publicados antes de repetir a operação.

O documento HTML da SPA usa cache público curto no navegador e cache compartilhado de cinco minutos, com `stale-while-revalidate`; assets versionados por hash permanecem imutáveis por um ano. O deploy deve sempre publicar HTML e assets no mesmo conjunto.

Consulte [Operação](operations.md), [Modelo de segurança](security-model.md) e os [ADRs](adr/README.md).

## Origem das credenciais em homologação

As integrações HML leem suas configurações protegidas no Firestore remoto pelo backend. A identidade inicial do Admin SDK e a raiz de criptografia continuam entregues pela infraestrutura antes do acesso ao banco. A leitura não possui fallback de projeto, ambiente ou tenant e não mantém cache de valores. Produção preserva a origem anterior. A decisão está no [ADR 014](adr/ADR-014-credenciais-firestore-hml.md), com contrato em [Integrações](integrations.md#credenciais-no-firestore-remoto-de-homologação).


## Emendas: coleta pública e materialização

A navegação de Emendas reconhece subrotas explícitas de consulta e alertas no shell autenticado. As páginas de alertas são carregadas sob demanda e reutilizam as Callables vigentes, com a mesma fronteira administrativa/tenant descrita no [modelo de segurança](security-model.md). A migração de frontend e suas dependências constam no [plano da área](plano-emendas-neural.md).

O [ADR 015](adr/ADR-015-emendas-fontes-publicas.md) mantém a arquitetura existente: adapters de fontes oficiais → validação de escopo/integridade → snapshots por tenant/autor/exercício → reconciliação → visão materializada e notificações. O frontend consulta a visão via Callable. Complemento autenticado e cobertura setorial permanecem separados da base pública. Datas de posição e consulta são distintas; o preenchimento histórico é progressivo.

## Execução local da branch FNS

O frontend Vite e o mesmo backend Callable rodam em containers Compose iniciados por `npm run dev`, com UI do emulador e identidade temporária. Auth/Firestore/Storage continuam HML remotos; o frontend preserva validação DEV/loopback. O [ADR 016](adr/ADR-016-compose-functions-fns.md) registra esta composição. Procedimento em [Operação](operations.md#desenvolvimento-com-docker-compose).

## Diagnóstico de valores em desenvolvimento

O painel de Emendas combina memória financeira, snapshots e operações registradas por uma leitura administrativa da Callable, limitada ao Functions Emulator. Não há acesso direto do navegador a `operationRuns`. A projeção reutiliza `projectAmendmentFinancials` e a composição territorial reutiliza `summarizeMunicipalityIndicators`; referências históricas inexistentes permanecem ausentes. Contrato, proteção e limites: [ADR 019](adr/ADR-019-diagnostico-dev-emendas.md).
