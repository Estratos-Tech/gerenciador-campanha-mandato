# ADR 015 — OpenAI na prévia local do Assistente

- Estado: aceito
- Data: 2026-12-12
- Substitui: parcialmente o ADR 014, somente a seleção exclusiva de Gemini na prévia.
- Substituição posterior parcial: o [ADR 016](ADR-016-openai-schema-estrito.md) troca o transporte das ferramentas para esquema estrito; as demais decisões permanecem vigentes.
- Substituição posterior parcial: o [ADR 017](ADR-017-openai-callable-assistente.md) prepara seleção explícita de OpenAI na Callable do site, sem ativação ou implantação remota nesta entrega.

## Contexto

O usuário autorizou experimentar OpenAI no Assistente após falhas de geração do Gemini, mantendo tudo local, sem publicação ou gravação em banco remoto. A autorização não permite transportar chave pelo código, histórico de testes ou frontend do candidato, nem alterar integrações remotas ou o WhatsApp.

## Opções consideradas

Trocar silenciosamente de provedor após uma falha prejudica a identificação do teste. Reconstruir autorização ou leitores duplica controles existentes. A escolha explícita na prévia permite reutilizar o motor e testar com as mesmas fixtures isoladas do ADR 014.

## Decisão

`preview:assistant:openai` seleciona somente OpenAI Responses API no backend local, com modelo inicial `gpt-5.4-mini`, sem fallback. Os comandos Gemini existentes mantêm seu comportamento. Não há novo endpoint de produto nem ativação nas Functions implantadas.

O adaptador implementa o mesmo contrato `ChatModel`: planejamento, validação pelo motor, leitura autorizada e resumo. Mantém origem HTTPS fixa, cancelamento, 55 s por interação, 120 s totais, duas chamadas, limite de 2.048 tokens e ferramentas de leitura existentes. O resumo recebe todos os resultados e não pode pedir nova ferramenta. `strict:false` preserva os filtros opcionais; o motor continua validando todos os argumentos antes de qualquer leitura. Saídas da primeira chamada, inclusive itens de raciocínio quando presentes, são reenviadas na mesma pergunta; não se usa histórico de outra pergunta ou `previous_response_id`.

A configuração técnica `/__preview/openai` é exclusiva de loopback, com origem/Host exatos, anti-CSRF e CSP. A chave fica cifrada por DPAPI em arquivo separado do Gemini, fora do projeto; somente metadados da IA ficam no emulador. A tela do candidato mostra o provedor real e dados fictícios. Testes sem chave são simulações explicitamente identificadas nas evidências.

## Consequências

Permite testar a integração OpenAI sem permissões HML. A disponibilidade do modelo, saldo e cota da chave precisam de validação real; não são demonstrados por testes simulados. `store:false` evita estado de aplicação da Responses API, mas não comprova retenção zero pelo provedor: valem os [controles de dados da OpenAI](https://developers.openai.com/api/docs/guides/your-data). Nenhuma configuração remota, publicação ou uso Meta é autorizado por esta decisão.
