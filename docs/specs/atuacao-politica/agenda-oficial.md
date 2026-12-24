# Agenda Oficial

**Entrada no menu** `/agenda-oficial`. **Destino da jornada** `/agenda`.

A prévia realça Hoje, Esta Semana ou Mês sobre compromissos fixos. O contrato de agenda do gabinete tem gate próprio.

## Cartão do Trello e checklists por etapa

Um cartão **AP06 · Agenda Oficial** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP06-01 · Agenda Oficial · Stitch

**Executor:** Stitch.
Desenhar recorte por período e calendários de fontes públicas com origem, cobertura e retorno ao dia selecionado.

**Critérios de aceitação**

- [ ] Trocar o período altera as linhas apresentadas.
- [ ] Falha de uma fonte aparece como cobertura parcial ou indisponível.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP06-INT · Agenda Oficial · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP06-01.

Incorporar a versão aprovada de Agenda Oficial aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Trocar o período altera as linhas apresentadas.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP06-02 · Agenda Oficial · Engenharia

**Executor:** Codex. **Depende de:** AP06-INT.
Integrar mandatoOfficialAgenda.listCommitments, getCommitment, publicAgenda e saveCommitment sob politica.agenda.read/write conforme operação.

**Critérios de aceitação**

- [ ] O compromisso que atravessa o início da janela aparece na consulta.
- [ ] Uma revisão concorrente conserva o rascunho.
- [ ] Ter apenas politica.eventos.read não libera a agenda oficial.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato da Agenda Oficial](../stitch-agenda-oficial-api-v1.md)

## Implementação AP06 · revisão local 21/12/2026

O cliente consulta a janela civil de São Paulo, com chave de cache por fonte, início/fim e cursor. `listCommitments` inclui compromissos que começaram antes da janela e ainda a atravessam. `getCommitment` carrega o detalhe antes da edição. `saveCommitment` conserva o payload e UUID em resultado incerto; conflito mantém o rascunho e exige rebase explícito para a revisão atual.

A agenda do gabinete exige `politica.agenda.read` e a edição acrescenta `politica.agenda.write`. Permissão de eventos não substitui esse gate. Fontes Câmara, Senado e STF são consultadas separadamente por `publicAgenda`, com origem, horário da consulta e cobertura; erro não é convertido em ausência de compromissos. O calendário público aceita 1 ou 7 dias; a janela mensal se aplica aos compromissos do gabinete, conforme contrato.

Referência original: projeto `8312957410390299811`, nó `node_237151525078428836`, HTML exportado em `docs/references/stitch/ap06-agenda/`. Testes de backend `functions/test/mandato-official-agenda.integration.cjs` executados em emulador demo cobrem janela atravessada, grants separados, tenant, revisão concorrente, recibo e fontes parciais.
