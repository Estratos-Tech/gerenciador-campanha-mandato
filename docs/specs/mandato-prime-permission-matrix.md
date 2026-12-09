# Mandato Prime — matriz enxuta de permissões

## Objetivo e escopo

Esta matriz organiza a autorização de gabinete em quatro módulos para criação de planos e perfis. Ela resume o catálogo C02 v2 sem alterar seus IDs. Os IDs continuam sendo a unidade de autorização do servidor e dos contratos; os nomes dos módulos e os perfis sugeridos são apenas uma apresentação mais simples.

O Mandato Prime usa perfis customizáveis: um membro pode receber vários perfis; a permissão efetiva é a união das ações reconhecidas desses perfis, limitada pelo plano vigente e pelo escopo do recurso. A navegação é uma projeção dessa autorização, não uma concessão. Callables revalidam cada ação. Consulte [C02 v2](mandato-prime-governance-contract.md#c02-v2--perfis-personalizados-e-navegação), [C10](mandato-prime-platform-billing-contract.md) e o [modelo de segurança](../security-model.md).

Esta matriz trata das permissões de **gabinete Mandato**. O modo Campanha ainda usa papéis/escopos legados (`admin`, `leader` e `territory_agenda`), sem a mesma matriz granular. `platform_admin` pertence à plataforma, fica fora dos planos e não deve ser concedido por perfis de gabinete.

## Matriz por módulo

| Módulo | Consultar | Gerenciar / executar | Observação de escopo |
| --- | --- | --- | --- |
| **Gestão de Gabinete** | `gabinete.equipe.read`; `gabinete.perfis.read`; `gabinete.integracoes.read`; `gabinete.perfil.self.read`; `gabinete.onboarding.read` | `gabinete.equipe.invite`, `.update`, `.deactivate`; `gabinete.perfis.create`, `.update`, `.archive`, `.assign`; `gabinete.integracoes.manage`; `gabinete.perfil.self.update`; `gabinete.onboarding.update`, `.complete` | Administração de membros, perfis, integrações e onboarding tem ações separadas. Atribuir perfil não permite conceder ações fora da autoridade do ator ou do teto do plano. |
| **Legislativo** | `legislativo.proposicoes.read` | `legislativo.minutas.write`; `legislativo.monitores.manage` | A leitura de produção oficial não equivale a editar minutas. Monitores hoje não têm grant de leitura separado. |
| **Orçamento** | `orcamento.emendas.read` | `orcamento.registros.write`; `orcamento.relatorios.export` | A leitura abre as páginas de emendas e serve de base para o Coach. Exportar é uma capacidade separada. |
| **Atuação Política** | `politica.liderancas.read`; `politica.territorio.read`; `politica.eventos.read`; `politica.recepcao.read`; `politica.segmentos.read`; `politica.estrategias.read` | `politica.liderancas.write`; `politica.eventos.write`; `politica.atendimentos.create`; `politica.comunicacao.send`; `politica.estrategias.write`; `politica.estrategias.analyze` | Agrupa as páginas de Lideranças, Recepção, Território, Agenda/Eventos e Estratégias. Cada destino e operação continua sujeito à projeção C02 e às permissões específicas. O Mapa exige `politica.territorio.read`; contatos de liderança exigem `politica.liderancas.write`. Preparar comunicação não implica envio externo. |

O catálogo atual tem 34 IDs: 16 em Gestão de Gabinete, 3 em Legislativo, 3 em Orçamento e 12 em Atuação Política. No cadastro de planos, cada módulo pode ser ligado/desligado em conjunto, incluindo todas as ações catalogadas daquele módulo; dentro de um módulo ligado, ações individuais podem ser removidas. Módulo sem nenhuma ação fica visualmente desativado. Essa escolha define o teto do plano; os perfis e escopos continuam restringindo o acesso efetivo.

### Ações completas do catálogo atual

| Módulo | IDs registrados |
| --- | --- |
| Gestão de Gabinete | `gabinete.equipe.read`, `gabinete.equipe.invite`, `gabinete.equipe.update`, `gabinete.equipe.deactivate`; `gabinete.perfis.read`, `gabinete.perfis.create`, `gabinete.perfis.update`, `gabinete.perfis.archive`, `gabinete.perfis.assign`; `gabinete.integracoes.read`, `gabinete.integracoes.manage`; `gabinete.perfil.self.read`, `gabinete.perfil.self.update`; `gabinete.onboarding.read`, `gabinete.onboarding.update`, `gabinete.onboarding.complete` |
| Legislativo | `legislativo.proposicoes.read`, `legislativo.minutas.write`, `legislativo.monitores.manage` |
| Orçamento | `orcamento.emendas.read`, `orcamento.registros.write`, `orcamento.relatorios.export` |
| Atuação Política | `politica.liderancas.read`, `politica.liderancas.write`, `politica.territorio.read`, `politica.eventos.read`, `politica.eventos.write`, `politica.recepcao.read`, `politica.atendimentos.create`, `politica.segmentos.read`, `politica.comunicacao.send`, `politica.estrategias.read`, `politica.estrategias.write`, `politica.estrategias.analyze` |

## Perfis iniciais sugeridos

São atalhos para compor permissões, não papéis especiais. Após a criação, o gestor pode editar perfis customizados respeitando as permissões que pode delegar. Nenhum perfil concede acesso à plataforma.

| Perfil inicial | Conjunto sugerido |
| --- | --- |
| **Gestor do gabinete** | Gestão de Gabinete completa, limitada ao teto contratado. Pode administrar membros/perfis; não recebe automaticamente Legislativo, Orçamento ou Atuação Política. |
| **Assessor legislativo** | `legislativo.proposicoes.read`, `legislativo.minutas.write`, `legislativo.monitores.manage` |
| **Assessor de orçamento** | `orcamento.emendas.read`, `orcamento.registros.write`, `orcamento.relatorios.export` |
| **Articulação política** | `politica.liderancas.read`, `politica.liderancas.write`, `politica.eventos.read`, `politica.eventos.write` |
| **Recepção** | `politica.recepcao.read`, `politica.atendimentos.create` |
| **Comunicação** | `politica.segmentos.read`, `politica.comunicacao.send` |

`gabinete.perfil.self.read` e `gabinete.perfil.self.update` podem ser atribuídas a perfis que precisem acessar e atualizar o próprio cadastro. São permissões explícitas, não herança automática. Na implantação C10, o servidor provisiona automaticamente o perfil de gestão do plano, limitado ao conjunto contratado; o plano não configura perfis customizados.

## Atuação Política: telas, operações e grants

| Tela / operação contratada | Grant mínimo | Leitura do código atual |
| --- | --- | --- |
| Diretório, perfil básico e histórico paginado | `politica.liderancas.read` | O serviço C07 aplica esse grant a listagens e projeções básicas. |
| Mapa territorial e eleitos | `politica.territorio.read` | Abre `/mapa-territorial` no C02 v2; dados atuais usam consulta pública autenticada, arquivo histórico TSE e malhas IBGE. Não libera diretório C07, resultados financeiros nem resumo C09. |
| Criar/editar liderança, contatos, notas, visitas, demandas e captação pelo próprio assessor | `politica.liderancas.write` | Contatos são separados da leitura básica. Vínculos de evento/emenda requerem também `politica.eventos.read` ou `orcamento.emendas.read`. |
| Recepção e fila mínima | `politica.recepcao.read` | A projeção não inclui contatos, partido, notas privadas ou dados financeiros. |
| Registrar atendimento | `politica.atendimentos.create` | Registro interno e idempotente; não confirma presença em evento. |
| Eventos, inscrições, check-in e acervo autorizado | `politica.eventos.read` para leitura; `politica.eventos.write` para mutações | Serviços C08 mantêm consentimento, escopo e estados próprios; a permissão não declara presença oficial. |
| Exibir e-mail/retrato na seleção de participantes de fotos | `politica.eventos.registrants.read_sensitive` (C08 v2, ainda não catalogado/implementado) | Depende do grant C02/C10 e de consentimentos independentes `rosterProfile` e `portrait`; não reutiliza o opt-in de comunicação ou de aparecer em fotos. Até a implementação do C08 v2, a projeção real permanece indisponível. |
| Consultar segmentos/avisos | `politica.segmentos.read` | Não concede gravação nem publicação. |
| Preparar ações de comunicação autorizadas | `politica.comunicacao.send` e, conforme operação, `politica.segmentos.read` | O contrato local de avisos não representa envio externo concluído. |
| Relatórios que incluem eventos | `politica.eventos.read` mais os grants específicos das outras seções solicitadas | Um grant de menu não substitui a autorização individual de cada seção do C09. |

### Matriz na prévia integrada

`app/governance/permissions-preview.tsx` consome `V2_PERMISSIONS` do catálogo puro `functions/src/mandato-permission-catalog.ts`, também reexportado pelo autorizador C02 v2. A tela lista as 34 ações registradas individualmente, com IDs e rótulos canônicos, em quatro módulos. Não usa `all`, wildcard ou grants formados a partir de rótulos. O grant sensível proposto do C08 v2 permanece fora do catálogo executável.

Os seis perfis iniciais seguem os conjuntos sugeridos acima. A fixture de gestor usa ações explícitas de Gestão de Gabinete e é protegida na interface; não recebe permissões dos demais módulos. O plano simulado contém os IDs registrados explicitamente. A equipe calcula a união dos perfis atribuídos intersectada com esse teto; convite pendente não possui acesso efetivo. As atribuições da própria gestora estão desabilitadas. Perfis customizados, nomes e atribuições dos demais membros mudam somente em memória. A tela não altera permissões reais, não substitui autorização do servidor e não comprova delegabilidade, escopo territorial ou integração C02/C10.

### Situação das novas telas

`app/political-screens/index.tsx` contém Diretório, Cadastro de Liderança, Dossiê e Recepção com registros fixos fictícios. Cadastro e atendimento alteram apenas estado local; emendas, eventos e exportação também são conteúdo demonstrativo. Apesar disso, `app/governance/mandate-team-page.tsx` monta esse componente nas rotas operacionais `/liderancas` e `/recepcao`. A montagem atual verifica apenas o destino de navegação; ela não conecta os formulários aos grants de escrita C07 nem aos serviços.

Há uma implementação de domínio/frontend separada em `app/workbench/political.tsx` e serviços C07/C08/C09 em `functions/src/mandato-*.ts`. A integração real permanece atrás de gates e contratos. Portanto, a matriz acima descreve a autorização que as telas devem consumir ao serem conectadas; **não significa que as telas novas já persistam dados ou que os gates estejam habilitados**. Antes de apresentar a interface como funcional, substituir a fixture/demo no caminho operacional pelo workspace integrado e validar cada ação no backend. A navegação deve ocultar ou desabilitar ações sem grant e o backend continua sendo a autoridade.

## Relação com rotas

| Área / páginas principais | Ação que abre o destino | Ação exigida pela mutação |
| --- | --- | --- |
| Gestão de Gabinete: Equipe e permissões | `gabinete.equipe.read` ou `gabinete.perfis.read` | Grant específico de leitura, criação, edição, arquivo, convite, atualização, desativação ou atribuição. |
| Gestão de Gabinete: Integrações | `gabinete.integracoes.read` | `gabinete.integracoes.manage` para alterar configuração. |
| Legislativo: produção e pesquisa | `legislativo.proposicoes.read` | `legislativo.minutas.write` para minutas; `legislativo.monitores.manage` para monitores. |
| Orçamento: emendas, acompanhamento, beneficiários e Coach | `orcamento.emendas.read` | `orcamento.registros.write` para registros internos; `orcamento.relatorios.export` para exportar. |
| Atuação Política: Lideranças | `politica.liderancas.read` | `politica.liderancas.write` para operações de gestão; conferir grants adicionais em vínculos e relatórios. |
| Atuação Política: Recepção | `politica.recepcao.read` | `politica.atendimentos.create` para registrar atendimento. |
| Atuação Política: Território | `politica.territorio.read` | Sem mutação pelo Mapa. |
| Atuação Política: Eventos e Comunicação | `politica.eventos.read` / `politica.segmentos.read` | `politica.eventos.write` / `politica.comunicacao.send`, revalidados por ação. |

O C02 atual também possui diferenças entre catálogos de rotas: `mandateDestinations` apresenta destinos de settings e relatórios que não têm correspondência completa em `V2_DESTINATIONS`; relatórios estão associados a `orcamento.emendas.read`, embora as seções do C09 exijam grants próprios. Tratar essas entradas como bloqueios de alinhamento antes de liberar suas telas, sem acrescentar permissões implícitas.

## Regras para manter a matriz enxuta

1. Exibir as quatro áreas e os seis perfis iniciais como atalhos; permitir composições customizadas sem transformar os perfis em papéis rígidos.
2. Manter leitura e mutação separadas quando a ação expõe dados pessoais, altera estado, publica/prepara comunicação, exporta ou afeta registros relacionados.
3. Manter autorização de rota distinta da autorização da ação; abrir uma página não libera todas as ações nela.
4. Não duplicar a mesma ação em grants por página quando os handlers compartilham a mesma regra de domínio.
5. Não renomear ou fundir IDs sem nova versão contratual, migração dos perfis existentes e atualização dos consumidores/testes.
6. O plano limita o conjunto delegável; o perfil, escopo/raiz e status do tenant limitam a operação. O suporte temporário também cruza o teto do plano.

## Fontes canônicas e código

- Catálogo e perfis v1: [mandato-policy.ts](../../functions/src/mandato-policy.ts).
- Catálogo exposto C02 v2: [mandato-policy-v2.ts](../../functions/src/mandato-policy-v2.ts).
- Projeção de destinos: [mandato-team-v2.ts](../../functions/src/mandato-team-v2.ts) e [mandato-navigation-v2.ts](../../lib/mandato-navigation-v2.ts).
- Tela demonstrativa política: [political-screens/index.tsx](../../app/political-screens/index.tsx); montagem atual: [mandate-team-page.tsx](../../app/governance/mandate-team-page.tsx).
- Consumidores C07 e serviços: [Contrato C07](mandato-prime-political-contract.md), [C08](mandato-prime-events-contract.md), [C09](mandato-prime-briefs-contract.md) e [Superfícies C06–C09](mandato-prime-workspace-design.md).
