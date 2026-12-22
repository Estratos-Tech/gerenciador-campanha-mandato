# Mandato Prime — frontend Next.js

As telas e o shell ativos vieram de `integracao-codex-stitch` na revisão `c9dfa26`. A Jornada 1 usa os componentes originais de entrada e Superadmin ligados às Firebase Callable Functions deste repositório. A validação para após a inspeção do convite. Para verificar esse recorte localmente, execute `npm --prefix frontend run test:e2e -- e2e/jornada-1-stitch.spec.ts`.

```bash
npm --prefix frontend ci
cp frontend/.env.example frontend/.env.local
# Preencher a configuração pública do Firebase existente.
npm run dev:frontend
```

A integração está em andamento. Rotas ainda não adaptadas permanecem fechadas no shell original para impedir apresentação de dados demonstrativos como reais. Veja a [análise por tela](../docs/specs/mandato-prime-frontend-integration.md). A publicação via Hosting e Cloud Run foi configurada apenas para HML; consulte [Operação](../docs/operations.md#frontend-nextjs-na-homologação). Nenhum deploy do novo frontend foi realizado.

```bash
npm --prefix frontend run lint
npm run build:frontend
npm run test:e2e
```

Os e2e usam o SDK Firebase com sessão e respostas HTTP sintéticas; não comprovam integração remota ou regras do ambiente implantado.


Os estados de carregamento usam o componente compartilhado descrito no [guia de integração](../docs/specs/mandato-prime-frontend-integration.md#carregamento-da-interface).

## Docker Compose

Desenvolvimento integrado: configurar a conta/arquivo privado do backend em `.env.homologacao` e o app Firebase HML público em `frontend/.env.local`; `npm run dev` na raiz inicia Functions/UI e Next.js em `http://127.0.0.1:5173`, com hot reload. Somente Functions usam o emulador 5011, enquanto Auth/Firestore/Storage ficam remotos HML. `npm run dev:frontend` continua disponível para executar apenas o Next no host.

Produção: copiar este `.env.example` para `frontend/.env.production`, preencher a configuração pública do projeto de destino e executar `npm run compose:prod:build`. `npm run compose:prod:up` inicia o container standalone em `http://127.0.0.1:8080`; `npm run compose:prod:down` o encerra. O Firebase publicado permanece como backend. Variáveis públicas são incorporadas no build; trocar ambiente exige reconstrução. Não montar configurações privadas do backend no frontend.

Portas, arquivos e limites estão em [Operação](../docs/operations.md#desenvolvimento-com-docker-compose) e no [ADR 040](../docs/adr/ADR-040-nextjs-docker-dev-prod.md). A configuração Docker não altera a release pública vigente.

## Design system

A fonte visual exclusiva é o projeto original Stitch DESIGN_V2, conforme o [fluxo obrigatório](../DESIGN.md). A implementação compartilhada está em `src/design-system/`; sua origem nos quadros Figma é histórica. Importe seus componentes de `@/design-system`; `SpatialPrimitives` preserva os consumidores existentes. Tokens, variantes e mapeamento dos nós estão no [guia do design system](../docs/frontend-design-system.md).
