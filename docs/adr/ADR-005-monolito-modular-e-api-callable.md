# ADR 005 — Monólito modular com API baseada em Firebase Callable

**Status:** Aceito

## Contexto

O frontend acessa dados simples diretamente no Firestore e concentra operações privilegiadas em Cloud Functions. Funcionalidades mais recentes possuem módulos próprios em `functions/src/`, enquanto operações históricas permanecem no grande `functions/src/index.ts`. Várias capacidades são multiplexadas por campos como `action`, `namespace`, `musicAction` e `reimbursementAction`.

**[INFERIDO]** O histórico não explica por que uma única callable (`createPerson`) passou a rotear campanha, conformidade, emendas, comunicação, reembolsos e música.

## Decisão

Manter um único produto e um único backend implantável, organizado por módulos internos. Usar Firebase Callable como contrato predominante com o frontend, com endpoints HTTP apenas para webhooks e integrações servidor-a-servidor. Operações simples autorizadas pelas regras podem usar Firestore diretamente.

## Consequências

### Positivas

- um deploy e um modelo de identidade atendem todos os módulos;
- módulos compartilham tenant, auditoria e integrações;
- callables transportam a identidade Firebase automaticamente;
- a extração gradual de módulos preserva compatibilidade com a interface existente.

### Negativas e dívidas

- `functions/src/index.ts` concentra milhares de linhas e muitos motivos de mudança;
- contratos multiplexados são difíceis de descobrir, versionar e tipar;
- opções de memória, timeout e segredos da callable mais ampla são aplicadas a ações que não precisam delas;
- autorização é reimplementada em diversos handlers e já apresenta inconsistências;
- não existe catálogo de schemas de entrada/saída gerado ou validado em runtime.
