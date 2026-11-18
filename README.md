# Documentação do Gerenciador de Campanha e Mandato

A pasta `docs/` é o índice oficial da documentação do sistema. A fonte única de verdade é o conjunto versionado formado por código, testes, regras de segurança e estes documentos — não um documento isolado ou uma cópia externa.

A documentação pode ser visualizada e editada no GitBook por meio do Git Sync. `.gitbook.yaml` define esta pasta como raiz e [SUMMARY.md](docs/SUMMARY.md) controla a navegação publicada. O repositório continua sendo a fonte oficial; alterações visuais devem voltar por branch e revisão.

## Rodar o projeto localmente

### Requisitos

- Node.js 22.13 ou superior da linha 22;
- npm;
- Git;
- Java 21 para executar os emuladores do Firebase.

Clone o repositório e instale as dependências da aplicação e das Cloud Functions:

```bash
git clone https://github.com/EstratosTech/gerenciador-campanha-mandato.git
cd gerenciador-campanha-mandato
npm run setup
```

`setup` executa `npm ci` na raiz e em `functions`, usando os dois arquivos de lock. Não é necessário copiar `node_modules`.

## Rodar localmente

### Demonstração com Docker Compose

Com Docker Engine e Docker Compose v2 instalados, execute na raiz do repositório:

```bash
docker compose up --build --wait --wait-timeout 900
```

Não é necessário instalar Node.js, Java ou dependências no host. O comando prepara a imagem, inicia Auth/Firestore/Functions, aguarda a disponibilidade do backend, aplica automaticamente o seed fictício e inicia o frontend. Abra http://127.0.0.1:5173/painel e use `admin@demo.local`, `lider@demo.local` ou `territorio@demo.local`, com a senha `Demo@123456`. A interface dos emuladores fica em http://127.0.0.1:4000.

A demonstração usa exclusivamente o projeto fictício `demo-campanha-local` para os serviços Firebase emulados, sem montar credenciais ou configurações do host. Não é uma instalação de produção nem simula integrações externas. Para parar, use `docker compose down`. Dados não são exportados entre reinicializações dos emuladores; o seed é reaplicado em cada início. Detalhes, portas e limitações estão em [Operação — Docker Compose](docs/operations.md#demonstração-com-docker-compose).

### Desenvolvimento sem Docker

Em um terminal:

```bash
npm run dev:backend
```

Em outro terminal, inicie o frontend:

```bash
npm run dev
```

O Vite exibirá a URL local da aplicação. Quando o frontend é servido em `localhost`, `127.0.0.1` ou `::1`, Auth, Firestore e Functions usam os emuladores do projeto fictício `demo-campanha-local`, inclusive no preview local da build. A interface dos emuladores fica em <http://127.0.0.1:4000>.

Com os emuladores em execução, carregue os dados fictícios em um terceiro terminal:

```bash
npm run seed:dev
```

O seed é idempotente e cria três acessos com a senha `Demo@123456`:

| Perfil | E-mail |
| --- | --- |
| Administrador | `admin@demo.local` |
| Liderança | `lider@demo.local` |
| Território | `territorio@demo.local` |

Sem o seed, os emuladores começam vazios. Integrações externas não são simuladas automaticamente. Functions que dependem de segredos devem usar apenas valores fictícios em `functions/.secret.local`; nunca copie segredos de produção. O uso de `VITE_USE_EMULATORS=false` conecta o frontend ao backend real e exige autorização e uma conta de teste adequada.

Antes de publicar uma alteração, execute:

```bash
npm run check:docs
npm run check:deploy
npm run test:unit
```

Os detalhes de desenvolvimento, testes, deploy, segredos e resposta a incidentes estão em [Operação](docs/operations.md) e [Testes](docs/testing.md).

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
