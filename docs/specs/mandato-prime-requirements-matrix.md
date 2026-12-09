# Mandato Prime — matriz de aderência e dependências

## Escopo e leitura

Baseline de planejamento dos 31 RFs, 12 RNs e oito fluxos apresentados pelo usuário. Não é certificação de completude, execução de testes ou autorização de implantação. A inspeção foi focada em código, tipos, regras, documentos canônicos e testes existentes. “Criar” significa que o fluxo específico não foi comprovado nesta inspeção, não que inexista código reutilizável.

A correção gabinete 1:N assessores prevalece sobre o texto original: [contrato de entrada v1](mandato-prime-access-contract.md). A governança está no [contrato C02](mandato-prime-governance-contract.md). O avanço do frontend segue a regra contínua do AGENTS.md: cada tela depende de contrato correspondente disponível e verificações, sem aprovação explícita obrigatória entre etapas. Aceite visual e ativação de backend permanecem condições distintas.

## Priorização verificável

O [grafo versionado](../contracts/mandato-prime-dependencies.json) contém as dependências desta matriz. Primeiro respeitar os pré-requisitos; entre itens disponíveis, ordenar pelo número de dependentes transitivos únicos (maior primeiro), depois risco de segurança/integridade (3 antes de 2), depois ID. O risco só desempata e não autoriza pular dependências. Contagem não inclui o próprio RF nem conta duas vezes um descendente.

Dependências são de entregas, não uma afirmação de que a aplicação atual só funciona nessa ordem. Evidência implementada e testada pode satisfazer uma dependência sem reconstrução. Trabalho visual independente pode preparar tokens, mas a tela integrada só inicia com contrato definido. A base visual transversal (tokens → átomos → moléculas → organismos → templates) não é um RF e precede a migração visual de qualquer tela.

RF-07 é dividido em núcleo executivo e benchmark: núcleo depende dos dados e território; sua parcela de benchmark só conclui após RF-08. RF-08 consome os agregados do núcleo, evitando um ciclo. Dashboard fictício não serve como cumprimento desses requisitos. RF-05 não bloqueia fontes públicas: o contrato da integração decidirá quando autenticação A1 é de fato necessária. Dependência RF-29/RF-27 representa a captação em eventos.

## Matriz por requisito

Os itens ainda não migrados exigem adoção visual do Stitch, conforme [DESIGN.md](../../DESIGN.md). Nenhum é marcado como concluído apenas pela presença de uma tela. “Ampliar” inclui verificar critérios que ainda não têm evidência executada.

| RF | Requisito | Tratamento | Base inspecionada | Lacuna / aceite mínimo | Dependências | RNs | Contrato | Dependentes diretos / transitivos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| RF-01 | Login e gabinete vinculado | Refatorar e ampliar | [mandato-access-contract.ts](../../lib/mandato-access-contract.ts) | Resolver vínculo único; impedir flash privado, sessão vencida e retorno assíncrono de outra sessão. | Base Firebase | RN-07, RN-08 | C01 | 2 / 30 |
| RF-02 | Superadmin e links de ativação | Refatorar e ampliar | [platform-admin-view.tsx](../../app/platform-admin-view.tsx) | Ativação expiráveis/uso único; reenvio revoga anterior; operação global auditada. | RF-01, RF-04 | RN-07, RN-08 | C02 | 1 / 2 |
| RF-03 | Onboarding guiado | Implementação de interface integrada ao C02; ativação remota pendente | [mandato-onboarding-page.tsx](../../app/governance/mandato-onboarding-page.tsx) | Aceite autenticado, retomada versionada e conclusão pelo servidor; validar App Check/gates e preparação administrativa do primeiro gestor em ambiente autorizado. | RF-02 | RN-07 | C02 | 1 / 1 |
| RF-04 | Equipe e permissões multi-perfil | Refatorar e ampliar | [index.ts](../../functions/src/index.ts) | Catálogo de grants; união por assessor; sem autoelevação, troca de tenant ou remoção do último gestor. | RF-01 | RN-07, RN-08 | C02 | 8 / 29 |
| RF-05 | Certificado A1 e saúde das APIs | Refatorar e ampliar | [amendments-siop-settings.tsx](../../app/amendments-siop-settings.tsx) | Validar suporte real a A1 por fonte; painel sanitizado; expiração/falha preserva último retrato válido. | RF-03 | RN-07, RN-11 | C03 | 0 / 0 |
| RF-06 | Perfil e QR do assessor | Perfil próprio e captação locais; QR visual/homologação pendentes | [captação C07](mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) | QR opaco com origem resolvida no servidor; cadastros rastreáveis sem expor identidade privada no token. | RF-04 | RN-07, RN-09 | C02/C07 | 0 / 0 |
| RF-07 | Dashboard executivo orçamentário | Refatorar e ampliar | [amendments-dashboard.tsx](../../app/amendments-dashboard.tsx) | KPIs por etapa, cobertura, cinco faixas exclusivas, funil, ministérios/território; benchmark depende RF-08. | RF-09, RF-12, RF-14, RF-25 | RN-01, RN-02, RN-03, RN-04, RN-06 | C04/C05 | 3 / 3 |
| RF-08 | Posição na Câmara | Backend vigente e prévia C05; homologação pendente | [amendments-insight-charts.tsx](../../app/amendments-insight-charts.tsx) | Definir universo comparável e datas; simulação isolada não altera dado oficial. Benchmark do RF-07 só após esta entrega. | RF-07, RF-16 | RN-02, RN-03 | C05 | 0 / 0 |
| RF-09 | Consulta e filtros de emendas | Refatorar e ampliar | [amendments-advanced-filter-model.ts](../../app/amendments-advanced-filter-model.ts) | OR dentro da dimensão e AND entre dimensões; verificar cards/tabela de nove colunas e paginação. | RF-04 | RN-02, RN-03, RN-05 | C04 | 7 / 14 |
| RF-10 | Card analítico de emenda | Refatorar e ampliar | [amendment-result-card.tsx](../../app/amendment-result-card.tsx) | Cabeçalho, ações, programa, narrativa inline e operações sem repetir/somar fontes alternativas. | RF-09 | RN-01, RN-02, RN-03 | C04 | 2 / 8 |
| RF-11 | Modais de programa, linha do tempo e CNPJ | Refatorar e ampliar | [amendment-timeline-modal.tsx](../../app/amendment-timeline-modal.tsx) | Filtros por trilha, beneficiário exato e abertura sem reprocessar sincronização. | RF-10, RF-15 | RN-01, RN-02, RN-07 | C04 | 0 / 0 |
| RF-12 | Visão unificada da emenda | Refatorar e ampliar | [amendment-dossier-view.tsx](../../app/amendment-dossier-view.tsx) | Consolidar evidências, instrumentos e notas internas com identidade e timestamps. | RF-10, RF-16, RF-17 | RN-01, RN-02, RN-03 | C04 | 4 / 6 |
| RF-13 | Kanban operacional | Criar sobre acompanhamento existente | [amendments-tracking-page.tsx](../../app/amendments-tracking-page.tsx) | Movimento interno concorrente/versionado; nunca transforma etapa de gabinete em pagamento oficial. | RF-12, RF-17 | RN-01, RN-07 | C04 | 0 / 0 |
| RF-14 | Alertas de execução e prazos | [C04-A1 v1 definido](mandato-prime-execution-alerts-contract.md); prévia visual Stitch | [stitch-execution-alerts.tsx](../../firebase-app/stitch-execution-alerts.tsx) | DTO e regras adotados na prévia sintética; implementar projeção autorizada e adaptadores comprovados, validar resolução e leitura remotas. [Limites da prévia](mandato-prime-execution-alerts-design.md). | RF-09, RF-16 | RN-02, RN-06, RN-07 | C04 | 2 / 4 |
| RF-15 | Beneficiários e entidades | [Contrato C04-B1 v1 e prévia Stitch](mandato-prime-beneficiaries-contract.md) | [amendments-beneficiary-profile.tsx](../../app/amendments-beneficiary-profile.tsx) | CNPJ exato, exercício, cobertura e somas atribuíveis por etapa. | RF-09 | RN-02, RN-03, RN-07 | C04 | 1 / 1 |
| RF-16 | Empenhos e ordens bancárias | Refatorar e ampliar | [amendment-document-view.tsx](../../app/amendment-document-view.tsx) | Identidades NE/OB, fonte, exercício e estágio; ordem publicada não comprova crédito. | RF-09 | RN-01, RN-02, RN-03 | C04 | 3 / 8 |
| RF-17 | Registros manuais do gabinete | Refatorar e ampliar | [amendments-tracking-page.tsx](../../app/amendments-tracking-page.tsx) | Autor, revisão, prazo e histórico internos sem sobrescrever evidência oficial. | RF-04, RF-09 | RN-01, RN-07 | C04 | 2 / 7 |
| RF-18 | AI Mandato Coach | Criar específico sobre base de IA | [whatsapp-mandate-data.ts](../../functions/src/whatsapp-mandate-data.ts) | Contexto mínimo autorizado e citações de IDs; recomendações não executam alterações. | RF-07, RF-12, RF-14 | RN-02, RN-07, RN-12 | C09 | 0 / 0 |
| RF-19 | Produção e tramitação legislativa | Refatorar e ampliar | [mandate-content.tsx](../../app/mandate-content.tsx) | Distinguir pesquisa de acompanhamento por autoria/relatoria, comissão, fase e frescor. | RF-04 | RN-02, RN-07 | C06 | 3 / 3 |
| RF-20 | Proposição interna | Criar específico | [legislative-research.ts](../../functions/src/legislative-research.ts) | Minuta versionada e status interno; publicação/protocolo exige evidência própria. | RF-19 | RN-01, RN-07 | C06 | 0 / 0 |
| RF-21 | Monitoramento legislativo por tema | Criar específico sobre monitores existentes | [legislative-research.ts](../../functions/src/legislative-research.ts) | Palavras-chave, baseline, retentativas e alertas deduplicados sem duplicar disparos. | RF-19 | RN-02, RN-07 | C06 | 0 / 0 |
| RF-22 | Diretório e carômetro de lideranças | [Carômetro Stitch TEST adotado](mandato-prime-political-contract.md#apresentação-do-diretório-no-stitch-test); integração pendente | [production-page.tsx](../../app/production-page.tsx) | Filtros por cargo/município/partido e vínculos com eventos/emendas sem romper árvore legada. | RF-04 | RN-07 | C07 | 1 / 12 |
| RF-23 | Cadastro e perfil da liderança | [Cadastro e dossiê C07 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); integração e extensões pendentes | [campaign-types.ts](../../lib/campaign-types.ts) | Dossiê com relações autorizadas, visitas e demandas; contatos privados com acesso por ação. | RF-22 | RN-07, RN-09 | C07 | 4 / 11 |
| RF-24 | Modo recepção | [Projeção mínima e fila no Stitch TEST](mandato-prime-political-stitch-progress.md); integração e gestão ampliada pendentes | [security-model.md](../../docs/security-model.md) | Retornar apenas projeção mínima; negar perfil completo, finanças e exportação; não mapear para admin. | RF-23, RF-04 | RN-07, RN-08 | C02/C07 | 0 / 0 |
| RF-25 | Mapa territorial e eleitos | Refatorar e ampliar | [territory-map-view.tsx](../../app/territory-map-view.tsx) | País/UF/município, execução por etapa e eleitos com data/fonte; resultado eleitoral não prova exercício atual. | RF-09, RF-23 | RN-02, RN-03, RN-07 | C07/C04 | 3 / 5 |
| RF-26 | Eventos e portaria | [Agenda, cadastro e check-in C08 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); integração pendente | [mandate-agenda.tsx](../../app/mandate-agenda.tsx) | Cadastro, inscritos e check-in idempotente por evento; repetir QR não duplica presença. | RF-23 | RN-07, RN-09 | C08 | 3 / 4 |
| RF-27 | Inscrição pública por QR | [Inscrição e consentimentos C08 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); integração pública pendente | [index.ts](../../functions/src/index.ts) | Credencial e origem opacas; aceite por finalidade/canal; inscrição não autoriza comunicação automática. | RF-26 | RN-07, RN-09, RN-10 | C08 | 1 / 1 |
| RF-28 | Acervo de fotos e busca facial | [Acervo v1 sintético no Stitch TEST](mandato-prime-political-stitch-progress.md); Storage, v2 e busca facial pendentes | [storage.rules](../../storage.rules) | Acervo autorizado, metadados e links temporários; busca facial sem fornecedor/decisão não é liberada. | RF-26, RF-04 | RN-07 | C08 | 0 / 0 |
| RF-29 | Comunicação segmentada e pesquisas | [Avisos e pesquisas C08 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); segmentação e transporte pendentes | [C08](mandato-prime-events-contract.md) | Segmento autorizado e consentimento atual por canal antes de cada envio; revogação invalida fila. RF-27 é dependência da captação em eventos, não de toda comunicação legada. | RF-23, RF-27 | RN-07, RN-09, RN-10 | C08 | 0 / 0 |
| RF-30 | Resumo territorial e discurso IA | [Resumo factual C09 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); discurso e integração pendentes | [whatsapp-mandate-data.ts](../../functions/src/whatsapp-mandate-data.ts) | Rascunho com fontes do tenant e recorte territorial; sem inventar entregas ou números. | RF-25, RF-12 | RN-02, RN-07, RN-12 | C09 | 0 / 0 |
| RF-31 | Retrospectiva e relatórios | [Relatórios e exportação inline C09 v1 no Stitch TEST](mandato-prime-political-stitch-progress.md); integração remota pendente | [amendments-pdf-report.ts](../../app/amendments-pdf-report.ts) | Relatórios configuráveis com recorte, cobertura e autorização revalidada na exportação. | RF-07, RF-25, RF-26, RF-19 | RN-01, RN-02, RN-03, RN-07 | C09 | 0 / 0 |

## Ordem sugerida

RF-01 → RF-04 → RF-09 → RF-22 → RF-23 → RF-16 → RF-10 → RF-17 → RF-12 → RF-25 → RF-14 → RF-26 → RF-07 → RF-19 → RF-02 → RF-03 → RF-27 → RF-15 → RF-05 → RF-24 → RF-29 → RF-06 → RF-08 → RF-11 → RF-13 → RF-18 → RF-20 → RF-21 → RF-28 → RF-30 → RF-31.

A ordem é uma fila técnica, não aprovação de telas nem prazo. O login continua sendo a primeira tela; a revisão visual pode interromper a fila de frontend enquanto atividades independentes de backend prosseguem quando autorizadas.

## Contratos por domínio e condição das telas

| Família | Conteúdo / RFs | Situação do contrato | Bloqueador de frontend |
| --- | --- | --- | --- |
| C01 | Entrada e sessão; RF-01 | [v1 definido e implementado localmente](mandato-prime-access-contract.md); integração real pendente | Confirmar ambiente/Callable e fixtures; não retomar automaticamente. |
| C02 | Identidade e governança; RF-02/03/04, perfil RF-06 e acesso RF-24 | [Serviços v1/v2 locais, perfis personalizados e preparação explícita de migração](mandato-prime-governance-contract.md#implementação-local-do-backend-v2), prévia v2 com fixtures | ADR, mapa legado e testes de permissão/migração antes das telas de administração. |
| C03 | Credenciais e saúde de fontes; RF-05 | [Contrato e Callable local com leitura, teste e gravação GraphQL](mandato-prime-integrations-contract.md) | Homologar com fonte oficial e preparar a aprovação visual. SOAP depende de conector próprio. |
| C04 | Emendas/beneficiários/operações/notas; RF-09 a RF-17 | [Módulo Emendas](../modules/amendments.md#navegação-e-alertas) com listagem paginada, totais por etapa, anotações idempotentes, revisão, recibos, histórico e prévia interna do dossiê; [primeira superfície de acompanhamento em prévia](mandato-prime-tracking-design.md) | Adoção dos contratos no frontend, incluindo [Alertas C04-A1 v1](mandato-prime-execution-alerts-contract.md) e [Consulta/Alertas de Programas C04-P1 v1](mandato-prime-programs-contract.md); implementar DTO e projeção de alertas, validar filtros, etapas, fontes e cobertura. |
| C05 | Agregados, faixas, comparativos e dashboard Stitch; RF-07/08 | [Primeira superfície RF-07/08 em prévia](mandato-prime-budget-design.md); [Resumo e extensões v2 para alertas, eixos oficiais SIOP e execução temporal](mandato-prime-budget-contract.md) | Adoção no frontend e homologação real. A curva mensal Mandato depende de conector SIOP SOAP e snapshots; Bancada/Câmara e composição histórica continuam indisponíveis sem snapshots comparáveis. |
| C06 | Legislativo; RF-19/20/21 | [Primeira superfície RF-19 em prévia](mandato-prime-legislative-design.md); [Minutas, monitores agendados e leitura de produção oficial no backend local](mandato-prime-legislative-contract.md) | Relatoria da Câmara sem conector documentado, migração/ativação C02 e homologação real pendentes; superfícies em prévia. |
| C07 | Pessoas/território/recepção/captação; RF-06/22/23/24/25 | [Diretório, visitas/demandas, vínculos, recepção e captação por assessor locais](mandato-prime-political-contract.md) | [Etapas Stitch TEST implementadas e limites](mandato-prime-political-stitch-progress.md); migração/ativação C02, chave/App Check, integração real e homologação. |
| C08 | Eventos/consentimento/acervo/comunicação; RF-26/27/28/29 | [Inscrição, consentimentos, check-in, acervo, avisos e pesquisas operacionais locais](mandato-prime-events-contract.md) | Homologar App Check/Storage, definir transporte/verificação de contato e ampliar pesquisas além do template operacional; busca facial em avaliação; ativação e homologação pendentes; superfícies em prévia. |
| C09 | IA e relatórios; RF-18/30/31 | [Briefing factual, Coach com priorização por IA e relatórios TXT/JSON/PDF com fila locais](mandato-prime-briefs-contract.md) | Narrativas generativas, fontes adicionais, relatórios além dos limites da fila, ativação e homologação pendentes; superfícies em prévia. |

C03 tem leitura local de saúde de fontes e operações GraphQL de teste e gravação. C04 tem tratamento de repetição de anotações, revisão, histórico e prévia interna do dossiê no backend. C05 começou pelo resumo financeiro do recorte autorizado. C06 tem minutas, monitores e produção oficial; C07 tem diretório, relações, recepção e captação locais; C08 tem eventos/acervo, preparação de avisos e pesquisas operacionais; C09 tem resumos factuais e exportação local. Nenhuma família está integralmente aceita por essa implementação de backend. Antes de cada tela, documentar request/response, enums, paginação, erros, grants, estados vazios/parciais, idempotência, revisão, origem e critérios unitários/integração/E2E. Não consumir contrato imaginado. RF pode atravessar famílias sem duplicar sua regra normativa.

## Rastreabilidade das regras de negócio

| RN | Dono / contratos | Critério verificável e situação |
| --- | --- | --- |
| RN-01 | C04/C06/C09 | Campos oficiais imutáveis pela escrita manual; notas/minutas têm namespace e autor próprios. Há separação em Emendas; verificar todos os consumidores. |
| RN-02 | C03/C04/C05/C07/C09 | `null`/ausência/falha distinguem zero conhecido; cobertura/frescor/proveniência em respostas e exportações. Base existente, aceite global pendente. |
| RN-03 | C04/C05/C07 | Dotação, indicação, empenho, liquidação e pagamento separados. Texto original “Pago/Liquidado” não autoriza fundir estágios. Base de saldo (dotação ou indicação) precisa nome e fórmula explícitos por indicador. |
| RN-04 | C05 | Cinco faixas locais com precedência em [C05](mandato-prime-budget-contract.md#cinco-faixas-executivas), uma atribuição por emenda e indicação de pagamento preservada em caso de conflito. Adoção na interface pendente. |
| RN-05 | C04 | OR na dimensão; AND entre dimensões; filtros aplicados, URL e PDF usam o mesmo recorte. Base existente; rodar testes antes de refatorar. |
| RN-06 | C03/C04 | Divergência/CAUC apoiados em evidência; erro da fonte não prova pendência. Catálogo de alertas e cobertura a confirmar. |
| RN-07 | C01/C02 e todos | Gabinete 1:N assessores; isolamento em cada leitura/mutação/job/exportação. C01 local não corrige sozinho as exceções legadas. |
| RN-08 | C02/C07 | União de ações conhecidas por gabinete; recepção com projeção mínima. Política proposta no C02, ainda não ativada. |
| RN-09 | C02/C07/C08 | Origem de QR resolvida no servidor, preservada em cadastro e auditoria; cliente não substitui assessor/evento. Base de captação parcial. |
| RN-10 | C08 | Aceite por finalidade/versão/canal e timestamp; inscrição não equivale a opt-in; revogação impede fila/envio. C08 registra e revalida consentimentos de eventos; transporte real e verificação de contato pendentes. |
| RN-11 | C03 | Validade de certificado quando a fonte o exigir; expiração/falha conserva retrato anterior e estado de erro. Não confundir A1 bancário com autenticação SIOP. |
| RN-12 | C09 | IA só recebe escopo autorizado; números citam IDs e timestamps existentes; sem contexto retorna insuficiência, não inventa entrega. Base parcial, aceite por recurso pendente. |

As regras acima resumem os requisitos para rastreabilidade; comportamento atual continua definido nos módulos canônicos. Decisões financeiras pendentes não alteram cálculos existentes nesta etapa.

## Fluxos completos e portas de entrada

| Fluxo | Requisitos | Ordem de contratos / aceite ponta a ponta |
| --- | --- | --- |
| F-01 Ativação e equipe | RF-02/03/04/05/01/07 | C01 → C02 → C03 → C05; primeiro validar convite/onboarding sem abrir operação; login resolve gabinete único, sem seletor para assessor. Certificado opcional para fontes públicas. |
| F-02 Gargalo orçamentário | RF-07/08/14/09/12/17 | C04 → núcleo C05 → comparação; filtros e recorte preservados entre dashboard, alerta, detalhe e nota. |
| F-03 Consulta analítica | RF-09/10/11/15/16 | C04; mesma seleção em cards/tabela, modais por trilha e fontes sem nova coleta implícita. |
| F-04 Operação de emendas | RF-13/12/15/16/18 | C04 → C09; mover etapa interna não altera financeiro; Coach cita evidências. |
| F-05 Produção legislativa | RF-19/20/21 | C06; minuta interna não se apresenta como proposição protocolada; baseline não dispara histórico. |
| F-06 Visita municipal | RF-25/23/09/30 | C04 + C07 → C09; território/fonte/data mantidos nos links e discurso. |
| F-07 Evento completo | RF-26/27/28/31 | C07 → C08 → C09; inscrição, consentimento e check-in têm identidades e idempotência próprias; acervo sem busca facial até decisão. |
| F-08 Campo e recepção | RF-06/23/22/24/29 | C02 + C07 → C08; QR atribui origem, recepção não acessa dossiê privado e disparo revalida consentimento. |

## Plano de refatoração visual e testes

A regra operacional de avanço contínuo e disponibilidade de contrato está em [AGENTS.md — Avanço do frontend por etapa](../../AGENTS.md#avanço-do-frontend-por-etapa). Ela se aplica cumulativamente a telas novas e refatoradas.

Todos os 31 RFs, inclusive onde há base funcional, usam o mesmo design system: tokens semânticos, dois temas, luz no canto superior direito, átomos → moléculas → organismos → templates → telas. Referência de apresentação: [Stitch](../references/stitch/README.md); protótipos não são contratos de dados. Manter os componentes React existentes úteis; não impor estrutura de pastas por abstração sem ganho de reutilização.

Fila inicial de telas: login C01; depois escolha pela fila técnica, dependências realmente atendidas e disponibilidade dos contratos. Login não autoriza construir equipe ou dashboard antes de seu contrato. Para cada tela registrar: RF/RN, contrato/versão, tratamento da existente, componentes/tokens utilizados, verificações executadas e estado de validação/limitações. A autorização de avanço contínuo não equivale a aceite visual individual.

Backend verifica domínio/autorização e testes negativos entre tenants. Frontend verifica contrato, interação, estados, temas e acessibilidade. E2E controlado exercita estados previsíveis; E2E com backend isolado prova o fluxo integrado naquele ambiente. Nenhum screenshot substitui teste de segurança; o avanço contínuo segue o contrato disponível e as verificações da etapa atual. Fonte canônica de execução: [Testes](../testing.md).

## Pendências que não devem virar implementação implícita

- RF-05: confirmar exigência/interface A1 na fonte SIOP; a base atual usa CPF/senha ou token.
- RF-07/08: definir população de comparação, períodos e bases dos indicadores comparativos; manter liquidação e pagamento separados.
- RF-04/24: aprovar política C02 e migração por módulo antes de habilitar perfis; projeção de recepção não usa dossiê comum.
- RF-28: busca facial em avaliação, sem fornecedor/contrato ou ativação presumida.
- RF-29: escolher canais/provedor quando necessário; templates e consentimento existentes não provam aderência à nova segmentação.
- Conta convidada sem identidade Firebase: definir criação/verificação/aceite antes da respectiva tela; usuário existente continua no C01.

## Estado desta entrega

O Console Superadmin do C02 passou para design com fixtures a partir dos serviços validados localmente. O C03 tem contrato local de saúde das fontes, teste e gravação de credenciais GraphQL em Callable desativada por padrão. O C04 tem idempotência de anotações, revisão e histórico transacional do acompanhamento no backend. O ADR 020, a ativação do C02 e a integração de produção seguem pendentes.

## Fechamento da validação local de 2026-12-04

Captação por assessor RF-06 e pesquisas operacionais RF-29 possuem código local e testes negativos, conforme C07/C08. Os comandos padrão passaram a incluir as integrações aditivas; resultados e limites estão no [registro de validações](../validation-log.md#2026-12-04--captação-c07-pesquisas-c08-e-regressão-conjunta).

A entrega local não encerra os 31 RFs. Migração/ativação da governança, funcionalidades ainda explicitamente não implementadas nos contratos, decisões de fontes/transportes/identidade/retenção, homologação remota e aceite das telas permanecem pendentes. Contrato implementado não constitui aprovação visual, migração ou implantação. O trabalho de backend não liberou a próxima tela automaticamente.

As [superfícies C06–C09](mandato-prime-workspace-design.md) adotam as capacidades v1 disponíveis com fixtures. Integração real, capacidades expressamente excluídas e aceite integral de RFs permanecem separados do avanço visual contínuo.

A convergência local dos consumidores C03–C09 à v2 está implementada com revalidação de perfis personalizados e bloqueio de caminhos legados sem equivalência; ver [escopo C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Permanecem pendentes o inventário integral das entradas legadas, ciclo de identidade v2, aplicação de migração e homologação/ativação. Essa entrega não encerra os RFs nem constitui integração real do frontend.

O [dossiê de preparação local do backend](mandato-prime-backend-readiness.md) consolida o ciclo de membros, primeiro gestor/onboarding, protocolo de corte/rollback emulado e barreiras legadas. Ele substitui a pendência de implementação local desses serviços; não encerra homologação remota, aceite visual ou capacidades expressamente excluídas dos contratos.
