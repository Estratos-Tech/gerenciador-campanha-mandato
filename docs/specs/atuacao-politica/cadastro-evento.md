# Cadastro de Evento

**Entrada pela Agenda de Eventos** `/cadastro-evento`. **Destino da jornada** `Novo evento em /eventos`. Não há item próprio no menu lateral.

A prévia junta publicação e geração de link em um único aviso de sucesso.

O cadastro separa **Projetos de lei vinculados** de **Propostas das emendas**. O evento usa o mesmo diálogo de seleção do perfil da liderança, com busca por exercício e texto, seleção múltipla e validação do identificador e da emenda no servidor. Os projetos de lei existentes permanecem em `amendmentReferences` e abrem a pesquisa do módulo Legislativo. A atualização da composição no Stitch está pendente porque a edição do projeto original retornou `Precondition check failed` em 21/12/2026; não há aprovação visual desta variante.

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
Integrar mandatoEvents.saveEvent com eventId estável e revisão, depois createInvite por ação manual, com vencimento automático no início do evento. Responsável e assessores devem ser selecionados por pessoas ativas da equipe; a gravação mantém os IDs dos membros para identificar quem participará, além do texto compatível legado.

**Critérios de aceitação**

- [ ] Repetir o mesmo pedido de criação produz um evento.
- [ ] Conflito de edição pede releitura.
- [ ] Revisar o evento invalida o convite da revisão anterior.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)

## Entrega local de 21/12/2026

Referência: projeto original Stitch `8312957410390299811`, variantes e hashes no [manifesto AP07–AP10](../../references/stitch/ap07-ap10/manifest.json). A exportação precedeu a transposição. Código em [EventsAndAgendaViews.tsx](../../../frontend/src/components/screens/EventsAndAgendaViews.tsx), cliente em [events.ts](../../../frontend/src/lib/backend/events.ts) e backend em [mandato-events.ts](../../../functions/src/mandato-events.ts).

A verificação de backend executou nove testes no Firestore emulado de `demo-campanha-bb`, incluindo persistência, concorrência, autorização atual, isolamento de evento/tenant/raiz, paginação e horário real de check-in. A ata usa grants explícitos C02 v2; perfis legados não recebem acesso automaticamente. Testes do navegador e comparação visual são registrados separadamente; não há afirmação de homologação remota, deploy ou aceite humano.

Mensagem sugerida para commit pela pessoa responsável: `feat(atuacao-politica): conectar agenda, cadastro, detalhe e ata privada de eventos`.
