# ADR 033 — App Check da governança no emulador

- Estado: aceito
- Data: 2026-12-06
- Substitui: exigência incondicional de App Check de `mandatoTeam` no emulador HML dos ADRs 021/022; estende a fronteira do ADR 029 a essa Callable.

## Contexto

O cliente local omite App Check quando usa Functions emuladas sem chave reCAPTCHA. O SDK registra verificação passada com Auth válido e App Check ausente, mas depois retorna 401 antes do handler quando `enforceAppCheck` está ativo. Executar diretamente o handler não reproduz essa barreira. O shell fecha o conteúdo ao falhar `getNavigationContext`, mesmo para um tenant ativo e com governança válida.

## Opções consideradas

- Exigir registro de token debug por navegador para desenvolver localmente.
- Remover a exigência também nos ambientes remotos.
- Reutilizar a exceção estrita do emulador HML já usada na ativação.

## Decisão

`mandatoTeam` usa `mandatoAppCheckRequired`, definido em `functions/src/mandato-app-check.ts`. A exceção exige simultaneamente `FUNCTIONS_EMULATOR=true`, `GCLOUD_PROJECT=campanha-ulissis-lima-hml` e `GOOGLE_CLOUD_PROJECT=campanha-ulissis-lima-hml` no processo servidor. O helper de ativação conserva sua API e delega à mesma fronteira. Payload, domínio do navegador e gate C02 não podem dispensar atestação em outro runtime.

Todas as ações de `mandatoTeam` continuam exigindo Auth e autorização persistida, tenant ativo, governança pronta e permissões específicas. O gate C02 permanece independente, com padrão desligado. Suporte conserva sua sessão e grants. `mandatoMembership` e `mandatoOnboarding` mantêm suas opções atuais de App Check.

## Consequências

O shell e a gestão de equipe funcionam sem reCAPTCHA somente no emulador HML explícito. HML remoto e produção conservam enforcement. O teste de regressão atravessa o transporte HTTP do SDK e comprova que ausência de Auth continua recusada no emulador, enquanto ambientes remotos recusam App Check ausente antes do handler. Não é necessário deploy remoto para corrigir a sessão local.
