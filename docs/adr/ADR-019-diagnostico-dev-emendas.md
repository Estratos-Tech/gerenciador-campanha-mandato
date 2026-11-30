# ADR 019 — Diagnóstico de valores de emendas em desenvolvimento

- Estado: aceito
- Data: 2026-11-29
- Substitui: nenhum; complementa o ADR 009.

## Contexto

A observabilidade existente registra operações e etapas, enquanto evidências e memória de cálculo pertencem ao domínio. É necessário navegar da projeção exibida para registros, deduplicação, fontes e execuções sem copiar payloads para logs ou inventar histórico ausente.

## Decisão

O dashboard oferece um painel somente em build DEV. A projeção local da interface funciona com o retrato já autorizado; leituras do diagnóstico backend requerem Functions locais habilitadas, sem fallback para o backend remoto. A ação `diagnostics` da Callable de Emendas exige Functions Emulator e autorização administrativa persistida por tenant; administração transversal exige `platform_admin` explícito. Regras do Firestore continuam negando acesso direto à observabilidade.

O painel combina leitura paginada de `operationRuns/steps`, snapshots autorizados e a mesma função de projeção financeira usada pela consulta. Diferencia eventos registrados, reconstrução do retrato e ligação não registrada. Referências de registro e deduplicação recebem hash ligado ao tenant. Payloads brutos, documentos pessoais, nomes de pessoas, queries, cookies e erros livres não são retornados pelo contrato técnico. Endpoints mostram host catalogado e hash da rota.

Novas chamadas HTTP recebem um identificador correlacionável à captura; objetos JSON podem manter referência exata à resposta que os publicou. Quando só há proveniência do lote, o registro aponta para `connectorRuns` e o painel declara que não existe ligação individual. Metadados de diagnóstico não alteram fingerprints de alertas ou hashes semânticos de conteúdo. Evidências continuam no domínio, separadas da retenção de logs.

## Consequências

O painel pode explicar cálculos de snapshots antigos, mas não fabricar suas chamadas externas. As consultas são limitadas e informam quando filtros operam apenas sobre a página recebida. Operações são percorridas por identificador sem depender da publicação de um índice novo; cada página é ordenada por instante para apresentação, sem afirmar uma ordem temporal global. Etapas são paginadas por instante e identificador. Consultas são somente leitura e não iniciam coleta, envio de alerta ou sincronização. Inicializar o runtime local não instala agendamentos.

Os vínculos mais precisos estarão disponíveis após uma coleta autorizada futura; criar o painel não executa essa coleta. A malha IBGE do navegador e cálculos de apresentação são identificados separadamente de APIs backend. Os totais territoriais continuam representando emendas inteiras vinculadas, sem rateio municipal.
