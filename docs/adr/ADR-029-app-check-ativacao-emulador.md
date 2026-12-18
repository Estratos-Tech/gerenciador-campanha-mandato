# ADR 029 — App Check da ativação no emulador

- Estado: aceito
- Data: 2026-12-06
- Substitui: exigência de App Check dos ADRs 022/024/026 somente nos endpoints de convite executados no emulador HML explícito. Demais controles permanecem.

## Contexto

O frontend local de convite não tem atestação App Check. O SDK das Functions rejeita a inspeção com 401 antes de executar o handler, mesmo com convite válido. A inspeção antecede o cadastro Auth e o login CLI não fornece uma atestação ao navegador.

## Opções consideradas

- Registrar token debug do navegador: exige configuração adicional para cada sessão local.
- Dispensar App Check globalmente: amplia a alteração aos ambientes remotos.
- Dispensar somente nos endpoints de convite do emulador HML explícito: resolve o desenvolvimento local e preserva enforcement remoto.

## Decisão

`mandatoDeploymentActivation` e `mandatoActivation` dispensam App Check somente quando `FUNCTIONS_EMULATOR === 'true'`, `GCLOUD_PROJECT === 'campanha-ulissis-lima-hml'` e `GOOGLE_CLOUD_PROJECT === 'campanha-ulissis-lima-hml'`. São variáveis do processo de execução, nunca campos do pedido. Ausência, divergência ou outro valor mantém enforcement obrigatório. Não há configuração do cliente capaz de ativar essa exceção.

Inspeção mantém validação integral do token e do destinatário. Aceite mantém Auth, e-mail verificado, correspondência do destinatário, idempotência, vínculo livre e isolamento. Endpoints de onboarding e governança não mudam.

## Consequências

Desenvolvimento local funciona sem atestação reCAPTCHA. HML na nuvem e produção continuam exigindo App Check nos dois endpoints. Inspeção sem token válido continua indisponível; aceite sem usuário continua 401, com erro de negócio `AUTH_REQUIRED`. Não executar deploy remoto para aplicar esta correção local. O ADR 016 continua definindo Auth/Firestore remotos HML.

O [ADR 033](ADR-033-app-check-governanca-emulador.md) estende essa fronteira a `mandatoTeam`; demais opções operacionais permanecem independentes.

O [ADR 043](ADR-043-inspecao-convite-sem-app-check.md) dispensa App Check na inspeção de convites em todos os ambientes e preserva esta fronteira de emulador para o aceite e a retomada.
