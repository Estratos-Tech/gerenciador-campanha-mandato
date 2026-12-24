# ADR 062 — Credencial SIOP por usuário

- Estado: aceito
- Data: 2026-12-15
- Substitui parcialmente: ADR 014 e ADR 015, somente quanto ao escopo da credencial SIOP GraphQL do Mandato Prime.

## Contexto

O cadastro C03 guardava o login SIOP no envelope do gabinete. Assim, uma pessoa podia alterar a credencial usada por outra e o monitor agendado podia autenticar sem a presença do titular da conta. O usuário determinou que o login SIOP esteja associado à conta logada.

## Opções consideradas

- Manter a credencial compartilhada e registrar apenas o UID de quem a alterou: não isola o uso.
- Guardar a credencial no navegador: expõe segredo ao cliente e não permite proteção consistente.
- Guardar um envelope privado por UID e gabinete no backend: isola cadastro, teste e consultas iniciadas pela pessoa autenticada.

## Decisão

O C03 grava a credencial SIOP GraphQL em `mandatoGovernance/{tenantId}/siopCredentials/{uid}`. Tenant e UID vêm exclusivamente da sessão e da autorização persistida. O envelope usa a chave de proteção já existente e AAD que inclui ambos. O backend nunca devolve token, CPF ou senha. Revisão, teste e remoção são individuais; uma pessoa não recebe o estado de credencial de outra. O registro do gabinete conserva a configuração não SIOP e a evidência materializada.

O primeiro cadastro pessoal retira a credencial SIOP compartilhada do envelope do gabinete, sem atribuí-la implicitamente a ninguém. Consultas iniciadas por um usuário autorizado usam apenas a credencial pessoal dele. O monitor agendado não assume uma identidade pessoal e executa as fontes públicas; preserva a última evidência SIOP sem confirmá-la como coleta nova. Dados oficiais materializados continuam no escopo do gabinete, com proveniência e cobertura próprias. A entrada legada sem migração explícita conserva seu contrato anterior até o corte operacional.

## Consequências

- Cada membro autorizado cadastra seu próprio acesso SIOP. Trocar de conta não herda o login do administrador.
- Atualização manual autenticada pode complementar o retrato do gabinete; a rotina agendada não usa credenciais pessoais.
- O cadastro legado não é copiado automaticamente. Para ativar o escopo pessoal, o usuário cadastra a própria credencial no C03.
- Documentos privados seguem sem acesso direto do SDK; auditoria registra o ator, sem gravar segredo.
- A ativação remota e qualquer migração em massa dependem de validação operacional separada.
