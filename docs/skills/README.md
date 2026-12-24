# Skills de desenvolvimento assistido por IA

Este catálogo descreve as skills disponíveis para conduzir o desenvolvimento do
projeto. Ele explica quando usar cada uma e a ordem recomendada do fluxo. As
instruções executáveis ficam nos arquivos `SKILL.md` em `.codex/skills/` para
as skills do projeto e em `/home/eu/.codex/skills/` para as skills do usuário.

## Catálogo

| Skill | Quando usar | Resultado principal |
| --- | --- | --- |
| [`mandato-prime-nextjs-performance`](../../.codex/skills/mandato-prime-nextjs-performance/SKILL.md) | Em toda página nova, junto com a skill de design, e ao investigar lentidão | Critérios para primeiro acesso, navegação, cache autorizado e medição em mobile |
| [`mandato-prime-design`](../../.codex/skills/mandato-prime-design/SKILL.md) | Ao criar, alterar ou revisar a interface do Mandato Prime | Componentes, estados de carregamento e layout responsivo no padrão Spatial UI |
| `gerar-documentacao-por-area` | Ao transformar rotas, telas ou uma área em escopo executável | Fichas em `docs/specs`, plano do Stitch, plano de engenharia e backlog JSON |
| `atualizar-trello` | Ao criar, conferir, mover, atribuir ou registrar o resultado de tarefas no Trello | Cartões, checklists, critérios e comentários sincronizados |
| `integrar-entrega-por-task` | Ao receber a entrega visual do Stitch em ZIP e incorporá-la ao código | Diff revisado, integração por task, evidências e mensagem de commit sugerida |
| `execucao-continua` | Quando o trabalho autorizado precisa atravessar várias etapas ou chats | Passagem de contexto, pendências e continuidade controlada |

## Fluxo recomendado

Para uma nova área ou conjunto de rotas:

1. Use `gerar-documentacao-por-area` para investigar o código existente e
   produzir a especificação canônica.
2. Revise a documentação e o backlog JSON gerados.
3. Use `atualizar-trello` para importar ou reconciliar um cartão por rota,
   mantendo as etapas Stitch, Integração Codex e Engenharia Codex em checklists.
4. Execute a etapa visual no Stitch e receba o ZIP aprovado.
5. Use `integrar-entrega-por-task` para comparar o ZIP com a base visual e a
   árvore local, registrar divergências e incorporar somente o escopo da task.
6. Faça as verificações da etapa e entregue à pessoa responsável o resumo e a
   mensagem sugerida para o commit individual.
7. Após a implementação e validação, use `atualizar-trello` para registrar
   evidências, marcar apenas critérios comprovados e mover o cartão conforme o
   estado real.

## Como invocar

Na conversa, invoque a skill pelo nome ou descreva uma solicitação que corresponda
à sua finalidade. Exemplos:

```text
$gerar-documentacao-por-area para as rotas de Agenda e Eventos
$atualizar-trello importe o backlog JSON na lista 01 · Pendentes
$integrar-entrega-por-task AP07 após receber o ZIP do Stitch
```

Quando a skill depender de uma entrada, informe também o caminho ou identificador:

- área ou rota e arquivos de referência para gerar documentação;
- quadro, lista e backlog para atualizar o Trello;
- ID da task, ZIP e base local para integração;
- escopo autorizado e pendências para execução contínua.

## Regras de precedência

- O código, os testes, as regras de segurança e os ADRs do repositório continuam
  sendo a fonte de verdade do sistema.
- O `SKILL.md` é a fonte de verdade do procedimento da skill.
- Este catálogo é somente a entrada de navegação e deve apontar para a fonte
  operacional, sem copiar suas regras normativas.
- O Trello acompanha o trabalho; não substitui a documentação versionada nem os
  contratos do sistema.

## Manutenção

Ao criar ou alterar uma skill:

1. Atualize o `SKILL.md` correspondente no diretório do projeto ou do usuário, conforme o catálogo.
2. Atualize a tabela deste catálogo se a finalidade ou o fluxo mudar.
3. Se o processo produzir um novo artefato versionado, registre-o em `docs/` e
   inclua-o em `docs/SUMMARY.md`.
4. Execute `npm run check:docs`.
