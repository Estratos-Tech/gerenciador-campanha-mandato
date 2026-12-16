# ADR 061 — Antecipação do acesso ao plano agendado

- Estado: aceito por solicitação explícita do usuário
- Data: 2026-12-15
- Substitui: apenas a simultaneidade entre teto de permissões e competência comercial do ADR 024; preserva o calendário de cobrança e a exigência de perfil ativo dos ADRs 020, 024 e 057.

## Contexto

Uma troca C10 já agendada pode acrescentar recursos ao gabinete antes da primeira cobrança no novo plano. O contrato atual liga o teto de permissões à mesma competência usada para preço e fatura. O usuário pediu liberar os recursos agora, mantendo valor, competência e vencimento da cobrança já registrados.

## Opções consideradas

- Antecipar `terms.effectiveCompetence`: altera o histórico financeiro e pode mudar a fatura do mês corrente.
- Conceder ações diretamente ao membro: ignora o teto do plano e a separação entre plano e perfil.
- Registrar uma antecipação de acesso separada, referenciada ao próximo termo agendado: preserva snapshots e cobrança, mantendo a autorização transacional por tenant.

## Decisão

Adotar a terceira opção. A ação administrativa idempotente `advancePlanAccess` exige um gabinete C10 ativo, revisão atual do acordo e o próximo termo futuro já agendado. Só aceita ampliação estrita do conjunto de ações, sem retirar permissões do termo comercial vigente. O acordo guarda `earlyAccess` com identificador, revisão e competência do termo, mais o instante UTC de ativação. A operação registra recibo e auditoria e aumenta a revisão da política C02 para invalidar projeções antigas.

A política lê o termo futuro para o teto de permissões desde a antecipação até sua competência. A concessão efetiva continua sendo a interseção desse teto com perfis ativos e delegabilidade. A partir da competência agendada, o próprio termo passa a reger o acesso. O campo `terms`, o dia de vencimento, valores e cobranças emitidas não são alterados. A geração e consulta de faturas continuam usando exclusivamente `effectiveTerms` por competência comercial.

## Consequências

- O superadmin vê uma confirmação explícita com o plano e a quantidade de ações adicionais antes da antecipação.
- O administrador do gabinete ainda precisa atribuir as novas ações a perfis para que membros as utilizem.
- Antecipar uma redução de permissões, um termo não imediato ou repetir a operação com outra revisão é recusado. Repetir o mesmo `operationId` e payload recupera o recibo.
- Acordos anteriores sem `earlyAccess` mantêm o comportamento original. Dados de antecipação inconsistentes falham fechados na autorização.
- A implementação não altera acordos remotos automaticamente; cada antecipação requer execução explícita e auditada.
