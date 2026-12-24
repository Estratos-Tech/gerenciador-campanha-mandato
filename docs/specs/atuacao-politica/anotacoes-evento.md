# Anotações do Evento

**Entrada no menu** `/anotacoes-evento`. **Destino da jornada** `Ata acessada pelo detalhe com eventId`.

A ata privada persiste blocos por evento com autoria, revisão e recibos. O contrato aprovado está descrito na [seção AP10 do C08](../mandato-prime-events-contract.md#ata-privada-ap10).

## Cartão do Trello e checklists por etapa

Um cartão **AP10 · Anotações do Evento** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP10-01 · Anotações do Evento · Stitch

**Executor:** Stitch.
Desenhar editor com Texto, Pauta e Encaminhamento, campo rotulado e controle de conclusão acessível pelo teclado.

**Critérios de aceitação**

- [ ] Espaços em branco não criam bloco.
- [ ] Ao voltar, o operador retorna ao evento correto.
- [ ] Resultado incerto preserva o texto digitado.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP10-INT · Anotações do Evento · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP10-01.

Incorporar a versão aprovada de Anotações do Evento aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Espaços em branco não criam bloco.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP10-02 · Anotações do Evento · Engenharia

**Executor:** Codex. **Depende de:** AP10-INT.
Propor contrato privado de ata com leitura paginada, criação e atualização de bloco, autoria, revisão, recibo e permissões. Integrar após aprovação.

**Critérios de aceitação**

- [ ] Após recarga, o bloco confirmado conserva conteúdo e estado.
- [ ] Duas edições concorrentes geram conflito observável.
- [ ] Outro evento ou gabinete não pode ler nem alterar o bloco.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C08](../mandato-prime-events-contract.md)

## Entrega local de 21/12/2026

Referência: projeto original Stitch `8312957410390299811`, variantes e hashes no [manifesto AP07–AP10](../../references/stitch/ap07-ap10/manifest.json). A exportação precedeu a transposição. Código em [EventsAndAgendaViews.tsx](../../../frontend/src/components/screens/EventsAndAgendaViews.tsx), cliente em [events.ts](../../../frontend/src/lib/backend/events.ts) e backend em [mandato-events.ts](../../../functions/src/mandato-events.ts).

A verificação de backend executou nove testes no Firestore emulado de `demo-campanha-bb`, incluindo persistência, concorrência, autorização atual, isolamento de evento/tenant/raiz, paginação e horário real de check-in. A ata usa grants explícitos C02 v2; perfis legados não recebem acesso automaticamente. Testes do navegador e comparação visual são registrados separadamente; não há afirmação de homologação remota, deploy ou aceite humano.

Mensagem sugerida para commit pela pessoa responsável: `feat(atuacao-politica): conectar agenda, cadastro, detalhe e ata privada de eventos`.
