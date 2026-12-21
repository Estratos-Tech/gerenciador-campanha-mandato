# ADR 0001 — Repositório como fonte única de verdade

- Estado: aceito
- Data: 2026-10-31

## Contexto

O sistema possui regras críticas de tenant, finanças e fontes oficiais distribuídas entre frontend, backend, regras do Firebase, testes e documentos datados. Manter uma especificação principal em ferramenta externa criaria cópias sem versionamento conjunto com o código.

## Decisão

O repositório Git é a fonte única de verdade. Código, configuração, regras, testes e documentação versionada formam um conjunto. `docs/README.md` é o índice oficial e define documentos canônicos por assunto.

Relatórios de deploy e teste externo são evidências históricas. Eles não substituem regras permanentes de módulo. Decisões estruturais são registradas em ADR.

## Consequências

- Mudanças de comportamento precisam atualizar documentação e testes no mesmo conjunto de alterações.
- Documentos externos podem servir para colaboração, mas devem apontar para o repositório e não duplicar regras normativas.
- Divergências devem ser tratadas como defeitos.
- Revisões de código passam a incluir impacto documental.

O [ADR 070](ADR-070-stitch-fonte-visual.md) substitui parcialmente esta decisão somente quanto à autoria visual: Stitch é a fonte da apresentação, com exportações rastreáveis no Git. Os demais domínios permanecem sob a autoridade deste repositório.
