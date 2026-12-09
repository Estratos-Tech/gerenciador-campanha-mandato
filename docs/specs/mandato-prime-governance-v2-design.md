# Shell e perfis personalizados — prévia C02 v2

A estrutura segue o [plano Stitch](mandato-prime-stitch-migration.md), com a prévia anterior baseada no design Maré, hoje legado; novas alterações visuais seguem o [Stitch](../../DESIGN.md). O [contrato C02 v2](mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação) é a fonte dos envelopes e capacidades. Este documento descreve somente adoção frontend com fixtures; não implementa nem registra uma Callable v2.

## Shell de gabinete

[Catálogo e guards](../../lib/mandato-navigation-v2.ts) fixam a ordem Gestão do Gabinete → Legislativo → Orçamento → Atuação Política. `destinationIds` é intersectado com a lista de rotas React disponíveis no ambiente. Nomes de perfis não participam da resolução; grants de edição ou exportação não abrem um destino que não esteja na projeção. IDs desconhecidos são descartados. Área única vira contexto; ausência de destinos e endereço não autorizado recebem estados distintos.

[MandateNavigationBoundary](../../components/prime/mandate-navigation-boundary.tsx) associa a projeção em memória à sessão/gabinete, verifica versão/revisões/tenant, descarta respostas tardias e valida antes de navegar. Revalida ao retornar à aba, após negação e a cada 60 segundos enquanto ativo. Durante a verificação desmonta conteúdo privado e listeners. Erro não restaura catálogo v1. Link direto, recarga e histórico usam o mesmo resolvedor de prefixos delimitados por segmento.

O [template compartilhado](../../components/prime/console-template.tsx) recebe `navigationModel` somente no contexto novo. A barra horizontal traz marca, identidade sintética, áreas e tema; a lateral é contextual e recolhível no celular. Links nativos preservam teclado e foco. Campanha, console Superadmin e a navegação operacional existente mantêm seus catálogos. Não há adapter Firebase v2, feature flag ativada ou import da fixture no caminho operacional.

## Perfis

[Equipe e perfis](../../app/governance/team-profiles.tsx) usa ações v2 definidas: catálogo, listagem/leitura de perfis, criação/edição/arquivo, leitura de membros, perfis atribuíveis, atribuição e inspeção de recibos. Nome livre em NFC, matriz por área/recurso, ações não delegáveis indisponíveis, conjunto vazio válido, perfis de sistema protegidos e arquivados em leitura. Cada mutação envia UUID, revisão da política e revisão do recurso quando aplicável. Controles verificam seus grants próprios; o backend continua responsável por delegação, autoelevação, uso ativo, convites e último gestor.

Conflito exige releitura antes de salvar; nome em uso e arquivo em uso têm mensagens distintas e sanitizadas. Identificador da gravação é conservado em sessionStorage por ator/gabinete antes da requisição, sem nome ou conteúdo do perfil; resultado incerto bloqueia novas mutações mesmo após sair/voltar ou recarregar. A inspeção manual usa o mesmo UUID. `unknown` e erros conservam a pendência; não há repetição automática. A autorização continua sendo obtida somente do contexto atual em memória.

### Equipe, atribuições e recibos

O C02 v2 foi complementado com leitura de membros e conciliação. [TeamMembersV2](../../app/governance/team-members.tsx) consulta `listMembers`/`getMember` com grant de leitura próprio. A atribuição exige adicionalmente `gabinete.perfis.assign`, membro ativo e diferente do ator. Não há controle v2 para ativar/inativar membros. O detalhe do membro e `listAssignableProfiles` precisam concordar em `policyRevision`; divergência relê ambos uma vez e, persistindo, pede releitura manual. Toda gravação envia a revisão do detalhe atual.

Perfis atuais ausentes da seleção atribuível carregada ficam marcados e preservados no payload; não são removidos por falta de delegação. Paginação usa cursor do servidor, mantém o recorte e recusa mistura de gerações. Cursor inválido ou revisão alterada limpa a página e permite recomeçar pela primeira. Nome do perfil não participa da autorização.

`inspectOperation` confirma somente o UUID pendente. Uma confirmação é histórica: o frontend relê o recurso antes de liberar nova edição e não usa a revisão do recibo como estado atual. Após recarga, somente o UUID sobrevive; consultas autorizadas identificam e releem o recurso no namespace atual. Perfil arquivado e membro inativo permanecem legíveis quando o contrato e os grants atuais permitirem. Negação, recurso indisponível, resposta incoerente ou falha de releitura conservam a pendência. Nenhum request de inspeção repete uma mutação ou usa v1 como fallback.

## Fixtures e verificações

[Fixture do shell e perfis](../../tests/fixtures/mandato-governance-v2.tsx), [fonte sintética](../../tests/fixtures/mandato-governance-v2-source.ts) e [servidor local](../../tests/mandato-governance-v2-preview.mjs) têm entrada própria, porta 5201 e banner de simulação. As páginas de outros domínios nessa fixture são conteúdo mínimo exclusivo de teste de navegação; não representam implementação operacional de consulta/portaria. As prévias de negócio anteriores permanecem na porta 5200.

A rota de desenvolvimento `/preview/equipe-permissoes` oferece uma prévia visual da estrutura de gestão de perfis, com os tokens Soft Premium do módulo Mandato (`app/mandate-soft-premium.css`) e componentes compartilhados de botão, badge, card e input. Usa dados fictícios em memória, não chama Firebase e não persiste mudanças; o acesso existe apenas em builds DEV e não substitui a tela operacional C02.

Na prévia local, a macroárea Gestão do Gabinete em `political-preview.html` abre `governance-preview.html`; a prévia de Gestão do Gabinete oferece o caminho de volta para Atuação Política. Esses atalhos só conectam as demonstrações locais e não alteram os destinos nem os grants do C02.

[Casos E2E](../../tests/mandato-ui/governance-v2-cases.mjs) cobrem quatro áreas, duas áreas com só consulta/portaria, nomes diferentes e ações iguais, área única/nenhuma, ID desconhecido, link direto/subrota/histórico, revogação, erro de revalidação, resposta tardia, teclado, dois temas e celular. Perfis e [equipe/recibos](../../tests/mandato-ui/team-v2-cases.mjs) cobrem criar/editar/arquivar, sistema, último gestor, leitura sem escrita, conflito, nome duplicado, arquivo em uso, preservação de perfis não delegáveis, paginação, gerações coerentes e conciliação após recarga. [Testes de catálogo e fronteira](../../tests/mandato-governance-v2.test.mjs) verificam também entrada sem tenant/privilégio e recusa a operações v1 ou não contratadas.

Comandos: `node tests/mandato-governance-v2.test.mjs`, `node tests/mandato-ui.browser.mjs --group=governance-v2 --screenshots` e `node tests/mandato-governance-v2-preview.mjs`. Testes de UI exigem o runtime do [runner](../../tests/mandato-ui/README.md). O [backend local v2](mandato-prime-governance-contract.md#implementação-local-do-backend-v2) implementa as operações desta interface sob gate desativado. Adapter real, migração aplicada e habilitação permanecem etapas próprias.

Na prévia padrão, o serviço sintético vive na memória da página e reinicia na recarga. Os casos de recuperação mantêm o serviço em memória no processo Node do runner, fora do estado da página, através de uma rota interceptada exclusiva de fixture. Assim verificam recarga com recibo e recurso conservados sem persistir projeção de autorização, nomes, perfis ou payload no navegador. Esse transporte não existe no produto nem representa endpoint C02 v2 disponível.
