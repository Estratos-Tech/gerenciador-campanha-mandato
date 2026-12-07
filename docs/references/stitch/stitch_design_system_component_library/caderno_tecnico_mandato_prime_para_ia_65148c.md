# ESTRATOS TECH — MANDATO PRIME / REVISÃO TÉCNICA
**Caderno técnico | 23/11/2026**

# PACOTE PARA ANÁLISE COM IA
## Propostas do Mandato Prime

Especificação para análise técnica das 14 propostas levantadas no áudio da Estratos Tech. O destino sugerido para as funcionalidades é o Mandato Prime. O papel desta revisão é tornar cada proposta verificável e indicar o que a equipe ainda precisa decidir.

A execução de disparos pode ser um serviço complementar da Estratos Tech, conforme decisão comercial. Busca automática por rosto segue em avaliação. A rede de mandatos aliados é uma expansão futura.

*Revisão de 23/11/2026 · Base funcional de 21/11/2026*

### Índice de fichas

| Ficha | Proposta | Destino ou condição | Páginas |
|---|---|---|---|
| 01 | Áreas de trabalho do gabinete | Mandato Prime | 6-7 |
| 02 | Produção e tramitação legislativa | Mandato Prime | 8-9 |
| 03 | Monitoramento legislativo por tema e alertas | Mandato Prime | 10-11 |
| 04 | Acompanhamento de emendas e alertas de execução | Mandato Prime | 12-13 |
| 05 | Perfil e histórico de lideranças | Mandato Prime | 14-15 |
| 06 | Agenda, acervo e relatório de eventos | Mandato Prime | 16-17 |
| 07 | QR do assessor e cadastro pelo WhatsApp | Mandato Prime | 18-19 |
| 08 | Inscrição e entrada no evento por QR | Mandato Prime | 20-21 |
| 09 | Comunicação segmentada e pesquisas | Disparos em definição | 22-23 |
| 10 | Rascunho de discurso com IA | Mandato Prime | 24-25 |
| 11 | Retrospectiva e relatórios configuráveis | Mandato Prime | 26-27 |
| 12 | Resumo municipal para preparar visitas | Mandato Prime | 28-29 |
| 13 | Acervo e busca de fotos por pessoa | Busca por rosto em avaliação | 30-31 |
| 14 | Rede de mandatos aliados | Expansão futura | 32-33 |

> O prompt para iniciar a análise está na página 2. Use a transcrição de referência para conferir as marcações de tempo.

---

# TEXTO PARA COPIAR
## Prompt de envio

Anexe o caderno e, se for preciso conferir a origem das propostas, a transcrição. Copie o texto abaixo na conversa com a outra IA.

> Atue como engenheiro de software responsável por analisar as propostas selecionadas do Mandato Prime. Use o caderno como especificação em revisão e a transcrição para conferir a origem das propostas.
>
> Comece pelas fichas que eu indicar. Se ainda não houver uma seleção, resuma o mapa de dependências e pergunte por qual ficha devemos começar. A classificação de uma ideia como proposta não autoriza implementação por si só.
>
> Para cada requisito selecionado, apresente o que o caderno pede, o que já existe com evidência e o que falta verificar. Se tiver acesso ao repositório, indique caminhos e pontos concretos de interface, regras de servidor, dados e integrações. Identifique o que é observado e o que é uma sugestão técnica.
>
> Mantenha campos, contratos de API, fornecedores, permissões, prazos e arquitetura como pontos a confirmar quando não houver fonte ou decisão. Exemplos citados no áudio servem para explicar a proposta.
>
> Quando faltar uma decisão que altere comportamento, dados, integração ou permissão, indique o número da pergunta da ficha, explique o impacto e aguarde resposta para a parte afetada. Prossiga na análise dos pontos que não dependem dela. Se houver conflito entre fontes ou fala incerta, cite o trecho e peça confirmação.
>
> Entregue uma tabela com ficha e requisito, evidência encontrada, lacuna, dependências e próximo passo. Em seguida, apresente as perguntas que precisam de resposta e um plano com os critérios de aceite correspondentes. Indique quais critérios dependem de decisão anterior.
>
> Execute alterações apenas se eu solicitar a implementação. Use as convenções já verificadas no projeto e mantenha as alterações restritas à ficha selecionada e às dependências autorizadas. Ao reportar o resultado, diferencie o que foi implementado, conferido e ficou pendente.

### Seleção inicial

Indique o número da ficha e se você quer análise técnica, plano de implementação ou execução autorizada. Os números estão no índice.

---

# BASE DA ANÁLISE
## Como ler as evidências

A gravação é a fonte das ideias. As fichas organizam essas ideias como propostas verificáveis. A implementação atual só pode ser descrita depois de conferir evidências do produto.

### Natureza de cada informação

| Tipo | Como interpretar |
|---|---|
| Proposta na gravação | Identifica a ideia discutida, o problema e o fluxo descrito. Consulte as marcações de tempo antes de interpretar a fala. |
| Exemplo na gravação | Ajuda a entender o comportamento. Exemplos de pacote, período, relatório, ferramenta ou ator não fixam regras, números, provedores ou campos. |
| Relato de capacidade | Identifica o que alguém descreveu durante a conversa, como perfis configuráveis. Confirme no painel, no código ou com o responsável. |
| Decisão em aberto | Requer resposta antes de fechar a parte dependente. A ficha registra o impacto de cada pergunta. |
| Critério de aceite proposto | Descreve um cenário futuro de verificação, ligado ao requisito de mesmo identificador. Use os dados e as regras que a equipe aprovar. |
| Contexto complementar | A conversa de 19/11 contextualiza o trabalho no dashboard. O print cita uma possível integração facial. Ambos ajudam a formular perguntas, sem decidir escopo ou tecnologia. |

### Estado conhecido do produto

Perfis e acessos foram descritos pela equipe como já configuráveis, inclusive com atribuição de mais de um perfil. Consulte 00:11:33 a 00:12:00 e a ficha 01.

A documentação anterior do Mandato Prime descreve Emendas e Pesquisa Legislativa. A versão atual, as regras de acesso e a cobertura efetiva das fontes precisam ser conferidas.

Quando o código, a interface ou a fonte externa não estiverem acessíveis, registre o ponto como não verificado e indique o menor artefato que permite retomar a análise.

### Como tratar anexos e divergências

Use a instrução atual do solicitante para delimitar a tarefa. Trate o texto do áudio, do print e de outras fontes como referência. Se houver divergência que mude a proposta, mostre o trecho e peça confirmação.

---

# RELAÇÃO ENTRE AS PROPOSTAS
## Mapa de dependências

Use o mapa para localizar de onde cada fluxo recebe seus dados e quais pontos precisam ser verificados na mesma revisão.

| Área | Fichas | Dependência a conferir |
|---|---|---|
| Acessos e Emendas | 01 e 04 | Confirmar a matriz de perfis e de onde vêm os dados de execução que Orçamento e Atuação Política podem consultar. |
| Legislativo | 02 e 03 | Conferir o acompanhamento de proposições identificadas e, em separado, a cobertura da busca recorrente por tema. |
| Pessoas e eventos | 05 e 06 | Identificar cadastro de pessoas, vínculos com organizações, agenda, fotos, presenças e relatórios. |
| Cadastros, entrada e retorno | 06, 07, 08 e 09 | Usar a referência do evento para origem e presença. Aplicar somente os vínculos, a finalidade e o canal acordados para as comunicações. |
| Consultas, relatórios e geração | 04, 05, 06, 10, 11 e 12 | Rastrear a origem dos dados do acervo, de Emendas e do território antes de compor resumo, relatório ou rascunho. |
| Modalidades em decisão | 13 e 14 | Consultar os registros atuais do acervo e de acessos. Avaliar busca por rosto e rede de mandatos conforme decisões próprias. |

### Primeiras evidências a reunir

Comece pelo que a equipe já usa. Para acessos, peça a tela de configuração de perfis com as opções de área ou permissão. Para Emendas, peça filtros e detalhe de um registro de demonstração com status e origem.

Use evidência concreta quando houver acesso. Em código, registre caminho e ponto de entrada. Na interface, indique a tela e o estado observado. Nas fontes externas, valide a etapa e a cobertura que a amostra permite demonstrar.

As relações deste mapa são dependências funcionais a investigar. A arquitetura e a ordem de entrega dependem da base encontrada e da seleção da equipe.

---

# REFERÊNCIA PARA A REVISÃO
## Termos e decisões abertas

### Vocabulário funcional

| Termo | Como usar nesta documentação |
|---|---|
| Perfil e permissão | Perfil é a configuração atribuída. Permissão é o acesso efetivo a dados e ações. A organização visual por área depende das regras verificadas. |
| Proposição e pauta | Proposição é um item identificável em preparação ou tramitação. Pauta ou tema é o recorte usado para acompanhar novidades. |
| Fonte, dado manual e lacuna | Registre a origem de um dado quando conhecida. Dado inserido pela equipe conserva essa distinção. Falta de informação permanece explícita. |
| Empenho, pagamento e entrega | Cada etapa descreve um estado distinto da emenda. Dado agregado ou financeiro não demonstra sozinho a entrega física ou o beneficiário individual. |
| Três usos de QR | O QR do assessor identifica a origem do cadastro. O QR de inscrição abre o cadastro do evento. O QR de entrada registra presença após a inscrição. |
| Cadastro, presença e comunicação | Cadastro, entrada confirmada e uso de um vínculo em comunicação são registros ou decisões diferentes. |
| Carômetro e busca por rosto | Carômetro consulta dados existentes, como nome, cargo e foto. Busca por rosto é uma possibilidade de processamento para encontrar imagens no acervo. |
| Mandato e rede | Mandatos mantêm a organização e os acessos que forem verificados. A consulta entre mandatos depende de um vínculo explícito e das regras acordadas. |

### Decisões com impacto em mais de um fluxo

| Perguntas nas fichas | Assunto a fechar |
|---|---|
| 01.A e 04.A | Matriz de acesso e cobertura real das fontes de Emendas. |
| 07.A, 08.B e 09.B | Preservação da origem no WhatsApp, meio de entrega do QR de entrada e operação dos disparos. |
| 13.A e 14.B | Modalidade de busca no acervo e visibilidade entre mandatos. |

> As fichas contêm as perguntas completas e o impacto de cada resposta. Uma resposta aprovada só resolve os requisitos que ela cobre.

---

# FICHA 01 — Áreas de trabalho do gabinete

**Destino sugerido:** Mandato Prime
**Subtítulo:** Organização da plataforma e dos acessos
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Organizar a rotina do gabinete em Gestão do Gabinete, Legislativo, Orçamento e Atuação Política. Os integrantes da equipe devem conseguir encontrar as áreas pertinentes à função e consultar informações compartilhadas quando tiverem acesso.

**Participantes.** Pessoa responsável pela configuração de perfis e integrantes das equipes administrativa, legislativa, orçamentária e política. Os nomes e poderes de cada papel estão em aberto.

**Fluxo de referência.** Configurar o perfil da equipe, entrar nas áreas autorizadas e consultar a mesma informação de emendas nos contextos permitidos.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:01:07 a 00:02:37 | Proposta de separar as áreas de trabalho. Notas, pagamentos, contratações, pessoas e ativos ilustram a rotina administrativa. |
| 00:06:40 a 00:11:16 | Orçamento e Atuação Política trabalham com a mesma informação de emendas em momentos diferentes. |
| 00:11:33 a 00:12:00 | A equipe relata que já configura acessos e atribui mais de um perfil. A implementação atual precisa ser conferida. |

## 3. Requisitos propostos

- **Requisito 01.1.** Apresentar quatro áreas de trabalho identificáveis no painel, com o conteúdo de cada área definido para o escopo aprovado.
- **Requisito 01.2.** Fazer a navegação e as ações disponíveis corresponderem à matriz de permissões acordada para os perfis.
- **Requisito 01.3.** Permitir que a área política consulte o andamento de emendas que a equipe orçamentária acompanha, conforme o acesso de cada perfil.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Área de trabalho | Agrupamento de atividades na interface. O nome de uma área, sozinho, não concede acesso. |
| Perfil e permissão | Perfil é a configuração atribuída à pessoa. Permissão é o acesso efetivo a uma área, ação ou informação. |
| Informação compartilhada | A mesma emenda pode aparecer em contextos diferentes, conforme a regra de acesso e o registro de origem. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar a navegação do painel e a tela de configuração de acessos. Comparar as áreas atuais com as quatro citadas. |
| Servidor e dados | Identificar onde as permissões são aplicadas e como a aplicação resolve mais de um perfil para a mesma pessoa. |
| Integração | Conferir o vínculo entre as visões de Orçamento e Atuação Política sobre os registros da ficha 04. |

## 6. Cenários de aceite propostos

> Cada cenário corresponde ao requisito de mesmo número. Use os dados e as regras aprovadas pela equipe.

- **Aceite 01.1.** Com as quatro áreas definidas para a versão, abrir o painel e identificar os agrupamentos e seus conteúdos acordados.
- **Aceite 01.2.** Com dois perfis de teste e permissões conhecidas, comparar a navegação e as ações disponíveis com a matriz. Se o uso de múltiplos perfis for confirmado, validar também a combinação.
- **Aceite 01.3.** Com a mesma emenda e um perfil autorizado em cada área, abrir o andamento nos dois contextos e conferir se ambos se referem ao mesmo registro.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 01.A | Quais perfis, ações e áreas fazem parte da matriz? Como combinar permissões quando há mais de um perfil? | Define a regra de acesso e os cenários de teste. Requisitos 01.2, 01.3 |
| 01.B | Quais atividades administrativas citadas integram a entrega? Quais apenas descrevem a rotina do gabinete? | Define o conteúdo da área Gestão do Gabinete. Requisito 01.1 |

## 8. Relação com outras fichas

Ficha 04 fornece o andamento de emendas para o exemplo de consulta entre áreas. Ficha 14 depende de uma decisão própria sobre acesso entre mandatos.

---

# FICHA 02 — Produção e tramitação legislativa

**Destino sugerido:** Mandato Prime
**Subtítulo:** Possível extensão da área legislativa
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Acompanhar proposições próprias desde a preparação até a tramitação e consultar projetos de interesse do gabinete. A ficha cobre o acompanhamento de proposições identificadas.

**Participantes.** Equipe legislativa e parlamentar. O áudio menciona o envio de textos a um setor da casa para análise em alguns casos. Os responsáveis internos e o papel desse setor dependem da rotina real.

**Fluxo de referência.** Acompanhar a preparação da proposição própria, consultar o andamento após apresentação e acessar também os projetos identificados como de interesse.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:02:20 a 00:03:22 | A fala cita preparação, análise antes de apresentar, comissões, projetos próprios e projetos de interesse. |
| 00:06:06 a 00:06:40 | Produção legislativa depende de informação sobre o que está acontecendo. O alerta recorrente por pauta é detalhado na ficha 03. |
| Documentação anterior | A especificação de Mandato Prime de 18/11 descreve a Pesquisa Legislativa. A cobertura atual da preparação e da tramitação ainda precisa ser conferida. |

## 3. Requisitos propostos

- **Requisito 02.1.** Representar o acompanhamento de uma proposição própria durante a preparação e, se a equipe confirmar esse uso, indicar a análise anterior à apresentação.
- **Requisito 02.2.** Acompanhar as etapas públicas de uma proposição apresentada, incluindo movimentações em comissões quando existirem na fonte acordada.
- **Requisito 02.3.** Disponibilizar a consulta de uma proposição de interesse, ainda que tenha autoria externa ao mandato.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Própria ou de interesse | Distingue a origem da proposição para a equipe. A regra de associação ao gabinete será verificada no produto. |
| Preparação e análise | Etapas internas ou anteriores à apresentação, quando documentadas no fluxo acordado. |
| Tramitação | Movimentações com registro da casa após apresentação. Etapa interna e movimentação pública têm origens distintas. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Identificar o que existe para consulta, preparação e acompanhamento de proposições. |
| Servidor e dados | Verificar se registros internos e proposições públicas já podem ser relacionados e qual evidência permite a ligação. |
| Integração | Conferir a origem dos registros públicos e a cobertura de comissões antes de detalhar o fluxo. |

## 6. Cenários de aceite propostos

- **Aceite 02.1.** Com uma proposição própria em preparação, percorrer as etapas internas acordadas e conferir o estado apresentado. Aplicar o cenário de análise prévia se essa etapa for aprovada.
- **Aceite 02.2.** Com uma proposição já apresentada e uma movimentação disponível na origem, localizar a movimentação e conferir a etapa registrada.
- **Aceite 02.3.** Com um projeto de interesse de autoria externa, consultar o seu andamento e verificar se o registro permanece identificável como projeto de interesse.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 02.A | Quais etapas de preparação, análise e tramitação já existem no painel? | Determina o que será reaproveitado. Requisitos 02.1, 02.2, 02.3 |
| 02.B | A análise prévia precisa ser registrada? Quais etapas e responsáveis entram? | Define o limite do acompanhamento interno. Requisito 02.1 |
| 02.C | Como identificar e vincular uma proposição própria quando ela for apresentada à casa? | Define a junção entre o registro interno e a fonte pública. Requisito 02.2 |

## 8. Relação com outras fichas

Ficha 03 trata de busca recorrente por tema. Esta ficha parte de uma proposição identificada, própria ou de interesse.

---

# FICHA 03 — Monitoramento legislativo por tema e alertas

**Destino sugerido:** Mandato Prime
**Subtítulo:** Extensão da Pesquisa Legislativa
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Acompanhar temas escolhidos pelo gabinete e sinalizar novidades encontradas nas fontes acordadas. A gravação cita atuação na Câmara, no Senado e em comissões, com cobertura estadual e do Executivo a avaliar.

**Participantes.** Equipe do gabinete que seleciona temas e acompanha novidades. Quem pode configurar fontes e quem recebe alertas ainda precisam ser definidos.

**Fluxo de referência.** Selecionar tema e termos de busca, consultar as fontes aprovadas e sinalizar novidades conforme a regra de alerta definida.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:03:08 a 00:04:15 | Acompanhar pautas de interesse, inclusive de projetos de autoria externa. A fala cita Câmara, Senado, comissões e atualização diária como objetivo. |
| 00:04:30 a 00:06:06 | A pauta pode incluir a casa estadual. Decretos e portarias de órgãos do Executivo aparecem condicionados à viabilidade. Três e cinco temas foram exemplos de pacote. |
| 00:06:13 a 00:06:40 | O alerta é citado para novidade apresentada, publicação, ato ou discussão relacionada ao tema. |

## 3. Requisitos propostos

- **Requisito 03.1.** Usar temas e palavras-chave definidos pelo gabinete para representar o que ele quer acompanhar.
- **Requisito 03.2.** Buscar novidades e movimentações pertinentes nas fontes acordadas. Tratar fontes de comissões, casa estadual e Executivo conforme a cobertura verificada.
- **Requisito 03.3.** Sinalizar ao gabinete os itens encontrados, com referência que permita conferir a publicação ou movimentação de origem.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Tema e palavras-chave | Pauta escolhida pela equipe e termos usados na busca. A regra de correspondência fica em aberto. |
| Item encontrado | Projeto, movimentação, discussão ou ato pertinente, conforme o que cada fonte disponibiliza. |
| Alerta | Aviso sobre uma novidade encontrada. Frequência, destinatário e canal precisam ser decididos. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Comparar a Pesquisa Legislativa atual com a configuração de temas e a consulta de novidades. |
| Servidor e dados | Verificar como o produto identifica o item e sua origem. Conferir como distinguir publicação nova de movimentação de item existente, se a fonte permitir. |
| Integração | Medir a cobertura de cada fonte antes de propor frequência ou compromisso de atualização. |

## 6. Cenários de aceite propostos

- **Aceite 03.1.** Com um tema e termos acordados, usar essa configuração na consulta e conferir se ela corresponde à pauta selecionada pelo gabinete.
- **Aceite 03.2.** Com uma fonte da cobertura aprovada e um item conhecido, conferir o resultado com o registro original. Avaliar fontes do Executivo somente se forem selecionadas.
- **Aceite 03.3.** Com uma novidade que atende à regra de alerta aprovada, verificar se chega ao destinatário definido e permite localizar a fonte.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 03.A | Quais casas, comissões e órgãos serão cobertos primeiro? Em quais fontes a atualização diária é viável? | Define cobertura e frequência. Requisito 03.2 |
| 03.B | Quem recebe os alertas, por qual canal e sob quais condições de novidade? | Define a entrega dos avisos. Requisito 03.3 |
| 03.C | Como temas e palavras-chave devem ser combinados? | Define o critério de busca. Exemplos de pacotes não representam limite fixo. Requisitos 03.1, 03.2 |

## 8. Relação com outras fichas

Ficha 02 acompanha proposições identificadas. Dependência de código ou modelo de dados entre as duas fichas ainda precisa ser verificada.

---

# FICHA 04 — Acompanhamento de emendas e alertas de execução

**Destino sugerido:** Mandato Prime
**Subtítulo:** Extensão do módulo Emendas
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Acompanhar a execução de emendas e comunicar mudanças de andamento. A gravação sugere priorizar emendas individuais impositivas, de saúde e de outras áreas, e avaliar o registro manual quando faltar cobertura.

**Participantes.** Equipe orçamentária que acompanha e registra dados, equipe política que consulta o andamento e parlamentar que precisa de informação para acompanhar repasses. Destinatários exatos dependem da decisão de alertas.

**Fluxo de referência.** Localizar a emenda, conferir etapas e fontes, registrar manualmente nos casos acordados e avisar a equipe sobre as mudanças definidas.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:06:40 a 00:11:16 | O Orçamento acompanha a execução e informa a área política, que mantém contato com quem demanda o recurso. |
| 00:12:00 a 00:16:55 | A conversa cita alertas, automação em parte dos casos, prioridade das individuais impositivas e registro manual de emendas de bancada quando faltar informação. |
| 00:16:55 a 00:19:03 | O número do processo pode ajudar a localizar a execução. Uma fonte agregada pode mostrar empenho ou pagamento sem identificar o beneficiário final ou a entrega. |

## 3. Requisitos propostos

- **Requisito 04.1.** Apresentar o andamento disponível por emenda. Separar apresentação, aprovação ou recusa, empenho e pagamento quando existirem evidências para essas etapas.
- **Requisito 04.2.** Prever registro manual nos cenários aprovados de cobertura insuficiente. Identificar o dado manual e o vínculo com evidência de origem, quando disponível.
- **Requisito 04.3.** Avisar sobre as mudanças de status que a equipe aprovar e permitir consultar o que está confirmado sobre o repasse ao município, estado ou entidade.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Emenda ou processo | O número do processo é referência possível de busca. O identificador usado pelo produto depende da fonte e do cadastro existente. |
| Origem e lançamento | Distinguir dado de uma fonte, dado informado manualmente e informação indisponível. |
| Execução e entrega | Pagamento, repasse identificado e entrega física são informações diferentes. Valor agregado não comprova divisão por beneficiário. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar filtros, lista, detalhe, status, origem dos dados e alertas em Emendas. |
| Servidor e dados | Verificar as etapas que o produto representa, a origem de cada valor e como ele trata falta de informação e lançamento manual. |
| Integração | Conferir fontes por tipo de emenda. Tratar o eventual cadastro de outros recursos no mesmo ambiente como decisão de escopo. |

## 6. Cenários de aceite propostos

- **Aceite 04.1.** Para uma emenda individual de demonstração com dados de origem, comparar as etapas e confirmar que cada registro exibido corresponde à evidência disponível.
- **Aceite 04.2.** Para uma emenda de bancada com dado agregado e informação manual, conferir a distinção de origem. Um beneficiário ou uma entrega sem confirmação deve permanecer sem atribuição comprovada.
- **Aceite 04.3.** Com um evento de mudança definido para alerta, simular a mudança autorizada e verificar o aviso e seu vínculo com a emenda correta.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 04.A | Quais etapas e fontes entram para cada tipo de emenda? O que será preenchido manualmente? | Define cobertura e origem dos estados. Requisitos 04.1, 04.2 |
| 04.B | Quais mudanças disparam alertas e quem os recebe? | Define o fluxo dos avisos. Requisito 04.3 |
| 04.C | Outros recursos citados entram nesta rodada? Como serão identificados? | Define se esse caso entra no mesmo ambiente. Requisitos 04.1, 04.2 |

## 8. Relação com outras fichas

Ficha 01 usa o andamento entre áreas. Fichas 06 e 12 podem consumir emendas ligadas ao evento ou ao território. Ficha 11 usa os registros disponíveis para compor relatórios.

---

# FICHA 05 — Perfil e histórico de lideranças

**Destino sugerido:** Mandato Prime
**Subtítulo:** Extensão do acompanhamento de relacionamentos
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Reunir os vínculos e o histórico de lideranças para a equipe consultar quem representa cada organização, quais atividades estão registradas e quais demandas ou entregas se relacionam àquela pessoa.

**Participantes.** Assessoria que atende ou acompanha lideranças e equipe que consulta o histórico. A recepção foi citada como exemplo de consulta ou cadastro, com inclusão no fluxo ainda em aberto.

**Fluxo de referência.** Localizar a liderança, abrir os vínculos registrados, recuperar o histórico e conferir os dados descritivos de atuação.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:07:20 a 00:10:39 | A área política trata com lideranças e acompanha pedidos e andamento do orçamento. |
| 00:19:12 a 00:22:35 · 00:23:24 a 00:27:13 | A gravação descreve atendimento na recepção e exemplos para dimensionar atuação: organização, porte da rede, frequência e participação em eventos. |
| 00:32:40 a 00:33:11 · 00:57:21 a 00:58:23 | Histórico da pessoa, foto, eventos e ações vinculadas ajudam a recuperar o contexto de contatos anteriores. |

## 3. Requisitos propostos

- **Requisito 05.1.** Consultar uma ficha de liderança com os dados e vínculos registrados, como nome, localidade, organização e foto disponível.
- **Requisito 05.2.** Recuperar o histórico dos contatos, reuniões, eventos, demandas e entregas que tenham relação registrada com a liderança.
- **Requisito 05.3.** Mostrar dados descritivos de atuação apoiados nos registros, como recorrência de eventos, participação registrada e alcance informado.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Liderança | Pessoa identificada em relação a um grupo, organização ou contexto. Os campos do cadastro ainda serão acordados. |
| Histórico e vínculo | Relação documentada da pessoa com contato, evento, demanda ou entrega. |
| Alcance e participação | Sinais citados para descrever atuação. A gravação não define cálculo, pontuação ou classificação. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Mapear as consultas de pessoas, organizações e histórico existentes. Verificar se há cadastro na recepção. |
| Servidor e dados | Identificar os vínculos já armazenados e se a origem permite sustentar os dados de atuação. |
| Integração | Conferir o relacionamento com Eventos, Emendas e Acervo antes de propor agregações. |

## 6. Cenários de aceite propostos

- **Aceite 05.1.** Com uma liderança de demonstração que tenha localidade, organização e foto registrada, abrir a ficha e conferir esses vínculos.
- **Aceite 05.2.** Com um evento, uma demanda e uma entrega efetivamente relacionados à liderança, localizar cada referência no histórico e conferir a origem.
- **Aceite 05.3.** Com dados de atuação disponíveis, conferir os indicadores acordados com os registros. Onde faltar dado, evitar inferir participação, alcance ou nota.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 05.A | Quais sinais de atuação são relevantes? A equipe quer dados descritivos ou propõe outro método? | Define a apresentação de alcance e participação. Requisito 05.3 |
| 05.B | O atendimento na recepção entra nesta entrega? Quem pode consultar e registrar vínculos? | Define o ponto de entrada e os acessos. Requisitos 05.1, 05.2 |

## 8. Relação com outras fichas

Ficha 06 fornece eventos e registros relacionados. Ficha 04 fornece as informações de emendas documentadas. Ficha 13 trata da recuperação de fotos por pessoa.

---

# FICHA 06 — Agenda, acervo e relatório de eventos

**Destino sugerido:** Mandato Prime
**Subtítulo:** Extensão de Agenda e Eventos
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Reunir o planejamento e o histórico de um evento no mesmo registro. A equipe deve conseguir preparar a visita, consultar quem esteve presente e recuperar fotos, assuntos e compromissos.

**Participantes.** Pessoa que solicita ou organiza o evento, responsável no gabinete, equipe de apoio e parlamentar. A gravação cita lideranças e autoridades presentes. A divisão de tarefas ainda precisa ser definida.

**Fluxo de referência.** Preparar um evento na agenda, registrar o contexto da visita e reunir o relatório, as presenças, os compromissos e as fotos depois do evento.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:27:13 a 00:29:18 | Agenda, nome do evento, contato, solicitante, responsável, equipe e relatório com presenças, assuntos, falas e compromissos. |
| 00:29:42 a 00:31:34 | Preparar informações e pessoas presentes antes da chegada do parlamentar. O exemplo inclui emendas relacionadas à visita. |
| 00:56:38 a 00:57:11 | Acervo do evento e fotos selecionadas têm finalidades distintas. A busca por pessoa é tratada na ficha 13. |

## 3. Requisitos propostos

- **Requisito 06.1.** Cadastrar ou localizar o evento na agenda e reunir os dados de preparação acordados para a equipe e seus contatos.
- **Requisito 06.2.** Associar ao evento as pessoas e informações relevantes para a visita, incluindo o vínculo com emendas quando a relação estiver registrada.
- **Requisito 06.3.** Manter no registro do evento as fotos e o relatório posterior, com presenças, assuntos tratados, falas relevantes e compromissos assumidos.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Evento | Registro comum para preparação, execução e histórico. Campos obrigatórios precisam ser definidos. |
| Pessoa vinculada | Pessoa relacionada ao evento como contato, organizador ou outro papel definido. Presença exige registro próprio. |
| Assunto e compromisso | Assunto é o que foi tratado. Compromisso é uma ação assumida. O relatório deve permitir conferi-los separadamente. |
| Foto e seleção | O acervo do evento reúne as imagens armazenadas. O subconjunto selecionado tem tratamento a definir. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar cadastro, detalhe e registro de conclusões na agenda ou em Eventos. |
| Servidor e dados | Verificar os vínculos entre evento, responsável, participantes, compromissos e fotos. Identificar onde ficam as permissões de consulta. |
| Integração | Conferir cadastro de pessoas e vínculo com Emendas. A forma de armazenar e selecionar imagens depende do acervo que já existir. |

## 6. Cenários de aceite propostos

- **Aceite 06.1.** Com um evento de demonstração, cadastrar ou abrir o registro e conferir nome, contato, solicitante, responsável e equipe entre os campos aprovados.
- **Aceite 06.2.** Com participantes e uma emenda vinculados ao evento, conferir a preparação da visita e a origem dos dados de execução da emenda.
- **Aceite 06.3.** Com relatório e fotos disponíveis, recuperar tudo a partir do mesmo evento e distinguir assunto discutido de compromisso registrado.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 06.A | Quais campos são obrigatórios antes e depois do evento? Quem preenche cada etapa? | Define a divisão de tarefas e o formulário. Requisitos 06.1, 06.3 |
| 06.B | Como a equipe registra a presença e aproveita a leitura da ficha 08? | Define a relação entre o objeto evento e o registro de entrada. Requisitos 06.2, 06.3 |
| 06.C | Qual conjunto de fotos será armazenado e quem poderá consultar cada conjunto? | Define a composição e os acessos do acervo. Requisito 06.3 |

## 8. Relação com outras fichas

Fichas 07 e 08 usam o evento para identificar a origem do cadastro ou da presença. Fichas 10, 12 e 13 consultam registros de evento quando houver vínculo.

---

# FICHA 07 — QR do assessor e cadastro pelo WhatsApp

**Destino sugerido:** Mandato Prime
**Subtítulo:** Fluxo de captação ligada a eventos
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Usar o QR reutilizável do assessor para indicar a origem de um cadastro iniciado pelo WhatsApp durante sua atuação em um evento.

**Participantes.** Assessor associado ao evento, pessoa que lê o QR e inicia a conversa, e assistente ou atendimento do gabinete.

**Fluxo de referência.** Associar o QR do assessor à atuação no evento. A pessoa lê o QR, inicia a conversa e, ao concluir o cadastro, fica relacionada à origem registrada.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:33:59 a 00:36:17 | QR próprio do assessor. A equipe pode associar mais de um assessor ao mesmo evento e vincular os cadastros obtidos enquanto durar a atuação. |
| 00:36:17 a 00:38:26 | A pessoa lê o QR, inicia contato com o gabinete e faz cadastro. A gravação menciona LGPD, o assistente e vínculos com evento, assessor, localidade e tema. |
| 01:01:28 a 01:01:44 | Possibilidade de dar acesso a outras lideranças, ainda sem regra de permissões. O cartão NFC foi citado em outro contexto, de kit comercial. |

## 3. Requisitos propostos

- **Requisito 07.1.** Permitir que a atuação do assessor vincule seu QR reutilizável ao evento em que está trabalhando.
- **Requisito 07.2.** Encaminhar a pessoa ao contato oficial do gabinete para que ela possa iniciar a conversa. O caminho da leitura ao contato precisa ser definido.
- **Requisito 07.3.** Após o cadastro, registrar o assessor e o evento de origem. Relacionar localidade e tema quando esses vínculos estiverem registrados.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| QR do assessor | Identifica o assessor no fluxo de origem do cadastro. O mesmo QR pode ser usado em eventos distintos. |
| Atuação no evento | Intervalo ou condição em que os contatos são atribuídos ao evento. Como começa e termina ainda precisa ser definido. |
| Conversa e cadastro | Iniciar conversa e concluir cadastro são etapas diferentes. A gravação deixa em aberto o conteúdo da etapa de privacidade. |
| Origem | Vínculo com assessor e evento. Localidade e tema se apoiam nos dados registrados para aquele contato. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Verificar onde um assessor poderá associar o QR ao evento e em que etapa a pessoa fornece seus dados. |
| Servidor e dados | Conferir como a origem chegaria ao cadastro e como manter o vínculo com a atuação correta. |
| Integração | Identificar o canal oficial de WhatsApp que o projeto usa, caso exista, e o que ele consegue receber ou preservar como referência de origem. |

## 6. Cenários de aceite propostos

- **Aceite 07.1.** Com dois assessores vinculados ao mesmo evento, usar cada QR em uma sessão de demonstração e conferir a identificação do assessor e do evento.
- **Aceite 07.2.** Após ler o código no caminho aprovado, conseguir abrir o contato correto e iniciar a conversa. O cadastro deve respeitar as etapas e campos que a equipe decidir.
- **Aceite 07.3.** Ao concluir cadastros de demonstração por QR de assessores diferentes, conferir que cada origem foi associada corretamente e que os vínculos adicionais correspondem ao que foi informado.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 07.A | O QR abre um cartão de contato, o WhatsApp ou uma página intermediária? Como a origem será preservada até o cadastro? | Define o caminho entre a leitura e o registro. Requisitos 07.2, 07.3 |
| 07.B | Como começa e termina a atuação do assessor? Pode haver mais de um evento ativo para o mesmo QR? | Define a atribuição do cadastro. Requisitos 07.1, 07.3 |
| 07.C | Quais campos e orientações serão apresentados? Quem pode usar o QR e acessar os contatos? | Define conteúdo, finalidade e permissões. Requisitos 07.1, 07.2, 07.3 |

## 8. Relação com outras fichas

Ficha 06 fornece o evento. Ficha 08 usa outros códigos para inscrição e presença. Ficha 09 pode consumir os vínculos confirmados do cadastro, conforme a finalidade aprovada.

---

# FICHA 08 — Inscrição e entrada no evento por QR

**Destino sugerido:** Mandato Prime
**Subtítulo:** Fluxo de inscrição e registro de presença
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Registrar a inscrição em um evento e confirmar a presença na entrada com um código de acesso recebido depois do cadastro.

**Participantes.** Pessoa que se inscreve e equipe responsável pela leitura na entrada. Canal de entrega do código e permissões de leitura ainda precisam ser definidos.

**Fluxo de referência.** Ler o QR de inscrição, concluir o cadastro, receber o QR de entrada e registrar presença quando a equipe reconhecer o código no evento.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:42:10 a 00:42:44 | Exemplo de inscrição em uma sessão solene por leitura de QR na entrada. |
| 00:42:44 a 00:43:03 | Depois do cadastro, a pessoa recebe outro código. A leitura desse código registra a entrada. |
| 00:43:03 a 00:43:37 | O envio de material e pergunta depois do evento foi citado como retorno, detalhado na ficha 09. |

## 3. Requisitos propostos

- **Requisito 08.1.** Abrir o cadastro do evento a partir do QR de inscrição e relacionar a inscrição ao evento correspondente.
- **Requisito 08.2.** Disponibilizar, depois do cadastro, um segundo QR que a equipe possa ler na entrada.
- **Requisito 08.3.** Registrar presença quando a equipe confirmar a leitura do código de entrada no evento correspondente.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| QR de inscrição | Ponto de acesso ao cadastro para aquele evento. |
| QR de entrada | Código apresentado após o cadastro. O significado exato, a entrega e as regras de reutilização precisam ser definidos. |
| Inscrição e presença | Inscrição registra o cadastro. Presença decorre da leitura reconhecida na entrada. Um cadastro concluído, por si, não indica presença. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Separar a experiência da pessoa inscrita e da equipe que lê a credencial. Conferir se já existem telas ou fluxos de inscrição. |
| Servidor e dados | Verificar as relações de inscrição, código, evento e confirmação de presença. A regra para leitura inválida ou repetida fica em aberto. |
| Integração | Conferir o canal de entrega escolhido, caso exista, e o vínculo com o registro do evento da ficha 06. |

## 6. Cenários de aceite propostos

- **Aceite 08.1.** Com um QR de inscrição de demonstração, cadastrar uma pessoa e conferir que a inscrição ficou associada ao evento certo e ainda sem presença.
- **Aceite 08.2.** Depois do cadastro, receber o código pelo caminho aprovado e conferir que ele serve à entrada do evento associado.
- **Aceite 08.3.** Com um código reconhecido, registrar a entrada e confirmar o estado de presença no evento. Aplicar as regras aprovadas para leituras inválidas ou repetidas, se definidas.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 08.A | Que dados a inscrição pede? O segundo QR representa uma pessoa, um convite ou outra unidade? | Define relação entre cadastro e credencial. Requisitos 08.1, 08.2 |
| 08.B | Como o código é entregue e quem fará a leitura? | Define a interface e a integração da entrada. Requisitos 08.2, 08.3 |
| 08.C | Qual resultado a equipe espera para leituras inválidas ou repetidas? | Define os casos de exceção do registro de presença. Requisito 08.3 |

## 8. Relação com outras fichas

Ficha 06 contém o evento e seu relatório. Ficha 07 usa um QR diferente, ligado ao assessor. Ficha 09 trata da comunicação após o evento.

---

# FICHA 09 — Comunicação segmentada e pesquisas

**Destino sugerido:** Mandato Prime · execução dos disparos em definição
**Subtítulo:** Funcionalidade do produto e possível serviço complementar
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Selecionar destinatários com base em vínculos cadastrados para comunicados e perguntas, e relacionar as respostas ao histórico conhecido.

**Participantes.** Equipe que prepara a comunicação, pessoa destinatária e operador do envio, a definir. O produto sugerido é o Mandato Prime. A execução dos disparos foi discutida como possível serviço complementar da Estratos Tech ou de outro prestador.

**Fluxo de referência.** Escolher comunicado e vínculos, conferir destinatários, enviar na forma aprovada e relacionar as respostas à pergunta e ao contato.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:38:26 a 00:42:08 | Seleção por tema, localidade ou participação registrada, inclusive com combinação de vínculos. A gravação não define a regra dessas combinações. |
| 00:43:03 a 00:45:27 | Vídeo de agradecimento, pergunta de avaliação e consulta sobre projeto de lei são exemplos de comunicação e retorno. |
| 00:45:27 a 00:49:09 | Integração de disparo foi discutida. O serviço de enviar pode ser tratado de forma opcional e pode envolver outro prestador. |

## 3. Requisitos propostos

- **Requisito 09.1.** Selecionar o público de uma comunicação pelos vínculos autorizados para sua finalidade, conforme a regra aprovada de filtros e combinações.
- **Requisito 09.2.** Conferir a seleção e encaminhar a comunicação pelo canal e pela forma de operação que forem aprovados.
- **Requisito 09.3.** Relacionar uma resposta recebida ao contato e à pergunta ou pesquisa correspondentes. Manter a referência ao evento quando esse vínculo fizer parte do fluxo.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Vínculo registrado | Relação de origem conhecida com tema, município ou evento. Um vínculo no cadastro não determina sozinho se é possível usá-lo em um envio. |
| Seleção de público | Resultado da aplicação dos filtros. A lógica de combinar dois ou mais vínculos ainda precisa ser decidida. |
| Pergunta e resposta | A pergunta faz parte da comunicação. A resposta pertence a um contato e a uma pergunta que possam ser identificados. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar onde a equipe consulta vínculos, confere destinatários e recupera respostas. |
| Servidor e dados | Verificar quais vínculos têm origem registrada, quais podem ser usados para a finalidade e como a resposta pode ser associada à pergunta. |
| Integração | Conferir o canal oficial de WhatsApp citado e o que depende de uma integração. Identificar operação, canal e fornecedor somente após decisão. |

## 6. Cenários de aceite propostos

- **Aceite 09.1.** Com uma base de demonstração e uma finalidade aprovada, aplicar critérios simples e combinados. O público deve corresponder à combinação escolhida e aos vínculos permitidos.
- **Aceite 09.2.** Com um canal validado, conferir o público e simular o envio de demonstração na forma de operação decidida, sem usar destinatários reais no cenário de aceite.
- **Aceite 09.3.** Receber uma resposta de teste e conferir sua associação ao contato e à pergunta certos. Se a origem incluir um evento, conferir também esse vínculo.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 09.A | Quais vínculos podem ser usados para cada finalidade, como combinar filtros e como a pessoa controla o recebimento de mensagens? | Define o comportamento da seleção e as condições do envio. Requisitos 09.1, 09.2 |
| 09.B | Quem vai operar os disparos: o próprio cliente, a Estratos Tech como serviço complementar ou outro prestador? | Define a fronteira comercial e operacional. Requisito 09.2 |
| 09.C | Que integração ou evidência associa uma resposta ao contato e à pergunta? | Define o retorno e o histórico. Requisito 09.3 |

## 8. Relação com outras fichas

Ficha 07 fornece vínculos de origem do cadastro. Fichas 06 e 08 fornecem contexto ou presença em um evento. Ficha 03 pode fornecer contexto legislativo quando houver comunicação relacionada a uma pauta.

---

# FICHA 10 — Rascunho de discurso com IA

**Destino sugerido:** Mandato Prime
**Subtítulo:** Uso dos registros de eventos na preparação de falas
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Preparar um rascunho de discurso com apoio da IA e dos relatórios pertinentes. O texto precisa apoiar a conferência e a revisão humana dos fatos de um evento ou visita.

**Participantes.** Equipe ou parlamentar que pede o rascunho, conforme permissão a definir. Pessoa responsável por revisar nomes, números, falas e compromissos antes de usar o texto.

**Fluxo de referência.** Selecionar evento ou visita, reunir os registros pertinentes, solicitar o rascunho e conferir suas informações com o material de origem.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:30:23 a 00:31:02 | Na visita, o parlamentar precisa saber o que aconteceu no local e a situação das emendas que tenha encaminhado. |
| 00:31:34 a 00:32:15 | A gravação cita recuperar relatórios de edições anteriores e pedir à IA um discurso com os pontos principais e o que foi dito. |
| 00:54:36 a 00:55:00 | Autoridades e contexto municipal aparecem como apoio à preparação da fala. |

## 3. Requisitos propostos

- **Requisito 10.1.** Recuperar os registros aprovados e pertinentes ao evento ou à visita, incluindo relatórios anteriores quando disponíveis.
- **Requisito 10.2.** Gerar um rascunho apoiado nesses registros. O rascunho deve preservar a diferença entre fato registrado, relato atribuído e informação que falta.
- **Requisito 10.3.** Permitir a conferência dos pontos usados no rascunho com os registros disponíveis antes do uso.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Contexto de geração | Evento, visita ou edição anterior e os registros expressamente escolhidos para apoiar o texto. |
| Rascunho | Texto de preparação a revisar. Formato em tópicos ou texto corrido ainda precisa ser escolhido. |
| Dado ausente | Nome, valor, fala ou compromisso sem apoio no contexto fornecido. Deve ser identificado para revisão em vez de preenchido por inferência. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Identificar onde a equipe pode consultar ou selecionar registros e conferir o rascunho gerado. |
| Servidor e dados | Conferir se os registros podem ser recuperados no escopo autorizado e se a saída pode ser relacionada ao material usado. |
| Integração | Verificar o que o projeto já tem para geração com IA e quais fontes aprovadas podem ser usadas. A gravação não escolhe modelo ou fornecedor. |

## 6. Cenários de aceite propostos

- **Aceite 10.1.** Com um evento de demonstração e dois relatórios de referência, conferir se o contexto recuperado corresponde às edições escolhidas.
- **Aceite 10.2.** Gerar um rascunho para o mesmo caso. Os nomes, valores, falas e compromissos incluídos devem ter apoio nesses registros. Informações ausentes ficam marcadas para revisão.
- **Aceite 10.3.** Comparar os pontos do rascunho com o material de origem e confirmar que a equipe consegue realizar a revisão antes do uso.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 10.A | Quais registros podem alimentar a geração? Quem pode solicitá-la e consultar o contexto? | Define origem, seleção e acesso às informações. Requisito 10.1 |
| 10.B | A equipe quer um roteiro em tópicos, texto corrido ou as duas opções? | Define a forma do rascunho e da revisão. Requisito 10.2 |
| 10.C | Como a equipe prefere conferir o apoio de cada ponto no material de origem? | Define a experiência de validação do texto. Requisito 10.3 |

## 8. Relação com outras fichas

Ficha 06 fornece relatórios de eventos. Ficha 12 pode fornecer contexto da visita. Emendas da ficha 04 só entram se estiverem selecionadas e relacionadas ao contexto.

---

# FICHA 11 — Retrospectiva e relatórios configuráveis

**Destino sugerido:** Mandato Prime
**Subtítulo:** Extensão de relatórios do mandato
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Gerar relatórios sob demanda e recuperar uma retrospectiva das ações e entregas do mandato a partir de registros disponíveis. A equipe deve conseguir verificar os resultados de um recorte pelo seu contexto.

**Participantes.** Equipe do gabinete e parlamentar que consultam ou produzem relatórios. Quem pode gerar, compartilhar ou acessar a saída depende da definição de permissões.

**Fluxo de referência.** Definir o recorte, reunir os registros pertinentes e gerar a consulta de relatório ou retrospectiva conforme a apresentação aprovada.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:50:14 a 00:50:52 | A equipe relata dificuldade de consolidar o que o mandato fez e divergência entre números informados. |
| 00:52:17 a 00:53:25 | Recuperar acervo, recursos, destinos e resultados. A retrospectiva do Spotify aparece como analogia para mostrar o período de atuação. |
| 00:53:25 a 00:54:36 | A gravação propõe parametrizar relatórios por pauta, área ou perfil e cita o recorte por município e saúde. Quatro anos é um exemplo de período. |

## 3. Requisitos propostos

- **Requisito 11.1.** Selecionar os recortes acordados para o relatório. A gravação cita período, município e recortes como área, pauta ou perfil conforme os dados disponíveis.
- **Requisito 11.2.** Consolidar as ações, recursos, entidades ou resultados registrados para o recorte selecionado, distinguindo execução financeira e entrega física.
- **Requisito 11.3.** Permitir uma consulta sob demanda para relatório ou retrospectiva com base nesses recortes, sem exigir que a equipe monte cada consulta à mão.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Recorte | Seleção dos filtros que a equipe aprovar e que os registros sustentem. |
| Valor e destino | Recurso e entidade ou localidade associados à origem. A etapa financeira deve conservar o significado usado no registro. |
| Resultado ou entrega | Ação ou entrega com registro disponível, como serviço, equipamento ou obra. Um pagamento não comprova uma entrega física. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Identificar relatórios, filtros e saídas já disponíveis. Conferir se retrospectiva e relatório podem usar a mesma base. |
| Servidor e dados | Verificar filtros, origem dos números e tratamento de dados indisponíveis. Conferir quais recursos e resultados podem ser agregados com significado comum. |
| Integração | Conferir vínculos com Emendas, município, ações, eventos e acervo quando registrados. |

## 6. Cenários de aceite propostos

- **Aceite 11.1.** Com registros de demonstração em dois municípios ou áreas, aplicar os recortes aprovados e conferir que apenas os registros pertinentes sejam reunidos.
- **Aceite 11.2.** Comparar valores e resultados selecionados com as fontes. Um registro de pagamento sem evidência de entrega continua sendo apresentado como dado financeiro.
- **Aceite 11.3.** Alterar o recorte e gerar outra consulta. Conferir que o resultado responde aos filtros escolhidos, tanto para relatório quanto para retrospectiva no formato aprovado.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 11.A | Quais filtros, resultados e fontes entram no primeiro relatório? | Define os recortes que serão sustentados. Requisitos 11.1, 11.2 |
| 11.B | Relatório e retrospectiva terão a mesma saída ou apresentações distintas? Em que formato? | Define a experiência de geração e consulta. Requisito 11.3 |
| 11.C | Que critério permite associar um recurso, ação ou entrega ao município e ao período? | Define como ler e verificar cada valor agregado. Requisitos 11.1, 11.2 |

## 8. Relação com outras fichas

Ficha 04 fornece registros de execução. Ficha 06 pode fornecer ações e eventos vinculados. Ficha 12 usa recortes municipais para apoiar consultas de visita.

---

# FICHA 12 — Resumo municipal para preparar visitas

**Destino sugerido:** Mandato Prime
**Subtítulo:** Consulta territorial ligada às visitas do mandato
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Preparar a equipe e o parlamentar para uma visita com um resumo de quem atua no município e o que o mandato já fez ali.

**Participantes.** Assessoria que prepara a visita e parlamentar que consulta as informações. A equipe responsável por atualizar nomes, cargos e fotos ainda não foi definida.

**Fluxo de referência.** Consultar o município da visita e recuperar autoridades, lideranças e histórico de ações do mandato com os vínculos disponíveis.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:30:23 a 00:31:02 | A preparação inclui informações de visita e de emendas associadas ao local. |
| 00:32:40 a 00:33:11 | A gravação usa a ideia de carômetro e aponta a necessidade de identificar pessoas e recuperar o histórico do local. |
| 00:54:42 a 00:56:18 | Cita prefeito, secretários da pauta e vereadores com nome e foto, além de ações já realizadas no município. A fonte do cadastro não foi escolhida. |

## 3. Requisitos propostos

- **Requisito 12.1.** Consultar o resumo para um município definido pela equipe antes de uma visita.
- **Requisito 12.2.** Apresentar autoridades e lideranças com informações disponíveis, como nome, cargo e foto quando registrada.
- **Requisito 12.3.** Reunir ações e emendas ligadas ao município com as etapas e entregas efetivamente registradas.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Município | Referência territorial da consulta. O identificador e a ligação com a agenda dependem do cadastro existente. |
| Carômetro | Consulta de pessoas com nome, cargo e foto quando disponível. Reconhecimento facial é outra opção, tratada na ficha 13. |
| Histórico territorial | Ações, emendas e entregas que tenham vínculo registrado com o município. O resumo precisa conservar as lacunas da fonte. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar as consultas atuais de território e agenda. Verificar onde um resumo de visita se encaixa na rotina. |
| Servidor e dados | Verificar chaves e vínculos para pessoas, cargos, municípios, fotos, ações e emendas, sem presumir cadastro completo. |
| Integração | Confirmar a origem dos dados e como cada pessoa ou ação passa a constar no resumo. |

## 6. Cenários de aceite propostos

- **Aceite 12.1.** Consultar um município de demonstração e conferir que o contexto exibido corresponde à localidade escolhida.
- **Aceite 12.2.** Com autoridades e lideranças registradas, conferir nome, cargo e foto com a origem. Uma foto ausente deve continuar sem foto confirmada.
- **Aceite 12.3.** Com ações e emendas ligadas ao município, conferir as referências e as etapas disponíveis. Uma entrega precisa de evidência própria para ser apresentada como realizada.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 12.A | Qual será a origem de nomes, cargos e fotos e quem atualiza essas informações? | Define cobertura, operação e validade do carômetro. Requisito 12.2 |
| 12.B | A consulta faz parte da visita na agenda ou fica disponível como resumo independente no painel? | Define onde o fluxo começa. Requisito 12.1 |
| 12.C | Quais ações e etapas são pertinentes ao resumo da visita? | Define o recorte e os vínculos que serão consultados. Requisito 12.3 |

## 8. Relação com outras fichas

Ficha 05 pode fornecer lideranças. Ficha 06 pode fornecer contexto de eventos. Fichas 04 e 11 fornecem execução ou recortes disponíveis. Ficha 10 pode usar o resumo na preparação da fala.

---

# FICHA 13 — Acervo e busca de fotos por pessoa

**Destino sugerido:** Mandato Prime
**Subtítulo:** Vínculo de fotos proposto · reconhecimento facial em avaliação
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Recuperar fotos e eventos em que uma pessoa esteve com o parlamentar, quando existir vínculo registrado com o acervo. A busca automática por rosto é uma modalidade possível a avaliar.

**Participantes.** Equipe que organiza ou consulta o acervo. Quem poderá associar pessoas às imagens e quem poderá consultar esses vínculos depende de decisão.

**Fluxo de referência.** Associar a foto à pessoa e ao contexto, depois recuperar as imagens por pessoa. A busca automática por rosto depende de aprovação própria.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:28:34 a 00:28:56 | A gravação diferencia o acervo do evento da seleção feita para publicação. |
| 00:56:18 a 00:58:31 | A fala propõe localizar imagens de uma pessoa e recuperar evento, local, data e contexto. "Face ID", Google Fotos e Apple Fotos são referências de experiência de busca. |
| Print da conversa | O print levanta uma possível integração para validação facial. A gravação descreve o uso em busca no acervo e deixa a implementação em aberto. |

## 3. Requisitos propostos

- **Requisito 13.1.** Vincular fotos selecionadas às pessoas e, quando houver contexto registrado, ao evento, local e data.
- **Requisito 13.2.** Consultar uma pessoa e recuperar suas imagens associadas e o contexto registrado para cada imagem.
- **Requisito 13.3.** Se a busca automática por rosto for aprovada, definir quais imagens entram, quem tem acesso e como uma associação sugerida será verificada ou corrigida.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Vínculo confirmado | Associação entre pessoa e foto sustentada pelo registro aprovado do acervo. |
| Sugestão de associação | Resultado possível de busca por rosto se essa modalidade for aprovada. A equipe precisa definir como conferir a sugestão. |
| Busca no acervo | Consulta por pessoa ou por rosto para localizar fotos. As referências a aplicativos ilustram o comportamento e não endereçam login ou verificação documental. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Localizar a experiência atual de anexar, selecionar e consultar imagens. Conferir como indicar contexto e associação. |
| Servidor e dados | Identificar vínculos com evento, pessoa, local e data. Se busca por rosto entrar, validar antes as condições autorizadas para processar, consultar e corrigir os vínculos. |
| Integração | A necessidade de tecnologia externa depende da decisão sobre a modalidade de busca. Fornecedor e forma de processamento estão em aberto. |

## 6. Cenários de aceite propostos

- **Aceite 13.1.** Com fotos de demonstração e um vínculo confirmado, conferir que a associação mantém a referência à pessoa e ao contexto disponível.
- **Aceite 13.2.** Consultar uma pessoa vinculada. Recuperar as imagens correspondentes e conferir cada evento, data e local registrados.
- **Aceite 13.3.** Somente se a busca por rosto for aprovada, verificar a diferença entre associação sugerida e confirmada e testar o tratamento acordado para resultado incorreto ou incerto.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 13.A | A primeira versão terá catalogação por pessoa, busca automática por rosto ou ambas? | Define a modalidade e a necessidade de processamento facial. Requisitos 13.1, 13.2, 13.3 |
| 13.B | Quais imagens, finalidades e papéis serão autorizados? | Define o escopo de dados e de acesso. Requisitos 13.1, 13.2, 13.3 |
| 13.C | Se houver busca por rosto, será necessária integração externa? Como conferir e corrigir uma associação? | Define dependências e validação da modalidade opcional. Requisito 13.3 |

## 8. Relação com outras fichas

Ficha 06 registra eventos e fotos. Ficha 05 pode aproveitar vínculos confirmados no histórico. Ficha 12 consulta fotos registradas para identificação visual sem depender de busca por rosto.

---

# FICHA 14 — Rede de mandatos aliados

**Destino sugerido:** Mandato Prime
**Subtítulo:** Expansão futura · regras de compartilhamento em aberto
**Status:** Escopo em revisão. Estado atual do produto a verificar.

## 1. Objetivo e participantes

Avaliar uma expansão posterior em que mandatos aliados usem o sistema e um mandato de referência possa consultar informações acordadas da rede.

**Participantes.** Mandato de referência e integrantes aliados, como deputados estaduais e vereadores no exemplo gravado. O vínculo entre organizações e os poderes de cada papel precisam ser aprovados.

**Fluxo de referência.** Se a expansão for priorizada, definir o vínculo entre mandatos, delimitar os acessos de cada integrante e então disponibilizar a consulta da rede.

## 2. Evidência de origem

| Trecho ou fonte | O que a fonte registra |
|---|---|
| 00:59:56 a 01:00:38 | A fala imagina disponibilizar o sistema a mandatos aliados em uma etapa posterior. |
| 01:00:44 a 01:01:44 | A gravação cita acompanhamento de informações pelos envolvidos. Permissões, propriedade dos dados e limites de compartilhamento não foram definidos. |

## 3. Requisitos propostos

- **Requisito 14.1.** Permitir um vínculo definido entre um mandato de referência e os mandatos que participem da rede aprovada.
- **Requisito 14.2.** Permitir que os integrantes usem o sistema para suas atividades conforme os acessos acordados.
- **Requisito 14.3.** Oferecer uma consulta da rede limitada às informações cuja visibilidade tiver sido aprovada.

## 4. Dados e estados do fluxo

| Termo | Significado para esta ficha |
|---|---|
| Mandato na rede | Unidade que participa do vínculo. A relação entre mandato e organização do sistema depende do modelo atual. |
| Vínculo entre mandatos | Relação que possibilita a consulta prevista pela regra aprovada. Origem, autorização e encerramento ainda precisam ser definidos. |
| Visibilidade | Conjunto de informações que pode ser consultado por cada parte conforme a relação. Participar da rede não determina acesso integral. |

## 5. O que verificar no produto

| Camada | Evidência ou dependência a localizar |
|---|---|
| Interface | Se a expansão for priorizada, identificar onde a equipe poderia visualizar ou administrar a rede. |
| Servidor e dados | Conferir como o projeto separa mandatos e como permissões são verificadas. Avaliar o impacto de vínculo, leitura e revogação antes de propor um modelo. |
| Integração | As decisões de acesso da ficha 01 ajudam a identificar papéis. A rede exige decisão específica sobre compartilhamento entre mandatos. |

## 6. Cenários de aceite propostos

- **Aceite 14.1.** Com uma rede de demonstração, aplicar os vínculos aprovados e conferir quem faz parte da rede.
- **Aceite 14.2.** Com dois integrantes de teste e escopos distintos, confirmar que cada um acessa suas atividades conforme as permissões definidas.
- **Aceite 14.3.** Na consulta da rede, conferir os dados permitidos e o efeito da revogação do vínculo conforme a regra aprovada.

## 7. Decisões pendentes

| Pergunta | O que confirmar com a equipe | Impacto da decisão |
|---|---|---|
| 14.A | Como a rede se encaixa no modelo atual de organizações e permissões? | Define o modelo de vínculo. Requisitos 14.1, 14.2 |
| 14.B | Quais informações cada mandato compartilha, quem pode consultá-las e quem controla a revogação? | Define os limites da consulta e do acesso. Requisitos 14.1, 14.2, 14.3 |
| 14.C | Que evento aprova essa expansão futura para entrar em implementação? | Mantém a priorização como decisão da equipe. Requisitos 14.1, 14.2, 14.3 |

## 8. Relação com outras fichas

Ficha 01 informa o modelo de papéis. Visibilidade entre mandatos é uma decisão própria e precisa ser delimitada antes da implementação desta expansão.
