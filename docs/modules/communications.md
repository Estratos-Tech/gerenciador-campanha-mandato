# Módulo Comunicação e WhatsApp

## Objetivo

Enviar comunicações autorizadas, receber mensagens e áudio do assistente, consultar módulos permitidos e produzir alertas operacionais com isolamento por tenant.

## Canais e fluxos

- Templates Meta para comunicações iniciadas pelo sistema.
- Webhook para mensagens e status do WhatsApp.
- Assistente textual e transcrição de áudio.
- Fila de alertas de emendas/pagamentos.
- Notificações internas exibidas no sistema.

## Autorização

- Vincular telefone, contato e tenant antes de consultar dados.
- Aplicar permissões do usuário/contato ao módulo solicitado.
- Não permitir que texto livre escolha outro cliente.
- Respeitar ativação, consentimento e destinatário configurado.
- Webhook deve validar assinatura HMAC ou mecanismo equivalente antes de processar POST.

## Uso de IA

O [resumo executivo C05](../specs/mandato-prime-budget-contract.md#consulta-do-assistente) oferece ao assistente valores e taxas calculados no backend para os exercícios autorizados, incluindo consultas textuais de parcelas por UF, município qualificado e órgão orçamentário por exercício. A consulta usa a projeção financeira compartilhada com o dashboard e formata a resposta com cobertura e motivos de indisponibilidade.

O modelo interpreta intenção ou resume contexto limitado; autorização e consulta de dados pertencem ao backend. Saídas estruturadas devem ser validadas. Registros completos do cliente não devem ser enviados ao modelo quando apenas esquema, intenção ou agregados forem suficientes.

## Alertas e idempotência

- Primeira coleta de monitor não dispara histórico.
- Chave de deduplicação deve incluir contato, escopo, fonte e evento/documento.
- Reprocessamento não pode duplicar mensagem.
- Contato revogado, tenant inativo ou identidade alterada bloqueia o envio.
- Falha de entrega deve permanecer distinguível de mensagem enviada, recebida ou lida.

### Monitor diário de Comunicação e Notícias

`scheduleMandateAlerts` agenda automaticamente, às 06h de Brasília, quatro leituras independentes por tenant ativo em modo Mandato: Câmara, Senado, STF e Google News RSS; a chave diária impede duplicação. `processMandateAlertJobs` lê a fonte em etapas de até 12 documentos oficiais, com posição persistida, lease e até três tentativas; cada fonte mantém seu próprio estado de cobertura. A primeira leitura oficial cobre 31 dias inclusivos; o RSS usa sete dias devido ao limite de 100 itens. Ambas estabelecem linha de base sem notificar registros antigos. Leituras seguintes sobrepõem sete dias e deduplicam pelo tenant, identidade parlamentar, fonte, identificador público ou texto oficial normalizado e data. Identidade alterada estabelece uma nova linha de base. Falha de fonte ou documento fica registrada como cobertura parcial ou erro, nunca como ausência de publicação.

Eventos internos ficam em `mandateAlertTenants/{tenantId}/events` e a callable `manageMandateAlerts` os entrega apenas a administradores autorizados do mesmo tenant. A página de Comunicação apresenta somente Alertas: publicações oficiais e notícias são filtráveis por origem e aparecem na mesma lista, distinguindo-se pelo estado lido/não lido. A busca manual deixou de ser apresentada nessa página; seu contrato de backend permanece para outros consumidores. A lista persistente usa a data de publicação, com lotes de 20 registros no backend e páginas de 10 na interface, incluindo a linha de base sem notificação. O usuário escolhe a data inicial em `DD/MM/AAAA`; a data final acompanha o dia atual e a escolha inicial fica no navegador por tenant. Publicações anteriores à data inicial continuam consultáveis em histórico separado, também paginado. As páginas carregadas ficam em cache de sessão por tenant, período e origem; voltar a um filtro restaura essas páginas imediatamente, com revalidação após dois minutos. Trocar a origem não aciona recuperação histórica. Quando a leitura diária da mesma fonte se sobrepõe à recuperação, a leitura histórica aguarda; se a diária concluir todo o período, a segunda consulta é dispensada. Cobertura parcial ainda permite uma nova tentativa histórica. O monitor enfileira recuperação idempotente de lacunas quando o período é aberto ou alterado, em blocos de até 32 dias, até um ano anterior ao dia atual; seleção mais antiga ainda mostra registros já gravados, mas não inicia recuperação automática. A coleta ou recuperação parcial não equivale à ausência de publicação. Notícias são apresentadas apenas como ocorrências **pelo nome** nos metadados do RSS: o conteúdo do artigo não é lido, e homônimos podem ocorrer. Em desenvolvimento, o final da página exibe logs operacionais resumidos das buscas do tenant e desta sessão, sem textos brutos ou credenciais.

Para novos eventos após a linha de base, a outbox comum registra uma intenção idempotente por evento; jobs de canal mantêm a deduplicação por destinatário. Contatos WhatsApp precisam estar vinculados a login ativo com acesso a Comunicação, consentimento, opção específica para fontes oficiais ou notícias e template Meta aprovado. A plataforma configura `mandateAlertTemplate` no assistente com cinco parâmetros: cliente, tipo, título, fonte/data e URL ou orientação para abrir o painel. E-mails exigem opção ativa do próprio administrador, `MANDATE_ALERT_SMTP_PASSWORD` na origem de credenciais do ambiente (Firestore protegido em HML, Secret Manager nos demais) e a caixa remetente da Hostinger definida para HML e produção no cadastro de ambientes, substituível por `MANDATE_ALERT_EMAIL_FROM` no ambiente da Function. O HTML do e-mail usa a paleta e a hierarquia do dashboard de Emendas, com estilos inline, dados da alteração e link apenas para URL HTTP(S) da fonte. E-mails de teste destacam o caráter simulado e mostram o número e os valores fixos da emenda. A ativação de cada opção registra seu início para não entregar eventos anteriores à inscrição. Sem as configurações de canal, o evento interno permanece, e a entrega é marcada como pendente de configuração. A resposta `accepted` indica aceitação pelo provedor, não leitura pelo destinatário; resposta incerta não é reenviada automaticamente. Preferências centrais, compatibilidade legada e fluxo de entrega estão no [ADR 018](../adr/ADR-018-preferencias-e-entregas-de-alertas.md).

Implementação: `functions/src/mandate-alerts.ts`, `functions/src/mandate-alert-model.ts`, `functions/src/whatsapp-assistant.ts`, `app/mandate-alerts.tsx` e `app/mandate-content.tsx`. Testes do modelo: `functions/test/mandate-alert-model.test.cjs`.

O adapter C02 local `mandatoNews` v1 atende `state`, `publicationPage`, leitura individual e `readAll`, `runNow`, `backfillPeriod`, preferências por UID, projeção recente de jobs de e-mail/WhatsApp, RSS avulso e logs resumidos. Exige vínculo v2 e grants separados de leitura, recibo, coleta, RSS e diagnóstico; usa cursor assinado vinculado ao recorte e revalida a autorização. A coleta enfileira jobs existentes com chave determinística, sem afirmar que publicações ou entregas ocorreram. `mandatoAlertCenter` v1 prepara estado, página e recibo individual das origens Emendas/Programas, com `orcamento.emendas.read` e `orcamento.alertas.mark_read` para recibo. A origem Mandato está montada localmente em `/comunicacao` no shell Stitch original, mas o gate de Notícias segue desligado e o transporte remoto não foi verificado; a Central agregada permanece preparada fora dessa base. O cliente compartilhado chama Notícias/Central sem App Check, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). A entrega local de notícias exige `politica.noticias.read` efetivo para destinatários C02 no enfileiramento e no worker, sem abrir o módulo conversacional do WhatsApp. Preferências por UID, projeção de entregas, RSS manual e logs C02 têm controles locais na Central; o [mapa de transição](../specs/stitch-resultados-noticias-transicao-c02.md#leitura-local-da-origem-mandato) delimita o contrato.

## Dados e segredos

O mesmo conjunto de publicações aparece também na entrada `/alertas` do Mandato. Marcar uma publicação como lida grava um recibo associado ao usuário autenticado; não modifica o evento compartilhado nem a leitura de colegas. `readAll` cobre apenas a identidade parlamentar autorizada. A semântica e a migração do campo legado estão no [ADR 017](../adr/ADR-017-leitura-individual-de-alertas.md).

Com frontend de desenvolvimento conectado ao emulador local de Functions, `/alertas` apresenta a aba **Testes de entrega**. O administrador escolhe situações de novo registro, empenhado, liquidado, pago, documento em fase de pagamento, situação, data, beneficiário e outra atualização de Emendas, além de programas, Comunicação oficial e Notícias. Cada situação possui caixas de seleção independentes para Painel, e-mail e WhatsApp; ao menos um destino precisa estar marcado. A Callable `manageAlertDeliveryTest` registra o disparo no histórico privado; se Painel estiver marcado, cria uma notificação interna não lida para o administrador. Sem Painel, o registro permanece no histórico, já lido e fora da contagem de notificações. Os transportes selecionados registram aceite do provedor, falha ou resposta incerta; os demais são marcados como não enviados. O botão geral de leitura inclui somente testes enviados ao Painel. Emendas e Programas usam o template de alertas de Emendas; Comunicação e Notícias usam o template de Comunicação. O disparo diagnóstico vai diretamente aos transportes: verifica os canais, sem executar a coleta, a outbox nem o agendamento automático. A autorização usa o UID autenticado, o perfil ativo de administrador e o tenant ativo; o e-mail atual do Auth preenche o destinatário inicial, mesmo que o perfil contenha um endereço antigo. O WhatsApp precisa estar vinculado ao próprio login, com a opção correspondente ativa no contato. O teste não cria uma publicação real nem comprova que o destinatário leu a mensagem. O remetente do teste é a caixa Hostinger configurada e não pode ser alterado na interface; o destinatário pode ser informado pelo administrador. A interface e a Callable recusam o fluxo fora do ambiente local de desenvolvimento.

Para testar WhatsApp, a conexão global no Assistente WhatsApp precisa estar ativa, com número real verificado, Meta Phone Number ID, token e template da origem configurados. Uma falha de configuração é registrada no próprio canal e não altera os destinos Painel ou E-mail escolhidos no disparo. “Não enviado” nesses canais significa que as respectivas caixas estavam desmarcadas.

Os testes de Emendas marcados para Painel aparecem também no sino e no início da lista de alertas de Emendas, com rótulo de teste, apenas para o administrador que fez o disparo. Cada cenário de Emendas usa um código de 12 dígitos e valores ou situações anterior e atual fixos no servidor; esses exemplos são exibidos na notificação e encaminhados aos canais escolhidos sem afirmar que representam uma coleta real. O painel mostra os exemplos antes do disparo e não permite editá-los. Marcar como lido na lista ou no histórico atualiza a mesma notificação privada. O sino inclui os demais testes marcados para Painel como “Teste”.

Tokens Meta, app secret, verify token, IDs de número e credenciais de IA ficam em configuração protegida. Áudios e mensagens possuem limites de tamanho e retenção compatíveis com o fluxo. Logs não devem conter token, áudio integral ou dados pessoais desnecessários.

## Implementação e testes

- Backend: `functions/src/whatsapp-*.ts` e partes de `functions/src/index.ts`.
- Interface: `app/whatsapp-assistant-settings.tsx`, `app/amendment-notification-button.tsx`.
- Testes: `functions/test/whatsapp-*.test.cjs`.

Na tela de Configurações, o assistente só apresenta vínculos, edição e histórico após carregar o estado autorizado. Falha na leitura inicial mostra nova tentativa sem representar a integração como desativada; mensagens genéricas da Callable recebem descrição da operação.

A origem das credenciais de integração em HML segue o [contrato do Firestore remoto](../integrations.md#credenciais-no-firestore-remoto-de-homologação). Configurações por cliente mantêm criptografia e autorização existentes; valores não são devolvidos ao navegador.

## Avisos operacionais de eventos C08

A [preparação C08](../specs/mandato-prime-events-contract.md#preparação-de-avisos-rf-29) separa consentimento por finalidade, titularidade comprovada do canal e disponibilidade de transporte. Prepara inscrições explícitas de evento autorizado, com aviso operacional fixo; não usa o consentimento de alertas de assessores. O processador interno revalida cada destinatário e conserva resultado incerto sem repetição automática. Não há trigger/provedor real configurado neste fluxo; transportes são simulados nos testes.

O [Coach C09](../specs/mandato-prime-briefs-contract.md#coach-com-priorização-assistida-por-ia) reutiliza a integração Workers AI existente para selecionar perguntas de conferência construídas pelo servidor. Não envia valores, notas, contatos ou nomes ao modelo e não entrega saída livre como fato. É uma Callable separada do assistente WhatsApp, sem envio de mensagens.

As [pesquisas operacionais C08](../specs/mandato-prime-events-contract.md#pesquisas-operacionais-rf-29) usam consentimento específico e convite vinculado à inscrição, com respostas estruturadas sobre organização/acesso/informações. Não ampliam consentimento de canal nem enviam convites automaticamente. A [captação C07](../specs/mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) também mantém canal não verificado e transporte indisponível; seus opt-ins não substituem verificação/transporte futuro.

A [fronteira C02 v2](../specs/mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2) restringe contatos WhatsApp vinculados à interseção entre módulos previamente autorizados e grants atuais de consulta; não libera agenda legada. Administração antiga do assistente fica fechada em v2. Jobs antigos de e-mail recusam gabinete/operador v2 antes do transporte; falha de leitura da autoridade adia o job sem envio. Avisos C08 seguem seu contrato e revalidação próprios, com transporte real ainda não configurado.

A Callable aditiva de [formulários públicos C08](../specs/mandato-prime-events-contract.md#formulários-públicos-e-campanhas-rf-29) registra respostas e permite retirada, com ou sem evento vinculado. Segmentação, campanhas e transporte não estão implementados; contagens de formulário não comprovam envio.


## Consultas de execução e ordens no WhatsApp

Para uma emenda identificada na pergunta ou na conversa, a assistente lê diretamente a projeção do retrato do gabinete. A conta vinculada precisa continuar ativa e autorizada a consultar emendas. A resposta de execução informa o exercício, a data e a cobertura dos valores. As perguntas sobre ordens e propostas devolvem número, data, fonte e o nível de vínculo publicado. Quando a fonte individualiza somente a emenda, a proposta permanece sem confirmação. A coleta continua sob a ação de atualização do monitor. Veja a [consulta de emendas](amendments.md#consulta-de-emendas-no-nextjs).
