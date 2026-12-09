# Instruções para agentes de código

Este arquivo se aplica a todo o repositório. O repositório Git é a fonte única de verdade do sistema; preserve a coerência entre código, configuração, regras de segurança, testes e documentação.

## Contexto obrigatório

Antes de implementar uma mudança:

1. Leia `README.md` e `docs/README.md`.
2. Identifique no mapa de `docs/README.md` os documentos canônicos do assunto alterado e leia somente os que forem relevantes.
3. Leia `docs/adr/README.md` e os ADRs aplicáveis. ADRs aceitos são restrições arquiteturais vigentes, salvo quando um ADR posterior os substituir explicitamente.
4. Inspecione o código, os testes e as regras de segurança relacionados. Em caso de divergência, siga a ordem de precedência definida em `docs/README.md` e trate a divergência como defeito a ser resolvido, não como motivo para ignorar a documentação.

## Relação com os ADRs

- O índice oficial das decisões arquiteturais é `docs/adr/README.md`.
- Não altere silenciosamente uma decisão registrada em ADR aceito.
- Toda mudança estrutural de arquitetura deve atualizar `docs/architecture.md` e criar um novo ADR a partir de `docs/templates/adr.md`.
- Um novo ADR deve usar o próximo número sequencial, nome curto em kebab-case e declarar se substitui uma decisão anterior. Não apague ADRs substituídos: preserve-os como histórico e conecte os dois documentos.
- Ao criar um ADR, inclua-o em `docs/adr/README.md` e `docs/SUMMARY.md`.
- Mudanças comuns de implementação que permanecem dentro das decisões existentes não exigem um novo ADR.

As decisões atualmente catalogadas cobrem, entre outros pontos: repositório como fonte de verdade, isolamento multi-tenant, confirmação financeira, Firebase gerenciado, monólito modular com Firebase Callable, evidência de fontes oficiais, processamento assíncrono idempotente e frontend SPA em React/Vite. Consulte o texto integral do ADR correspondente antes de alterar essas áreas.

## Guardrails de implementação

- Preserve o isolamento por tenant em frontend, backend, Firestore e Storage.
- Não trate ausência ou falha de uma fonte externa como confirmação de um fato financeiro.
- Preserve proveniência, timestamps e evidência bruta ao consumir fontes oficiais.
- Operações assíncronas ou repetíveis devem considerar deduplicação, idempotência, retentativas e falhas parciais.
- Respeite os limites modulares e os contratos das Firebase Callable Functions.
- Não introduza outra arquitetura de frontend ou plataforma sem registrar a decisão por meio do fluxo de ADR.
- Nunca grave credenciais, tokens, segredos ou dados pessoais em código, testes, logs ou documentação.

## Mudanças e documentação

- Mantenha a alteração focada no pedido e preserve mudanças locais não relacionadas.
- Atualize os documentos canônicos e os testes no mesmo conjunto de alterações quando o comportamento mudar.
- Todo novo Markdown em `docs/` deve aparecer em `docs/SUMMARY.md`.
- Não duplique regras normativas entre documentos; aponte para a fonte canônica.
- Não afirme que um teste, deploy ou integração passou sem ter executado a verificação correspondente.

## Verificação

Use a menor combinação de verificações que cubra a mudança e amplie quando o risco exigir:

- `npm run check:docs` para documentação e links.
- `npm run lint` para análise estática.
- `npm run test:unit` para testes unitários do backend.
- `npm run build:firebase` para o frontend.
- `npm --prefix functions run build` para as funções.
- `npm run check:deploy` para validar conjuntamente frontend e funções antes de publicação.

Deploy, publicação, commits e pushes só devem ser executados quando solicitados explicitamente.


## Avanço do frontend por etapa

- Antes de iniciar uma tela, identificar seus RFs e o contrato versionado que define entradas, respostas, erros, permissões e estados. O contrato precisa estar definido, revisado quanto ao escopo e acessível no repositório. Uma família apenas planejada, contrato ausente ou rascunho com decisões bloqueadoras não libera a tela.
- O avanço entre telas é contínuo, sem exigir aprovação explícita a cada etapa. Com contrato da próxima etapa disponível e verificações da etapa atual executadas, prosseguir autonomamente até concluir o escopo autorizado. Registrar falhas e limitações sem declarar aceites ou integrações que não ocorreram.
- A primeira tela é o login, coberto pelo C01. Não é necessário aguardar todos os contratos do produto para trabalhar numa tela cujo contrato está pronto.
- Contrato disponível e backend implantado são condições diferentes: frontend pode usar fixtures fiéis ao contrato para desenvolver/testar a tela, identificando a simulação. Integração real exige backend disponível em ambiente autorizado; falta de backend não permite inventar sucesso, fallback permissivo ou declarar E2E integrado aprovado.
- Apresentar as telas nos dois temas e relatar testes, falhas e limitações. Registrar contrato/versão, verificações e etapa seguinte na passagem de trabalho. A autorização para avançar não equivale a aceite visual individual nem autoriza deploy, publicação, commit ou push.
- Se faltar contrato da etapa seguinte ou houver decisão bloqueadora, registrar exatamente a condição e continuar as partes independentes já autorizadas; não inventar contratos para contornar o bloqueio. Correções da tela atual solicitadas pelo usuário continuam no mesmo escopo.
- Manter tokens semânticos centralizados e componentes reutilizáveis (átomos, moléculas, organismos e templates) em telas novas e refatoradas. Aprovação de uma tela não autoriza mudanças visuais amplas nas demais.
- O backend pode executar trabalho independente já autorizado, sem liberar implicitamente avanços de frontend. Essas regras não reiniciam agentes parados pelo usuário.
