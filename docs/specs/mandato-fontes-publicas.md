# Spec: Mandato e Fontes Públicas

**Status:** Aceita
**Versão:** 1.0
**Relacionado a:** ADR 006 — Evidência de fontes oficiais

## 1. Contexto

O modo mandato apresenta resultados eleitorais, território, agenda, propostas, atividade parlamentar, comunicação e retratos com dados do TSE, Câmara, Senado e STF.

## 2. Objetivo

Disponibilizar evidências públicas relacionadas ao candidato/parlamentar do tenant, preservando fonte, período e limitações.

## 3. Escopo

**Incluso:**
- resultados históricos e recortes territoriais;
- agenda pública e privada;
- propostas e documentos oficiais;
- votos, leis, discursos, menções e fotos;
- navegação geográfica Brasil/UF/município ou RA.

**Fora de escopo:**
- afirmar exercício efetivo do cargo a partir de resultado eleitoral;
- afirmar presença a partir da existência de evento;
- completar lacunas de fonte com inferência;
- publicar dados pessoais desnecessários em snapshots.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Consultas vinculadas ao parlamentar devem resolver a identidade pelo tenant autorizado. |
| RF02 | Resultado deve informar fonte, escopo temporal e avisos de cobertura parcial. |
| RF03 | Falha de uma fonte não deve ser exibida como ausência factual. |
| RF04 | Snapshot público não deve conter CPF, contato, nascimento ou identificador pessoal desnecessário. |
| RF05 | Foto deve ser validada por eleição, território e identificador, sem substituição por outra pessoa. |
| RF06 | Agenda de sete dias deve preservar falhas por dia e aceitar resultado parcial. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Fonte de um dia da agenda falha
  Dado que o usuário consulta sete dias
  Quando ao menos um dia responde e outro falha
  Então os eventos disponíveis são retornados
  E a falha é apresentada como aviso explícito

Cenário: Cliente tenta consultar comunicação de outro parlamentar
  Dado que o tenant possui identidade parlamentar cadastrada
  Quando o navegador envia outro nome
  Então o backend substitui o nome pela identidade do tenant
```

## 6. Contrato de API

```yaml
callable mandatePublicData
  body: { action, tenantId?, source?, date?, days?, uf?, municipality?, period?, id?, year? }
  response: { rows?, scope?, warnings?, checkedAt?, photoUrl?, document? }
  errors: [unauthenticated, permission-denied, invalid-argument, not-found, unavailable, resource-exhausted]
```

## 7. Regras de Negócio / Guardrails

- identidade livre enviada pelo cliente é apenas filtro quando a ação não é vinculada ao tenant;
- paginação, período, território e fonte devem aparecer no resultado;
- data URL de foto possui limite de tamanho e cache temporário;
- ausência de transcrição não prova ausência de participação;
- links de documentos devem apontar para domínios oficiais validados.

## 8. Fora de alçance / Riscos conhecidos

- No código atual, apenas `action=communication` impõe explicitamente a identidade do tenant; outras ações autenticadas aceitam parâmetros livres. Validar a intenção de produto e alinhar código/spec.
- Catálogos estáticos exigem processo de atualização e verificação de proveniência.
- A cobertura histórica varia por eleição e fonte.
