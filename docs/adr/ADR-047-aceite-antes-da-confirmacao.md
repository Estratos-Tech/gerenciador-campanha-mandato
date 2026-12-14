# ADR 047 — Aceite do gabinete antes da confirmação do e-mail

- Estado: aceito
- Data: 2026-12-14
- Substitui: a exigência de e-mail verificado no aceite e na retomada C10 dos ADRs 024, 026, 028, 030 e 031; a permissão de convidar uma conta Auth preexistente descrita nos ADRs 031 e 046. O convite legado C02 permanece como estava.

## Contexto

O administrador inicial precisa escolher Google ou criar senha na ativação e confirmar o e-mail depois, em Meu Perfil. A confirmação anterior ao aceite impedia esse fluxo. A administração do projeto Firebase e a administração de gabinetes devem permanecer separadas.

## Decisão

O aceite C10 exige token atual, Auth ativo e e-mail da conta correspondente ao HMAC do destinatário persistido, independentemente de `emailVerified`. O aceite continua transacional e idempotente. Uma implantação pronta é ativada no mesmo aceite. A confirmação posterior usa `mandatoAccountEmail` em Meu Perfil e não limita o acesso ao gabinete ativado. Não se envia confirmação automaticamente ao criar senha na página C10.

Na criação da implantação, o destinatário não pode ter conta Firebase Auth preexistente. Na reemissão, a conta criada depois do convite pode continuar se o destinatário permanecer igual; uma troca de destinatário exige endereço sem conta. A unicidade da identidade continua a cargo do Firebase Auth, pois a consulta prévia e o cadastro não formam uma transação comum. Cadastro por Google ou senha não cria vínculo antes do aceite.

Papel direto, individual e incondicional de `roles/owner` ou `roles/firebase.admin` no IAM impede emissão, reemissão, aceite e retomada C10 para aquele e-mail. Concessão de plataforma e atribuição IAM pela interface recusam UID vinculado a gabinete. O ingresso C01 também recusa perfil de gabinete cujo e-mail se tornou administrador IAM. Falha da leitura IAM bloqueia essas decisões. Superadmin opera no gabinete somente por sessão de suporte auditada.

## Consequências

Quem possui o token e cria uma conta Auth com o endereço convidado pode aceitar antes de provar titularidade desse endereço. O token deve permanecer privado; não registrar link, fragmento ou segredo. A interface deve mostrar erro para conta divergente e estado de confirmação em Meu Perfil. A rota de confirmação da própria conta não depende das permissões opcionais de edição do perfil. Convites C02 antigos conservam seus controles.

Limpeza de dados de homologação e publicação da nova versão são operações separadas desta decisão de código.
