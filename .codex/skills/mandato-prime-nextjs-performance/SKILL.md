---
name: mandato-prime-nextjs-performance
description: Use ao criar qualquer página do Mandato Prime, inclusive telas da rota dinâmica, junto com mandato-prime-design. Use também para investigar TTFB, lentidão ao alternar páginas, cache de consultas e carregamento mobile no Next.js do projeto.
---

# Desempenho de páginas do Mandato Prime

Comece pela URL real e pelo primeiro conteúdo que permite ao usuário agir. Siga a rota pelo App Router, pelo `ScreenRouter` e pelos provedores do layout. Antes de escolher renderização no servidor, streaming ou prefetch, consulte os guias correspondentes à versão instalada, indicados no [guia do frontend](../../../frontend/AGENTS.md).

## Primeiro acesso e recarga

- No painel Network do navegador, identifique a requisição do documento e registre o TTFB. Meça separadamente as consultas de sessão, permissões, Firebase e fontes externas. Na gravação de Performance, marque quando o conteúdo escolhido aparece e quando a ação principal fica disponível. Uma resposta HTML rápida pode entregar apenas o skeleton.
- Identifique quais consultas bloqueiam esse conteúdo. Inicie leituras independentes em paralelo assim que a autorização permitir. Adie detalhes secundários ou use Suspense em torno da seção que precisa esperar. Ao avaliar uma leitura no servidor, considere tanto as viagens de rede eliminadas quanto a espera acrescentada ao documento.
- Em uma página pública simples como `/entrar`, verifique se o formulário fica disponível para um visitante enquanto a sessão é resolvida. Evite introduzir consultas de gabinete no caminho que exibe esse formulário.

## Alternância, filtros e cache

- Use `Link` para destinos internos e o roteador do Next.js para navegação programática. Preserve layouts compartilhados. Avalie o prefetch pelo custo do destino, especialmente em menus extensos e conexões móveis.
- Para dados remotos reutilizáveis, use o [ScopedQueryProvider](../../../frontend/src/components/ScopedQueryProvider.tsx) do layout. Inclua na chave de consulta os parâmetros que mudam o resultado. Escolha a validade dos dados conforme a fonte e invalide as consultas afetadas após uma alteração.
- Ao voltar para o mesmo recorte com acesso confirmado, mostre os dados disponíveis enquanto a atualização necessária ocorre em segundo plano. Use skeleton com as dimensões do conteúdo quando ainda não houver dados para o recorte. Componha o estado visual com a [skill de design](../mandato-prime-design/SKILL.md).
- Preserve a separação por conta, gabinete e permissões do provedor. Cada operação protegida exige autorização no servidor. Restrinja cache compartilhado a conteúdo público. Uma negação de acesso deve retirar o conteúdo protegido, inclusive quando houver uma resposta anterior em cache ou uma consulta em andamento.

## Mobile e verificação

Reserve espaço para fotos e gráficos antes de carregá-los. Priorize o conteúdo visível e adie código, dados ou elementos pesados quando o usuário só precisar deles mais adiante. Se o mapa for o conteúdo principal, priorize sua primeira visualização e adie os detalhes.

Na verificação, use uma build de produção local para observar navegação e prefetch. Repita com largura móvel e rede limitada. Compare em condições equivalentes, registrando rota, filtro, estado do cache e indicador observado.

- **Entrada direta e recarga:** abra a URL em uma sessão nova e recarregue. Observe o documento, as consultas que ele dispara e o primeiro conteúdo útil em cada caso.
- **Ida e volta:** em uma tela protegida como Meu Resultado, selecione ano e turno, navegue para outra página e volte. Confira o recorte exibido, o reaproveitamento do cache e as requisições em segundo plano. Meça do clique até o conteúdo útil da tela de destino.
- **Mudança de acesso:** em ambiente de teste, preencha o cache e revogue a permissão durante uma atualização. Confira o bloqueio ao voltar e ao abrir a URL diretamente. Troque a conta ou o gabinete e confirme que dados do escopo anterior permanecem inacessíveis.

Registre ganhos numéricos apenas quando houver medições comparáveis. Para uma página nova, a primeira medição serve de referência.
