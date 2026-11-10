# Roteiro de pitch — Gerenciador de Campanha e Mandato

## Objetivo do material

Este roteiro apresenta o sistema para pessoas sem conhecimento técnico: candidatos, parlamentares, coordenadores, assessores, consultorias e responsáveis administrativos. A narrativa parte dos problemas do dia a dia e mostra como a plataforma organiza a operação sem prometer decisões automáticas ou dados que as fontes não comprovam.

**Mensagem central:** da campanha ao mandato, uma única operação para transformar contatos, território, agenda, recursos e dados públicos em trabalho coordenado e rastreável.

**Duração recomendada:** 8 a 10 minutos, mais 5 minutos de demonstração.

**Tom:** próximo, objetivo e responsável. Falar em pessoas, tarefas e resultados; evitar termos como “multi-tenant”, “callable”, “webhook” e “pipeline”.

---

## Resumo da pesquisa do produto

O sistema reúne dois momentos que normalmente ficam separados:

- **Campanha:** entrada e organização de apoiadores, lideranças, grupos, engajamentos, agenda, território, resultados eleitorais, estratégia, comunicação e controle financeiro.
- **Mandato:** leitura do território, agenda pública e privada, propostas, atividade parlamentar, emendas, reembolsos, pesquisa legislativa e comunicação.

Também há uma camada comum para administrar clientes e equipes, controlar acessos, registrar operações importantes e integrar fontes oficiais e serviços externos.

### Principais dores encontradas

| Dor vivida pela equipe | Consequência prática | Como o sistema responde |
| --- | --- | --- |
| Contatos espalhados em planilhas, celulares e grupos | A equipe perde histórico, duplica cadastros e não sabe quem trouxe cada apoiador | Centraliza pessoas, origens, lideranças, grupos e vínculos da rede |
| Agenda e território não conversam | Mobilizações acontecem sem priorização ou cobertura adequada | Relaciona agenda, eventos, notas de comunidade, mapa e força eleitoral por região |
| O gestor recebe números diferentes de cada área | Decisões são tomadas por impressão, não por uma visão comum | Reúne indicadores eleitorais, financeiros, sociais e operacionais |
| Despesas, contratos, veículos e combustível são controlados manualmente | Surgem duplicidades, estouros de limite e incerteza sobre pagamentos | Organiza orçamento, despesas, prestadores, veículos, combustível, revisões e lotes Pix |
| “Enviado ao banco” é confundido com “pago” | A equipe assume uma quitação que ainda não foi comprovada | Mantém separados os estados de preparação, envio, aceite, processamento e confirmação |
| Informações de emendas estão espalhadas em vários portais | A assessoria gasta horas cruzando dados e pode interpretar valores incorretamente | Consolida evidências do Portal da Transparência, SIOP e Transferegov, preservando a fonte |
| Mudanças importantes são descobertas tarde | A equipe trabalha de forma reativa | Monitora atualizações e gera alertas sem repetir notificações já tratadas |
| Pesquisa legislativa e produção de conteúdo consomem tempo | A comunicação demora e o conhecimento fica concentrado em poucas pessoas | Permite pesquisa em fontes oficiais e apoio de IA com contexto limitado e validação humana |
| Campanha e mandato começam bases separadas | Conhecimento territorial e relacionamentos se perdem após a eleição | Mantém uma plataforma preparada para os dois ciclos |
| Muitas pessoas acessam informações sensíveis | Aumenta o risco de exposição ou alteração indevida | Separa clientes, papéis, áreas permitidas e operações administrativas |

### O que torna a proposta diferente

1. **Continuidade:** campanha e mandato fazem parte da mesma visão de operação.
2. **Contexto territorial:** votos, lideranças, agenda e mobilização podem ser analisados em conjunto.
3. **Responsabilidade financeira:** o produto não chama de pagamento concluído aquilo que ainda está em processamento.
4. **Evidência oficial:** dados públicos mantêm fonte, período e limites de cobertura.
5. **Decisão humana:** a IA apoia análise e redação, mas não recebe autoridade para publicar, pagar ou alterar registros por conta própria.

---

## Roteiro principal — 12 slides

### Slide 1 — Uma operação que não perde a memória

**Texto na tela**

> Gerenciador de Campanha e Mandato
> Pessoas, território, recursos e informação em uma única operação.

**Fala sugerida — 30 segundos**

“Uma campanha mobiliza pessoas, percorre territórios, administra recursos e produz milhares de informações. Quando vem o mandato, boa parte desse conhecimento se perde e a equipe começa de novo. Nossa plataforma organiza essa jornada em um só lugar, da formação da rede ao acompanhamento do trabalho público.”

**Dor que abre a conversa:** perda de memória entre campanha, eleição e mandato.

**Sugestão visual:** uma linha simples com três momentos: campanha → eleição → mandato.

---

### Slide 2 — Hoje, a operação está espalhada

**Texto na tela**

- Contatos em celulares e planilhas
- Agenda em vários grupos
- Financeiro em controles paralelos
- Dados públicos em portais diferentes
- Decisões importantes sem histórico comum

**Fala sugerida — 45 segundos**

“O problema não é falta de informação. É informação demais, espalhada em lugares diferentes. Uma liderança está no celular de alguém, uma despesa está em outra planilha, a agenda circula em grupos e os dados do mandato exigem consultas em vários portais. A equipe passa mais tempo procurando e conferindo do que executando.”

**Dor solucionada:** fragmentação e dependência da memória individual.

**Sugestão visual:** cinco ilhas — celular, planilha, WhatsApp, banco e portais públicos — apontando para uma equipe confusa.

---

### Slide 3 — O custo invisível da desorganização

**Texto na tela**

- Apoiadores esquecidos ou duplicados
- Regiões importantes sem presença
- Gastos e pagamentos mal interpretados
- Oportunidades públicas descobertas tarde
- Trocas de equipe que apagam o contexto

**Fala sugerida — 45 segundos**

“Quando os dados não se conectam, a consequência aparece na rua: alguém deixa de receber retorno, uma região prioritária fica descoberta, uma despesa é cadastrada duas vezes ou uma mudança em uma emenda só é percebida depois. E quando uma pessoa sai da equipe, parte do conhecimento sai junto.”

**Dor solucionada:** retrabalho, risco operacional e ausência de continuidade.

**Sugestão visual:** uma sequência de pequenos vazamentos saindo de um funil operacional.

---

### Slide 4 — Uma visão única da operação

**Texto na tela**

> Rede + território + agenda + financeiro + dados públicos + comunicação

**Fala sugerida — 50 segundos**

“O sistema cria uma visão comum. Ele conecta quem participa, de onde essa pessoa veio, em qual território a equipe atua, quais compromissos estão previstos, como os recursos estão sendo usados e o que as fontes públicas informam. Cada área continua com seu trabalho, mas todos passam a enxergar a mesma realidade.”

**Dor solucionada:** versões conflitantes da verdade.

**Evidência no produto:** módulos de campanha, mandato, finanças, emendas, estratégia e comunicação, todos vinculados ao mesmo cliente.

**Sugestão visual:** um círculo central “operação” conectado às seis áreas acima.

---

### Slide 5 — Cada relacionamento passa a ter contexto

**Texto na tela**

- Apoiadores e lideranças
- Origem de cada contato
- Rede de indicações
- Grupos e engajamentos
- Cadastro público ou pela equipe

**Fala sugerida — 55 segundos**

“Não basta ter uma lista de nomes. A equipe precisa saber quem apresentou cada pessoa, qual liderança está relacionada, de quais grupos ela participa e que interações já aconteceram. O sistema preserva essa origem, evita associações silenciosas de cadastros duplicados e permite que cada liderança veja apenas a parte da rede que lhe cabe.”

**Dor solucionada:** base de contatos sem origem, dono ou histórico.

**Evidência no produto:** pessoas, origens, árvore de lideranças, grupos, engajamentos, convites e cadastro público.

**Sugestão visual:** uma árvore de relacionamentos com três níveis, usando nomes fictícios.

---

### Slide 6 — O território deixa de ser apenas um mapa

**Texto na tela**

- Onde estão os votos
- Onde estão as lideranças
- Onde haverá agenda e mobilização
- Onde a presença precisa crescer

**Fala sugerida — 55 segundos**

“Um mapa só é útil quando ajuda a escolher a próxima ação. A plataforma mostra resultados eleitorais por território e permite relacionar essa leitura à agenda, às comunidades e à mobilização. Assim, a equipe consegue identificar onde já tem força, onde precisa estar mais presente e como organizar sua cobertura.”

**Dor solucionada:** agenda definida sem leitura territorial.

**Evidência no produto:** resultados do TSE, visão por município ou região, custo por voto, agenda, notas de comunidade e mobilizações.

**Sugestão visual:** mapa com três camadas: votos, relacionamentos e próximos eventos.

---

### Slide 7 — Recursos com controle e responsabilidade

**Texto na tela**

- Orçamento e despesas por fase
- Prestadores, veículos e combustível
- Revisão de duplicidades
- Preparação e acompanhamento de lotes Pix
- Exportação para conferência contábil

**Fala sugerida — 60 segundos**

“O financeiro organiza o que foi planejado, contratado, realizado e pago. A equipe acompanha limites, prestadores, veículos, combustível e possíveis duplicidades. Na integração com o Banco do Brasil, o sistema prepara e acompanha lotes, mas mantém uma regra essencial: enviado, aceito e pago são estados diferentes. Isso reduz o risco de tratar como quitado algo que ainda não tem comprovação.”

**Dor solucionada:** falta de controle financeiro e falsa sensação de pagamento concluído.

**Evidência no produto:** despesas, configurações, prestadores, revisão de duplicidades, lotes Pix, conferência, cancelamentos, relatórios e reembolsos.

**Sugestão visual:** uma trilha de estados: preparado → enviado → aceito → processado → confirmado.

---

### Slide 8 — O mandato passa a enxergar o que está disperso

**Texto na tela**

- Resultado eleitoral e força territorial
- Agenda pública e privada
- Propostas e atividade parlamentar
- Emendas e reembolsos
- Evidências e links para a fonte oficial

**Fala sugerida — 60 segundos**

“No mandato, a dificuldade muda: a informação existe, mas está espalhada. O sistema reúne resultado eleitoral, território, agendas, propostas e atividade parlamentar. Para emendas, consulta diferentes fontes oficiais e mostra cada evidência com sua origem. Ele não soma valores diferentes como se fossem a mesma coisa e não transforma uma falha de consulta em ausência de informação.”

**Dor solucionada:** horas gastas cruzando portais e risco de interpretação incorreta.

**Evidência no produto:** TSE, Câmara, Senado, Portal da Transparência, SIOP e Transferegov.

**Sugestão visual:** vários portais oficiais convergindo para uma ficha única, ainda identificados por fonte.

---

### Slide 9 — A equipe deixa de descobrir mudanças tarde demais

**Texto na tela**

- Monitoramento periódico
- Alertas sem repetição
- Histórico da evidência consultada
- Avisos claros quando uma fonte falha

**Fala sugerida — 45 segundos**

“A equipe não precisa depender apenas de consultas manuais. O monitor acompanha escopos configurados, cria uma linha de base e alerta quando encontra mudanças relevantes. A mesma notificação não é enviada várias vezes, e uma fonte indisponível aparece como falha de consulta — nunca como certeza de que o dado não existe.”

**Dor solucionada:** atuação reativa e alertas ruidosos.

**Evidência no produto:** monitor de emendas, fila de notificações, status de fontes e comunicação por WhatsApp quando configurada.

**Sugestão visual:** uma linha do tempo com “consulta”, “mudança identificada” e “alerta”.

---

### Slide 10 — Inteligência para apoiar, não substituir, a equipe

**Texto na tela**

- Estratégias e roteiros organizados
- Indicadores eleitorais, financeiros e sociais
- Métricas do Instagram
- Pesquisa legislativa
- Assistência por texto e áudio

**Fala sugerida — 60 segundos**

“A inteligência artificial entra como assistente. Ela pode ajudar a resumir contexto, explorar estratégias, apoiar pesquisas e interpretar perguntas por texto ou áudio. Mas as permissões continuam no sistema e as decisões continuam com pessoas. A IA não publica conteúdo, não libera pagamento e não escolhe dados de outro cliente.”

**Dor solucionada:** análise lenta e conhecimento concentrado, sem abrir mão do controle humano.

**Evidência no produto:** estratégias, roteiros, posts selecionados, métricas do Instagram, pesquisa legislativa e assistente de WhatsApp.

**Sugestão visual:** uma pessoa no centro e a IA ao lado como copiloto, nunca no volante.

---

### Slide 11 — Informação certa para a pessoa certa

**Texto na tela**

- Cada organização tem seu ambiente
- Papéis e áreas de acesso diferentes
- Informações sensíveis protegidas
- Operações importantes registradas

**Fala sugerida — 50 segundos**

“Uma plataforma só é útil se a equipe puder confiar nela. Cada organização tem seu próprio ambiente. Administradores, líderes e usuários com acesso territorial enxergam áreas diferentes. Credenciais bancárias, tokens e chaves não ficam expostos na tela, e operações administrativas importantes podem ser auditadas.”

**Dor solucionada:** acesso excessivo, exposição de dados e falta de responsabilização.

**Evidência no produto:** separação por cliente, papéis, escopos, regras de acesso, segredos protegidos e registros de auditoria.

**Sugestão visual:** três perfis com visões diferentes da mesma plataforma.

---

### Slide 12 — Da memória individual à inteligência da organização

**Texto na tela**

| Antes | Depois |
| --- | --- |
| Informação espalhada | Visão comum |
| Trabalho reativo | Acompanhamento contínuo |
| Decisão por impressão | Decisão com contexto |
| Troca de equipe apaga histórico | Memória preservada |
| Campanha e mandato separados | Jornada conectada |

**Fala sugerida — 45 segundos**

“O ganho principal é simples: a organização deixa de depender da memória de poucas pessoas. Ela passa a ter contexto, histórico e critérios compartilhados para agir. A tecnologia não substitui a política feita por pessoas; ela reduz o ruído para que a equipe use melhor seu tempo, seus recursos e sua presença no território.”

**Encerramento e chamada para ação**

“O próximo passo é escolher um fluxo real da sua operação — por exemplo, cadastrar uma liderança, planejar uma agenda territorial ou acompanhar uma emenda — e demonstrar como ele funciona de ponta a ponta.”

**Sugestão visual:** uma seta “informação → coordenação → ação → memória”.

---

## Demonstração recomendada — 5 minutos

Usar dados fictícios ou previamente autorizados. Evitar navegar por todas as telas; contar uma história única.

### História: da liderança ao acompanhamento

1. **Abrir a visão de campanha:** mostrar a organização e o usuário já identificados.
2. **Cadastrar ou abrir uma liderança:** destacar origem, território e rede vinculada.
3. **Mostrar a força territorial:** comparar uma região forte com outra que precisa de presença.
4. **Abrir um compromisso da agenda:** explicar como a informação orienta mobilização.
5. **Mostrar o painel financeiro:** apresentar planejado, realizado e saldo sem expor dados pessoais.
6. **Trocar para mandato:** abrir uma emenda e mostrar como cada informação mantém o link e o nome da fonte oficial.
7. **Encerrar com estratégia:** mostrar indicadores reunidos e uma pergunta simples ao assistente.

**Frase de transição:** “Perceba que não trocamos de planilha nem reconstruímos o contexto; a informação acompanha a operação.”

---

## Versão curta — pitch de 3 minutos

### 1. Problema — 40 segundos

“Campanhas e mandatos trabalham com muitos contatos, agendas, despesas e fontes públicas, mas quase tudo fica espalhado entre celulares, planilhas, grupos e portais. Isso gera retrabalho, perda de histórico e decisões sem uma visão comum.”

### 2. Solução — 60 segundos

“O Gerenciador de Campanha e Mandato reúne a rede de apoiadores e lideranças, o território, a agenda, o financeiro, a estratégia e a comunicação. No mandato, organiza resultados eleitorais, propostas, atividade parlamentar e emendas consultadas em fontes oficiais. Cada área trabalha no mesmo ambiente e com acesso compatível com sua responsabilidade.”

### 3. Diferencial — 45 segundos

“A plataforma preserva o contexto de ponta a ponta. Ela não confunde envio bancário com pagamento confirmado, não trata falha de uma fonte pública como ausência de dados e usa inteligência artificial como apoio, sem retirar a decisão da equipe.”

### 4. Valor e convite — 35 segundos

“Na prática, a organização reduz busca manual, retrabalho e dependência da memória individual. Campanha e mandato passam a compartilhar uma memória operacional. Vamos demonstrar isso com um fluxo real da sua equipe.”

---

## Pitch de elevador — 30 segundos

“O Gerenciador de Campanha e Mandato conecta pessoas, território, agenda, recursos e dados públicos em uma única operação. Ele ajuda a equipe a organizar sua rede, planejar presença, controlar despesas e acompanhar o mandato com evidências oficiais. Assim, a organização perde menos tempo procurando informação, reduz riscos e preserva sua memória da campanha ao exercício do mandato.”

---

## Ajuste da narrativa por público

### Para candidato ou coordenador de campanha

Priorizar os slides 2, 5, 6, 7 e 12. Enfatizar rede, território, mobilização, custo por voto e visão diária da operação.

**Pergunta de abertura:** “Hoje, em quanto tempo você consegue descobrir quem trouxe um apoiador, onde ele atua e qual foi o último contato?”

### Para parlamentar ou chefe de gabinete

Priorizar os slides 6, 8, 9, 10 e 12. Enfatizar continuidade territorial, agenda, atividade parlamentar, emendas, pesquisa e alertas.

**Pergunta de abertura:** “Quanto tempo a equipe gasta toda semana cruzando portais para responder uma pergunta sobre território ou emenda?”

### Para financeiro ou administrativo

Priorizar os slides 3, 7 e 11. Enfatizar limites, duplicidades, prestadores, rastreabilidade e separação dos estados bancários.

**Pergunta de abertura:** “Hoje, como a equipe distingue uma despesa cadastrada, um lote enviado e um pagamento realmente confirmado?”

### Para partido, consultoria ou operação com vários clientes

Priorizar os slides 4, 10 e 11. Enfatizar ambientes separados, padronização, papéis e identidade visual por organização.

**Pergunta de abertura:** “Como manter um método comum sem misturar os dados e as permissões de cada cliente?”

---

## Perguntas frequentes e respostas

### “Isso substitui o trabalho da equipe?”

Não. O sistema organiza informação, automatiza consultas e ajuda na análise. Decisões políticas, revisão de conteúdo, aprovação financeira e relacionamento continuam humanos.

### “A plataforma confirma que um pagamento foi concluído?”

Ela acompanha os estados retornados e preserva as evidências disponíveis. Preparação, envio, aceite técnico e pagamento confirmado são tratados como etapas diferentes. A liberação de produção segue o fluxo autorizado do banco.

### “Todos veem todas as informações?”

Não. O acesso depende da organização, do papel e da área permitida. Uma liderança pode ter uma visão mais limitada do que um administrador, e áreas financeiras têm proteção adicional.

### “Os dados públicos estão sempre completos?”

Não necessariamente. A disponibilidade depende de cada órgão e período. O sistema identifica a fonte, mostra limitações e mantém resultados parciais quando uma integração falha.

### “A inteligência artificial pode publicar ou alterar dados?”

Não por conta própria. Ela recebe contexto limitado para apoiar análise, pesquisa e sugestões. Autorizações e alterações permanecem controladas pela aplicação e pelas pessoas responsáveis.

### “É possível usar somente campanha ou somente mandato?”

Sim. Cada organização opera no modo configurado para sua necessidade. O valor adicional está na possibilidade de manter método e memória ao longo da jornada.

### “Há comunicação por WhatsApp?”

Sim, quando o canal e os consentimentos estão configurados. O sistema pode usar modelos autorizados, receber mensagens e áudio, consultar módulos permitidos e enviar alertas operacionais.

---

## Limites que devem ser ditos com clareza

Estas frases protegem a credibilidade do pitch:

- Usar **“consulta fontes oficiais”**, não “garante que todos os dados públicos estão completos”.
- Usar **“acompanha o processamento do pagamento”**, não “o sistema paga automaticamente”.
- Usar **“apoia a análise”**, não “a IA decide a estratégia”.
- Usar **“resultado eleitoral publicado”**, não “prova que a pessoa exerceu o cargo durante todo o período”.
- Usar **“agenda pública informada pelo órgão”**, não “confirma a presença do parlamentar”.
- Usar **“alerta sobre mudanças identificadas”**, não “monitora tudo em tempo real”.
- Usar **“pesquisa referências legislativas”**, não “confirma constitucionalidade ou viabilidade jurídica”.

## Termos técnicos e traduções amigáveis

| Evitar no pitch | Preferir |
| --- | --- |
| Multi-tenant | Cada organização tem seu ambiente separado |
| RBAC / access scope | Cada pessoa vê apenas as áreas permitidas |
| API | Conexão com o serviço ou fonte oficial |
| Webhook | Atualização recebida automaticamente |
| Idempotência | Proteção contra envio ou registro duplicado |
| Snapshot | Registro histórico daquele momento |
| Deploy | Publicação de uma nova versão |
| Observabilidade | Acompanhamento de funcionamento e falhas |

---

## Orientação visual para a apresentação

- Usar uma ideia principal por slide e no máximo cinco linhas curtas.
- Preferir capturas recortadas do produto, com dados fictícios e destaque em uma única área.
- Não mostrar telas cheias de tabelas durante a explicação de valor.
- Usar cores diferentes para campanha e mandato, ligadas por uma linha visual contínua.
- Identificar fontes oficiais pelos nomes, sem excesso de logotipos.
- Para segurança, mostrar perfis com visões diferentes em vez de cadeados genéricos.
- Para finanças, usar a trilha de estados; ela explica melhor o cuidado do produto do que um gráfico decorativo.

## Critério de sucesso do pitch

Ao final, uma pessoa leiga deve conseguir responder:

1. Qual problema a plataforma resolve?
2. Como ela conecta campanha e mandato?
3. Como ajuda a organizar pessoas, território e recursos?
4. Por que as informações financeiras e públicas são apresentadas com cautela?
5. Qual fluxo real da própria equipe gostaria de ver em uma demonstração?

## Base usada para este roteiro

O conteúdo foi conferido com a documentação canônica e os fluxos implementados nos módulos de campanha, mandato, finanças, emendas, comunicação, estratégia, mobilização e administração da plataforma. As integrações citadas incluem Firebase, Banco do Brasil, TSE, Câmara dos Deputados, Senado Federal, Portal da Transparência, SIOP, Transferegov, Meta e serviços de IA. Detalhes técnicos e limites permanecem nos documentos específicos deste repositório.
