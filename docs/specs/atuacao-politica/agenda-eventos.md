# Agenda de Eventos

**Entrada no menu** `/agenda-eventos`. **Destino da jornada** `/eventos`.

A lista importada calcula lotação com fixtures e abre o mesmo destino em todos os cards.

## Cartão do Trello e checklists por etapa

Um cartão **AP07 · Agenda de Eventos** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP07-01 · Agenda de Eventos · Stitch

**Executor:** Stitch.
Criar lista paginada com título, local, data, estado e ações do evento selecionado.

**Critérios de aceitação**

- [ ] O segundo card abre seu próprio detalhe.
- [ ] Voltar restaura a página de origem.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP07-INT · Agenda de Eventos · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP07-01.

Incorporar a versão aprovada de Agenda de Eventos aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: O segundo card abre seu próprio detalhe.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP07-02 · Agenda de Eventos · Engenharia

**Executor:** Codex. **Depende de:** AP07-INT.
Ligar mandatoEvents.listEvents e propagar eventId ao detalhe, à portaria e ao acervo.

**Critérios de aceitação**

- [ ] A segunda página continua pelo nextAfterId.
- [ ] Um operador de outro gabinete não recebe eventos do primeiro.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)
