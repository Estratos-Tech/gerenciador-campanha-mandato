# ADR 045 — Central de e-mails pela Hostinger

- Estado: aceito
- Data: 2026-12-13
- Substitui: envio de confirmação pelo SDK cliente no ADR 044; preserva as demais decisões dos ADRs 007, 014, 026 e 044.

## Contexto

O responsável solicitou uma lista de todos os novos envios, com filtros por tipo e gabinete, escolheu a Hostinger também para confirmação de conta e determinou reaproveitar os templates existentes. Não haverá importação de histórico anterior.

## Opções consideradas

- Agregar registros antigos e inferir o destinatário atual: perde a identidade histórica da tentativa.
- Registrar relatos do navegador sobre envio pelo Google: não oferece resultado SMTP no backend.
- Registrar tentativas novas no backend e enviar pela Hostinger, mantendo o Firebase como autoridade da verificação.

## Decisão

Adotar a terceira opção. O contrato canônico está em [Central de e-mails](../specs/platform-email-delivery-contract.md). Toda nova tentativa recebe registro privado antes do SMTP, com destinatário cifrado pelo mecanismo protegido existente e AAD específica por registro. Não persistir HTML, links, códigos de verificação, tokens de convite ou senha. O estado é independente da criação de identidade e do aceite do convite.

A confirmação usa `mandatoAccountEmail`: Auth identifica a própria conta, App Check segue a política do ambiente e o Firebase Admin SDK gera o link. Somente o e-mail consultado no Firebase Auth pode ser destinatário; usuário ainda sem gabinete pode confirmar a conta. O vínculo do histórico com um gabinete deriva de vínculo persistido íntegro ou convite atual correspondente ao e-mail, sem conceder permissões. O novo fluxo substitui `sendEmailVerification` no navegador; o aceite continua separado.

A leitura global exige autoridade de plataforma vigente, antes e depois da consulta. O console apresenta filtros e páginas de até 50 registros. Registros anteriores à instrumentação não são reconstruídos. Jobs já enfileirados podem produzir novas tentativas após a implantação; isso não importa entregas antigas.

O teste explícito de entrega da plataforma usa o template pronto, destinatário informado pelo administrador, gabinete opcional e o mesmo histórico/recibo. Limite por operador evita disparos repetidos; a operação antiga de testes de alertas continua restrita ao emulador.

Reaproveitar os modelos de conta e convite da prévia e o renderizador existente dos alertas. A prévia é gerada pelo renderizador de envio com dados sintéticos, sem outra implementação do layout.

## Consequências

- Aceite SMTP não comprova entrega ou leitura. Falhas ambíguas exigem consulta ao recibo, sem reenvio automático.
- A rotina já existente de envio de alertas recupera registros em processamento vencido, marcando resultado incerto sem enviar novamente.
- Destinatários históricos continuam corretos após alterações do cadastro; apenas a consulta autorizada os decifra.
- Metadados não têm limpeza automática nesta etapa; período inicial da UI não define retenção.
- Publicação é separada da implementação local e exige autorização explícita. A confirmação passa a depender da Callable, da atestação do ambiente, da configuração SMTP e do Firebase Auth.
