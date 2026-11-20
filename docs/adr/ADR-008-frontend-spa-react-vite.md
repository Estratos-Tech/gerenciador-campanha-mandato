# ADR 008 — Frontend SPA em React e Vite

**Status:** Aceito

## Contexto

O produto é uma interface autenticada com múltiplas áreas e poucos fluxos públicos. O build publicado parte de `firebase-app/main.tsx`, monta React no navegador, usa Vite e Tailwind CSS e direciona rotas do Hosting para `index.html`.

**[INFERIDO]** `app/` preserva nomes e alguns arquivos compatíveis com Next.js, mas o deploy atual não usa o runtime Next.js; não há registro da migração ou da alternativa considerada.

## Decisão

Publicar uma single-page application React 19 compilada pelo Vite, com componentes em `app/` e entrada em `firebase-app/`. Usar o SDK Firebase no navegador e Cloud Functions/Firestore como backend.

## Consequências

### Positivas

- artefato estático simples para Hosting;
- desenvolvimento local rápido e integração direta com emuladores;
- componentes e tipos TypeScript são compartilhados no repositório;
- rotas de interface são tratadas no cliente com React Router;
- módulos funcionais podem ser divididos em chunks sem introduzir um servidor de renderização.

### Negativas e dívidas

- coexistem vestígios de convenções Next.js e configuração Vite, aumentando ambiguidade;
- `app/production-page.tsx` ainda concentra parte relevante do shell, autenticação e estado compartilhado;
- áreas históricas declaradas dentro do componente central ainda podem ser extraídas para reduzir o bundle inicial;
- configuração Firebase pública e URLs do produto estão acopladas ao projeto histórico.

## Implementação vigente

`firebase-app/main.tsx` monta o `BrowserRouter`. O catálogo de rotas e os escopos de listeners ficam em `lib/app-routes.ts`; módulos externos ao shell usam carregamento tardio. Essa evolução permanece dentro da decisão React/Vite e não adota runtime Next.js, SSR ou outra plataforma de publicação.

## Complemento posterior

O [ADR 011](ADR-011-ambientes-firebase-remotos.md) restringe o desenvolvimento a Firebase remoto de homologação e substitui o uso de emuladores como backend da aplicação. A decisão de plataforma/frontend deste ADR permanece vigente; emuladores são ferramenta de testes isolados no CI.
