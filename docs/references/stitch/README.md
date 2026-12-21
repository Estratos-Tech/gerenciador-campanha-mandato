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
