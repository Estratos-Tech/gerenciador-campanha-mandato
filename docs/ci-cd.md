# CI/CD do backend Firebase

O [workflow](../.github/workflows/ci-deploy.yml) executa validação estática, documentação, build das Functions, testes unitários e integração local em PRs e pushes para `developer` e `main`. Somente um push em `developer`, aprovado nos dois jobs de validação, pode publicar no environment `homologacao`. O deploy usa o SHA validado e a identidade federada do GitHub. As publicações são serializadas em HML, sem cancelamento de uma publicação em andamento.

## Destino e recursos

O preflight confirma o projeto `campanha-ulissis-lima-hml` antes de autenticar. O seletor usa os nomes dos endpoints exportados pelo build e inclui `firestore:rules` e `firestore:indexes`. Aposentar uma Function remota exige operação explícita. Hosting e Storage ficam fora do deploy automático. A publicação manual do frontend em HML usa a configuração separada descrita em [Operação](operations.md#frontend-nextjs-na-homologação); a release de produção não participa desse fluxo. [Integração com Next.js](specs/stitch-mapa-de-rotas.md)

O job de integração usa Java 21, projetos sintéticos em loopback e guarda de rede. A execução do CI verifica a compilação e os contratos locais. O resultado do job de deploy registra ambiente, projeto e SHA publicados. [Testes](testing.md) · [Registro de validações](validation-log.md)

## Configuração do environment

| Variável | Valor |
| --- | --- |
| `FIREBASE_PROJECT_ID` | `campanha-ulissis-lima-hml` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Recurso do provedor Workload Identity Federation de HML. |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | E-mail da conta de serviço de deploy de HML. |

Restrinja a confiança federada ao repositório, ao evento `push`, à branch `developer` e ao environment `homologacao`. Preserve o vínculo por IDs imutáveis e a separação entre identidades de deploy e runtime. A credencial temporária do GitHub é criada depois da compilação e removida pela action. Credenciais de negócio continuam sob a configuração protegida do ambiente.

As variáveis públicas do app web pertencem à futura publicação do Next.js; App Check foi retirado conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md). A publicação automática em produção permanece desativada. O fluxo manual de backend exige seleção explícita de ambiente. [Operação](operations.md#publicação)
