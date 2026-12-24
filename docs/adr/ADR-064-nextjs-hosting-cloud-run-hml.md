# ADR 064 — Next.js em Hosting e Cloud Run na homologação

- Estado: aceito
- Data: 2026-12-18
- Substitui: a definição de hospedagem ainda pendente para homologação nos ADRs 039 e 040. Não altera a decisão de publicação de produção.

## Contexto

O frontend React anterior era publicado em Firebase Hosting. O novo frontend Next.js usa runtime Node standalone e não pode ser servido pela antiga configuração estática de SPA. Os sites HML já constam no registro de ambientes; os links existentes e o webhook de contratos financeiros precisam manter seus caminhos.

## Opções consideradas

- Publicar uma exportação estática em Hosting: não cobre as rotas e handlers do Next.js executados no servidor.
- Substituir os domínios por um endereço Cloud Run: exige migração desnecessária dos links de HML.
- Manter Firebase Hosting na entrada e encaminhar as rotas ao container Next.js no Cloud Run.

## Decisão

Somente em `campanha-ulissis-lima-hml`, publicar a imagem standalone de `frontend/Dockerfile` no serviço Cloud Run `mandato-prime-frontend-hml`, região `southamerica-east1`, porta 3000. O serviço não recebe credenciais administrativas. O Firebase Hosting dos sites `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml` usa `firebase.frontend.hml.json`: `/integrations/contracts-finance` continua na Function `syncCompletedContractToFinance`; os demais caminhos seguem ao Cloud Run. O build incorpora exclusivamente a configuração pública do app Firebase HML, com emuladores desabilitados.

O deploy do frontend é manual e separado do CI/backend existente. A configuração fica isolada de `firebase.json`, que continua sem Hosting. O serviço web aceita invocação HTTP pública e ingress `all`, requisitos da integração nativa Hosting → Cloud Run; Firebase Auth e a autorização por operação permanecem no backend. O corte de Hosting só ocorre depois de construir, publicar e verificar o serviço e os links em HML. Nenhum recurso de produção é modificado por esta decisão.

## Consequências

- Os sites e URLs HML podem continuar como entrada do novo frontend.
- Cloud Run, Artifact Registry, permissões de publicação e configuração pública do app Firebase HML são pré-requisitos externos; criar os arquivos deste ADR não cria esses recursos.
- Hosting e Cloud Run são publicados separadamente. O procedimento em [Operação](../operations.md#frontend-nextjs-na-homologação) exige validar o serviço antes do corte de Hosting.
- O serviço Cloud Run terá URL direta pública por exigência da integração nativa com Hosting. Os dados privados continuam protegidos por Auth, regras e Callables.
- Produção conserva a release de Hosting atual até decisão e autorização próprias.
