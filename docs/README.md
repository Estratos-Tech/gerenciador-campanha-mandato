# Documentação do Gerenciador de Campanha e Mandato

Este diretório é o índice oficial da documentação do sistema. A fonte única de verdade é o conjunto versionado formado por código, testes, regras de segurança e estes documentos — não um documento isolado ou uma cópia externa.

A documentação pode ser visualizada e editada no GitBook por meio do Git Sync. `.gitbook.yaml` define esta pasta como raiz e [SUMMARY.md](SUMMARY.md) controla a navegação publicada. O repositório continua sendo a fonte oficial; alterações visuais devem voltar por branch e revisão.

A autoridade exclusiva da apresentação é o projeto original Stitch DESIGN_V2, conforme [DESIGN.md](../DESIGN.md) e [ADR 070](adr/ADR-070-stitch-fonte-visual.md). A precedência abaixo descreve o sistema executado e suas regras; divergências visuais devem ser corrigidas conforme a exportação rastreável do Stitch.

## Desenvolvimento

O Compose de desenvolvimento inicia Next.js e Functions locais com Auth, Firestore e Storage remotos de HML. `npm run dev:backend` usa os emuladores do projeto demo. [Operação](operations.md) · [ADR 040](adr/ADR-040-nextjs-docker-dev-prod.md)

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
| Visão dos componentes e fluxos | [Arquitetura](architecture.md) |
| Fluxo visual canônico | [DESIGN.md](../DESIGN.md) |
| Implementação de tokens e componentes do frontend | [Implementação do design system](frontend-design-system.md) |
| Seletor de módulos, menus e rotas | [Navegação por módulos](frontend-navigation.md) |
| Rotas, Callables e endereços públicos para o Next.js | [Guia de integração](specs/stitch-mapa-de-rotas.md) |
| Transição financeira para C02: mapa proposto de ações, compatibilidade e bloqueios | [Mapa financeiro v1](specs/stitch-financeiro-transicao-c02.md) |
| Transição C02 de resultados, notícias, alertas e rotas legadas | [Mapa de resultados, notícias e rotas](specs/stitch-resultados-noticias-transicao-c02.md) |
| Agenda Oficial C02: entradas, autorização, recibos e cobertura | [Contrato proposto v1](specs/stitch-agenda-oficial-api-v1.md) |
| Mobilização da Agenda Oficial C02: pessoas, contatos e atribuições | [Contrato proposto v1](specs/stitch-agenda-mobilizacao-api-v1.md) |
| API financeira C02: DTOs, comandos locais e validação, sem transporte integrado | [Contrato financeiro v1](specs/stitch-financeiro-api-v1.md) |
| Entidades, coleções e vocabulário | [Modelo de domínio](domain-model.md) |
| Fontes, persistência, transformações e consumidores | [Mapa de fontes e linhagem de dados](data-lineage.md) |
| Backend para chat com IA e ferramentas de leitura | [Mapa do backend para chat com IA](ai-chat-backend-map.md) |
| Tenants, papéis, autorização e segredos | [Modelo de segurança](security-model.md) |
| Serviços e fontes externas | [Integrações](integrations.md) |
| Desenvolvimento, deploy e resposta operacional | [Operação](operations.md) |
| Estratégia e comandos de teste | [Testes](testing.md) |
| Campanha, apoiadores, rede, agenda e grupos | [Módulo Campanha](modules/campaign.md) |
| Mandato, território, propostas e atividade pública | [Módulo Mandato](modules/mandate.md) |
| Despesas, pagamentos BB e reembolsos | [Módulo Financeiro](modules/finance.md) |
| Emendas e pesquisa legislativa | [Módulo Emendas](modules/amendments.md) |
| WhatsApp e comunicação | [Módulo Comunicação](modules/communications.md) |
| Monitoramento musical e missas | [Módulo Mobilização musical](modules/music.md) |
| Estratégias, Instagram e IA | [Módulo Estratégia e Analytics](modules/strategy.md) |
| Clientes, usuários e administração global | [Módulo Plataforma](modules/platform.md) |
| Evolução Mandato Prime e contratos por domínio | [Matriz de requisitos e dependências](specs/mandato-prime-requirements-matrix.md) |
| Consulta e alertas de programas | [Contrato C04-P1 v1](specs/mandato-prime-programs-contract.md) |
| Alertas de execução e prazos RF-14 | [Contrato C04-A1 v1](specs/mandato-prime-execution-alerts-contract.md) |
| Permissões de perfis, módulos e Atuação Política | [Matriz enxuta de permissões](specs/mandato-prime-permission-matrix.md) |
| Evolução visual da jornada de Atuação Política | [Comparação e encomenda ao Stitch](specs/atuacao-politica-stitch.md) |
| Ligação da jornada política aos contratos reais | [Plano de integração](specs/atuacao-politica-backend.md) |
| Estratégias do Mandato: apresentação, engenharia e tarefas | [Documentação da área](specs/estrategias-do-mandato/README.md) |
| Planos, implantação e faturamento Mandato | [Contrato C10 v1.14](specs/mandato-prime-platform-billing-contract.md) |
| Central de Alertas e saúde administrativa de e-mail/WhatsApp | [Contrato de leitura e entregas](specs/delivery-health-contract.md) |
| Histórico e confirmação de e-mails pela Hostinger | [Central de e-mails](specs/platform-email-delivery-contract.md) |
| Decisões arquiteturais | [ADRs](adr/README.md) |
| Especificações reversas por funcionalidade | [Specs reconstruídas](specs/plataforma-e-tenants.md) |
| Regras para mudanças humanas e por IA | [Constituição e guardrails](constitution.md) |
| Lacunas, inconsistências e prioridades | [Plano de ação da auditoria](plano-de-acao.md) |
| Preparação local para homologação Mandato Prime | [Dossiê do backend](specs/mandato-prime-backend-readiness.md) |
| Chat factual do gabinete | [Contrato C11 v1](specs/mandato-ai-chat-contract.md) |
| Evidências históricas de validação | [Registro de validações](validation-log.md) |
| Skills e fluxo de desenvolvimento assistido por IA | [Catálogo de skills](skills/README.md) |

Referências históricas a arquivos do Vite identificam a implementação da época. O código, as prévias e os documentos retirados ficam no backup local descrito no [registro de validações](validation-log.md).

## Artefatos que também são canônicos

- `README.md`: entrada rápida, instalação e publicação.
- `functions/src/`: autorização no backend, integrações e regras executáveis.
- `firestore.rules`: autorização para acesso direto ao Firestore.
- `storage.rules`: autorização para acesso direto ao Storage.
- `firebase.json`: configuração Firebase do backend.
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

Todo novo arquivo Markdown em `docs/` deve ser incluído em [SUMMARY.md](SUMMARY.md), para não ficar invisível na navegação do GitBook.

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

Use os modelos em [templates/module.md](templates/module.md) e [templates/adr.md](templates/adr.md) para novos documentos.
