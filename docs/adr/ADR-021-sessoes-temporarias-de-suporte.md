# ADR 021 — Sessões temporárias de suporte da plataforma

- Estado: aceito
- Data: 2026-12-05
- Substitui: nenhum; complementa os ADRs 0002, 004, 005, 008 e 020.

## Contexto

O superadmin precisa auxiliar um gabinete sem alterar o vínculo permanente `users/{uid}.tenantId` nem receber acesso irrestrito implícito. A entrada C01 é uma projeção de navegação; ela não substitui a autorização operacional. A solução precisa restringir cada sessão a um gabinete, duração, justificativa e permissões conhecidas, com revogação e trilha de auditoria.

## Opções consideradas

- Acesso global permanente: simples, mas rompe isolamento e amplia exposição de dados.
- Reassociar temporariamente o perfil do superadmin: altera identidade persistida, causa corridas entre abas e pode deixar acesso residual.
- Sessão temporária validada pelo backend: preserva o vínculo original e permite conferir tenant, prazo e permissão em cada operação; exige integração explícita nos consumidores.

## Decisão

Adotar sessões de suporte explícitas e temporárias, vinculadas ao UID do superadmin e a um único gabinete ativo. A criação exige justificativa, prazo curto, e uma lista não vazia de permissões C02 canônicas permitidas para o gabinete. O backend valida a sessão em cada Callable, registra o uso e oferece revogação imediata. O navegador mantém o token somente em memória.

Uma sessão de suporte não altera perfil, vínculo, `platformRole` ou membership. Não autoriza acesso direto ao Firestore/Storage nem contorna estado do gabinete, guards C02, consentimento, isolamento ou validação específica da ação. A regra de App Check no ingresso do console da plataforma foi atualizada pelo [ADR 022](ADR-022-app-check-plataforma.md); as chamadas operacionais `mandatoTeam` continuam exigindo App Check. Um consumidor sem integração de suporte nega a operação. A primeira superfície cobre apenas Callables C02 v2 explicitamente adaptadas; telas legadas que acessam Firestore diretamente continuam fechadas até migração própria.

## Consequências

- O catálogo C02 permanece a fonte única de permissões; não se aceitam ações enviadas fora dele.
- Sessões expiradas ou revogadas deixam de autorizar imediatamente, sem depender do estado visual do navegador.
- Início, revogação e operações autorizadas deixam evidência auditável sem armazenar token em claro.
- Callables, navegação e telas precisam propagar o token em memória e revalidar grants no servidor.
- Nenhuma sessão de suporte autoriza implantação, ações externas ou mudança de dados além das permissões selecionadas.
- O acesso aos módulos legados demanda adaptação posterior por ação; não há fallback para papel admin.

A autoridade global de plataforma foi revista pelo [ADR 041](ADR-041-superadmin-iam.md); os demais limites deste ADR permanecem. O corte remoto ocorre separadamente.
