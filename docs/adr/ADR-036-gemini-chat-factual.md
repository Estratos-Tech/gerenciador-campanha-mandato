# ADR 036 — Gemini no chat factual

- Estado: aceito
- Data: 2026-12-07
- Substitui: nenhum; troca somente o provedor do C11.

## Contexto

O provedor OpenAI retornou saldo esgotado na chave de HML. O usuário solicitou o uso do Gemini. O chat deve preservar ferramentas autorizadas e evidências, sem enviar credenciais ao navegador.

## Opções consideradas

- Regularizar o saldo da OpenAI.
- Trocar o provedor do chat por Gemini, conforme solicitação.

## Decisão

Usar Gemini Interactions API, modelo padrão `gemini-4-hydrogen` configurável por `MANDATO_AI_CHAT_MODEL`, com `store:false`. Credencial `GEMINI_API_KEY` no cadastro protegido HML, com a mesma proteção e revisão usadas pelas outras integrações. Não há fallback para outro provedor ou modelo.

Preservar uma ferramenta de leitura por pergunta, validação estrita local dos argumentos e reautorização antes da leitura e antes do retorno. A segunda chamada recebe os passos originais e resultado factual, desabilita chamadas adicionais e aceita somente texto final. Erros de cota e credencial devem ser distintos de indisponibilidade geral.

O limite de uma ferramenta por pergunta foi substituído pelo [ADR 037](ADR-037-leituras-multiplas-chat-factual.md). A escolha do provedor, proteção da credencial e demais limites deste ADR continuam vigentes.

## Consequências

É necessário cadastrar a chave Gemini e publicar a função. A configuração de modelo antiga deve ser revista. Cotas, custos e acesso ao modelo dependem do projeto Google; ausência de chave ou de saldo não implica sucesso simulado. Outras integrações OpenAI permanecem com suas credenciais próprias.
