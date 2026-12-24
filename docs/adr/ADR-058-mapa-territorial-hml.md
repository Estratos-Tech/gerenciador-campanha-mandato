# ADR 058 — Acesso ao Mapa Territorial em homologação

- Estado: aceito para a operação administrativa descrita
- Data: 2026-12-15
- Substitui: a imutabilidade do snapshot de permissões C10 exclusivamente para este ajuste de homologação; preserva os demais limites do ADR 024.

## Contexto

O responsável autorizou incluir a consulta territorial no plano vigente do gabinete Fernando Máximo em homologação e concedê-la ao administrador inicial. O fluxo comercial comum agenda mudanças para competência futura.

## Opções consideradas

- Agendar mudança comercial futura: não atende a liberação solicitada para o uso atual.
- Acrescentar a ação ao termo vigente e ao perfil administrativo, em transação auditada e restrita ao gabinete: atende a autorização sem alterar valores comerciais.

## Decisão

Aplicar a segunda opção somente no projeto `campanha-ulissis-lima-hml`, gabinete `fernando-maximo-mandato`. Verificar o administrador pelo acordo e que ele é o único membro com o perfil `plan_administrator`; acrescentar `politica.territorio.read` ao perfil e ao termo vigente. Preservar valores, demais permissões e demais termos. Atualizar revisões e geração da política, guardar os estados anteriores em recibo privado e registrar auditoria na mesma transação. Divergência interrompe a operação.

## Consequências

- A alteração não modifica o catálogo global de planos nem outros gabinetes.
- A exceção não muda o fluxo comercial regular e não comprova acesso pelo navegador.
