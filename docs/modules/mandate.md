# Módulo Mandato

## Objetivo

Oferecer visão de resultado eleitoral, território, agenda, propostas, atividade parlamentar, comunicação pública e reembolsos usando a identidade oficial do cliente.

## Identidade e acesso

O backend resolve candidato ou parlamentar a partir do tenant autenticado. Nome, UF, cargo ou identificador enviados pelo navegador são filtros auxiliares e não podem substituir essa identidade.

## Áreas

### Resultado e território

Históricos eleitorais usam snapshots públicos do TSE por ano e território. Eles representam resultado eleitoral, não ocupação efetiva do cargo em qualquer data. Suplências, cassações, substituições e eleições suplementares podem não estar cobertas.

### Agenda

Agenda privada usa eventos do cliente. Agendas públicas consultam Câmara e Senado. A existência de evento público não confirma presença do parlamentar.

### Propostas

Planos vêm de arquivos oficiais do TSE e são validados por eleição, cargo, território e candidato. Plano de governo não deve ser inventado para cargo sem essa modalidade. PDF pode continuar disponível mesmo quando extração de texto falhar.

### Comunicação e atividade parlamentar

Na Comunicação, o frontend envia `sourceFilter` em cada etapa da consulta, inclusive na continuidade por `offset`/`snapshot`. O backend consulta somente a opção selecionada: `Câmara` inclui discursos do serviço de sessões (SOAP), eventos/notas e discursos próprios da API; `Senado` inclui plenário e comissões; `STF` inclui somente notícias institucionais. `Todas as fontes` ou campo omitido mantém a consulta conjunta existente. O filtro não altera a identidade parlamentar resolvida pelo tenant. Regressões: `functions/test/mandate-communication.test.cjs`.

Cobertura pode ser parcial por paginação, transcrição ainda indisponível ou bloqueio da fonte. Falha de uma publicação não significa ausência de fala ou menção.

### Retratos e representantes

Fotos e catálogos usam identificadores oficiais. Ausência ou falha técnica deve ser exibida sem substituir a imagem por outra pessoa.

## Fontes e arquivos

- Frontend: `app/mandate-*.tsx`, `app/election-results-view.tsx`.
- Backend: `functions/src/mandate-public.ts`, `mandate-content.ts`, `mandate-communication.ts`, `tse-proposal-archive.ts`.
- Histórico: `lib/mandate-history.ts`, `public/data/mandate-history/`.
- Detalhes de fontes: [mandato-fontes-publicas.md](../mandato-fontes-publicas.md).
- Detalhes visuais e históricos: [mandato-layout.md](../mandato-layout.md).

## Regras de segurança e qualidade

- exigir autenticação e vínculo válido com tenant;
- não usar identidade parlamentar livre enviada pelo cliente;
- não incluir dados pessoais desnecessários em catálogos públicos;
- indicar fonte, período, paginação e falhas;
- não interpretar resultado eleitoral como exercício do cargo;
- não transformar ausência de transcrição em ausência de participação.
