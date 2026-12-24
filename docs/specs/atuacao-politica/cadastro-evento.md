# Cadastro de Evento

**Entrada no menu** `/cadastro-evento`. **Destino da jornada** `Novo evento em /eventos`.

A prévia junta publicação e geração de link em um único aviso de sucesso.

## Cartão do Trello e checklists por etapa

Um cartão **AP08 · Cadastro de Evento** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP08-01 · Cadastro de Evento · Stitch

**Executor:** Stitch.
Separar salvar evento e emitir convite. Incluir início, fim, local, situação e inscrição pública.

**Critérios de aceitação**

- [ ] Fim anterior ao início apresenta erro no campo.
- [ ] Salvar evento não exibe um QR até a emissão do convite.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP08-INT · Cadastro de Evento · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP08-01.

Incorporar a versão aprovada de Cadastro de Evento aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Fim anterior ao início apresenta erro no campo.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP08-02 · Cadastro de Evento · Engenharia

**Executor:** Codex. **Depende de:** AP08-INT.
Integrar mandatoEvents.saveEvent com eventId estável e revisão, depois createInvite com vencimento.

**Critérios de aceitação**

- [ ] Repetir o mesmo pedido de criação produz um evento.
- [ ] Conflito de edição pede releitura.
- [ ] Revisar o evento invalida o convite da revisão anterior.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)
