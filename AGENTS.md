# Instruções para agentes de código

Este arquivo se aplica a todo o repositório. O repositório Git é a fonte única de verdade do sistema; preserve a coerência entre código, configuração, regras de segurança, testes e documentação.

## Contexto obrigatório

Antes de implementar uma mudança:

1. Use o [mapa da documentação](docs/README.md#mapa-da-documentação) para localizar os documentos canônicos do assunto. Leia as seções relevantes. Consulte o `README.md` da raiz para configuração do ambiente e entrada no projeto.
2. Consulte o [índice de ADRs](docs/adr/README.md#decisões) para localizar decisões aplicáveis e leia esses ADRs na íntegra. ADRs aceitos são restrições arquiteturais vigentes, salvo quando um ADR posterior os substituir explicitamente.
3. Inspecione o código, os testes e as regras de segurança relacionados. Em caso de divergência, siga a [ordem de precedência](docs/README.md#ordem-de-precedência) e trate a divergência como defeito.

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
- `npm --prefix functions run build` para as funções.
- `npm run test:integration` para integração local em projetos demo.
- `npm run test:ci-config` para validar destinos e alvos do deploy.

Deploy, publicação, commits e pushes só devem ser executados quando solicitados explicitamente.

## Integração do Next.js

Use o [guia de integração](docs/specs/stitch-mapa-de-rotas.md), a [matriz de permissões](docs/specs/mandato-prime-permission-matrix.md) e os contratos vigentes. Preserve compatibilidade dos links já emitidos, IAM de invocação conforme seus ADRs, Firebase Auth e a autorização de cada operação. App Check foi desativado pelo [ADR 048](docs/adr/ADR-048-desativacao-app-check.md). A definição de hospedagem e a publicação do novo frontend ocorrem no corte posterior.

## Design da interface

O projeto original Stitch DESIGN_V2 é a fonte única de verdade visual. Siga [DESIGN.md](DESIGN.md) e [ADR 070](docs/adr/ADR-070-stitch-fonte-visual.md). Reutilize os componentes compatíveis em `frontend/src/design-system/`. Exija exportação rastreável e comparação visual antes de declarar fidelidade. As referências Figma anteriores documentam a origem histórica da implementação.

Ao criar qualquer página do Mandato Prime, inclusive uma tela atendida pela rota dinâmica existente, aplique sempre [$mandato-prime-nextjs-performance](.codex/skills/mandato-prime-nextjs-performance/SKILL.md) junto com a skill de design. Use a skill de desempenho também ao investigar lentidão em páginas existentes.

Ao criar, alterar ou revisar a UI deste projeto, use sempre a skill `$mandato-prime-design` em `.codex/skills/mandato-prime-design/`. Ela define a linguagem visual Spatial UI do Mandato Prime a partir da biblioteca Stitch. Continue seguindo os contratos, permissões e o código ativo para o comportamento da aplicação.
