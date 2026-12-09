# C04-P1 v1 — Consulta e alertas de programas

> O modelo e a fixture Stitch citados abaixo ainda não estão versionados nesta revisão. As verificações registradas dizem respeito à prévia local.

## Escopo revisado

Contrato de apresentação das operações existentes de Programas em [amendments.ts](../../functions/src/amendments.ts) e dos tipos de [transfer-programs.ts](../../functions/src/transfer-programs.ts). Abrange duas telas no shell TEST: `/budget/programas` e `/budget/alertas-programas`, ambas subordinadas ao destino C02 `budget.programs` e à permissão `orcamento.emendas.read`. O backend conserva sua própria autorização de sessão, tenant, UF e identidade, inclusive antes da resposta. Parâmetros de URL não concedem acesso. Não cria nova arquitetura nem muda as operações atuais.

Referências visuais fornecidas: [Alertas de Programas](../references/stitch/programas/alertas.html) e [Consulta de Programas](../references/stitch/programas/consulta.html). Cabeçalho, superfícies, cards, filtros, tabela e modal usam a biblioteca Stitch. Os dados do protótipo não comprovam disponibilidade de conectores, valores ou aptidão municipal.

## Operações existentes

| Ação da Callable de Emendas | Entrada | Resposta utilizada |
| --- | --- | --- |
| `programs` | `tenantId`, `filter:{year,page,geographicScope:'own'|'selected'|'all',states?,...}`; ano 2009 até atual+1; página 1–10000; selected exige UFs válidas | `rows`, `page`, `total`, `hasMore`, `checkedAt`, `facets`, `coverage`, `sourceUrl`, `uf`, `geographicScope`, `scopeLabel`; páginas remotas de 20 |
| `programAlerts` | `tenantId`, `periodStart?`, `periodEnd?` em YYYY-MM-DD, início ≤ fim | `programsUf`, `programs`, `programNotifications`; baseline do exercício corrente e UF do tenant, até 500 notificações lidas pelo backend |
| `programDetails` | `tenantId`, `sourceId`, `code`, `notificationId?` | Identificação, descrição, observações, critérios, órgão, ação orçamentária, instrumentos, elegibilidade publicada, UF, janelas, subtipo e links oficiais |
| `markNotificationRead` | `tenantId`, `kind:'programs'`, ID do evento | `{version:1,kind,id,read:true}`; leitura individual idempotente |

As leituras de detalhes só aceitam programa presente na baseline atual ou na notificação autorizada. `programAlerts` pode estabelecer/atualizar a baseline pelo fluxo existente; a prévia sintética não realiza essa chamada. Não prometer que abrir a tela integrada é uma leitura sem efeitos de coleta. O catálogo interativo e a baseline monitorada são escopos diferentes. O período filtra sobreposição da janela, sem limitar o monitor.

## DTO, filtros e semântica

A unidade é programa + tipo de janela. `id`, `sourceId`, `code`, `year`, nome, órgão, instrumento, `eligibilities`, UF, qualificação, `rps`, `rpEvidence`, vínculos `explicit|candidate`, `windowKind`, datas, situação, prazo e link conservam os tipos existentes. Tipos de janela: voluntária, emenda, beneficiário específico e não informada. RP ausente, inferido e ambíguo são apresentados explicitamente. Candidato não vira vínculo confirmado e não autoriza escrita ou recebimento financeiro.

No servidor, `filter` admite `search`, `statuses`/`status`, `rps`/`rp`, `instruments`/`instrument`, `eligibilities`/`eligibility`, `ministries` e `states`. Janela e leitura são filtros de apresentação sobre os registros carregados; não há suporte remoto implícito para eles. Filtros de texto, RP, órgão, modalidade, situação, janela e leitura se cruzam por AND; RP múltiplo corresponde a qualquer código publicado/inferido do registro. Opções vêm dos registros/facetas, sem excluir RPs válidos como RP2. Na prévia, filtros e paginação são locais sobre o retrato carregado; resultados e exportação indicam esse alcance. Em integração com `programs`, paginação remota e facetas do servidor devem ser preservadas, sem apresentar uma página como catálogo completo. Ordenação da consulta: publicação oficial decrescente, sem data ao final; empates seguem situação, fim da janela e nome, como na consulta existente. Alertas: `createdAt` decrescente. Baseline aparece separada e não conta como notificação nova.

O exercício do shell filtra a Consulta. Alertas monitoram apenas o exercício corrente: outros exercícios mostram indisponibilidade histórica, sem reutilizar baseline corrente ou inventar lista vazia confirmada. A prévia fixa o relógio em 07/12/2026 e exibe essa condição. Consulta com data ausente não estima prazo; não reclassifica a situação oficial por aparência do texto.

Indicadores contam programas distintos e janelas abertas do retrato filtrado, identificando a diferença. Prazo crítico é janela aberta com 0 a 7 dias restantes, nunca prazo desconhecido ou encerrado. O DTO atual não informa teto global disponível, parcela reservada ao tenant, municípios aptos, análise CAUC ou aderência percentual. Esses campos ficam “Indisponível”; não derivar somas de vínculos de emendas nem repetir números do mockup como evidência real. Fontes do catálogo são Transferegov e os vínculos explicitamente retornados; FNS/FNDE não recebem selo de integração ativa pelo nome do programa.

## Detalhes, leitura e ações

Modal acessível com título, foco contido, Escape, retorno ao acionador, carregamento e erro recuperável. Requisição de detalhe usa sourceId+code e notificationId quando houver; rejeita resposta de outro programa/ano e ignora retorno após troca de escopo/fechamento. Ausência de descrição, valor, elegibilidade ou janela aparece como não informada. Elegibilidade é natureza jurídica publicada, sem afirmar aptidão final.

Abrir detalhes não marca leitura. O botão explícito marca somente o evento para o usuário atual, conforme [ADR 017](../adr/ADR-017-leitura-individual-de-alertas.md). Baseline não tem recibo de notificação. O estado da simulação é isolado por usuário e gabinete e se perde ao remontar a página. Nenhum evento é enviado por e-mail/WhatsApp na prévia.

A exportação CSV contém o recorte local carregado, com identificação sintética, RP/evidência, órgão, modalidade, janela, prazo e situação. Campos de texto são escapados contra fórmulas de planilha. “Regras de Alerta” explica o comportamento vigente de baseline e entregas do [ADR 018](../adr/ADR-018-preferencias-e-entregas-de-alertas.md); switches de disparo, aviso a prefeitos e “Notificar municípios aptos” permanecem desabilitados. Não há comando para “Vincular emenda” no contrato: mostrar somente vínculos recebidos, sem simular gravação. Widget de Coach não implica integração disponível.

## Estados e falhas

Carregamento inicial centralizado, resultado, vazio no retrato, histórico de alertas indisponível, fonte parcial, fonte indisponível, resposta incompatível, detalhe indisponível e acesso negado. Fonte parcial/vazia não comprova ausência de programas ou pendências. Falha de detalhe não remove a lista; falha da lista mostra nova tentativa. Troca de usuário, tenant ou exercício limpa dados anteriores e invalida consultas pendentes. `permission-denied`/`unauthenticated` removem dados privados; `invalid-argument` orienta corrigir filtros; demais falhas não viram sucesso ou zero. Sem backend autorizado, usar fixture explicitamente sintética.

## Adoção

`ProgramSnapshot` é um envelope interno do adaptador de apresentação (`year,monitorYear,uf,checkedAt,partial,programs,programNotifications`), e não um novo retorno da Callable. Um adaptador remoto futuro deverá compor as respostas das ações existentes sem inventar timestamps ou cobertura ausentes; até isso ser implementado, a fonte é somente sintética.

`lib/stitch-programs.ts`, `tests/fixtures/stitch-programs.ts` e [duas telas](../../firebase-app/stitch-programs.tsx) adotam os campos acima. Integração real, conectores adicionais e ações de comunicação/aptidão continuam pendentes. A referência funcional canônica de coleta, RP e prazos permanece no [Módulo Emendas](../modules/amendments.md#programas-chamamentos-e-prazos-do-transferegov).


## Verificação local em 2026-12-07

Executados com sucesso: `node --test tests/stitch-programs.test.mjs`, checagem TypeScript dos três módulos novos, lint direcionado, build Stitch em modo TEST e `npm run check:docs`. O build conserva aviso de chunks grandes. Os testes verificam filtros, RP inferido/ambíguo, distinção programa/janela, ausência de datas, escopo de detalhes e exercício, leitura individual idempotente, rejeição de ator ausente e exportação sem fórmulas executáveis.

No navegador local foram conferidas as duas entradas de menu, temas claro/escuro, busca, CSV baixado com identificação sintética, detalhes sob demanda, Escape e devolução de foco ao acionador, leitura explícita sem marcação ao abrir modal, baseline separada, mudança de exercício, histórico indisponível, falha de detalhe recuperável, fonte parcial, acesso negado e viewport móvel de 390 px sem overflow horizontal da página. A tabela conserva rolagem interna. Filtros adicionais de Alertas ficam em painel expansível para conservar a barra compacta do HTML fornecido. Integração remota, envio de mensagens e aptidão municipal não foram verificados nem habilitados.
