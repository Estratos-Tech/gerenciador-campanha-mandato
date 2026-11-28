# ADR 017 — Leitura individual de alertas

- Estado: aceito
- Data: 2026-11-28
- Substitui: não se aplica

## Contexto

Os monitores de Emendas, Programas e Comunicação gravam eventos compartilhados por tenant. O campo `read` nesses eventos fazia uma pessoa marcar o alerta como lido para todas as outras. O painel passou a reunir as três listas em uma entrada de Alertas, mantendo as coletas e contratos Callable existentes.

## Opções consideradas

- Gravar `read` no evento compartilhado: simples, mas sem leitura individual.
- Copiar todos os eventos por usuário: consultas simples, mas multiplica eventos, evidências e manutenção.
- Preservar o evento e gravar recibos de leitura por usuário: requer junção no backend, mas mantém uma fonte comum e isolamento da leitura.

## Decisão

O evento continua no módulo que o produziu. A leitura fica em `alertReadTenants/{tenantId}/users/{uid}/kinds/{amendments|programs|mandate}/items/{eventId}`. As Callables já autorizadas validam tenant, identidade e escopo do evento antes de gravar um recibo; o frontend não acessa essa coleção diretamente. Listas e contagens aplicam os recibos do usuário autenticado. `readAll` grava recibos somente para os eventos no escopo autorizado.

Eventos legados com `read=true` permanecem lidos para todos: o estado anterior não registra quem fez a leitura e não permite reconstruí-la. Novos eventos não alteram o campo compartilhado ao serem lidos. A caixa única apenas apresenta as listas; as coletas e os eventos continuam nos respectivos módulos. Preferências e intenções de entrega foram posteriormente compartilhadas pelo [ADR 018](ADR-018-preferencias-e-entregas-de-alertas.md).

## Consequências

- A leitura de uma pessoa não altera a de outra no mesmo tenant.
- O cache do frontend precisa usar usuário e tenant como chave.
- Listas e contagens fazem leituras adicionais de recibos; o volume deve ser acompanhado antes de escalar para muitos alertas por tenant.
- A unificação posterior das preferências e intenções de entrega está registrada no [ADR 018](ADR-018-preferencias-e-entregas-de-alertas.md); os transportes continuam específicos de cada canal.
