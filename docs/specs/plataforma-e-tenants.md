# Spec: Plataforma e Gestão de Tenants

**Status:** Aceita
**Versão:** 1.0
**Relacionado a:** ADR 0002 — Isolamento multi-tenant; ADR 004 — Plataforma Firebase

## 1. Contexto

O mesmo produto atende clientes em modo campanha ou mandato. Firebase Auth fornece a identidade e `users/{uid}` associa papel, escopo, estado e `tenantId`; `tenants/{tenantId}` guarda estado, marca e identidade eleitoral/parlamentar.

## 2. Objetivo

Provisionar e administrar clientes e usuários sem permitir elevação de privilégio ou acesso cruzado entre tenants.

## 3. Escopo

**Incluso:**
- cadastro, onboarding, ativação e pausa de tenant;
- provisionamento do administrador inicial e equipe;
- configuração de modo, marca e identidade oficial;
- auditoria de operações administrativas.

**Fora de escopo:**
- faturamento da plataforma;
- provisionamento automático de projetos Firebase independentes;
- migração automática de dados ao trocar modo ou identidade.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Somente `platform_admin` pode administrar múltiplos tenants. |
| RF02 | O administrador do tenant deve operar somente o próprio tenant. |
| RF03 | Tenant pausado deve perder acesso operacional normal sem exclusão dos dados. |
| RF04 | Usuário deve possuir perfil ativo, papel, escopo e `tenantId` persistidos. |
| RF05 | Provisionamento deve impedir que uma conta existente seja movida silenciosamente para outro tenant. |
| RF06 | Mudanças administrativas devem gerar registro auditável com ator e tenant. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Administrador de tenant tenta administrar outro cliente
  Dado que o usuário é administrador ativo do tenant A
  Quando solicita alteração de um usuário ou registro do tenant B
  Então a operação é recusada sem revelar dados do tenant B

Cenário: Plataforma pausa um tenant
  Dado que o tenant está ativo
  Quando um platform_admin altera seu estado para pausado
  Então os dados são preservados
  E operações normais do tenant passam a ser recusadas
```

## 6. Contrato de API

```yaml
callable bootstrapTenantIsolation
  body: { action, tenantId?, ...migrationData }
  response: { ok, tenantId, updated?, alreadyTagged? }
  errors: [unauthenticated, permission-denied, invalid-argument]

callable provisionTenantAdmin
  body: { tenantId, name, email, password, ...tenantData }
  response: { ok, uid, email, created }
  errors: [unauthenticated, permission-denied, invalid-argument, already-exists]

callable createStaff
  body: { action?, name?, email?, password?, role?, accessScope?, sourceId? }
  response: { uid?, leaderId?, sourceId?, ok? }
  errors: [unauthenticated, permission-denied, invalid-argument, not-found]
```

## 7. Regras de Negócio / Guardrails

- autorização deriva de Auth + perfil persistido, nunca só do payload;
- toda leitura/mutação por ID deve comparar o `tenantId` do alvo antes de agir;
- alteração de modo ou identidade oficial exige análise dos dados dependentes;
- email ou nome não deve substituir permissão explícita;
- senha nunca é persistida no Firestore ou em log.

## 8. Fora de alçance / Riscos conhecidos

- Há exceções legadas de superusuário por email e acesso musical por nome.
- O fallback para `ulissis-lima-2026` oculta perfis sem `tenantId` e deve ser migrado.
- Handlers históricos não aplicam uniformemente estado do tenant e vínculo do alvo; ver `plano-de-acao.md`.
