# ADR 012 — Consultas temáticas efêmeras

- Estado: aceito
- Data: 2026-12-01
- Substituído parcialmente pelo [ADR 013](ADR-013-ciclo-efemero-e-acesso-tecnico.md), para descarte ao encerrar a consulta e configuração técnica automática local.
- Substitui: parcialmente o [ADR 007](ADR-007-processamento-assincrono-e-idempotencia.md), somente para monitor temático legislativo/Executivo e seus boletins.

## Contexto

O solicitante decidiu substituir explicitamente a coleta horária e os boletins por pesquisas solicitadas pelo político. Não autoriza armazenamento de documentos, resultados ou histórico desse fluxo em arquivos ou banco. Os demais módulos do produto conservam seus contratos.

## Opções consideradas

Manter o monitor persistente não atende à decisão atual. Exigir login individual no INLABS para cada cliente também não atende ao produto. A opção escolhida reaproveita SPA, Callable e adaptadores, com autenticação do provedor feita pelo backend e estado transitório.

## Decisão

A área do candidato e do mandato oferece temas livres, fonte, UF e período. Cada nova consulta lê a fonte escolhida; páginas e continuação usam sessão efêmera vinculada ao usuário e tenant. ZIP, XML, PDF e HTML podem ser recebidos e processados em RAM, sem cópia em disco, Storage, cache persistente ou banco. Resultados não geram histórico, fila durável ou envio automático. O cadastro e a autorização existentes continuam sendo lidos; esta decisão não elimina o banco dos demais módulos.

Proveniência, data efetiva de captura, hashes e limitações acompanham o resultado em memória, conforme o [ADR 006](ADR-006-evidencia-de-fontes-oficiais.md). Ausência de resultado com falha ou cobertura parcial não comprova ausência de atos. Deduplicação por identidade permanece necessária dentro da sessão. As restrições anteriores sobre cronologia de extras do DOU continuam válidas; acesso XML não fornece automaticamente uma hora oficial.

O backend autentica o INLABS com configuração protegida do operador, reutiliza o cookie apenas em memória e renova a sessão de forma limitada. Credenciais não fazem parte do payload de pesquisa nem são entregues aos clientes. A prévia possui configuração exclusiva de operador em loopback, temporária e separada da interface do produto. Provisionamento de segredos remotos e publicação exigem autorização posterior.

## Consequências

O módulo não exporta os agendamentos temáticos e recusa operações antigas de configuração, boletins e histórico. Implementações legadas permanecem para histórico técnico e regressão; não são uma segunda opção ativa. Remover exports localmente não desativa funções já implantadas: eventual desativação remota depende de publicação autorizada.

Sessões expiram ou se perdem ao reiniciar a instância; uma nova pesquisa pode repetir leituras oficiais. Limites de memória, tempo e volume são explícitos e não autorizam declarar cobertura integral. As regras de idempotência do ADR 007 continuam vigentes para pagamentos, WhatsApp e os demais processos persistentes.
