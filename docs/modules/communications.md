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

O boletim temático foi substituído pela consulta sob demanda por decisão explícita do solicitante. O [ADR 012](../adr/ADR-012-consultas-tematicas-efemeras.md) é a fonte normativa. As rotinas legadas de envio e conciliação não integram o fluxo atual. Este trabalho local não enviou e-mails nem modificou agendamentos remotos. WhatsApp e os demais fluxos de comunicação mantêm seus contratos.

## Dados e segredos

Tokens Meta, app secret, verify token, IDs de número e credenciais de IA ficam em configuração protegida. Áudios e mensagens possuem limites de tamanho e retenção compatíveis com o fluxo. Logs não devem conter token, áudio integral ou dados pessoais desnecessários.

## Implementação e testes

O novo [chat de leitura no site e WhatsApp](../chat-leitura-contrato-local.md) compartilha motor e dados autorizados, sem ações de escrita no catálogo. A ativação é explícita por canal e não remove o fluxo legado enquanto desligada. O contrato distingue a consulta efêmera de documentos da fila operacional de entrega, explica a matriz C02 limitada a orçamento e fornece a demonstração local simulada. Não há comprovação de envio Meta/Gemini real nesta entrega.

- Backend: `functions/src/whatsapp-*.ts` e partes de `functions/src/index.ts`.
- Interface: `app/whatsapp-assistant-settings.tsx`, `app/amendment-notification-button.tsx`.
- Testes: `functions/test/whatsapp-*.test.cjs`.
