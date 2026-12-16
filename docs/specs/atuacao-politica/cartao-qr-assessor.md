# Captação QR (Assessor)

**Entrada no menu** `/cartao-qr-assessor`. **Destino da jornada** `/captacao/:token`.

O cartão do assessor e o formulário público têm finalidades distintas. A prévia anuncia cópia local.

## Cartão do Trello e checklists por etapa

Um cartão **AP04 · Captação QR (Assessor)** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP04-01 · Captação QR (Assessor) · Stitch

**Executor:** Stitch.
Desenhar emissão, validade, QR, cópia e revogação no cartão privado e consentimentos no formulário público.

**Critérios de aceitação**

- [ ] O QR aparece após emissão confirmada.
- [ ] Falha de cópia mantém o link disponível para cópia manual.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP04-INT · Captação QR (Assessor) · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP04-01.

Incorporar a versão aprovada de Captação QR (Assessor) aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: O QR aparece após emissão confirmada.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP04-02 · Captação QR (Assessor) · Engenharia

**Executor:** Codex. **Depende de:** AP04-INT.
Ligar mandatoIntake.createLink, getPublicForm, submit, listCaptures, revokeLink e gestão de consentimentos.

**Critérios de aceitação**

- [ ] Abrir o link em outra sessão identifica a origem do assessor pelo token.
- [ ] Link revogado impede nova captura, e a captura anterior não cria uma liderança.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
