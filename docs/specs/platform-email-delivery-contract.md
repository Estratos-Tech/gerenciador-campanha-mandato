# Central de e-mails — contrato v1

Decisão: [ADR 045](../adr/ADR-045-central-emails-hostinger.md). A central abrange novos envios pela Hostinger: `invitation`, `account_verification`, `official_alert`, `news_alert`, `delivery_test`. Não importa histórico anterior. Templates de convite e confirmação são os modelos existentes na [prévia](../email-templates-preview.html); o comando `npm run generate:email-previews` usa os renderizadores efetivos e fixtures sintéticas.

## Histórico e estados

`platformEmailDeliveries/{id}` é backend-only. Guarda tipo, tenantId ou null, destinatário em envelope cifrado, templateId/versão, datas do servidor, estado, código sanitizado e referência SMTP quando disponível. O envelope usa a raiz protegida existente e AAD `platform-email:{id}`. Não guarda conteúdo, senha, token nem links. Destinatário é fixado na tentativa; uma mudança posterior do cadastro não altera o destinatário histórico.

Estados: `queued` (na fila), `sending` (em processamento), `accepted` (aceito pelo servidor), `failed` (falha definitiva), `blocked_configuration` (configuração pendente), `cancelled` (cancelado), `delivery_unknown` (resultado incerto). Aceite SMTP não comprova chegada ou leitura. Processamento vencido há cinco minutos é conciliado pela rotina `sendMandateAlertEmails`, sem reenvio. Os controles de idempotência dos produtores permanecem; cada nova tentativa SMTP de um job de alerta recebe registro próprio. Nenhuma coleção tem acesso SDK direto, inclusive por Superadmin.

## Consulta da plataforma

`mandatoPlatformBilling {version:1,action:'listEmailDeliveries',from,to,type?,tenantId?,status?,cursor?}`. `from/to` são timestamps ISO UTC, intervalo inicial inclusivo/final exclusivo. Tipo e status pertencem aos enums acima; `tenantId:null` filtra sem gabinete, ausência inclui todos. Campos desconhecidos são recusados. Exige a autorização persistida de plataforma utilizada pelo C10, revalidada antes e depois da consulta.

Resposta `{version:1,items,nextCursor}`. Até 50 itens, em ordem decrescente de criação/ID. Cada item contém id, tipo, gabinete, destinatário decifrado, template/versão, datas, estado, código sanitizado e referência SMTP. Cursor opaco assinado, vinculado ao UID e filtros. Cursor de outra consulta ou operador é inválido. Consultas não alteram histórico.

UI: `/superadmin-console?tab=emails` e `/administracao-plataforma/emails`. Filtros combináveis por tipo, gabinete, status e período, inicialmente os últimos 30 dias civis de São Paulo. Atualizar reinicia a paginação; carregar mais conserva a consulta aplicada. Seleção de gabinete permite paginação do catálogo. Falha de consulta não é mostrada como lista vazia.

## Confirmação da própria conta

`mandatoAccountEmail {version:1,action:'sendVerification',operationId,origin,invitationToken?,returnPath?:'/meu-perfil'}`. UUID v4/compatível com o padrão das operações existente. Auth obrigatório, inclusive para conta sem gabinete; App Check não é exigido, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). O gate de plataforma deve estar habilitado no ambiente. Origem pertence à mesma lista de endereços autorizados do convite. `returnPath` fixa o retorno da confirmação iniciada em Meu Perfil; na ausência dele, permanece `/ativar-mandato` para convites anteriores. Não aceita destinatário, UID nem tenant escolhidos no payload.

O backend consulta a conta Auth, recusa conta desativada e usa somente seu e-mail. Conta já verificada retorna `{version:1,operationId,status:'completed',alreadyVerified:true}` sem envio. Demais tentativas são limitadas a uma por minuto por UID. Um convite opcional só associa o histórico ao gabinete se atual, disponível e correspondente ao e-mail; não concede vínculo. Ausência de associação segura resulta em tenantId null.

O Firebase Admin SDK gera o link com retorno limpo `/ativar-mandato`, sem token do convite. A Hostinger envia o template de confirmação. Após confirmar no Firebase, voltar à aba do convite e revalidar a conta pelo fluxo existente. Conta criada permanece criada quando o envio falha.

Resposta de tentativa `{version:1,operationId,status:'completed',deliveryState:'accepted'|'failed'|'delivery_unknown'}`. O resultado refere-se ao envio, sem marcar e-mail como verificado. `inspectOperation` recebe somente envelope e operationId e recupera o recibo privado do próprio UID, ou `status:'unknown'`. Repetir UUID/payload não reenvia; alteração de entrada ou identidade de e-mail conflita. Após resultado incerto, consultar primeiro; ausência de recibo permite repetir a mesma entrada e UUID. Falha definitiva permite nova tentativa explícita, respeitando o limite.

`accountEmailOperations/{uid}/operations/{operationId}` guarda apenas hash da entrada, recibo e data; `accountEmailRateLimits/{uid}` guarda instante da tentativa. Sem acesso direto pelo cliente. Não se grava o token opcional, destinatário ou código nesses registros.

## Erros e ativação

Erros de entrada, Auth, autoridade, idempotência e indisponibilidade seguem Callable/C10. Limite retorna resource-exhausted com EMAIL_RATE_LIMIT. Falhas do provedor viram códigos sanitizados; respostas brutas SMTP não entram no histórico.

Após autorização explícita, criar os oito índices novos sem remover os existentes e aguardar a conclusão antes de disponibilizar a consulta. As novas coleções continuam cobertas pela negação padrão das regras; as negativas explícitas adicionadas à fonte não ampliam acesso. Preservar alterações não relacionadas ao publicar regras. Atualizar primeiro o consumidor `sendMandateAlertEmails` e depois o produtor `queueMandateAlertDeliveries`, evitando que o consumidor antigo deixe registros novos sem resultado. Publicar `mandatoPlatformBilling`, `mandatoAccountEmail`, `queueMandateAlertDeliveries` e `sendMandateAlertEmails`. `manageAlertDeliveryTest` permanece restrita ao emulador e instrumentada localmente, sem abrir o teste no ambiente remoto. A validação final exige envio autorizado e conferência na caixa do destinatário. Rollback deve preservar histórico/recibos; nunca usar erro de escrita como motivo para reenviar SMTP automaticamente.

## Teste de entrega no Superadmin

A aba E-mails oferece um formulário **Teste de entrega**, com destinatário preenchido inicialmente pela conta conectada e editável pelo administrador. Gabinete é opcional. O botão **Enviar e-mail de teste** é uma ação explícita; abrir a aba não dispara mensagem. A operação usa o template pronto `delivery-test`, remetente e SMTP protegidos da Hostinger, sem conteúdo livre, anexos ou links de convite.

`mandatoPlatformBilling {version:1,action:'sendEmailDeliveryTest',operationId,recipient,tenantId?}` exige a mesma autoridade persistida de plataforma das demais operações C10. O destinatário é validado e normalizado; gabinete informado deve existir. Não exige convite nem conta Auth no endereço destinatário. O teste não cria, altera ou aceita implantação. Limite de uma tentativa por minuto por operador, persistido em `platformEmailTestRateLimits/{uid}`, sem acesso SDK direto.

Antes do SMTP, a transação registra recibo, auditoria mínima e destinatário cifrado no histórico com tipo `delivery_test`. Resposta `{version:1,operationId,status:'completed',resourceId,revision:1,deliveryState}` usa os mesmos estados de tentativa dos convites. Repetição do mesmo UUID/entrada não reenvia; entrada diferente gera IDEMPOTENCY_CONFLICT. Resultado incerto exige `inspectOperation`; se o recibo estiver ausente, uma ação explícita permite repetir com o mesmo UUID e payload. Falhas definitivas permitem nova tentativa, respeitando o limite. A UI mantém os dados da tentativa bloqueados durante a conciliação e atualiza o histórico após obter resultado, preservando os filtros aplicados.

O formulário confirma somente aceite SMTP. O destinatário deve conferir caixa de entrada e spam para comprovar recebimento. Essa ação é distinta de `manageAlertDeliveryTest`, que permanece restrita ao emulador. A nova ação integra `mandatoPlatformBilling`, já incluída no corte de publicação da central, sem criar outra Function ou novos índices.

Após resultado definitivo ou recusa por limite, a interface bloqueia novos testes por até 60 segundos e mostra a contagem regressiva. Ao terminar, remove o aviso e libera o botão sem realizar envio automático. A espera local é conservadora; a autorização de uma nova tentativa continua sendo verificada no servidor. Consultar recibos de resultados incertos permanece disponível.


A projeção administrativa conjunta de e-mail e WhatsApp, com revisão por versão e testes explícitos, segue o [ADR 063](../adr/ADR-063-central-alertas-saude-entregas.md) e seu [contrato](delivery-health-contract.md). Não altera a evidência exigida para confirmação SMTP nem os contratos de publicações existentes.
