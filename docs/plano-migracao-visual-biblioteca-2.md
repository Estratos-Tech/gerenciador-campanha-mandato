# Plano de migração visual — Biblioteca 2 em todo o sistema

Data: 28/11/2026. Estado: alterações de implementação preparadas na branch; aceite global pendente.

Branch de trabalho: `codex/biblioteca-2-migracao`, baseada na `developer` (`fa549d3`). A referência aprovada foi incorporada em [assets/biblioteca-2.html](assets/biblioteca-2.html), com seu único link local para a porta 5188 substituído pelo link relativo a este plano. SHA-256 da cópia: `ef92736eabf6637178cd14228e10390904b079dcfa0ec916547037e09a85b3f2`. A [especificação canônica](design-system.md) resolve as regras visuais conflitantes anteriores.

| Etapa | Implementação preparada | Aceite restante |
| --- | --- | --- |
| 0 | Referência, inventário e documentação versionáveis no checkout | Capturas autenticadas da matriz de rotas/perfis |
| 1 | Tokens compartilhados por painel e público, temas, fontes, motion, foco, scrollbar e impressão; contraste de texto/estado/borda/foco calculado nos limites das superfícies | Overrides de domínio, SVGs e revisão visual global |
| 2A/2B | Primitivas com escopo, composições, multisseleção e catálogo React; adoção propagada aos portais | Todos os estados em leitor de tela, zoom e dispositivos da matriz |
| 3A | Acompanhamento e consulta de Beneficiários com controles compartilhados | Validação autenticada de persistência e respostas tardias |
| 3B | Dashboard, superfícies de cards/detalhes, gráficos com tabela, mapa, linha do tempo, programas e PDF; paginação A4 do template conferida em renderizador local | Todos os dossiês/fontes, impressão nativa do navegador e matriz autenticada |
| 4 | Shell extraído, Sheet mobile, central, leitura e preferências; chave de usuário no botão de alertas | Perfis reais e falhas parciais em todos os recortes |
| 5 | Visão geral/rede extraídas; escopo B2 em apoiadores, lideranças, grupos, território e agenda; rótulos associados | Demais cadastros/edições/convites e tamanhos da matriz |
| 6 | Escopo B2 em Mandato, Propostas, Pesquisa, Comunicação e Conformidade | Revisão de todos os resultados, períodos e fontes |
| 7 | Escopo B2 em Resultados, Instagram e Estratégias | Consultas completas, seleção de posts e conversas por tenant |
| 8 | Escopo B2 em Financeiro, Pagamentos, Reembolsos e configuração bancária; contratos preservados | Revisão visual dos estados e confirmações com fixtures completas |
| 9 | Plataforma, configurações, login, convites, complemento, falhas globais, landing e páginas legais | Matriz pública/administração e revisão de marca em todos os estados |
| 10 | Adoção comum de páginas e portais, inventário de alcançabilidade e verificações de compilação/regressão | Revisão visual global e remoção de legado somente após essa evidência |

As verificações locais de catálogo, shell, Campanha, Mandato, Financeiro, administração, público e pilotos não equivalem à aceitação integral. Após uma interrupção da ferramenta de navegador, a revisão foi retomada com perfis e dados fictícios. Foram corrigidos corte de campos em modal, overflow de Configurações, rótulos de seletores, contraste de controles/estados e paginação do relatório. Teclado, área útil reduzida e cenários de erro, vazio e parcial receberam verificações adicionais. O navegador disponível não oferece sessão real autenticada nem recursos nativos de leitor de tela, zoom e impressão; esses aceites e os estados ainda não exercitados permanecem pendentes. As evidências executadas e limitações estão no [registro de validações](validation-log.md#2026-11-28--migração-visual-b2-pilotos-e-shell). Nenhuma etapa é declarada integralmente aceita.

**Objetivo:** tornar a experiência previsível e visualmente consistente em todo o produto, preservando funcionalidades, autorização, contratos de dados e os significados de cada estado.

## 1. Base da análise e limites

- Branch analisada: `developer`, commit `fa549d35371bf8d7d694240e99e5eb9987af170a` — `feat(alertas): centraliza leitura, entregas e testes locais`.
- A referência local `developer` foi avançada por fast-forward e conferida como idêntica a `origin/developer`. Foram usados `git fetch origin developer` e `git fetch origin developer:developer`; não foi feito merge na branch de trabalho.
- A análise usa uma extração limpa desse commit em `/tmp/biblioteca2-developer-fa549d3`. A branch `fix/site-dashboard-background` e suas alterações locais foram preservadas. Essas alterações não fazem parte do inventário da developer.
- Referência visual: versão mais recente da Biblioteca 2 aprovada nesta conversa, em `http://127.0.0.1:5189/biblioteca-2`. Trata-se de protótipo HTML independente, não de biblioteca React pronta para importar.
- O levantamento cobre as entradas publicadas, o catálogo de rotas, os consumidores de UI, arquivos de apresentação e declarações de diálogos. A validação visual autenticada de todas as páginas, de todos os perfis e estados ainda deve acontecer na implementação. Inventário estático não certifica acessibilidade nem funcionamento em produção.
- Este arquivo é o plano incorporado à documentação da developer e aparece em `docs/SUMMARY.md`. A etapa 0 registra a referência visual; nenhuma interface de produção foi migrada nela.

### Fontes consultadas

`README.md`, `docs/README.md`, `docs/architecture.md`, `docs/testing.md`, `docs/modules/`, `docs/adr/README.md`, ADRs 0001, 0002, 0003, 006, 008, 017 e 018; `lib/app-routes.ts`, `lib/system-mode.ts`, `firebase-app/main.tsx`, `firebase-app/browser-session.ts`, `vite.firebase.config.ts`, `firebase.json`, `app/production-page.tsx`, `app/*.tsx`, `components/ui/` e estilos relacionados. O índice de ADRs deve ser reconsultado a cada lote para aplicar outras decisões relevantes ao assunto.

As decisões mais recentes da developer são restrições da migração: leitura de alertas por usuário, preferências e intenções de entrega compartilhadas, eventos mantidos nos módulos de origem e distinção entre enfileiramento, aceite do provedor, entrega e leitura.

## 2. Diagnóstico

1. **A base existe, mas sua adoção é desigual.** Há 60 arquivos em `components/ui/`. O levantamento de imports diretos em `app/*.tsx` e `components/**/*.tsx` encontra referências a 22 módulos. Isso não significa que os outros 38 sejam dispensáveis: dependências indiretas e usos por composição precisam ser conferidos antes de remover qualquer arquivo.
2. **A interface mistura primitivas e estilos locais.** Há 108 tags de botão nativo, 49 inputs, 58 selects, três textareas, 13 tabelas, 52 disclosures `details` e nove SVGs declarados em `app/*.tsx`. São ocorrências no código, não quantidades de controles renderizados, nem indicação de que controles nativos sejam inadequados.
3. **O shell ainda concentra funcionalidades.** `app/production-page.tsx` reúne autenticação, navegação, estados globais e várias telas e modais. A migração deve extrair composições por funcionalidade sem mover autorização e consultas para componentes visuais.
4. **Há estilos concorrentes.** Tokens globais, regras de Mandato, CSS de Emendas, classes utilitárias e estilos inline podem alterar a mesma superfície. Trocar apenas as variáveis globais não conclui a migração.
5. **A Biblioteca 2 ainda está fora da developer.** O manual visual preparado na branch anterior também não está versionado nesse commit. Sua promoção deve consolidar as escolhas recentes — gradientes, neon, peso regular dos textos auxiliares — sem transportar arquivos funcionais daquela branch.
6. **As regras antigas e a referência atual divergem.** A especificação anterior proibia gradientes e neon e exigia material único em todos os controles. As escolhas posteriores aprovam gradientes por nível, controles próprios e neon nos destaques escuros. A etapa inicial deve resolver isso no documento canônico; não aplicar silenciosamente as regras antigas sobre a Biblioteca 2.
7. **O número de componentes deve expressar consistência, não uma meta artificial.** Os 20 padrões da Biblioteca 2 são famílias conceituais. Eles não representam uma contagem final de arquivos, exports ou todos os componentes necessários ao sistema.

### O que mudou com a developer atualizada

| Atualização | Consequência para a migração |
| --- | --- |
| Rota `/alertas` e `AlertCenter` | Incluir a central entre as páginas principais de Mandato e padronizar suas categorias e contagens. |
| ADR 017 | Preservar cache por usuário/tenant e leitura individual. Um clique de leitura não pode afetar outras pessoas. |
| ADR 018 | Reutilizar preferências e contratos de entrega atuais; não criar outra fila ou outro modelo de inscrição na camada visual. |
| `AlertTestPanel` | Tratar como composição restrita a desenvolvimento com Functions Emulator. Testes podem enviar e-mail/WhatsApp reais; a revisão visual deve usar fixtures, sem disparos. |
| Comunicação e monitoramento atualizados | Basear a migração em `MandateAlerts` e no fluxo atual de `MandateCommunication`, sem restaurar a implementação anterior da outra branch. |
| Mudanças em Dialog, Sheet, Drawer e AlertDialog | Revalidar overlay, foco e fechamento atuais antes de aplicar a aparência B2; preservar a diferença entre diálogo comum e confirmação crítica. |

## 3. Inventário de páginas e rotas

As condições abaixo descrevem o shell e o modo de produto. A autorização efetiva continua no perfil, tenant, regras e backend. A migração não deve ampliar acesso para facilitar a padronização.

### 3.1 Entradas, páginas públicas e estados globais

| Página ou fluxo | Entrada / arquivo | Componentes e estados a abranger |
| --- | --- | --- |
| Landing pública Mandato Prime | `/`, `firebase-app/index.html`, `firebase-app/mandato-prime.css` | Header, hero, funcionalidades, personalização, FAQ, contato e rodapé. Preservar marca e hierarquia editorial; não copiar a densidade de um dashboard. |
| Entrada do painel e login | `/entrar`, `/painel.html` e acesso não autenticado a uma rota interna; `LoginPage` em `production-page.tsx` | Marca, campos, senha, ação, erro de autenticação e envio em curso. |
| Inicialização e falha global | `firebase-app/main.tsx`, `LoadingScreen` | Espera por sessão, Suspense, falha de renderização, armazenamento indisponível e tentativa de recuperação. |
| Tenant pausado / acesso limitado | `production-page.tsx` | Aviso, próximo passo e saída; não renderizar operações proibidas em estado apenas visualmente desabilitado. |
| Política de privacidade | `/politica-de-privacidade`, `app/legal-pages.tsx` | Leitura longa, sumário/links e hierarquia de títulos. |
| Exclusão de dados | `/exclusao-de-dados`, `app/legal-pages.tsx` | Instruções, links e legibilidade. Preservar conteúdo jurídico vigente. |
| Convite e cadastro público | `/a/:slug`, `PublicInvite` | Formulário, convite inválido/inativo, loading, erro, sucesso e marca do tenant. |
| Redirecionamento para grupo | `/grupo/:personId/:token`, `GroupRedirect` | Resolução, link inválido e encaminhamento. |
| Complemento de cadastro compartilhado | `/completar?tenant=…`, `SharedSupporterCompletionPage` | Busca/validação, formulário, feedback e conclusão. |
| Complemento individual | `/completar/:personId/:token`, `SupporterCompletionPage` | Token, formulário, erro e conclusão. |
| Páginas legais estáticas do assistente | `public/assessor-privacidade.html`, `public/assessor-exclusao-dados.html` | Tipografia e navegação coerentes; conteúdo legal não deve ser reescrito automaticamente. |

A `/` do catálogo interno representa “Visão geral”, mas a raiz HTTP também serve uma landing estática. Validar as duas entradas conforme Hosting/Vite, sem criar uma rota nova ou alterar rewrites durante uma migração visual. Os protótipos `/catalogo` e `/biblioteca-2` são referências locais externas, não rotas produtivas declaradas na developer.

### 3.2 Catálogo principal do painel

| Rota | Tela e implementação | Modo / variação | Foco da migração |
| --- | --- | --- | --- |
| `/` interno | Visão geral — `Dashboard`, `production-page.tsx` | Campanha; Mandato redireciona a entrada conforme modo | Indicadores, rede, ranking, gráficos de desempenho, ações rápidas e vazios. |
| `/apoiadores` | `PeopleView` | Campanha; alcance conforme perfil | Busca, filtros, seleção, listagem, cadastro, edição, exclusão e contato. |
| `/rede-e-jornada` | `RadialCampaignTree` e composições locais | Campanha | Nós, conexões, zoom, legenda, foco e alternativa de leitura da árvore. |
| `/mapa-territorial` | `TerritoryMapView` ou `MandateTerritory` | Composições diferentes em Campanha e Mandato | Mapas, RA/UF/municípios, busca, listas e detalhamento territorial. |
| `/lideres-campanha` | `SourcesView` | Campanha, administração | Lideranças/origens, hierarquia, convites, compartilhamento, acessos e importação. |
| `/agenda` | `AgendaView` ou `MandateAgenda` | Campanha e Mandato | Eventos, filtros, consultas públicas, cadastro/edição e mobilização. |
| `/grupos` | `GroupsView` | Campanha | Cards, capacidade, membros, engajamento, links e cadastro. |
| `/financeiro` | `FinanceView` | Perfil autorizado | Despesas, combustível, veículos, prestadores, limites, duplicidades e exportação. |
| `/pagamentos` | `BbPixSandboxView` | Perfil autorizado; sandbox/produção separados | Lotes, seleção, conferência, relatórios, comprovantes e falhas por item. |
| `/emendas` | `AmendmentsView`, `AmendmentsDashboard` | Administração | Consulta, filtros, indicadores, cards, hierarquia, gráficos, mapa e exportação. |
| `/pesquisa-legislativa` | `LegislativeResearchView` | Administração | Consulta, fontes, listas de resultados, loading, erro e proveniência. |
| `/propostas` | `MandateProposals` | Mandato, administração | Identidade, filtros eleitorais, documentos oficiais, leitura e indisponibilidade. |
| `/comunicacao` | `MandateCommunication` → `MandateAlerts` | Mandato, administração | Publicações, monitoramento, preferências, contatos, período e cobertura. |
| `/alertas` | `AlertCenter` | Mandato, administração | Emendas, Programas, Comunicação e Notícias; leitura individual, contagens e falha parcial. |
| `/reembolsos` | `ReimbursementsView` | Mandato, administração | Notas, anexos, revisão, motivo, histórico e estados próprios. |
| `/resultados-2026` | `ElectionResultsView` | Conforme navegação autorizada | Consulta eleitoral, fotos, ranking, tabelas e distribuição territorial. |
| `/meu-resultado` | `ElectionResultsView` personalizado + `InstagramAnalyticsSettings` | Campanha/Mandato conforme perfil | Resultado do cliente, custos, indicadores e métricas sociais. |
| `/estrategias` | `StrategyView` | Administração | Contexto, lista, inteligência, conversa geral e referências. |
| `/conformidade` | `ComplianceView` | Administração | Busca por CNPJ, classificações, pendências e evidências por fonte. |
| `/administracao-plataforma` | `PlatformAdminView` | Administração da plataforma | Clientes, onboarding, modo, status, acessos e provisionamento. |
| `/configuracoes` | Shell + `BbBankSettings`, `WhatsAppAssistantSettings`, Instagram conexão | Administração | Configurações, credenciais mascaradas, revisão, acesso e integrações. |

### 3.3 Subrotas e composições sem rota própria

| Local | Destino ou composição | Trabalho necessário |
| --- | --- | --- |
| `/emendas/acompanhamento` | `AmendmentsTrackingPage` | Planejamento, anotações, seleção e persistência por escopo; bom piloto de formulários. |
| `/emendas/beneficiarios` | `AmendmentsBeneficiariesPage` | Busca CNPJ, perfil, indicadores e evidências. |
| `/emendas/consulta` | Resolvida para Emendas; fluxo final em `AmendmentsView` | Preservar compatibilidade e parâmetros; não contar como outra implementação independente sem verificar. |
| `/emendas/alertas-emendas` | `AmendmentsAlertsPage`, tipo emendas | Reutilizar a mesma composição na central, sem duplicar estado de leitura. |
| `/emendas/alertas-programas` | `AmendmentsAlertsPage` + `TransferProgramsView` | Programas, período, alertas e detalhes. |
| `/estrategias/nova` | `StrategyView` em criação | Formulário e seleção de publicações. |
| `/estrategias/:id` | `StrategyView` em detalhe | Objetivo, contexto, roteiros, posts e conversa da estratégia. |
| Central de alertas | `AlertTestPanel` condicionado a DEV + emulador | Estado e formulários de diagnóstico com fixtures; não executar envios para validar aparência. |
| Configurações | Banco, WhatsApp, Instagram e gestão de acessos | Composições próprias; mudanças visuais não podem substituir vazio de cadastro por erro ou vice-versa. |
| Meu Resultado | Analytics, histórico de IA, métricas sociais | Preservar origem, período, consentimento e conexão OAuth. |
| Perfil/detalhes de Emendas | Dossiê, beneficiário, programa, propostas, documentos, conflitos, payloads e linha do tempo | Uma anatomia visual, mantendo relações e modelos de domínio distintos. |

### 3.4 Arquivos presentes que não devem virar novas rotas por suposição

Conferência de importação/renderização da SPA nesta branch:

| Composição | Alcançabilidade identificada |
| --- | --- |
| `MusicEventsView`, `SundayMassesView`, `WeekdayMassesView` | As duas últimas são referenciadas pela primeira; não há entrada ativa de `MusicEventsView` no shell publicado. |
| `MandateOverview` e `CommunicationsView` local | Sem renderização identificada no shell atual; preservados como legado. Comunicação ativa usa `MandateAlerts`. |
| `MandateWebNews` | Preservado com testes próprios; não é o destino atual da Comunicação do shell. |
| `FnsLocalValidationView` | Composição de validação local, coberta por testes; sem nova rota publicada. |
| `app/layout.tsx` | Entrada legada com dependências Next, fora da entrada Vite publicada e de `tsconfig.frontend.json`. |

Nenhum desses arquivos foi publicado, removido ou reativado por suposição. A classificação descreve a alcançabilidade estática desta revisão, sem garantir usos externos ao repositório.

## 4. Layouts, modais e estados

### 4.1 Layouts compartilhados

| Camada atual | Reutilização proposta | Limite |
| --- | --- | --- |
| Shell autenticado de `production-page.tsx` | `AppShell`, navegação desktop/mobile, header e área de conteúdo | Preservar menus por perfil, modo, contexto e URLs. |
| Header, containers e disclosures de Emendas | Composições `PageHeader`, `Section` e `Disclosure` | Manter adapters de dados na área Emendas. |
| Artigos/cards com utilitários repetidos | `Surface` e layouts de coleção | Elevação apenas quando houver interação; pai e filho com gradientes próprios. |
| Formulários locais | `Field` + controles existentes + composição do domínio | Máscara, validação, permissões e envio permanecem na funcionalidade. |
| Landing, login e cadastros públicos | Layout público e identidade de marca | Identidade do tenant não pode ser substituída por uma marca fixa da biblioteca. |

### 4.2 Famílias de sobreposição

O apêndice B lista todas as declarações de títulos de diálogos encontradas. Agrupar aparência e comportamento nos seguintes modelos:

- **Formulário:** apoiador, origem, equipe, grupo, despesa, veículo, abastecimento e cliente.
- **Leitura:** descrição, linha do tempo, perfil CNPJ, origem dos votos, programa, alerta e documento.
- **Configuração/exportação:** PDF, recursos/limites, relatório e conferência de lote.
- **Confirmação crítica:** exclusão, comunicação em lote, revisão financeira e ações irreversíveis. Reutilizar `AlertDialog`; não reduzir a proteção para imitar um modal informativo.
- **Painel lateral:** Sheet/Drawer para navegação e conteúdo complementar, mantendo a semântica de cada primitiva.

Manter foco inicial apropriado, fechamento e retorno ao acionador. Para diálogos comuns, clique externo e Escape seguem o padrão aprovado. Para confirmação crítica ou formulário alterado, preservar os guardrails do fluxo e explicitar descarte quando necessário. Cabeçalho e ações permanecem acessíveis enquanto o corpo rola. A ação de fechar não pode ser cortada, inclusive na linha do tempo. Troca de tenant e fechamento durante carga não devem renderizar respostas atrasadas de outro contexto.

Há também confirmações nativas `window.confirm` em território, Instagram e Estratégias. Elas são candidatas a um `AlertDialog` comum, preservando exatamente o conteúdo, a ação e a exigência de confirmação.

### 4.3 Matriz de estados obrigatórios

| Família | Estados a verificar | Critério de preservação |
| --- | --- | --- |
| Controles | padrão, hover, foco, pressionado, selecionado, desabilitado, loading, erro | Mesmo tamanho e hierarquia; rótulo persistente; cor não é o único sinal. |
| Consulta/listagem | inicial, loading, vazio, sem correspondências, erro, parcial, desatualizado e sucesso | “Não consultado” e “fonte indisponível” não viram “nenhum registro”. |
| Finanças | sem informação, zero confirmado, parcial, pendente, aceito, rejeitado, cancelado, pago com evidência | Preservar as transições e os comprovantes atuais. |
| Alertas | não lido/lido por usuário, contagem desconhecida, falha parcial, inscrição/canal e entrega | Enfileirado, aceito pelo provedor, entregue e lido permanecem separados. |
| Operação assíncrona | envio, bloqueio de repetição, sucesso, falha e tentativa novamente | Não disparar coleta/gravação como efeito da montagem de um componente visual. |
| Mapas/gráficos | loading, vazio, zero, sem cobertura, parcial e erro de malha | Dados seguem acessíveis em lista/tabela; zero e indisponível têm representações diferentes. |
| Acesso | sessão inicializando, sem sessão, perfil limitado e tenant pausado | Aparência não altera disponibilidade de dados ou ações. |

## 5. Comparação com os 20 padrões da Biblioteca 2

**Reutilizar** significa manter a base técnica; **adaptar** significa aplicar aparência/comportamento B2; **criar** significa uma composição de produção ainda ausente, não reescrever a primitiva acessível.

| Padrão B2 | Base existente | Decisão e lacuna |
| --- | --- | --- |
| A01 — Botão | `components/ui/button.tsx`, botões nativos locais | Adaptar variantes primária, secundária e ícone; consolidar usos. Rever tamanhos de 24–36px hoje declarados na primitiva frente ao alvo B2 de 44px. |
| A02 — Link contextual | Links de Emendas, `OfficialLink`, links em IA/notícias | Criar composição leve de link com ícone, tom e foco; preservar href e segurança de links. Azul aplicado ao texto. |
| A03 — Seleção segmentada | `tabs`, `toggle-group`, botões com estados locais | Adaptar componentes existentes para abas/seleção real; não usar `role=tab` em um controle que apenas filtra dados. |
| A04 — Navegação de conjunto | `components/list-pagination.tsx`, paginação de detalhes, breadcrumbs | Consolidar aparência; conservar contratos de cursor, página e item de detalhe. |
| F01 — Campo | `input`, `textarea`, `label`, `field`, campos territoriais especializados | Adaptar a base e compor ajuda/erro. Criar composições para datas, moeda, anexos e máscaras quando a necessidade se repetir. |
| F02 — Escolha | `select`, `native-select`, `combobox`, `popover`, `checkbox`, `radio-group`, `switch` | Adaptar seleção simples/múltipla e lista; usar as primitivas React existentes. Criar composição de multisseleção B2 sem reproduzir o HTML do protótipo literalmente. |
| S01 — Selo semântico | `badge` e status locais | Adaptar visual. Códigos de domínio mapeiam explicitamente texto, ícone e tom; nunca deduzir “sucesso” só do nome/cor. |
| L01 — Cabeçalho | Headers locais e banner de Emendas | Criar composição de título, descrição, contexto e ações. |
| L02 — Barra de trabalho | Filtros, buscas e ações locais | Criar composição responsiva de slots; filtros e estado continuam na página. |
| L03 — Expansão | `DashboardDisclosure`, `accordion`, `collapsible`, `details` | Consolidar animação e indicadores à esquerda; preservar exclusividade quando houver accordion e independência nos disclosures. |
| L04 — Superfície | `card`, articles e painéis locais | Adaptar gradientes de pai/filho, extrusão e estado. Evitar envolver cada trecho em outro card. |
| L05 — Coleção | Grids, listas e colunas locais | Criar apenas composição de layout quando repetida; item permanece no domínio. |
| D01 — Indicador | Métricas de Campanha, Emendas, plataforma e eleição | Compor valor, unidade, período e cobertura. Não tornar ausência zero; formatação monetária e percentuais permanece tipada. |
| D02 — Card de entidade | Resultado de emenda, candidato, apoiador, programa, evento e alerta | Compartilhar anatomia e slots; manter componentes específicos por entidade. |
| D03 — Visualização | SVG, `AmendmentsInsightCharts`, `GeometryMap`, mapas territoriais, `chart` | Reutilizar projeções e modelos. Criar moldura, legenda, escala e alternativa textual comuns; adaptar renderizadores por tipo. |
| D04 — Tabela | `table`, tabelas nativas e relatório de Emendas | Adaptar tabela semântica e toolbar. Ordenação, paginação e colunas ficam explícitas; não criar um gerador universal de tabelas. |
| O01 — Sobreposição | `dialog`, `alert-dialog`, `sheet`, `drawer` | Adaptar base; criar anatomia comum de header, corpo e ações, sem misturar confirmação crítica com leitura. |
| O02 — Dica contextual | `tooltip`, `popover`, tooltips locais | Adaptar visual e foco. Informação essencial não pode existir apenas no hover ou no atributo title. |
| E01 — Mensagem de estado | `EmptyState`, `LoadingScreen`, `Notice`, `alert`, `empty`, `skeleton`, `spinner` | Consolidar mensagens, recuperação e anúncios. No loading, gira o ícone; superfície permanece parada. |
| E02 — Proveniência | Notas de fonte, cobertura, consulta e limites | Criar composição de apresentação tipada. Adapters preservam os contratos atuais; não normalizar modelos de evidência no backend nesta tarefa. |

### Duplicações prioritárias

- `Field` local em Financeiro e Plataforma, labels/ajudas manuais e primitivas `field` existentes.
- Filtros com `select` nativo, combobox/autocomplete e menus com estilos divergentes.
- Cards e indicadores locais, incluindo `Stat`, `Metric`, totais financeiros e cobertura.
- Descrições, perfis, linha do tempo e PDF com anatomias diferentes de modal.
- Perfil CNPJ dentro da consulta de beneficiários e modal global de CNPJ: compartilhar composição de perfil; não juntar caches nem consultas de escopos diferentes.
- Múltiplos avisos de erro/vazio/loading e notas de fonte.
- Paginação de listas, propostas e detalhe: compartilhar apresentação sem converter cursor em página numérica artificial.
- Preferências/contatos em alertas: reutilizar as composições já usadas pela central e telas de origem; manter a leitura individual e os contratos dos ADRs 017/018.

A lista é de candidatos à consolidação. Remover código apenas depois que todos os consumidores forem migrados e a busca de referências confirmar a ausência de uso.

## 6. Estrutura proposta de componentes e tokens

Manter React/Vite, carregamento sob demanda e `@base-ui/react`. A migração visual não requer outra plataforma nem uma nova arquitetura de frontend.

```text
components/ui/                  primitivas acessíveis existentes, adaptadas
components/patterns/            composições reutilizáveis comprovadas
  page-header / toolbar / surface / metric / status-message / provenance
  contextual-link / multi-select / chart-frame / overlay-body
components/list-pagination.tsx  manter contrato; alinhar apresentação
app/<funcionalidade>/           composições e adapters do domínio (extração gradual)
lib/                            contratos/modelos/formatadores existentes
styles/                         tokens e regras visuais compartilhadas (proposta)
```

Os nomes e diretórios novos são uma proposta, não arquivos já criados. Evitar duplicar `components/ui` com uma segunda biblioteca de primitivas. Introduzir uma composição quando houver consumo repetido ou responsabilidade clara; APIs pequenas, `children`/slots e variantes finitas. Não criar componentes que escolhem tenant, fazem chamadas ou alteram permissões em função da aparência.

### Centralização dos fundamentos

| Grupo | Migração proposta |
| --- | --- |
| Temas | Um conjunto Névoa azul e um Azul ardósia; compatibilizar `.dark`, preferência atual `gc-theme` e fallback legado. Evitar um segundo seletor independente `data-theme` em produção. |
| Cores | Separar ação primária, link, conteúdo, ajuda e semântica. Compatibilizar aliases existentes `--background`, `--card`, `--primary`, `--muted-foreground` etc. |
| Superfícies | Tokens próprios para página, container pai, card filho, controle, selecionado e proveniência; gradientes coerentes por nível. |
| Extrusão | Sombra dupla com escalas próprias; pai/containers com relevo, conteúdo expandido com inset e modal com difusão curta. Glow neon é token distinto da sombra de relevo. |
| Tipografia | Manrope com arquivos reais 400/500/600/700/800. Corpo e ajuda regulares; reservar peso maior a títulos, ações e valores. Não carregar só 400/800, o que distorce pesos intermediários. |
| Textos auxiliares | Manter o padrão aprovado de 14px, entrelinha 1,65 e peso 400; metadados compactos a partir de 12px. Usar os tokens da referência e verificar o contraste na superfície real. |
| Neon escuro | Restringir brilho a destaques e indicadores; manter descrições, fontes e ajudas nítidas. Separar escala quantitativa de cor semântica. |
| Espaçamento | Escala compacta por tokens e ritmo repetível; não reduzir alvos para caber conteúdo. |
| Geometria | Raios coerentes por família, 44px como alvo interativo do projeto e limites responsivos por composição. |
| Movimento | Fade/descida rápidos, deslocamento pequeno do acionador, estados pressionados e redução de movimento. Sem animação contínua de cards ou layouts. |
| Scrollbar | Reutilizar aparência fina aprovada; preservar possibilidade de rolagem e comportamento em forced-colors. |

Antes de substituir regras globais, promover a referência aprovada para código versionado, consolidar sua documentação e testar aliases em um escopo de piloto. Portais de Dialog/Select devem receber o tema correto. Não copiar o CSS acumulado do protótipo, com regras duplicadas e `!important`, como stylesheet global do produto.

## 7. Gráficos, mapas e tabelas

### Gráficos

- Usar cores por chave de métrica, nunca por `nth-child`: dotação, empenhado e pago conservam a identidade em qualquer ordem.
- Garantir escala comum nas comparações equivalentes; sinalizar eixos, unidade, período e valores. Evitar soma visual de etapas financeiras independentes.
- Exibir zero confirmado como zero e valor ausente como “Não informado”; não deixar uma barra vazia comunicar os dois casos.
- Manter legenda e dados em texto ou tabela. Tooltips devem funcionar por foco e ponteiro; dados essenciais não dependem deles.
- Reutilizar a representação apropriada: barras para comparação/ranking; anel somente para partições válidas; matriz para cobertura; linha do tempo para eventos; rede para relações. Não trocar todos por um único gráfico por estética.
- O componente `chart` existente não obriga migrar todo SVG para Recharts. Separar moldura visual do renderizador e preservar os cálculos já testados.

### Mapas

- Reutilizar `GeometryMap` para Brasil/UF/municípios e preservar a geometria específica de RA do DF em `TerritoryMapView`.
- Separar selecionado, foco, sem cobertura, zero e magnitude; cor isolada não basta. Prever lista/tabela que permita consultar os mesmos registros por teclado.
- As três faixas do mapa B2 são demonstrativas. Os limites reais devem ser definidos por indicador/recorte e exibidos na legenda; não aplicar os valores fictícios de R$ 100/200 mil a todos os mapas do sistema.
- Preservar projeção, contexto Brasil → UF → município, rótulos com controle de colisão e preferência por movimento reduzido.
- Conferir Enter/Espaço, foco e seleção nos SVGs interativos e pontos pequenos; oferecer alternativa em lista quando o alvo geográfico for menor que o alvo do projeto.
- Não atribuir execução financeira ao município só por existir um vínculo territorial da emenda.

### Tabelas

- Cabeçalho neutro, números alinhados, fonte legível, cabeçalhos semânticos e estados de ordenação acessíveis.
- Tom suave da linha pode acompanhar a badge quando o estado tem significado inequívoco; não aplicar fundo semântico a cada célula ou ocultar texto de situação.
- Rolagem horizontal fica dentro da tabela; manter ações alcançáveis. Preservar paginação/cursor, seleção em lote e filtros de URL.
- Impressão/PDF precisa de tokens próprios de saída e contraste legível sem depender do glow da tela.

## 8. Padrão de comunicação

A escrita deve explicar primeiro o que o usuário quer saber. Usar títulos como “Quem está cadastrado neste CNPJ?” quando o conteúdo responde à pergunta; usar descrição direta em estados operacionais. Não transformar cada título em pergunta retórica.

| Situação | Padrão proposto |
| --- | --- |
| Ajuda de campo | “Digite ao menos duas letras para buscar.” |
| Consulta sem confirmação | “Esta fonte não confirmou o valor neste recorte.” |
| Falha parcial | “Parte das fontes não respondeu. Os dados disponíveis continuam abaixo.” |
| PDF | “O PDF reunirá todas as emendas deste recorte, inclusive as que não aparecem nesta página.” |
| Entrega de alerta | “O provedor aceitou o envio.” Usar “Entregue” apenas quando houver essa evidência. |
| Leitura | “Marcado como lido para sua conta.” |
| Erro recuperável | Resultado preservado + consequência + ação curta, por exemplo “Não foi possível atualizar. Você pode tentar novamente.” |

Ajustar o texto ao estado real antes de usá-lo. Não reduzir avisos financeiros, limites de fonte ou termos jurídicos a uma frase que perca significado. Erros técnicos devem continuar sanitizados, sem dados pessoais ou credenciais.

## 9. Sequência de execução

A referência e as alterações de implementação descritas no quadro inicial estão incorporadas ao checkout. Os critérios de saída abaixo permanecem como requisitos de aceite; adoção do escopo visual e compilação não substituem a matriz por rota, perfil e estado.

| Etapa | Escopo e entregáveis | Dependência | Critério de saída |
| --- | --- | --- | --- |
| 0 — Referência versionada | Registrar a versão aprovada B2, regras atuais, matriz de rotas/perfis e capturas de base; resolver conflito do manual antigo | Developer atualizada | Referência reproduzível dentro do repositório, sem depender de `/tmp` ou porta 5189. |
| 1 — Fundamentos | Tokens, fontes, temas, espaçamento, motion, scrollbar e aliases | 0 | Galeria de fundamentos nos dois temas; sem alteração involuntária das telas ainda legadas. |
| 2A — Ações e formulários | Button, Input, Textarea, Field, Select, multisseleção, Checkbox, Radio, Switch e link | 1 | Estados completos, labels/erros acessíveis, seleção por teclado e controle de foco. |
| 2B — Composições | Surface, Header, Toolbar, Badge, Metric, estado, proveniência, disclosure e overlays | 2A | Catálogo React com exemplos reais sintéticos, sem duplicar lógica de domínio. |
| 3A — Piloto Emendas | Acompanhamento e formulário de consulta | 2B | Fluxo de filtrar/editar/salvar/retornar sem perda de estado, contratos ou escopo. |
| 3B — Emendas completas | Dashboard, cards, beneficiários, detalhes, PDF, tabelas, gráficos, mapa e linha do tempo | 3A | Mesmas relações e valores; cobertura/proveniência visíveis; impressão e respostas tardias verificadas. |
| 4 — Shell e Alertas | Navegação, header, menu mobile, central, contagens, categorias e preferências | 3A + 2B | Campanha/Mandato e perfis corretos; leitura individual e falha parcial preservadas; testes de entrega apenas com fixtures. |
| 5 — Campanha | Visão geral, apoiadores, rede, líderes, grupos e agenda de Campanha | 4 | Cadastro, edição, seleção, mapas/rede e fluxos de convite íntegros. |
| 6 — Mandato e fontes | Território, agenda, Propostas, Pesquisa, Comunicação e Conformidade | 4 + molduras D03 | Identidade, períodos, fontes, cobertura e fluxos atuais preservados. |
| 7 — Resultados e Estratégias | Resultado geral/personalizado, mapas, Instagram, estratégia nova/detalhe e conversas | 5/6 + D03 | Contexto por tenant, métricas, referências e seleção de publicações preservados. |
| 8 — Financeiro e reembolsos | Despesas, combustível, veículos, prestadores, lotes, revisão e comprovantes | 2B + piloto estabilizado | Nenhuma promoção indevida de estado; confirmação, idempotência e falhas por item mantidas. |
| 9 — Administração e público | Plataforma, configurações, login, convites, complemento, landing e páginas legais | 4 + 8 para configuração bancária | Marca, autorização, credenciais mascaradas e fluxos públicos intactos. |
| 10 — Consolidação | Revisão das rotas, referências, CSS legado, estados, acessibilidade e documentação | Todos os anteriores | Nenhuma página ativa esquecida; remoção apenas de código sem consumidores comprovados. |

Em cada etapa, migrar primeiro uma composição, depois os consumidores equivalentes. Não remover a implementação anterior antes de validar o comportamento de substituição. Não usar um modo visual global que deixe as mesmas ações com duas aparências definitivas no mesmo fluxo.

### Modelo de entrega por etapa

```text
Etapa e escopo:
Rotas e perfis envolvidos:
Componentes reutilizados / adaptados / criados:
Mudanças visuais e de texto:
Contratos e estados exercitados:
Verificações executadas e evidências:
Limitações ou pendências:
Próximo lote:
```

## 10. Validação e critérios de aceite

### Verificações por lote

- `npm run lint` e `npm run build:firebase` para mudanças de frontend, conforme escopo e comandos da developer.
- `npm run check:docs` quando alterar documentação e links.
- Testes existentes do domínio que possam ser afetados por estado, navegação e composição. Reaproveitar as fixtures de Emendas e testes de rotas; não substituir testes por comparações de classe CSS.
- Testes de backend/integração apenas quando o lote alterar o contrato correspondente ou houver risco concreto a resolver. Uma migração de aparência não exige recompilar e retestar funções em todos os lotes.
- Nenhum commit, push, deploy, publicação ou envio real é parte deste planejamento. A implementação deve respeitar as autorizações e instruções do repositório.

### Matriz de revisão visual e funcional

| Dimensão | Cobertura mínima |
| --- | --- |
| Tema | Névoa azul e Azul ardósia; persistência da escolha; portais; loading e erro. |
| Tamanho | 390px, 768px e 1440px; zoom 200%; nomes longos; valores extensos; conteúdo sem quebra. |
| Teclado | Ordem de Tab, foco visível, Enter/Espaço, setas nos controles adequados, Escape e retorno de foco. |
| Acessibilidade | Texto normal ≥4,5:1; texto grande ≥3:1; controles/foco conforme critério aplicável; estados além da cor; labels e anúncios; movimento reduzido. Confirmar com leitor de tela em fluxos representativos. |
| Layout | Sem overflow da página; tabelas com scroll próprio; ações de modal sempre acessíveis; campos sem sobreposição. |
| Estado | Inicial, loading, vazio, filtro sem correspondência, erro, parcial, sucesso, dados anteriores e resposta tardia. |
| Acesso | Administração de tenant, líder, escopo territorial/agenda, plataforma e visitante; modos Campanha/Mandato; tenant pausado. |
| Dados | Ausência, zero, parcial e confirmado; períodos e timestamps; dados por usuário/tenant e ausência de repetição de operações. |
| Conteúdo | Título útil, ajuda curta sem repetição, fonte/limite preservados, peso regular nos textos auxiliares. |

As medidas são critérios a executar, não certificações já obtidas. Contraste deve ser calculado sobre os extremos relevantes dos gradientes; brilho neon não conta como substituto de contraste do texto. Testes de usuário e entrega devem usar contas/fixtures autorizadas, sem mensagens reais por consequência de revisão visual.

### Critério de conclusão da migração

- Todas as rotas ativas desta versão possuem composição alinhada e evidência de revisão.
- As variantes Campanha/Mandato e os fluxos públicos estão cobertos.
- As 20 famílias B2 têm implementação de produção ou justificativa explícita de composição com primitivas existentes.
- Não há novos controles equivalentes com tokens ou comportamentos próprios sem necessidade documentada.
- Não há quebra de autorização, navegação, contratos, estados financeiros, leitura individual ou proveniência.
- A documentação canônica descreve o visual vigente e não mantém proibições incompatíveis com a referência aprovada.
- As pendências de alcançabilidade foram resolvidas como ativas, condicionais, legadas ou de teste, sem remoção por suposição.

## 11. Riscos e decisões de implementação

| Risco | Tratamento previsto |
| --- | --- |
| Trocar a base pela branch antiga | Usar exclusivamente a developer atualizada para código de produto; transportar apenas padrões visuais aprovados, sem patches funcionais de outra branch. |
| Referência visual efêmera | Versionar fundamentos e exemplos antes da primeira migração. |
| CSS global afetar páginas não migradas | Aliases controlados, escopo de piloto, inspeção de cascade e remoção gradual de overrides. |
| Componentização excessiva | Reutilizar comportamentos e padrões reais; manter entidades distintas e APIs pequenas. |
| Neon prejudicar leitura | Texto auxiliar nítido, pesos corretos e contraste medido nos gradientes reais. |
| Igualar estado visual a estado de negócio | Adapters explícitos; preservar os modelos e as regras atuais do domínio. |
| Diálogos perderem comportamento | Reutilizar Base UI e exercitar foco, fechamento, carga tardia e confirmação crítica. |
| Supor que todo arquivo é uma página ativa | Validar importação e renderização; conferir com navegação e condições do shell. |
| Reativar envios/consultas na revisão | Fixtures e isolamento de efeitos; nenhuma montagem visual deve disparar ação de negócio nova. |

## 12. Situação desta entrega

- [x] Buscar atualizações e avançar a developer local sem misturar alterações da branch de trabalho.
- [x] Identificar o commit analisado e revalidar rotas, componentes e novidades de Alertas.
- [x] Preparar inventário estático, lacunas, estrutura proposta e sequência de migração.
- [x] Entregar o planejamento em Markdown.
- [x] Preparar o plano, o manual visual vigente e o protótipo aprovado em checkout baseado na developer (parte documental da etapa 0).
- [ ] Capturar bases autenticadas por rota e perfil para concluir integralmente a etapa 0.
- [ ] Implementar as etapas 1–10.
- [ ] Executar a matriz de aceitação completa nas páginas migradas.

Os itens pendentes acima são trabalho futuro planejado, não etapas de implementação iniciadas nesta entrega.

## Apêndice A — Inventário de arquivos de apresentação da developer

Cobertura estática de todos os `.tsx` em `app/`; uma linha pode conter componentes internos e não equivale a uma rota. A coluna UI lista imports diretos de `components/ui`. As tags contam declarações nativas no arquivo (B/I/S/T = button/input/select/table). Modelos `.ts`, CSS e dependências precisam ser consultados junto ao consumidor durante a migração.

| Arquivo | Componentes exportados | UI importada | B/I/S/T |
| --- | --- | --- | --- |
| `app/agenda-view.tsx` | SuggestionsDialog, AgendaView | badge, button, dialog, input, label, select | 2/6/0/0 |
| `app/alert-center.tsx` | AlertCenter | button | 0/0/0/0 |
| `app/alert-test-panel.tsx` | AlertTestPanel | button | 0/2/1/0 |
| `app/amendment-author-select.tsx` | AmendmentAuthorSelect | — | 0/1/2/0 |
| `app/amendment-breadcrumb.tsx` | nextAmendmentTrail, AmendmentBreadcrumb | — | 1/0/0/0 |
| `app/amendment-card-program.tsx` | AmendmentCardProgram | — | 0/0/0/0 |
| `app/amendment-conflicts-panel.tsx` | AmendmentConflictsPanel | button | 0/0/0/0 |
| `app/amendment-detail-navigation.tsx` | AmendmentDetailNavigation | — | 2/0/0/0 |
| `app/amendment-detail-pagination.tsx` | AmendmentDetailList | — | 0/0/0/0 |
| `app/amendment-document-view.tsx` | AmendmentDocumentView | button | 2/0/0/0 |
| `app/amendment-dossier-view.tsx` | AmendmentDossierView | — | 2/0/0/0 |
| `app/amendment-financial-summary.tsx` | AmendmentFinancialSummary | — | 0/0/0/0 |
| `app/amendment-notification-button.tsx` | AmendmentNotificationButton | button | 0/0/0/0 |
| `app/amendment-number-link.tsx` | AmendmentNumberLink, AmendmentLimitSummary | — | 1/0/0/0 |
| `app/amendment-program-filter.tsx` | AmendmentProgramFilter | — | 0/0/0/0 |
| `app/amendment-raw-payloads.tsx` | archivedFnasPayload, officialEvidencePage, formatOriginalPayload, siopRecordFromOriginalPayload, AmendmentRawPayloads | — | 2/0/0/0 |
| `app/amendment-report-autocomplete.tsx` | AmendmentReportAutocomplete | button, combobox | 0/0/0/0 |
| `app/amendment-report-hierarchy.tsx` | AmendmentReportObservations, AmendmentReportHierarchy | button | 0/0/0/0 |
| `app/amendment-report-table.tsx` | AmendmentReportTable | — | 2/0/0/1 |
| `app/amendment-result-card.tsx` | AmendmentResultCard | dialog | 7/0/0/0 |
| `app/amendment-siop-record-tooltip.tsx` | parseSiopRecordId, SiopRecordIdTooltip | tooltip | 0/0/0/0 |
| `app/amendment-timeline-modal.tsx` | AmendmentTimelineModal | dialog | 1/0/0/0 |
| `app/amendment-votes-panel.tsx` | AmendmentVotesPanel | button | 0/0/0/1 |
| `app/amendments-alerts-page.tsx` | AmendmentsAlertsPage | button | 0/0/0/0 |
| `app/amendments-beneficiary-modal.tsx` | AmendmentsBeneficiaryModal | dialog | 0/0/0/0 |
| `app/amendments-beneficiary-profile.tsx` | readBeneficiaryProfile, CnpjProfileLink, CompanyNameFallback, AmendmentsBeneficiaryModal, AmendmentsBeneficiariesPage | dialog | 2/2/0/0 |
| `app/amendments-collective-view.tsx` | CollectiveResultCard, collectiveBeneficiaryProfile, CollectiveCard, CollectiveAmendmentsView | button, dialog, skeleton | 6/0/0/2 |
| `app/amendments-consultation-header.tsx` | AmendmentsConsultationHeader | — | 0/0/0/0 |
| `app/amendments-dashboard-disclosure.tsx` | DashboardDisclosure | — | 1/0/0/0 |
| `app/amendments-dashboard-layout.tsx` | AmendmentsDashboardBanner, AmendmentsSectionContainer | — | 0/0/0/0 |
| `app/amendments-dashboard.tsx` | AmendmentsDashboard | button, dialog | 10/5/6/0 |
| `app/amendments-insight-charts.tsx` | AmendmentsInsightCharts | — | 1/0/0/1 |
| `app/amendments-map.tsx` | AmendmentsMap | — | 3/1/0/0 |
| `app/amendments-navigation.tsx` | AmendmentsNavigation | — | 0/0/0/0 |
| `app/amendments-siop-settings.tsx` | siopActivationLabel, AmendmentsSiopSettings | — | 2/3/2/0 |
| `app/amendments-tracking-page.tsx` | AmendmentsTrackingPage | sheet | 10/3/1/0 |
| `app/amendments-view.tsx` | AmendmentsView | — | 0/0/0/0 |
| `app/bb-bank-settings.tsx` | BbBankSettings | button, input | 0/0/1/0 |
| `app/bb-pix-sandbox-view.tsx` | BbPixSandboxView | button, dialog, input | 1/1/3/2 |
| `app/candidate-territory-dialog.tsx` | CandidateTerritoryDialog | button, dialog | 0/0/1/1 |
| `app/compliance-view.tsx` | ComplianceView | button, input | 0/0/0/0 |
| `app/election-results-view.tsx` | ElectionResultsView | badge, button, input | 2/0/4/1 |
| `app/finance-view.tsx` | FinanceView | badge, button, dialog, input, label, select, textarea | 1/2/6/0 |
| `app/fns-local-validation-view.tsx` | FnsLocalValidationView | button, input | 0/0/0/0 |
| `app/instagram-analytics-settings.tsx` | InstagramAnalyticsSettings | badge, button, input, textarea | 0/0/0/0 |
| `app/layout.tsx` | RootLayout | — | 0/0/0/0 |
| `app/legal-pages.tsx` | PrivacyPolicyPage, DataDeletionPage | — | 0/0/0/0 |
| `app/legislative-research-view.tsx` | LegislativeResearchView | button, input | 1/0/0/0 |
| `app/mandate-agenda.tsx` | MandateAgenda | — | 4/1/1/0 |
| `app/mandate-alerts.tsx` | MandateAlerts | — | 10/4/1/0 |
| `app/mandate-content.tsx` | MandateCommunication, MandateLegislativeActivity, MandateProposals | — | 7/4/3/0 |
| `app/mandate-geography.tsx` | GeometryMap, StatePicker | — | 2/0/0/0 |
| `app/mandate-overview.tsx` | MandateOverview | button | 0/0/0/0 |
| `app/mandate-portrait.tsx` | MandatePortrait | — | 1/0/0/0 |
| `app/mandate-territory.tsx` | MandateTerritory | — | 4/1/2/0 |
| `app/mandate-web-news.tsx` | MandateWebNews | — | 2/2/0/0 |
| `app/mobiliza-import-dialog.tsx` | MobilizaImportDialog | badge, button, dialog | 0/1/0/0 |
| `app/music-events-view.tsx` | MusicEventsView | badge, button, dialog, input, label, select | 0/0/0/0 |
| `app/page.tsx` | Composição local / reexport | — | 0/0/0/0 |
| `app/parliamentarian-select.tsx` | ParliamentarianSelect | — | 1/0/4/0 |
| `app/platform-admin-view.tsx` | PlatformAdminView | badge, button, dialog, input | 0/0/6/1 |
| `app/production-page.tsx` | ProductionPage | alert-dialog, avatar, badge, button, dialog, input, label, progress, radio-group, select, textarea, tooltip | 6/1/7/3 |
| `app/reimbursements-view.tsx` | ReimbursementsView | button, input, textarea | 0/1/1/0 |
| `app/strategy-view.tsx` | StrategyView | badge, button, input, textarea | 2/0/0/0 |
| `app/sunday-masses-view.tsx` | SundayMassesView | badge, button, dialog, input, label, select | 2/2/0/0 |
| `app/territory-map-view.tsx` | TerritoryMapView | badge, button, input, select, textarea | 2/0/0/0 |
| `app/transfer-programs-view.tsx` | TransferProgramsView | accordion, button, calendar, dialog, input, popover, skeleton | 3/0/5/0 |
| `app/weekday-masses-view.tsx` | WeekdayMassesView | badge, button, dialog, input, label, select | 0/0/0/0 |
| `app/whatsapp-assistant-settings.tsx` | WhatsAppAssistantSettings | button, input | 0/6/1/0 |

## Apêndice B — Declarações de diálogos e confirmações

Todos os títulos `DialogTitle` e `AlertDialogTitle` encontrados em `app/*.tsx`. Títulos com expressões são indicados como dinâmicos. A mesma composição pode ter vários estados e variantes, e arquivos legados podem não estar montados.

| Arquivo | Títulos declarados |
| --- | --- |
| `app/agenda-view.tsx` | Título dinâmico (ver composição); Editar data e local; Mobilização para o evento |
| `app/amendment-result-card.tsx` | Título dinâmico (ver composição) |
| `app/amendment-timeline-modal.tsx` | Título dinâmico (ver composição) |
| `app/amendments-beneficiary-modal.tsx` | Título dinâmico (ver composição) |
| `app/amendments-beneficiary-profile.tsx` | Título dinâmico (ver composição) |
| `app/amendments-collective-view.tsx` | Título dinâmico (ver composição) |
| `app/amendments-dashboard.tsx` | Relatório em PDF |
| `app/bb-pix-sandbox-view.tsx` | Título dinâmico (ver composição); Título dinâmico (ver composição); Título dinâmico (ver composição); Título dinâmico (ver composição) |
| `app/candidate-territory-dialog.tsx` | Título dinâmico (ver composição) |
| `app/finance-view.tsx` | Título dinâmico (ver composição); Recursos e limites; Novo abastecimento; Novo veículo |
| `app/mobiliza-import-dialog.tsx` | Importar base do Mobiliza |
| `app/music-events-view.tsx` | Endereço da paróquia ou capela |
| `app/platform-admin-view.tsx` | Título dinâmico (ver composição); Título dinâmico (ver composição) |
| `app/production-page.tsx` | Cadastro concluído; Novo apoiador ou eleitor; Título dinâmico (ver composição); Comunicação manual da equipe musical; Enviar para todos os selecionados?; Título dinâmico (ver composição); Título dinâmico (ver composição); Disparar o modelo aprovado?; Título dinâmico (ver composição); Título dinâmico (ver composição); Título dinâmico (ver composição); Título dinâmico (ver composição); Título dinâmico (ver composição); Cadastrar grupo do WhatsApp |
| `app/sunday-masses-view.tsx` | Horários de domingo; Mobilizar para as missas de domingo |
| `app/transfer-programs-view.tsx` | Título dinâmico (ver composição); Título dinâmico (ver composição) |
| `app/weekday-masses-view.tsx` | Horários durante a semana |

## Apêndice C — Primitivas e referências diretas

| Módulo existente | Arquivos com import direto | Ação inicial |
| --- | --- | --- |
| `components/ui/accordion.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/alert-dialog.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/alert.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/aspect-ratio.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/attachment.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/avatar.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/badge.tsx` | 12 | Revisar e adaptar com seus consumidores |
| `components/ui/breadcrumb.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/bubble.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/button-group.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/button.tsx` | 46 | Revisar e adaptar com seus consumidores |
| `components/ui/calendar.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/card.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/carousel.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/chart.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/checkbox.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/collapsible.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/combobox.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/command.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/context-menu.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/dialog.tsx` | 18 | Revisar e adaptar com seus consumidores |
| `components/ui/direction.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/drawer.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/dropdown-menu.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/empty.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/field.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/hover-card.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/input-group.tsx` | 2 | Revisar e adaptar com seus consumidores |
| `components/ui/input-otp.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/input.tsx` | 23 | Revisar e adaptar com seus consumidores |
| `components/ui/item.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/kbd.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/label.tsx` | 9 | Revisar e adaptar com seus consumidores |
| `components/ui/marker.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/menubar.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/message-scroller.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/message.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/native-select.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/navigation-menu.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/pagination.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/popover.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/progress.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/radio-group.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/resizable.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/scroll-area.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/select.tsx` | 7 | Revisar e adaptar com seus consumidores |
| `components/ui/separator.tsx` | 4 | Revisar e adaptar com seus consumidores |
| `components/ui/sheet.tsx` | 2 | Revisar e adaptar com seus consumidores |
| `components/ui/sidebar.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/skeleton.tsx` | 3 | Revisar e adaptar com seus consumidores |
| `components/ui/slider.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/spinner.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/switch.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/table.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/tabs.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/textarea.tsx` | 7 | Revisar e adaptar com seus consumidores |
| `components/ui/toast.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/toggle-group.tsx` | 0 | Conferir dependências indiretas antes de migrar ou remover |
| `components/ui/toggle.tsx` | 1 | Revisar e adaptar com seus consumidores |
| `components/ui/tooltip.tsx` | 3 | Revisar e adaptar com seus consumidores |

### Integridade da referência visual

Protótipo original consultado: `biblioteca-2.html`, SHA-256 `744f663087926a23731487d02968e5b0b783e18a560e267653d932835e5a0a80`. A cópia versionada difere somente no link de navegação descrito na atualização da etapa 0. O artefato não é código de produção da developer.
