# ADR 042 — Gestão delegada do IAM do projeto

- Estado: aceito para implementação local
- Data: 2026-12-13
- Substitui: nenhum. Estende a administração do [ADR 041](ADR-041-superadmin-iam.md) com ações exclusivas do proprietário.

## Contexto

O proprietário precisa revogar o acesso global do Mandato e gerenciar o acesso direto de outras contas ao projeto a partir do console. Os papéis do Google Cloud e o grant global do Mandato têm efeitos e registros próprios.

## Opções consideradas

- Encaminhar toda alteração ao Google Cloud Console.
- Conceder escrita IAM à identidade de execução das Functions.
- Usar a autorização Google do proprietário para a escrita que ele revisou no Mandato.

## Decisão

Adotar autorização Google por operação. A Callable exige Firebase Auth, App Check, papel direto `roles/owner` e grant global vigente. Para editar a política do projeto, o proprietário reautentica a conta Google vinculada ao seu usuário e consente com o escopo `cloudplatformprojects`. O backend confere a identidade Google pelo `sub` e pelo e-mail verificado. A credencial fica em memória durante a operação. A identidade de execução conserva acesso de leitura IAM.

O proprietário pode revogar o grant global de outra conta, substituir um papel direto e incondicional por Administrador do Firebase, Editor ou Leitor, ou remover os vínculos diretos e incondicionais da conta escolhida. A própria conta fica protegida nos dois fluxos. Grupos, contas de serviço, papéis condicionais e herança são preservados. O convite a um novo proprietário segue no [Google Cloud Console](https://docs.cloud.google.com/resource-manager/reference/rest/v1/projects/setIamPolicy), conforme o fluxo de convite e aceite do Google.

## Consequências

- A revisão do grant protege a revogação local. A transação grava a revogação e a auditoria juntas.
- A revisão `etag` protege a política do projeto contra sobrescrita concorrente. A confirmação vem do Google Cloud, que registra a alteração com a identidade do proprietário. Após resultado incerto, o console exige releitura antes de uma nova tentativa.
- O operador que tem IAM condicional ou herdado gerencia esses vínculos no Google Cloud. Contas do Firebase Auth e dados de gabinete permanecem independentes.
- O ambiente precisa permitir a reautenticação Google e o consentimento para o escopo do Resource Manager. Publicação e verificação com contas reais ocorrem em etapa explícita.
