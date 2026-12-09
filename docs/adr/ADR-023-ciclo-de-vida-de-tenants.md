# ADR 023 — Ciclo de vida, pausa e cancelamento de tenants

- Estado: aceito
- Data: 2026-12-05
- Substitui: nenhum

## Contexto

O Console Superadmin precisava permitir suspender e encerrar um gabinete sem excluir seus dados. A identidade parlamentar também precisava voltar a ficar disponível para uma nova implantação depois do encerramento.

## Opções consideradas

- Excluir tenant e dados: libera a identidade, mas remove histórico necessário para auditoria e recuperação.
- Manter o tenant sempre vinculado: preserva histórico, mas impede nova implantação para o mesmo parlamentar.
- Usar estado terminal de cancelamento e transferir a reserva da identidade na próxima criação: preserva o registro anterior e permite nova implantação controlada.

## Decisão

O estado do tenant passa a incluir `cancelled`. `active → paused` e `paused → active` são transições reversíveis. `onboarding`, `active` ou `paused` podem ir para `cancelled`; esse estado é terminal. A transição é exclusiva de superadmin e usa revisão esperada, operação idempotente, transação e auditoria.

Cancelar mantém tenant, membros e demais dados para histórico, define a revisão/status e bloqueia o acesso operacional por meio dos guards que exigem tenant ativo. Se houver convite pendente de onboarding, ele é revogado na mesma transação.

A reserva da identidade oficial é mantida enquanto existir tenant correspondente não cancelado. A criação de novo gabinete pode reutilizar a identidade quando os registros anteriores correspondentes estiverem cancelados. O documento de reserva é lido e atualizado na transação de criação, serializando tentativas concorrentes.

O ID é derivado do nome parlamentar oficial como slug `{nome-do-parlamentar}-mandato`, sem acentos. Quando já estiver ocupado, a criação usa o próximo sufixo numérico livre, como `fernando-maximo-mandato-2`.

As regras do Firestore impedem a reativação e a exclusão direta de um tenant cancelado pelo painel legado. A transição administrativa com auditoria é feita pela Callable de plataforma.

## Consequências

- A listagem e os filtros do Console Superadmin incluem cancelados.
- A interface exige confirmação explícita e informa preservação dos dados antes de cancelar.
- O cancelamento não equivale a exclusão ou anonimização; políticas de retenção continuam aplicáveis.
- A nova implantação recebe novo `tenantId`; nenhum dado ou membro do tenant cancelado é migrado automaticamente.
- A implantação/ativação do gate e a publicação das Functions permanecem operações separadas.
