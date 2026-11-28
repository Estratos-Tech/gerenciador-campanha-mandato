# ADR 018 — Preferências e entregas de alertas

- Estado: aceito
- Data: 2026-11-28
- Substitui: somente a separação de preferências e entregas descrita no [ADR 017](ADR-017-leitura-individual-de-alertas.md); a decisão de leitura individual permanece vigente.

## Contexto

A caixa de alertas reúne Emendas, Comunicação e Notícias, mas as preferências e filas de envio foram criadas em módulos distintos. Isso dificulta aplicar a mesma regra de inscrição, revogação e deduplicação a cada canal. Os eventos, a coleta e as autorizações continuam pertencendo aos módulos de origem.

## Opções consideradas

- Manter filas e preferências independentes: preserva o código anterior, mas mantém regras divergentes.
- Copiar os eventos para uma coleção única: simplifica consultas, mas duplica evidências e cria outra fonte de verdade.
- Compartilhar a intenção de entrega e as preferências, conservando eventos e trabalhadores de canal: reduz duplicação sem mover a evidência oficial.

## Decisão

`alertDeliveryOutbox` registra a intenção por tenant, tipo e ID do evento com chave determinística. O processador consulta o evento na origem antes de gerar os jobs específicos de e-mail ou WhatsApp. `alertDeliveryTenants/{tenantId}/recipients` guarda as opções e o início da inscrição de cada usuário ou contato por canal e categoria. A preferência central prevalece; registros legados servem de fallback. As Callables atuais gravam o registro central e o legado durante a transição, sem mudar seus contratos.

A fila legada de Comunicação continua sendo drenada. Os IDs dos jobs de canal permanecem estáveis; eventos históricos não são reenfileirados. O envio verifica novamente a inscrição, o vínculo do contato, o perfil, o tenant e a identidade antes da chamada ao provedor. Reativar um contato não entrega eventos do período inativo. A primeira coleta de cada monitor continua formando linha de base sem entregas retroativas. A leitura individual segue o [ADR 017](ADR-017-leitura-individual-de-alertas.md).

## Consequências

- A intenção de entrega tem um ponto comum, enquanto a coleta, os eventos e os transportes continuam modulares.
- A migração preserva preferências existentes e evita duplicar jobs durante a convivência das filas.
- Durante a transição, duas representações de preferências são gravadas. A remoção das antigas exige migração verificada e novo ajuste documental.
- A outbox indica enfileiramento e preparação, não confirmação de recebimento ou leitura; o estado do provedor permanece no job de canal.
