# ADR 046 — Contato parlamentar e contas da implantação

- Estado: aceito
- Data: 2026-12-14
- Substitui: nenhuma decisão; complementa ADRs 024, 025, 026, 031, 032 e 041.

## Contexto

O Superadmin precisa informar o e-mail do parlamentar ao iniciar a implantação e consultar as contas de cada gabinete. O cadastro não pode gerar outra conta com e-mail existente. Contato, convite e vínculo de acesso são conceitos distintos.

## Opções consideradas

- Guardar o contato no tenant e listar todas as identidades Auth: amplia exposição e confunde conta cadastrada com vínculo de gabinete.
- Criar uma reserva de e-mail em Firestore antes do cadastro: replica a autoridade Auth, sem transação atômica entre os serviços.
- Cifrar o contato privado, consultar contas por vínculo e manter a unicidade no Firebase Auth.

## Decisão

Adotar a terceira opção. C10 exige `identity.email` em novas implantações, separado do destinatário administrador. O valor normalizado fica somente no envelope `parliamentarianEmailEncrypted` do acordo privado, com chave derivada por HMAC-SHA256 de domínio `deployment.parliamentarian.email.encryption.v1` e AAD `deployment-parliamentarian-email:{tenantId}`. O hash de idempotência incorpora fingerprint HMAC; listas, auditorias, recibos e tokens não contêm o contato. `getDeployment` autorizado retorna `identity.email`; acordos antigos retornam null. Isso não verifica a titularidade nem cria identidade ou vínculo.

`listDeploymentAccounts` é uma leitura C10 exclusiva da plataforma. Consulta `users` pelo tenant, em páginas de 50, e obtém e-mail, nome e situação atuais no Firebase Auth para esses UIDs. Consulta separadamente a existência da conta do destinatário do convite pendente, sem apresentá-la como membro. Ausência confirmada difere de falha do serviço. Autoridade é relida após Auth; alteração concorrente dos vínculos ou do acordo invalida o resultado. Cursor é assinado por operador, tenant e operação. SDK direto e acesso operacional entre gabinetes permanecem bloqueados.

O cadastro continua no SDK Auth com e-mail normalizado. A unicidade é aplicada pelo Firebase Auth, inclusive em disputa; uma consulta anterior isolada não seria garantia. Recusa `email-already-in-use` preserva a identidade existente, limpa a senha digitada e orienta login sem reenviar verificação ou aceitar convite. Preservar configuração Firebase de uma conta por e-mail, inclusive entre provedores. Reutilização legítima continua sujeita ao ADR 031; não apagar nem recriar contas para liberar endereços.

## Consequências

- Novos clientes precisam enviar o contato obrigatório; links e dados de implantações antigas permanecem utilizáveis.
- A consulta depende de leitura Auth pela identidade de execução existente. Falhas são explícitas, sem fallback para cadastro inexistente.
- Contas sem vínculo só aparecem como destinatário do convite correspondente; a consulta não enumera todas as contas Auth.
- Publicação do backend e validação remota são etapas separadas. Não há migração, envio ou provisionamento implícito.
