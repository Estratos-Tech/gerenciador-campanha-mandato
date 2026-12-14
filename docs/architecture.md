# Arquitetura

O chat factual C11 usa Gemini Interactions API e credenciais protegidas, conforme o [ADR 036](adr/ADR-036-gemini-chat-factual.md). O [ADR 037](adr/ADR-037-leituras-multiplas-chat-factual.md) limita e autoriza as leituras múltiplas por pergunta.

A reconciliação administrativa C02 v1 do gabinete HML com administrador único segue o [ADR 035](adr/ADR-035-reconciliacao-admin-unico-hml.md); não constitui ativação da migração v2.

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

| Componente   | Responsabilidade                                                        | Fontes principais                                  |
| ------------ | ----------------------------------------------------------------------- | -------------------------------------------------- |
| Frontend     | navegação, formulários, consultas em tempo real e apresentação          | `app/`, `components/`, `hooks/`, `lib/`            |
| Entrada Vite | inicialização do aplicativo publicado                                   | `firebase-app/main.tsx`, `vite.firebase.config.ts` |
| Autenticação | sessão e identidade do usuário                                          | Firebase Auth, `lib/firebase.ts`                   |
| Dados        | persistência operacional e isolamento por `tenantId`                    | Firestore, `lib/tenant.ts`, `firestore.rules`      |
| Backend      | autorização privilegiada, integrações e processamento                   | `functions/src/`                                   |
| Arquivos     | propostas públicas arquivadas e outros objetos controlados pelo backend | Cloud Storage, `storage.rules`                     |
| Publicação   | Hosting, Functions, regras e índices                                    | `firebase.json`, `.firebaserc`                     |

### Navegação e carregamento do frontend

O seletor de módulos da barra superior determina o menu lateral a partir das rotas disponíveis no contexto atual. Catálogo, regras de seleção pela URL, filtragem e limites de ativação estão em [Navegação por módulos](frontend-navigation.md). Essa organização de apresentação preserva React/Vite e os limites do ADR 008.

O frontend usa `BrowserRouter`; a URL é a fonte de verdade da seção ativa. `lib/app-routes.ts` concentra os caminhos, a resolução das seções, as rotas públicas e os escopos de dados necessários por área. O Firebase Hosting direciona as rotas da SPA para `index.html`, preservando links diretos, atualização da página e histórico do navegador.

Áreas funcionais externas ao shell são carregadas com `React.lazy` e `Suspense`. Os listeners de coleções operacionais do Firestore são abertos apenas quando a seção ativa declara que consome aquele conjunto de dados; tenant, perfil e autorização continuam sendo carregados no shell. Essa otimização não altera as regras de segurança nem transforma a presença de um link em autorização.

Em desenvolvimento, o shell exibe um exportador global de snapshot visual. Ele serializa o DOM renderizado, o estado não sensível dos controles, o CSS e as mídias acessíveis em um único HTML limitado a 5 MB decimais (5.000.000 bytes). A captura atual preserva o estado visível. A captura completa expande detalhes, accordions, collapsibles e painéis já carregados e força, sem callbacks de negócio, a montagem dos diálogos presentes na árvore React da rota. Modais capturados, inclusive em portais, permanecem disponíveis por um seletor interno entre a tela principal e cada diálogo. Conteúdo de rotas ou componentes ainda não montados e dados que exigiriam nova consulta não são fabricados. Os módulos JavaScript já carregados ficam arquivados de forma inerte no documento enquanto houver espaço; para respeitar o teto, o exportador remove primeiro módulos pesados, depois mantém mídias como referências externas e, em último caso, omite recursos binários do CSS. O conteúdo estrutural, o CSS textual e o runtime estático têm prioridade. Ao reabrir o arquivo, esse runtime bloqueia ações de negócio e não reexecuta React, Firebase ou integrações. Campos de senha, cookies e armazenamento do navegador não fazem parte do artefato.

## Modos do produto

Um tenant pode operar em `campaign` ou `mandate`, conforme `Tenant.systemMode`.

- Campanha: apoiadores, rede, líderes, agenda, grupos, financeiro, pagamentos, resultados e mobilização.
- Mandato: resultado eleitoral, território, agenda pública/privada, emendas, pesquisa legislativa, propostas, comunicação e reembolsos.

O modo altera navegação e disponibilidade de seções, mas não substitui a autorização. Links diretos continuam sujeitos ao perfil, ao status do tenant e às verificações do backend.

O ciclo administrativo de tenant é `onboarding`, `active`, `paused` ou `cancelled`. Pausa pode ser revertida; cancelamento é terminal e preserva os dados e a auditoria. O serviço de plataforma executa a transição com revisão, recibo idempotente e auditoria; os guards operacionais continuam exigindo status ativo. O ID do tenant usa slug do parlamentar no formato `{nome-do-parlamentar}-mandato`, com sufixo numérico em colisões. A identidade parlamentar pode ser reutilizada em uma nova ativação somente depois que o tenant anterior estiver cancelado. Consulte o [ADR 023](adr/ADR-023-ciclo-de-vida-de-tenants.md) e o [contrato C02](specs/mandato-prime-governance-contract.md#listagem-e-catálogo-oficial-da-plataforma).

Em Mandato, `/alertas` reúne as listas de emendas, programas, comunicação oficial e notícias. Cada monitor continua dono de seus eventos e coleta. A leitura individual usa recibos privados compartilhados entre as Callables, conforme o [ADR 017](adr/ADR-017-leitura-individual-de-alertas.md). Preferências e intenções de entrega usam uma outbox comum, com jobs de e-mail e WhatsApp específicos, conforme o [ADR 018](adr/ADR-018-preferencias-e-entregas-de-alertas.md).

## Fluxos de acesso

### Suporte temporário da plataforma

O superadmin pode abrir uma sessão explicitamente vinculada a um gabinete ativo, com justificativa, expiração e permissões C02 selecionadas. O vínculo permanente da conta não muda. Cada Callable adaptada revalida a sessão e a permissão no backend; o token não é autorização para SDK direto. `mandatoPlatform` exige Firebase Auth e autorização persistida, sem App Check; consultas operacionais via `mandatoTeam` continuam exigindo App Check. Consumidores sem suporte explícito negam a chamada. Consulte os [ADRs 021 e 022](adr/ADR-021-sessoes-temporarias-de-suporte.md) e o [contrato C02](specs/mandato-prime-governance-contract.md#sessões-temporárias-de-suporte-da-plataforma).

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

## Evolução proposta de identidade e governança

O [ADR 020, proposto](adr/ADR-020-governanca-gabinete-permissoes.md) descreve a evolução para catálogo de ações/perfis, vínculo único por assessor e provisionamento idempotente no Firebase existente. Ainda não altera a arquitetura executada nem habilita permissões novas. Contratos e pré-requisitos de migração estão na [matriz Mandato Prime](specs/mandato-prime-requirements-matrix.md) e no [C02](specs/mandato-prime-governance-contract.md). A [evolução v2](specs/mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação) define perfis personalizados por gabinete e uma projeção versionada para o shell Mandato.

## Legislativo C06 aditivo

O módulo `mandato-legislative` mantém minutas e consultas temáticas em coleção privada por tenant, dentro do monólito modular com Firebase Callable. Reutiliza política C02 e a pesquisa oficial existente, mantendo sua ativação desabilitada. O agendador enfileira agendas vencidas com deduplicação transacional; jobs persistentes conciliam recibos e revalidam o operador e o tenant. A leitura de produção oficial mantém cache privado e capturas de origem. Revisões, recibos, auditoria e leases não concedem protocolo externo nem transportes de comunicação. Contrato e fronteiras pendentes: [Legislativo C06](specs/mandato-prime-legislative-contract.md).

## Diretório e recepção C07 aditivos

`mandato-political` complementa origens de liderança existentes com metadados versionados, notas e atendimentos internos. Usa Callable, política C02 e transações no mesmo backend, sem alterar tenant/árvore ou ativar os perfis. A projeção de recepção é independente do dossiê completo. Contrato: [C07](specs/mandato-prime-political-contract.md).

## Eventos e resumos C08–C09 aditivos

`mandato-events`, `mandato-event-media` e `mandato-event-notices` usam Callables, Firestore e Storage existentes para inscrições, consentimentos, presença interna, acervo e preparação operacional de avisos. Reservas/recibos conciliam escrita entre serviços; o transporte real não tem trigger habilitado. `mandato-briefs` compõe fatos dos retratos C05, referências C06 e contagens internas C08, com exportação inline e fila de exportação privada. Trigger/recovery de `mandato-brief-exports` usam leases e artefatos por geração no Storage, dentro do mesmo backend e sob o gate C09 desativado. Não introduzem API, plataforma ou modelo de execução diferente do monólito modular. Contratos: [C08](specs/mandato-prime-events-contract.md) e [C09](specs/mandato-prime-briefs-contract.md).

O perfil próprio aditivo `mandato-self` persiste preferências em coleção privada separada dos dados de autoridade legados. Coach e exportações C09 reutilizam contexto autorizado e cálculos canônicos: modelo só prioriza candidatos de conferência, e jobs fixam dono/tenant/hash antes de gerar artefato privado. Permanecem no backend modular/Callables existente, com gates desativados. Contratos: [C02](specs/mandato-prime-governance-contract.md) e [C09](specs/mandato-prime-briefs-contract.md).

`mandato-intake` e `mandato-event-surveys` continuam no monólito Callable/Firestore: credenciais opacas distinguem submissão/retirada, emissores são revalidados e transações mantêm cotas/recibos/contagens. Não criam endpoint HTTP livre, conta, transporte, pessoa ou efeito político implícito. Contratos locais [C07](specs/mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) e [C08](specs/mandato-prime-events-contract.md#pesquisas-operacionais-rf-29); gates permanecem desativados.

A implementação C02 v2 adiciona política de perfis personalizados, operações transacionais e projeção de navegação no backend Callable existente, sob gate desativado. O preparador produz plano privado sem aplicar migração. Não converte contas v1; a compatibilidade operacional limita-se aos consumidores e ações descritos na fronteira comum abaixo. Esquema e rollout: [C02 v2](specs/mandato-prime-governance-contract.md#implementação-local-do-backend-v2), dentro da proposta do ADR 020.

`mandato-authorization` integra os resolvedores v1/v2 aos consumidores operacionais, mantendo os envelopes de domínio e o monólito modular. A versão de autorização é derivada dos documentos persistidos; não há fallback para v1. Entradas legadas adaptadas sem equivalência recebem uma barreira de versão e os destinos disponíveis são configurados pelo servidor por família/gate. Escopo e pendências constam no [C02](specs/mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2); nenhuma migração ou ativação foi incorporada a esses leitores.

`mandato-membership-v2` confirma convite/estado em Firestore sem efeito em Auth; `mandato-initial-governance` atribui explicitamente o primeiro gestor após a ativação verificada. Os adaptadores de plataforma/ativação/onboarding permanecem Callables do monólito. `mandato-cutover-v2` implementa ensaio interno paginado com fechamento do guard, posições duráveis e rollback conservador; é recusado fora do emulador demo. Não introduzem plataforma ou arquitetura diferente. Contrato e preparação operacional no [C02](specs/mandato-prime-governance-contract.md#ensaio-local-de-aplicação-e-rollback).

A rota `/ativar-mandato` monta `MandatoOnboardingPage` fora do shell operacional para que um convite aceito possa concluir configuração enquanto o tenant ainda está em onboarding. A página autentica com Firebase, exige e-mail verificado e consome as Callables `mandatoActivation` e `mandatoOnboarding`; não provisiona conta nem altera permissões diretamente. Os gates de backend/App Check continuam controlando a integração por ambiente.

## Plataforma Mandato C10

O módulo `functions/src/mandato-platform-billing.ts` concentra planos versionados, implantação independente do aceite e faturamento manual. A política comum v2 lê o teto do acordo no mesmo contexto transacional; a navegação recebe a mesma interseção. SDK direto das coleções C10 é negado. Callables, snapshots, calendário e limites no [contrato C10 v1](specs/mandato-prime-platform-billing-contract.md), decisão no [ADR 024](adr/ADR-024-planos-implantacao-faturamento-mandato.md). Não há gateway nem scheduler financeiro nesta versão.

O [ADR 025](adr/ADR-025-destinatario-recuperavel-implantacao.md) define o endereço de convite recuperável: envelope AES-GCM privado no acordo C10, consulta exclusiva do superadmin em detalhes e HMAC mantido para validar o aceite. A confirmação de identidade ocorre depois da implantação e antes do aceite do administrador.

O [ADR 026](adr/ADR-026-cadastro-auth-pelo-convidado.md) permite cadastro de senha pelo convidado diretamente no Firebase Auth. Inspeção C10/C02 seleciona a família do convite; aceite mantém identidade verificada e autorização de backend. Login após aceite C10 não usa o onboarding legado de configuração.

O [ADR 027](adr/ADR-027-email-do-convite-na-ativacao.md) permite consultar o destinatário pelo token válido do convite C10. A ativação preenche e bloqueia o endereço retornado; tokens indisponíveis não revelam e-mail. Sem envelope em cadastro antigo, reemitir o convite. O aceite continua exigindo e-mail verificado e correspondente ao HMAC.

O [ADR 028](adr/ADR-028-email-no-fragmento-do-convite.md) define o e-mail codificado no fragmento do link C10. A inspeção valida o endereço contra HMAC antes de retornar ou preencher o campo; alteração na URL não altera o destinatário nem concede acesso. Aceite usa exclusivamente identidade Auth verificada. Sem envelope em acordo antigo, o endereço fornecido no link e correspondente ao HMAC permite recuperar o campo sem migrar dados.

O [ADR 029](adr/ADR-029-app-check-ativacao-emulador.md) dispensa App Check somente em `mandatoDeploymentActivation` e `mandatoActivation` no emulador HML com as três variáveis de execução validadas. Em HML remoto/produção o enforcement permanece. A inspeção continua validando o convite e o aceite exige Auth/e-mail verificado; login CLI não autentica o navegador.

O [ADR 030](adr/ADR-030-ativacao-automatica-apos-aceite.md) ativa automaticamente implantações C10 prontas no aceite verificado. Convites já aceitos podem retomar a ativação por uma mutação autenticada exclusiva do administrador vinculado; o login relê C01 após sucesso. C01 permanece read-only e implantação incompleta/pausada/cancelada não libera acesso. A data de ativação efetiva conserva a regra comercial da primeira competência no mês seguinte.

O [ADR 031](adr/ADR-031-reutilizacao-conta-gabinete-cancelado.md) permite reutilizar a conta Auth do administrador de gabinete C10 cancelado somente pelo novo aceite verificado. Perfil/binding são substituídos atomicamente, sem herdar permissões antigas; o vínculo anterior é arquivado em `mandatoBillingAgreements/{oldTenant}/formerAdministrators/{actorHash}`. Contador de gestores antigo é ajustado e histórico financeiro permanece preservado. Não reassociar conta de gabinete ativo, onboarding ou pausado, plataforma, legado, perfil desativado ou vínculo inconsistente.

A fronteira de App Check de `mandatoTeam` no runtime local segue o [ADR 033](adr/ADR-033-app-check-governanca-emulador.md): somente o emulador HML explícito dispensa atestação, preservando Firebase Auth e autorização C02.

A prévia Stitch TEST contém as rotas de Consulta e Alertas de Programas (`/budget/programas`, `/budget/alertas-programas`), com fonte sintética isolada por sessão. O [C04-P1](specs/mandato-prime-programs-contract.md) descreve a correspondência com as operações existentes do módulo Emendas e os limites da apresentação; essa prévia não adiciona endpoints nem modifica os monitores de produção.

## Adoção política no Stitch TEST

O shell React/Vite TEST compõe diretório e suíte C07–C09 com componentes Stitch, paleta central e estado sintético por sessão/tenant. A seleção da fonte mantém a prévia separada das Callables reais e revalida permissões nas operações simuladas. `feedback` mapeia a Callable existente `mandatoFeedback`; não introduz novo endpoint ou arquitetura. [Etapas, rotas, validação e limites](specs/mandato-prime-political-stitch-progress.md). Os gates e a infraestrutura remota permanecem inalterados por essa adoção.

O arquivamento de perfis de sistema sem vínculos ativos segue o [ADR 049](adr/ADR-049-arquivamento-perfis-sistema.md).
