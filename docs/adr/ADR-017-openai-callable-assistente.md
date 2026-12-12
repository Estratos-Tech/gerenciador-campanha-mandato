# ADR 017 — OpenAI na Callable do Assistente

- Estado: aceito
- Data: 2026-12-12
- Substitui: parcialmente o ADR 015, somente quanto ao suporte OpenAI limitado à prévia local. O esquema do ADR 016 permanece vigente.

## Contexto

O usuário solicitou integrar o Assistente funcionando à `main` e publicar uma nova branch após testes. A prévia OpenAI não era selecionável pela entrada `createPerson/readChat` usada no site publicado. Publicar somente a prévia não prepararia essa integração para futura implantação. A autorização atual é de código no GitHub, sem deploy, alteração de banco, provisionamento de chaves ou ativação de WhatsApp.

## Opções consideradas

Manter somente a prévia deixaria o site no adaptador Gemini. Mudar o provedor globalmente alteraria o comportamento do WhatsApp e de ambientes existentes. Incorporar a chave local ao código ou ao frontend exporia a credencial. A seleção explícita por configuração do site permite reutilizar o motor e os controles existentes.

## Decisão

`MANDATO_AI_CHAT_ENABLED=true` habilita o site; `MANDATO_AI_CHAT_PROVIDER=openai` seleciona OpenAI na Callable existente. A seleção ausente conserva Gemini. Valor vazio/desconhecido falha sem fallback. `MANDATO_OPENAI_CHAT_MODEL` é separado do modelo Gemini e aceita inicialmente `gpt-5.4-mini`, também seu padrão. A habilitação do site não habilita o WhatsApp; seu caminho conserva Gemini e a flag independente.

OpenAI lê exclusivamente `OPENAI_API_KEY` injetado pelo Secret Manager no backend. A Callable já possui esse vínculo por outro módulo; nomes são deduplicados. Não é criada cópia da chave nem alterada a configuração dos outros módulos. A política Gemini de HML e `INTEGRATION_CREDENTIALS_SOURCE` permanecem separadas. Não há fallback para DPAPI, variáveis locais ou cadastro cifrado Gemini na Callable.

O leitor confere ativação/provedor, projeto Firebase consistente, projeto real do Firestore e modelo. Aceita os projetos cadastrados HML/produção; testes usam somente `demo-campanha-bb` com Firestore em `127.0.0.1:8180`. Emulador disfarçado de HML/produção e projeto divergente falham antes de recuperar a chave. A configuração só é recuperada no planejamento, após autorização do ator pelo motor.

A SPA conserva a action `createPerson/readChat`, autorização por usuário/tenant, projeções, cancelamento, limites, esquema estrito e descarte em RAM. Não há outro backend, endpoint público ou leitor de dados. Testes cobrem a exportação real da Callable, vinculação de segredos, seleção OpenAI e negativas de identidade/tenant/configuração.

## Consequências

O código fica preparado para ativação futura no site sem depender de arquivos Windows. A operação ainda precisa confirmar o segredo no projeto de destino, configurar as flags e realizar implantação/validação autorizadas. Publicar a branch não ativa a Callable remota. Nenhum desses recursos remotos é provisionado por este trabalho. Persistem os limites de permissões/grants dos leitores; adicionar um provedor não concede acesso a novos módulos ou dados.
