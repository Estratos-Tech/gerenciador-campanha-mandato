# ADR 035 — Reconciliação C02 v1 do administrador único em HML

- Estado: aceito
- Data: 2026-12-07
- Substitui: nenhum; exceção operacional limitada ao gabinete descrito abaixo.

## Contexto

O gabinete HML `fernando-maximo-mandato` possui somente um membro ativo, administrador legado com escopo full, sem campos de política ou guard. O chat exige autorização C02. O responsável autorizou a reconciliação e continuidade até sua aplicação.

## Opções consideradas

- Executar migração v2: depende de plano e convergência operacional ainda não comprovados.
- Reconciliar apenas o administrador único para C02 v1: usa o resolvedor existente e permite conferir o acesso ao orçamento sem declarar migração v2.

## Decisão

Autorizar o script administrativo restrito a HML e ao gabinete citado para atribuir explicitamente `gestor_gabinete` e `assessor_orcamento`. A prévia e aplicação revalidam o inventário completo de membros dentro de uma transação; recusar membro adicional, conta inativa, guard existente, autoridade C02 prévia ou origem diferente de administrador full. Criar guard v1, atualizar os campos C02 do membro e gravar registro de origem/atribuições/revisão em transação única. Preservar UID, vínculo e campos legados.

Esta exceção não aceita globalmente o ADR 020, não ativa v2, gestão de equipe ou novos gates e não declara convergência dos consumidores legados. Alterar membros, vínculo ou atividade exige manter o contador atomicamente; antes de introduzir outro membro, interromper este regime e revisar o plano de governança. O inventário de membro único é uma condição de operação desta exceção, não uma garantia imposta a todos os escritores legados.

## Consequências

O administrador recebe os grants declarados no catálogo v1. Auditoria e origem ficam privados na subcoleção `reconciliations`. A recuperação exige conferir inventário e revisões ainda iguais ao destino aplicado, restaurar a ausência dos campos C02 originais e retirar o guard v1 sem apagar o histórico privado. Mudança posterior de autoridade impede recuperação automática. Auth, senha e política organizacional não são alterados.
