# ADR 009 — Observabilidade estruturada e rastreável

- Estado: aceito
- Data: 2026-11-09

## Contexto

As Cloud Functions executam callables, agendamentos, webhooks e tarefas que consultam diversas APIs externas e persistem resultados no Firestore. Registros técnicos esparsos e a trilha de auditoria de negócio não permitem reconstruir de forma uniforme uma execução, suas chamadas externas e a linhagem dos dados produzidos.

O módulo de emendas é a primeira aplicação desta decisão porque combina Portal da Transparência, SIOP, Transferegov, Câmara e fontes setoriais, com respostas parciais e evidências que precisam permanecer distinguíveis.

## Opções consideradas

- Usar somente mensagens de texto nos logs das Functions: simples, mas difícil de filtrar e correlacionar.
- Gravar todos os logs no Firestore: facilita uma interface própria, mas aumenta custo, mistura diagnóstico com dados de negócio e cria risco de exposição.
- Usar logs estruturados no Cloud Logging e persistir no Firestore apenas resumos e etapas de execução: preserva diagnóstico detalhado no serviço próprio e oferece uma trilha consultável sem copiar payloads.

## Decisão

Adotar observabilidade estruturada com um `operationId` gerado no backend e um `clientRequestId` opcional gerado pelo frontend. Logs operacionais usam `firebase-functions/logger` e campos estáveis. Resumos de execução são persistidos em `operationRuns/{operationId}` e chamadas externas ou etapas de linhagem em `steps/{stepId}`.

`operationRuns` é backend-only. O console Firebase/Google Cloud é a primeira interface de visualização. A trilha `auditLogs` continua reservada a ações de negócio e não recebe logs técnicos. Evidências brutas e proveniência durável continuam nos documentos próprios do domínio.

Nenhum log ou resumo pode conter credenciais, cabeçalhos de autenticação, corpos de requisição/resposta, CPF, telefone ou conteúdo de mensagens. Endpoints são registrados sem query string e com identificadores de caminho normalizados. Os resumos recebem `expiresAt` para retenção inicial de 90 dias; a política TTL deve ser habilitada no projeto antes de depender da expiração automática.

## Consequências

- Chamadas do módulo de emendas podem ser filtradas por tenant, ação, operação, fonte, status e duração.
- Uma execução pode ser reconstruída entre callable, APIs externas, transformações e destinos no Firestore.
- Falhas de observabilidade não interrompem a operação de negócio, mas geram aviso no Cloud Logging.
- A escrita de etapas adiciona custo de Firestore e deve permanecer resumida; payloads e documentos completos não são duplicados.
- A adoção começa por emendas e pode ser ampliada por módulo sem alterar o contrato de auditoria existente.
- Dashboards, métricas e alertas dependem de implantação e configuração posterior no projeto Firebase/Google Cloud.
