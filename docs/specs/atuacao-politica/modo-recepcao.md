# Modo Recepção

**Entrada** pelo botão no Carômetro. Rotas compatíveis `/recepcao` e `/modo-recepcao`.

Na navegação atual, a página se chama **Recepção e Carômetro**. O botão **Abrir fila da recepção** abre o painel lateral na mesma página do Carômetro. O painel apresenta registro no topo, fila paginada abaixo e histórico de movimentações ao final. O horário de registro e da última transição vem do servidor; a retirada exige justificativa. `/modo-recepcao` continua como rota compatível. Quem possui apenas `politica.recepcao.read` recebe a operação de recepção sem consulta ao diretório, evitando leitura sem autorização.

**Pendência visual:** em 21/12/2026, a geração e a edição da composição no projeto original Stitch retornaram `Precondition check failed`. A integração funcional reutiliza as exportações AP01 e AP05 já rastreadas. A comparação da composição unificada depende da nova exportação Stitch; não há aprovação visual desta variante.

O C07 registra atendimento aguardando e mantém as transições da fila com horário e autoria. O motivo obrigatório da retirada fica no histórico persistido da liderança e pode ser consultado no perfil com `politica.recepcao.history.read`.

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

## Contrato aprovado e implementação AP05 · revisão local 21/12/2026

`mandatoPolitical.transitionAttendance` recebe `version: 1`, `leaderId`, `attendanceId`, `operationId` UUID, `expectedRevision`, `state` e `reason` somente para retirada. `politica.recepcao.manage` autoriza a operação, além da revalidação de gabinete, árvore e vínculo da liderança. O contrato aceita `waiting → called | withdrawn`, `called → completed | withdrawn` e `withdrawn → waiting`. `completed` é terminal. A retirada exige motivo não vazio de até 2.000 caracteres; cancelar o diálogo não chama o servidor.

Cada atendimento possui revisão própria (1 no registro inicial). O servidor grava a mudança, ocorrência imutável, auditoria sem justificativa e recibo na mesma transação. Mesmo UUID e payload retornam o recibo anterior sem novo evento; outra intenção com o mesmo UUID é conflito. Revisão concorrente exige recarga. Atendimentos legados sem revisão são lidos como revisão 1.

`mandatoPolitical.listAttendanceHistory` recebe `leaderId`, `limit` de 1 a 20 e `afterId` opcional. Exige `politica.recepcao.history.read` e acesso atual à liderança. Retorna `{ version: 1, leaderId, items, nextAfterId }`; cada ocorrência contém `id`, `attendanceId`, `fromState` (nulo na entrada inicial), `toState`, `reason` (nulo fora da retirada), `revision` e `createdAt` ISO. Os registros ficam em `mandatoPolitical/{tenant}/leaderProfiles/{leader}/attendanceHistory/{occurrence}`. A fila retorna estado e revisão, sem justificativa.

O dossiê AP03 usa o mesmo histórico; não reconstrói retiradas em notas locais nem sobrescreve motivos ao recolocar. Leituras revalidam o vínculo territorial e não transportam contatos ou dados financeiros. Fonte de apresentação original: projeto `8312957410390299811`, nó `node_13401431398634263683`, HTML exportado em `docs/references/stitch/ap05-recepcao/`.

Verificação: `functions/test/mandato-reception.integration.cjs` em projeto demo valida duas retiradas separadas por recolocação, horários, paginação, concorrência, replay, transições, motivo, tenant, ramo e revogação de permissão.
