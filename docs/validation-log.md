# Registro de validações

Este arquivo indexa evidências datadas. A especificação vigente está nos documentos de módulo; uma validação antiga não garante o estado atual.

## 2026-10-31 — Estrutura documental

- Criado índice canônico da documentação.
- Separadas especificação, decisão arquitetural e evidência histórica.
- Registradas decisões iniciais sobre fonte de verdade, tenant e confirmação financeira.
- Adicionado `npm run check:docs` para verificar documentos canônicos e links locais.
- Configurado GitBook com raiz em `docs/`, página inicial e navegação explícita em `SUMMARY.md`.

## Registros anteriores preservados

- [Emendas e pesquisa legislativa](emendas-e-pesquisa-legislativa.md): implementações, testes e verificações externas de outubro de 2026.
- [Fontes públicas do mandato](mandato-fontes-publicas.md): verificações de propostas e comunicação.
- [Layout e histórico do mandato](mandato-layout.md): validações de interface, mapas, fotos e histórico eleitoral.

Esses arquivos contêm detalhes úteis de execução e contexto. Regras permanentes extraídas deles estão resumidas nos documentos normativos de módulo.

## Modelo de entrada

```markdown
## AAAA-MM-DD — título

- Ambiente: local, homologação ou produção.
- Versão/commit: identificador, quando disponível.
- Escopo: componentes e integrações testados.
- Procedimento: comandos ou cenário executado.
- Resultado: aprovado, parcial ou falhou.
- Limitações: o que não foi testado ou depende de terceiro.
- Dados: somente identificadores não sensíveis.
```
