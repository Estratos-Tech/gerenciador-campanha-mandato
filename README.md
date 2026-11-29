# Documentação do Gerenciador de Campanha e Mandato

A pasta `docs/` é o índice oficial da documentação do sistema. A fonte única de verdade é o conjunto versionado formado por código, testes, regras de segurança e estes documentos — não um documento isolado ou uma cópia externa.

A documentação pode ser visualizada e editada no GitBook por meio do Git Sync. `.gitbook.yaml` define esta pasta como raiz e [SUMMARY.md](docs/SUMMARY.md) controla a navegação publicada. O repositório continua sendo a fonte oficial; alterações visuais devem voltar por branch e revisão.

## Desenvolvimento com Docker Compose

Use Node.js 22.13+ da linha 22, Docker Engine no Linux e Compose v2. Na pasta desta branch:

```bash
npm ci
cp .env.homologacao.example .env.homologacao
# Preencha o JSON público HML, FUNCTIONS_LOCAL_ACCOUNT_ID e FUNCTIONS_LOCAL_ENV_FILE.
npm run dev
```

`npm run dev` constrói e inicia frontend, Functions e Emulator UI juntos no Compose. Abra http://127.0.0.1:5175/emendas e http://127.0.0.1:4011. As Functions usam a porta 5011. Auth, Firestore e Storage permanecem remotos na homologação. Configuração, identidade, parada e reconstrução: [Operação](docs/operations.md).

## Ordem de precedência

Quando houver divergência, use esta ordem:

1. Código executado e configuração de infraestrutura definem o comportamento implantado.
2. Testes automatizados definem os comportamentos que o projeto protege contra regressão.
3. `firestore.rules` e `storage.rules` definem o acesso direto permitido aos clientes.
4. Documentação normativa deste índice explica o comportamento esperado e seus limites.
5. ADRs explicam por que decisões estruturais foram tomadas.
6. Registros datados comprovam uma validação em determinado momento, mas não definem o estado atual.

Uma divergência não deve ser mantida silenciosamente. Corrija o código ou a documentação no mesmo conjunto de mudanças.

## Mapa da documentação

| Assunto | Documento canônico |
| --- | --- |
| Visão dos componentes e fluxos | [Arquitetura](docs/architecture.md) |
| Temas, extrusão e componentes visuais | [Sistema visual — Biblioteca 2](docs/design-system.md) |
| Inventário e sequência da migração visual | [Plano de migração — Biblioteca 2](docs/plano-migracao-visual-biblioteca-2.md) |
| Entidades, coleções e vocabulário | [Modelo de domínio](docs/domain-model.md) |
| Fontes, persistência, transformações e consumidores | [Mapa de fontes e linhagem de dados](docs/data-lineage.md) |
| Tenants, papéis, autorização e segredos | [Modelo de segurança](docs/security-model.md) |
| Serviços e fontes externas | [Integrações](docs/integrations.md) |
| Desenvolvimento, deploy e resposta operacional | [Operação](docs/operations.md) |
| Estratégia e comandos de teste | [Testes](docs/testing.md) |
| Campanha, apoiadores, rede, agenda e grupos | [Módulo Campanha](docs/modules/campaign.md) |
| Mandato, território, propostas e atividade pública | [Módulo Mandato](docs/modules/mandate.md) |
| Despesas, pagamentos BB e reembolsos | [Módulo Financeiro](docs/modules/finance.md) |
| Emendas e pesquisa legislativa | [Módulo Emendas](docs/modules/amendments.md) |
| WhatsApp e comunicação | [Módulo Comunicação](docs/modules/communications.md) |
| Monitoramento musical e missas | [Módulo Mobilização musical](docs/modules/music.md) |
| Estratégias, Instagram e IA | [Módulo Estratégia e Analytics](docs/modules/strategy.md) |
| Clientes, usuários e administração global | [Módulo Plataforma](docs/modules/platform.md) |
| Decisões arquiteturais | [ADRs](docs/adr/README.md) |
| Especificações reversas por funcionalidade | [Specs reconstruídas](docs/specs/plataforma-e-tenants.md) |
| Regras para mudanças humanas e por IA | [Constituição e guardrails](docs/constitution.md) |
| Lacunas, inconsistências e prioridades | [Plano de ação da auditoria](docs/plano-de-acao.md) |
| Evidências históricas de validação | [Registro de validações](docs/validation-log.md) |

## Artefatos que também são canônicos

- `README.md`: entrada rápida, instalação e publicação.
- `lib/campaign-types.ts`: tipos compartilhados do frontend.
- `lib/tenant.ts`: coleções e auxiliares de escopo por cliente.
- `functions/src/`: autorização no backend, integrações e regras executáveis.
- `firestore.rules`: autorização para acesso direto ao Firestore.
- `storage.rules`: autorização para acesso direto ao Storage.
- `firebase.json`: recursos publicados, rewrites e configuração de Hosting.
- `tests/` e `functions/test/`: contratos de comportamento automatizados.

## Como manter a fonte de verdade

Toda alteração deve atualizar os artefatos afetados:

| Tipo de alteração | Atualização mínima |
| --- | --- |
| Regra de negócio | módulo correspondente e teste automatizado |
| Entidade, campo ou coleção | modelo de domínio, segurança quando aplicável e teste |
| Papel ou permissão | modelo de segurança, regras/backend e teste de autorização |
| Integração externa | integrações, módulo consumidor e teste de falha parcial |
| Mudança de arquitetura | arquitetura e novo ADR |
| Deploy ou teste externo | registro de validações, com data e ambiente |
| Novo módulo ou rota | índice, arquitetura, módulo e matriz de acesso |

Não copie textos normativos para vários documentos. O documento secundário deve apontar para o canônico. Informações de operação que contenham segredos, dados pessoais ou credenciais não pertencem ao repositório.

Todo novo arquivo Markdown em `docs/` deve ser incluído em [SUMMARY.md](docs/SUMMARY.md), para não ficar invisível na navegação do GitBook.

Valide a estrutura e os links locais com:

```bash
npm run check:docs
```

## Conectar ao GitBook

1. No GitBook, crie um site ou espaço e escolha **Set up Git Sync**.
2. Instale o aplicativo GitBook somente para `EstratosTech/gerenciador-campanha-mandato`.
3. Selecione a branch `main`.
4. Na primeira sincronização, escolha **GitHub → GitBook** para preservar os documentos existentes.
5. Confira a prévia, a hierarquia de `SUMMARY.md` e os diagramas Mermaid antes de publicar.
6. Ative revisões e mantenha alterações do editor visual em branches/change requests antes do merge.

Não escolha **GitBook → GitHub** na importação inicial: isso pode substituir a estrutura documental já versionada.

## Critério de pronto

Uma mudança não está documentalmente concluída enquanto:

- o comportamento e os limites estiverem descritos no documento canônico;
- os arquivos de implementação e testes relacionados estiverem referenciados;
- permissões e isolamento por cliente tiverem sido considerados;
- falhas de fontes externas não forem confundidas com ausência de dados;
- decisões estruturais novas estiverem registradas em ADR;
- resultados datados estiverem separados da especificação permanente.

Use os modelos em [templates/module.md](docs/templates/module.md) e [templates/adr.md](docs/templates/adr.md) para novos documentos.

As integrações HML usam o [contrato protegido de credenciais no Firestore remoto](docs/integrations.md#credenciais-no-firestore-remoto-de-homologação), com identidade inicial e chave de proteção separadas; o cadastro bancário inicial tem estado explícito e controle de revisão.
