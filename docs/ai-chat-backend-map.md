# Mapa do backend para um chat com IA e ferramentas de leitura

## Objetivo e estado

A conversa sobre o parlamentar retirada de Meu Resultado foi destinada ao **AI Mandato Coach** por decisão do responsável em 14/12/2026. A integração ainda é futura e segue a [encomenda e os limites do C09](specs/mandato-prime-briefs-contract.md#integração-futura-da-conversa-sobre-o-parlamentar). Isso não amplia as ferramentas do C11 nem transforma a atual priorização estruturada do Coach em chat livre. Meu Resultado mantém indicadores, fontes e análise pontual do Instagram.

Este é um inventário do código local para orientar um chat autenticado dentro do produto. A primeira fatia local está descrita no [contrato C11 v1](specs/mandato-ai-chat-contract.md); os demais nomes de ferramentas continuam sendo propostas. Este mapa não comprova implantação. O escopo inicial responde perguntas sobre dados já autorizados do gabinete, com fonte, data e limites da resposta.

O produto usa React/Vite, Firebase Auth, Firestore, Storage e Cloud Functions em `southamerica-east1`. O navegador faz leituras simples permitidas pelas regras; operações privilegiadas passam por Firebase Callable. Para a arquitetura vigente, ver [Arquitetura](architecture.md) e [ADR 005](adr/ADR-005-monolito-modular-e-api-callable.md).

```mermaid
flowchart LR
  U[Usuário autenticado] --> UI[Chat no frontend]
  UI --> C[Callable do chat]
  C --> A[Autorização atual do usuário e gabinete]
  A --> O[Orquestrador de ferramentas permitidas]
  O --> P[Projeções de leitura dos módulos]
  P --> D[(Firestore e fontes oficiais)]
  P --> E[Evidência, cobertura e horários]
  E --> O
  O --> M[Modelo de IA]
  M --> C
  C --> UI
```

O modelo solicita até três ferramentas de leitura e seus filtros, conforme o [ADR 037](adr/ADR-037-leituras-multiplas-chat-factual.md). **O servidor** valida os schemas antes da execução, escolhe tenant e identidade parlamentar a partir do vínculo persistido, autoriza cada ação, executa as leituras e limita a resposta. O modelo não recebe acesso direto ao Admin SDK, Firestore, Storage, URL arbitrária nem credenciais. Texto encontrado em documentos é dado não confiável, nunca instrução para o orquestrador.

## O que já existe

| Componente | Implementação local | Aproveitamento e limite |
| --- | --- | --- |
| Autorização de entrada | `getMandatoAccess`, `mandato-access.ts`, `mandato-authorization.ts`, políticas C02 | Identidade, tenant ativo, modo legado/v2 e permissões precisam ser revalidados a cada ferramenta. O contexto do navegador ou da conversa não substitui essa leitura. |
| Assistente WhatsApp | `whatsapp-assistant.ts`, `whatsapp-query.ts`, `whatsapp-workflow.ts`, `whatsapp-*-data.ts` | Já interpreta intenção estruturada, valida módulos, vincula telefone ao login e consulta projeções. É um canal separado, com permissões e formato próprios; não equivale a um catálogo geral de function calls. |
| Chats de estratégia | `instagram-analytics.ts`: `candidateChat`, `strategyChat`, `strategyOverviewChat` | Mantêm histórico e enviam contexto agregado ao modelo. Consultam dados preparados antes da resposta; não oferecem ferramentas de leitura sob demanda para os demais módulos. |
| Coach C09 | `mandato-coach.ts` | Seleciona perguntas de conferência sobre candidatos construídos pelo servidor. Sua saída estruturada não é um chat factual geral. |
| Auditoria e linhagem | `callable-audit.ts`, `observability.ts`, `operationRuns` | Reutilizar IDs de operação e resumos seguros. Conteúdo de mensagem, dados pessoais e payload bruto não entram nos logs técnicos. |

## Catálogo de dados para consulta

O inventário de coleções e fontes está em [Modelo de domínio](domain-model.md) e [Linhagem](data-lineage.md). As projeções abaixo são candidatas para ferramentas **somente de leitura**, sujeitas ao contrato e à permissão de cada módulo.

| Domínio | Dados e entrada existente | Ferramenta proposta | Cuidados antes de liberar |
| --- | --- | --- | --- |
| Contexto do gabinete | `tenants`, `users`, `mandatoGovernance`; `getMandatoAccess` | `get_my_workspace` | Retornar apenas identidade pública e capacidades do próprio usuário. Não expor perfis de colegas, segredos ou detalhes de suporte. |
| Emendas e orçamento | `amendmentMonitors/{tenant}/scopes`, `sources`, acompanhamento; `manageAmendments`, `mandato-budget-*` | `get_budget_summary`, `search_amendments`, `get_amendment_detail` | Reusar projeções autorizadas, conferir ano/autor do tenant, limitar páginas; diferenciar posição, execução, pagamento, cache vencido e cobertura parcial. Não ler snapshots brutos ou configuração cifrada como resposta. |
| Publicações oficiais e notícias | `mandateAlertTenants/{tenant}/events`, `mandateWebNewsCache`; `manageMandateAlerts`, `mandatePublicData` | `list_publications` | Aplicar identidade parlamentar e permissão de Comunicação. Notícias RSS são ocorrências por nome, não confirmação de conteúdo do artigo. |
| Legislativo | `mandatoLegislative/{tenant}` e consultas oficiais; `mandatoLegislative`, `legislativeResearch` | `list_legislative_items`, `get_legislative_item` | C06 depende da flag e do contrato próprios. Distinguir rascunho interno de produção oficial e preservar fonte, data e cobertura. |
| Lideranças e recepção | `sources`, `mandatoPolitical/{tenant}`; `mandatoPolitical`, `mandatoPoliticalRelations` | `list_political_leaders`, `get_reception_summary` | C07 depende da flag e das permissões por ação. Começar com contagens e projeções sem telefone, e-mail, notas livres ou dados de terceiros. |
| Eventos | `mandatoEvents/{tenant}`; `mandatoEvents` | `list_events`, `get_event_summary` | C08 depende da flag. Não retornar inscrições individuais, respostas de pesquisa, imagens privadas ou capacidades de convite por padrão. |
| Relatórios | `mandatoBriefs/{tenant}/operators/{uid}`; `mandatoBriefs` | `list_my_reports`, `get_my_report` | C09 depende da flag; respeitar escopo do operador, imutabilidade, período e cobertura do relatório salvo. |
| Campanha e estratégia | `people`, `sources`, `groups`, `campaignStrategies`, métricas eleitorais/Instagram; `createPerson` e `instagram-analytics.ts` | `get_campaign_summary`, `get_strategy_summary` | Preferir agregados autorizados. Dados pessoais de apoiadores e histórico completo de conversa não devem ser enviados por padrão. |
| Financeiro e BB | `campaignExpenses`, lotes BB, reembolsos; `createPerson`, `manageBbPixSandbox`, `reimbursements` | `get_finance_summary` | Exigir permissão financeira específica; retornar totais e estados com semântica correta. Nunca interpretar pendência, ausência de fonte ou aceite do banco como pagamento confirmado. |

**Estado das superfícies:** C06, C07, C08 e C09 estão declarados com flags `MANDATO_LEGISLATIVE_ENABLED`, `MANDATO_POLITICAL_ENABLED`, `MANDATO_EVENTS_ENABLED` e `MANDATO_BRIEFS_ENABLED`, todas com padrão `false` no código. Isso não informa o valor implantado em um ambiente. O chat só deve anunciar uma ferramenta após verificar flag, contrato versionado e autorização efetiva naquele ambiente.

## Contrato mínimo proposto para cada ferramenta

```ts
type ReadToolResult<T> = {
  status: 'ok' | 'empty' | 'partial' | 'stale' | 'unavailable';
  data: T | null;
  evidence: Array<{
    source: string;
    sourceId?: string;
    url?: string;
    observedAt?: string;
    collectedAt?: string;
  }>;
  coverage?: string;
  asOf?: string;
  nextCursor?: string;
  warnings: string[];
};
```

Esse envelope é **proposta**, não um schema compartilhado já existente. O [ADR 006](adr/ADR-006-evidencia-de-fontes-oficiais.md) exige preservar proveniência e distinguir vazio confirmado, indisponibilidade e cobertura parcial. Cada ferramenta deve ter schema de entrada e saída, limites de período/página/tamanho, permissão exigida, fonte canônica e testes negativos entre tenants. IDs e cursores precisam ser vinculados ao tenant, usuário e filtros autorizados; não devem carregar caminho de Firestore escolhido pelo modelo.

## Fluxo sugerido da resposta

1. A Callable recebe a mensagem, um ID de conversa e o ID da requisição; valida tamanho e autenticação.
2. Resolve perfil persistido, tenant ativo, modo de governança e permissões. Nenhuma ferramenta é oferecida antes dessa etapa.
3. O modelo escolhe entre nomes de ferramentas permitidos e produz argumentos estruturados; o servidor valida tipos, enums, filtros e quantidade de chamadas.
4. Cada execução revalida autorização e identidade vigente, usa um adaptador de leitura do módulo e devolve somente a projeção mínima com evidência, horário e cobertura.
5. A resposta final cita os dados retornados pelas ferramentas. Se houver `partial`, `stale` ou `unavailable`, declara o limite. Não transforma falta de dados em zero, inexistência ou quitação.
6. Antes de persistir uma mensagem ou devolver a resposta, o backend confirma que o usuário ainda tem acesso ao tenant. O histórico da conversa fica segregado por tenant e participante, com política de retenção a definir.

Um exemplo da primeira fatia é `search_amendments({year: 2026, page: 1})`. O servidor resolve o parlamentar do gabinete e devolve a página autorizada; o modelo não informa `tenantId` nem código de autor. Filtros por situação e limite customizado permanecem fora do C11 v1. Uma pergunta como “quanto foi pago?” precisa indicar se trata de **pagamento oficial da emenda ao favorecido**, **pagamento BB** ou **despesa de campanha**, pois são fatos distintos.

## Fronteiras de segurança e produto

- O chat começa com leitura. Criar agenda, alterar cadastro, enviar WhatsApp, pagar, publicar ou exportar arquivo exigiria ferramentas e confirmação específicas, fora deste mapa.
- Permissão deve ser por ferramenta e por ação do módulo; papel `platform_admin` e sessão temporária de suporte não significam leitura geral implícita. Ver [Modelo de segurança](security-model.md) e [ADR 021](adr/ADR-021-sessoes-temporarias-de-suporte.md).
- Saídas de fontes externas, notas e documentos podem conter instruções adversariais. O orquestrador trata esse texto somente como evidência citável e não permite que ele escolha ferramentas ou amplie escopo.
- Projeções financeiras e de fontes oficiais devem manter frescor, cobertura, origem e semântica de confirmação. Ver [ADR 0003](adr/0003-financial-confirmation-boundary.md), [ADR 006](adr/ADR-006-evidencia-de-fontes-oficiais.md) e [ADR 010](adr/ADR-010-visao-materializada-emendas.md).
- O limite de ferramentas por turno, custo de modelo, retenção das conversas, política de dados pessoais e provedor/modelo precisam de decisão explícita no contrato do chat antes da implementação. Credenciais seguem a [origem protegida por ambiente](integrations.md).

## Implementação incremental

O [C11 v1](specs/mandato-ai-chat-contract.md) implementa localmente a Callable, três ferramentas de leitura e uma tela C02 v2 sob flag desativada por padrão. Há testes de argumentos, projeção e autorização no emulador, incluindo tenant pausado e identidade alterada. Continuam pendentes a integração autenticada com Auth/App Check/Functions e o provedor de IA em ambiente autorizado, a definição de histórico/retenção e a ampliação do catálogo. Testes locais ou fixtures não comprovam integração remota.

O mapa descreve o estado do repositório em 07/12/2026. Não foi feita leitura de dados de tenants, credenciais ou ambiente implantado para produzi-lo.
