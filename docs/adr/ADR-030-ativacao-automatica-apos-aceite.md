# ADR 030 — Ativação automática após aceite verificado

- Estado: aceito
- Data: 2026-12-06
- Substitui: necessidade de confirmação manual final para ativar gabinete pronto do ADR 024. Ativação antecipada pelo superadmin permanece compatível.

## Contexto

O superadmin prepara toda a implantação. O administrador verifica o e-mail e aceita o convite, mas o gabinete pronto permanecia bloqueado até uma confirmação manual adicional.

## Decisão

Aceite C10 ativa atomicamente o gabinete se ele estiver em onboarding com identidade oficial, plano vigente, exercício, preferência de integração, vencimento e governança v2 íntegros. Grava instante de ativação, revisão do acordo/tenant, binding ativo e perfil sem onboardingOnly na mesma transação do aceite. Se ainda faltar preparação, o aceite pode ser registrado, mas o gabinete permanece restrito. Pausados e cancelados não são ativados automaticamente.

Para convites já aceitos, nova ação autenticada `resume` de `mandatoDeploymentActivation` retoma a ativação sem token de convite: exige UID do administrador persistido no acordo, usuário ativo com gestor, binding do mesmo gabinete, governança íntegra e e-mail Auth verificado correspondente ao HMAC original. Exige UUID de operação, registra recibo/auditoria e é idempotente. Não recebe tenant, email ou alterações de configuração do cliente.

O login tenta `resume` somente quando C01 responde TENANT_UNAVAILABLE para conta com e-mail verificado, e consulta C01 novamente após sucesso. Falha de elegibilidade preserva o bloqueio original; falha de infraestrutura é apresentada como indisponibilidade. `getMandatoAccess` permanece leitura sem efeitos colaterais. App Check segue ADR 029 local e enforcement remoto.

## Consequências

A implantação continua sob responsabilidade do superadmin. Primeiro vencimento continua no mês seguinte à ativação efetiva. Login isolado não substitui aceite e não ativa implantação incompleta. Aceite/retomada nunca promovem outra conta, mudam plano, reativam cancelados/pausados ou simulam verificação de e-mail. Recibos antigos permanecem históricos. Testes locais não autorizam migração ou deploy remoto.
