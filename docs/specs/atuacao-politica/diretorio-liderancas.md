# Diretório de Lideranças

**Entrada no menu** `/diretorio-liderancas`. **Destino da jornada** `/liderancas`.

O diretório integrado usa a projeção C07 sem telefone e abre cada perfil pelo ID da liderança. A apresentação anterior, que mostrava telefone e não preservava a identidade do perfil, permanece apenas como referência histórica.

## Integração da branch AP01 no Next.js atual

A referência aprovada é o **Stitch AP01-01 v1.0 (16/12/2026)**. O [ZIP aprovado](evidencias/ap01/diretorio-liderancas-stitch-ap01-01.zip) contém `diretorio-liderancas-ap01-01.html` (SHA-256 do ZIP: `5b20d0a2ba641dc083549118e8ebe73f8b66d2bc15fbb3a675774fd955bbbdd3`). A [comparação visual da branch de origem](evidencias/ap01/AP01-INT-comparacao-Stitch-Next.pdf) acompanha a referência; ela documenta a prévia daquela branch e não valida automaticamente este checkout.

`/diretorio-liderancas` e `/liderancas` abrem a consulta. A busca textual atua somente na página carregada. Cargo, partido, UF, municípios existentes da UF selecionada e situação são filtros combinados no servidor pela Callable `mandatoPolitical.listLeaders`; municípios selecionados são enviados como até 50 códigos IBGE. Cada janela mostra quantidade examinada, resultados visíveis e continuação; uma janela vazia com `nextAfterId` oferece a próxima página. Cartões e lista usam a mesma projeção sem contatos. A tabela rola horizontalmente em telas estreitas.

O filtro inicial Lideranças combina perfis ativos e capturas próprias pendentes; Eleitores consulta as capturas de eleitor. A fila pendente possui paginação independente na primeira janela do Diretório. Quem possui escrita pode selecionar Concluir cadastro no card ou na lista, conferir os dados e aceitar, conforme o [contrato de captação](../mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06). Após confirmação, o perfil criado fica acessível e a captura sai da fila pendente.

O perfil em `/liderancas/:id` consulta `getLeader` pelo ID recebido, mostra dados declarados e preserva a aba de emendas vinculadas que já existia neste checkout. Ao retornar na mesma sessão, a consulta recupera filtros, página, modo, foco e rolagem; os resultados são relidos. Essa memória é descartada ao sair, revogar a sessão ou atualizar o contexto de acesso. O diretório exige destino `political.leaders` e permissão `politica.liderancas.read`; a Callable revalida o gabinete e a árvore. A projeção de leitura rejeita campos de contato inesperados.

O seletor de exercício não aparece nessas rotas, pois o C07 não usa ano orçamentário. “Modo recepção” permanece sinalizado como em integração; “Nova liderança” abre o [Cadastro AP02](cadastro-lideranca.md) para quem possui o grant de escrita. A branch AP01 foi portada por funcionalidade: seus componentes e contrato de leitura foram adaptados ao shell e ao [Perfil AP03](perfil-lideranca.md) Next.js atuais, sem mesclar a árvore antiga do frontend. Os cenários sintéticos de [Playwright](../../../frontend/e2e/ap01-diretorio.spec.ts) cobrem filtros, janela vazia, homônimos, retorno, acesso negado e resposta incompatível. A verificação com Auth e Firestore emulados da branch de origem não foi repetida neste checkout.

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
