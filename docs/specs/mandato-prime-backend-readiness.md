# Mandato Prime — preparação local do backend para homologação

> Registro histórico de preparação. As instruções de App Check abaixo foram substituídas pelo [ADR 048](../adr/ADR-048-desativacao-app-check.md). Use os contratos atuais e o código para a homologação; não execute o roteiro de atestação deste registro.

Estado: preparação local do escopo contratado concluída; homologação remota não executada. Este documento delimita o escopo local e a passagem para homologação; não registra implantação, migração remota ou aceite dos 31 RFs.

## Implementação entregue

| Bloco | Evidência local | Contrato |
| --- | --- | --- |
| Entrada, plataforma, ativação e onboarding | Resolução persistida; Callables com gates; identidade oficial; aceite verificado; primeiro gestor explícito e restrição de onboarding. | [C01](mandato-prime-access-contract.md), [C02](mandato-prime-governance-contract.md#ciclo-de-membros-v2-e-transporte-de-plataforma) |
| Equipe e governança v2 | Perfis, catálogo, atribuição, navegação, convites, aceite, estado e recibos; isolamento e revogação. | [C02 v2](mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação) |
| Preparação, aplicação local e recuperação | Plano imutável; páginas; guard fechado; hashes; retomada e rollback conservador. Limites: até 200 membros/200 perfis por plano. | [Protocolo local](mandato-prime-governance-contract.md#ensaio-local-de-aplicação-e-rollback) |
| Integrações e orçamento | Credenciais protegidas; saúde; fonte preservada; consulta, acompanhamento, marcadores individuais; agregados e múltiplos exercícios. | [C03](mandato-prime-integrations-contract.md), [C04/C05](mandato-prime-budget-contract.md) |
| Legislativo | Produção/evidências, minutas, monitoramento, baseline, filas e revogação. | [C06](mandato-prime-legislative-contract.md) |
| Atuação política | Cadastro sem criar conta, diretório, raiz, projeção de recepção, relações e captação. | [C07](mandato-prime-political-contract.md) |
| Eventos | Inscrição, consentimentos, check-in, acervo privado, preparação de avisos e pesquisas operacionais fixas. | [C08](mandato-prime-events-contract.md) |
| IA e relatórios | Contexto mínimo/citado, perguntas sobre múltiplos exercícios, ausência preservada, relatórios privados e exportação assíncrona. | [C09](mandato-prime-briefs-contract.md) |

A implementação mantém Firebase/Callables e os ADRs aceitos. O ADR 020 foi aceito em 2026-12-09; a ativação coordenada não é presumida por este dossiê. O código não muda usuários, Auth, configurações ou flags remotos como parte dos testes.

## Inventário de transição

| Superfície | Tratamento antes da homologação |
| --- | --- |
| C03–C09 e perfil próprio | Fronteira v1/v2 em transação; sem fallback; grant e identidade atuais antes de resposta/publicação. |
| `createPerson`, equipe, grupos, finanças e demais Callables legadas adaptadas | Conta ou gabinete v2 recusados sem equivalência explícita. |
| Cadastro/conclusão pública e clique em grupos antigos | Guard lido na transação antes de gravar; tokens antigos não contornam o corte. |
| Provisionamento de administrador e isolamento histórico | Guard conferido antes de efeitos e nas transações. Perfis geridos não são sobrescritos. |
| Música/missas e sincronização financeira global por token | Sem escopo seguro por gabinete; bloqueadas na presença de guard v2 no projeto. Essa restrição conservadora alcança esses fluxos globais v1 em coexistência. |
| Instagram agendado | Conexão migrada é recusada antes de chamar o provedor. |
| WhatsApp | Login/contato atual e interseção de módulos/grants; não transforma propostas eleitorais em permissão legislativa. |
| E-mail legado | Política v2 cancela antes do envio; falha de leitura adia sem iniciar transporte. |
| SDK Firestore e Storage | Árvores privadas negadas; raw SDK legado fechado para v2/onboarding; bootstrap próprio preservado. |

A implantação real precisa pausar entradas e drenar tarefas antigas em andamento antes do corte. O bloqueio de novas entradas não cancela um efeito externo já iniciado. Esses passos são operação remota e não foram executados localmente. Planos, grants iniciais e vínculos reais exigem inventário do ambiente; o agente não infere atribuições a partir de nomes ou papéis legados.

## Verificações locais reproduzíveis

```bash
npm run check:docs
npm run lint
npm run check:build
npm run test:unit
npm run test:integration
```

Os roteiros unitário/integrado bloqueiam rede externa. A integração executa somente projetos demo/portas de emulador autorizados, incluindo regras reais do SDK. O build usa configuração pública de compilação; não é integração Firebase implantada. Evidências e contagens executadas ficam no [registro datado](../validation-log.md).

Os testes de ciclo completo encadeiam ativação, primeiro gestor, onboarding, plano/corte v2 e aceite de membro. Outros testes cobrem corrida, falha parcial, revogação, plano/backup divergente e rollback recusado depois de uso operacional. Identidade Auth, modelo, fonte externa, armazenamento/assinatura e transportes usam fixtures/ports locais quando aplicável; não constituem validação do provedor real.

## O que pertence à homologação remota

- Aprovar a passagem operacional/ADR e o inventário real; provisionar chaves independentes pela origem protegida. Não copiar valores para o repositório.
- Publicar versões correspondentes de Functions, regras e índices; configurar IAM, bucket, lifecycle e App Check. Gates permanecem desligados até a execução autorizada.
- Exercitar Firebase Auth real, dados oficiais, assinaturas/links Storage, triggers/schedulers e provedores com identidades/destinatários autorizados.
- Conferir drenagem e hashes antes de aplicar qualquer plano real; o executor entregue como ensaio é restrito ao emulador e não aplica migração remota.
- Verificar em HML a Callable C05 via adapter `lib/stitch-budget-source.ts`, com sessão e gabinete de teste autorizados; conferir telas/estados contra as respostas implantadas. A prévia TEST continua usando fixture e não comprova a integração real.

Nenhuma dessas operações foi feita neste trabalho. Deploy, migração, chaves, mensagens reais e homologação não são autorizados pela execução dos checks locais.

## Exclusões explícitas do escopo contratado

Este dossiê não promove funcionalidades excluídas dos contratos a RF concluído: busca facial sem decisão/fornecedor, comunicação livre/pesquisas customizadas, prova real de contato/transporte de participantes, benchmark histórico da Câmara, fontes/catálogos adicionais e política remota de retenção mantêm seus limites canônicos. Não há fallback de sucesso para essas capacidades. O backend local das operações contratadas e a completude integral do produto são afirmações distintas.

## E2E autenticado de Equipe em homologação

Preparação local da correção de App Check, em 04/12/2026. Este roteiro é a passagem de backend/ambiente ao frontend para `/gabinete/equipe`. A verificação desta correção foi local; nenhum estado atual de HML foi consultado ou alterado. A publicação histórica do projeto HML, registrada em [CI/CD](../ci-cd.md), não comprova que o C02 v2, a nova chave pública ou as contas abaixo estejam disponíveis hoje.

| Condição | Evidência disponível no repositório | Dependência de ambiente antes do E2E |
| --- | --- | --- |
| App Check no cliente | Adapter real inicializa reCAPTCHA v3 e auto refresh antes da chamada de Equipe. Build exige chave pública; CI a exporta do Environment. | Conferir par de chaves/registro do app web HML e domínios, cadastrar `FIREBASE_APP_CHECK_SITE_KEY`, reconstruir/publicar o bundle. Cadastro/valor atuais não comprovados. |
| App Check no backend | `mandatoTeam` declara `enforceAppCheck:true`. | Conferir versão implantada e comprovar recusa sem token válido; não relaxar a exigência. |
| Backend C02 v2 | Callable e handlers implementados/testados no emulador; gate tem padrão `false`. | Deploy autorizado de Functions/regras/índices; conferir configuração real de `MANDATO_TEAM_V2_ENABLED` e chave protegida `MANDATO_GOVERNANCE_CURSOR_KEY`. O estado remoto do gate não foi verificado. |
| Gabinete | Contrato exige tenant ativo e guard v2 pronto/convergido, versões, revisões, contagens e delegação explícitas. | Conferir ou provisionar gabinete sintético de teste autorizado. Não usar um gabinete real nem marcar convergência apenas para liberar a tela. Nenhum gabinete HML foi comprovado/provisionado nesta correção. |
| Gestor | Sistema conserva ações v1; quatro ações novas de administração de perfis são explícitas. | Conta Firebase Auth ativa, vínculo v2 coincidente e grants de equipe/perfis necessários ao teste, inclusive `gabinete.perfis.read`, criar/editar e atribuir quando exercitados. O nome gestor ou `platform_admin` não substitui esses grants. |
| Assessor restrito | Navegação e serviços autorizam por ações atuais, não pelo rótulo do perfil. | Segunda conta Auth ativa no mesmo gabinete, com perfil de consulta restrita e sem `gabinete.equipe.read`/`gabinete.perfis.read`. Nenhuma conta real foi criada/conferida nesta correção. |
| Prova já disponível | Revisão independente relatou 15 cenários C02 v2 aprovados no Firestore emulado; os registros locais também documentam regressões. | Isso não prova Firebase Auth real, token App Check, versão implantada nem E2E no navegador. |

### Preparação do gabinete de teste

Usar UIDs distintos para gestor e assessor, contas Auth habilitadas e credenciais entregues por canal privado. Se o aceite de convite for usado para criar o vínculo, o destinatário precisa de e-mail verificado. Não colocar credenciais, ID tokens, tokens App Check ou dados pessoais em fixtures, logs, screenshots ou handoffs.

Cada membro precisa de `active:true`, `policyVersion:2`, `tenantId` e `governanceTenantId` coincidentes, revisão válida e IDs canônicos de perfis privados. O gabinete usa status ativo; o guard precisa de catálogo v2, `state:ready`, `legacyConverged:true`, revisões, contagens reais e conjunto delegável conforme o [C02](mandato-prime-governance-contract.md#implementação-local-do-backend-v2). Perfis de sistema devem ser os canônicos. O responsável pelo ambiente valida esses dados; os helpers de emulador não são scripts de provisionamento remoto.

Para o assessor restrito, preferir um perfil personalizado de consulta orçamentária, sem grants de equipe/perfis. Para testar revogação com a tela já aberta, preparar adicionalmente um perfil temporário com **somente** `gabinete.equipe.read` e `gabinete.perfis.read`. Atribuí-lo ao assessor para essa etapa e revogá-lo depois pelo gestor, preservando o perfil restrito original. O perfil temporário não deve estar atribuído ao gestor, para não contornar a proteção de edição do próprio perfil. Não usar o perfil de gestor como atalho para essa etapa.

### Roteiro para o frontend

1. Conferir o SHA publicado do frontend e Functions, projeto/app web HML, domínio autorizado, chaves e gate. Usar o site HML publicado com Auth/Functions reais, sem fonte fixture ou Functions emuladas. Confirmar token App Check aceito e sessão Firebase válida antes dos casos funcionais.
2. Entrar como gestor. Abrir `/gabinete/equipe`, ler membros/perfis e exercer apenas as ações autorizadas do roteiro. Recarregar a rota diretamente para conferir que ela não depende de ter aberto outra página. Conferir respostas reais da Callable, sem registrar cabeçalhos ou tokens.
3. Usar Sair e conferir término da sessão Auth e fechamento de conteúdo/listeners privados. Com sessão encerrada, abrir a URL privada novamente; a tela não pode reaparecer a partir de cache. A apresentação e a ação Sair são responsabilidade da correção frontend paralela.
4. Entrar como assessor restrito. Conferir ausência de Equipe na navegação e abrir `/gabinete/equipe` pela URL/histórico. O conteúdo privado de Equipe não deve montar nem aparecer brevemente; a recusa ou redirecionamento seguro deve seguir o contrato visual. Uma chamada direta de leitura de equipe/perfis, **com Auth e App Check válidos**, deve receber `permission-denied/ACTION_FORBIDDEN`. Não confundir erro de App Check/gate com prova de autorização granular.
5. Pelo gestor em outra sessão, atribuir o perfil temporário de leitura. No assessor, revalidar a projeção e abrir Equipe em leitura. Não devem surgir capacidades de escrita. Obter revisões atuais antes de cada alteração para não confundir conflito de revisão com revogação.
6. Ainda com a página aberta, o gestor remove os grants do perfil temporário ou a atribuição correspondente, usando as revisões atuais. Conferir aumento de `policyRevision`; a revisão do membro pode permanecer igual quando só a definição do perfil muda. No assessor, forçar retorno à aba/revalidação e conferir fechamento do conteúdo, descarte de resposta tardia e ausência de nova leitura de Equipe. A janela de revalidação segue o [contrato C02](mandato-prime-governance-contract.md#projeção-do-painel-superior). Repetir a leitura direta deve ser negado pelo backend, mesmo com a sessão Auth ainda válida.
7. Fazer o negativo de atestação: requisição à Callable sem App Check válido deve ser recusada antes do handler. Não desligar a exigência ou publicar debug token para obter sucesso. O teste de grant do passo anterior é separado deste negativo.
8. Registrar ambiente, SHA, IDs/revisões sanitizados, resultados e falhas. Restaurar somente o estado de teste autorizado e retirar o perfil temporário ao concluir. Sem credenciais nos artefatos. Não declarar E2E integrado aprovado se algum passo usou fixture ou se App Check/Auth/backend reais não foram comprovados.

As dependências remotas acima estão registradas para execução autorizada posterior. Esta preparação não autorizou nem executou cadastro de provedor, atualização de Environment variables, deploy, habilitação de gates, criação de contas ou aplicação de migração em HML.

### Verificação local anterior à homologação

A ordem do fluxo de demonstração mantém homologação por último. O ensaio [com Auth e Firestore emulados](../testing.md#login-convite-e-onboarding-com-auth-local) complementa os testes anteriores de identidade simulada: usa cadastro/login do SDK Firebase, núcleo de sessão e handlers reais, mas conserva transporte local direto e não testa App Check.

A perda de acesso é exercitada exclusivamente pelo perfil temporário do assessor, sem alterar gestor/perfil de sistema e sem encerrar a sessão Auth para mascarar a revogação. As telas podem avançar com seus contratos e testes locais, sem depender de provisionamento remoto para essa demonstração. Este ensaio não transfere aceite visual, não habilita gates e não remove nenhum pré-requisito do E2E autenticado em HML descrito acima.

## Plataforma Mandato C10 local

[Contrato C10 v1.1.0](mandato-prime-platform-billing-contract.md), implementado em `functions/src/mandato-platform-billing.ts`, com teto na política comum e calendário em `mandato-plan-entitlements.ts`. A implantação/ativação pertence ao superadmin e não depende do aceite; o vínculo posterior exige identidade verificada e UID livre. Callables administrativas e de aceite são distintas. Faturamento é manual, auditado e sem gateway; emissão mensal explícita/reexecutável, sem scheduler. [Evidência final de validação](../validation-log.md#2026-12-06--plataforma-mandato-c10-planos-implantação-e-faturamento): 948 testes unitários e 353 casos de integração local, Functions build/docs/lint. Integração de telas, transporte Callable/Auth/App Check real e homologação remota continuam etapas distintas. A implementação não altera Campanha nem autoriza publicação.
