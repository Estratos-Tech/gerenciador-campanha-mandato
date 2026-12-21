# Acervo de Fotos

**Entrada no menu** `/acervo-fotos`. **Destino da jornada** `/eventos/acervo?event=<id>`.

A galeria paginada consulta as fotos do evento. O envio aceita JPEG e PNG de até 2 MiB por foto, com declaração de consentimento e seleção manual de inscritos. O acesso à imagem usa um link temporário para a geração autorizada. O cenário AP11 em `frontend/e2e/ap11-ap12.spec.ts` cobre a jornada com dados sintéticos.

## Cartão do Trello e checklists por etapa

Um cartão **AP11 · Acervo de Fotos** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP11-01 · Acervo de Fotos · Stitch

**Executor:** Stitch.
Desenhar galeria por evento, ampliação, upload e seleção de inscritos por foto.

**Critérios de aceitação**

- [ ] Ao fechar a ampliação, o foco volta à miniatura.
- [ ] Imagem indisponível mantém o contexto e oferece nova tentativa.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP11-INT · Acervo de Fotos · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP11-01.

Incorporar a versão aprovada de Acervo de Fotos aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Ao fechar a ampliação, o foco volta à miniatura.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP11-02 · Acervo de Fotos · Engenharia

**Executor:** Codex. **Depende de:** AP11-INT.
Ligar mandatoEventMedia.listPhotos, uploadPhoto e getPhotoLink. Reservar edição posterior de marcações e galeria por liderança para os contratos aprovados.

**Critérios de aceitação**

- [ ] Revogar consentimento impede emitir novo link da imagem.
- [ ] A marcação usa registrationId do evento.
- [ ] Dois homônimos não são vinculados automaticamente ao mesmo dossiê.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)
