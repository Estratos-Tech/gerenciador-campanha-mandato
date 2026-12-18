# ADR 059 — Estratégias para assessoria legislativa

- Estado: aceito por solicitação explícita do usuário
- Data: 2026-12-15
- Substitui: a vedação de herança das ações de Estratégias pelo perfil de sistema no contrato C02 e no contrato de Estratégias; complementa o teto C10 sem reescrever snapshots de termos.

## Contexto

A rota `/estrategias` usa três ações C02: consulta, escrita e análise com IA. O catálogo e a Callable já as reconheciam, mas o perfil de sistema `assessor_legislativo` e parte dos tetos C10 não as concediam. O responsável pediu que o perfil recebesse as três ações em todos os gabinetes, inclusive quando os planos existentes não as listam.

## Opções consideradas

- Editar diretamente todos os perfis e snapshots comerciais: exige uma migração remota de cada gabinete e altera o histórico contratual.
- Ignorar o teto C10 apenas na Callable: criaria divergência entre navegação e autorização.
- Versionar a definição lógica do perfil C02 e complementar o teto efetivo C10 em um ponto comum: preserva snapshots, aplica a mesma regra à navegação e às operações e mantém a atribuição do perfil como requisito.

## Decisão

Adotar a terceira opção. O perfil de sistema `assessor_legislativo` passa a conter `politica.estrategias.read`, `politica.estrategias.write` e `politica.estrategias.analyze` no C02 v2. Perfis persistidos com a composição anterior continuam válidos e são normalizados durante a leitura transacional; novos gabinetes recebem a composição atual. A política v1 legada permanece inalterada.

O teto efetivo de todo plano C10 íntegro e a delegabilidade efetiva dos guards C02 incluem essas três ações, sem alterar `terms.permissionIds`, `delegablePermissionIds` persistidos, preço, competência ou versão de acordo. O grant efetivo ainda exige perfil ativo atribuído ao membro, tenant ativo e política pronta. O backend revalida as ações em cada operação. A atribuição de `assessor_legislativo` não é automática para membros que não o possuem; a delegação ainda exige a autoridade operacional de quem atribui o perfil.

No catálogo de apresentação, essas três ações pertencem ao grupo **Legislativo**, para que apareçam junto das demais permissões da assessoria legislativa. Seus IDs `politica.estrategias.*`, o destino `political.strategies` e a autorização da Callable não mudam. O frontend agrupa pelo `areaId` devolvido pelo servidor.

## Consequências

- A navegação pode anunciar `political.strategies` a um assessor legislativo autorizado após a publicação do backend e do frontend.
- Outros perfis não herdam as ações apenas pela ampliação do teto. Perfis personalizados que já continham essas ações podem passar a exercê-las em C10, respeitando atribuição e autorização.
- As permissões efetivas podem conter essas ações mesmo quando o snapshot comercial original não as lista. Interfaces de plano devem distinguir o teto efetivo do termo histórico.
- A regra deve ser publicada antes de se esperar efeito em gabinetes remotos. Esta alteração de código não publica serviços nem altera dados de produção por si só.
