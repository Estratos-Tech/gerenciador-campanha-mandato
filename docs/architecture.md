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

O [chat de leitura local](chat-leitura-contrato-local.md) acrescenta `/assistente` à SPA e a action `createPerson/readChat` ao backend modular existente. Site e worker WhatsApp compartilham executor/autorização/leitores, com Gemini configurável e flags desligadas por padrão. Não introduz servidor MCP, plataforma adicional ou publicação remota; a compatibilidade C02 está limitada ao adaptador de orçamento descrito no contrato.

A [prévia Gemini somente do site](chat-leitura-contrato-local.md#implementação-local--gemini-somente-no-site) reutiliza esse motor com um transporte local autenticado e REST somente de leitura, sem Admin SDK, mantendo a arquitetura publicada. O modo real, a configuração técnica protegida e o diagnóstico são exclusivos de loopback; a integração WhatsApp fica adiada. Não há segundo backend implantável nem persistência de conversas/documentos nessa preparação.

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

Substituídos por consultas sob demanda no [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md). O backend local não exporta os agendamentos temáticos; a Callable de configuração antiga recusa operações. Não há escrita de resultados, documentos ou histórico desse fluxo. Eventuais funções já implantadas não foram alteradas por este trabalho local.

### Observabilidade

Operações instrumentadas recebem um `operationId` no backend e podem receber um `clientRequestId` do frontend. Eventos técnicos estruturados seguem para o Cloud Logging; `operationRuns` mantém somente o resumo da execução e suas etapas de API ou linhagem para inspeção administrativa no Firestore. Auditoria de negócio, evidência bruta e observabilidade possuem ciclos de vida separados. A adoção inicial cobre o módulo de emendas, conforme o [ADR 009](adr/ADR-009-observabilidade-rastreavel.md).

## Fronteiras arquiteturais

Os adaptadores de fontes oficiais permanecem no monólito modular das Functions. Checkpoints e resultados vivem somente na RAM da consulta ativa; o servidor os descarta ao encerrar, cancelar ou expirar. O frontend acumula lotes e pagina na memória da tela, sem cache entre consultas. O acesso técnico automático do INLABS é exclusivo do backend, separado dos dados pesquisados, conforme o [ADR 013](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md). Limites e retomada estão em [Integrações](integrations.md#fontes-do-monitor-legislativo).

- `tenantId` é a fronteira primária de dados do cliente.
- O navegador não recebe credenciais de integrações nem chaves de criptografia.
- Dados oficiais externos podem ser incompletos ou indisponíveis; falha técnica não equivale a ausência factual.
- Pagamento enviado, aceito ou consistente não equivale a crédito concluído.
- Catálogos públicos estáticos não devem conter CPF, contato ou outros campos pessoais desnecessários.
- O backend usa `southamerica-east1` como região principal das Functions.

## Ambientes e desenvolvimento

O [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md) determina desenvolvimento com frontend local e Firebase de homologação remoto, sem emuladores/seed de aplicação e sem fallback para produção. O registro público compartilhado `functions/src/firebase-environments.json`, exposto ao frontend por `lib/firebase-environments.mjs`, e `lib/firebase-config.mjs` concentram identidade e validação de Auth, Firestore, Functions e Storage. O Vite rejeita configuração ausente antes de iniciar; o navegador também recusa produção em loopback.

`compose.yaml` executa somente Vite com HMR; `compose.producao.yaml` constrói e serve um bundle de produção com Nginx. As Functions continuam gerenciadas pelo Firebase e resolvem conta/URLs no próprio projeto por `functions/src/runtime-environment.ts`. Integração com Firestore efêmero é somente ferramenta de testes do CI. Operação e publicação são definidas em [Operação](operations.md) e [CI/CD](ci-cd.md).

## Pesquisa de fontes para candidato e mandato

A área autenticada reutiliza `/pesquisa-legislativa` e a Callable existente `createPerson`, no namespace de pesquisa. O frontend separa fontes oficiais e notícias por tema. As novas ações de leitura passam por `official-source-handler.ts`, que autoriza o próprio tenant e delega aos serviços de fonte sem gravação remota. `official-source-search.ts` mantém sessões interativas efêmeras por tenant/usuário, sem recuperação durável ou boletins. Não há alteração de plataforma, fronteira multi-tenant ou arquitetura SPA/Callable.

A aba de produção e tramitação consulta somente proposições oficiais da Câmara e do Senado por `propositionSearch`/`propositionDetail`. `legislative-tracking.ts` lê os catálogos e históricos públicos, sem estado persistente, dentro da mesma fronteira de autorização e com revalidação antes de devolver a resposta. A seleção de interesse pertence somente à memória da tela e não atribui autoria ou cria acompanhamento automático. O frontend compartilha apenas os tipos puros de `legislative-tracking-types.ts`; os adaptadores permanecem no backend. Contratos e limites estão em [Integrações](integrations.md#consulta-de-proposições-e-tramitação).

Trechos documentais aprovados no ADR 013 usam o canal `documentExcerpts`, separado de `MonitorEvent` e dos documentos de evidência do monitor legado. A busca valida publicação, páginas, origem e hash, aplica os temas e entrega linhas `document-excerpt`; a tela agrupa essas linhas separadamente de atos confirmados ou de órgão incerto. Elas não alimentam ocorrências ou persistência do monitor.

O processamento PDF interativo de SP usa processos locais separados em `official-pdf-reader.ts`, com canal privado em RAM, cancelamento e prazo por operação. Não recebem credenciais, URL de documento ou caminho de saída e não fazem consultas de rede. A separação permite encerrar trabalho de CPU; não é uma sandbox de permissões do sistema operacional. O processo é encerrado ao terminar, cancelar ou esgotar o prazo, evitando que uma leitura PDF prolongada impeça o retorno parcial da consulta. O OCR continua local, sem mudança de plataforma ou serviço externo.

A Câmara reutiliza esse mecanismo por meio de `legislative-monitor-camara-document.ts`: um processo pertence somente ao lote, substitui/destrói o parser entre documentos e termina no `finally`. PDF e Word são recebidos exclusivamente como bytes em RAM. O OCR mantém progresso por página e hash somente na consulta ativa; a orientação raster e a proveniência não mudam identidade, órgão ou data legislativa. Encerrar o lote não mantém processos/documentos para outra consulta. Contratos e orçamentos estão em [Integrações](integrations.md#recuperação-de-listagens-e-documentos); a SPA, Callable, isolamento por tenant e decisões dos ADRs 012/013 permanecem vigentes.

`scripts/local-preview/` é ferramenta de teste de componentes e consultas públicas, restrita a loopback, com configuração/env Firebase desativados e APIs de persistência bloqueadas. Não substitui o desenvolvimento autenticado em homologação do ADR 011 nem integra o bundle publicado. O fluxo de publicação abaixo permanece sujeito à autorização e aos gates vigentes.

O [ADR 015](adr/ADR-015-openai-previa-assistente.md) acrescenta OpenAI como escolha explícita somente nessa prévia, com `preview:assistant:openai`. `chat-openai.ts` implementa o mesmo `ChatModel` e reaproveita motor, autorização e catálogo de ferramentas; não há novo backend implantável. Configuração DPAPI e página do operador são separadas do Gemini, sem fallback automático ou mudança em Functions remotas. O [contrato local](chat-leitura-contrato-local.md#implementação-local--openai-na-prévia-isolada) define limites e retenção.

O [ADR 016](adr/ADR-016-openai-schema-estrito.md) alinha as opções de visualização do catálogo e adota transporte OpenAI estrito com normalização somente dos nulos opcionais conhecidos. O mesmo motor continua validando argumentos e autorização; não há mudança de fronteira por tenant ou novos leitores.

## Implantação

O [ADR 017](adr/ADR-017-openai-callable-assistente.md) prepara seleção OpenAI na Callable `createPerson/readChat`, mantendo o mesmo motor e os leitores. `chat-provider-config.ts` resolve provedor/segredo/modelo do site e valida o projeto. A seleção não afeta o worker WhatsApp ou o modo padrão de desenvolvimento. Provisionamento e implantação continuam operações separadas autorizadas; não há novo backend ou persistência de conversas.

O [ADR 014](adr/ADR-014-previa-assistente-emuladores.md) permite uma prévia isolada da mesma SPA para o Assistente em 127.0.0.1:5175. `assistant-emulator-server.mjs` usa Auth/Firestore locais e `askWorkspaceChat`, sem substituir o contrato Callable implantado. O frontend recusa o modo em build e fora de loopback, exibe fixtures identificadas e não faz a verificação pública da chave Firebase remota nesse modo. A conta técnica HML não é usada ou provisionada. O padrão de desenvolvimento/publicação continua no ADR 011.

`npm run deploy -- --environment=homologacao|producao --ci-run=ID` exige checkout limpo na branch correta e CI de push completo aprovado para o mesmo SHA, e solicita publicação pelo workflow protegido. Não invoca Firebase localmente. O Actions repete as validações, exige aprovação de produção, compila com configuração real e confere a identidade dos arquivos antes de publicar. Contrato, aprovação externa do workflow e limites IAM estão em [CI/CD](ci-cd.md). O Firebase não garante atomicidade entre serviços; em falha parcial, conferir recursos e preservar evidências antes de repetir.

O documento HTML da SPA usa cache público curto no navegador e cache compartilhado de cinco minutos, com `stale-while-revalidate`; assets versionados por hash permanecem imutáveis por um ano. O deploy deve sempre publicar HTML e assets no mesmo conjunto.

Consulte [Operação](operations.md), [Modelo de segurança](security-model.md) e os [ADRs](adr/README.md).
