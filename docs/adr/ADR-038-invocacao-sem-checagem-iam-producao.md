# ADR 038 — Invocação sem checagem IAM nas Functions de produção

- Estado: aceito
- Data: 2026-12-09
- Aceitação: solicitação explícita do responsável para desativar a checagem IAM de invocação de todas as Functions de produção.
- Substitui: nenhum; complementa o modelo de segurança operacional do Firebase.

## Contexto

O frontend usa Callables diretamente. A identidade Firebase do usuário e a identidade Google exigida pelo IAM de invocação são verificações diferentes. O responsável solicitou desabilitar a segunda em todas as Functions de `campanha-ulissis-lima`, após esclarecer o alcance da alteração.

O inventário administrativo em todas as regiões encontrou 40 Functions de segunda geração, todas em `southamerica-east1`. Cada uma corresponde a um serviço Cloud Run. Uma já tinha `invokerIamDisabled:true`; as outras 39 foram incluídas na operação autorizada.

## Opções consideradas

- Manter invocação privada e introduzir um intermediário com identidade IAM para as chamadas do navegador.
- Desabilitar a checagem somente nos endpoints usados pelo navegador.
- Desabilitar a checagem em todas as Functions de produção, conforme solicitado pelo responsável.

## Decisão

Aplicar a terceira opção usando `invokerIamDisabled:true` nos serviços Cloud Run do inventário de produção. A alteração abrange também os serviços de funções internas, tarefas e eventos presentes nesse inventário; seus endpoints passam a aceitar invocação sem a verificação IAM.

Preservar código, imagens, templates de execução, contas de serviço, bindings/papéis IAM, configuração Firebase Auth, App Check e regras de dados. IAM continua controlando administração e acesso da identidade de execução a outros recursos. A mudança não acrescenta verificações a handlers que antes dependiam exclusivamente da invocação privada, nem comprova a adequação dos controles de cada fluxo.

O procedimento canônico, backup e verificação ficam em [Operação](../operations.md#invocação-das-functions-de-produção). A execução administrativa fica limitada ao projeto de produção e ao conjunto inventariado, com recusa de divergência de configuração. Um inventário novo exige nova revisão do recorte; não se publica código ou altera HML como consequência desta operação.

## Consequências

- A identidade IAM deixa de ser exigida para alcançar esses endpoints.
- Cada handler conserva as validações de usuário, aplicativo, recurso e payload que já implementa; a mudança de infraestrutura não concede perfis C02.
- O alcance público de endpoints internos passa a fazer parte da configuração operacional de produção e deve ser considerado nas revisões de segurança.
- A verificação usa APIs administrativas, sem disparar webhooks, jobs ou operações financeiras.
- O valor anterior de cada serviço é preservado em backup privado. Recuperação explícita deve restaurar somente esse valor, após conferir o alvo atual.
- Após futuros deploys, conferir a configuração de invocação; declarações de invoker e configurações do serviço devem ser avaliadas juntas.
