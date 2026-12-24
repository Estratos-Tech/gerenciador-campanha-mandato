# Contrato de acesso do Mandato Prime — v1

## Escopo e condição de consumo

Este é o contrato canônico da primeira entrega: autenticação → resolução do gabinete → liberação da entrada. Define a integração antes de iniciar o novo frontend. Firebase Auth continua responsável pela identidade; a Callable resolve o acesso com o cadastro persistido. Não introduz outro provedor, arquitetura ou migração de contas.

A implementação é local e aditiva. A liberação de consumo depende das verificações deste documento e da disponibilidade da Callable no ambiente escolhido. O avanço das telas segue as [regras do frontend](../../AGENTS.md#avanço-do-frontend-por-etapa).

Fontes executáveis:

- [Tipos de transporte](../../functions/src/mandato-access-contract.ts).
- Exportação dos tipos para frontend, somente `import type`, sem dependência de runtime servidor.
- [Resolução de acesso](../../functions/src/mandato-access.ts).
- [Registro da Callable](../../functions/src/index.ts).
- [Testes do contrato](../../functions/test/mandato-access.test.cjs).

Restrições arquiteturais: [Firebase](../adr/ADR-004-plataforma-firebase-gerenciada.md), [Callables](../adr/ADR-005-monolito-modular-e-api-callable.md) e [isolamento](../adr/0002-multi-tenant-boundary.md). Autorização operacional e limitações legadas: [Modelo de segurança](../security-model.md).

## Decisões de domínio

A correção expressa do usuário substitui a previsão N:N de RF-01 e RN-07: um gabinete possui vários assessores; cada assessor possui um único `users/{uid}.tenantId`. Não há lista de vínculos nem seleção de mandatos para o assessor. Alterar o vínculo não faz parte do login.

Administrador da plataforma é uma exceção administrativa explícita, não um assessor com vários vínculos. Exige simultaneamente perfil ativo, `role=admin`, escopo completo e `platformRole=platform_admin`. E-mail, nome ou campos enviados pelo navegador não conferem esse papel.

Nesta versão, os papéis legados são `admin` e `leader`; os escopos são `full` e `territory_agenda`. Ausência de escopo preserva a interpretação legada `full` somente na projeção de entrada. Não concede ações novas. `territory_agenda` não equivale a recepção.

RF-04/RN-08 (múltiplos perfis e permissões por ação) seguem o [contrato C02 v2](mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação). Este DTO resolve somente a entrada. Um papel desconhecido é recusado nesta versão.

## Operação

- Nome: `getMandatoAccess`.
- Transporte: Firebase Callable v2, região `southamerica-east1`.
- Identidade: `request.auth.uid`, verificada pelo Firebase. Não aceita UID, senha ou token dentro do payload.
- Entrada normal do assessor: `{}`. `null`/payload omitido normalizam para `{}` por compatibilidade.
- Entrada administrativa opcional: `{ "tenantId": "gabinete-exemplo" }`.
- `tenantId`, quando presente, é string de 1 a 100 caracteres ASCII alfanuméricos, `_` ou `-`. Demais campos são rejeitados.
- Perfil e tenant são relidos em cada chamada; não altera documentos, sessão ou cadastro.

Usuário comum pode omitir o tenant ou repetir o próprio. Qualquer seleção diferente é negada antes da leitura do gabinete solicitado. Perfil deve ter `active === true`. Tenant deve ter `status === 'active'`; inexistente, pausado e onboarding não liberam entrada. Modo, quando presente, deve ser `campaign` ou `mandate`; ausência mantém compatibilidade `campaign`.

## Resposta de sucesso

O SDK retorna o objeto abaixo em `result.data`:

```json
{
  "version": 1,
  "uid": "usuario-exemplo",
  "linkedTenantId": "gabinete-exemplo",
  "platformAdmin": false,
  "legacy": { "role": "admin", "accessScope": "full" },
  "capabilities": ["workspace.enter"],
  "workspace": { "tenantId": "gabinete-exemplo", "systemMode": "mandate", "authorizationMode": "legacy" }
}
```

| Campo | Contrato |
| --- | --- |
| `version` | Literal `1`; versão desconhecida bloqueia a nova interface até compatibilização. |
| `uid` | Identidade da sessão usada na chamada. |
| `linkedTenantId` | Vínculo único persistido ou `null` para administrador global sem vínculo. |
| `platformAdmin` | Papel administrativo global resolvido pelo servidor. |
| `legacy` | Projeção de compatibilidade; não é catálogo de perfis ou grants. |
| `capabilities` | Somente `workspace.enter` e/ou `platform.enter`. Nunca concede leitura, edição, exportação ou disparo. |
| `workspace` | Contexto efetivo autorizado ou `null`; não é cadastro completo do gabinete. |
| `workspace.authorizationMode` | `legacy` ou `c02-v2` para membro operacional de Mandato. Campanha e Plataforma mantêm seus próprios fluxos. |

Administrador global sem gabinete e sem seleção recebe `platform.enter` e `workspace:null`. Se selecionar gabinete ativo, recebe também `workspace.enter`; `linkedTenantId` não é modificado pela seleção. Se houver vínculo e ele estiver indisponível, a chamada sem seleção falha; esta versão não cria fallback automático ao console.

O servidor resolve `authorizationMode` na mesma leitura transacional do membro e do gabinete. `legacy` exige versão ausente ou 1 tanto no membro quanto no guard. `c02-v2` exige versão 2 no membro e no guard, vínculo coincidente, catálogo v2 e guard pronto e convergido. Transição em curso, vínculo inconsistente ou versão desconhecida retornam `failed-precondition/TENANT_UNAVAILABLE`. A SPA exige o campo para membros de Mandato e usa a projeção C02 v2 para todas as rotas privadas quando esse modo é confirmado. Falha da projeção mantém o conteúdo fechado. A entrada legada continua disponível para membros cujo modo `legacy` está confirmado, inclusive se a Callable C02 v2 estiver desligada.

Não retornar e-mail, telefone, documentos, finanças, credenciais ou cadastro integral. A resposta não é token e não pode ser reenviada como prova de autorização. Cada operação posterior revalida suas permissões no backend/regras.

## Erros e comportamento do frontend

Erros de negócio usam mensagem genérica, `HttpsError.code` e `details.reason`. O SDK Web prefixa o código com `functions/`.

| Código Firebase | `details.reason` | Tratamento esperado |
| --- | --- | --- |
| `unauthenticated` | `AUTH_REQUIRED` | Limpar contexto de acesso e solicitar autenticação válida. |
| `invalid-argument` | `INVALID_REQUEST` | Bloquear entrada; indicar falha da solicitação, sem repetir payload inválido. |
| `permission-denied` | `PROFILE_UNAVAILABLE` | Perfil inexistente/inativo: informar acesso não liberado e oferecer sair. |
| `permission-denied` | `PROFILE_UNSUPPORTED` | Perfil/escopo incompatível: bloquear e orientar contato com administração. |
| `permission-denied` | `TENANT_FORBIDDEN` | Bloquear seleção/acesso; não revelar dados do outro gabinete. |
| `failed-precondition` | `TENANT_UNBOUND` | Orientar regularização do vínculo; não mostrar lista ou criar gabinete. |
| `failed-precondition` | `TENANT_UNAVAILABLE` | Gabinete indisponível: bloquear; não distinguir inexistente de inativo. |

Falhas de rede, timeout, infraestrutura ou erro desconhecido não são negação confirmada nem ausência de dados. Exibir indisponibilidade genérica com tentar novamente/sair, sem renderizar área privada nem entrar pelo fluxo legado como fallback. Não mostrar erro bruto, stack ou documentos. Erros de credenciais do Firebase Auth ocorrem antes da Callable e devem usar mensagem genérica sem enumerar contas.

## Sequência e estados do login

1. Restaurar ou autenticar a sessão Firebase pelo fluxo existente. Não coletar senha duas vezes nem persistir senha manualmente.
2. Com usuário autenticado, chamar `getMandatoAccess({})`; aguardar a resposta antes de montar conteúdo operacional ou iniciar listeners privados da nova interface.
3. Validar versão/estrutura da resposta e a correspondência de `uid` com a sessão ainda vigente. Sucesso de requisição antiga após logout/troca de sessão não libera entrada.
4. Liberar contexto de gabinete somente com `workspace.enter` e `workspace` não nulo; usuário comum deve ter `linkedTenantId === workspace.tenantId`. Console exige `platformAdmin` e `platform.enter`.
5. Aplicar os controles operacionais existentes: entrada no gabinete não autoriza todas as rotas e ações. Redirecionamento de URL não amplia acesso.

Estados distintos: `restoring-session`, `signed-out`, `signing-in`, `resolving-access`, `ready-workspace`, `ready-platform`, `blocked` e `unavailable`. Formulário indica progresso e impede submissões concorrentes. Erro mantém campos não secretos apropriados e mensagem acessível. Não renderizar flash de dashboard durante a resolução.

Na entrada Stitch real, o adapter firebase-mandato-session.ts prepara explicitamente `browserLocalPersistence` do Firebase Auth antes de observar a identidade ou autenticar. Recarregar na mesma origem restaura a identidade pelo SDK e refaz C01/C02; o DTO de acesso e os grants permanecem em memória e não são usados como autoridade persistida. A senha não é salva pelo aplicativo. Falha de armazenamento mantém a entrada fechada e pede permissão de armazenamento ao usuário, sem fallback silencioso para uma sessão volátil. O teste firebase-auth-persistence.browser.mjs cobre recarga, revalidação e logout com SDK real e transporte externo inteiramente sintético/bloqueado.

No Next.js, o SDK compartilha a identidade entre página e worker por IndexedDB conforme o [ADR 065](../adr/ADR-065-ssr-emendas.md). Dados financeiros e grants permanecem em memória.

Logout limpa contexto e listeners em memória, além de encerrar a sessão Firebase. Invalidar contexto em troca de usuário/gabinete efetivo; respostas assíncronas carregam a identidade da requisição e são descartadas se ela mudou. Não reutilizar o DTO em localStorage como autorização. Preferência visual de tema pode persistir separadamente.

## Compatibilidade e liberação

A Callable nova não corrige nem substitui automaticamente verificações legadas das outras funções ou regras. Permanecem riscos identificados no handoff backend (`../../work/mandato-prime/backend-handoff.md`, pendente de consolidação no Git); não confundir a existência deste contrato com conclusão da migração de segurança.

Antes de apontar a nova tela ao backend real, confirmar função disponível no projeto/emulador correto. Função ausente é indisponibilidade, nunca motivo para bypass. Sem autorização explícita não executar deploy, migração remota, criação de contas ou mudanças de provedor. Cenários controlados precisam ser identificados como simulados.

O login consome este contrato v1. Perfis granulares, recepção, convites e onboarding seguem seus contratos específicos.

## Verificação mínima

Backend: sucesso com perfil/tenant ativos; sem sessão; payload inválido/elevação; outro gabinete sem leitura; perfil ausente/inativo/incompatível; tenant ausente/pausado/onboarding; vínculo ausente; líder e escopo territorial; administrador global explícito; revalidação após revogação; falha de infraestrutura sem sucesso.

Frontend, quando retomado: login e restauração → resolução → entrada; cada erro acima; função indisponível sem fallback; logout/troca de sessão durante requisição; versão desconhecida; bloqueio de acesso direto; temas claro/azul escuro e desktop/mobile. Testes controlados não comprovam regras remotas. E2E com backend de teste deve ser executado em ambiente isolado autorizado, sem fabricar credenciais ou alterar HML/produção.

Comando local do contrato:

```bash
npm --prefix functions run build
node --test functions/test/mandato-access.test.cjs
npm run check:docs
```
