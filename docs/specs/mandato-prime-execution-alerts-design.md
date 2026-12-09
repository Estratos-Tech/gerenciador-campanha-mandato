# Alertas de execução — prévia Stitch

> O modelo e a fixture citados abaixo ainda não estão versionados nesta revisão. As verificações registradas dizem respeito à prévia local.

## Escopo

Esta é a primeira adaptação visual da rota `budget/alertas` para o RF-14, usando a tela original [Alertas de Execução do Stitch](../references/stitch/stitch_design_system_component_library/alertas_de_execu_o_mandato_prime/code.html) como referência. O escopo desta entrega é somente a prévia local do shell TEST; não declara concluído o RF-14 nem ativa dados ou ações reais.

## Apresentação

A tela conserva a composição do Stitch: título e descrição, filtros compactos por prioridade, três resumos de risco, lista priorizada com evidência oficial separada da tratativa do gabinete e rodapé de fontes. Usa tokens e componentes do shell Stitch nos temas claro e escuro. A prévia adota os filtros de prioridade, tipo, situação, fonte, leitura e busca do C04-A1. O exercício do shell participa da consulta; os exemplos pertencem a 2026, e os demais exercícios retornam recorte vazio. O relógio demonstrativo fica visível, evitando tratar as datas sintéticas como atuais. Resumos consideram o recorte completo antes da paginação. A ordenação prioriza criticidade, vencimento e data da detecção.

## Dados e ações

`ExecutionAlertPage` em `stitch-execution-alerts.ts` implementa o DTO consumido pela prévia, incluindo escopo, evidências, cobertura, leitura e indicadores em centavos. A fixture `tests/fixtures/stitch-execution-alerts.ts` calcula prioridades, filtros, paginação e resumos; seus recibos são isolados por instância de usuário/gabinete e perdidos ao sair da página. Exemplos sintéticos incluem bloqueio, conflito financeiro sem valor atribuível, prazos próximo/vencido, baseline sem entrega e resolução documentada. Não há consulta a fontes oficiais.

O [contrato C04-A1 v1](mandato-prime-execution-alerts-contract.md) define o alvo de implementação: evidência, prioridade, prazo, agregação com cobertura, deduplicação, leitura individual, resolução, falhas e último retrato válido. A prévia agora consome esse DTO com validação de identidade/exercício e rejeição de resposta incompatível. A integração remota depende da projeção autorizada e de adaptadores com evidência verificável; a Callable de conformidade que consulta CNPJ sob demanda não substitui esses alertas.

A leitura individual e a marcação da página são explícitas e simuladas. Marcar leitura não resolve pendências e não altera o estado dos outros usuários. Baseline sem evento não recebe marcação. Links de Consulta e Acompanhamento estão indisponíveis para estes exemplos porque os códigos sintéticos não pertencem às bases dessas telas; a prévia evita direcionar a uma página genérica como se o registro estivesse selecionado. A tratativa permanece informativa. A autorização da prévia exige `budget.executionAlerts` e `orcamento.emendas.read`; isso não habilita acesso fora do ambiente TEST.

## Verificação

`tests/stitch-execution-alerts.test.mjs` cobre limites de 7/8/30/31 dias, vencimento em Brasília, filtros sem exposição de notas privadas, exclusão de conflito do valor bloqueado, parcelas duplicadas/divergentes, zero e indisponibilidade, isolamento da leitura, identidade/exercício da resposta e cursores fora do escopo. Cenários da própria página exercitam fonte parcial/desatualizada, vazio, indisponibilidade, acesso negado e resposta incompatível. Carregamento inicial usa `StitchPageLoading`; falha oferece nova tentativa e conserva somente retrato do mesmo recorte com aviso. A prévia usa `stitch-execution-alerts.tsx`; nenhuma integração remota é exercitada.


## Registro da adoção local do C04-A1

Em 2026-12-07 foram executados os testes de regras/fixture, a checagem TypeScript dos módulos alterados, lint direcionado, build Stitch em modo TEST e `npm run check:docs`, com sucesso. O build mantém aviso de chunks grandes. No navegador local foram exercitados login sintético, temas claro/escuro, leitura em lote e filtro de não lidos, troca de exercício, ocorrências sanadas, cobertura parcial, falha conservando retrato anterior, acesso negado removendo resultados e viewport móvel de 390 px sem rolagem horizontal. Os recibos individuais entre usuários e a paginação foram verificados nos testes da fixture. O servidor da porta 5178 foi reiniciado para remover erro de resolução do CSS compartilhado. Não houve deploy nem verificação de backend remoto.
