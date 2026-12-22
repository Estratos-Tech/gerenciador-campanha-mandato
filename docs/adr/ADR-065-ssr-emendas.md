# ADR 065 — Primeira leitura privada de emendas no Next.js

- Estado: aceito
- Data: 2026-12-18
- Substitui: nenhum. Complementa os ADRs 010, 040 e 064.

## Contexto

Na abertura direta do Dashboard e da Consulta RP6, restaurar a sessão, resolver o gabinete e buscar o retrato após a hidratação adia o primeiro conteúdo útil.

## Opções consideradas

Leitura exclusiva no navegador, sessão adicional por cookie ou encaminhamento da identidade Firebase existente por service worker.

## Decisão

O worker da mesma origem usa a persistência IndexedDB do Firebase Auth e encaminha o ID token somente nas navegações de documento para as rotas orçamentárias previstas. O Next resolve acesso, navegação, contexto do exercício e primeira página pelas Callables existentes. O serviço web usa apenas a configuração pública Firebase. As respostas privadas usam no-store. A primeira visita sem worker ativo e os erros do transporte SSR seguem pelo fluxo normal de sessão no cliente.

## Consequências

A navegação interna continua utilizando o cache em memória. A hidratação reutiliza as leituras somente após conferir identidade, gabinete, destino, grant e revisões. Dashboard e primeira página preservam a validade e a retenção de 15 minutos. O horário da leitura não altera a data oficial ou a cadência de materialização. No Compose de desenvolvimento o frontend acessa o emulador de Functions pelo loopback da máquina, preservando o endereço e porta configuráveis do frontend.
