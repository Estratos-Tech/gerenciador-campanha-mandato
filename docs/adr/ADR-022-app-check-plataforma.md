# ADR 022 — App Check no console da plataforma

- Estado: aceito
- Data: 2026-12-05
- Substitui: somente a exigência de App Check no ingresso da Callable do console de plataforma registrada no ADR 021; as demais decisões do ADR 021 permanecem vigentes.

## Contexto

O console superadmin usa a Callable `mandatoPlatform`. A exigência de App Check impedia essa tela de operar em ambientes sem uma chave pública reCAPTCHA configurada, mesmo com Firebase Auth válido. O backend já valida a identidade, o perfil persistido de plataforma e a permissão específica de cada ação.

## Opções consideradas

- Manter App Check e configurar um provedor/chave em cada ambiente; preserva a mitigação contra clientes não reconhecidos, mas requer configuração e atestação corretas antes de usar o console.
- Remover App Check somente de `mandatoPlatform`; simplifica o acesso autenticado ao console e mantém as autorizações de negócio no backend, com maior exposição a chamadas automatizadas por clientes autenticados.
- Remover App Check de todas as Functions; reduz barreiras de atestação indiscriminadamente e amplia a superfície além do problema observado.

## Decisão

Remover `enforceAppCheck` da Callable `mandatoPlatform` em homologação e produção. A Callable continua exigindo Firebase Auth e autorização persistida no backend; a ausência de autenticação, papel de plataforma ou autorização para uma ação deve continuar sendo recusada. A mudança não altera as demais Functions: `mandatoTeam`, ativação, onboarding e outros handlers que usam App Check conservam essa exigência.

O cliente não deve inicializar App Check como pré-requisito para chamar `mandatoPlatform`. Chamadas a `mandatoTeam` continuam inicializando App Check. Gate `MANDATO_PLATFORM_ENABLED`, segredo de plataforma, validações por ação, isolamento de tenant e auditoria não são alterados.

## Consequências

- O console funciona sem chave App Check configurada, desde que o usuário tenha sessão Firebase válida e papel de plataforma autorizado.
- `mandatoPlatform` fica mais exposta a chamadas automatizadas por clientes autenticados. Auth e as autorizações por ação continuam obrigatórias; App Check pode ser reavaliado futuramente com configuração confiável em todos os ambientes.
- A publicação deve ser restrita à Function `mandatoPlatform` em homologação e produção; não publicar outras Functions como parte desta mudança.
- A interface de suporte ainda depende de App Check para as consultas operacionais via `mandatoTeam`.

O [ADR 024](ADR-024-planos-implantacao-faturamento-mandato.md) estende esta exceção administrativa à Callable `mandatoPlatformBilling`; o aceite `mandatoDeploymentActivation` conserva App Check.

O [ADR 029](ADR-029-app-check-ativacao-emulador.md) cria uma exceção de App Check apenas para os endpoints de convite no emulador HML explícito. Ambientes remotos e requisitos de identidade permanecem preservados.

O [ADR 033](ADR-033-app-check-governanca-emulador.md) substitui a exigência incondicional de `mandatoTeam` somente no emulador HML explícito; HML remoto e produção conservam enforcement.
