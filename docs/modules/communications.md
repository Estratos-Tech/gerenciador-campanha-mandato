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

O modelo interpreta intenção ou resume contexto limitado; autorização e consulta de dados pertencem ao backend. Saídas estruturadas devem ser validadas. Registros completos do cliente não devem ser enviados ao modelo quando apenas esquema, intenção ou agregados forem suficientes.

## Alertas e idempotência

- Primeira coleta de monitor não dispara histórico.
- Chave de deduplicação deve incluir contato, escopo, fonte e evento/documento.
- Reprocessamento não pode duplicar mensagem.
- Contato revogado, tenant inativo ou identidade alterada bloqueia o envio.
- Falha de entrega deve permanecer distinguível de mensagem enviada, recebida ou lida.

## Dados e segredos

Tokens Meta, app secret, verify token, IDs de número e credenciais de IA ficam em configuração protegida. Áudios e mensagens possuem limites de tamanho e retenção compatíveis com o fluxo. Logs não devem conter token, áudio integral ou dados pessoais desnecessários.

## Implementação e testes

- Backend: `functions/src/whatsapp-*.ts` e partes de `functions/src/index.ts`.
- Interface: `app/whatsapp-assistant-settings.tsx`, `app/amendment-notification-button.tsx`.
- Testes: `functions/test/whatsapp-*.test.cjs`.

A origem das credenciais de integração em HML segue o [contrato do Firestore remoto](../integrations.md#credenciais-no-firestore-remoto-de-homologação). Configurações por cliente mantêm criptografia e autorização existentes; valores não são devolvidos ao navegador.
