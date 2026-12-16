# Perfil da Liderança

**Entrada no menu** `/perfil-lideranca`. **Destino da jornada** `/liderancas/:id`.

O componente importado escolhe a primeira liderança da fixture.

## Cartão do Trello e checklists por etapa

Um cartão **AP03 · Perfil da Liderança** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP03-01 · Perfil da Liderança · Stitch

**Executor:** Stitch.
Desenhar cabeçalho por identidade e abas de notas, visitas, demandas, eventos, emendas, histórico e fotos.

**Critérios de aceitação**

- [ ] Uma emenda vinculada aparece como declaração do gabinete.
- [ ] Uma retirada continua no histórico da liderança após recolocação.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP03-INT · Perfil da Liderança · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP03-01.

Incorporar a versão aprovada de Perfil da Liderança aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Uma emenda vinculada aparece como declaração do gabinete.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP03-02 · Perfil da Liderança · Engenharia

**Executor:** Codex. **Depende de:** AP03-INT.
Ligar getLeader, getLeaderContacts e mandatoPoliticalRelations por aba. Integrar retiradas quando o contrato da recepção estiver disponível.

**Critérios de aceitação**

- [ ] Leitor básico abre o perfil sem receber dados de contato.
- [ ] Alvo indisponível conserva o histórico autorizado, sem mostrar valores financeiros ilustrativos.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
