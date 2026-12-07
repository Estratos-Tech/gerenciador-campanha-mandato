# ADR 025 — Destinatário recuperável da implantação

- Estado: aceito
- Data: 2026-12-06
- Substitui: restrição do ADR 024/C10 de persistir somente HMAC do destinatário; demais decisões preservadas.

## Contexto

O superadmin precisa consultar o endereço registrado na implantação para reemitir o convite. HMAC não permite recuperar esse dado.

## Opções consideradas

- Guardar apenas HMAC: impede preencher o endereço ao reabrir o gabinete.
- Persistir endereço em claro: amplia a exposição do dado pessoal.
- Envelope AES-256-GCM privado, além do HMAC: permite a consulta autorizada sem expor o endereço em listagens ou logs.

## Decisão

Persistir `invitation.recipientEncrypted` no acordo privado. Derivar chave de cifra com HMAC-SHA256 da chave protegida de destinatários e domínio `deployment.recipient.encryption.v1`; AAD `deployment-recipient:{tenantId}` impede transferência entre gabinetes. Reutilizar o envelope existente de configurações protegidas. `getDeployment` retorna o endereço somente após autorização persistida do superadmin e verifica a correspondência com o HMAC. Listagem, recibos, auditoria e inspeção pública não retornam endereço. Nunca registrar endereço ou envelope em logs.

A reemissão substitui endereço cifrado e HMAC atomicamente. Registros antigos sem envelope retornam `recipient:null`; informar o endereço uma vez e reemitir passa a persistir a cifra. Não tentar reconstruir dado a partir de hash. Falha de decifragem não usa fallback permissivo.

## Consequências

A confirmação do e-mail pode ocorrer depois da implantação/ativação, como no ADR 024. Aceite e acesso pelo administrador continuam exigindo identidade verificada. Não há migração remota implícita, envio de mensagem ou alteração de conta Auth. A rotação da chave precisa considerar tanto os HMACs quanto os envelopes históricos.

O [ADR 027](ADR-027-email-do-convite-na-ativacao.md) substitui a restrição de destinatário na inspeção C10: token atual e válido permite recuperar o endereço para preencher o cadastro, preservando verificação no aceite.
