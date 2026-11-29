# Módulo Plataforma

## Objetivo

Administrar clientes, modos do produto, identidade eleitoral/parlamentar, marca, status, acesso inicial e equipe sem romper o isolamento entre tenants.

## Acesso

Somente `platform_admin` pode listar e administrar todos os tenants. Administradores de cliente operam exclusivamente o próprio tenant. Provisionamento de conta e mudança de status são operações privilegiadas, mesmo quando iniciadas pela interface.

## Dados principais

- `tenants`: cadastro do cliente, modo, status, identidade e marca.
- `users`: perfil de acesso, papel, escopo, tenant e vínculo de liderança.
- `auditLogs`: rastreabilidade das operações administrativas.

## Ciclo do tenant

1. Cadastro em `onboarding` com identidade de campanha ou mandato.
2. Provisionamento do administrador inicial pelo backend.
3. Ativação após configuração e validação.
4. Operação em modo `campaign` ou `mandate`.
5. Pausa bloqueia o acesso operacional normal sem apagar dados.

Troca de modo, identidade oficial ou tenant de um usuário pode alterar grande parte do alcance funcional e exige revisão dos dados relacionados. Não deve ser tratada como simples preferência visual.

## Regras

- Identidade eleitoral/parlamentar deve vir de catálogo oficial ou seleção validada.
- Email de administrador e vínculo de tenant são validados no provisionamento.
- Senhas não são persistidas em Firestore nem registradas em logs.
- Usuário não pode elevar o próprio `platformRole` ou mover-se para outro tenant.
- Dados de cobrança administrativa não concedem permissões operacionais.
- Pausar ou reativar tenant deve preservar auditoria.
- Operações de bootstrap precisam ser idempotentes ou recusar estado incompatível de forma explícita.

## Implementação e testes

Plataforma, configurações e fluxos públicos adotam o [sistema visual B2](../design-system.md). A camada visual mantém a identidade do cliente fornecida pelo domínio e não participa do provisionamento, da resolução de tenant ou da disponibilidade das operações privilegiadas.

- Interface: `app/platform-admin-view.tsx` e áreas administrativas de `app/production-page.tsx`.
- Backend: `bootstrapAdmin`, `bootstrapTenantIsolation`, `provisionTenantAdmin` e `createStaff` em `functions/src/index.ts`.
- Regras: `firestore.rules`.
- Tipos: `Tenant`, `UserProfile`, `PlatformRole` e `SystemMode` em `lib/campaign-types.ts`.
