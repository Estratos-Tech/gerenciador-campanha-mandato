# Spec: Campanha, Rede e Mobilização

**Status:** Aceita
**Versão:** 1.0
**Relacionado a:** Spec Plataforma e Gestão de Tenants; ADR 0002

## 1. Contexto

O modo campanha organiza origens, lideranças, apoiadores/eleitores, grupos, engajamentos, agenda e observações territoriais. A árvore é representada por `rootLeaderId`, `parentId`, `referrerPersonId`, `ancestorIds` e `depth`.

## 2. Objetivo

Cadastrar e mobilizar pessoas mantendo origem, hierarquia, consentimento operacional e isolamento por tenant.

## 3. Escopo

**Incluso:**
- cadastro público e administrativo de pessoas;
- convites, links de indicação e complementação cadastral;
- gestão de lideranças, grupos, agenda e observações comunitárias;
- importação/auditoria de bases históricas autorizadas.

**Fora de escopo:**
- inferência de intenção de voto;
- transferência silenciosa de pessoas entre tenants;
- garantia de entrega por canais externos.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Cadastro deve resolver tenant e origem válidos antes de criar a pessoa. |
| RF02 | Líder deve ler e alterar apenas registros de sua árvore autorizada. |
| RF03 | CPF e telefone devem ser validados e duplicidades não podem ser conciliadas silenciosamente. |
| RF04 | Links públicos devem expirar ou ser revogáveis quando contiverem token de complementação. |
| RF05 | Redistribuição de liderados deve validar origem, destino e pessoas no mesmo tenant. |
| RF06 | Exclusão administrativa deve inativar o cadastro e preservar auditoria. |
| RF07 | Importações devem oferecer auditoria prévia e limitar operações em lote. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Líder consulta sua rede
  Dado que o líder está ativo e vinculado ao tenant A
  Quando consulta apoiadores
  Então recebe somente pessoas do tenant A vinculadas à sua raiz

Cenário: Administrador redistribui pessoa para outro tenant
  Dado que a pessoa pertence ao tenant A
  E a liderança de destino pertence ao tenant B
  Quando o administrador do tenant A solicita a redistribuição
  Então a operação é recusada e nenhum registro é alterado
```

## 6. Contrato de API

```yaml
callable registerPublic
  body: { name, phone, participation, inviterSlug, neighborhood?, churchCommunityId? }
  response: { personId, displayId, referralSlug?, personalUrl?, groupClickUrl? }
  errors: [invalid-argument, not-found, already-exists, failed-precondition]

callable getInvitation
  body: { inviterSlug }
  response: { active?, inviterName?, sourceName?, tenantId?, branding? }
  errors: [invalid-argument]

callable createPerson
  body: { action?, name?, phone?, participation?, sourceId?, parentId?, ...actionData }
  response: { personId?, ok?, ...actionResult }
  errors: [unauthenticated, permission-denied, invalid-argument, not-found, already-exists]

callable createGroup
  body: { name, capacity?, sourceId?, ...groupData }
  response: { id, slug?, ...groupData }
  errors: [unauthenticated, permission-denied, invalid-argument]
```

## 7. Regras de Negócio / Guardrails

- ID de documento não prova pertencimento; validar `tenantId` do documento carregado;
- campos de árvore derivados só podem ser calculados a partir de registros do mesmo tenant;
- operações destrutivas exigem autenticação recente quando previsto;
- imports e reconciliações devem ser idempotentes e produzir conflitos revisáveis;
- dados pessoais e tokens não entram em logs.

## 8. Fora de alçance / Riscos conhecidos

- O endpoint `createPerson` agrega ações de domínios distintos e não possui schema único.
- Há caminhos administrativos sem verificação explícita do tenant do alvo.
- Arrays históricos de importação vazios continuam compilados; confirmar se são extensões previstas ou código obsoleto.
