# ADR 043 — Inspeção de convite sem App Check

- Estado: aceito
- Data: 2026-12-13
- Substitui: exigência de App Check na ação `inspect` dos endpoints de convite dos ADRs 027 e 029. Complementa os ADRs 022 e 024.

## Contexto

O usuário solicitou retirar App Check da verificação de convite. O convidado precisa consultar a disponibilidade pelo link antes da autenticação. A atestação do navegador estava impedindo a inspeção em ambientes locais.

## Opções consideradas

- Manter App Check na inspeção e configurar cada navegador.
- Liberar a inspeção pública e verificar App Check por ação nas operações de ativação.

## Decisão

Adotar a inspeção pública. `mandatoDeploymentActivation` e `mandatoActivation` usam `enforceAppCheck:false` no transporte e verificam a atestação no handler para as demais ações. `inspect` exige o envelope válido e o token de convite conforme o respectivo contrato. O domínio continua verificando validade, revisão, revogação e destinatário.

Aceite e retomada exigem App Check verificado em execução remota, além das verificações Auth e de identidade do contrato. A exceção do emulador HML do ADR 029 continua aplicável a essas operações. O campo `app` recebido do cliente no payload nunca substitui `request.app` validado pelo SDK.

## Consequências

- A inspeção pode ser chamada por um portador do link sem atestação de navegador.
- O portador de token C10 atual e disponível recebe o destinatário conforme o ADR 027. Tokens indisponíveis recebem somente o estado de indisponibilidade.
- A alteração exige publicação direcionada dos dois endpoints de convite. O cliente passa a inspecionar sem obter uma credencial App Check como pré-requisito.
