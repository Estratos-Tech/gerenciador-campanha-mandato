# Módulo Plataforma

## Objetivo

Administrar clientes, modos do produto, identidade eleitoral/parlamentar, marca, status, acesso inicial e equipe sem romper o isolamento entre tenants.

## Acesso

O modelo aprovado de transição para autoridade global por IAM, bootstrap e limpeza está no [ADR 041](../adr/ADR-041-superadmin-iam.md). Até o corte remoto, o comportamento efetivo continua definido pelo código implantado; não presumir que os grants locais estejam ativos.

Somente `platform_admin` pode listar e administrar todos os tenants. Administradores de cliente operam exclusivamente o próprio tenant. Provisionamento de conta e mudança de status são operações privilegiadas, mesmo quando iniciadas pela interface.

## Dados principais

- `tenants`: cadastro do cliente, modo, status, identidade e marca.
- `users`: perfil de acesso, papel, escopo, tenant e vínculo de liderança.
- `auditLogs`: rastreabilidade das operações administrativas.

## Ciclo do tenant

Os formulários de administração e de acesso usam a mesma apresentação dos controles Soft Premium definida em `frontend/src/app/globals.css`, com estados de foco, erro e desabilitado. A identidade visual não muda as operações privilegiadas nem a validação do backend.

1. Cadastro em `onboarding` com identidade de campanha ou mandato.
2. Provisionamento do administrador inicial pelo backend.
3. Ativação após configuração e validação.
4. Operação em modo `campaign` ou `mandate`.
5. Pausa bloqueia o acesso operacional normal sem apagar dados e pode ser revertida por superadmin.
6. Cancelamento é terminal: bloqueia acesso, preserva tenant/dados/auditoria e permite novo cadastro para a mesma identidade parlamentar.

Troca de modo, identidade oficial ou tenant de um usuário pode alterar grande parte do alcance funcional e exige revisão dos dados relacionados. Não deve ser tratada como simples preferência visual.

## Regras

- Identidade eleitoral/parlamentar deve vir de catálogo oficial ou seleção validada.
- Email de administrador e vínculo de tenant são validados no provisionamento.
- Uma conta Auth já existente precisa de perfil vinculado ao gabinete. Perfis C02 e contas de plataforma seguem fluxo administrativo próprio. [Contrato de provisionamento legado](../specs/mandato-prime-governance-contract.md#provisionamento-legado-de-administrador)
- Senhas não são persistidas em Firestore nem registradas em logs.
- Usuário não pode elevar o próprio `platformRole` ou mover-se para outro tenant.
- Dados de cobrança administrativa não concedem permissões operacionais.
- Pausar, reativar ou cancelar tenant exige revisão, auditoria e autorização de plataforma. Cancelamento não apaga dados e não pode ser revertido.
- A identidade parlamentar só pode ser reutilizada quando os tenants anteriores dessa identidade estiverem cancelados.
- Operações de bootstrap precisam ser idempotentes ou recusar estado incompatível de forma explícita.
- A ação inicial registra a identidade uma vez e preserva o perfil existente. Conta removida ou desativada segue revisão administrativa. [Contrato de inicialização legada](../specs/mandato-prime-governance-contract.md#inicialização-legada-da-plataforma)
- O isolamento histórico preserva a configuração atual do gabinete e confirma alterações por lote. Uma interrupção exige conferir o estado antes de repetir. [Contrato da migração histórica](../specs/mandato-prime-governance-contract.md#migração-histórica-de-isolamento)
- A listagem do Console Superadmin apresenta gabinetes ativos, em onboarding, pausados e cancelados. Pausa e cancelamento seguem o [contrato C02](../specs/mandato-prime-governance-contract.md#listagem-e-catálogo-oficial-da-plataforma).

## Implementação e testes

- Interface vigente: `SuperadminConsoleView` em `frontend/src/components/screens/CabinetAndSystemViews.tsx`, painéis em `SuperadminPanels.tsx` e transporte em `frontend/src/components/integration/usePlatformConsole.ts`. [Aderência por etapa e limites locais](../specs/mandato-prime-frontend-integration.md#jornada-do-superadmin). As referências restantes a componentes `app/` descrevem a interface anterior retirada pelo ADR 039.
- Backend: `bootstrapAdmin`, `bootstrapTenantIsolation`, `provisionTenantAdmin` e `createStaff` em `functions/src/index.ts`.
- Regras: `firestore.rules`.
- Tipos: `Tenant`, `UserProfile`, `PlatformRole` e `SystemMode` em `lib/campaign-types.ts`.

### Suporte temporário a gabinete

O [contrato do Console Superadmin](../specs/mandato-prime-governance-contract.md#console-superadmin-integrado-à-rota) é consumido no console original recebido, em `/superadmin-console` e no alias `/administracao-plataforma`. O transporte usa `mandatoPlatform` para listas, catálogo oficial, convites e recibos. Essa Callable exige Firebase Auth e autorização de plataforma no backend, mas não App Check, conforme o [ADR 022](../adr/ADR-022-app-check-plataforma.md). O gate de plataforma inicia desligado. O painel de suporte C02 v2 consulta equipe e perfis via `mandatoTeam`, que não exige App Check conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md), com gabinete, justificativa, prazo de 15/30/60 minutos e grants de leitura selecionados. Cada chamada revalida a sessão. O token permanece em memória e não habilita acesso direto ao Firestore, mutações ou módulos legados. Consulte o [contrato C02](../specs/mandato-prime-governance-contract.md#sessões-temporárias-de-suporte-da-plataforma) e o [ADR 021](../adr/ADR-021-sessoes-temporarias-de-suporte.md).

O painel de suporte usa o GlassPanel original do console, seleciona os escopos retornados pelo servidor e permite consultar equipe/perfis, avançar páginas e revogar a sessão. O token é descartado localmente na expiração ou saída da tela; a saída não afirma revogação no servidor.

## Contrato de entrada para a nova interface

A resolução aditiva de acesso está definida no [contrato Mandato Prime v1](../specs/mandato-prime-access-contract.md). O documento estabelece entrada, resposta, erros, compatibilidade e condições para consumo pelo frontend; não substitui a autorização operacional existente nem implementa ainda perfis granulares.

Na interface anterior, a tela de onboarding acessível por convite estava em `app/governance/mandato-onboarding-page.tsx`, na rota restrita `/ativar-mandato`. Ela aceita convite com sessão Firebase e e-mail verificado, permite retomar a configuração, salva somente os campos do C02 e conclui via Callable; não cria conta Auth nem abre o painel operacional durante a implantação. A Callable, o Console e os serviços C02 continuam sujeitos aos gates e à configuração de App Check descritos no contrato; a inclusão da tela não declara integração remota homologada. O primeiro gestor continua sendo uma etapa administrativa explícita. A [matriz dos 31 RFs](../specs/mandato-prime-requirements-matrix.md) orienta dependências e refatoração das telas existentes.

As condições de superadmin, separação entre console e operação e propostas de bootstrap/recuperação/delegação estão no [alcance administrativo C02](../specs/mandato-prime-governance-contract.md#alcance-do-superadmin). Atribuição de perfis locais nunca altera `platformRole`; as propostas não autorizam migração de contas nem abertura de novos endpoints.

O endpoint legado `createStaff` recebeu uma [fronteira local de isolamento](../specs/mandato-prime-governance-contract.md#correção-local-da-fronteira-legada-de-equipe), com gabinete ativo, source/proprietário vinculados e bloqueio de perfis já geridos por C02. Convites legados não reassociam contas, não reativam inativos nem substituem admin; novos perfis recebem tenant explícito. Os contratos de convite com aceite, recuperação de falha Auth/Firestore e proteção contra concorrência continuam pendentes. Essa correção não habilita as telas ou Callables C02.

A etapa Firestore da [exclusão legada](../specs/mandato-prime-governance-contract.md#exclusão-legada--etapa-firestore-transacional) agora é transacional e revalida seus recursos no commit. Desativação posterior no Auth é etapa separada; falha retorna motivo de conciliação pendente, sem desfazer exclusão já registrada ou ativar recuperação automática.

A [criação legada](../specs/mandato-prime-governance-contract.md#criação-legada--confirmação-transacional-do-vínculo) confirma vínculo/perfil/auditoria em transação após criar a identidade Auth. Preserva o DTO legado e usa [compensação conservadora](../specs/mandato-prime-governance-contract.md#compensação-de-criação--controle-de-resultado-incerto), sem apagar Auth com resultado incerto ou evidência de gravação confirmada. Limpeza que falha vira pendência explícita de conciliação, sem recuperação automática. Não é ativação do convite C02 ou alteração do provedor de identidade.

O [convite legado](../specs/mandato-prime-governance-contract.md#convite-legado--confirmação-transacional) também confirma vínculo/perfil/auditoria em transação, distinguindo conta Auth existente de nova. Mantém DTO e escopo territorial legados; conta nova com resultado incerto requer conciliação e não é apagada automaticamente. Convite com token/aceite C02 e recuperação durável continuam pendentes.

A [atualização legada](../specs/mandato-prime-governance-contract.md#atualização-legada--confirmação-transacional) confirma source/perfil/auditoria em transação, recusando troca concorrente de proprietário e versão. A alteração Auth continua anterior, com UID e DTO preservados; erro de provedor ou falha de confirmação após essa etapa sinaliza resultado incerto, sem rollback de identidade ou recuperação automática.

O [C02 v2 implementado localmente](../specs/mandato-prime-governance-contract.md#implementação-local-do-backend-v2) acrescenta perfis personalizados, seleção de membros, atribuição e conciliação transacionais. `mandatoTeam` fica desativada e o preparador interno apenas registra planos por gabinete; não cria identidades Auth ou aplica migração. Os perfis de sistema preservam as ações anteriores e a administração nova exige atribuição explícita. UI com fixtures e integração real continuam etapas distintas.

Os adaptadores de plataforma, ativação e onboarding e o [ciclo de membros v2](../specs/mandato-prime-governance-contract.md#ciclo-de-membros-v2-e-transporte-de-plataforma) estão implementados localmente, com gates desligados. Primeiro gestor exige lista explícita e aceite; convite v2 vincula conta Firebase verificada já autenticada. Desativação lógica preserva Auth e último gestor. O [ensaio de corte](../specs/mandato-prime-governance-contract.md#ensaio-local-de-aplicação-e-rollback) aplica/retoma/reverte páginas em projeto demo, sem aplicação remota.

## Planos, implantação e faturamento Mandato

Novas implantações seguem [C10 v1.9](../specs/mandato-prime-platform-billing-contract.md): o superadmin escolhe identidade oficial/plano, informa o CPF do parlamentar, configura exercício/preferência e convida o administrador. O aceite verificado ativa automaticamente a implantação pronta; o superadmin também pode antecipar a ativação. A entrada posterior exige identidade verificada e vínculo livre. O plano define módulos e ações disponíveis; o servidor provisiona automaticamente o gestor do gabinete limitado a esse teto e preserva atribuições fora dele. Cobranças mensais e pagamentos parciais são registros manuais, com estorno auditado e sem confirmação bancária. Reajuste selecionado e troca de plano têm calendários distintos. Campanha permanece fora desta evolução. O ciclo C02 descrito acima é compatibilidade para gabinetes antigos; novos gabinetes C10 usam o fluxo independente.

A criação C10 também exige CPF do parlamentar, validado por dígitos verificadores. O dado é informado pelo superadmin, cifrado no acordo privado e consultável somente nos detalhes administrativos; o catálogo oficial não confirma o CPF. Ver [C10 v1.9](../specs/mandato-prime-platform-billing-contract.md#cpf-do-parlamentar-na-implantação-v19) e [ADR 032](../adr/ADR-032-cpf-parlamentar-implantacao.md).

Os detalhes de implantação C10 abrem em modal no Console. A prontidão usa os objetos `requirements` retornados pelo contrato (`code` e `status`): cada requisito recebe rótulo legível e somente estados `pending` bloqueiam a revisão de ativação. No onboarding, o reenvio de verificação mostra o destinatário da sessão e distingue solicitação aceita pelo Firebase de confirmação de entrega; falhas de rede e limitação de envios têm mensagens específicas. Convites C10 continuam sendo links para compartilhamento manual, conforme o ADR 024.

O modal de detalhes mostra o link C10 recém-emitido enquanto ele permanecer pendente e válido na sessão atual. Como o backend guarda somente o hash do token, não é possível recuperar o link antigo após recarregar/fechar a sessão; o superadmin pode gerar outro no próprio modal, invalidando o token pendente anterior. O link contém token e endereço no fragmento e deve ser compartilhado em canal privado, conforme ADR 028.

Diagnóstico da interface anterior, não reintroduzido no Next: `lib/email-verification-diagnostics.ts` registra até 20 tentativas na memória e no `sessionStorage` da aba, com ID aleatório, horário, duração, estado e código Auth. O componente `EmailVerificationStatus` mostra o mesmo histórico no onboarding e em Gabinetes do Console. Os eventos estruturados aparecem no console do navegador com prefixo `[email-verification]`, sem e-mail, UID, tokens ou URLs. O registro é local e não é uma auditoria do servidor: `accepted` significa somente resposta de sucesso da API Firebase; não comprova entrega, abertura ou identidade verificada. Se a aba for interrompida, uma tentativa pode permanecer sem resultado. Fechar a aba encerra o histórico. Não há acompanhamento entre dispositivos ou usuários.

O campo de reemissão de convite usa `invitation.recipient` do detalhe C10 v1.3, persistido cifrado na implantação ou na última reemissão, inclusive após ativação sem administrador vinculado. Cadastros antigos sem envelope mostram orientação para informar o endereço uma vez. A ativação não exige confirmação de e-mail; o aceite pelo administrador continua exigindo verificação, conforme [ADR 025](../adr/ADR-025-destinatario-recuperavel-implantacao.md).

A página aberta com convite inicia em criação de senha (nova senha e confirmação), com “Já tenho conta” como alternativa para login, conforme [ADR 026](../adr/ADR-026-cadastro-auth-pelo-convidado.md). O formulário envia explicitamente por submit. Cadastro usa Firebase Auth no navegador e solicita verificação; não atribui tenant ou permissões. Inspeção seleciona a família C10 ou C02 sem fallback em falhas; aceite C10 usa `mandatoDeploymentActivation` e permite seguir ao login, sem configurar o gabinete pelo onboarding legado.

O [ADR 027](../adr/ADR-027-email-do-convite-na-ativacao.md) permite consultar o destinatário pelo token válido do convite C10. A ativação preenche e bloqueia o endereço retornado; tokens indisponíveis não revelam e-mail. Sem envelope em cadastro antigo, reemitir o convite. O aceite continua exigindo e-mail verificado e correspondente ao HMAC.

A consulta do convite diferencia resposta `available` com `recipient:null` (cadastro antigo) de token indisponível, falha de infraestrutura e resposta incompatível. Somente null explícito permite orientar ausência de endereço persistido. Falhas de consulta têm feedback próprio e botão para consultar novamente, sem liberação de cadastro ou troca automática de conta.

O [ADR 028](../adr/ADR-028-email-no-fragmento-do-convite.md) define o e-mail codificado no fragmento do link C10. A inspeção valida o endereço contra HMAC antes de retornar ou preencher o campo; alteração na URL não altera o destinatário nem concede acesso. Aceite usa exclusivamente identidade Auth verificada. Sem envelope em acordo antigo, o endereço fornecido no link e correspondente ao HMAC permite recuperar o campo sem migrar dados.

O [ADR 030](../adr/ADR-030-ativacao-automatica-apos-aceite.md) ativa automaticamente implantações C10 prontas no aceite verificado. Convites já aceitos podem retomar a ativação por uma mutação autenticada exclusiva do administrador vinculado; o login relê C01 após sucesso. C01 permanece read-only e implantação incompleta/pausada/cancelada não libera acesso. A data de ativação efetiva conserva a regra comercial da primeira competência no mês seguinte.

O [ADR 031](../adr/ADR-031-reutilizacao-conta-gabinete-cancelado.md) permite reutilizar a conta Auth do administrador de gabinete C10 cancelado somente pelo novo aceite verificado. Perfil/binding são substituídos atomicamente, sem herdar permissões antigas; o vínculo anterior é arquivado em `mandatoBillingAgreements/{oldTenant}/formerAdministrators/{actorHash}`. Contador de gestores antigo é ajustado e histórico financeiro permanece preservado. Não reassociar conta de gabinete ativo, onboarding ou pausado, plataforma, legado, perfil desativado ou vínculo inconsistente.
