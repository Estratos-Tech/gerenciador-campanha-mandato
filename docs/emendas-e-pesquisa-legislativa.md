# Emendas e pesquisa legislativa — 20/10/2026

> Registro histórico de implementação e validação. A especificação vigente está em [Módulo Emendas e Pesquisa Legislativa](modules/amendments.md).

## Pesquisa legislativa

Rota `/pesquisa-legislativa`, administradores do cliente. Backend usa a autorização do cliente, sem permitir acesso ao histórico de outro cliente. Pesquisas persistem em `legislativeResearchClients/{tenant}/searches`, sem acesso Firestore direto pelo navegador.

Câmara: palavras-chave, tipos PL/PLP/PEC/MPV, até 300 registros. Senado: processo por termo, até 300. Leis: resolve até 15 referências de número/ano presentes nas ementas. Não é inventário exaustivo de legislação. Falhas de fonte ficam explícitas. Histórico das últimas 15 buscas. Análise considera até 60 ementas e valida todos os IDs citados contra o conjunto enviado. Não confirma ineditismo, vigência ou viabilidade jurídica.

Workers AI usa conta/token criptografados da integração global em Configurações. Pode funcionar com WhatsApp desativado. Sem credenciais, a busca oficial continua disponível e a análise informa a configuração faltante. Modelo: @cf/meta/llama-3.3-70b-instruct-fp8-fast.

## Alertas

O monitor existente consulta a configuração de ano/autor do cliente a cada hora. Primeira coleta é linha de base, não dispara pagamentos históricos. Fila WhatsApp avaliada a cada 10 minutos, janela de recuperação de 24 horas, respeitando ativação do contato. Atualmente apenas documentos do Portal da Transparência na fase explícita Pagamento originam alertas; ordem bancária Transferegov não é interpretada como crédito em conta.

Chave de deduplicação: contato + escopo + fonte + ID de documento. Atualização do mesmo pagamento não envia novamente. Mudança de parlamentar/escopo, contato revogado e cliente inativo bloqueiam envio. O destino é sempre o telefone cadastrado no backend.

Dependências para ativação: token Portal da Transparência no monitor; número de teste Meta e destinatário aprovado; token Meta, app secret, verify token; template aprovado pt_BR com 5 parâmetros (cliente, emenda, fonte, situação original, data). Contato com consentimento, módulo Emendas e alertas ativados. Token Workers AI só é necessário às consultas conversacionais e pesquisa com IA, embora o formulário global atualmente exija todas as credenciais ao ativar a integração.

## Infraestrutura

Eventarc eventReceiver concedido à conta de execução. processAssistantWhatsApp usa invocação IAM restrita à própria conta. assistantWhatsAppWebhook exige HMAC SHA256 em POST e token de verificação em GET. Como o projeto tem Domain Restricted Sharing, seu Cloud Run usa invokerIamDisabled=true, padrão documentado pelo Google para webhook público; não remover HMAC. Firebase invoker private evita tentativa inválida de binding allUsers. Após deploy verificar que a opção Cloud Run foi preservada. Não alterar políticas da organização.

## Validação

97 testes passaram na suíte completa e build de produção. Depois, teste adicional de fila confirmou escopo atual, fase Pagamento e deduplicação (6 testes WhatsApp passaram). Busca real autismo: 11 projetos Câmara, 49 Senado, 15 leis consultadas; resultados variam com atualização das bases. Entrega real Meta e geração real Workers AI ainda dependem de credenciais e não foram verificadas.

## Acesso SIOP por cliente — 21/10/2026

Configuração em Emendas aceita CPF e senha SIOP, além do token manual legado. Credenciais são cifradas AES-256-GCM no documento privado do cliente, com o ID do cliente como AAD; respostas expõem somente indicadores de existência. Campos vazios preservam o cadastro. Alterar CPF exige informar uma nova senha; remoção explícita apaga o par.

Quando o par está cadastrado, cada consulta (painel, detalhes ou monitor horário) obtém uma sessão nova no endpoint oficial de login, evitando depender do token manual com validade de 48 horas. Não há cache global de sessões, nem repetição automática de login após falha. O token fica somente na memória da consulta. Falha de login não recorre ao token antigo; respostas de erro do login não são exibidas nem registradas com seu conteúdo. CPF/senha prevalecem sobre token manual.

Validação local: 69 testes unitários + 34 de integração aprovados, build de produção aprovado. Teste externo Portal: HTTP 200 com 7 registros para o filtro do parlamentar em 2025. SIOP: rejeitou o login com CPF/senha inválidos; após duas tentativas os testes externos foram interrompidos para evitar bloqueio. Nenhuma credencial real foi incluída em código ou nesta documentação.

Publicado em 21/10/2026: hosting, createPerson, manageAmendments e pollAmendments. Chave Portal salva criptografada para fernando-maximo-mandato, ano 2025; consulta com a configuração persistida retornou HTTP 200 e 7 registros, todos do autor 4360. Monitor automático permanece desativado no cadastro inicial. CPF/senha SIOP recusados não foram salvos nem ativados. SIOP depende de credenciais corrigidas antes de nova tentativa. A validação de autenticação não substitui a validação das permissões de consulta do usuário.

### Correção de compatibilidade SIOP — 21/10/2026

Após o usuário demonstrar login próprio bem-sucedido no portal, o JavaScript público oficial de login revelou duas diferenças do exemplo antigo do manual: CPF transmitido com máscara e resposta objeto com tokenSiop/refreshToken. O adaptador agora formata o CPF e aceita tokenSiop, preservando compatibilidade com respostas antigas em texto. O refreshToken não é armazenado. A recusa anterior não comprovava senha incorreta.

A consulta GraphQL atual exige os filtros exercicio/autor como strings; números causavam erro de conversão no serviço. O identificador de oito dígitos retornado pelo SIOP recebe o ano somente após conferência do exercício e autor de cada item, permitindo união exata com outras fontes. Teste real: 25 itens orçamentários, expandidos em 91 registros para 10 emendas distintas em 2025. CPF/senha validados foram salvos cifrados apenas no cliente fernando-maximo-mandato. Testes afetados: 18 aprovados.

### Clareza da consulta de emendas — 21/10/2026

A lista exibe uma linha por código oficial completo, contagem de emendas, situação resumida e valor pago do exercício (Portal). Os detalhes separam execução/pagamentos, orçamento/destinações (SIOP) e planos (Transferegov); os registros internos não aumentam a contagem de emendas. Ausência de informação não é apresentada como ausência de pagamento. Pagamento em restos a pagar com zero no exercício tem explicação explícita. Configurações e histórico de mandatos ficam recolhidos.

A validação pela interface identificou divergência no nome entre o catálogo LOA (“Dr. Fernando Máximo”) e o Portal (“FERNANDO MAXIMO”). A busca do Portal remove tratamento e acentos quando há código orçamentário confirmado; a aceitação do resultado continua exigindo código completo do ano e autor. O adaptador de monitoramento usa a mesma regra. Teste real com nome vindo do catálogo: 10 emendas em 2025, 7 com dados do Portal. Não somar valores de fontes distintas. 15 testes dos adaptadores/consolidação passaram; build e TypeScript aprovados. O teste de handler exige emulador e não foi executado nesta rodada.

### Situação de remanejamento — 21/10/2026

A consulta unificada consulta também o histórico de pedidos SIOP quando uma emenda tem dados SIOP e pagamento não informado. Só exibe “Recursos remanejados” quando dotação, indicação a beneficiários e empenhado estão explicitamente zerados e existe pedido de Saneamento Aprovado com uma única emenda de origem e destinos diferentes do mesmo autor. Pedidos mistos, pendentes, valores ausentes e classificações ambíguas não geram esse rótulo. Pagamentos registrados têm prioridade e não são substituídos. Detalhes mostram pedido, data e destinos, sem somar valores do histórico. Falha no histórico mantém a consulta parcial e não presume motivo.

Consulta real confirmou 0001→0007 (887058), 0002→0006 (887160), 0010→0006 (913827), em 2025, para autor4360. As demais sete permaneceram com pagamento registrado. 19 testes passaram, incluindo impedimento de vínculos entre autores e de inferências com múltiplas origens.

A mesma consulta agora extrai situações orçamentárias por código/autor/ano para todos os clientes: impedimento, bloqueio, dotação zerada, ausência de indicação de beneficiário, ausência de empenho e empenho sem confirmação de pagamento. Campos ausentes não são tratados como zero. Impedimentos/bloqueios podem ser parciais; a tela não os apresenta como prova de ausência total de pagamento. Histórico confirmado de remanejamento prevalece sobre dotação zerada; pagamento confirmado prevalece sobre explicações orçamentárias. Sem evidência suficiente, exibe “Motivo não informado pela fonte”. 22 testes passaram, incluindo outro autor e exercício.

## Assistente WhatsApp — 21/10/2026

Entrada de texto e áudio (até 10 MB), com transcrição Whisper large v3 turbo e resposta em texto. Llama 3.3 70B interpreta somente o módulo solicitado; o backend valida vínculo telefone/cliente/permissões, consulta dados e monta a resposta. Os registros consultados não são enviados ao modelo. Consulta atualmente limitada a até 100 registros por módulo, exibindo até 8 por resposta; filtros livres e totais globais não são suportados e isso é informado na mensagem.

Monitor com opção de todos os anos dos mandatos e atualização horária. Sino no sistema consulta notificações a cada minuto quando a tela está visível. Fontes com falha ficam explícitas, primeira coleta de cada escopo não gera alertas históricos.

Validação local: 84 testes unitários e 36 de integração passaram, incluindo áudio autorizado, destinatário desconhecido, isolamento entre clientes e ausência de envio de registros ao LLM. Build aprovado. Cloudflare configurada com segredo criptografado; chamada real ao modelo retornou HTTP 200. WhatsApp permanece desativado enquanto app, credenciais Meta, template e destinatário de teste não estiverem concluídos.

Coleta inicial do monitor em 21/10/2026: 2024, 2025 e 2026 consultados nas três fontes. 2023 sem código de autor confirmado na LOA, erro isolado por ano (nenhum parlamentar substituído). Monitor ativado para todos os anos disponíveis dos mandatos de Fernando Máximo. A primeira coleta não gera alerta histórico.

Cloudflare Workers AI: teste real em modo JSON aceitou resposta estruturada como objeto; classificação de emendas e financeiro correta e tentativa de consultar outro cliente retornou none. Conta selecionada estava em Workers Free; upgrade depende da conclusão do checkout pelo proprietário.

### Configuração externa confirmada em 21/10/2026

Cloudflare confirmou contratação concluída e Workers Paid ativo na conta selecionada. Classificação real pós-upgrade: Emendas e Financeiro HTTP 200; solicitação de outro cliente retornou none.

App Meta criado: Assistente Virtual: O Assessor (ID 1683593140016166), portfólio Gabriel Gomes. Ambiente de teste exibe Phone Number ID 104911619183801 e WABA 115501278113967. Token Meta ainda depende da geração pelo proprietário; nenhuma entrega real foi validada.
