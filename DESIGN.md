# Mandato Prime — fluxo de design e implementação

Este documento define o processo obrigatório para criar, alterar e transpor interfaces do Mandato Prime. A decisão está registrada no [ADR 070](docs/adr/ADR-070-stitch-fonte-visual.md).

## Fonte única de verdade visual

O [projeto original DESIGN_V2 do Stitch](https://stitch.google.com/projects/8312957410390299811) é a autoridade exclusiva sobre a apresentação do Mandato Prime, incluindo seu App Shell, componentes, tokens, tipografia, cores, ícones, dimensões, superfícies, espaçamentos, estados visuais, temas, movimento e responsividade. O design system e a composição das telas devem ser mantidos nesse projeto.

O repositório Git é a autoridade sobre código executável, arquitetura, contratos, regras de negócio, segurança, acessibilidade e testes. As [exportações versionadas do Stitch](docs/references/stitch/README.md) são a cópia rastreável da referência visual usada na implementação. Os componentes e tokens do código materializam essa referência, inclusive durante trabalho offline.

A identidade Maré, o Console anterior, templates e protótipos legados permanecem como histórico e dependências de consumidores ainda não migrados. Novas telas e alterações visuais seguem exclusivamente o Stitch. Preserve os consumidores existentes e as regras operacionais durante sua migração.

## Fluxo obrigatório de entrega

| Etapa | Trabalho obrigatório | Condição para avançar |
| --- | --- | --- |
| Preparação | Identificar rota, RFs, contrato versionado, permissões, estados, design system e telas de referência no projeto original. | Contrato revisado, escopo e referência visual identificados. |
| 01 · Stitch | Para cada tela nova ou mudança de apresentação, usar a IA do Stitch pelo plugin/MCP no projeto original. Fornecer a tela base, App Shell, catálogo, referências de estados e requisitos de domínio. Conferir as variantes necessárias. | Tela ou variante efetivamente criada/alterada no projeto original e exportação disponível, com identificação rastreável. |
| INT · Codex | Extrair o ZIP ou baixar os HTMLs diretamente do projeto original, registrar a versão e comparar o pacote com os componentes e código existentes. Transpor a interface com os componentes compartilhados e dados representativos. | Correspondência visual demonstrada entre a exportação e a rota renderizada, conforme os critérios abaixo. |
| 02 · Engenharia | Conectar o cliente normal do contrato, autenticação, permissões, dados, estados, erros e mutações. Executar testes e repetir a conferência visual com dados autorizados ou fixtures fiéis. | Critérios funcionais e visuais verificados, resultados registrados e limitações identificadas. |

O avanço é contínuo dentro do escopo autorizado, conforme [AGENTS.md](AGENTS.md). A apresentação para revisão e registro de evidências é obrigatória. Aceite humano e autorização para publicação, commit ou push continuam distintos das verificações técnicas.

### Restrições de geração e mudanças

- Procure primeiro o projeto original no MCP Stitch, consulte seu design system e suas telas existentes. Se o MCP falhar, tente recuperação pelo editor do mesmo projeto. Uma exportação fornecida pelo usuário e rastreável ao projeto original também pode ser usada. Se nenhuma via funcionar, registre o impedimento da etapa visual e avance o trabalho independente autorizado.
- Uma descrição, um HTML criado manualmente, uma prévia React, uma imagem gerada externamente ou um projeto separado não constituem a entrega Stitch. Não iniciar a transposição de uma tela nova ou alterada sem sua exportação de origem.
- Mudanças de identidade visual, layout, componentes ou conteúdo de apresentação devem ser resolvidas primeiro no Stitch e depois refletidas no código. Correções de fidelidade do código à exportação existente reutilizam essa exportação. Alterações puramente funcionais sem efeito na apresentação preservam a referência atual e podem seguir diretamente para engenharia.
- Caso a referência apresente uma lacuna de acessibilidade, responsividade ou um estado requerido pelo contrato, preparar a respectiva correção/variante no projeto original antes de concluir a transposição. As regras funcionais e de segurança do repositório prevalecem em qualquer conflito de comportamento.
- Reutilize os tokens semânticos, átomos, moléculas, organismos e templates existentes. A biblioteca de implementação fica em `frontend/src/design-system/` e nos componentes compartilhados do frontend compatíveis com o Stitch. Introduza variantes e tokens novos somente quando respaldados pela referência original, centralizando a definição.
- Reutilize o shell compartilhado quando a tela pertencer a ele. Preserve a Top Bar, Side Menu, barra contextual, background, superfícies, densidade, marca, fontes e medidas da referência. O código adiciona apenas os comportamentos e controles necessários ao contrato, com a aparência definida no Stitch. Telas públicas e fora do shell seguem suas referências específicas.

## Exportação e rastreabilidade

Antes de integrar, registre no [índice de referências Stitch](docs/references/stitch/README.md) a origem do material: projeto, IDs ou links das telas e variantes, rota, data/revisão da exportação e caminhos locais. Preserve HTML/CSS/assets disponíveis, o design system de origem e as referências de estados necessárias. Ao atualizar uma tela, compare a exportação anterior com a nova e registre a substituição. Use dados sintéticos nos arquivos de referência e capturas de validação.

As exportações usadas na entrega precisam ser acessíveis no repositório, com o pacote ZIP ou os arquivos individuais quando baixados por MCP. Divergências entre a exportação versionada e a tela revisada no projeto original exigem atualização da referência antes de proclamar fidelidade. Uma indisponibilidade do Stitch durante a execução não autoriza criar um design alternativo. É possível corrigir o código de acordo com uma exportação já válida.

## Validação visual obrigatória

Antes de declarar uma tela integrada, renderize a referência original e a implementação pela entrada normal da rota ou em prévia identificada. Compare-as nas mesmas dimensões, tema, conteúdo representativo e estado. Verifique desktop e mobile nos temas claro e escuro quando suportados. Para telas que só possuem um tema por decisão explícita do design, registre a variante aplicável.

| Verificação | Critério |
| --- | --- |
| Shell e navegação | Barra superior, lateral, background, barra contextual, posição e estados correspondem à referência. |
| Fundações | Fontes, escala, tokens de cor, iconografia, grid, espaçamentos, raios, bordas, sombras e superfícies correspondem à referência. |
| Conteúdo e componentes | Hierarquia, ordem, densidade, dimensões, alinhamentos, textos, controles, cards, tabelas, modais e ações correspondem à variante exportada. |
| Estados | Compare os estados relevantes ao contrato, incluindo carregamento, vazio, erro, indisponível, seleção, foco e permissões. |
| Responsividade | Conferir dimensões iguais às referências desktop e mobile quando disponíveis, pontos de quebra e ausência de transbordamento indevido. |
| Interação e acessibilidade | Conferir teclado, foco, contraste, leitura assistiva, modais e redução de movimento. |

Guarde capturas comparáveis da referência e do código e registre o resultado de cada verificação (aprovada tecnicamente, divergente ou não executada), rota, dimensões, tema e estado. A comparação lado a lado e a inspeção de medidas/tokens são obrigatórias. Use comparação automatizada de screenshots quando a infraestrutura disponível comportar capturas estáveis. Não deduza fidelidade pela semelhança de um único tema, por um build bem-sucedido ou por testes funcionais.

Corrija divergências no código quando a exportação define o resultado. Se a necessidade exige um desenho diferente, atualize o Stitch, exporte novamente e repita a comparação. Uma divergência ainda aberta impede declarar a etapa de fidelidade concluída. Registre a evidência e continue as partes autorizadas que não dependam da divergência.

## Requisitos funcionais e acessibilidade

Os contratos e o [modelo de segurança](docs/security-model.md) definem a autoridade, as condições de execução e os rótulos que expressam os estados do domínio. A organização do menu e a resolução de rotas observam [Navegação por módulos](docs/frontend-navigation.md). Proteger acesso, dados, integrações e mutações independentemente do que a referência visual apresenta.

- Carregamento, erros, vazio, autorização e dados parciais possuem estados distintos. Utilize o componente de carregamento e as variantes Stitch compartilhadas.
- Prefira controles acessíveis, nomes explícitos, ordem de foco, contraste adequado, zoom e alternativas a gestos. Respeite `prefers-reduced-motion`.
- Preserve foco e estado dos controles, evite perda de dados durante animações e permita rolagem interna de diálogos quando necessário. O aspecto e o movimento dos diálogos seguem a referência Stitch.

## Cores semânticas nos textos

Os tokens de estado e suas variantes são definidos pelo Stitch. O significado operacional é definido pelo contrato. Cada estado precisa de rótulo legível além da cor, com contraste suficiente. Nunca atribua confirmação financeira pelo sinal, magnitude ou posição em ranking. Diferencie publicação, liquidação, pagamento, crédito em conta, indisponibilidade e simulação de acordo com o contrato.

## Modais

O comportamento acessível de modais inclui foco inicial, contenção e restauração de foco, fechamento permitido, conteúdo preservado durante a saída e rolagem em telas pequenas. Preserve validações, confirmações e recuperação de operações previstas no contrato. A apresentação visual, origem espacial, dimensões e animação seguem a variante Stitch correspondente.
