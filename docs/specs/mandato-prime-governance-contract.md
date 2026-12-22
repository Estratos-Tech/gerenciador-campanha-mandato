# Mandato Prime — contrato C02 de identidade e governança

As rotas e ações para o próximo frontend estão no [guia de integração do Next.js](stitch-mapa-de-rotas.md). O [mapa financeiro v1](stitch-financeiro-transicao-c02.md#2-destinos-e-ações-propostas) distingue ações já catalogadas para uso interno dos destinos e ações propostos.

Novas implantações com planos e faturamento seguem o [contrato C10 v1](mandato-prime-platform-billing-contract.md), que separa ativação pelo superadmin do aceite posterior do administrador. Os fluxos de ativação/onboarding C02 descritos neste documento permanecem compatibilidade para gabinetes anteriores; equipe/perfis v2 continuam sendo consumidos pelo C10 sob teto do plano.

## Estado e fronteira

Contrato C02 para RF-02/RF-03/RF-04 e a parte de perfil do RF-06. A fatia de design do Console Superadmin está detalhada na seção abaixo. Os serviços locais de plataforma, ativação, onboarding e equipe precedem o transporte publicado. Onboarding, aceite e gestão de equipe seguem como superfícies posteriores à revisão do Console. O [ADR 020](../adr/ADR-020-governanca-gabinete-permissoes.md) foi aceito em 2026-12-09; ativação da política e migração continuam sujeitas às condições operacionais.

Este documento define a fronteira frontend/backend antes das telas. Não declara os nomes abaixo como Callables disponíveis. Transporte planejado: uma Callable por domínio em `southamerica-east1`, com `action` discriminada. Implementação deve escolher exports compatíveis com ADR 005; nenhuma URL de endpoint é montada pelo frontend.

Modelo operacional vigente: [Plataforma](../modules/platform.md), [Segurança](../security-model.md) e [Domínio](../domain-model.md). Lacunas e prioridades: [matriz geral](mandato-prime-requirements-matrix.md).

A evolução para perfis personalizados está definida em [C02 v2](#c02-v2--perfis-personalizados-e-navegação). As seções de catálogo fixo e implementação local abaixo descrevem v1. Requisições de v1 conservam seu contrato. A v2 está disponível para implementação de frontend com fixtures e aguarda implementação e disponibilidade do backend para integração real.

## Entidades propostas

| Entidade | Identidade / campos | Restrição |
| --- | --- | --- |
| Identidade | Firebase UID | Uma conta; credenciais só no Firebase Auth. |
| Vínculo de assessor | UID + único `tenantId`, `active`, `profileIds[]`, `policyVersion`, `revision` | Sem lista de gabinetes. Troca de vínculo fora deste contrato. |
| Tenant | ID slug (`nome-do-parlamentar-mandato`), status vigente (`onboarding`, `active`, `paused`, `cancelled`), identidade parlamentar, revisão | Seleção oficial validada no servidor. Colisões geram sufixo numérico. Cancelamento é terminal e não apaga o tenant. |
| Perfil | ID de catálogo versionado + conjunto de ações conhecidas | Sem criação de perfis/grants arbitrários pelo cliente nesta etapa. |
| Convite | ID opaco, tenant resolvido, destinatário protegido, perfis, expiração, estado, revisão | Token aleatório persistido apenas como hash; não é credencial de operação. |
| Onboarding | Tenant, passo, dados validados, revisão, progresso de provisionamento | Acesso de configuração restrito, sem liberar módulos operacionais. |
| Auditoria | ator, tenant, ação, objeto opaco, timestamp servidor, operação, resultado | Sem token, senha, contato bruto ou certificado. |

Os caminhos da atribuição transacional estão definidos na seção de integração local abaixo; caminhos de convites/onboarding e seus índices permanecem propostos. Entidades acima não autorizam abertura de coleções ao navegador. Segredos e filas permanecem backend-only. UID/tenant em cada recurso são validados a partir da sessão, nunca aceitos como prova.

Campos legados `role`, `accessScope` e `tenantId` são preservados durante transição. Campo `profileIds` novo não concede acesso enquanto a política correspondente não estiver ativada e testada para aquele fluxo. Não converter `admin` em wildcard nem `territory_agenda` em recepção.

## Catálogo e união de permissões

Formato de ação: `<macroarea>.<recurso>.<acao>`. A ausência do grant nega acesso. Catálogo inicial proposto:

| Perfil | Ações concedidas na primeira etapa |
| --- | --- |
| `gestor_gabinete` | `gabinete.equipe.read`, `gabinete.equipe.invite`, `gabinete.equipe.update`, `gabinete.equipe.deactivate`, `gabinete.perfis.assign`, `gabinete.onboarding.read`, `gabinete.onboarding.update`, `gabinete.onboarding.complete`, `gabinete.integracoes.read`, `gabinete.integracoes.manage`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |
| `assessor_orcamento` | `orcamento.emendas.read`, `orcamento.registros.write`, `orcamento.relatorios.export`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |
| `assessor_legislativo` | `legislativo.proposicoes.read`, `legislativo.minutas.write`, `legislativo.monitores.manage`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |
| `articulacao_territorial` | `politica.liderancas.read`, `politica.liderancas.write`, `politica.eventos.read`, `politica.eventos.write`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |
| `recepcao` | `politica.recepcao.read`, `politica.atendimentos.create`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |
| `comunicacao` | `politica.segmentos.read`, `politica.comunicacao.send`, `gabinete.perfil.self.read`, `gabinete.perfil.self.update` |

Este é catálogo de alvo, não ativação de ações. Só habilitar cada grant quando o domínio possuir handler e projeção autorizados. `gestor_gabinete` não é administrador global nem recebe automaticamente todo conteúdo financeiro/pessoal. Administrador global mantém política explícita de plataforma, separada dos perfis locais.

Permissão efetiva: união dos grants conhecidos dos perfis ativos do usuário, no seu único tenant ativo, na versão de política reconhecida. Grants desconhecidos, wildcard e permissões enviadas pelo cliente são recusados. O `gestor_gabinete` recebe as ações administrativas de perfis e pode delegar ações dentro do teto do plano e do catálogo delegável; os demais atores só podem delegar ações que já possuem.

Sem autoelevação: alterações dos próprios perfis são negadas, exceto ao administrador vinculado ao acordo C10 e portador de `plan_administrator`, conforme [ADR 054](../adr/ADR-054-autogestao-administrador-plano.md). A exceção mantém limites de plano, delegação e revisão. Não inativar ou remover o último gestor ativo; verificar em transação junto com a revisão. Mudança de nome/contato próprio não permite gravar `tenantId`, `platformRole`, `role`, `profileIds`, `active` ou `policyVersion`. Política ausente/incompatível bloqueia a função nova, sem fallback permissivo.

Recepção só recebe projeção com ID, nome de exibição, município/UF, cargo/vínculo público quando informado, horário agendado e estado do atendimento. Não incluir telefone, e-mail, endereço, documento, finanças, observações privadas ou links de arquivos. Criar atendimento admite apenas liderança autorizada, tipo de atendimento e estado inicial; texto livre e anexos ficam fora até contrato específico. Se acumular outro perfil, somente os grants daquele perfil ampliam acesso; projeção de recepção continua mínima.

## Envelope comum das operações propostas

- Requisições usam `version:1` e `action` enumerada; rejeitar campos desconhecidos, tamanhos inválidos e versões não suportadas.
- Identidade e tenant normal são derivados da sessão. Apenas operação global aceita tenant-alvo com papel global explícito.
- IDs opacos: 1–128 caracteres seguros, sem caminho; datas retornadas em ISO-8601 UTC; datas/expirações de controle vêm do servidor.
- Listas: `pageSize` de 1 a 50 (padrão 20), cursor opaco revalidado no tenant e ação; ordenação estável por data + ID. Resposta `{items,nextCursor}`; sem contagem total se não calculada.
- Mutações exigem `operationId` (UUID) e `expectedRevision` inteiro não negativo para recurso existente. Nova criação não possui revisão anterior. Repetição idêntica retorna a mesma operação; mesma chave com conteúdo diferente retorna conflito.
- Resposta comum: `{version:1, operationId, status:'completed'|'pending', resourceId, revision}`; quando `pending`, campos ainda não concluídos não são anunciados como disponíveis. Leitura de operação revalida autorização.
- Perfil administrativo resumido para lista: `{uid,displayName,active,profileIds,revision}`. E-mail só em inspeção individual por gestor autorizado, nunca em enumeração pública.
- Mudanças administrativas e conclusão de onboarding são auditadas. Revogação de privilégio vale na próxima operação, inclusive cache e execução de fila; o DTO de sessão não é prova de autorização.

## Operações de plataforma e convites

Nome lógico: `mandatoPlatform`; somente plataforma explícita pode administrar tenants globalmente.

### Alcance do superadmin

No C01, superadmin significa perfil persistido ativo, `role='admin'`, `platformRole='platform_admin'` e `accessScope='full'`; escopo ausente preserva a normalização legada `full` para entrada. E-mail, nome, customização de menu, campos enviados pelo navegador e arrays arbitrários de perfis não substituem esses critérios. A autenticação continua sendo Firebase; o DTO não é credencial administrativa.

Seleção global é explícita por `tenantId` e altera somente `workspace` na resposta. Não modifica `linkedTenantId`, não cria vínculo N:N e não transforma o assessor comum em usuário de vários gabinetes. `platform.enter`/`workspace.enter` são capacidades de navegação; não concedem automaticamente acesso financeiro, dados pessoais, exportação, disparo ou atribuição de perfis.

O tenant selecionado deve estar ativo para entrada operacional, inclusive para superadmin. Administração do onboarding/pausa será uma autorização separada por ação e estado; não é bypass do C01. Superadmin sem vínculo recebe console com `workspace:null`. Limite atual: com vínculo persistido inativo, `{}` tenta esse gabinete e falha; C01 não oferece opção de ignorar o vínculo para acessar somente o console. Recuperação administrativa nessa situação precisa de contrato próprio e não deve usar tenant fictício, fallback ou alteração silenciosa do vínculo.

Na renovação de um contexto C02 v2 já confirmado para a mesma conta e gabinete, o frontend mantém a tela enquanto o servidor verifica C01 e a navegação. Publica os dois contextos juntos após validar a resposta. Uma falha temporária de transporte preserva a última confirmação e avisa o operador. Recusa, sessão expirada ou política inválida removem o contexto. A abertura inicial e a troca de identidade ou gabinete aguardam a verificação com uma estrutura neutra de carregamento, antes de mostrar o menu autorizado ou consultar os dados da tela. Mudanças nas revisões, permissões ou destinos descartam o cache de consultas da sessão. Cada operação continua sujeita à validação no backend.

O resolvedor C02 de gabinete exige o vínculo do ator, tenant ativo, política v1 e grant local. Um superadmin pode receber perfis locais por processo autorizado. `listTenants`, ativação e onboarding possuem implementação Callable local; a família de plataforma permanece atrás de `MANDATO_PLATFORM_ENABLED`, desligado por padrão. A existência local não comprova implantação ou habilitação em ambiente.

| Action | Entrada específica | Saída específica / garantia |
| --- | --- | --- |
| `listTenants` | `{version:1,action:'listTenants',status?,pageSize?,cursor?}` | `{items:[{id,displayName,status,revision}],nextCursor}`, com revisão legada nula. Serviço interno. |
| `setTenantStatus` | `{version:1,action:'setTenantStatus',operationId,tenantId,status:'active'|'paused'|'cancelled',expectedRevision:number|null}` | Pausa/reativação/cancelamento transacionais, idempotentes e auditados. `cancelled` é terminal; não apaga dados. |
| `createActivation` | `operationId`, `identity:{source,id}`, `recipient`, `expiresInHours` de 1–168 (padrão 48) | Operação com `invitationId`, `expiresAt` e `token` na confirmação inicial. O gabinete começa em onboarding. |
| `getTenantActivation` | `tenantId` | `{tenantId,invitation:null ou {id,state,expiresAt,revision}}`. |
| `reissueActivation` | `invitationId`, `operationId`, `expectedRevision`, `expiresInHours?` | Emite novo convite ao mesmo destinatário e revoga o anterior na mesma transação. |
| `revokeInvitation` | `invitationId`, `operationId`, `expectedRevision` | Estado revogado; não apaga histórico. |
| `inspectOperation` | `operationId` | status e etapa sanitizada do provisionamento; sem erro bruto. |

`createActivation` deriva o ID de tenant do nome parlamentar oficial, sem acentos, no formato `{nome-do-parlamentar}-mandato` (por exemplo, `fernando-maximo-mandato`). Se o ID já existir, usa o primeiro sufixo livre (`-2`, `-3` etc.). A criação do tenant e convite e efeitos no Auth seguem a sequência persistida para compensar ou retomar cada etapa, sem criar conta duplicada após timeout. A reserva da identidade parlamentar é transacional. A identidade permanece indisponível enquanto houver tenant correspondente não cancelado; depois que todos os registros correspondentes estiverem cancelados, um novo cadastro pode assumir a reserva. Transações concorrentes continuam serializadas pelo documento de identidade. Resultado incerto exige consulta da operação, não novo envio automático. URL não é registrada em logs/analytics e não concede acesso sem o aceite autenticado.

`setTenantStatus` permite `active → paused`, `paused → active` e cancelamento de `onboarding|active|paused`. Cancelamento não pode ser revertido. A transação exige perfil superadmin persistido, `expectedRevision`, recibo idempotente e auditoria; em onboarding, também revoga convite pendente. Mantém documentos, membros, vínculo parlamentar e histórico, bloqueia operação pelo estado não ativo e permite novo tenant para a identidade após cancelamento. A tela pede confirmação explícita antes da operação terminal. As regras do Firestore impedem reativar ou excluir diretamente um tenant cancelado, inclusive pelo painel legado.

### Sessões temporárias de suporte da plataforma

O superadmin pode abrir suporte operacional temporário sem alterar seu `users/{uid}.tenantId`, perfil ou associação. A sessão é restrita a um gabinete ativo com guard C02 v2 pronto e contém UID do operador, tenant, justificativa, permissões canônicas selecionadas, criação, expiração e estado de revogação. Exige justificativa de 20–500 caracteres e prazo de 15, 30 ou 60 minutos; somente uma sessão pode estar ativa por operador. Iniciar outra revoga a anterior. A sessão não pode receber permissões fora de `V2_PERMISSIONS` e `guard.delegablePermissionIds` do gabinete.

| Action | Entrada específica | Saída / garantia |
| --- | --- | --- |
| `listSupportPermissions` | `{version:1,action:'listSupportPermissions',tenantId}` | Permissões de suporte compatíveis com C02 v2 que o guard do gabinete permite delegar. |
| `createSupportSession` | `operationId`, `tenantId`, `permissionIds`, `justification`, `expiresInMinutes` | Token opaco retornado uma única vez/idempotentemente pela mesma operação; persistência somente de seu hash. |
| `revokeSupportSession` | `operationId`, `supportToken` | Revoga a sessão do próprio operador imediatamente e registra auditoria. |

Na primeira superfície, somente `mandatoTeam` aceita `supportToken`, restrito à consulta da equipe e dos perfis (`gabinete.equipe.read`, `gabinete.perfis.read`). Outros módulos e mutações continuam negando suporte até receberem integração própria. A cada chamada adaptada, o backend relê operador, sessão, tenant/guard e permissão; a sessão mantém registro de auditoria com gabinete, justificativa, prazo e permissões, e cada tentativa após validar a sessão emite log estruturado associado pelo hash da sessão e com a ação, sem repetir justificativa nem armazenar token ou payload sensível. Sessão expirada/revogada ou permissão ausente resulta em negação. O token fica somente em memória no navegador e não entra em URL, logs, storage ou recibos. Não há leitura/escrita direta Firestore/Storage por suporte; consumidor sem integração explícita nega a operação.

Esse mecanismo não é bypass para gabinete `onboarding`/`paused`, gates de feature, consentimento, auditoria de negócio ou efeitos externos. Não oferece acesso irrestrito, não cria membership e não autoriza módulos legados sem autorização por ação. A superfície legada em Firestore aguarda migração independente. Decisão arquitetural no [ADR 021](../adr/ADR-021-sessoes-temporarias-de-suporte.md).

Nome lógico: `mandatoInvitation`:

| Action | Identidade / entrada | Resultado |
| --- | --- | --- |
| `inspect` | token opaco; limite de tamanho e rate limit | `{kind:'activation'|'staff',state:'available'|'unavailable',expiresAt?}`; não revela destinatário nem existência de conta. |
| `accept` | Firebase autenticado com e-mail verificado, token, `operationId` | Operação vinculada ao UID autenticado; e-mail deve corresponder ao destinatário do convite; nunca aceitar e-mail livre no payload como identidade. |

Estados: `pending → accepted`, `pending → revoked` ou expiração temporal. Token expirado, consumido por outro usuário ou revogado é indisponível. Repetição pelo mesmo UID/operação após aceite pode recuperar resultado confirmado. Duas aceitações concorrentes resultam em um único vínculo. Se a conta já pertence a outro gabinete, rejeitar sem reassociar nem revelar o gabinete anterior. Conta inativa não é reativada pelo simples aceite. Reenvio gera nova operação/convite e revoga o anterior; provedor de e-mail é dependência de implantação, não parte da autorização. Não implementar tela de cadastro público nem criação de conta até detalhar esse fluxo de identidade.

## Onboarding limitado

Nome lógico: `mandatoOnboarding`; exige convite aceito e responsável autorizado no tenant em `onboarding`, ou administrador de plataforma explícito. Acesso de configuração é separado de `workspace.enter`, que continua exigindo tenant ativo no C01.

| Action | Entrada | Resposta / transição |
| --- | --- | --- |
| `get` | `{version:1,action:'get'}` | `{tenantId,status,revision,step,data,requirements:[{code,status}]}` sanitizado. |
| `save` | `operationId`, `expectedRevision`, `step`, campos permitidos do passo | Validação server-side e revisão incrementada; tenant permanece em onboarding. |
| `complete` | `operationId`, `expectedRevision` | Ativa uma única vez após checar identidade oficial, responsável/gestor ativo e ausência de provisionamento pendente. |

Passos: identidade parlamentar (ID/fonte oficial, UF, partido informado/validado), exercício (ano válido), equipe inicial (convites por operação separada), preferências de integração (modo público/autenticado e fontes catalogadas). Dados oficiais não são substituídos por nome livre. Ausência de certificado A1 não bloqueia ativação com fontes públicas; integração autenticada fica `not_configured` até contrato C03 válido. Checagem de ativação não equivale a sincronização bem-sucedida.

## Equipe, perfis e perfil próprio

Nome lógico: `mandatoTeam`. Todas as ações são restritas ao gabinete persistido do ator e ao grant específico.

| Action | Entrada específica | Autorização / saída |
| --- | --- | --- |
| `listMembers` | `{version:1,action:'listMembers',active?,pageSize?,cursor?}` | `gabinete.equipe.read`. Devolve `{items,nextCursor}` com perfis resumidos do próprio gabinete. Serviço interno local. |
| `getMember` | `{version:1,action:'getMember',uid}` | `gabinete.equipe.read`. Devolve o perfil resumido de membro do mesmo gabinete. Serviço interno local. |
| `inviteMember` | destinatário, `profileIds`, prazo, `operationId` | `gabinete.equipe.invite` e delegação autorizada dos perfis; convite sem criação de senha pelo gestor. |
| `assignProfiles` | `uid`, `profileIds`, `expectedRevision`, `operationId` | `gabinete.perfis.assign`; sem autoelevação, outro tenant ou remoção do último gestor. |
| `inspectOperation` | `operationId` | `gabinete.perfis.assign`; somente recibo próprio de atribuição, com autorização atual e sem mutação; resultado `completed` ou `unknown`. Serviço local, sem endpoint. |
| `setMemberActive` | `uid`, `active`, `expectedRevision`, `operationId` | `gabinete.equipe.deactivate`; inativação preserva histórico e nega ações seguintes. |
| `listAssignableProfiles` | somente `{version:1,action:'listAssignableProfiles'}` | `gabinete.perfis.assign`; IDs, labels, descrições, grants explícitos atribuíveis e `policyVersion`. Serviço local, sem endpoint; não retorna permissões globais. |

`mandatoSelf` possui [Callable/serviço local](../../functions/src/mandato-self.ts), desativado por `MANDATO_SELF_ENABLED:false`. Aplica os grants `gabinete.perfil.self.read`/`gabinete.perfil.self.update` com perfil/tenant ativos e guard C02 pronto. `get` resolve somente o UID da sessão; `update` aceita `{version:1,action:'update',operationId,expectedRevision,displayName,preferences}`. `inspectOperation` aceita somente versão, ação e operação própria.

`displayName` tem de 1 a 200 caracteres após a validação; preferências completas são `theme:light|dark|system`, `density:comfortable|compact` e `reduceMotion:boolean`. Não há campos livres de contato, e-mail, senha, telefone, papel, perfil, UID ou tenant no pedido. Troca de e-mail/senha continua no Firebase com reautenticação aplicável; esse serviço não altera Auth, consentimento ou canais de comunicação.

Dados de exibição ficam em `mandatoSelf/{tenant}/members/{uid}`, com revisão própria, instante e procedência `SELF_DECLARED_DISPLAY`. Ausência retorna nome legado como `PROFILE_RECORD`, revisão zero e preferências `system/comfortable/false`. A edição não grava `users.name`, role, scopes, revision de autorização ou outros campos legados: nomes usados em exceções antigas de acesso não podem ser alcançados por edição pessoal. Preferência salva ainda precisa ser adotada pelo frontend aprovado.

Atualização, recibo privado e auditoria sem nome/preferências são transacionais. Mesmo ID/conteúdo recupera a revisão original; revisão ou conteúdo divergente dá conflito. Consulta/recibo exige autorização atual e não transfere dados após troca de tenant. Complemento com vínculo ou preferências corrompidos falha explicitamente, sem fallback permissivo. Regras negam acesso direto. [Testes emulados](../../functions/test/mandato-self.integration.cjs) cobrem repetição concorrente, isolamento, preservação de autoridade legada, revogação/guard e corrupção.

A [captação C07 de RF-06](mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) tem serviço separado para credencial opaca, origem server-side e consentimentos próprios, sem embutir UID/tenant manipulável no formulário público. QR visual e tela continuam sujeitos à aprovação.

## Erros propostos

Firebase Callable envolve esses erros; frontend lê `details.reason`, não texto bruto. Os motivos C01 permanecem inalterados.

| Código | Motivos C02 | Ação do consumidor |
| --- | --- | --- |
| `invalid-argument` | `INVALID_REQUEST`, `UNKNOWN_PROFILE`, `UNSUPPORTED_VERSION` | Corrigir dados ou bloquear integração incompatível. |
| `unauthenticated` | `AUTH_REQUIRED` | Limpar contexto e autenticar. |
| `permission-denied` | `ACTION_FORBIDDEN`, `SELF_ESCALATION`, `INVITATION_IDENTITY_MISMATCH` | Bloquear sem revelar recurso/tenant de terceiros. |
| `failed-precondition` | `PROFILE_UNAVAILABLE`, `TENANT_UNAVAILABLE`, `INVITATION_UNAVAILABLE`, `IDENTITY_ALREADY_BOUND`, `LAST_MANAGER`, `ONBOARDING_INCOMPLETE`, `POLICY_UNAVAILABLE` | Mensagem contextual sanitizada; sem bypass. |
| `aborted` | `REVISION_CONFLICT`, `IDEMPOTENCY_CONFLICT` | Relê estado; não reenvia mutação automaticamente. |
| `resource-exhausted` | `RATE_LIMITED` | Informar limite e tentativa posterior sem loop. |
| `unavailable` | `PROVISIONING_PENDING`, `DEPENDENCY_UNAVAILABLE` | Consultar operação conhecida/tentar leitura; não repetir efeito externo. |

Não usar `not-found` para distinguir recursos de outro gabinete. Mensagens de convite público não enumeram contas. Provider errors são sanitizados, sem e-mail/token no log ou resposta.

## Migração e critérios de liberação

1. Inventariar perfis legados e exceções, sem extrair dados pessoais para documentação; definir mapa explícito legado → ações por módulo. Esse mapa é bloqueador da ativação granular, não da especificação do login C01.
2. Implementar catálogo e resolvedor puro, validação de payload e testes; simular migração sem escrita remota. Grants planejados não são habilitados globalmente.
3. Adaptar cada handler e regra de leitura direta ao mesmo contrato. Se a regra não conseguir aplicar a política com segurança, manter recurso backend-only e servir projeção autorizada.
4. Definir revisão/rollback e autorização de migração, remover exceções apenas com perfis migrados e testes negativos. Atribuição nova não pode ser disponibilizada enquanto endpoints antigos ainda permitirem contorno.
5. Validar contrato em ambiente isolado; somente então liberar a respectiva tela, uma por vez, com aprovação visual explícita após os testes. Publicação e migração remota exigem pedido específico.

Aceite backend: outro tenant; estado ativo/inativo; união de grants; perfil desconhecido; autoelevação; último gestor concorrente; convite expirado/revogado/repetido/concorrente; conta já vinculada; mesma operação com payload divergente; falha parcial do Auth/Firestore; ausência de segredos; revogação após cache.

Aceite E2E por tela: input e erro acessíveis; estados pendentes; fluxo principal controlado; negações em rota direta; desktop/mobile; dois temas. Após contrato implementado, executar também cenário com backend isolado autorizado. Provedor simulado e captura visual não provam envio/integração real. Ainda não executado para C02.

## Decisões ainda necessárias

Aceitação do ADR proposto; mapa exato de perfis legados; coleção/índices e sincronização de política nas regras; fluxo de criação/verificação de conta para convidados sem identidade; provedor de entrega de convites e política operacional de expiração; troca administrativa de gabinete (fora deste escopo). Valores padrão propostos aqui não são configuração publicada.

A seção de design do Console delimita a primeira tela após o login. A validação local dos serviços sustenta fixtures da tela. O registro das Callables e a migração seguem separados da aprovação visual.

## Primeira fatia executável — política local

[mandato-policy.ts](../../functions/src/mandato-policy.ts) implementa catálogo v1 imutável, união de ações explícitas e resolução estrita de perfil ativo, versão, revisão e tenant ativo. Contextos são locais ao servidor e não podem ser reconstruídos de um DTO do navegador. Perfis/escopos legados não geram permissões nessa política; perfil sem `policyVersion:1` é negado, sem migração automática.

A delegação inicial exige `gabinete.perfis.assign` e, para atores que não são `gestor_gabinete`, que o ator possua todas as ações do perfil delegado. O gestor pode delegar as ações permitidas pelo teto do plano e pelo catálogo delegável. Plataforma global não usa atalho nesse resolvedor de gabinete.

`planMandatoProfileAssignment` apenas valida e devolve patch mínimo com revisão incrementada. Rejeita autoatribuição, outro tenant, campos extras, revisão obsoleta e remoção do último gestor conforme a contagem fornecida pelo servidor. Não grava dados, não deduplica operações, não faz auditoria e não garante concorrência sozinho: a futura Callable deve reler ator, alvo, tenant, revisão e contagem no mesmo ciclo transacional, conferir operação idempotente e persistir auditoria/patch atomicamente. Reutilizar snapshot de autorização de chamada anterior é proibido.

Os testes em [mandato-policy.test.cjs](../../functions/test/mandato-policy.test.cjs) exercitam essa fronteira de domínio em memória. C01 permanece compatível e inalterado. Não foi registrada nova Callable C02, nem foram habilitados grants em regras/handlers, alterados usuários remotos ou iniciada tela. Esta implementação isolada não equivale à liberação de governança e o ADR continua proposto até ativação/migração coordenada.

## Integração local — atribuição transacional

[mandato-team.ts](../../functions/src/mandato-team.ts) integra o núcleo com uma transação Firestore por `firestoreMandatoTeamStore`. Atribuição de perfis, consulta de recibos próprios, leitura de perfis atribuíveis e consultas de equipe individual e paginada estão implementadas como serviços internos. `handleMandatoTeam` é a futura fronteira de transporte. A consulta de operação de provisionamento pela plataforma continua proposta.

### DTO e validação efetivamente implementados

Entrada `MandatoAssignmentRequest`, definida em [mandato-policy.ts](../../functions/src/mandato-policy.ts):

```json
{
  "version": 1,
  "action": "assignProfiles",
  "uid": "assessor-exemplo",
  "profileIds": ["recepcao"],
  "expectedRevision": 3,
  "operationId": "00000000-0000-4000-8000-000000000001"
}
```

O UID do ator vem da identidade autenticada e não da entrada; `uid` no payload é apenas o alvo autorizado dentro do mesmo gabinete. Identificadores desta fatia aceitam ASCII alfanumérico, `_` e `-`, de 1 a 128 caracteres. O ID de tenant continua derivado do perfil; isso não altera o limite de 100 caracteres da seleção C01. `operationId` exige UUID com versão de 1 a 8 e variante padrão; é normalizado para minúsculas. `expectedRevision` deve ser inteiro seguro, de zero até `Number.MAX_SAFE_INTEGER - 1`. `profileIds` deve conter entre um e seis IDs conhecidos, sem duplicatas; a ordem é normalizada. Versão diferente, `tenantId`, `platformRole`, `permissions`, `enabled` ou qualquer campo extra causam `INVALID_REQUEST`. Nenhum campo novo é convertido em grant legado.

Resposta `MandatoTeamResult`, definida em `mandato-team.ts`:

```json
{
  "version": 1,
  "operationId": "00000000-0000-4000-8000-000000000001",
  "status": "completed",
  "resourceId": "assessor-exemplo",
  "revision": 4
}
```

A resposta usa lista fechada de campos, também ao retornar recibo histórico. Não há estado `pending`, envio de convite ou efeito no Auth nesta implementação. O patch é somente `{policyVersion:1,profileIds,revision}`; mantém `tenantId`, identidade Firebase e campos legados. Ator e alvo precisam estar ativos e ter política/revisão compatíveis; o serviço não provisiona nem reativa contas.

### Gates e persistência

Há dois bloqueios cumulativos. `handleMandatoTeam` tem argumento **interno de servidor** `enabled=false` por padrão e retorna `failed-precondition/POLICY_UNAVAILABLE` antes de abrir transação, inclusive para superadmin. Nenhum payload pode habilitá-lo. Mesmo com essa fronteira habilitada em teste, o serviço exige guard backend-only válido:

| Caminho | Campos desta fatia / uso |
| --- | --- |
| `users/{uid}` | `tenantId`, `active`, `policyVersion:1`, `profileIds[]`, `revision`; ator e alvo relidos na transação. |
| `tenants/{tenantId}` | `status:'active'`, relido na mesma transação. |
| `mandatoGovernance/{tenantId}` | `policyVersion:1`, `state:'ready'`, `managerCount` inteiro seguro ≥1, `revision` inteira segura não negativa abaixo do limite; barreira e contador compartilhado. |
| `mandatoGovernance/{tenantId}/operations/{key}` | `actorUid`, `tenantId`, `requestHash`, `result`, `completedAt` com timestamp de servidor; recibo idempotente. |
| `mandatoGovernance/{tenantId}/audit/{key}` | `action`, `actorHash`, `targetHash`, `operationId`, `tenantId`, `previousRevision`, `revision`, `timestamp` de servidor; sem contato, token ou conteúdo bruto. |

`key=SHA-256(JSON.stringify([actorUid,operationId]))`, sob o tenant persistido. `requestHash` usa a requisição validada, com perfis ordenados e UUID normalizado. UID em recibos internos é identificador de autorização: backend-only, sem exposição em logs ou listas públicas. Hash de UID na auditoria é pseudônimo determinístico, não anonimização.

O serviço não cria nem põe o guard em `ready`. Guard ausente, bloqueado, com versão/contagem/revisão inválidas ou contagem menor que os gestores conhecidos naquela transação nega `POLICY_UNAVAILABLE`. Um contador numericamente válido não comprova o inventário inteiro: a migração deve calcular a contagem correta e assegurar que **todos** os caminhos de atribuição/inativação/revinculação passem a manter esse guard atomicamente. Essa condição ainda não foi satisfeita no legado; portanto o gate permanece desligado.

Todas as leituras precedem as escritas. Nova operação altera alvo e guard, cria recibo e auditoria no mesmo commit; cada operação inédita incrementa as duas revisões, mesmo se mantiver o conjunto de perfis. Alteração concorrente de qualquer documento lido provoca nova resolução de autorização pela transação. O guard serializa alterações de gestores; revisão esperada impede sobrescrita concorrente do mesmo alvo. Contagem/revisão sem espaço seguro bloqueiam, sem overflow permissivo.

Repetição idêntica devolve o recibo original sem novo patch/auditoria/incremento, após revalidar ator, alvo, tenant, gate e delegação. A revisão do recibo é histórica, não afirma o estado atual do alvo. Revogação de acesso pode impedir até a recuperação desse recibo. Mesmo UUID com conteúdo diferente no namespace do ator/tenant retorna `IDEMPOTENCY_CONFLICT`. A consulta local abaixo ajuda na conciliação sem repetir o efeito; ainda não há endpoint disponível ao frontend.

### Consulta local de resultado incerto

`inspectMandatoTeamOperation` aceita `MandatoInspectionRequest` com somente `{version:1,action:'inspectOperation',operationId}`. UUID tem a mesma validação e normalização da atribuição. Não aceita tenant, UID de ator/alvo, caminho, hash, cursor, revisão ou flag de ativação. `handleMandatoTeam` discrimina as duas ações e mantém o mesmo gate interno `enabled=false`.

A consulta revalida, numa transação apenas de leitura, ator ativo, vínculo persistido, tenant ativo, política v1, `gabinete.perfis.assign` e guard pronto. Resolve o caminho pelo próprio ator + operação; não permite inspecionar recibos de outro gestor, nem por papel de plataforma. Recibo existente deve ter ator/tenant/UUID e resultado consistentes; seu alvo é relido e deve continuar ativo, no mesmo tenant e com política reconhecida. Não reavalia os grants originalmente atribuídos: é inspeção administrativa do recibo, não nova delegação. Não grava auditoria/contador, não modifica revisão e não repete atribuição.

Resultado confirmado é somente `MandatoTeamResult` histórico, com cinco campos conhecidos. Se não existir recibo no namespace autorizado, retorna `{version:1,operationId,status:'unknown'}`, sem `resourceId` ou `revision`. Operação de outro ator não é distinguível de ausência no namespace próprio. `unknown` significa **sem confirmação nessa leitura**, inclusive se uma atribuição concorrente ainda estiver em andamento; não significa falha definitiva, cancelamento nem permissão para enviar outra mutação/UUID. Falha de infraestrutura continua `DEPENDENCY_UNAVAILABLE`; revogação bloqueia inspeção, sem bypass para recuperar resultado. Nenhuma política de polling ou retry automático é ativada por esse serviço.

Esta leitura cobre somente recibos de atribuição já persistidos. Consulta de provisionamento Auth/convite e efeitos externos permanece proposta sob `mandatoPlatform`, sem recuperação automática ou endpoint público.

### Leitura local dos perfis atribuíveis

`readAssignableMandatoProfiles` aceita `MandatoAssignableProfilesRequest`: somente `{version:1,action:'listAssignableProfiles'}`. Não admite identidade, seleção de tenant, grants, filtros, paginação ou flag de ativação. Tem a mesma barreira transacional de ator ativo, tenant persistido ativo, política/revisão válidas, `gabinete.perfis.assign` e guard pronto. Continua sujeita ao gate `enabled=false` da fronteira local.

Resposta `MandatoAssignableProfilesResult`: `{version:1,policyVersion:1,items:[{id,label,description,grants}]}`. O catálogo tem no máximo seis perfis conhecidos; é uma projeção finita completa, sem cursor ou contagem de usuários. IDs são ordenados de forma estável; labels/descrições são textos mantidos no backend e `grants` é a lista explícita do catálogo versionado, sem wildcard ou permissão de plataforma. A resposta não contém UID, tenant, cadastro da equipe ou dados pessoais.

Cada item só aparece se **todos** os grants daquele perfil já pertencem ao ator autorizado a delegar. Gestor sem orçamento recebe somente os perfis que pode atribuir; `platformRole=platform_admin` não acrescenta ações nesse cálculo. A lista é calculada a cada chamada, sem cache persistente ou escrita. Uma cópia editada pelo navegador não altera o catálogo nem autoriza atribuição. Após revogação, a lista seguinte muda e `assignProfiles` continua revalidando os grants na transação, mesmo se o consumidor tiver uma lista anterior.

A descrição humana orienta a apresentação; somente os grants explícitos definem capacidades. Listar perfil não ativa seu módulo ou endpoint. Esta operação não permite criação de catálogo personalizado, autoatribuição ou promoção global. Versão/ação inválidas e campos extras retornam `INVALID_REQUEST`; demais erros e bloqueios seguem a fronteira local abaixo.

### Consulta individual da equipe

`getMember` aceita a versão, a ação e o UID do membro. O operador precisa estar ativo, vinculado a um gabinete ativo e autorizado pela política local com `gabinete.equipe.read`. A consulta revalida esses requisitos e o estado do guard em cada chamada, antes de ler o alvo. O papel global de plataforma segue a mesma exigência. A entrada interna continua desativada por padrão.

A resposta contém `{uid,displayName,active,profileIds,revision}`. O nome usa `displayName`, depois `name` e depois o UID. A projeção admite membros ativos ou inativos com vínculo no mesmo gabinete e metadados válidos da política C02. A consulta é somente leitura. E-mail, telefone, papéis legados e dados de outros módulos ficam fora do DTO.

Um UID ausente, de outro gabinete ou com estado, revisão ou política incompatíveis recebe a mesma resposta `permission-denied/ACTION_FORBIDDEN`. Assim, a operação não distingue esses casos pelo erro. A inspeção de perfis anteriores à política precisa de reconciliação própria. Parâmetros extras ou UID malformado retornam `INVALID_REQUEST`.

### Listagem paginada da equipe

`listMembers` revalida o operador, o estado do gabinete e o guard em cada página. A transação exige `gabinete.equipe.read` e filtra pelo gabinete persistido do operador, pela versão C02 e pelo estado booleano do membro. `active:true` e `active:false` selecionam um estado. A omissão inclui ambos. Cadastros legados e estados ausentes ou incompatíveis ficam fora da consulta indexada. Se um perfil selecionado traz revisão ou perfis inválidos, a página inteira retorna `POLICY_UNAVAILABLE` para indicar necessidade de reconciliação.

A ordem é por UID do documento e contempla membros sem data de criação. O limite padrão é 20 e o máximo é 50. A resposta devolve apenas o DTO resumido de `getMember` para cada linha e `nextCursor`, que é nulo na última página. A projeção do Firestore inclui apenas os campos usados para validar e montar o DTO. O índice de `users` por tenant, versão da política e estado está versionado em [firestore.indexes.json](../../firestore.indexes.json).

O cursor assinado vale para a ação, o operador, o gabinete e o filtro originais. A âncora precisa continuar pertencendo à consulta quando a próxima página for solicitada. Cursor incompatível retorna `INVALID_REQUEST` e o consumidor pode recomeçar da primeira página. A lista usa o estado mais recente do banco a cada chamada. O serviço continua desativado por padrão e exige uma chave interna de pelo menos 32 bytes. O adaptador de transporte e a configuração de chave e índice em ambiente real ainda dependem de implantação.

`firestore.rules` nega recursivamente leitura e escrita de `mandatoGovernance`, inclusive para plataforma. O adaptador usa Admin SDK, por isso sua autorização transacional é obrigatória. As regras legadas de `users` e demais coleções permanecem em vigor. Storage permanece fechado.

### Erros da fronteira local

| Código Firebase | `details.reason` efetivamente produzido |
| --- | --- |
| `unauthenticated` | `AUTH_REQUIRED` |
| `invalid-argument` | `INVALID_REQUEST`, `UNKNOWN_PROFILE` |
| `permission-denied` | `ACTION_FORBIDDEN`, `SELF_ESCALATION` |
| `failed-precondition` | `POLICY_UNAVAILABLE`, `LAST_MANAGER`, `TENANT_UNAVAILABLE`, `PROFILE_UNAVAILABLE` |
| `aborted` | `REVISION_CONFLICT`, `IDEMPOTENCY_CONFLICT` |
| `unavailable` | `DEPENDENCY_UNAVAILABLE` |

Com gate de fronteira desligado, o resultado é sempre `POLICY_UNAVAILABLE`, antes de validar sessão/payload ou ler dados. Com gate ligado em teste, erros desconhecidos de armazenamento são sanitizados para `DEPENDENCY_UNAVAILABLE`. `UNSUPPORTED_VERSION` permanece motivo planejado para outras ações; `assignProfiles` usa `INVALID_REQUEST`. Recibo persistido incoerente é `POLICY_UNAVAILABLE`. Rejeições não geram registro de sucesso; auditoria de tentativas negadas ainda não foi implementada.

### Verificação e limites

[mandato-team.test.cjs](../../functions/test/mandato-team.test.cjs) usa um double transacional otimista. [mandato-team.integration.cjs](../../functions/test/mandato-team.integration.cjs) executa o adaptador no emulador Firestore: repetição concorrente, remoção mútua de gestores, negações de acesso/estado/payload, revalidação de revogação, consulta privada de recibo sem escrita, catálogo atribuível restrito e regras privadas. O roteiro usa [firebase.governance.test.json](../../firebase.governance.test.json), projeto `demo-mandato-governance`, porta 8288 e bloqueio de rede externa no processo de teste. Comandos e evidências datadas ficam em [Testes](../testing.md#validação-local-da-integração-transacional-c02) e [Registro de validações](../validation-log.md). Emulador de banco e identidade simulada não comprovam Firebase Auth real, transporte Callable implantado ou E2E.

## Propostas de superadmin e transição — ainda sem ativação

| Lacuna | Proposta revisável | Bloqueio / evidência necessária |
| --- | --- | --- |
| Bootstrap inicial | Procedimento backend restrito e de uso único, que atribua papel persistido sob auditoria, sem privilégio por e-mail recorrente. | Definir autoridade de aprovação e inventariar titulares atuais; não executar migração de contas nesta entrega. |
| Recuperação do administrador | Fluxo separado de recuperação, com reautenticação e revisão administrativa; separar console de tenant operacional inativo. | Escolher fluxo/DTO e responsáveis; sem endpoint de recuperação ou bypass C01 improvisado. |
| Delegação global | Operação própria para conceder/revogar `platformRole`, com auditoria e proteção do último administrador global. | Política e aprovação explícitas; `assignProfiles` nunca altera papel global. |
| Delegação local inicial | Mapa de migração para o primeiro gestor e perfis operacionais; após migração, delegação limitada aos grants já possuídos pelo ator. | Resolver como o primeiro titular recebe grants sem autoatribuição; não inferir todos a partir de `admin`. |
| Transição das exceções | Inventário de exceções por e-mail, fallbacks de tenant e writers legados; migrar por módulo, com testes e rollback. | `bootstrapAdmin`, `bootstrapTenantIsolation`, `provisionTenantAdmin`, `createStaff`, `amendments:authorize` e `firestore.rules` ainda precisam dessa transição. |
| Ativação do guard | Inventariar vínculos/contagens, reconciliar todos os writers e depois aprovar migração com revisão/auditoria. | Não criar guard remoto nem habilitar fronteira enquanto houver contorno legado. |

Essas propostas não substituem os ADRs aceitos. O ADR 020 foi posteriormente aceito por decisão explícita do usuário em 2026-12-09. Autorizar o início da revisão não autoriza migração, mudança de conta, remoção de compatibilidade ou publicação de endpoint. C02 permanece para revisão; frontend continua limitado à etapa aprovada sob C01.

## Inventário dos caminhos legados que bloqueiam ativação

Inspeção estática local de `functions/src`, regras, administração de tenants e scripts operacionais. Não é inventário de contas remotas, execução de exploit nem prova de exploração. Referências usam nomes de operações para permanecerem rastreáveis após mudanças de linha. Os riscos abaixo justificam manter o C02 desligado; nenhum desses caminhos foi removido nesta revisão.

| Caminho / evidência | Gravação ou alcance atual | Risco para a transição / tratamento proposto |
| --- | --- | --- |
| [index.ts](../../functions/src/index.ts), `bootstrapAdmin` | A inicialização usa transação e marcador privado. Reconhece o administrador ativo já estabelecido e impede recriação ou promoção de um perfil existente pela ação inicial. | A autorização legada da conta de bootstrap permanece. A recuperação administrativa e a transição dessa autorização continuam pendentes. |
| `runBootstrapTenantIsolation` / `bootstrapTenantIsolation` | Exige papel de plataforma persistido, preserva vínculos e perfis protegidos e atribui tenant histórico em páginas transacionais. A inicialização de gabinete e finanças preserva documentos existentes. | A operação histórica ainda pode parar entre páginas e continua exigindo conferência dos registros sem vínculo. A migração de perfis C02 e a transição de autorização têm contratos próprios. |
| `runProvisionTenantAdmin` / `provisionTenantAdmin` | Protege perfis C02 e superadmins, exige vínculo persistido para contas Auth existentes e revalida ator, gabinete, alvo e responsável na confirmação Firestore. | Auth continua anterior à transação. Conciliação durável e retirada da exceção do bootstrap dependem da transição administrativa. |
| `createStaff`, ramo padrão | Cria Auth após o preflight e confirma perfil/source/auditoria em transação que relê ator/tenant/source. Nega vínculo já tomado, perfil preexistente e snapshot de source alterado. Compensação é conservadora: não apaga Auth com resultado incerto. | Confirmação Firestore tem proteção de concorrência; criação/compensação Auth permanece externa e sem operação durável. Conciliação e protocolo de identidade ainda exigem contrato antes de ativação C02. |
| `createStaff`, `inviteLeaderAccess` | Confere source/owner, resolve Auth e confirma source/perfil/auditoria em transação com revalidação e updateTime. Conta existente só pode ser líder ativo da mesma source/tenant, sem política C02. | Não é convite C02 nem aceite autenticado. Conta Auth nova com confirmação falha permanece para conciliação, sem exclusão automática. Operação durável, falhas Auth e recuperação ainda pendentes. |
| `createStaff`, `adminUpdateLeader` | Preserva Auth primeiro e confirma source/perfil/auditoria em transação com revalidação de ator, tenant, owner original e updateTime. Preserva UID e bloqueia perfis C02 no commit. | Auth continua externo/anterior; falha posterior ou de provedor sinaliza resultado incerto, sem rollback ou recuperação durável. Validação de CPF continua anterior, sem nova garantia global de unicidade concorrente. |
| `createStaff`, `adminDeleteLeader` | Revalida ator/tenant/source/owner/fallback e pessoas em transação Firestore, filtra pelo tenant e usa fallback isolado. Bloqueia perfis C02 no snapshot transacional. | A etapa Firestore passou a ter checagem no commit; Auth continua posterior e separado, sem saga/recuperação durável. Outros writers e alterações posteriores ao commit continuam pendentes. |
| platform-admin-view.tsx + [firestore.rules](../../firestore.rules), `tenants` | Admin de plataforma cria/altera tenants diretamente, inclusive status/modo. Regra permite escrita de plataforma sem schema/revisão C02. | Autoridade depende inclusive da exceção por e-mail legada. Status é relido no novo serviço, mas alteração administrativa não tem o contrato de revisão/auditoria novo. Migrar essas ações para fronteira administrativa própria e restringir escrita direta em implantação coordenada; não editar a tela nesta fatia backend. |
| Regras `users`, `platformAdmin`, `tenantActive` | Escrita direta em `users` é negada; leitura própria persiste. Plataforma é derivada também de e-mail; estado operacional legado aceita status diferente de `paused` e possui bypass de plataforma. | Negação de escrita de usuário deve ser preservada. Entrada C01 e guard C02 não substituem revisão de leitores legados. Remover exceções de forma coordenada, com contas reconhecidas por papel persistido e testes por coleção/ação. |
| [seed-dev.mjs](../../scripts/seed-dev.mjs), [configure-demo-mandate.mjs](../../scripts/configure-demo-mandate.mjs), [firebase-prod-snapshot.mjs](../../scripts/firebase-prod-snapshot.mjs), importação | Seed substitui perfis locais; configuração altera tenant demo em transação; importação de snapshot escreve caminhos arbitrários do arquivo no emulador com projeto demo e guardas próprios. | Ferramentas de fixture não são migradores de produção nem evidência de política ativa. Após importação, não marcar guard pronto sem reconciliar fixtures/contagem/versão. Preservar bloqueios de ambiente e não executá-las contra HML/produção. |

Os demais consumidores encontrados de `users` em módulos de alertas, emendas, finanças, comunicação, música e mandato fazem leituras de autorização no escopo inspecionado; isso não comprova que a política deles já esteja unificada. Operações administrativas fora do repositório/Admin SDK continuam possíveis e não são cobertas por regras de cliente. A ativação depende também da disciplina operacional e de permissões administrativas do ambiente.

### Matriz de migração a decidir, sem inferência automática

| Estado legado | O que é reconhecido hoje | Decisão necessária antes de gerar política v1 |
| --- | --- | --- |
| `admin` + escopo completo | Acesso administrativo amplo no legado, sujeito a módulo/tenant. | Selecionar explicitamente gestor e perfis operacionais necessários. Não converter em todos os seis perfis nem em gestor apenas sem revisar eventual perda/ganho de direitos. |
| `admin` + `territory_agenda` | Papel admin com restrição territorial em alguns consumidores; writers antigos ainda podem ampliar acesso. | Determinar ações territoriais/agenda realmente exigidas e corrigir escalada indireta. Não promover a gestor/orçamento por causa do nome admin. |
| `leader` e vínculo de rede | Leitura/operação de árvore conforme `leaderId`/`rootLeaderId`. | Preservar limites de árvore no domínio correspondente; `articulacao_territorial` não deve ser atribuído automaticamente, pois o catálogo atual não expressa essa restrição de rede. |
| `territory_agenda` em qualquer papel | Escopo legado, não uma projeção de recepção. | Confirmar trabalho real do usuário; recepção exige projeção própria e não é migração implícita desse campo. |
| `platform_admin` persistido | Alcance explícito de entrada C01 sob os demais critérios. | Migrar administração global separadamente; não acrescentar grants locais automaticamente. Proteger último administrador global em contrato próprio. |
| Tenant ausente/inválido, perfil inativo ou conflito de identidade | Não autoriza novo acesso C01/C02. | Reconciliar titularidade/vínculo por processo aprovado. Não usar fallback histórico, aceite de convite ou importação para reativar/reassociar silenciosamente. |

Esta matriz é uma proposta de critérios de reconciliação, não um script, tabela de grants aprovada ou inventário de titulares. A revisão de negócio deve fechar o mapa por ação antes de gerar patches; dados pessoais não pertencem a este documento.

### Sequência proposta de transição e evidência de saída

1. Fechar decisões de autoridade de bootstrap/recuperação/delegação e aplicar o ADR 020 aceito pelo fluxo do repositório. Inventariar metadados de perfis/vínculos em ambiente autorizado e definir mapa por ação, sem habilitar contas.
2. Adaptar todos os writers listados para preservar vínculo único, validar source/owner/tenant antes de efeitos e negar delegação indevida. Escritas novas de estado/perfil devem manter revisão, contador e auditoria atomicamente. Não criar um gate que possa ser contornado pelo writer antigo.
3. Modelar efeitos Auth como passos idempotentes conciliáveis. Testar conta já existente, concorrência, timeout e falha entre Auth e Firestore; registrar estado incerto, sem presumir sucesso ou repetir efeito por novo UUID.
4. Validar em ambiente isolado a matriz inteira de leitura/escrita, inclusive regras diretas, filas e exportações. Para dados de rede e recepção, confirmar que a projeção e a restrição correspondente foram implementadas antes de conceder o perfil.
5. Somente após autorização específica, aplicar migração revisada em lotes com revisão esperada, conferência pré/pós, trilha de auditoria e plano de recuperação. Calcular gestores ativos e reconciliar todos os writers antes de qualquer guard `ready`. Divergência deve bloquear o lote, sem grant universal.
6. Publicar/ativar a fronteira somente em mudança coordenada autorizada, após confirmar consumidores compatíveis. Rollback deve desligar novas entradas e preservar recibos/auditoria; não restaurar automaticamente privilégios revogados ou sobrescrever alterações posteriores ao lote.

Testes ainda necessários antes da transição: source de outro tenant; owner de outro tenant; admin territorial tentando criar admin full; convite para conta de outro gabinete ou inativa; dois convites para a mesma conta; troca concorrente de ownership; remoção/inativação do último gestor pelo caminho legado; duas operações globais removendo o último superadmin; falha e timeout em cada fronteira Auth/Firestore; tenant pausado/onboarding nas leituras diretas; mutação direta de tenant sem revisão; migração parcial/repetida e rollback com revisão divergente. Esta lista é critério de aceite futuro, **não** testes executados ou aprovados nesta auditoria.

## Correção local da fronteira legada de equipe

[legacy-staff-access.ts](../../functions/src/legacy-staff-access.ts) aplica verificações mínimas nas quatro branches de `createStaff`, sem converter o endpoint legado em C02. A mudança permanece local até implantação autorizada. Não altera Firebase UID, papéis/grants, bootstrap, provisionamento global, regras ou dados existentes.

O ator continua exigindo login Firebase e perfil admin ativo. Agora precisa ter `tenantId` persistido válido e tenant `active`, mesmo sendo plataforma; ausência não usa tenant histórico e onboarding/pausa não permitem essa operação. Escopo desconhecido é negado. Perfil do ator com `policyVersion` ou `profileIds` não usa o writer legado. Escopo territorial não pode solicitar criação de admin full ou líder full; a criação territorial já existente permanece sujeita aos demais controles.

Sources selecionadas e seus proprietários são conferidos antes de efeitos no Auth/Firestore. Source ausente, sem tenant ou de outro tenant, owner ausente/inválido/estrangeiro, não dão acesso; a resposta de negação não identifica qual gabinete existe. Quando houver proprietário, seu perfil deve ser líder e apontar de volta para aquela source por `sourceId` e `leaderId`; pertencer ao mesmo tenant não autoriza alterar uma conta admin ou ligada a outra liderança. Owner marcado com política C02 é bloqueado antes de atualização/inativação legada, protegendo o contador/revisão da política contra esse caminho direto. O UID do proprietário é usado integralmente, sem truncamento após validação.

Criar acesso para source já vinculada agora retorna `already-exists`, sem substituir seu proprietário. No convite, uma conta Auth existente deve possuir perfil líder ativo, mesmo tenant e ambos `sourceId`/`leaderId` iguais à source selecionada; admin, conta inativa, perfil ausente, vínculo incompatível ou política C02 não são mesclados. Para conta Auth nova, source já vinculada impede a criação; para source sem dono, o perfil gravado recebe tenant explícito. O comportamento territorial do convite legado permanece; não é sistema de convites com token/aceite C02.

Na exclusão, somente pessoas com `sourceId` **e** tenant correspondentes são movidas. O fallback novo é `sources/{tenantId}--cadastros-auditados`, com `tenantId` e slug único do gabinete; fallback global antigo e documentos de outros tenants não são migrados. O caminho segue exigindo reautenticação recente. Sources/pessoas sem vínculo explícito não são adotadas automaticamente. A etapa Firestore usa a transação detalhada abaixo; os outros ramos conservam validações prévias.

Novas negações sanitizadas usam `details.reason`: `STAFF_SCOPE_FORBIDDEN` (`permission-denied`), `STAFF_TENANT_UNBOUND`, `STAFF_TENANT_UNAVAILABLE` e `STAFF_PROFILE_MANAGED` (`failed-precondition`). Validações/autenticação legadas continuam com seus códigos existentes; não mudam os motivos C01/C02. Esse endurecimento pode recusar cadastros incompletos antes aceitos por fallback: reconciliar explicitamente, sem reativar ou preencher vínculo remotamente nesta entrega.

Limite: as quatro branches tratadas de `createStaff` têm revalidação transacional na etapa Firestore, **não** uma transação conjunta com Auth. Atualização preserva Auth anterior à confirmação do banco; exclusão tem Auth posterior; criação/convite podem criar identidade antes do vínculo. Revogação, migração ou troca de vínculo que atravesse etapas externas, outros writers e validações prévias ainda precisam de protocolo de identidade/recuperação. Convite novo pode deixar Auth sem perfil se a confirmação falhar; compensação pode exigir conciliação. Esses limites e o mapa legado mantêm a ativação C02 bloqueada. A simples existência dos guards não torna seguro ativar grants ou migrar contas.

[legacy-staff-access.test.cjs](../../functions/test/legacy-staff-access.test.cjs) testa os guards com leitores em memória. [legacy-staff.integration.cjs](../../functions/test/legacy-staff.integration.cjs) executa `createStaff.run` com Firestore emulado, autenticação de requisição simulada e métodos Auth substituídos por fixtures. Cobre operação própria positiva, outro gabinete, owner estranho/gerido, ator inativo/perfil inadequado, tenant inativo/ausente, escalada territorial, source já vinculada, convite indevido e exclusão isolada; confirma UID integral. Não comprova Auth real, transporte implantado, índices remotos ou ausência de corridas. As partes dessa matriz já cobertas por esses testes deixam de ser apenas propostas; cenários concorrentes/globais/efeitos parciais acima permanecem pendentes. Comando em [Testes](../testing.md#isolamento-local-do-endpoint-legado-de-equipe).

### Exclusão legada — etapa Firestore transacional

[legacy-staff-delete.ts](../../functions/src/legacy-staff-delete.ts) implementa somente a etapa Firestore de `adminDeleteLeader`; não registra endpoint ou ativa política. A Callable conserva a exigência de login recente e chama o serviço com UID autenticado, tenant inicialmente resolvido e source selecionada. ID da source deve ter 1–128 caracteres ASCII alfanuméricos, `_` ou `-`; inválido retorna `invalid-argument/STAFF_INVALID_REQUEST`, sem abrir transação. O wrapper legado continua limitando sua entrada a 120 caracteres como antes.

Dentro da transação, o serviço relê ator, gabinete, source, proprietário, fallback e consulta de pessoas. Reaplica os guards de usuário/tenant ativos, perfil legado não gerido, vínculo e ownership reverso. Se o ator mudou de gabinete desde a autorização inicial, nega a operação, sem trocar o contexto silenciosamente. Todas as leituras precedem as escritas e integram a fronteira de conflitos do Firestore; a callback pode ser repetida pelo SDK, sem chamar Auth.

Consulta de pessoas usa source+tenant e `limit(451)`. Mais de 450 aborta com `resource-exhausted`, sem mover parcialmente registros. No commit único: cria/atualiza fallback autorizado, remaneja pessoas, inativa source, desvincula proprietário, inativa seu perfil quando existente e cria auditoria com tenant/UID autenticado/objeto/contagem/timestamp. O registro novo não copia nome ou contato para auditoria. ID da auditoria é estável entre tentativas da mesma transação; um erro não grava sucesso. Duas exclusões concorrentes da mesma liderança não confirmam dois commits: após uma concluir, a outra observa liderança inativa e retorna `not-found`. Isso não é recibo idempotente C02 nem autoriza repetir automaticamente a operação.

Só depois do commit, o wrapper tenta `Auth.updateUser(ownerUid,{disabled:true})`. Falha é sanitizada como `unavailable/STAFF_AUTH_PENDING`, com mensagem que informa exclusão registrada e desativação da conta pendente de conciliação. Perfil Firestore permanece inativo e auditoria permanece confirmada; o código não reverte esses dados ou restaura acesso. Não existe outbox/retry/consulta de etapa de Auth implementada aqui, nem garantia de recuperação durável dessa etapa. Uma nova tentativa de excluir a source já inativa não conclui a etapa Auth faltante; requer conciliação administrativa autorizada, sem reset de vínculo ou privilégios.

Testes no emulador cobrem mudanças de ator/tenant/source/marcador de política após o preflight e antes de iniciar a transação, duas exclusões concorrentes, limite de 451 pessoas sem gravação parcial e falha Auth simulada após commit sem erro bruto. Não são testes de migração remota ou falha Auth real. A transação protege as leituras/gravações participantes; não impede writers não coordenados de reativar/revincular depois do commit, novos cadastros posteriores ou a janela de efeito externo no Auth. Bootstrap e writers diretos permanecem fora dessa proteção; criação, convite e atualização têm confirmações transacionais próprias, mantendo limites que bloqueiam a ativação C02.

### Criação legada — confirmação transacional do vínculo

O ramo padrão de `createStaff` em [index.ts](../../functions/src/index.ts) conserva validação inicial, geração da identidade Firebase e DTO legado `{uid,leaderId,sourceId}`. Não implementa convite C02, muda senha de conta existente ou escolhe UID pelo payload. A transação Firestore ocorre **depois** de `Auth.createUser`, sem repetir a criação Auth quando a callback do banco for reexecutada.

No commit, relê perfil do ator, tenant ativo e gabinete esperado, inclusive escopo/ausência de política C02. Mudança de tenant desde o preflight ou escopo territorial tentando conceder full nega a confirmação. O documento `users/{novoUid}` deve estar ausente: é criado com precondição, nunca mesclado sobre perfil existente. Source nova e auditoria também usam criação com precondição; suas referências são estáveis entre tentativas da transação.

Para liderança existente, relê source e owner, exige mesmo tenant, tipo líder, não inativa e sem vínculo ocupado. `source.updateTime` precisa corresponder ao snapshot obtido no preflight, pois telefone/CPF/dados de comunidade podem ter sido derivados dele. Mudança concorrente não é silenciosamente sobrescrita: `aborted/STAFF_REVISION_CONFLICT` pede recarga do cadastro. Liderança inativada depois do preflight retorna `failed-precondition/STAFF_SOURCE_UNAVAILABLE`; vínculo já ocupado retorna `already-exists`. Esses motivos são específicos do endpoint legado, sem mudar C01/C02.

Só então grava source/perfil/auditoria em um commit, com tenant e UID autenticado nos metadados. Duas criações concorrentes para a mesma liderança não confirmam dois vínculos: a perdedora encontra o vínculo ocupado após resolução do conflito. Perfil legado resultante continua com os mesmos papéis/escopos, sem campos/grants C02. Cadastro de nova source conserva o próprio tenant e não sobrescreve um documento existente.

A compensação foi restringida pelo controle de resultado incerto abaixo: não apaga Auth para erro desconhecido de infraestrutura/commit, nem quando a observação encontra perfil ou claim da source sob o novo UID. Esse comportamento **não** é saga ou garantia de rollback. Não há registro durável da etapa, consulta de resultado, reserva prévia da identidade ou autorização para executar essa recuperação remotamente. Não reativar/reassociar contas ou repetir criação automaticamente para contornar falhas. A conciliação desses casos permanece bloqueadora da migração/ativação.

Os testes com Auth simulado cobrem criação própria com source existente/nova, disputa concorrente de vínculo com compensação da perdedora, mudanças de ator/tenant/source/estado/política após Auth, alteração do snapshot e proteção de perfil Firestore já existente. Não provam comportamento de provedor Auth real ou resultado incerto de commit. A atualização de liderança que modifica e-mail de login mantém sua ordem legada; redefinir sua relação com o perfil exige contrato de identidade/recuperação revisado antes de trocar etapas.

### Compensação de criação — controle de resultado incerto

Após erro na confirmação Firestore, a limpeza automática só é candidata se a exceção for `HttpsError` de validação conhecida do ramo (`permission-denied`, `failed-precondition`, `already-exists`, `aborted`, `invalid-argument` ou `not-found`). Erros de infraestrutura/commit ou outros códigos não provam rejeição: retornam `unavailable/STAFF_CREATE_OUTCOME_UNCERTAIN` sem chamar `Auth.deleteUser`.

Mesmo na rejeição conhecida, o wrapper faz uma transação somente de leitura sobre `users/{novoUid}` e a source da operação. A conta não é apagada se houver perfil sob aquele UID ou se a source o registrar como proprietário, independentemente de tenant ou formato desses dados. Falha de leitura também impede limpeza. O resultado nesses casos é `STAFF_CREATE_OUTCOME_UNCERTAIN`, com mensagem sanitizada de conciliação antes de nova tentativa; não revela os dados encontrados nem declara sucesso/falha definitiva.

Somente quando o perfil está ausente **e** a source não aponta para o UID, o wrapper tenta limpar a conta recém-criada. Limpeza confirmada ou resposta Auth `auth/user-not-found` permite propagar a rejeição original de validação. Outro erro de exclusão é sanitizado em `unavailable/STAFF_AUTH_CLEANUP_PENDING`; o erro bruto não é exposto nem a falha de compensação é omitida.

Essa observação reduz o risco de apagar uma conta cuja gravação já foi confirmada, inclusive quando um erro foi retornado depois do commit. Não forma uma transação conjunta com Auth: outro writer ainda pode adotar o UID após a leitura, e não existe reserva durável para impedir isso. Pode permanecer conta Auth sem perfil em um resultado incerto; isso não concede vínculo ou grants de aplicação. Conciliação administrativa continua necessária, sem reenvio automático ou nova política de recuperação. Os motivos não alteram C01 ou a semântica dos recibos C02.

Testes injetam erro de infraestrutura antes/depois do commit emulado, claim de source sem perfil, falha da observação, perfil preexistente e falha/ausência de conta na limpeza Auth simulada. Confirmam que a conta não é apagada nos casos incertos, que dados confirmados são preservados e que erros são sanitizados. Injeção de falha e provedor simulado não comprovam falha real do Firestore/Auth ou recuperação em produção.

### Convite legado — confirmação transacional

`inviteLeaderAccess` conserva o DTO `{uid,email,sourceId}`, o Firebase Auth e a natureza administrativa do fluxo legado. Não é convite C02 com token, aceite, expiração ou entrega de mensagem; não habilita cadastro público ou perfis granulares. A flag que distingue identidade Auth nova de existente é interna e deriva somente do resultado do SDK, nunca do payload.

Após resolver Auth e validar o alvo inicialmente, a transação relê ator, tenant ativo e mesmo gabinete do preflight. Relê source/owner, exige liderança não inativa, ownership reverso autorizado e ausência de perfis C02. Outro proprietário impede tomada de vínculo. O updateTime da source precisa corresponder ao preflight para não copiar nome/telefone de uma posição superada; alteração retorna `aborted/STAFF_REVISION_CONFLICT` quando não houve criação Auth nova. Estado da liderança indisponível usa `STAFF_SOURCE_UNAVAILABLE`.

Conta Auth existente tem seu perfil relido na transação e deve continuar líder ativo, no mesmo tenant e com sourceId/leaderId correspondentes, sem política C02. Conta Auth recém-criada exige perfil ausente e usa precondição de criação, sem mescla sobre perfil anterior. Confirma source/perfil/auditoria no mesmo commit, com IDs estáveis nas tentativas do SDK. Os novos registros de auditoria contêm metadados de ação/UID/tenant/source/escopo/timestamp, sem e-mail, nome ou telefone.

Convites concorrentes não podem substituir o proprietário confirmado por outra conta. Para conta existente, uma mudança da source desde o preflight produz conflito de versão; não se declara duas confirmações com base no mesmo snapshot. Isso não é deduplicação por operationId nem recibo C02: reinvitação explícita posterior a uma nova leitura mantém a semântica legada e pode gerar outra auditoria.

Se Auth **novo** já foi criado e a confirmação transacional falha, retorna `unavailable/STAFF_INVITE_OUTCOME_UNCERTAIN` sem apagar a conta ou afirmar ausência de efeito. Para Auth existente, rejeições de validação tipadas são preservadas; falhas desconhecidas de armazenamento/commit também viram esse motivo sanitizado. Perfil/source já confirmados são preservados. Não há compensação automática, outbox, consulta de operação ou recuperação durável nessa branch. Conta nova sem perfil pode permanecer para conciliação; timeout/falha do próprio Auth antes de retornar UID continua fora desse protocolo e exige contrato de identidade. Não reenviar automaticamente o convite nem reassociar conta para contornar erro.

Testes com banco emulado e Auth simulado cobrem conta nova confirmada ou com ator revogado após criação, revalidação de ator/tenant/source/alvo/política depois do preflight, dois convites existentes concorrentes, dois novos concorrentes e erro de transporte antes/depois do commit. Comprovam no escopo emulado que há um único vínculo vencedor, que a conta perdedora não é apagada e que erro bruto/e-mail de auditoria não são expostos. Não são testes de entrega/aceite, Auth real, migração ou recuperação em produção. As janelas externas e demais writers continuam bloqueando a ativação C02.

### Atualização legada — confirmação transacional

`adminUpdateLeader` preserva entrada, campos editáveis, UID Firebase, DTO `{ok:true}` e ordem Auth → Firestore do legado. Não muda provedor ou cria fluxo de alteração de identidade. As validações/normalização de nome, telefone, CPF, e-mail e comunidade permanecem anteriores; em particular, a checagem global de CPF não ganhou garantia de unicidade concorrente nesta fatia.

Após validar o preflight e, quando houver proprietário, tentar a atualização Auth, a etapa Firestore relê ator/tenant/source/proprietário em transação. Exige o mesmo gabinete resolvido inicialmente, perfil legado autorizado e ownership reverso. Exige **o mesmo UID de proprietário** do preflight, sem redirecionar a alteração para outro usuário que tenha assumido a source. O updateTime também deve coincidir; mudança não é sobrescrita silenciosamente. Perfis marcados com C02 são recusados na leitura transacional, sem alterar sua revisão/grants.

Todos os reads antecedem o commit único de source, perfil do proprietário quando existente e auditoria. Dados de status, tenant, papel e ownership não são editados pelo patch; preserva o UID integral. Auditoria nova inclui tenant e UID autenticado, sem nome/e-mail/telefone. Sua referência permanece estável nos retries do banco, que não repetem o Auth. Duas atualizações sem Auth baseadas na mesma source observada não confirmam ambas: uma vence e a outra retorna `aborted/STAFF_REVISION_CONFLICT`.

O controle usa o snapshot obtido pelo servidor nesta chamada, não uma revisão enviada pela tela. Não detecta por si só formulário que já estava desatualizado antes do preflight; introduzir revisão de edição na interface exige contrato compatível próprio. O `expectedRevision` de atribuição C02 não foi transportado silenciosamente para esse DTO legado.

Sem proprietário/efeito Auth, rejeição de validação conhecida retorna o motivo específico (`STAFF_SCOPE_FORBIDDEN`, `STAFF_TENANT_UNAVAILABLE`, `STAFF_PROFILE_MANAGED`, `STAFF_SOURCE_UNAVAILABLE` ou `STAFF_REVISION_CONFLICT`, conforme o caso). Erro desconhecido do banco vira `unavailable/STAFF_UPDATE_OUTCOME_UNCERTAIN`, pois o commit pode ter acontecido.

Com proprietário, Auth é tentado **antes** do banco como no legado. Erro do provedor é sanitizado no mesmo motivo incerto, sem iniciar o commit Firestore. Se o Auth responder e a confirmação Firestore falhar por validação, revogação, mudança de ownership ou transporte, também retorna `STAFF_UPDATE_OUTCOME_UNCERTAIN`: a etapa externa já pode ter alterado a identidade. O código não desfaz dados confirmados, não restaura email antigo, não apaga conta e não troca o alvo. Uma recusa no commit não prova que o Auth permaneceu intacto; requer conciliação administrativa sem reenvio automático.

Isso fecha a validação do commit Firestore, **não** a janela anterior do Auth ou um protocolo durável de mudança de email. Não existe reserva de identidade, outbox, status durável de etapas ou recuperação automática; alterar a ordem ou as garantias externas exige contrato próprio revisado. Bootstrap, regras diretas e conciliação durável do provisionamento continuam pendentes antes de ativar C02.

Testes simulam alteração própria sem Auth, revalidação após preflight, duas atualizações concorrentes, UID/ordem legada com email, falha Auth antes do commit, mudanças de ator/tenant/source/owner/política depois da chamada Auth e erro de transporte antes/depois do commit. Confirmam recusa de retarget/overwrite no banco e sanitização no escopo emulado. Não são testes de mudança real de email, entrega, provedor Auth ou recuperação em produção.

## Provisionamento legado de administrador

`provisionTenantAdmin` e a ação correspondente em `bootstrapAdmin` usam o mesmo serviço. A autorização continua baseada no perfil ativo com papel de plataforma ou na exceção legada da conta de bootstrap. A retirada dessa exceção faz parte da transição de identidade. A ação mantém o DTO de sucesso `{ok:true,uid,email,created}` e preserva o status do gabinete durante o provisionamento, inclusive em onboarding.

Se o e-mail já pertence a uma conta Firebase, o perfil existente precisa ter vínculo explícito com o gabinete solicitado. Conta sem perfil, sem vínculo ou de outro gabinete requer conferência administrativa e recebe `failed-precondition/PROVISION_TARGET_NOT_BOUND`. Perfil marcado por `policyVersion` ou `profileIds`, perfil global e alteração do próprio operador são recusados com `failed-precondition/PROVISION_PROFILE_PROTECTED`. Um responsável do gabinete já marcado com política C02 ou papel global também impede a substituição. As validações iniciais acontecem antes da criação ou da redefinição de credenciais.

Após o Auth, uma transação revalida a autoridade do operador, a versão do gabinete, o responsável anterior e a versão do perfil de destino. Para conta nova, exige que o perfil continue ausente. Perfil, responsável do gabinete e auditoria são confirmados juntos. A auditoria registra ação, tenant e UIDs, sem copiar e-mail ou senha. As retentativas do SDK executam apenas a etapa Firestore.

Uma falha ao consultar Auth retorna `PROVISION_LOOKUP_UNAVAILABLE`. Falha incerta durante a mutação Auth ou a confirmação do banco retorna `unavailable/PROVISION_OUTCOME_UNCERTAIN`, com orientação para conciliar antes de repetir. A etapa Auth pode já ter redefinido senha ou reativado conta durante um conflito, inclusive em duas solicitações para o mesmo UID. Em criação concorrente para o mesmo gabinete, apenas um vínculo é confirmado a partir da versão observada. Uma conta Auth criada pela solicitação perdedora pode exigir conciliação administrativa. A recuperação permanece manual e depende da revisão do protocolo de identidade.

## Inicialização legada da plataforma

A ação inicial de `bootstrapAdmin` usa o serviço em [legacy-platform-bootstrap.ts](../../functions/src/legacy-platform-bootstrap.ts). A autorização legada fica na Callable antes de chamar o serviço. Os despachos de pesquisa, estratégia, isolamento histórico e provisionamento continuam usando seus próprios handlers.

O bootstrap legado pela Callable cria o primeiro perfil somente quando a coleção de usuários está vazia; a conta de origem continua fixa no wrapper e uma conta existente válida pode apenas registrar sua origem sem alterar perfil. O bootstrap operacional por CLI, documentado em [Operação](../operations.md#bootstrap-do-primeiro-superadmin), aceita usuários comuns existentes se não houver marcador nem perfil `platform_admin`; não promove perfil Firestore preexistente nem redefine senha Auth existente. Reserva, perfil e conclusão usam transações e o marcador privado `platformBootstrap/initialAdmin`, contendo UID, hash do e-mail, estado, timestamps e origem, nunca senha. O perfil inicial fica ativo, `role='admin'`, `platformRole='platform_admin'`, `accessScope='full'` e sem `tenantId`, permitindo a entrada no Console global sem escolher gabinete. As regras Firestore negam leitura e escrita do marcador pelo cliente; ele não concede papel por si só nem fornece credencial.

Quando já existe um perfil ativo com papel administrativo, papel global e escopo completo, a Callable legada registra sua origem uma única vez e preserva todos os campos do usuário. A ausência de escopo conserva o comportamento legado de escopo completo. Repetições para o UID reconhecido retornam `{ok:true}` sem gravação adicional. O CLI retorna sem mudanças quando reconhece seu próprio marcador ativo; uma reserva `provisioning` da mesma identidade pode ser retomada sem atualizar senha ou sobrescrever outro perfil.

Um UID diferente do registrado ou uma base já ocupada por outro perfil recebe `failed-precondition/BOOTSTRAP_ALREADY_INITIALIZED`. Perfil existente inativo, fora do papel e escopo esperados, ou removido depois do registro recebe `failed-precondition/BOOTSTRAP_PROFILE_REQUIRES_REVIEW`. A ação inicial depende de revisão administrativa nesses casos. O marcador é criado na primeira execução válida desta versão e protege a partir desse registro. A recuperação da conta inicial, a retirada da exceção legada e a migração histórica mantêm seus próprios limites.

## Migração histórica de isolamento

A ação `migrateUlissis` de `bootstrapAdmin` e a Callable `bootstrapTenantIsolation` usam o mesmo serviço. Além da condição legada da conta de bootstrap, o serviço exige perfil ativo, papel administrativo, papel de plataforma persistido e escopo completo. A ausência de escopo segue a interpretação legada. O papel de plataforma precisa existir antes da execução. O tenant histórico e as coleções continuam definidos no servidor.

Na inicialização, a transação cria o tenant somente se estiver ausente. A configuração financeira histórica é copiada somente quando a origem admite o vínculo histórico e o destino está ausente. Tenant existente, inclusive pausado, e configuração de destino existente são preservados.

O serviço consulta páginas de até cem documentos em ordem de ID e confirma cada página em sua própria transação. A autorização do operador e a existência do tenant são verificadas antes de cada página. Vínculos de texto não vazio são preservados e entram em `alreadyTagged`. Valores ambíguos e perfis sem vínculo com papel global ou marcadores de política C02 são preservados e entram em `skipped`. A atribuição histórica vale para valores ausentes, nulos ou vazios, com as exceções de perfis descritas. Esse critério mantém a seleção histórica e depende da conferência operacional da proveniência dos registros.

A resposta preserva `{ok,tenantId,updated,alreadyTagged}` e acrescenta `skipped`. Uma repetição volta a percorrer as coleções e mantém as gravações anteriores. Se houver mudanças, a execução concluída gera uma auditoria de resumo. Falha entre páginas ou na confirmação do resumo retorna `unavailable/LEGACY_ISOLATION_INCOMPLETE`. Páginas anteriores podem estar aplicadas, inclusive quando não há auditoria final. A operação não fornece snapshot global ou cursor persistido. Novos documentos com IDs anteriores ao cursor podem ficar para uma execução posterior. A migração C02 e a autorização para executar a migração histórica fora do emulador continuam separadas.

## Listagem e catálogo oficial da plataforma

[mandato-platform.ts](../../functions/src/mandato-platform.ts) implementa as projeções `listTenants` e `listIdentityCatalog`. Ambas estão ligadas à Callable `mandatoPlatform`, protegida por Firebase Auth, autorização de plataforma e pelo gate `MANDATO_PLATFORM_ENABLED`, desligado por padrão; essa Callable não exige App Check conforme o [ADR 022](../adr/ADR-022-app-check-plataforma.md). `listTenants` exige chave de cursor de pelo menos 32 bytes; as duas ações consultam o perfil de plataforma do UID autenticado.

A transação relê o perfil pelo UID autenticado em cada página. Exige perfil ativo com `role=admin`, `platformRole=platform_admin` e escopo `full` ou ausente pela compatibilidade C01. O alcance é administrativo e inclui gabinetes em `active`, `onboarding` e `paused`, independentemente do vínculo do operador. Os documentos com status ausente ou desconhecido ficam fora da lista. A entrada operacional pelo C01 mantém sua validação própria.

O filtro `status` é opcional. `pageSize` aceita de 1 a 50 itens e tem padrão 20. Como exceção à ordem padrão de listas do C02, a ordem desta consulta usa o ID do documento, estável também para cadastros legados sem data. A projeção devolve ID, nome de exibição, status e revisão. O nome usa a marca cadastrada, depois o nome do gabinete e depois o ID. Revisão ausente ou inválida vira `null` e exige reconciliação antes de servir como versão de escrita. A consulta Firestore projeta apenas os campos necessários para a resposta.

O cursor é assinado e vinculado à ação, ao operador e ao filtro. Sua âncora precisa existir e continuar compatível com o filtro. Cursor inválido retorna `INVALID_REQUEST`. A última página devolve `nextCursor:null`. Cada página reflete o banco no momento da leitura. Numa alteração de estado entre páginas, o console pode precisar reiniciar a consulta. A chave e o cursor não definem permissões.


## Console Superadmin integrado à rota

A tela C02 do Stitch está conectada à rota real `/administracao-plataforma` e substitui o shell legado para contas de plataforma. O login C01 foi aprovado no handoff frontend (`../../work/mandato-prime/frontend-handoff.md`, pendente de consolidação no Git); a tela valida o papel de plataforma persistido antes de usar a fonte Firebase. O adapter mandato-platform-console-source.ts consome a Callable `mandatoPlatform`, que exige Firebase Auth e autorização persistida no backend, mas não App Check conforme o [ADR 022](../adr/ADR-022-app-check-plataforma.md); `MANDATO_PLATFORM_ENABLED` inicia desligada por padrão. A listagem e as mutações usam os serviços [plataforma](../../functions/src/mandato-platform.ts) e [ativação](../../functions/src/mandato-activation.ts), sem fixtures de sucesso. O catálogo oficial usa a mesma fonte backend que valida a identidade ao criar um gabinete.

| Ação v1 | Entrada além de versão e ação | Resposta e estado de interface |
| --- | --- | --- |
| `listIdentityCatalog` | `source:'camara'|'senado'` | Catálogo oficial reduzido a ID, nome, UF e partido; exige operador de plataforma autenticado. |
| `listTenants` | `status?`, `pageSize?`, `cursor?` | Carregamento, lista vazia, lista paginada, erro e recomeço após cursor inválido. Cadastrados legados podem ter revisão nula. Lista estados onboarding, ativo, pausado e cancelado. |
| `setTenantStatus` | `operationId`, `tenantId`, `status`, `expectedRevision` | Pausar/reativar ou confirmar cancelamento; atualização de status e auditoria transacionais. |
| `getTenantActivation` | `tenantId` | Detalhe com convite atual ou ausência. Estados `pending`, `expired`, `accepted` e `revoked`. |
| `createActivation` | `operationId`, `identity:{source,id}`, `recipient`, `expiresInHours?` | Seleção de Câmara ou Senado por catálogo oficial, confirmação e estado de gabinete em onboarding. A primeira resposta pode conter `token`. |
| `reissueActivation` | `invitationId`, `expectedRevision`, `operationId`, `expiresInHours?` | Confirma uma substituição do convite para o mesmo destinatário. A primeira resposta pode conter `token`. |
| `revokeInvitation` | `invitationId`, `expectedRevision`, `operationId` | Confirma revogação do convite pendente. |
| `inspectOperation` | `operationId` próprio | Indica operação desconhecida ou recibo concluído com `invitationState`. O console usa essa consulta antes de repetir uma operação de resultado incerto. |

A confirmação de mutação usa `{version,operationId,status,resourceId,revision}`. Criação e reemissão incluem `invitationId` e `expiresAt`. O token aparece somente na confirmação inicial e pode ser apresentado em ação explícita de cópia. A rota de design do link é `/ativar-mandato#convite=<token>`. A rota de aceite é uma superfície separada. O token fica em memória durante a apresentação e sai ao fechar o resultado. A interface nunca o inclui em persistência do navegador, telemetria ou logs. A consulta de detalhes permite retomar gerenciamento após recarga.

Os estados para erro incluem sessão ausente, permissão negada, identidade oficial indisponível, identidade já vinculada, revisão obsoleta, convite indisponível e falha de dependência. `IDEMPOTENCY_CONFLICT` pede revisão do que foi enviado. `REVISION_CONFLICT` pede recarga dos detalhes. Após `DEPENDENCY_UNAVAILABLE`, a interface mantém o ID da operação para consultar o resultado. Em revisão visual, os modos claro e escuro devem ser apresentados antes de avançar para outra tela. Entrega por e-mail, aceite público e liberação de operação em ambiente real têm etapas próprias.

### Ativação, onboarding e estado de equipe no backend local

A criação usa o resolver oficial injetado e reserva fonte/identidade numa transação. O convite guarda hash do token e HMAC do destinatário. Cada mutação registra um recibo limitado ao DTO e auditoria sem e-mail, senha ou token. A reemissão revoga o convite anterior para o mesmo destinatário. O aceite exige sessão Firebase com e-mail verificado e reserva o vínculo de onboarding por UID. A coleção privada `mandatoActivation` guarda convites, vínculos e operações. A aceitação não provisiona Auth ou perfil operacional.

O [serviço de onboarding](../../functions/src/mandato-onboarding.ts) lê identidade oficial, exercício, preferência de integração e prontidão do gestor. `save` admite `step:'exercise',data:{baseYear}` ou `step:'integration',data:{sourceMode}`, com revisão e idempotência. O responsável deriva o gabinete do vínculo aceito. Só plataforma explícita pode enviar `tenantId`. `complete` exige gestor C02 ativo no gabinete e guard reconciliado pronto. O fluxo público pode completar sem A1. Perfil inicial, transporte, aceite público com proteção de abuso e migração ainda exigem a etapa operacional correspondente.

`setMemberActive` usa UID-alvo, booleano `active`, `operationId` e `expectedRevision`. Alteração, revisão, contador, recibo e auditoria são atômicos. A autodesativação é permitida somente ao administrador vinculado ao acordo C10 com `plan_administrator`, se outro gestor ativo permanecer; depois da operação, ele perde acesso operacional. Um administrador global diferente continua protegido. Reativar exige os grants que seriam restaurados. A inativação respeita a contagem de gestores. O recibo pode ser consultado pelo próprio operador autorizado mesmo quando o alvo está inativo. Essa ação altera o estado persistido de aplicação e conserva o Firebase Auth.

## C02 v2 — perfis personalizados e navegação

### Modelo e autorização

A composição do perfil é livre por gabinete. Um perfil personalizado tem ID opaco estável, nome escolhido pelo gestor, estado `active|archived`, `revision` e lista explícita de ações registradas. O nome tem de 1 a 80 caracteres após trim, sem caracteres de controle, e é único entre perfis ativos do gabinete, com comparação em NFC e sem distinção de caixa. ID e nome do perfil são conceitos distintos. O vínculo do assessor continua único e a política efetiva é a união das ações dos perfis ativos atribuídos naquele gabinete, sujeita a escopos e condições do recurso. Nome, posição na matriz e área do menu servem para apresentação.

O catálogo de **ações** é versionado e mantido pelo produto. Cada ação traz ID estável, área, recurso, rótulo e disponibilidade, com um handler/regra que reconheça seu significado. Perfis personalizados podem agrupar ações delegáveis de áreas diferentes. O catálogo não aceita ações inventadas, curingas ou privilégios de plataforma. Os perfis fixos v1 continuam representados como perfis de sistema, com ações e IDs preservados na transição. O titular inicial precisa receber ações explicitamente por provisionamento autorizado; o nome “gestor” não fornece atribuição implícita.

As ações novas `gabinete.perfis.read`, `gabinete.perfis.create`, `gabinete.perfis.update` e `gabinete.perfis.archive` controlam leitura e organização dos perfis. A atribuição continua sob `gabinete.perfis.assign`. Criar, editar, arquivar e atribuir verificam a ação administrativa correspondente. Delegar exige que o ator possua cada ação delegada e que o catálogo permita a delegação para o gabinete; o administrador C10 vinculado ao acordo e portador de `plan_administrator` pode delegar ações constantes do plano vigente e da lista delegável, conforme [ADR 057](../adr/ADR-057-delegacao-administrador-plano.md). Editar ou arquivar exige poder delegar todas as ações do perfil atual; editar exige também poder delegar o conjunto resultante. Atribuição valida os perfis adicionados e removidos, de modo que um gestor só altere o conjunto sob sua autoridade. Ações de plataforma ficam fora desse envelope.

O servidor rejeita alteração das próprias atribuições e mudanças operacionais em um perfil atualmente atribuído ao ator, exceto quando o ator é o administrador vinculado ao acordo C10 com `plan_administrator`. O `gestor_gabinete` pode editar perfis de sistema, mas não a própria atribuição, respeitando teto do plano, delegabilidade e revisão. É permitido arquivar perfis de sistema quando não houver membros ativos ou convites pendentes válidos, exceto o perfil gestor do gabinete, que permanece protegido. A transação preserva pelo menos um gestor de sistema ativo e o vínculo único. Perfil com membros ativos **ou convites pendentes válidos** exige desalocação prévia para arquivar. A edição de ações tem efeito sobre todos os membros que usam o perfil e precisa revalidar a revisão. Convites vinculam IDs de perfil e respectivas revisões. O aceite revalida existência, estado, revisão e autoridade do emissor; divergência exige reemissão autorizada. Nenhuma operação opera sobre perfis de outro gabinete.

### Operações e respostas v2

Mantém a Callable de domínio prevista para equipe com envelope `{version:2,action:...}`. Nome lógico `mandatoTeam`. A tabela define o contrato implementado localmente sob o gate e as condições da seção de backend v2. Pode ser consumido em fixture explícita. O mesmo nome e versão exigem implementação disponível no ambiente antes de conectar a operação real.

| Ação | Entrada específica | Resposta e autorização |
| --- | --- | --- |
| `listPermissionCatalog` | `cursor?,pageSize?` | `{version:2,policyRevision,items:[{id,areaId,resource,label,delegable}],nextCursor}`. Requer `gabinete.perfis.read`; `delegable` é calculado para o ator. |
| `listProfiles` | `status?,cursor?,pageSize?` | `{version:2,policyRevision,items:ProfileSummary[],nextCursor}`. Requer `gabinete.perfis.read`. |
| `getProfile` | `profileId` | `{version:2,policyRevision,profile:Profile}`. Requer `gabinete.perfis.read`. |
| `createProfile` | `name,permissionIds,operationId,expectedPolicyRevision` | Recibo versionado. Requer `gabinete.perfis.create` e delegação de todas as ações solicitadas. |
| `updateProfile` | `profileId,name,permissionIds,expectedRevision,expectedPolicyRevision,operationId` | Recibo versionado. Requer `gabinete.perfis.update` e validação do perfil atual e do resultante. |
| `archiveProfile` | `profileId,expectedRevision,expectedPolicyRevision,operationId` | Recibo versionado. Requer `gabinete.perfis.archive`, delegação sobre as ações do perfil, ausência de uso ativo e convites pendentes válidos. O perfil gestor do gabinete permanece protegido. |
| `listAssignableProfiles` | `cursor?,pageSize?` | `{version:2,policyRevision,items:ProfileSummary[],nextCursor}`. Requer `gabinete.perfis.assign` e retorna apenas perfis ativos atribuíveis. |
| `listMembers` | `active?,cursor?,pageSize?` | `{version:2,policyRevision,items:TeamMemberSummaryV2[],nextCursor}`. Requer `gabinete.equipe.read`. |
| `getMember` | `uid` | `{version:2,policyRevision,member:TeamMemberSummaryV2}`. Requer `gabinete.equipe.read`. |
| `assignProfiles` | `uid,profileIds,expectedRevision,expectedPolicyRevision,operationId` | Recibo versionado. Requer `gabinete.perfis.assign`; aplica substituição atômica da lista de um membro v2 ativo sob as validações da seção anterior. |
| `inspectOperation` | `operationId` | Recibo histórico próprio ou `{version:2,operationId,status:'unknown'}`. Revalida a autorização da operação original. |
| `getNavigationContext` | Apenas envelope; gabinete resolvido no servidor | Projeção do próprio assessor. Exige sessão, vínculo e gabinete ativo com política v2 pronta, mesmo que a lista de destinos fique vazia. |

Em `/gestao-acessos`, a aba Membros consulta em paralelo a equipe e os nomes dos perfis quando o operador pode lê-los. Cada filtro mantém suas próprias páginas no cache da sessão autorizada. Ao retornar, a tela exibe os dados disponíveis enquanto revalida a lista. Os diálogos de atribuição e convite consultam os perfis delegáveis ao abrir. Os diálogos de permissões consultam o catálogo sob demanda. Alterações de equipe e perfis invalidam as consultas afetadas.

`ProfileSummary = {id,name,kind:'system'|'custom',status,revision}`. `Profile` inclui `permissionIds`. `permissionIds` contém IDs distintos do catálogo reconhecido, ordenados canonicamente pelo servidor; lista vazia é válida para um perfil sem capacidades. O DTO de mutação concluída usa `{version:2,operationId,status:'completed',resourceId,revision,policyRevision}`. As listas mantêm os limites do envelope v1, com ordenação por ID e cursor vinculado à consulta, ao ator e ao tenant. O cliente envia revisão em todas as mutações aplicáveis e nunca envia `tenantId` ou grants efetivos como autoridade.

O catálogo do gabinete e cada membro têm revisões próprias. Mudança de perfil ou atribuição atualiza, na mesma transação, a revisão do recurso e a geração de autorização do gabinete, junto de recibo e auditoria minimizada. Convites e mudanças de estado que afetem autorização também devem invalidar essa geração. Operações antigas não podem acessar a nova política por caminho legado. A habilitação v2 é por gabinete, precedida de migração explícita e verificação de todos os consumidores relevantes. Evitar duplicação de efeito com a mesma operação em resultados incertos. A transição preserva v1 em gabinetes fora da migração e bloqueia writers v1 incompatíveis no gabinete migrado. Detalhamento de armazenamento e implantação segue ADR 020.

Erros usam `details.reason` e mensagens sanitizadas. Reutilizar `ACTION_FORBIDDEN`, `AUTH_REQUIRED`, `TENANT_UNAVAILABLE`, `POLICY_UNAVAILABLE`, `SELF_ESCALATION`, `LAST_MANAGER`, `REVISION_CONFLICT` e `IDEMPOTENCY_CONFLICT`. `UNKNOWN_PERMISSION` acompanha `invalid-argument`. `PROFILE_NAME_CONFLICT` acompanha `already-exists`. `PROFILE_IN_USE` e `PROFILE_PROTECTED` acompanham `failed-precondition`. Perfil de outro gabinete e perfil ausente recebem a mesma resposta de ausência na visão autorizada. Uma revisão obsoleta bloqueia a escrita e pede releitura antes de reenviar.

### Leitura e seleção de membros v2

`TeamMemberSummaryV2 = {uid:string,displayName:string,active:boolean,profileIds:string[],revision:number}`. A projeção limita o nome de exibição a 160 caracteres e mantém contatos, papéis legados, grants efetivos do alvo e metadados privados fora da resposta. `profileIds` são IDs opacos, distintos, ordenados pelo servidor e pertencentes ao mesmo gabinete. Um membro inativo pode conservar referência a perfil arquivado no histórico. Essa referência não habilita atribuição. `revision` identifica o estado do membro. `policyRevision`, no envelope, identifica a geração de autorização do gabinete no instante da leitura.

`active:true` filtra ativos, `active:false` filtra inativos e omitir inclui ambos. Ordenação por UID, `pageSize` padrão de 20 e máximo de 50, `nextCursor:null` encerra a lista. O cursor é opaco e assinado pelo servidor, ligado à versão, ação, ator, gabinete, filtro e geração da política. A leitura revalida ator ativo, vínculo único, tenant ativo, política v2 pronta e `gabinete.equipe.read` a cada chamada. Cursor incompatível retorna `invalid-argument/INVALID_REQUEST`. Se a geração mudou, retorna `aborted/REVISION_CONFLICT`. Em ambos os casos, o consumidor recomeça pela primeira página. A lista omite membros fora da v2. Metadados incoerentes em um membro selecionado pela consulta retornam `failed-precondition/POLICY_UNAVAILABLE`, sem devolver página parcial.

Em `getMember`, UID ausente, de outro gabinete ou fora da política v2 retorna a mesma resposta `permission-denied/ACTION_FORBIDDEN`. O frontend abre o detalhe atual antes de editar a atribuição e oferece edição somente para um membro v2 ativo, diferente do ator, com `gabinete.equipe.read` e `gabinete.perfis.assign` na tela. Para salvar, usa `expectedRevision` do detalhe e `expectedPolicyRevision` de uma leitura coerente de membro e perfis atribuíveis. Se as gerações divergirem, recarrega ambas. Perfis já atribuídos que o ator não pode delegar permanecem na lista de envio sem alteração. Revalidar o conjunto completo no servidor, conferindo delegabilidade apenas para adições e remoções. `setMemberActive` continua no escopo v1 até a definição de sua mutação v2.

### Conciliação de operações incertas v2

O frontend consulta `{version:2,action:'inspectOperation',operationId}` usando o UUID original, normalizado para minúsculas como na mutação. O recibo segue o mesmo namespace de idempotência v2, por gabinete, ator e UUID, e cobre `createProfile`, `updateProfile`, `archiveProfile` e `assignProfiles`. Solicitação completamente validada reaproveita o mesmo formato de `completed` da mutação; `revision` e `policyRevision` são as revisões históricas do commit. Para mostrar o estado atual, reler o recurso pela operação apropriada após conciliar.

A leitura exige sessão ativa, próprio gabinete ativo, política v2 pronta e pelo menos uma das quatro permissões de mutação cobertas. Recibo encontrado revalida a permissão exata exigida pela ação gravada e o vínculo do recurso ao mesmo gabinete. Perfil arquivado ou membro inativado depois do commit podem continuar sendo o alvo de um recibo histórico no mesmo gabinete. O lookup não reexecuta a delegação. Sem autorização atual, retorna `permission-denied/ACTION_FORBIDDEN`; recibos de outro ator ou gabinete não são distinguíveis de ausência no namespace consultado. Recibo incoerente retorna `failed-precondition/POLICY_UNAVAILABLE`; falha de leitura retorna `unavailable/DEPENDENCY_UNAVAILABLE`. A inspeção não grava, não altera revisão e não dispara uma nova mutação.

`unknown` indica que a consulta ainda não encontrou confirmação e pode corresponder a uma operação em andamento. O frontend mantém pendente o UUID, oferece nova consulta manual e não transforma esse resultado em sucesso, falha definitiva ou autorização para enviar outro UUID. Uma falha de consulta conserva o estado pendente. A confirmação validada do UUID original libera a edição após releitura. Persistência local, se necessária para sobreviver à recarga, fica restrita ao UUID no contexto ator/gabinete. Reprocessamento assistido exige preservar o mesmo UUID e o payload canônico sob uma política própria. A UI desta etapa oferece consulta manual do recibo, sem repetição automática ao receber `unknown`.

### Projeção do painel superior

Resposta de `getNavigationContext`:

```ts
{
  version: 2,
  tenantId: string,
  policyRevision: number,
  memberRevision: number,
  destinationIds: string[],
  effectivePermissionIds: string[]
}
```

O servidor retorna somente destinos conhecidos cuja família esteja disponível e para os quais a sessão possa abrir a página no escopo geral. O catálogo React faz a interseção com os destinos implementados naquele ambiente e mapeia IDs para rotas, áreas e rótulos. IDs de destino representam entradas estáveis, como `budget.amendments` e `political.eventCheckIn`. URLs, ordem e nomes de perfis ficam fora da projeção. Informações específicas de uma emenda, liderança, evento ou arquivo continuam sujeitas à autorização daquela consulta. `effectivePermissionIds` orienta controles da interface, com autorização do recurso validada pelo servidor no uso. Ver ação de uma área na projeção não basta para abrir uma página que esteja fora de `destinationIds`.

`political.territory` abre `/mapa-territorial` somente com `politica.territorio.read` em um perfil C02 v2 efetivo e com o destino disponibilizado pelo servidor. O Mapa usa o shell Stitch operacional e consulta `mandatePublicData` para eleitos atuais, arquivos TSE versionados para eleições passadas e malhas públicas do IBGE; esses dados não concedem acesso a recursos privados do gabinete. O grant é específico do Mapa e não decorre de `politica.liderancas.read`, de cargo legado ou da escolha da rota pelo cliente. Sem política v2 pronta, grant ou destino, a barreira de navegação não monta a tela. A projeção e a Callable conservam seus gates e verificações de sessão existentes.

`political.strategies` abre `/estrategias` e seus detalhes somente com `politica.estrategias.read` e destino disponibilizado pelo servidor. O perfil de sistema C02 `assessor_legislativo` inclui leitura, escrita e análise; perfis antigos são normalizados na leitura e o teto efetivo C10 inclui essas três ações, conforme [ADR 059](../adr/ADR-059-estrategias-assessoria-legislativa.md). Outros perfis precisam recebê-las explicitamente. O mapeamento de ações da Callable, a separação entre leitura, escrita e IA e o limite do OAuth/snapshots estão no [contrato de Estratégias](estrategia-e-instagram.md#6-contrato-de-api).

As áreas têm ordem e identificadores estáveis no frontend: `office` (Gestão do Gabinete), `legislative` (Legislativo), `budget` (Orçamento), `political` (Atuação Política). O menu lateral mostra páginas autorizadas da área selecionada. Área vazia sai do topo, área única é exibida como contexto e ausência de destinos recebe estado explícito. Destino desconhecido ou indisponível não vira link. Notificações só ganham entrada se o destino correspondente estiver disponível no contexto. Campanha e console de plataforma mantêm catálogos próprios. Ordem e hierarquia de páginas seguem o plano Stitch.

A URL mantém a área e o destino ativos. Antes de montar uma página privada ou abrir seus listeners, conferir a sessão e o resultado da projeção atual. A projeção fica em memória, associada à sessão e ao gabinete. Recarregar na troca de sessão/gabinete, ao retornar à aba e antes de abrir outra página privada. Enquanto uma página privada permanecer ativa, revalidar ao menos a cada 60 segundos e imediatamente após negação do backend. Esse intervalo limita a defasagem visual e não concede acesso durante a janela. Descartar respostas tardias de sessão, gabinete ou consulta superados. Revogação, tenant indisponível ou erro na revalidação fecha o conteúdo privado e seus listeners; a interface mostra o estado correspondente e pode oferecer os destinos remanescentes quando confirmados. Não persistir a projeção como autorização nem voltar ao catálogo v1 como resposta a falha da v2.

### Aceite

- Dois perfis de nomes diferentes com as mesmas ações produzem o mesmo menu. Um assessor com consulta de emendas e acesso à portaria vê Orçamento e Atuação Política, dentro da ordem fixa, e apenas as páginas liberadas. Escrita e exportação seguem suas próprias permissões.
- Um perfil personalizado pode combinar ações de mais de uma área. A ação indisponível, a tentativa de inventar um grant, a autoelevação indireta e a atribuição cruzada entre gabinetes são recusadas.
- Cenários de revisão incluem mudança de perfil com página aberta, resultado tardio, revogação, repetição de operação, disputa de edição e tentativa de remover o último gestor. Link direto e histórico obedecem à mesma disponibilidade.
- Listar e selecionar membros v2, preservar perfis atuais não delegáveis, recusar revisão obsoleta e completar atribuição. Validar recarga com UUID pendente e consulta de recibo próprio, desconhecido e revogado.
- A implementação com fixtures identifica claramente a simulação e verifica desktop, celular, teclado e ambos os temas. Integração real cobre projeção no backend, isolamento, revisão, alteração e revogação. O contrato v2 não habilita endpoints, permissões ou migração por si só.

### Implementação local do backend v2

[Política v2](../../functions/src/mandato-policy-v2.ts), [serviço/Callable de equipe](../../functions/src/mandato-team-v2.ts) e [preparação de migração](../../functions/src/mandato-migration-v2.ts) implementam a fronteira aditiva. `mandatoTeam` aceita somente o envelope v2 e fica sob `MANDATO_TEAM_V2_ENABLED:false`, sem App Check no adaptador implantável. A v1 conserva seu serviço anterior e não aceita contas/guard v2. Não há conversão automática, fallback para autorização v1 ou mudança de configuração remota.

A raiz privada `mandatoGovernance/{tenant}` precisa ter `policyVersion:2`, `catalogVersion:2`, `state:ready`, `legacyConverged:true`, `policyRevision`, `revision`, `managerCount`, `profileCount` e `delegablePermissionIds` explícitos. O marcador de convergência não é escrito pelo serviço v2 e não substitui a conferência real de todos os consumidores. Cada membro conserva UID e tenant em `users`, com `policyVersion:2`, `governanceTenantId` igual ao tenant, `revision`, atividade booleana e até 50 IDs distintos/canônicos. Trocar apenas `tenantId` não transfere atribuições v2.

Perfis ficam em `profiles/{id}`, com `schemaVersion:2`, tenant explícito, nome/chave normalizados, kind, status, ações canônicas, revisão e timestamps. Os seis IDs de sistema partem das ações v1; o C02 acrescenta `legislativo.planos-eleitorais.read` e as três ações de Estratégias ao `assessor_legislativo` conforme [ADR 059](../adr/ADR-059-estrategias-assessoria-legislativa.md). Snapshots de sistema anteriores conhecidos são aceitos e normalizados na leitura; composições arbitrárias continuam recusadas. O `gestor_gabinete` pode editar perfis de sistema conforme o [ADR 071](../adr/ADR-071-edicao-perfis-pelo-gestor.md), sempre sob teto do plano, delegabilidade e proteção contra autoelevação. Membro ativo ligado a perfil arquivado impede autorização. Um conjunto vazio continua válido e retorna navegação vazia.

O índice privado `profileNames/{hash}` reserva o nome ativo por gabinete. Normalização usa NFC, trim e minúsculas `pt-BR`; nomes têm até 80 unidades UTF-16 e nenhum controle C0/C1. Perfil arquivado libera o nome, mantendo ID/histórico. Limite local: 200 perfis totais, incluindo os de sistema e arquivados, por gabinete. IDs persistidos usam até 128 caracteres alfanuméricos, `_` ou `-`; criações usam ID derivado do operador/UUID, sem nome no caminho.

Toda mutação confirma revisão do recurso/geração, delegabilidade e estado atuais. Arquivar consulta uso por membro ativo e convite v2 pendente ainda válido. Atribuição verifica adições e remoções, preservando perfis inalterados fora da autoridade. Remover gestor também consulta a existência de outro gestor de sistema ativo, evitando confiar somente em contador alto/corrompido. Escrita, geração, contagem, recibo em `v2Operators/{uid}/operations/{uuid}` e auditoria em `v2Audit` são atômicos; UUID é normalizado e hash independe da ordem dos campos/listas canônicas. Recibos mantêm revisões históricas e exigem grant atual exato, sem reaplicar delegação.

Cursores HMAC usam `MANDATO_GOVERNANCE_CURSOR_KEY`, chave independente de 32 bytes da [origem protegida por ambiente](../integrations.md#chave-de-paginação-da-governança-c02-v2). Assinatura fixa ator, gabinete, versão, ação e filtro; o conteúdo traz geração e posição. Escopo/filtro/assinatura diferentes retornam entrada inválida; geração superada retorna conflito. Catálogo pagina IDs de ação com pontos sem tratá-los como caminhos Firestore. Listagens de perfis fazem filtragem completa do conjunto limitado a 200, sem perder candidatos delegáveis entre janelas. Dados de membro são projetados sem contatos ou papéis privados; referências inválidas não produzem página parcial.

`getNavigationContext` resolve a união dos perfis ativos e cruza ações com destinos conhecidos e disponibilidade configurada no servidor. O adaptador implantável cruza o catálogo de destinos com os consumidores convertidos: Orçamento C04/C05 e, sob seus próprios gates, perfil próprio, integrações C03, Legislativo C06, atuação política C07/C08, Estratégias e relatórios/Coach C09. Configurações legadas e destinos sem consumidor equivalente não são anunciados. Alertas usam as ações individuais atuais do C04, sem liberar as antigas mutações de estado. Disponibilidade configurada não ativa gates nem implanta o backend. Ações de editar/exportar não substituem grant de consulta para abrir uma página. Nomes, rotas ou disponibilidade enviados pelo cliente são recusados. A tela real ainda precisa de adapter Firebase v2; as fixtures atuais continuam separadas.

#### Preparação de migração por gabinete

##### Preparação operacional HML — gabinete Fernando Máximo

Estado posterior da atribuição: em 9/12/2026, o responsável solicitou os seis perfis base e eles foram atribuídos à conta administrativa existente, com revisões e delegação preservada. As três leituras complementares propostas naquela data não foram aplicadas; a regra global de Estratégias foi alterada depois pelo [ADR 059](../adr/ADR-059-estrategias-assessoria-legislativa.md). A configuração histórica e suas limitações estão na [matriz desse gabinete](mandato-prime-permission-matrix.md#aplicação-hml--gabinete-fernando-máximo). A exceção local de autogestão segue o [ADR 054](../adr/ADR-054-autogestao-administrador-plano.md).

Inventário remoto em 2026-12-07: um único membro ativo, com papel legado `admin` e escopo `full`; gabinete ativo em modo Mandato, sem guard de governança. A migração foi solicitada pelo responsável; nenhuma escrita remota de autoridade foi executada nesta preparação.

Após autorização de continuidade, a reconciliação C02 v1 limitada foi aplicada conforme o [ADR 035](../adr/ADR-035-reconciliacao-admin-unico-hml.md), pelo script `scripts/reconcile-single-admin-hml.mjs --apply`. Perfil, guard e registro de origem foram gravados em transação; releitura com o resolvedor canônico confirmou `orcamento.emendas.read`. A migração v2 foi aplicada em HML em 9/12/2026, com hashes de alvo e permissões preservadas conferidos, restauração da manutenção e ativação da entrada; ver o [registro do corte](../validation-log.md#2026-12-09--corte-c02-v2-em-hml-e-ativação-da-entrada). O percurso autenticado remoto permanece pendente. A recuperação desta reconciliação é administrativa, condicionada ao inventário e às revisões preservadas; o script não executa rollback automático.

O plano deve preservar UID e vínculo atuais, reconciliar a origem C02 v1 e declarar os perfis `gestor_gabinete` e `assessor_orcamento` para a gestão do gabinete e o acesso ao orçamento usados pelo chat. Demais perfis exigem definição explícita no plano, sem converter `full` automaticamente em todos os grants. A migração não deve criar contas Auth ou alterar a senha.

Foi implementado o adaptador administrativo HML separado `mandato-hml-migration`, acionado somente pelo script `scripts/migrate-mandato-hml-v2.mjs`, com inventário relido em transação, revisões e hashes da origem, backup somente dos campos de autoridade, auditoria e recuperação. O recorte é de exatamente um membro v1 com as duas atribuições existentes; o núcleo não é exportado como Callable e não habilita o executor de emulador contra HML. O procedimento, a verificação dos pacotes/regras implantados e a observação de manutenção estão em [Operação](../operations.md#migração-administrativa-c02-v2-do-gabinete-único-em-hml). Conferir os consumidores legados e a manutenção do contador de gestores antes de liberar `ready`; não presumir `legacyConverged:true`. O executor local existente continua restrito a emulador. A preparação não libera a migração remota enquanto esses requisitos não forem satisfeitos. A prévia remota de 9/12/2026 encontrou as 34 Functions legadas conferidas divergentes do código protegido e regras publicadas sem barreiras v2; aplicação e ativação ficaram bloqueadas, conforme o [registro](../validation-log.md#2026-12-09--adaptador-administrativo-hml-e-bloqueio-por-implantação-legada).

`prepareMandatoV2Migration` é serviço interno desativado por padrão, sem Callable, execução agendada ou operação de aplicação remota. Aceita `{version:2,action:'prepareMigration',tenantId,operationId,expectedSourceRevision,profiles,members,delegablePermissionIds}`. Cada perfil personalizado fornece `{id,name,permissionIds}` e cada membro `{uid,expectedRevision,profileIds}`. Plataforma persistida ativa/full pode preparar o plano; isso não concede acesso operacional ou aplica as ações propostas.

A preparação exige guard v1 pronto, gabinete ativo, inventário completo de até 200 membros já reconciliados na v1, revisões exatas e contagem de gestores coerente. Conta sem metadados C02 conhecidos, membro omitido/estrangeiro, ação desconhecida, nomes duplicados ou perda do gestor bloqueiam a transação. Semente de sistema preserva IDs/ações; toda atribuição e ação administrativa adicional é declarada explicitamente. Mais de 200 membros exige outro protocolo de lotes revisado; não se prepara um plano parcial implicitamente.

O plano imutável fica em `v2MigrationPlans/{uuid}`, com perfis propostos, referências de membros, revisões e hashes da origem. Não copia nomes/contatos dos membros. `status:prepared` e `activation:not_performed` significam preparação somente; planos conciliados são históricos e não comprovam que a origem continue igual. Usuários, Auth, guard v1, regras e rollout permanecem intactos. Aplicar/ativar exige conferir novamente o inventário, o hash e as revisões, concluir convergência legada, resolver os bloqueadores operacionais/ADR e executar migração explicitamente autorizada. Não existe `applyMigration` remoto. O executor de ensaio local e seu rollback são descritos abaixo.

Índices adicionais de uso de perfis/convites estão versionados e não publicados. A negação recursiva existente de `mandatoGovernance` cobre perfis, nomes, convites, recibos, auditoria e planos. Não há novo acesso direto por SDK, inclusive de plataforma. [Testes de equipe v2](../../functions/test/mandato-team-v2.integration.cjs), [preparação](../../functions/test/mandato-migration-v2.integration.cjs) e [regras](../../functions/test/mandato-private-rules.integration.cjs) usam somente Firestore emulado, credenciais sintéticas e bloqueio de rede externa. Homologação Callable, adapter real, migração aplicada, inventário integral de consumidores legados e ativação continuam distintos da implementação local.

### Consumidores operacionais da política v2

A [fronteira comum](../../functions/src/mandato-authorization.ts) resolve a política persistida em transação. C03, C04/C05, perfil próprio e C06–C09 mantêm seus envelopes funcionais `version:1`; a versão desse envelope não seleciona a política de autorização. Membro e guard v2 exigem a mesma versão de política, vínculo explícito e perfis privados atuais. Misturar versões não provoca fallback. Os contextos são emitidos somente pelo servidor e a união de ações é relida a cada autorização, inclusive quando apenas a definição do perfil mudou. Revisões funcionais dos documentos permanecem independentes da geração da política.

Os serviços preservam suas conferências de raiz territorial, identidade oficial, recibo, lease e consentimento. Publicação/retorno após processamento externo e execução de jobs reutilizam a autorização atual. Convites públicos continuam vinculados ao emissor e perdem autoridade quando ele perde o grant; retirada de consentimento conserva seu caminho restrito.

Emendas exige `orcamento.emendas.read` para consulta; acompanhamento exige também `orcamento.registros.write`. Estado de integração exige consulta de Emendas e `gabinete.integracoes.read`. Os fluxos antigos de configurar/sincronizar, marcar alertas, diagnóstico e demais ações não mapeadas ficam negados para v2. O adapter C02 local de alertas de Emendas/Programas usa `orcamento.emendas.read` e `orcamento.alertas.mark_read` para recibo individual, sob gate desligado, conforme o [mapa de transição](stitch-resultados-noticias-transicao-c02.md#leitura-local-das-origens-emendas-e-programas). A configuração equivalente segue C03; ausência de equivalência não é sucesso simulado.

Entradas autenticadas legadas cercadas pela fronteira recusam conta ou gabinete v2, inclusive plataforma de outro gabinete. Cadastro/conclusão pública e clique de entrada em grupos legados também conferem o guard na transação antes da gravação. Regras Firestore recusam acesso operacional legado por SDK para contas v2 ou membros v1 remanescentes em gabinete v2; leitura do próprio usuário/tenant permanece para bootstrap da sessão. Isso não altera Auth nem implementa convite/desativação de contas v2.

O assistente WhatsApp intersecta módulos já vinculados ao contato com grants atuais de consulta: Emendas e configuração própria. O módulo legado `propostas` consulta propostas eleitorais e não equivale a `legislativo.proposicoes.read`; permanece negado em v2. Não concede agenda ou módulos sem equivalência. Administração legada do assistente e envio legado de alertas por e-mail não atendem gabinete v2; jobs de e-mail já existentes são cancelados. Não há novo provedor/transportador real nesta etapa.

Para consulta interativa dos planos TSE, `legislativo.planos-eleitorais.read` passou ao catálogo local com o adapter `mandatoElectoralPlans` v1. No C02 v2, a ação integra o perfil de sistema `assessor_legislativo`; registros antigos desse perfil são reconhecidos com a leitura adicional sem expandir as demais ações. O teto do plano C10 continua limitando a permissão efetiva. O destino `legislative.electoralPlans` só é anunciado quando o gate da Callable está ativo e o grant efetivo existe. A Callable inicia desativada. O acesso C02 exige o grant efetivo antes e após a consulta externa; as três actions eleitorais de `mandatePublicData` permanecem apenas no caminho legado. A compatibilidade de `/propostas` está no [mapa da transição Stitch](stitch-resultados-noticias-transicao-c02.md).

No formulário de perfil customizado, o catálogo do servidor é exibido por inteiro. Ações sem delegação efetiva no gabinete ou teto do plano aparecem desabilitadas e identificadas; somente as delegáveis podem ser selecionadas. A interface não amplia o catálogo, o teto ou a autoridade do gestor.

Esta convergência local é parcial: o inventário completo de entradas legadas, operações de identidade v2, migração aplicada e homologação remota continuam pré-requisitos. Consumidores operacionais não escrevem `legacyConverged`, aplicam planos ou habilitam flags. O executor local abaixo só marca convergência na conferência final do ensaio, em projeto demo. A [suíte operacional v2](../../functions/test/mandato-operational-v2.integration.cjs) verifica grants personalizados, revogação, limites territoriais, respostas tardias, jobs e regras no emulador.

O inventário restante inclui integrações legadas por token, como `syncCompletedContractToFinance`, e tarefas antigas de música/Instagram que não usam operador C02. Elas não recebem equivalência de grants por esta entrega. A aplicação de um plano precisa identificar seus vínculos e interromper ou adaptar esses efeitos antes de marcar convergência; a existência de barreiras nas Callables não libera esses caminhos automaticamente.

### Ciclo de membros v2 e transporte de plataforma

`mandatoMembership` usa envelope `version:2`, gate `MANDATO_TEAM_V2_ENABLED` e sem App Check. Identidade vem de Firebase Auth no adaptador; nunca do payload. Convite não cria, atualiza ou apaga uma conta Auth. Nos fluxos de criação de conta por e-mail, o formulário exige nome e sobrenome e grava o nome completo no `displayName` da conta; autenticação Google usa o nome fornecido pelo provedor. O destinatário se autentica com a própria conta e e-mail verificado antes do aceite. A desativação é lógica e revoga acesso de aplicação, preservando a conta Auth, inclusive sua eventual autoridade independente de plataforma.

| Ação | Campos específicos | Controle |
| --- | --- | --- |
| `createInvitation` | `recipient,profileIds,expiresAt,operationId,expectedPolicyRevision` | `gabinete.equipe.invite` + `gabinete.perfis.assign`; delegação dos perfis atuais. |
| `getInvitation` | `invitationId` | `gabinete.equipe.read`; projeção sem destinatário, hash ou token. |
| `reissueInvitation` | `invitationId,expectedRevision,expiresAt,operationId,expectedPolicyRevision` | Emissor original com grants e delegação atuais; substitui a credencial. |
| `revokeInvitation` | `invitationId,expectedRevision,operationId,expectedPolicyRevision` | Grant de convite no mesmo gabinete. |
| `acceptInvitation` | `token,operationId` | Sessão/e-mail verificado correspondente; revalida emissor, perfis/revisões, delegação, expiração e uso único. |
| `setMemberActive` | `uid,active,expectedRevision,operationId,expectedPolicyRevision` | Desativação exige `gabinete.equipe.deactivate`; reativação exige `gabinete.equipe.update` e delegação dos grants restaurados. |
| `inspectMembershipOperation` | `operationId` | Recibo próprio com autorização atual exata; aceite exige vínculo v2 ativo atual. |

Mutações devolvem o recibo v2 comum. Criação/reemissão também podem devolver `token`; consulta de recibo nunca o inclui. Repetição exata da emissão só recupera a credencial enquanto a mesma revisão ainda estiver válida e com a chave original. UUID não pode ser reutilizado com outra entrada. Datas são ISO UTC com milissegundos, futuras em até sete dias. Há até 200 convites pendentes válidos por gabinete. Perfis do convite são canônicos e guardam as revisões observadas; mudança exige reemissão. Convite pendente válido impede arquivar o perfil. Reemissão, revogação, aceite e estado de membro incrementam a geração da política em transação.

O destinatário é guardado somente como HMAC; token é guardado somente como hash, em índice privado. A chave tem origem definida em [Integrações](../integrations.md#chaves-de-plataforma-e-convites-de-membros). Operações ficam em `mandatoMembershipOperators/{uid}/operations/{uuid}`; índice em `mandatoMembershipTokens/{hash}`; convites em `mandatoGovernance/{tenant}/v2Invitations`. Todas essas árvores negam SDK direto. Não há transporte automático de convite; o operador recebe a credencial para entrega pelo fluxo autorizado. Aceite não reassocia, reativa ou promove um documento `users` existente, mesmo sem tenant; exige reconciliação explícita. O UID só adquire um vínculo. O papel de compatibilidade armazenado é `admin/full`, com `platformRole:null`; ele não fornece grants em v2 e os caminhos legados ficam fechados.

Estado de membro é atômico com revisão, geração, contador, recibo e auditoria. Recusa o próprio ator, exceto o administrador vinculado ao acordo C10 com `plan_administrator`; recusa plataforma alheia e alvo estrangeiro. Desativar gestor consulta outro gestor ativo real, além do contador. Reativar perfil arquivado ou ações não delegáveis é recusado. Não há revogação de token Auth como substituto da autorização atual; todos os acessos operacionais consultam o estado persistido.

`mandatoPlatform`, `mandatoActivation` e `mandatoOnboarding` possuem adaptadores Callable sob `MANDATO_PLATFORM_ENABLED:false`. `mandatoPlatform` exige Auth e perfil de plataforma persistido, sem App Check (ADR 022); onboarding e equipe não exigem App Check, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). Na ativação, `inspect` é público sem App Check; o aceite exige Auth e validação do destinatário sem atestação, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). Mantêm os envelopes v1 já descritos; ativação pública só aceita `inspect/accept`. Plataforma resolve identidade pelo catálogo oficial; não aceita nome/UF enviados como evidência. `initializeGovernance` acrescenta ao domínio de plataforma `{version:1,action,tenantId,expectedRevision,profileIds,operationId}`. Exige plataforma persistida, gabinete em onboarding, aceite comprovado, dono/UID vinculados, ausência de perfil/guard e lista explícita de perfis v1 contendo gestor. Não usa privilégio por e-mail e não chama Auth. Criação do primeiro membro/guard, revisão do tenant, recibo e auditoria são atômicos. O membro recebe `onboardingOnly:true`; Callables legadas e SDK operacional negam acesso nessa fase. A conclusão do onboarding retira essa restrição junto da passagem do tenant para ativo. A migração v2 subsequente preserva as atribuições explícitas do plano, sem inferência pelo papel legado.

### Ensaio local de aplicação e rollback

[mandato-cutover-v2.ts](../../functions/src/mandato-cutover-v2.ts) implementa o protocolo interno `version:2`, ações `applyMigration`, `resumeMigration`, `inspectMigration` e `rollbackMigration`. Não é Callable nem agenda. Começa desligado e exige Firestore emulado em loopback, projeto demo autorizado, operador de plataforma persistido e revisão de convergência fornecida por configuração interna. Não executa em projeto remoto. Preparação e ensaio são mecanismos distintos; este protocolo encerra o trabalho local antes da homologação, sem autorizar aplicação real.

As ações usam `tenantId,planId,pageSize?` (1–40, padrão 25). Início também exige `expectedSourceHash,convergenceRevision`. O executor confere hash/revisão do guard v1, inventário completo e hashes dos membros, conteúdo canônico do plano, perfis de sistema, nomes únicos e gestores. Até 200 membros e 200 perfis são suportados pelo plano atual. Início fecha o guard como `policyVersion:2,state:migrating,legacyConverged:false`. Nenhum usuário obtém acesso operacional durante uma aplicação parcial, inclusive membros v1 remanescentes.

Fases `profiles → members → verify` mantêm posições duráveis em `v2Cutovers/{planId}`. Cada página relê operador, tenant, plano e inventário; dados já migrados e ainda intocados têm hashes distintos conferidos. Perfis/nomes são aplicados antes dos membros; backups privados guardam somente autoridade anterior e hash do alvo, sem copiar contatos. Só a conferência final de perfis/nomes/membros/gestores libera `ready`, catálogo v2 e geração inicial. Transações permanecem abaixo de 500 escritas. Repetição, concorrência e retomada não duplicam páginas.

Rollback reverte páginas de membros e restaura apenas os campos de autoridade originais. Recusa divergência de hash, plano/guard incompatível ou uso operacional posterior que tenha mudado a geração. Preserva o gabinete fechado quando a recuperação exige revisão, sem sobrescrever alterações externas. Ao concluir, remove perfis/nomes de destino e restaura o guard original; conserva planos, backups e histórico privados. Estado `completed`/`activation:local_only` é evidência do ensaio, nunca de migração remota.

### Inventário local encerrado e limite operacional

A entrada do [dossiê de preparação](mandato-prime-backend-readiness.md) mapeia os consumidores, testes e exclusões. Provisionamento legado de administrador e migração histórica também conferem o guard na transação. Instagram confere cada conexão/gabinete antes do efeito. Música/missas e sincronização financeira por token têm escopo global ambíguo: são recusadas quando houver qualquer guard v2 no projeto, com `LEGACY_GLOBAL_SCOPE_UNAVAILABLE`. Esse bloqueio conservador também afeta esses fluxos globais de gabinetes v1 no mesmo projeto; não há equivalência implícita para permitir que escrevam dados de um gabinete migrado.

A passagem real exige pausar entradas globais e drenar trabalhos em andamento antes do corte. Uma conferência no início de um job não interrompe efeito externo já iniciado. Essa manutenção, adoção do ADR, configuração protegida, publicação de regras/índices e conferência IAM/transportes pertencem à homologação/ativação explicitamente autorizada. Nada disso foi executado pelo ensaio local.

### Transporte C02 no emulador HML

`mandatoTeam` não exige App Check em nenhum ambiente, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). Entradas, respostas, erros de negócio, gate e autorização deste contrato permanecem. Executar o handler diretamente não comprova o transporte Callable.

## Transição local da administração global por IAM

A autoridade global usa o [ADR 041](../adr/ADR-041-superadmin-iam.md): `roles/owner` ou `roles/firebase.admin` diretos e incondicionais, conta Auth ativa com e-mail verificado e grant IAM separado do perfil do gabinete. A Callable `mandatoPlatformIam`, sem App Check e com `MANDATO_PLATFORM_IAM_ENABLED` desligado por padrão, oferece bootstrap de owner, listagem de até 100 candidatos e ativação explícita. C01 tenta bootstrap automaticamente para o primeiro owner. As Callables de plataforma, faturamento e suporte C02 recebem prova IAM emitida pelo servidor e revalidam o grant na transação. Caso IAM esteja indisponível, acesso global é recusado; o acesso comum ao próprio gabinete mantém sua autorização independente.

O proprietário também pode usar as ações do [ADR 042](../adr/ADR-042-gestao-iam-delegada.md). `listCandidates` informa `canManageProjectIam` e retorna `revocationRevision` para grants revogáveis. `revokeAdmin {targetUid,revision}` desativa o grant por revisão. `listProjectMembers` retorna o projeto, a revisão da política, os papéis que podem ser atribuídos e os vínculos de pessoas. `replaceProjectRole {email,revision,fromRole,toRole,googleAccessToken}` troca um vínculo direto. `removeProjectMember {email,revision,googleAccessToken}` remove os vínculos diretos e incondicionais da conta. As mutações retornam `{version:1,status:'completed'}` após confirmação. Revogações de grant podem ser revertidas por ativação explícita de um candidato elegível.

O console e a Callable não oferecem retirada em massa dos marcadores legados `platformRole` em `users/*`. A ação `retireLegacySuperadmins` é recusada como operação inválida. Os novos grants não dependem desses campos. Uma eventual limpeza de dados legados exige procedimento próprio, com inventário, autorização e auditoria; não ocorre pelo console.

As regras locais recusam privilégios globais diretos Firestore e Storage; operações globais usam Callables. Exceções legadas entre gabinetes e a exceção global musical por e-mail foram fechadas. Convites antigos e inicialização de governança anterior ficam indisponíveis após o corte, preservando os dados. Sessões de suporte anteriores ao corte não são aceitas com prova IAM; novas sessões mantêm escopo, tempo e auditoria.

**Não habilitar os gates nem executar limpeza antes do corte validado.** A identidade de execução das Functions necessita leitura de política IAM no projeto e acesso à consulta Auth. IAM e Firestore são sistemas distintos; a consulta IAM e o commit não são atômicos. Falta homologação dos serviços implantados e papéis reais; nenhuma alteração IAM, publicação ou limpeza remota foi executada por esta implementação. O painel usa `NEXT_PUBLIC_ENABLE_IAM_ADMIN`, também desligado por padrão e incorporado ao build.
