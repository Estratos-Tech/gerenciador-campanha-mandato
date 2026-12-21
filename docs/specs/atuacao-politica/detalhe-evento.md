# Detalhe de Evento

**Entrada pela Agenda de Eventos** `/detalhe-evento`. **Destino da jornada** `/eventos/detalhe?event=<id>`. Não há item próprio no menu lateral.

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

### QR de inscrição e relatório pós-evento

- O convite confirmado permite copiar a URL da inscrição, abrir o formulário e baixar seu QR em PNG enquanto a credencial estiver vigente.
- O relatório pós-evento é uma exportação PDF do C08 que reúne dados do evento, inscrições e entradas, ata, encaminhamentos e acervo interno autorizado. O controle aparece a usuários com leitura de evento e ata. Os limites e verificações permanecem no [contrato C08](../mandato-prime-events-contract.md#exportação-de-relatório-pós-evento).
- A [variante AP09 V2](../../references/stitch/ap07-ap10/ap09-detalhe-evento-v2.html), `node_9516471531242648807`, foi gerada no editor do projeto original após erro de precondição do MCP Stitch e exportada pelo MCP. Os controles de QR, download e feedback foram adequados à variante. O HTML original simula o QR e as ações; a implementação gera e baixa o conteúdo real com o contrato C08.
- Comparação da variante no estado de convite emitido: [desktop claro](../../previews/ap09-qr-report-20261221/1440-light-pair.png), [desktop escuro](../../previews/ap09-qr-report-20261221/1440-dark-pair.png), [móvel claro](../../previews/ap09-qr-report-20261221/390-light-pair.png) e [móvel escuro](../../previews/ap09-qr-report-20261221/390-dark-pair.png), com a referência à esquerda. Os controles adicionados correspondem à composição em ambas as larguras, sem transbordamento horizontal nas quatro capturas. O shell operacional compartilhado conserva diferenças preexistentes (menu lateral, barra contextual, rodapé e espaçamentos); a captura integral móvel clara apresenta corte da seção privada. Não se declara fidelidade integral da tela.
- Verificação em 21/12/2026: build Functions, análise TypeScript do frontend, 17 testes de eventos/acervo em Firestore emulado, quatro testes de PDF C09 e sete cenários Playwright de AP07–AP10 aprovados. O novo teste cobre downloads do QR e do PDF com transporte sintético. O PDF foi inspecionado também com uma imagem sintética de teste. Storage real, publicação e homologação externa continuam pendentes.

## Entrega local de 21/12/2026

Referência: projeto original Stitch `8312957410390299811`, variantes e hashes no [manifesto AP07–AP10](../../references/stitch/ap07-ap10/manifest.json). A exportação precedeu a transposição. Código em [EventsAndAgendaViews.tsx](../../../frontend/src/components/screens/EventsAndAgendaViews.tsx), cliente em [events.ts](../../../frontend/src/lib/backend/events.ts) e backend em [mandato-events.ts](../../../functions/src/mandato-events.ts).

A verificação de backend executou nove testes no Firestore emulado de `demo-campanha-bb`, incluindo persistência, concorrência, autorização atual, isolamento de evento/tenant/raiz, paginação e horário real de check-in. A ata usa grants explícitos C02 v2; perfis legados não recebem acesso automaticamente. Testes do navegador e comparação visual são registrados separadamente; não há afirmação de homologação remota, deploy ou aceite humano.

Mensagem sugerida para commit pela pessoa responsável: `feat(atuacao-politica): conectar agenda, cadastro, detalhe e ata privada de eventos`.
