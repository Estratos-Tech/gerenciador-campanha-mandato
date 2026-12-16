# Diretório de Lideranças

**Entrada no menu** `/diretorio-liderancas`. **Destino da jornada** `/liderancas`.

O card importado mostra telefone e abre um perfil sem ID.

## Cartão do Trello e checklists por etapa

Um cartão **AP01 · Diretório de Lideranças** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP01-01 · Diretório de Lideranças · Stitch

**Executor:** Stitch.
Desenhar busca na página, filtros combinados e alternância entre lista e cartões.

**Critérios de aceitação**

- [ ] Voltar do segundo perfil restaura filtro, página e posição.
- [ ] Uma página vazia com continuação oferece Próxima página.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP01-INT · Diretório de Lideranças · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP01-01.

Incorporar a versão aprovada de Diretório de Lideranças aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Voltar do segundo perfil restaura filtro, página e posição.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP01-02 · Diretório de Lideranças · Engenharia

**Executor:** Codex. **Depende de:** AP01-INT.
Conectar mandatoPolitical.listLeaders ao cursor e encaminhar leaderId ao clique.

**Critérios de aceitação**

- [ ] Duas lideranças homônimas abrem IDs distintos.
- [ ] O leitor básico recebe somente a projeção do diretório, sem telefone.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
