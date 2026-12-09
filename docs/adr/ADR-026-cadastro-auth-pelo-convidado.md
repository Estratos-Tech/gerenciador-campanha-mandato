# ADR 026 — Cadastro Auth pelo convidado

- Estado: aceito
- Data: 2026-12-06
- Substitui: limitação do frontend C10 de exigir conta Firebase previamente criada; mantém o backend sem provisionamento Auth do ADR 024.

## Contexto

A página do convite permitia apenas login e não oferecia criação de senha. Novos convidados precisam criar a própria identidade sem depender de senha fornecida pelo superadmin.

## Opções consideradas

- Exigir criação externa da conta: mantém uma etapa manual sem interface.
- Superadmin definir senha e criar Auth: amplia o acesso a credenciais pessoais.
- Cadastro direto pelo SDK Firebase no navegador do convidado: mantém senhas fora das Functions e da aplicação persistida.

## Decisão

Em `/ativar-mandato`, oferecer login e criação de conta/senha pelo Firebase Auth. Validar a disponibilidade do convite antes de liberar o cadastro na interface; em infraestrutura indisponível, interromper. Essa inspeção não autoriza vínculo e não revela destinatário. Conta existente não é sobrescrita. Senha e confirmação ficam apenas no formulário e SDK Auth, nunca em logs, storage ou Functions.

Após cadastro, solicitar verificação pelo Firebase. Criar uma identidade Auth não concede tenant, perfil ou permissões. O aceite exige e-mail verificado correspondente ao destinatário e todos os controles C10/C02. Inspecionar C10 primeiro; somente resposta explícita `unavailable` permite consultar C02 legado. Erros de infraestrutura ou App Check interrompem o fluxo. Aceite C10 usa `mandatoDeploymentActivation` e retorna acesso ao login sem iniciar configuração legada do gabinete.

## Consequências

A criação da senha precede a confirmação de e-mail. Contas sem aceite permanecem apenas no Firebase Auth. A proteção do gabinete permanece integralmente no backend. Não há migração, criação de contas pelo superadmin, senha em texto puro ou aceitação em nome do convidado. App Check é inicializado antes das operações de convite. O botão do formulário declara `type=submit` para funcionar com mouse e teclado.

O [ADR 027](ADR-027-email-do-convite-na-ativacao.md) substitui a restrição de destinatário na inspeção C10: token atual e válido permite recuperar o endereço para preencher o cadastro, preservando verificação no aceite.

O [ADR 029](ADR-029-app-check-ativacao-emulador.md) cria uma exceção de App Check apenas para os endpoints de convite no emulador HML explícito. Ambientes remotos e requisitos de identidade permanecem preservados.
