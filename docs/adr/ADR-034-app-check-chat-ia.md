# ADR 034 — App Check no chat com IA

- Estado: aceito
- Data: 2026-12-07
- Substitui: não se aplica

## Contexto

O chat factual `mandatoAiChat` é protegido por Firebase Auth, vínculo ativo de gabinete, grant `orcamento.emendas.read`, invocador IAM privado, flag operacional e limites de entrada. A chave pública App Check do ambiente HML não está disponível no desenvolvimento local, impedindo o teste do chat.

## Opções consideradas

- Manter App Check e obter/configurar uma chave válida por ambiente; preserva a atestação, mas depende da configuração do provedor.
- Remover App Check somente do chat; simplifica o acesso por clientes autenticados, mantendo autorização de negócio e isolamento no backend.
- Remover App Check de outras Functions; amplia a mudança além do chat.

## Decisão

Remover `enforceAppCheck` da Callable `mandatoAiChat` e não inicializar App Check na página avulsa de teste. Manter Firebase Auth, autorização persistida do gabinete, grant `orcamento.emendas.read`, `MANDATO_AI_CHAT_ENABLED`, segredo de IA e controles de tenant. Em HML, desativar a verificação IAM invoker do serviço Cloud Run; `mandatoFeedback` e as demais Functions preservam suas políticas atuais.

## Consequências

- O chat não depende de chave App Check no navegador nem de atestação do cliente.
- Chamadores podem alcançar o endpoint sem identidade IAM; Firebase Auth, autorização por tenant, flag e limites do handler continuam obrigatórios.
- Não se altera política organizacional nem acesso IAM do serviço.
