# ADR 044 — Envio por e-mail do convite de implantação

- Estado: aceito
- Data: 2026-12-13
- Complementa: ADRs 007, 024, 025 e 028. Não substitui decisões anteriores.

## Contexto

O console emitia o link para cópia, sem enviar e-mail. O responsável solicitou o envio do convite e relatou ausência da confirmação Auth. São comunicações distintas: o convite não verifica o e-mail da conta nem concede acesso.

## Opções consideradas

- Manter somente cópia e distribuição manual.
- Acoplar SMTP à criação/reemissão dentro da transação.
- Oferecer envio explícito do token já emitido, com tentativa persistida antes do SMTP.

## Decisão

Adotar envio explícito em `mandatoPlatformBilling.sendAdministratorInvitation`, reutilizando o SMTP Hostinger e suas credenciais protegidas. O servidor valida autoridade de plataforma, token atual, disponibilidade do convite e destinatário cifrado do acordo. O cliente não escolhe o destinatário. A origem deve constar da lista definida pelo servidor a partir dos sites do ambiente. Somente HML admite `http://127.0.0.1:5173` e `http://localhost:5173`, para o frontend local; esses links exigem o mesmo computador.

Uma transação revalida autoridade, registra recibo por ator/UUID, auditoria mínima e limite de uma tentativa por gabinete a cada minuto. O envio SMTP ocorre após o commit. Nenhum token, endereço, URL ou conteúdo da mensagem é persistido nesses registros. O destinatário e a URL ficam em memória durante o envio e são transmitidos ao provedor de e-mail.

O estado inicial é `delivery_unknown`. Aceite SMTP produz `accepted`, sem afirmar entrega na caixa postal. Falha comprovadamente anterior ao SMTP, de autenticação ou de destinatário produz `failed`. Resultado ambíguo permanece desconhecido. Repetir o mesmo UUID apenas consulta o recibo, sem reenviar. Uma nova tentativa após falha definitiva requer ação explícita, novo UUID e respeito ao limite. A UI consulta `inspectOperation` após erro incerto e não reenvia automaticamente.

Verificação de titularidade permanece no Firebase Auth, via SDK no navegador. Falha de envio depois do cadastro informa que a conta foi criada e oferece reenvio sem recriar a identidade. Conta já verificada não precisa de outra confirmação.

## Consequências

- Criar/reemitir convite não dispara mensagem por conta própria; a ação de envio identifica essa etapa.
- O link continua disponível para cópia quando o envio falha.
- Falhas entre commit e SMTP podem exigir conciliação manual; ausência de recibo é distinta de resultado SMTP incerto.
- Reemissão/aceite concorrentes podem tornar indisponível um link já em trânsito; o aceite sempre valida a revisão atual. IAM e SMTP também não compõem uma transação distribuída.
- É necessária publicação direcionada de `mandatoPlatformBilling`. Recebimento efetivo exige validação na caixa do destinatário.

O [ADR 045](ADR-045-central-emails-hostinger.md) substitui o envio da confirmação pelo SDK cliente por uma Callable com Hostinger e estabelece histórico privado comum.
