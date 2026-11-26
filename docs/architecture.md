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

O frontend usa `BrowserRouter`; a URL é a fonte de verdade da seção ativa. `lib/app-routes.ts` concentra os caminhos, a resolução das seções, as rotas públicas e os escopos de dados necessários por área. O Firebase Hosting direciona as rotas da SPA para `painel.html`, preservando links diretos, atualização da página e histórico do navegador.

Áreas funcionais externas ao shell são carregadas com `React.lazy` e `Suspense`. Os listeners de coleções operacionais do Firestore são abertos apenas quando a seção ativa declara que consome aquele conjunto de dados; tenant, perfil e autorização continuam sendo carregados no shell. Essa otimização não altera as regras de segurança nem transforma a presença de um link em autorização.

## Modos do produto

Um tenant pode operar em `campaign` ou `mandate`, conforme `Tenant.systemMode`.

- Campanha: apoiadores, rede, líderes, agenda, grupos, financeiro, pagamentos, resultados e mobilização.
- Mandato: resultado eleitoral, território, agenda pública/privada, emendas, pesquisa legislativa, propostas, comunicação e reembolsos.

O modo altera navegação e disponibilidade de seções, mas não substitui a autorização. Links diretos continuam sujeitos ao perfil, ao status do tenant e às verificações do backend.

## Fluxos de acesso

### Acesso direto ao Firestore

O frontend consulta algumas coleções diretamente. As regras exigem autenticação, tenant ativo, papel compatível e correspondência de `tenantId`. Coleções sensíveis são bloqueadas para o navegador e só podem ser acessadas pelo backend.

### Operações privilegiadas

O frontend chama Cloud Functions para criar usuários, importar dados, executar integrações, pesquisar fontes oficiais e operar pagamentos. Cada handler deve reconstruir a autorização a partir de `request.auth` e do perfil salvo; parâmetros enviados pelo navegador não são prova de identidade ou permissão.

### Processamento assíncrono

Monitores de emendas, alertas, Instagram e mobilização executam por agenda ou fila. Webhooks de WhatsApp e Banco do Brasil entram por endpoints HTTP e precisam validar assinatura, segredo ou vínculo antes de alterar estado.

O monitor de emendas alimenta uma visão de leitura por tenant, exercício e código oficial do autor em `amendmentMonitors/{tenantId}/scopes/{scopeHash}`. A busca usa essa visão e expõe frescor e cobertura; coletas externas ocorrem no monitor ou em atualização solicitada. Veja o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

### Monitor legislativo e boletins

O monitor temático e os boletins são módulos do backend Firebase. A Callable `manageLegislativeMonitor` administra interesses do gabinete. `pollLegislativeMonitor` executa os adaptadores por agenda e materializa a fila no Firestore, com evidência no Storage. O agendamento dos boletins consome essa fila por destinatário e solicita envio pelo Gmail. As identidades persistidas e as transações protegem o reprocessamento, conforme o [ADR 007](adr/ADR-007-processamento-assincrono-e-idempotencia.md). O [modelo de domínio](domain-model.md#monitor-legislativo-e-boletins) documenta os caminhos.

### Observabilidade

Operações instrumentadas recebem um `operationId` no backend e podem receber um `clientRequestId` do frontend. Eventos técnicos estruturados seguem para o Cloud Logging; `operationRuns` mantém somente o resumo da execução e suas etapas de API ou linhagem para inspeção administrativa no Firestore. Auditoria de negócio, evidência bruta e observabilidade possuem ciclos de vida separados. A adoção inicial cobre o módulo de emendas, conforme o [ADR 009](adr/ADR-009-observabilidade-rastreavel.md).

## Fronteiras arquiteturais

O monitor de fontes oficiais permanece no monólito modular das Functions. Os adaptadores recuperam listagens e documentos em lotes com checkpoint interno; o núcleo decide elegibilidade, deduplicação e cobertura por gabinete. O codec de checkpoint e os pilotos estaduais reutilizam as coleções e a evidência privada existentes, sem serviço de coleta paralelo, novo banco ou mudança da fronteira de tenant. Contratos e limites estão em [Integrações](integrations.md#fontes-do-monitor-legislativo).

- `tenantId` é a fronteira primária de dados do cliente.
- O navegador não recebe credenciais de integrações nem chaves de criptografia.
- Dados oficiais externos podem ser incompletos ou indisponíveis; falha técnica não equivale a ausência factual.
- Pagamento enviado, aceito ou consistente não equivale a crédito concluído.
- Catálogos públicos estáticos não devem conter CPF, contato ou outros campos pessoais desnecessários.
- O backend usa `southamerica-east1` como região principal das Functions.

## Ambientes e desenvolvimento

O [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md) determina desenvolvimento com frontend local e Firebase de homologação remoto, sem emuladores/seed de aplicação e sem fallback para produção. O registro público compartilhado `functions/src/firebase-environments.json`, exposto ao frontend por `lib/firebase-environments.mjs`, e `lib/firebase-config.mjs` concentram identidade e validação de Auth, Firestore, Functions e Storage. O Vite rejeita configuração ausente antes de iniciar; o navegador também recusa produção em loopback.

`compose.yaml` executa somente Vite com HMR; `compose.producao.yaml` constrói e serve um bundle de produção com Nginx. As Functions continuam gerenciadas pelo Firebase e resolvem conta/URLs no próprio projeto por `functions/src/runtime-environment.ts`. Integração com Firestore efêmero é somente ferramenta de testes do CI. Operação e publicação são definidas em [Operação](operations.md) e [CI/CD](ci-cd.md).

## Implantação

`npm run deploy -- --environment=homologacao|producao --ci-run=ID` exige checkout limpo na branch correta e CI de push completo aprovado para o mesmo SHA, e solicita publicação pelo workflow protegido. Não invoca Firebase localmente. O Actions repete as validações, exige aprovação de produção, compila com configuração real e confere a identidade dos arquivos antes de publicar. Contrato, aprovação externa do workflow e limites IAM estão em [CI/CD](ci-cd.md). O Firebase não garante atomicidade entre serviços; em falha parcial, conferir recursos e preservar evidências antes de repetir.

O documento HTML da SPA usa cache público curto no navegador e cache compartilhado de cinco minutos, com `stale-while-revalidate`; assets versionados por hash permanecem imutáveis por um ano. O deploy deve sempre publicar HTML e assets no mesmo conjunto.

Consulte [Operação](operations.md), [Modelo de segurança](security-model.md) e os [ADRs](adr/README.md).
