# ADR 010 — Visão materializada de emendas por tenant

- Estado: aceito
- Data: 2026-11-12
- Substitui: nenhum ADR anterior

## Contexto

A busca de emendas executa múltiplas consultas externas por interação, mesmo quando o monitor já salvou snapshots. As fontes têm limites, falhas independentes e tempos de atualização diferentes. O resultado anterior deve continuar disponível durante indisponibilidade parcial.

## Opções consideradas

- Consulta externa a cada busca: preserva a implementação atual, mas repete carga e bloqueia a lista em falhas.
- Cache de processo: evita parte das chamadas por instância, mas não persiste entre execuções nem oferece isolamento e proveniência suficientes.
- Visão materializada no Firestore: permite busca local, frescor explícito e atualização pelo monitor, ao custo de gravações e controle de versões.

## Decisão

O backend mantém `amendmentMonitors/{tenantId}/scopes/{scopeHash}`. O hash é derivado somente de `schemaVersion`, ano e código oficial do autor; o tenant está no caminho. O documento de escopo guarda ano, código do autor, versão, `generatedAt`, `lastAttemptAt`, `lastSuccessAt`, `nextScheduledRefreshAt`, `cacheStatus` e `sourceStatuses`. Cada `amendments/{amendmentCode}` guarda RP, beneficiários, valores consolidados, situação e data de pagamento, `contentHash`, frescor por fonte, `partial`, `updatedAt` e a linha consolidada necessária à leitura. `sources/{sourceId}` guarda linhas normalizadas, horários, status, hash e cobertura.

A lista consolidada é fresca por 15 minutos; monitor de fontes, por uma hora; documentos de pagamento, por cinco minutos. Erro de fonte permite nova tentativa após cinco minutos. Cache vencido é servido com marcação `stale` e não é apagado. Evidência bruta não recebe TTL do cache. A primeira coleta é baseline; alertas comparam somente snapshots completos e comparáveis. A atualização usa lock por tenant, ano, autor e fonte, com expiração recuperável.

O contrato de leitura distingue `fresh`, `stale`, `partial` e `refreshing` e inclui `generatedAt`, `lastAttemptAt`, `lastSuccessAt`, `nextScheduledRefreshAt`, `cacheAgeMs`, `contentHash` e `schemaVersion`. Cache inexistente tem estado `miss`. Nenhuma chave, token, senha, CPF ou nome parlamentar integra a chave lógica ou documentos do cache. A consulta detalhada e documentos têm política própria; a lista não os toma como prova de pagamento ao beneficiário.

Na interface, os detalhes já carregados de cada emenda, seus documentos consultados e payloads abertos ficam em cache **somente na memória da instância da tela**. As chaves incluem tenant, exercício, código da emenda e identificador do item; o detalhe também considera a versão da configuração. O cache não usa `localStorage`, `sessionStorage` nem IndexedDB e desaparece ao desmontar a tela. A ação “Atualizar emendas”, a troca de tenant e a alteração de configuração limpam o cache inteiro. Respostas de consultas iniciadas antes da limpeza não podem preenchê-lo novamente. Esse cache de navegação não altera o frescor nem a persistência da visão materializada no Firestore.

## Consequências

A busca pode responder sem chamadas externas e preservar o último resultado válido. O monitor passa a materializar por emenda, com versões criadas apenas quando o conteúdo muda. Dados legados continuam legíveis até migração idempotente. Regras do Firestore bloqueiam leitura direta da visão; a callable valida tenant e autoria antes de retornar dados.

A cadência de fontes para exercícios históricos foi substituída parcialmente pelo [ADR 015](ADR-015-emendas-fontes-publicas.md). Os demais contratos desta decisão permanecem vigentes.
