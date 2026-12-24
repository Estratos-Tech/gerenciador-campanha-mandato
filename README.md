# Gerenciador de Campanha e Mandato

Backend multi-tenant no Firebase. Cloud Functions concentra integrações, autorização e tarefas agendadas. Firebase Auth, Firestore e Cloud Storage sustentam as operações dos gabinetes e da Plataforma.

O frontend Next.js está em integração em `frontend/`; consulte [configuração e limites](frontend/README.md). O [guia de integração](docs/specs/stitch-mapa-de-rotas.md) reúne rotas, Callables, permissões e endereços públicos a preservar.

## Desenvolvimento

Use Node.js 22.13 ou posterior da linha 22 e Java 21 para os testes em emulador.

```bash
npm run setup
npm run check:docs
npm run test:unit
npm run test:integration
```

`npm run dev:backend` inicia Functions, Firestore e Auth no projeto demo local. Para executar Next.js e Functions locais usando Auth, Firestore e Storage de homologação, consulte o [modo Docker Compose](docs/operations.md#desenvolvimento-com-docker-compose).

O frontend possui Compose de desenvolvimento (`npm run dev`, porta 5173) e imagem standalone de produção (`npm run compose:prod:build` / `npm run compose:prod:up`, porta 8080). Consulte [configuração Docker](docs/operations.md#frontend-de-produção-com-docker-compose) antes de iniciar produção.

Push validado em `developer` publica as Functions nomeadas, regras e índices do Firestore em homologação. Consulte [CI/CD](docs/ci-cd.md) e [Operação](docs/operations.md) para destinos, verificações e execução manual.

[Índice da documentação](docs/README.md) · [Arquitetura](docs/architecture.md) · [Segurança](docs/security-model.md) · [Testes](docs/testing.md)

O [fluxo de design](DESIGN.md) define o projeto original Stitch como fonte única de verdade visual; o Git preserva a autoridade sobre comportamento, segurança e implementação.
