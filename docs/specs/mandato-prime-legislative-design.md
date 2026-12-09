# Mandato Prime — produção legislativa C06, primeira superfície

## Escopo e aprovação anterior

A primeira superfície C06 cobre RF-19 em `/propostas`, pela ação v1 `getProduction` do [contrato Legislativo](mandato-prime-legislative-contract.md#produção-oficial-rf-19). O usuário aprovou explicitamente o dashboard C05, comparação da Câmara e cores semânticas antes desta etapa. A aprovação não conclui os contratos C05/C06 inteiros nem autoriza ativação de backend.

Esta tela trata produção oficial por autoria/relatoria, filtros, cobertura, paginação e evidência vinculada. Minutas RF-20 e monitores RF-21 serão superfícies posteriores. Não são exibidos destinos ou ações fictícias para essas capacidades.

## Contexto e transporte

[LegislativeSource](../../lib/mandato-legislative-design.ts) envia somente `{version:1,action:'getProduction',year,relation,page,commission?,phase?}`. Não envia tenant, perfil, fonte, identidade parlamentar ou URL. O backend continua derivando esses valores e revalidando grants/governança. O contexto de apresentação tem UID, tenant, chave de identidade, fonte/ID esperados, exercícios disponíveis e permissões; exige explicitamente `legislativo.proposicoes.read`. Administração global não concede leitura do gabinete.

A [tela](../../app/legislative/production-page.tsx) valida a fonte/identidade da resposta, versão, exercício/vínculo/página, quantidade até 20, IDs únicos, links oficiais, campos nulos, metadados e execução de evidência. Uma resposta de outro contexto não é apresentada. Mudanças no contexto desmontam o conteúdo e invalidam resultados pendentes. Falha de autorização limpa dados privados e impede consultas até renovar o contexto.

## Consulta, filtros e URL

Exercício, vínculo, comissão, fase e página são reconstruídos da URL. A entrada aceita somente anos disponibilizados pelo contexto e dentro dos limites do contrato. Comissão é código numérico; fase da Câmara é código numérico e fase do Senado aceita sigla alfanumérica maiúscula. Filtros digitados só mudam a consulta após Aplicar filtros, reiniciando em página 1; alterações ainda não aplicadas são sinalizadas. Voltar/avançar e recarregar preservam o recorte aplicado.

Na Câmara, os filtros exatos atuam na página carregada (`PROVIDER_PAGE`). No Senado, pertencem à consulta da fonte (`SOURCE_QUERY`), com retenção de até 500 registros. `loaded`, `matched`, `unverified` e os números da paginação mantêm seu escopo de página. `total:null` nunca vira total confirmado, e página vazia não comprova inexistência global. O cliente respeita páginas 1–100 e não apresenta o limite como final exaustivo.

A relatoria da Câmara recebe apresentação específica de indisponibilidade (`supported:false`), sem trocar a consulta por autoria. Relatorias do Senado preservam designação, encerramento e estado publicado; ausência de encerramento não é apresentada como mandato atual confirmado.

## Apresentação e interação

- A prévia anterior usa template Maré, hoje legado; novas alterações visuais seguem o Stitch. Módulo ativo e estados acessíveis permanecem compartilhados. Cores seguem [DESIGN.md](../../DESIGN.md#cores-semânticas-nos-textos).
- Cabeçalho identifica produção oficial e a casa resolvida no gabinete. A prévia é explicitamente sintética.
- Cards contêm título, resumo curto, órgão/fase disponíveis, vínculo e ação de detalhes/fonte oficial. Texto oficial é renderizado como texto, sem interpretar HTML.
- O modal apresenta ementa completa recebida (até 1200 caracteres no contrato), códigos, campos ausentes, posição temporal, dados de relatoria, consulta e referência `evidenceRunId`. Não há protocolo, edição de proposição ou registro externo.
- Datas com fuso são formatadas em Brasília. Datas sem fuso mantêm seus componentes e identificam a ausência do fuso; não recebem uma conversão inventada.
- Links externos são validados por casa, caminho e identificador da proposição. Metadados não viram links arbitrários.
- Modais usam centro, origem no disparador e preservação do conteúdo até o fim da saída; configurações e estados seguem os componentes compartilhados.

## Estados e limitações

Carregamento, resultado vazio, detalhe parcial, resposta incompatível, família/governança desativada, relatoria não suportada, falha de fonte, disputa em andamento, cooldown e acesso negado têm apresentações distintas. Mensagens brutas de provedores não são exibidas.

A interface não cria fallback local: último resultado preservado só aparece quando o próprio contrato o devolve com `stale:true`, cobertura parcial e posição temporal original. Erro da fonte sem resultado confirmado não produz sucesso vazio. `resource-exhausted` bloqueia novas consultas por dez segundos; não há repetição automática.

A Callable permanece desativada por configuração. A fixture não habilita o serviço, altera governança ou comprova consulta oficial real. Não há mutações ou transporte externo nesta superfície.

## Verificação e prévia

- `node tests/mandato-legislative-preview.mjs`: prévia sintética em `http://127.0.0.1:5200/propostas`, com navegação local para Emendas, Acompanhamento e Integrações. As prévias anteriores mantêm seus catálogos aprovados.
- `node --test tests/mandato-legislative-design.test.mjs`: DTO, filtros, escopo, datas, links, paginação e limites.
- `node tests/mandato-ui.browser.mjs --group=legislative`: temas/tamanhos, modal, fontes, filtros aplicados/URL, paginação, Senado/Câmara, erro/família desativada, grant, respostas tardias, texto literal e cooldown.

A aprovação visual desta tela permanece pendente. O avanço contínuo depende do contrato disponível e das verificações, conforme [AGENTS.md](../../AGENTS.md#avanço-do-frontend-por-etapa).

## Fronteira da pesquisa legada na consolidação Stitch

O catálogo de apresentação contém `legislative.research`, mas a projeção executável `V2_DESTINATIONS` de C02 v2 não anuncia esse destino. A pesquisa existente usa `createPerson` com `action:legislativeResearch` e `tenantId`; não é a ação `getProduction` de C06. Portanto, não se deve liberar a pesquisa no shell C02 v2 apenas pela presença de `legislativo.proposicoes.read` ou substituir seu transporte pela produção oficial. A integração segura depende de alinhar o destino e a autorização do fluxo legado ao contrato de governança; o fluxo legado existente permanece preservado. Essa lacuna não impede a migração visual independente de produção, minutas e monitores C06.

## Integração parcial na prévia Stitch TEST

O shell TEST apresenta produção, minutas e monitores em `/legislative/producao`, `/legislative/minutas` e `/legislative/monitores`, respectivamente, somente com os destinos C02 e grants correspondentes na projeção sintética. Produção e leitura de minutas exigem `legislativo.proposicoes.read`; editar minutas exige `legislativo.minutas.write`; monitores exigem `legislativo.monitores.manage`. A fonte de produção e o workspace C06 usam fixtures; os dados e gravações são sintéticos e em memória. A projeção TEST não altera a autorização real nem comprova integração com a Callable, gate, fontes ou Firebase.

A apresentação usa o shell, tokens e botões Stitch, com cabeçalhos, cartões e diálogos adaptados às referências; os formulários e a gestão de estado ainda reutilizam componentes compartilhados anteriores. A comparação visual completa dos fluxos em ambos os temas e em celular permanece pendente. A pesquisa legada permanece fora do shell C02 até resolver a fronteira acima.

As referências também mostram tipo de proposição, responsável, vínculo após protocolo, projetos externos de interesse, linha do tempo combinada e alertas agregados com envio externo. O C06 v1 não fornece esses campos ou operações: minutas permanecem texto e estado interno, produção oficial é consultada separadamente e eventos são lidos por monitor, sem transporte externo. A interface não deve representar essas capacidades como disponíveis até haver contrato e backend correspondentes.
