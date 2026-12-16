# Cadastro de Liderança

**Entrada no menu** `/cadastro-lideranca`. **Destino da jornada** `/liderancas/nova`.

Salvar na prévia limpa o nome após uma mensagem local.

## Cartão do Trello e checklists por etapa

Um cartão **AP02 · Cadastro de Liderança** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP02-01 · Cadastro de Liderança · Stitch

**Executor:** Stitch.
Organizar identificação, cargo declarado, situação e contatos opcionais em preenchimento e revisão.

**Critérios de aceitação**

- [ ] Editar na revisão preserva os valores.
- [ ] Nome vazio ou município incompatível com a UF impede confirmar.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP02-INT · Cadastro de Liderança · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP02-01.

Incorporar a versão aprovada de Cadastro de Liderança aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Editar na revisão preserva os valores.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP02-02 · Cadastro de Liderança · Engenharia

**Executor:** Codex. **Depende de:** AP02-INT.
Conectar mandatoPolitical.createLeader e recuperar o recibo com inspectOperation.

**Critérios de aceitação**

- [ ] Duplo envio do mesmo pedido produz uma liderança.
- [ ] A confirmação abre o resourceId retornado, e falha mantém o rascunho.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
