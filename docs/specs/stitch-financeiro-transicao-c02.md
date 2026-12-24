# Transição financeira para C02 — mapa v1

**Versão:** 1.0 · **Estado:** especificação de transição com adaptadores internos parciais; sem transporte ou habilitação.

Este documento define o mapa de autorização e as interfaces a preservar para os itens GA05, FI01–FI09, BB01–BB04 e RB01–RB04 do inventário original de transição. O núcleo da API direta tem [DTOs, parser e comandos locais v1](stitch-financeiro-api-v1.md); importação FI08 e implementação integrada continuam pendentes. `orcamento.financeiro.read`, `.write` e `.settings.manage` constam do catálogo executável para testar os adaptadores internos FI02, FI04, FI06 e FI07; não foram concedidos a perfis/planos existentes nem liberam frontend financeiro. A política C02 e a decisão arquitetural continuam sujeitas ao [contrato de governança](mandato-prime-governance-contract.md) e ao [ADR 020](../adr/ADR-020-governanca-gabinete-permissoes.md).

## 1. Fronteira atual e compatibilidade

A [spec financeira 1.0](financeiro-pagamentos-e-reembolsos.md) permanece o contrato operacional legado. As regras de negócio e a confirmação financeira continuam em [Financeiro](../modules/finance.md), [Integrações](../integrations.md) e [ADR 0003](../adr/0003-financial-confirmation-boundary.md).

| Superfície atual | Autorização encontrada | Efeito na transição |
| --- | --- | --- |
| `FinanceView` / assinaturas de `AuthorizedProductionPage` | Firestore direto; `financeAdmin()` exige cliente legado, admin ativo, tenant ativo e escopo diferente de `territory_agenda` | Membro C02 não deve ser liberado por alteração cosmética de regras. Criar API financeira por ação para o workspace C02. |
| `manageBbPixSandbox` e `manageBbBankSettings` | Admin financeiro; `requireLegacyMandatoBoundary` sem mapa de ações; vínculo próprio ou plataforma explícita; tenant ativo | A barreira recusa contas/gabinetes C02. Somente o novo caminho autorizado poderá substituir essa recusa por ação. |
| `createPerson` / `reimbursements` | Barreira legada no roteador e no handler; admin financeiro de Mandato ativo; exceção histórica adicional no handler | O roteador e o handler precisam convergir; a nova política não herda exceção de identidade nem acesso global. |
| Revisão de duplicidade | `registerPublic`/`reviewFinanceDuplicate`, `currentProfile`, revisão e escritos derivados | Não basta autorizar o documento de revisão: validar tenant de todos os contratos, despesas e prestadores afetados antes de gravar. |
| Importação/sincronização de contratos | Escritas em lote na UI e writers históricos no backend | Separar operações disponíveis a Mandato de seeds/acervos fixos de Campanha. Writer global sem tenant não pode escrever num gabinete migrado. |

As leituras e escritas antigas de Campanha continuam sob sua política. Para Mandato C02, falha ao resolver identidade, guard, plano ou ação fecha o acesso; nunca tentar o caminho legado como fallback. `platform_admin` permanece administração global: não concede finanças de gabinete por si. Sessões de suporte atuais de leitura de equipe/perfis não recebem finanças por este mapa.

## 2. Destinos e ações propostas

Os destinos abaixo ainda não pertencem a `V2_DESTINATIONS`. Entre as ações deste mapa, `orcamento.financeiro.read/write/settings.manage` pertencem a `V2_PERMISSIONS`, para consulta e comandos internos FI02, FI04, FI06 e FI07 sob gate desligado. As demais ações continuam propostas. Não acrescentar automaticamente permissões aos perfis de sistema ou aos planos existentes.

| Destino proposto | Área / rota preservada | Grant que abre a página |
| --- | --- | --- |
| `budget.finance` | Orçamento · `/financeiro` | `orcamento.financeiro.read` |
| `budget.payments` | Orçamento · `/pagamentos` | `orcamento.pagamentos.read` |
| `budget.reimbursements` | Orçamento · `/reembolsos` | `orcamento.reembolsos.read` |
| `office.bankSettings` | Gestão do Gabinete · `/configuracoes/banco` | `gabinete.banco.read` |

`/configuracoes` conserva sua entrada de Configurações. O subdestino bancário precisa ser resolvido antes do destino pai; permissão de configuração genérica ou SIOP não concede operação bancária. A aba Pix do Financeiro abre o mesmo destino de Pagamentos e exige sua permissão, sem herdar acesso da página pai.

Todas as ações de mutação exigem também a leitura da respectiva família. A leitura não inclui credenciais cifradas, envelope, certificado, senha, token ou conteúdo bruto de integração que possa expor segredo.

| Itens | Operação | Conjunto mínimo proposto |
| --- | --- | --- |
| FI01, FI02, FI03, FI05–FI07 | Consultar resumo, despesas, previsões, contratados, combustível e veículos | `orcamento.financeiro.read` |
| FI02, FI03, FI05–FI07 | Salvar despesa/previsão e cadastros operacionais contratados | `.read` + `orcamento.financeiro.write` |
| FI04 | Consultar limites/categorias | `orcamento.financeiro.read` |
| FI04 | Alterar limites/categorias | `.read` + `orcamento.financeiro.settings.manage` |
| FI08 | Consultar prévia de importação, conciliação e duplicidade | `.read` + `orcamento.financeiro.import` |
| FI08 | Aplicar importação/conciliação ou decisão de duplicidade | `.read` + `.write` + `orcamento.financeiro.import` |
| FI09 | Gerar exportação contábil | `.read` + `orcamento.financeiro.export` |
| GA05 | Ler resumo bancário sanitizado por ambiente | `gabinete.banco.read` |
| GA05 | Salvar/remover certificado, testar conexão e ativar ambiente | `.read` + `gabinete.banco.manage` |
| BB01, BB03, BB04 | Ler elegíveis, estado, lotes e relatórios/comprovantes já salvos | `orcamento.pagamentos.read` |
| BB01 | Preparar lote/revisar proposta de remessa | `.read` + `orcamento.pagamentos.prepare` |
| BB02 | Enviar remessa ao banco | `.read` + `orcamento.pagamentos.send` |
| BB03, BB04 | Consultar banco, atualizar conciliação/resultado e buscar comprovante | `.read` + `orcamento.pagamentos.reconcile` |
| BB03 | Liberar lote no sandbox | `.read` + `orcamento.pagamentos.release_sandbox` |
| RB01, RB02, RB04 | Listar notas, histórico e despesas públicas da Câmara | `orcamento.reembolsos.read` |
| RB01, RB02 | Salvar rascunho/anexo, submeter, reabrir e arquivar | `.read` + `orcamento.reembolsos.write` |
| RB02 | Aprovar/recusar revisão interna | `.read` + `orcamento.reembolsos.review` |
| RB03 | Baixar bytes do anexo privado | `.read` + `orcamento.reembolsos.attachments.read` |

Abreviações `.read` e `.write` nesta tabela referem-se à família da mesma linha, não a grants literais. O mapa prevê 16 ações distintas; três já estão catalogadas para os adaptadores locais. A autorização usa IDs completos, união de perfis e interseção com o teto do plano. Atribuição, delegação e proteção contra autoelevação seguem C02. O mapa não cria segregação obrigatória entre autor/revisor que não exista no legado.

### Mapa de perfis legados para o preparo de migração

| Perfil/estado legado | Resultado do preparo |
| --- | --- |
| Admin financeiro ativo, escopo `full`, vínculo próprio com Mandato ativo | Candidato ao conjunto explícito das 16 ações; plano sem cobertura gera pendência de equivalência. Preparador não amplia plano e não aplica atribuição automaticamente. |
| `territory_agenda`, líder ou membro sem operação financeira legada | Nenhuma ação financeira por conversão de papel. Atribuição futura segue delegação explícita C02. |
| Conta inativa, tenant pausado/cancelado ou onboarding restrito | Sem acesso operacional financeiro. |
| Admin de plataforma sem membership financeiro local | Nenhuma ação financeira implícita; preservar administração da plataforma separada. |
| Conta C02 já existente | Preservar perfis e plano; mostrar diferenças e exigir atribuição explícita das ações novas, sem preencher permissões ausentes. |

O plano de migração registra, por gabinete e sem dados pessoais na documentação, a revisão das associações/perfis, teto contratado, ações candidatas e diferenças bloqueadoras. Equivalência é comparada por operação, não pelo nome do perfil.

## 3. Interfaces e operações a preservar

### BB — caminhos existentes

Preservar nomes das Callables, payloads e DTOs operacionais da spec financeira 1.0. A extensão C02 é de autorização, não uma autorização para mudar cálculo, liberação ou protocolo BB. Nos dois endpoints, resolver contexto persistido C02 no servidor e validar as ações abaixo antes de acessar configuração, lote ou integração. Não aceitar grants, UID de autor ou membership enviados pelo cliente como autoridade.

| Endpoint / action atual | Grants C02 propostos além de contexto ativo | Efeito/contrato preservado |
| --- | --- | --- |
| `manageBbBankSettings`: `settingsGet`; alias em `manageBbPixSandbox` | `gabinete.banco.read` | Resumo sanitizado, revisão inicial nula e erro de leitura distinto de configuração ausente. |
| `settingsSave` nos dois caminhos | banco.read + banco.manage | Mesma validação, revisão e criptografia; não alterar `BB_BANK_CONFIG_KEY`. |
| `testConnection`, `activateEnvironment` | banco.read + banco.manage | Teste real exige configuração salva; ativação preserva ambientes e auditoria. |
| `status`, `payables`, `list`, `batchGet`, `conferenceGet`, `outcomeReportGet` | `orcamento.pagamentos.read` | `payables` é uma projeção mínima de seleção, não acesso a todos os documentos financeiros. Filtros por tenant e ambiente no servidor. |
| `prepare` | pagamentos.read + pagamentos.prepare | Mesmo UUID/batchId, elegibilidade, claims, limite e revisão de configuração. |
| `send` | pagamentos.read + pagamentos.send | Não pressupõe que quem preparou pode enviar; mesmo protocolo de resultado incerto. |
| `refresh`, `payment`, `receipt`, `conference`, `outcomeReport` | pagamentos.read + pagamentos.reconcile | Podem chamar banco e gravar evidência; não são simples leitura de dado salvo. |
| `release` | pagamentos.read + pagamentos.release_sandbox | Negar em produção mesmo com grant. Produção mantém aprovação no canal BB PJ. |

`environment`, IDs de lote e pagamento continuam validados pelos parsers atuais. O vínculo do lote precisa coincidir com tenant e ambiente autorizados. Action desconhecida é `invalid-argument` e não recebe grant genérico; action omitida conserva somente o comportamento `status` do endpoint que já o implementa. Webhook continua autenticado pelo contrato servidor-a-servidor e não recebe autoridade de perfil de navegador.

Revalidar autoridade imediatamente antes de efeitos externos e nas transações de confirmação. Se revogação ocorrer depois do envio ao banco, preservar evidência de resultado incerto para conciliação interna; não apagar claims nem repetir remessa para simular rollback. Nenhuma rotina de retry deve inferir sucesso pela ausência de erro ou liberar novamente por troca de versão da UI.

### Reembolsos — roteador e handler

Preservar `createPerson({action:'reimbursements', tenantId, reimbursementAction, ...})` e o formato atual. O roteador deve encaminhar a action conhecida ao autorizador de domínio, evitando que a barreira genérica negue o caminho C02 antes de sua validação. Outras famílias do roteador continuam isoladas. O handler resolve o mesmo tenant e aplica o mapa em cada operação.

| `reimbursementAction` | Conjunto mínimo proposto | Entradas e resposta preservadas |
| --- | --- | --- |
| `list` | reembolsos.read | `{rows, limited}`; ordenação por atualização, limite atual de 200, metadados sem bytes do anexo. |
| `public` | reembolsos.read | `{year,page}` → despesas publicadas, paginação, fonte e identidade parlamentar resolvida no tenant. Não equivale a endpoint público anônimo. |
| `audit` | reembolsos.read | `{id}` → histórico, limite atual de 100 e timestamps. |
| `attachment` | reembolsos.read + reembolsos.attachments.read | `{id}` → bytes/metadados cuja integridade é verificada no snapshot transacional. |
| `save` | reembolsos.read + reembolsos.write | `{id?,version?,values,attachment?}` → `{id,version}`; chave determinística da nota e revisão otimista. |
| `submit`, `reopen`, `archive` | reembolsos.read + reembolsos.write | `{id,version,reason?}` → `{ok:true}`; transições e auditoria atuais. |
| `approve`, `reject` | reembolsos.read + reembolsos.review | Mesmo payload; motivo de recusa e pré-condições atuais. |

Campos de `values`, tamanho/tipo/chunks/hash de anexo e transições continuam definidos em [reimbursements-core.ts](../../functions/src/reimbursements-core.ts). Não converter BRL decimal de despesas antigas em centavos por mera mudança de transporte. Reembolso mantém centavos inteiros, estado `not_sent` e nenhuma action de protocolo Cotas Net.

O contrato legado não tem recibo idempotente uniforme para todas as mutações: resultado incerto exige reconsulta de lista/versão/histórico antes de nova tentativa. Não prometer um `operationId` ignorado pelo handler. Qualquer ampliação de recibos duráveis exige versão documentada e teste próprio.

### Financeiro direto — contrato ainda bloqueador

As escritas diretas da UI não constituem contrato Callable para C02. O próximo lote deve definir e implementar uma API modular financeira dentro da arquitetura vigente, sem mover os dados para outro produto ou apagar as coleções existentes.

| Capacidade a contratar | Dados preservados | Decisão de transição |
| --- | --- | --- |
| Consulta/recortes e resumo | Despesas/previsões, prestadores, combustível, veículos, parâmetros e duplicidades, sempre por tenant | DTO paginado, recorte e cobertura precisam ser fechados antes de ligar a tela C02; ausência não vira lista vazia. |
| Gravação operacional | Payloads de `saveExpense`, `saveFuel`, `saveVehicle` e cadastros disponíveis | Validar servidor, revisão/recibo e autoria persistida; campos de evidência bancária não são editáveis pelo grant `.write`. |
| Parâmetros/categorias | `financeSettings`, budgets, limites e categorias | Revisão própria; validar dinheiro, percentuais e merge de campos para não apagar configuração alheia. |
| Importação/conciliação | Dados com origem e referências de contrato/contador | Prévia sem escrita + aplicação idempotente, paginação/checkpoint e falhas parciais; não copiar seeds específicos de Campanha para Mandato. |
| Duplicidades | `financeDuplicateReviews` e registros afetados | IDs e tenant de todos os alvos validados na confirmação; revisão concorrente não aplica decisão duas vezes. |
| Exportação | Mesmo recorte de despesas e exclusões contábeis atuais | Revalidar leitura/exportação antes de gerar/entregar; não incluir campos privados sem necessidade. |

**Condição de frontend:** o [contrato local v1](stitch-financeiro-api-v1.md) define DTOs do núcleo, paginação, validação de entrada e protocolo de revisão/recibos. A lista e o comando de despesas já possuem serviço interno e verificação de cursor/revisão; ainda faltam transporte, regras dos recibos e integração das demais operações C02. A preparação visual do núcleo pode usar fixtures fiéis ao contrato; não pode declarar integração. FI08 continua sem contrato de origem/aplicação para Mandato e não é liberado por esse núcleo.

No frontend Next.js, `/financeiro` apresenta uma **prévia visual sem dados financeiros** para uma sessão C02 com workspace verificado. A composição reproduz as seções do legado — visão geral, previsão, despesas, contratados, combustível, veículos e pagamentos — com valores indisponíveis e ações de leitura/gravação desativadas. A prévia não usa o handler financeiro interno, não consulta Firestore, não mostra fixtures como dados do gabinete e não autoriza um destino financeiro. A liberação operacional permanece sujeita ao contrato Callable, ao destino `budget.finance`, aos grants e às verificações desta seção.

### FI08 — origem por gabinete ainda não identificada

A inspeção local de `app/finance-view.tsx` confirmou três rotinas distintas: `seedWorkbook` e `seedContractors` só executam para a campanha específica reconhecida por `isUlissisCampaign`; `reconcileAccountantExport` lê `accountantExpenses` e a lista inicial de contratados embutidas no repositório. O botão de conciliação não fornece uma origem própria do gabinete. Esses acervos não definem uma fonte importável para Mandato C02, mesmo quando as escritas recebem `tenantId`.

Para fechar o contrato FI08, identificar primeiro uma fonte documental pertencente ao gabinete e seu responsável, formato/versão, período, identificadores estáveis e evidência de autorização para uso. A prévia deverá expor origem, recorte, correspondências e conflitos sem escrita; aplicação exigirá autorização C02, revisão e recibo idempotente por lote, sem atualizar registros de outro tenant. Até existir essa evidência, não criar fixture que simule importação Mandato nem reutilizar o acervo de Campanha. Os adaptadores independentes de leitura e escrita financeira podem avançar sem FI08.

## 4. Erros, autorização e condições de ativação

Para C02, usar os códigos/reasons do autorizador canônico: sem identidade → `unauthenticated`; ação/tenant negados → `permission-denied`; tenant/política indisponíveis → `failed-precondition`; falha de dependência → `unavailable`. Validação e conflitos de domínio conservam o contrato legado específico até ampliação versionada. A UI não deve extrair autoridade de texto de erro.

O contexto é criado pelo servidor a partir de usuário/membership/guard/plano ativos; conferir o recurso no mesmo tenant e a interseção atual de grants. Para mutações transacionais, reler autoridade na transação; em jobs/efeitos externos, revalidar no ponto de execução. Claims, recibos e histórico pertencem ao tenant. Falha parcial não é reversão automática de efeito bancário.

Ordem de implementação/ativação:

1. Fechar o DTO financeiro direto e seus schemas; revisar C02/C10, modelo de segurança e decisão arquitetural pendente.
2. Implementar e testar os adaptadores por ação, mantendo os destinos novos indisponíveis até estarem completos.
3. Registrar as ações no catálogo somente com handlers correspondentes prontos; atualizar área, labels e teto de planos sem expansão automática de permissões.
4. Migrar a UI financeira C02 para a API. Manter negação do acesso direto Firestore ao membro migrado e compatibilidade de Campanha.
5. Inventariar e reconciliar writers derivados/importadores/webhook; simular migração e reversão sem escrita remota.
6. Após autorização específica, homologar gabinete piloto, ativar somente destinos prontos e conferir reversão sem reenvio bancário ou reabertura de privilégio.

## 5. Cenários de teste exigidos

| Grupo | Cenários mínimos |
| --- | --- |
| Autorização | Sem sessão; usuário inativo; outro tenant; tenant pausado/cancelado; onboarding; guard/member de versões divergentes; plano não contém grant; perfil perdeu grant. |
| Perfis | Admin legado financeiro preservado no preparo explícito; `territory_agenda` sem grants; emendas.read não concede financeiro; plataforma e suporte de equipe sem acesso financeiro. |
| Granularidade BB | Leitor não prepara/envia/concilia; preparador não envia; gestor SIOP não altera banco; `conferenceGet` não chama banco; `conference` exige conciliar; `release` produção sempre negado. |
| Reembolsos | Leitor sem bytes do anexo; autor sem review não aprova; revisor sem write não edita rascunho; tenant/ID/version conflitantes; hash/chunks inválidos; repetição após resultado incerto exige reconsulta. |
| Dados diretos | Membro C02 não lê/grava coleções financeiras pelo SDK; Campanha conserva o fluxo; recurso não pode trocar tenant na atualização. |
| Financeiro | Totais/fases iguais ao legado; previsão separada; importação repetida; origem preservada; duplicidade entre tenants recusada; exportação com mesmo recorte. |
| Banco | Claims concorrentes, lote parcial, configuração histórica e estado intermediário sem promoção para pago; webhook repetido e conciliação sem segundo envio. |

Base existente: [testes de política](../../functions/test/mandato-policy.test.cjs), [regras](../../functions/test/tenant-rules.test.cjs), [handler BB emulado](../../functions/test/bb-pix-handler.test.cjs), [reembolsos-core](../../functions/test/reimbursements.test.cjs). Esses testes não comprovam o novo adapter C02 ainda ausente. Resultados executados ficam na passagem do plano, sem confundir unidade com integração.
