# ADR 066 — Classificação pública compartilhada da Câmara

- Estado: aceito
- Data: 2026-12-18
- Substitui: nenhum. Complementa os ADRs 0002, 006 e 010.

## Contexto

A posição nacional depende do arquivo de execução RP6 e da composição da Câmara. A cota do gabinete entra apenas no percentual pessoal. O cache por instância, autor e cota repetia a classificação nacional.

## Opções consideradas

Cache por autor em memória ou classificação pública persistida por exercício com projeção pessoal na leitura autorizada.

## Decisão

O backend mantém em `publicHouseRankings/v1-{ano}` a classificação vigente, os valores por código público de autor e a proveniência das duas fontes. A primeira consulta prepara o documento. Após 30 minutos a próxima consulta verifica a versão do ZIP oficial e a composição da Câmara. A mesma URL/ETag e o mesmo hash de composição permitem reaproveitar a classificação. Mudanças exigem nova conciliação. Falha de fonte mantém o registro anterior e a operação informa indisponibilidade. A substituição é transacional e uma leitura concorrente não sobrescreve uma revisão já atualizada.

## Consequências

Instâncias e gabinetes reutilizam o mesmo retrato público. Identidade do gabinete, cota individual e percentual pessoal ficam fora da coleção compartilhada. A Callable mantém a checagem de identidade e permissão de cada leitura. O navegador continua acessando o cartão pela Callable. A primeira leitura após vencimento pode aguardar as fontes oficiais.
