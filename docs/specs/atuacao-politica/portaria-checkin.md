# Portaria & Check-in

**Entrada no menu** `/portaria-checkin`. **Destino da jornada** `/eventos/portaria?event=<id>`.

O operador escolhe o evento, localiza a inscrição nominal na lista paginada e confirma a presença. Após a confirmação do C08, a portaria atualiza a inscrição e os totais do evento. A interface bloqueia nova confirmação de presença já registrada. O cenário AP12 em `frontend/e2e/ap11-ap12.spec.ts` cobre a jornada com dados sintéticos.

## Cartão do Trello e checklists por etapa

Um cartão **AP12 · Portaria & Check-in** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP12-01 · Portaria & Check-in · Stitch

**Executor:** Stitch.
Desenhar busca na página, seleção da inscrição e confirmação nominal no contexto do evento.

**Critérios de aceitação**

- [ ] Selecionar a segunda pessoa mantém a primeira intacta.
- [ ] Leitura de QR de entrada permanece indisponível enquanto falta validador.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP12-INT · Portaria & Check-in · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP12-01.

Incorporar a versão aprovada de Portaria & Check-in aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Selecionar a segunda pessoa mantém a primeira intacta.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP12-02 · Portaria & Check-in · Engenharia

**Executor:** Codex. **Depende de:** AP12-INT.
Integrar mandatoEvents.listRegistrations, checkIn e inspectOperation com eventId, registrationId e operationId estáveis.

**Critérios de aceitação**

- [ ] Duplo clique resulta em um único check-in.
- [ ] Inscrição retirada não permite confirmar entrada.
- [ ] A contagem do evento reflete o recibo e a releitura.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)
