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
- rotas de interface podem ser tratadas no cliente.

### Negativas e dívidas

- coexistem vestígios de convenções Next.js e configuração Vite, aumentando ambiguidade;
- `app/production-page.tsx` e outros componentes concentram muita navegação/estado;
- não há roteador declarativo nem divisão explícita de bundles documentada;
- configuração Firebase pública e URLs do produto estão acopladas ao projeto histórico.
