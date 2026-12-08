# ADR 037 — Leituras múltiplas no chat factual

- Estado: aceito
- Data: 2026-12-08
- Substitui: somente o limite de uma ferramenta por pergunta do [ADR 036](ADR-036-gemini-chat-factual.md). As demais decisões do ADR 036 permanecem vigentes.

## Contexto

Na pergunta “emendas de 2026 resumo”, o Gemini pediu `get_my_workspace` e `get_budget_summary` no mesmo turno. O backend rejeitou a resposta inteira por exigir exatamente uma chamada, embora ambas fossem leituras permitidas. A Interactions API pode devolver chamadas paralelas no mesmo conjunto de passos.

## Opções consideradas

- Instruir o modelo a escolher apenas uma ferramenta: não garante que ele obedeça.
- Ignorar chamadas extras: deixaria resultados pendentes no histórico enviado ao modelo.
- Executar um número pequeno e fechado de leituras autorizadas, devolvendo todos os resultados no mesmo turno.

## Decisão

Aceitar de uma a três chamadas de função por pergunta. Validar todas as chamadas antes de executar qualquer leitura: nomes da lista permitida, argumentos estritos, IDs presentes e distintos e limite de quantidade. Executar sequencialmente, reautorizando o gabinete antes de cada leitura e novamente antes de responder. Enviar um `function_result` para cada chamada, preservando os passos originais do Gemini. A segunda chamada ao modelo continua impedida de solicitar novas ferramentas.

A resposta conserva `tool` e `result` para clientes existentes e acrescenta `toolResults` na ordem das chamadas para apresentar todas as fontes e avisos. O campo legado aponta para a última leitura que não seja `get_my_workspace`, quando houver uma, ou para a primeira leitura.

## Consequências

Uma pergunta pode consumir até três leituras e apresentar evidências de mais de uma ferramenta. O limite evita execução aberta por indução do modelo. Falha de autorização ou de validação interrompe a resposta; nenhum resultado parcial é anunciado como resposta concluída. O cliente deve exibir avisos e fontes de todas as leituras.
