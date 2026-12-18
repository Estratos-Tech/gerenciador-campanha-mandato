# ADR 039 — Retirada do Vite e transição para Next.js

- Estado: aceito
- Data: 2026-12-10
- Substitui: ADR 008. Revê a composição do ADR 016 e a publicação do frontend descrita no ADR 004.

## Contexto

A aplicação será substituída integralmente por um frontend Next.js entregue separadamente. A retirada do Vite precede a entrada do novo código. O backend Firebase, seus contratos e os recursos publicados ainda atendem consumidores existentes.

## Opções consideradas

- Manter o Vite até a importação do Next.js.
- Retirar o código do Vite primeiro, com uma cópia verificada e um guia de integração baseado nos contratos do backend.

## Decisão

Retirar o Vite e suas prévias da árvore ativa. Guardar o acervo eleitoral e geográfico e a referência do aplicativo retirado em backup local verificado. Usar a release existente de Hosting até a aprovação e publicação do substituto. Definir o destino e o modo de hospedagem do Next.js quando sua configuração estiver disponível.

No Compose, executar somente Functions locais e Emulator UI. Auth, Firestore e Storage continuam remotos em homologação nesse modo. A suíte automatizada mantém projetos demo em loopback. O CI continua publicando Functions nomeadas e regras e índices do Firestore em homologação após push validado em `developer`.

## Consequências

O repositório pode compilar e verificar o backend sem a interface antiga. O novo frontend reutilizará Firebase Auth, App Check, regras, permissões por ação e contratos Callable. A integração deve restabelecer os links públicos, a entrega do acervo e o encaminhamento de contratos financeiros. [Guia de integração](../specs/stitch-mapa-de-rotas.md)

A composição provisória do Compose sem frontend foi substituída pelo [ADR 040](ADR-040-nextjs-docker-dev-prod.md), com execução Next.js em dev/prod. A release de Hosting continua independente do empacotamento em container.

A definição posterior de Hosting e Cloud Run somente para HML consta no [ADR 064](ADR-064-nextjs-hosting-cloud-run-hml.md). A publicação de produção permanece independente.
