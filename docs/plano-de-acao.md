# Plano de Ação da Auditoria Arquitetural

**Data da auditoria:** 2026-11-01
**Escopo:** código versionado, regras Firebase, testes, documentação e histórico Git disponível
**Método:** reconstrução retroativa; nenhuma alteração funcional foi realizada

## Resumo executivo

A arquitetura possui bons invariantes documentados e testes fortes nos domínios BB, emendas, fontes oficiais, WhatsApp e regras diretas do Firestore. O risco dominante está no backend histórico: o Admin SDK ignora as regras do Firestore e vários handlers validam o papel, mas não o tenant do registro-alvo. Isso conflita diretamente com ADR 0002 e com o modelo de segurança. A correção desses caminhos é prioridade P0 antes de ampliar o uso multi-tenant.

## P0 — Corrigir antes de novas funcionalidades

### 1. Fechar acessos cruzados em operações administrativas de pessoas

**Evidência:**

- `functions/src/index.ts:1367-1454`: geração de links carrega pessoa por ID e, para administrador, não compara `tenantId`;
- `functions/src/index.ts:1643-1689`: redistribuição carrega liderança e pessoas por ID sem validar tenant;
- `functions/src/index.ts:1908-2032`: edição e inativação administrativa não validam tenant do alvo;
- `functions/src/index.ts:776-793`: `currentProfile` valida usuário ativo, mas não carrega/valida tenant ativo.

**Ação:** criar um guard central `authorizeTenantContext`, exigir `tenantId` no perfil, validar tenant ativo e fornecer helpers `getOwnedDocument`/`queryOwnedCollection`. Aplicar aos fluxos de pessoas, lideranças, grupos, agenda, imports e auditorias.

**Aceite:** testes de integração provam que admin A não lê, altera, inativa, redistribui nem emite link para registro B; tenant pausado não executa mutações.

### 2. Impedir disparos WhatsApp entre tenants

**Evidência:**

- `functions/src/index.ts:350-391`: IDs de destinatários são carregados sem comparar tenant;
- `functions/src/index.ts:483-510`: campanha de complementação consulta todas as pessoas ativas, sem filtro de tenant;
- `functions/src/index.ts:398-434` e `516-552`: campanhas/notificações são gravadas sem `tenantId`;
- `firestore.rules:68-69`: leitura dessas coleções exige `sameTenant`, tornando registros sem tenant invisíveis ao administrador comum.

**Ação:** filtrar a consulta por tenant, validar cada ID, persistir `tenantId` em campanha/notificação/auditoria e deduplicar por campanha + pessoa + template.

**Aceite:** teste com dois tenants confirma zero envio cruzado e leitura da campanha pelo administrador correto.

### 3. Tornar logs de auditoria realmente multi-tenant

**Evidência:** muitos `auditLogs` em `functions/src/index.ts` não incluem `tenantId` (por exemplo linhas 611-619, 1443-1448, 1683-1689, 1993-1998 e 2025-2030), enquanto `firestore.rules:55` exige `sameTenant`.

**Ação:** criar writer central de auditoria que sempre recebe contexto; migrar logs que possam ser associados com segurança e separar eventos globais de plataforma.

**Aceite:** logs novos são legíveis pelo tenant correto, invisíveis a outros e contêm ator/ação/alvo/timestamp.

## P1 — Alta prioridade

### 4. Eliminar privilégios por identidade nominal

**Evidência:** `firestore.rules:7` concede plataforma por email fixo; `firestore.rules:11` concede música por nome fixo; handlers repetem o email especial.

**Ação:** migrar para `platformRole` e permissões explícitas, com bootstrap temporário documentado e removível. Testar revogação.

### 5. Alinhar identidade de mandato com a spec

**Evidência:** `functions/src/mandate-public.ts:221-234` substitui identidade pelo tenant apenas para `communication`; as demais ações seguem parâmetros do cliente (`:238+`).

**Ação:** classificar ações em catálogo público livre versus consulta vinculada ao parlamentar. Para as vinculadas, resolver a identidade do tenant no backend; para as livres, documentar que são pesquisa pública e aplicar limites.

### 6. Remover fallback implícito do tenant histórico

**Evidência:** `lib/tenant.ts:32-34` e vários handlers usam `ulissis-lima-2026` quando o perfil não possui tenant.

**Ação:** auditar/migrar perfis, medir ocorrências, tornar `tenantId` obrigatório e só então remover fallback. Nunca usar fallback para autorização.

### 7. Completar ou rebaixar a matriz de conformidade

**Evidência:** `runComplianceCheck` consulta somente Receita; MDS, CNES, CAUC, Transferegov e Transparência apenas informam se uma URL existe.

**Ação:** implementar adaptadores oficiais com contratos/testes ou rotular claramente essas áreas como “integração ainda não implementada”, não apenas configurável.

### 8. Cifrar e rotacionar o token do Instagram

**Evidência:** `completeOauthConnection` persiste `accessToken` diretamente em `instagramConnections/{tenant}`. A coleção é backend-only pelas regras, mas não foi localizada cifra em nível de aplicação.

**Ação:** reutilizar um envelope de criptografia autenticada com chave do Secret Manager, impedir token em logs/respostas, migrar documentos existentes e documentar rotação/revogação.

### 9. Cobrir handlers de campanha com testes de autorização

**Lacuna:** a suíte tem cobertura robusta de BB, emendas, WhatsApp e regras, mas não há testes equivalentes para `adminUpdatePerson`, `adminDeletePerson`, redistribuição, links, disparos e `createStaff` entre tenants.

**Ação:** criar harness de Functions/Firestore Emulator para todos os cenários P0.

## P2 — Refatoração e manutenção

### 10. Decompor `functions/src/index.ts`

**Justificativa:** o arquivo concentra cadastro, campanha, comunicação, geocodificação, importações, plataforma e financeiro, e `createPerson` roteia domínios não relacionados.

**Ação incremental:** extrair `campaign-people`, `campaign-network`, `platform-admin`, `communications-campaigns` e `contract-sync`; cada módulo recebe contrato, autorização e testes. Manter adaptadores compatíveis durante a migração.

### 11. Dar nomes e contratos coerentes às callables

**Evidência:** `createPerson` também executa conformidade, reembolsos, emendas, pesquisa, WhatsApp e música; `reviewFinanceDuplicate` também roteia estratégia e Instagram.

**Ação:** criar callables por domínio e tipos compartilhados; depreciar roteadores antigos após telemetria/migração do frontend.

### 12. Centralizar padrões transversais

Criar bibliotecas para:

- contexto de autorização/tenant;
- envelope de proveniência e falha parcial;
- idempotência/lock/deduplicação;
- auditoria;
- validação runtime e mapeamento de erros externos.

### 13. Externalizar acoplamentos de ambiente

**Evidência:** projeto, service account, `appOrigin`, URL de sincronização e digest de token estão hardcoded em código.

**Ação:** configuração validada por ambiente/Secret Manager; falhar no startup/deploy quando obrigatória. Documentar processo para outra instalação.

### 14. Definir retenção e observabilidade

Documentar TTL/retenção de mensagens, áudio, webhooks, sessões públicas, caches, snapshots e anexos. Adicionar métricas por integração, fila, latência, falha parcial e item rejeitado sem dados pessoais.

## Código sem requisito óbvio ou candidato a remoção

| Item | Evidência | Decisão necessária |
| --- | --- | --- |
| Configuração Next/Vinext | `next.config.ts`, `next-env.d.ts`, `app/layout.tsx`; o build real usa Vite e `firebase-app/main.tsx` | Confirmar se haverá runtime Next/Vinext; caso contrário remover após validar build. |
| Tarefa musical v1 | `processMusicAuditBatch` é exportada, mas a fila aponta para `processMusicAuditBatchV2` | Verificar tráfego/tarefas pendentes e depreciar com segurança. |
| Bases de importação vazias | `roster-import-data.ts`, `bia-paid-roster-data.ts`, `ulissis-paid-roster-fixes.ts` | Manter como extensão documentada ou remover ações que hoje sempre processam vazio. |
| Vínculos revisados de votação vazios | `amendment-votes.ts:16` | Está protegido por teste para não inferir; manter como bloqueio explícito ou substituir por cadastro auditável. |
| `firebase-dist/` versionado | Artefato de build duplicado em relação ao código fonte | Confirmar necessidade de deploy offline; se não houver, deixar pipeline gerar. |

## Requisitos implícitos conflitantes

1. Documentação exige isolamento por tenant, mas handlers Admin SDK nem sempre o aplicam.
2. Regras exigem `tenantId` em logs/campanhas, mas vários writers não o persistem.
3. Tenant pausado deveria perder acesso normal, mas `currentProfile` não verifica o tenant.
4. Identidade parlamentar deveria vir do tenant, mas parte da API pública aceita identidade livre.
5. Acesso deveria ser por papel/permissão, mas há exceções por email e nome.
6. Exclusão é descrita como rastreável, porém logs sem tenant ficam inacessíveis ao administrador do cliente.

## Tratamento de erro faltante ou insuficiente

- campanhas de WhatsApp não distinguem destinatário de outro tenant de ID inexistente porque não validam o vínculo;
- `currentProfile` não retorna erro específico para tenant inexistente/pausado;
- muitos caminhos do grande roteador convertem falhas heterogêneas em respostas genéricas;
- conformidade não diferencia “adaptador não implementado” de “fonte configurada sem consulta realizada”;
- não há política uniforme de retry/dead-letter para tarefas e agendamentos.

## Documentação ainda pendente

1. Matriz executável de permissões por callable/ação/coleção.
2. Catálogo de eventos, estados e transições de comunicação.
3. Política LGPD de retenção, anonimização, exportação e exclusão.
4. Runbooks de incidentes por integração (BB, Meta, SIOP e fontes públicas).
5. Plano de migração para remover fallback de tenant e privilégios nominais.
6. ADR futuro para decomposição das callables, somente após a decisão ser aprovada.

## Ordem recomendada de execução

1. Congelar expansão multi-tenant nos handlers afetados e criar testes que reproduzam P0.
2. Introduzir contexto central de autorização + auditoria e corrigir pessoas/comunicação.
3. Validar/migrar dados sem `tenantId`; remover privilégios nominais e fallback.
4. Alinhar identidade do mandato e completar/limitar conformidade.
5. Extrair módulos do `index.ts` mantendo adaptadores compatíveis.
6. Definir retenção, observabilidade e configuração portável.

## Validações humanas solicitadas

- **[VALIDAÇÃO PENDENTE]** Quais ações de mandato devem permitir pesquisa pública livre, além da identidade do tenant?
- **[VALIDAÇÃO PENDENTE]** Os arquivos vazios de importação são pontos de extensão deliberados ou resíduos de uma entrega sanitizada?
- **[VALIDAÇÃO PENDENTE]** A configuração Next/Vinext continuará fazendo parte do roadmap?
- **[VALIDAÇÃO PENDENTE]** Quais prazos de retenção e bases legais se aplicam a contatos, mensagens, áudios, anexos e logs?
- **[VALIDAÇÃO PENDENTE]** As integrações de conformidade além da Receita já têm contratos/credenciais oficiais aprovados?
