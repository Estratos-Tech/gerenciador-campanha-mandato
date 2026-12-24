# Referências visuais do Stitch

Fluxo canônico em [DESIGN.md](../../../DESIGN.md). Origem no [projeto Stitch DESIGN_V2](https://stitch.google.com/projects/8312957410390299811).

## Guarda-Chuva Parlamentar (C12)

As doze telas C12 foram regeneradas em 20/12/2026 pela IA do Stitch dentro do [projeto original DESIGN_V2](https://stitch.google.com/projects/8312957410390299811), com o App Shell e o design system presentes no canvas. Após a falha de pré-condição do MCP na geração, a IA foi acionada pelo editor do próprio projeto. As exportações HTML obtidas pelo MCP substituem a entrega visual anterior e usam dados fictícios:

- Gabinetes [claro](guarda-chuva/gabinetes-claro.html), [escuro](guarda-chuva/gabinetes-escuro.html), [mobile claro](guarda-chuva/mobile-claro.html) e [mobile escuro](guarda-chuva/mobile-escuro.html).
- [Convite](guarda-chuva/convite.html), [convites e estados](guarda-chuva/convites.html), [aceite público](guarda-chuva/aceite.html).
- [Cobranças](guarda-chuva/cobrancas.html), [alterar responsável](guarda-chuva/alterar-responsavel.html), [desvincular](guarda-chuva/desvincular.html).
- [Troca de plano Superadmin](guarda-chuva/troca-plano.html), [contexto de membro](guarda-chuva/contexto-membro.html).

Origem da revisão C12 de 20/12/2026, incluindo a alteração de nomenclatura para “Gabinete administrador”. Os IDs abaixo pertencem ao projeto `8312957410390299811`. As quatro variantes do painel, as telas de gestão e os diálogos integram o fluxo `/guarda-chuva`, incluindo o contexto delegado. O convite público corresponde a `/ativar-guarda-chuva` e a troca de plano ao console Superadmin.

| Variante exportada | ID da tela Stitch |
| --- | --- |
| `gabinetes-claro.html` | `node_12919195117238058760` |
| `gabinetes-escuro.html` | `node_6881076290077475035` |
| `mobile-claro.html` | `node_967885591195409522` |
| `mobile-escuro.html` | `node_6247247243480101712` |
| `convites.html` | `node_13891788898462946694` |
| `cobrancas.html` | `node_12250985368160669111` |
| `convite.html` | `node_9631825344913997572` |
| `aceite.html` | `node_5896653394403065806` |
| `alterar-responsavel.html` | `node_2585338730908837703` |
| `desvincular.html` | `node_10863681145900264307` |
| `troca-plano.html` | `node_14224446504346960333` |
| `contexto-membro.html` | `node_9255040847698490121` |

O pacote local `C12-stitch-original-2026-12-20.zip` reúne as doze exportações. A interface React TEST reutiliza componentes Stitch e a estrutura dos HTMLs. Consulte o [contrato C12](../../specs/mandato-prime-umbrella-contract.md) para a autoridade e as limitações de integração.

## Template do relatório orçamentário

O template HTML formal usado como referência de composição do PDF unificado de Dashboard e Emendas está em [`frontend/public/templates/relatorio-orcamentario.html`](../../../frontend/public/templates/relatorio-orcamentario.html). Ele materializa o cabeçalho institucional, metadados, resumo, cartões, áreas de gráficos e tabela em A4, usando a paleta e a hierarquia tipográfica do App Shell. O PDF é montado no cliente a partir do retrato autorizado e só fica disponível com `orcamento.relatorios.export`; filtros e seções são escolhidos no diálogo da tela.

## Atuação Política — Diretório, Cadastro e Perfil

As três telas abaixo pertencem ao projeto Stitch `8312957410390299811` e são a referência visual canônica da área de lideranças. As exportações autenticadas usadas na transposição ficam em `screens/` no pacote de trabalho do Stitch; contratos, permissões e dados continuam sendo definidos pelo código ativo.

| Tela | ID Stitch | Arquivo local de referência |
| --- | --- | --- |
| Diretório & Carômetro de Lideranças — Mandato Prime | `node_5388399425691334924` | `screens/diretorio-liderancas/DiretorioLiderancas.html` |
| Cadastro de Nova Liderança — Mandato Prime | `node_3564075972315823233` | `screens/cadastro-lideranca/CadastroLideranca.html` |
| Perfil da Liderança (Feed & Dossiê) — Mandato Prime | `node_12493412301526244316` | [PerfilLideranca.html](perfil-lideranca/PerfilLideranca.html) — revisão de 10/12/2026, com `tailwind.config.js` incorporado pelo processo de exportação local em 21/12/2026 |

As telas foram comparadas estruturalmente com as rotas React `/diretorio-liderancas`, `/cadastro-lideranca` e `/liderancas/:id`. Métricas, fotos, organização, temas, origem, assessor e exportação de dossiê sem contrato autorizado permanecem como estados explícitos de indisponibilidade, sem dados fictícios.

Em 21/12/2026, a variante [Perfil com seleção de propostas](perfil-lideranca/PerfilPropostas.html) (`node_5894983795015826366`, projeto acima) substituiu o vínculo de emendas no perfil `/liderancas/:id`. O HTML do Canvas inclui a configuração Tailwind do projeto incorporada localmente. Dados de exemplo não são registros do gabinete.

Em 21/12/2026, a variante [Perfil com detalhe da proposta](perfil-lideranca/PerfilPropostaDetalhe.html) (`node_17088479742164727721`, projeto `8312957410390299811`) definiu o link da emenda e o modal de nove campos. A aplicação centraliza o diálogo na janela e permite rolagem interna em telas pequenas. O cenário AP03 com `AP03_CAPTURE=1` captura a exportação e a implementação em 1280 e 390 px nos temas claro e escuro.

Em 21/12/2026, o perfil passou a usar as variantes [Relacionamento e atendimento desktop](perfil-lideranca/PerfilRelacionamento.html) (`node_17828139827591902304`) e [Relacionamento móvel](perfil-lideranca/PerfilRelacionamentoMobile.html) (`node_4745489669240348498`) do projeto `8312957410390299811`. O cenário AP03 com `AP03_CAPTURE=1` compara o perfil em 1440 e 390 px, claro e escuro. O menu respeita os destinos autorizados e o modal preserva as situações do contrato C07. A versão móvel recolhe o menu lateral e mantém o AI Coach no menu para evitar sobreposição.

Em 21/12/2026, a variante [Proposta desvinculada](perfil-lideranca/PerfilDesvinculada.html) (`node_10250565641546662526`, projeto `8312957410390299811`) passou a orientar o card compartilhado pelo Feed e pelas listas de propostas. O estado desvinculado mantém a consulta à emenda, os detalhes e as versões.

### Atuação Política · 21/12/2026

Exportações do projeto original DESIGN_V2 `8312957410390299811`, com configuração Tailwind incorporada. Os exemplos dos HTMLs são sintéticos.

| Rota | Variante | Nó |
| --- | --- | --- |
| `/liderancas/:id` | [Histórico da recepção](perfil-lideranca/PerfilRecepcao.html) | `node_7422717147805820362` |
| `/eventos/acervo?event=<id>` | [Acervo por evento](acervo-fotos/AcervoPorEvento.html) | `node_3268316154629439449` |
| `/eventos/portaria?event=<id>` | [Portaria nominal](portaria-checkin/PortariaNominal.html) | `node_11628137919048215566` |

| `/liderancas` | [Diretório móvel](diretorio-liderancas/DiretorioMobile.html) | `node_4018907424191186220` |
| `/liderancas/nova` | [Cadastro móvel](cadastro-lideranca/CadastroMobile.html) | `node_11909078000159137952` |
| `/liderancas` | [Diretório operacional](diretorio-liderancas/DiretorioOperacional.html) | `node_53257262096405679` |
| `/liderancas/nova` | [Cadastro operacional](cadastro-lideranca/CadastroOperacional.html) | `node_12548123919122226707` |
| `/cartao-qr-assessor` | [QR assessor](ap04-assessor/node_8375278117418186670.html) e [móvel](ap04-assessor/node_15078177065394629276.html) | `node_8375278117418186670`, `node_15078177065394629276` |
| `/captacao/:token` | [Formulário público](ap04-publico/node_2233385149263966039.html) e [móvel](ap04-publico/node_6159654555845167373.html) | `node_2233385149263966039`, `node_6159654555845167373` |
| `/recepcao` | [Recepção](ap05-recepcao/node_15735017392814686250.html) e [móvel](ap05-recepcao/node_11380200464574666711.html) | `node_15735017392814686250`, `node_11380200464574666711` |
| `/agenda` | [Agenda Oficial](ap06-agenda/node_5368243500004285711.html) e [móvel](ap06-agenda/node_217844261278992460.html) | `node_5368243500004285711`, `node_217844261278992460` |
| `/eventos` | [Agenda de eventos](ap07-ap10/ap07-agenda.html) | `node_17884679137803253220` |
| `/cadastro-evento` | [Cadastro de evento](ap07-ap10/ap08-cadastro-evento.html) | `node_4549147911275553059` |
| `/eventos/detalhe?event=<id>` | [Detalhe](ap07-ap10/ap09-detalhe-evento.html) e [inscrição pública](ap07-ap10/ap09-inscricao-publica.html) | `node_16126106444040768976`, `node_6905440013746692660` |
| `/eventos/detalhe?event=<id>` | [Detalhe V2 — QR de inscrição e relatório pós-evento](ap07-ap10/ap09-detalhe-evento-v2.html) | `node_9516471531242648807` (substitui o detalhe AP09 anterior; exportado em 21/12/2026) |
| `/anotacoes-evento?event=<id>` | [Ata privada](ap07-ap10/ap10-ata.html) | `node_4630648147485979991` |

### AP04 e Diretório · aceite da captação e métricas

Variantes geradas no editor do projeto original DESIGN_V2 `8312957410390299811` em 21/12/2026, preservando as anteriores; HTMLs exportados pelo MCP. Conteúdo sintético.

| Rota | Variante | Nó |
| --- | --- | --- |
| `/cartao-qr-assessor` | [Captação V2 desktop](ap04-assessor/node_15677740455230925546.html) e [mobile](ap04-assessor/node_10805232003890498138.html) | `node_15677740455230925546`, `node_10805232003890498138` |
| `/captacao/:token` | [Formulário V2 desktop](ap04-publico/node_7215001888677663747.html) e [mobile](ap04-publico/node_1946060687986528242.html) | `node_7215001888677663747`, `node_1946060687986528242` |
| `/liderancas` | [Diretório V2 e diálogo de aceite](diretorio-liderancas/node_17637659125050643779.html) | `node_17637659125050643779` |

Validação local em 21/12/2026: `INTAKE_CAPTURE=1 npm --prefix frontend run test:e2e -- intake-acceptance.spec.ts --workers=1 --output=/tmp/mandato-intake-aceite-visual-v2` produziu 12 pares de capturas (1440×900 e 390×844, claro e escuro) para formulário, painel privado e diálogo. Os fluxos passaram e não apresentaram transbordamento horizontal; a conferência visual usou o conteúdo sintético das exportações e fixtures. Permanecem diferenças de densidade e conteúdo decorrentes do shell autorizado, da projeção mínima de capturas e da revisão legada. O conjunto comprova os estados e a adaptação responsiva, com fidelidade visual integral ainda sujeita a revisão.
