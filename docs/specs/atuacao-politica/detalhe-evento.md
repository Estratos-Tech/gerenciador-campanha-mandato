# Detalhe de Evento

**Entrada no menu** `/detalhe-evento`. **Destino da jornada** `/eventos/detalhe?event=<id>`.

A prévia abre o primeiro evento e mostra uma contagem fixa de lideranças presentes.

## Cartão do Trello e checklists por etapa

Um cartão **AP09 · Detalhe de Evento** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP09-01 · Detalhe de Evento · Stitch

**Executor:** Stitch.
Desenhar resumo com inscrições cumulativas, check-ins internos, ações de convite, portaria, anotações e acervo.

**Critérios de aceitação**

- [ ] Cada ação mantém o evento atual.
- [ ] Uma inscrição sem check-in não aumenta a presença.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP09-INT · Detalhe de Evento · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP09-01.

Incorporar a versão aprovada de Detalhe de Evento aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Cada ação mantém o evento atual.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP09-02 · Detalhe de Evento · Engenharia

**Executor:** Codex. **Depende de:** AP09-INT.
Obter o evento com mandatoEvents.getEvent e vincular o convite ao formulário público pelo token emitido.

**Critérios de aceitação**

- [ ] Abrir a URL direta carrega o ID solicitado.
- [ ] Evento fora do escopo não revela título nem inscritos.
- [ ] O formulário público mostra apenas a projeção pública.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)
