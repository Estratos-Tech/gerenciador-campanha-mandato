# Modo Recepção

**Entrada no menu** `/modo-recepcao`. **Destino da jornada** `/recepcao`.

O C07 permite registrar atendimento aguardando. O legado preserva localmente o motivo da retirada no dossiê.

## Cartão do Trello e checklists por etapa

Um cartão **AP05 · Modo Recepção** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP05-01 · Modo Recepção · Stitch

**Executor:** Stitch.
Desenhar registro, fila ativa, retirada justificada, recolocação e histórico.

**Critérios de aceitação**

- [ ] Cancelar a retirada preserva a fila.
- [ ] Confirmar exige motivo e mostra Retirado com a justificativa.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP05-INT · Modo Recepção · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP05-01.

Incorporar a versão aprovada de Modo Recepção aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Cancelar a retirada preserva a fila.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP05-02 · Modo Recepção · Engenharia

**Executor:** Codex. **Depende de:** AP05-INT.
Ligar listReception, listAttendance e createAttendance. Especificar e aprovar transições de chamada, conclusão, retirada e recolocação com histórico durável.

**Critérios de aceitação**

- [ ] Duas retiradas separadas por recolocação preservam ambos os motivos e horários após recarga.
- [ ] Repetir a operação após timeout não duplica a ocorrência.
- [ ] O acesso ao histórico respeita gabinete, liderança e autorização para ler a justificativa.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
