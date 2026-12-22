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

## Implementação AP04 · revisão local 21/12/2026

O cliente usa `mandatoIntake` para emissão com vencimento explícito (até sete dias), listagem paginada e recuperação de links já emitidos (`listLinks/getLink`), revogação, consulta paginada de capturas, formulário público, submissão e gestão posterior dos consentimentos. A capacidade associa a captura ao gabinete e emissor no servidor. Não cria `sources` nem liderança. Nome e canais são autodeclarados; inscrição e envio de mensagem não são inferidos.

O formulário de liderança inclui cargo, partido, UF, município e código IBGE. Cada link exibe contagens históricas de recebidos, aceitos e retirados; a seleção delimita as capturas paginadas e filtros. O painel de comparação por assessor mostra agregados do gabinete. O botão Concluir cadastro abre a revisão e o aceite protegido; capturas legadas podem ter seus campos faltantes completados. A operação cria o perfil e registra origem e responsável conforme o [contrato C07](../mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06).

A entrada aceita `politica.liderancas.read` ou `politica.liderancas.write`: somente leitura consulta capturas; somente escrita lista, recupera, emite e revoga links sem consultar capturas. Novos cadastros escolhem entre Liderança e Eleitor; o assessor pode corrigir a categoria, e cadastros de liderança permanecem como pendentes até cadastro manual no Diretório. Os dados usam o cache isolado por conta, gabinete e permissões do `ScopedQueryProvider`. Após recarga, o primeiro link ativo da página é recuperado pelo serviço; o QR só reaparece após nova confirmação explícita. Selecionar outro link também exige confirmação. Se o token estiver indisponível após rotação da chave, cópia e QR ficam bloqueados e a revogação continua disponível.

A repetição após resultado incerto conserva `operationId` ou `submissionId` e o payload original. Consentimentos opcionais começam desmarcados; retirada e revogação usam a capacidade de gestão devolvida ao participante. Nenhum token ou dado pessoal é salvo em localStorage, logs ou documentação.

Referências originais exportadas antes da transposição: projeto `8312957410390299811`, nós `node_9461380250753218194` (assessor), `node_15702460603383741399` (público mobile) e `node_13748198583793925046` (inscrição pública histórica). As variantes operacionais corrigem os textos históricos sobre WhatsApp e QR de entrada para refletir a finalidade de atendimento.

Verificação de backend: `functions/test/mandato-intake.integration.cjs` executado em emulador Firestore do projeto demo. Teste V2 específico em `functions/test/mandato-intake-v2.integration.cjs` protege emissão, origem, revogação, retirada e ausência de criação de liderança.

A recuperação reutiliza as variantes originais do projeto `8312957410390299811`: assessor desktop `node_8375278117418186670` e móvel `node_15078177065394629276`, versionadas em `docs/references/stitch/ap04-assessor/`. `frontend/e2e/ap456-operacional.spec.ts` cobre recarga e nova confirmação, paginação, falha recuperável, token indisponível e separação de permissões. Essa revisão não executou testes nem nova comparação visual; as divergências registradas na auditoria local de 21/12/2026 permanecem pendentes de revalidação.
