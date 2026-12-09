# ADR 031 — Reutilização da conta de gabinete cancelado

- Estado: aceito
- Data: 2026-12-06
- Substitui: recusa incondicional de UID previamente vinculado no aceite C10, somente para administrador de gabinete C10 cancelado.

## Contexto

Cancelar preserva o histórico, a conta Auth e o vínculo. O aceite posterior recusava essa mesma conta mesmo depois de criar outro gabinete e emitir novo convite para seu endereço.

## Decisão

Novo convite C10 com email verificado pode substituir o vínculo atual somente se ele pertencer ao próprio administrador persistido de outro gabinete C10 cancelado. Exigir usuário ativo, administrador v2 sem papel de plataforma, binding e governanceTenantId correspondentes ao tenant anterior, acordo anterior aceito/administrador UID correspondente, ownerUserId correspondente e governança íntegra. Ativos, onboarding, pausados, registros inconsistentes, perfis desativados, plataforma e legado continuam recusados.

Na mesma transação, arquivar os identificadores mínimos do vínculo/perfis anteriores em subcoleção privada `mandatoBillingAgreements/{oldTenant}/formerAdministrators/{actorHash}`, atualizar contador/revisão da governança antiga e substituir perfil/binding do usuário pelos perfis iniciais do novo gabinete. Não copiar permissões antigas. Manter o acordo anterior, cobranças, pagamentos, UID histórico, tenant cancelado e demais dados intactos. Aceite novo aplica ADR 030 normalmente. Repetição recupera recibo; disputa entre novos convites permite somente um vínculo atual.

## Consequências

Firebase Auth mantém UID e senha. Conta existente entra com sua senha atual; a página troca para login se tentar criar uma conta com e-mail já cadastrado. Não criar/renomear/apagar contas para liberar o endereço. Reutilização depende do novo aceite e não ocorre no cancelamento nem por e-mail isolado. Coleções comerciais privadas já negam leitura/escrita direta inclusive da subcoleção de histórico.
