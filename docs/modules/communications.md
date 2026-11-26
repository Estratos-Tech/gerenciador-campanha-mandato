# Módulo Comunicação e WhatsApp

## Objetivo

Enviar comunicações autorizadas, receber mensagens e áudio do assistente, consultar módulos permitidos e produzir alertas operacionais com isolamento por tenant.

## Canais e fluxos

- Templates Meta para comunicações iniciadas pelo sistema.
- Webhook para mensagens e status do WhatsApp, cujo endereço exibido é derivado do projeto Firebase selecionado e da região da Function; configuração e disponibilidade seguem [Integrações](../integrations.md#endereço-do-webhook-whatsapp).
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

O modelo interpreta intenção ou resume contexto limitado; autorização e consulta de dados pertencem ao backend. Saídas estruturadas devem ser validadas. Registros completos do cliente não devem ser enviados ao modelo quando apenas esquema, intenção ou agregados forem suficientes.

## Alertas e idempotência

- Primeira coleta de monitor não dispara histórico.
- Chave de deduplicação deve incluir contato, escopo, fonte e evento/documento.
- Reprocessamento não pode duplicar mensagem.
- Contato revogado, tenant inativo ou identidade alterada bloqueia o envio.
- Falha de entrega deve permanecer distinguível de mensagem enviada, recebida ou lida.

## Boletim de fontes oficiais

O [monitor temático](../specs/emendas-e-pesquisa-legislativa.md#monitor-temático-de-fontes-oficiais) fornece as novidades do próprio gabinete. O parlamentar e os assessores com permissão administrativa plena e vínculo ativo recebem um boletim por e-mail às 07h e às 16h, em `America/Sao_Paulo`, quando houver novidades ainda não enviadas com sucesso a cada destinatário. Uma janela com coleta completa e fila vazia fica registrada sem envio. Com cobertura parcial, o boletim inclui as novidades confirmadas e identifica as lacunas. Uma janela sem novidades com cobertura insuficiente fica pendente de coleta, sem registro de vazio confirmado.

O agendamento reserva até 540 segundos por execução e limita a concorrência da função a uma instância. Antes de iniciar o próximo destinatário, o processamento verifica um orçamento de 480 segundos. Ao esgotá-lo, o agendador recebe falha recuperável e pode repetir a mesma janela até cinco vezes no intervalo de uma hora. A data e o horário originais da agenda são preservados, e os recibos já confirmados impedem novos envios aos destinatários concluídos. Cada chamada de rede do transporte Gmail tem timeout de 20 segundos. Falha antes do envio permite nova tentativa; falha após iniciar o envio preserva o resultado incerto para conciliação.

O backend deduplica por gabinete, destinatário e ocorrência. Confirmação do provedor e recebimento na caixa são evidências distintas. Entrega confirmada permanece registrada para retentativas de processamento. Resultado incerto exige conciliação antes de qualquer reenvio. Testes locais usam destinatários fictícios e transporte simulado.

Em **Termos de acompanhamento → Conferência de envios**, o administrador pleno do próprio gabinete consulta entregas incertas ou com reserva de envio expirada. Após conferir o Gmail, registra um comprovante de até 2.000 caracteres e confirma o envio ou libera outra tentativa. O identificador da mensagem é opcional. A Callable deriva gabinete, destinatário e ocorrência dos registros autorizados; a decisão, o responsável, a data e o comprovante ficam auditados. Repetir a mesma confirmação não duplica a operação. Uma decisão diferente para a mesma tentativa é recusada. Confirmar o envio permite reparar a fila sem enviar novamente; liberar outra tentativa aguarda o próximo boletim.

O transporte usa o segredo `MANDATE_BULLETIN_GMAIL_OAUTH` no Secret Manager, com JSON contendo `enabled`, `clientId`, `clientSecret`, `refreshToken`, `senderAddress` e, na homologação, `testRecipient`. A identidade de execução segue o projeto Firebase selecionado. Configuração ausente ou inválida bloqueia o envio; os testes injetam configuração e transporte fictícios, sem consultar segredos reais.

## Dados e segredos

Tokens Meta, app secret, verify token, IDs de número e credenciais de IA ficam em configuração protegida. Áudios e mensagens possuem limites de tamanho e retenção compatíveis com o fluxo. Logs não devem conter token, áudio integral ou dados pessoais desnecessários.

## Implementação e testes

- Backend: `functions/src/whatsapp-*.ts` e partes de `functions/src/index.ts`.
- Interface: `app/whatsapp-assistant-settings.tsx`, `app/amendment-notification-button.tsx`.
- Testes: `functions/test/whatsapp-*.test.cjs`.
