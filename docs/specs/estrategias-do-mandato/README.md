# Estratégias do Mandato

Documentação de desenvolvimento da rota `/estrategias`, acessível no menu
**Território, Eleitoral & Estratégia** como **Estratégias do Mandato**.

## Entregas

- [Encomenda visual ao Stitch](stitch.md)
- [Plano de engenharia](engenharia.md)
- [Ficha da rota](estrategias.md)
- [Backlog local para o Trello](cartoes-trello.json)
- [Contrato canônico de Estratégia, IA e Analytics](../estrategia-e-instagram.md)

## Ordem recomendada

1. **EST01-01 · Stitch:** aprovar a visão geral, estados de carregamento/erro,
   cartões de prioridade e interação de geração de plano.
2. **EST01-INT · Integração Codex:** receber o ZIP aprovado, revisar o diff
   contra a base anterior e a árvore local e incorporar apenas a task EST01.
3. **EST01-02 · Engenharia Codex:** trocar fixtures e `/api/ai/coach` pelo
   contrato `strategy`/`bootstrapAdmin`, aplicar permissões e validar testes.

O cartão permanece único no Trello; as três etapas são checklists dependentes.
A pessoa responsável faz um commit por etapa após receber o resumo, arquivos,
verificações e mensagem sugerida.

## Lacunas de evidência

- Não foi observada uma prévia Stitch versionada nem um ZIP de referência.
- A tela atual não demonstra ainda o backend `handleCampaignStrategy`.
- Os números exibidos nos três cartões são fixtures da interface e não devem ser
  tratados como dados eleitorais ou financeiros reais.
