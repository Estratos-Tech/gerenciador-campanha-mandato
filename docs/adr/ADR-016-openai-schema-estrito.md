# ADR 016 — Esquema estrito das ferramentas OpenAI

- Estado: aceito
- Data: 2026-12-12
- Substitui: parcialmente o ADR 015, somente o uso de `strict:false` na definição das ferramentas OpenAI.

## Contexto

O teste real no site completo local identificou seleção de cadastro quando se pedia agenda e, depois, HTTP 403 causado por argumento de visualização inválido. A validação do backend estava correta; o esquema publicado ao modelo aceitava qualquer texto em `view`. A negativa não comprovava falta de permissão do login.

## Opções consideradas

Relaxar o validador ampliaria o contrato de leitura. Retentar automaticamente aumentaria chamadas e não eliminaria a divergência. Limitar apenas a orientação textual não garante conformidade de argumentos. O esquema deve representar as opções executáveis, mantendo a autorização independente da IA.

## Decisão

O catálogo compartilhado oferece `view` somente quando um módulo autorizado possui visualização suportada pelo chat: `records` para agenda; `records` ou `items` para pagamentos. Votos e leis continuam fora do leitor interno. Não muda o contrato de dados ou autorização dos leitores.

OpenAI usa `strict:true`, `additionalProperties:false` e todos os campos na lista `required` do esquema de transporte. Campos originalmente opcionais aceitam `null`, inclusive em enums, conforme o [contrato oficial de function calling](https://developers.openai.com/api/docs/guides/function-calling). O adaptador omite apenas valores nulos de campos conhecidos e originalmente opcionais antes de chamar o motor. Campos desconhecidos, campos obrigatórios nulos e valores fora do contrato não são removidos para contornar uma negativa; permanecem sujeitos à validação existente.

As saídas originais do modelo são preservadas para o segundo turno, com o mesmo `call_id`. O resumo não recebe nova ferramenta. Planejamento orienta escolher diretamente todas as fontes necessárias; identificar o gabinete não é pré-requisito de leitura. A orientação de resumo privilegia texto simples, salvo formato solicitado pelo usuário.

## Consequências

Evita opções de visualização livres no esquema e representa corretamente ausência de filtros. O transporte estrito pode usar mais tokens ao explicitar campos nulos; não se declara economia sem medição. Validação de argumentos, tenant, perfil e autorização do motor continuam obrigatórias. Nenhum esquema ou prompt garante seleção semanticamente correta em toda pergunta: avaliações reais devem conferir ferramentas, registros e cobertura, além do texto final. Não autoriza retentativas, troca de provedor, implantação ou escrita remota.
