# Mandato Prime — inventário para a consolidação em TEST

**Etapa 1 aprovada e registrada no commit `e264061`. Revisão do planejamento solicitada pelo usuário na etapa 2.** A referência é `stitch_design_system_component_library(4).zip`: 39 HTMLs, dos quais 33 são telas de produto, um é o shell e cinco são catálogos de componentes. A estrutura, a hierarquia e o design system integral do Stitch orientam as páginas de uma SPA React/Vite. A referência visual é o conjunto de HTMLs e o arquivo `mandato_prime_design_system.md` incluídos nesse ZIP. [ADR de frontend](../adr/ADR-008-frontend-spa-react-vite.md) · [Escopo visual vigente](../../DESIGN.md#consolidação-stitch-em-test)

## Adoção integral do design system do ZIP

A consolidação adota as cores, fontes, escala tipográfica, iconografia, dimensões, espaçamentos, formas, sombras, transparências, texturas, estados, animações e temas apresentados no ZIP. Componentes funcionais reaproveitados recebem a apresentação Stitch. As páginas adicionais, incluindo implantação e faturamento, usam a mesma biblioteca visual.

| Aspecto | Referência para implementação e revisão |
| --- | --- |
| Fundações | `tokens_typography_soft_premium/code.html` e `mandato_prime_design_system.md`. Temas Glacial Slate e Deep Space Navy, títulos Plus Jakarta Sans, interface Inter, identificadores Source Code Pro e números tabulares. |
| Componentes | Os cinco catálogos de átomos/moléculas, tokens/tipografia, botões/interações, controles/inputs e cards/containers do ZIP. Extrair os componentes reutilizáveis com seus tamanhos, estados e variantes. |
| Profundidade | Canvas atmosférico, shell de vidro jateado, cards translúcidos, contornos iluminados e overlays, conforme CSS e composição das referências. |
| Shell | `app_shell_mandato_prime/code.html`, com dimensões, navegação, ícones e controles do ZIP. Incorporar voltar, histórico e indicador Beta na mesma linguagem visual. |
| Movimento | Curvas, durações e transições do ZIP, com suporte à preferência de redução de movimento. |
| Telas | Os 33 HTMLs definem a composição e a hierarquia de cada página. Funcionalidades adicionadas seguem as variantes da biblioteca Stitch. |
| Fidelidade | A revisão compara a implementação com os catálogos e telas originais nos dois temas e em larguras desktop e celular. Divergências entre o guia genérico e o HTML específico devem ser registradas com a referência usada antes da aprovação. |

A primeira prévia da etapa 2, em `stitch-shell-preview.html`, foi apresentada com a base visual do Console. Ela precisa ser refeita conforme esta revisão antes da aprovação da etapa. A cópia estática original do ZIP continua sendo a referência de comparação.

## Etapas e aprovações

| Etapa | Entrega para revisão | Estado |
| --- | --- | --- |
| 1 | Inventário, módulos, rotas e contratos | Aprovada, commit `e264061`; esta revisão atualiza a direção visual. |
| 2 | Biblioteca visual integral do ZIP e shell React compartilhado, dois temas, navegação responsiva e estados | Aprovada, commit `516bbbe`; variantes ainda exigem conferência visual. |
| 3 | Clientes dos contratos com interceptação `env === TEST`, JSONs sintéticos e uma tela representativa | Aprovada, commit `4c64992`; cobertura representativa de C07. |
| 4 | Login, convite e onboarding conforme C01/C02/C10 | Prévia TEST aprovada; testes novos adiados e integração real pendente. |
| 5 | Console Superadmin, planos, implantação e faturamento | Prévia C10 em TEST aprovada pelo usuário; integração real e testes novos permanecem pendentes conforme escopo. |
| 6 | Equipe, permissões canônicas, integrações e perfil do assessor | Pendente. |
| 7 | Orçamento e emendas | Pendente. |
| 8 | Legislativo | Pendente. |
| 9 | Carômetro, perfil, dossiê e recepção | Pendente. |
| 10 | Agenda, eventos, ata, portaria e inscrição pública | Pendente. |
| 11 | Comunicação e campanhas de pesquisa | Pendente. |
| 12 | Páginas complementares e relatórios | Pendente. |
| 13 | Revisão integrada dos percursos, dados TEST, temas e responsividade | Pendente. |

Cada etapa exige revisão e aprovação explícita para avançar. Cada aprovação resulta em um commit da entrega aprovada. A implementação desta revisão visual integra a etapa 2. Os contratos locais continuam definindo entradas, respostas, erros, permissões e estados de domínio. Em TEST, o cliente recebe os dados sintéticos em JSON pela camada de requisição antes do acesso à rede. Fotos permanecem com a função desativada conforme o escopo aprovado.

### Entrega visual da etapa 2

Os rótulos do menu lateral permanecem montados durante a expansão e o recolhimento. A abertura combina transição de largura com fade de 160 ms após um atraso de 40 ms. No fechamento, o texto desaparece em 110 ms antes do recolhimento de largura e altura em 200 ms, evitando corte das letras. Submenus acompanham a animação e ficam inertes enquanto recolhidos. A preferência de redução de movimento mantém a troca imediata, inclusive sem atrasos.

O alinhamento dos ícones usa uma coluna fixa, com o mesmo padding durante a expansão e o recolhimento. Os rótulos possuem posição independente e fade de abertura com atraso de 80 ms. Isso mantém os ícones estáveis enquanto os textos desaparecem.

As animações da prévia usam a curva de entrada do ZIP, com 120 ms para estados, 200 ms para menus e hover, 280 ms para entrada de superfícies e modal e 150 ms para saída do modal. O conteúdo permanece montado até o fechamento concluir. Cards têm entrada com pequenos atrasos, reflexo e elevação de 2 px no hover. Botões têm resposta de pressão. O indicador de carregamento gira enquanto a demonstração está ocupada. A navegação anima a entrada do conteúdo. A preferência de redução de movimento elimina animações e deslocamentos.

Por solicitação do usuário durante a revisão, cards, painéis, menu lateral e modais recebem iluminação radial suave no canto superior esquerdo combinada a um gradiente diagonal. No tema claro, a superfície transita de branco a azul gelo. No escuro, transita de azul profundo a navy. Cards intensificam discretamente o reflexo no hover, respeitando a preferência de redução de movimento. Os valores estão centralizados nos tokens de superfície da prévia.

A entrada `firebase-app/stitch-shell-preview.tsx` usa React Router com URLs por hash para que os links diretos desta prévia sejam resolvidos pela entrada HTML separada. A configuração de tema e as superfícies foram extraídas do HTML original do shell para `components/stitch/theme.cjs` e `components/stitch/zip-surfaces.css`. A altura fixa de exportação foi adaptada à altura da janela. A aparência incorpora as três fontes e Material Symbols do ZIP, carregados pelo Google Fonts como na referência.

O catálogo React apresenta cores e tipografia, badges, botões, campos, checkbox, seleção de datas, arquivos, slider, cards, painel expansível e modal. A extração integral de todas as variantes dos cinco catálogos ainda precisa de conferência visual antes do aceite da biblioteca. O shell demonstra os quatro módulos, submenus de eventos, QRCode Avulso, retorno, histórico, exercício e selo Beta com instante da compilação. Os destinos de domínio exibem um slot de conteúdo para os lotes seguintes. O menu desta revisão mostra o inventário visual, com autorização a conectar nos lotes de contratos.

O build isolado `vite build --config stitch-preview.vite.config.ts` passou. A página carregou no navegador e a troca para o tema Deep Space Navy foi conferida. A revisão mobile completa, a comparação de todas as variantes com o ZIP e a aprovação do usuário permanecem pendentes. Este registro descreve a base disponível para revisão.

### Etapa 3 em andamento

A leitura representativa usa `ContractSource.request` com C07 v1 `listLeaders`, dados sintéticos em `app/stitch-test/leaders.json` e seleção de fonte em `lib/stitch-contract-source.ts` quando o modo Vite é `test`. O adaptador valida versão, ação, campos, filtros, grant e âncora, devolvendo a projeção paginada do contrato. Há um transporte Firebase de carregamento dinâmico para uso por uma sessão autorizada; a página de prévia permanece habilitada somente em modo TEST. O Carômetro inclui filtro por cargo, paginação e estados de carregamento, vazio e erro. O cadastro simplificado usa `createLeader`, operação idempotente e dados mantidos em memória até recarregar. O adaptador aceita os campos do C07 e separa registros por gabinete e raiz simulados. A interface permite alternar entre dados disponíveis, indisponibilidade, resposta incompatível e acesso negado. A confirmação do cadastro exige um recibo válido.

Verificação local pontual com dados sintéticos cobriu paginação, filtro, entrada inválida, negação de grant, separação entre gabinetes e raízes, repetição concorrente, conflito de idempotência, proteção dos contatos na listagem, cenários de erro e seleção do transporte TEST sem chamar o transporte externo. O build TEST passou. A simulação ainda não representa os fluxos de outros domínios ou todos os aspectos operacionais da autorização C07; esses fluxos devem ser confrontados com seus contratos em cada etapa.

### Entrada TEST iniciada

A rota de prévia `#/entrar` usa a máquina de sessão existente e consulta o C01 pela fronteira de requisição, selecionando em TEST as respostas sintéticas de `app/stitch-test/access.json` ou `platform-access.json` antes de importar Firebase. É possível escolher acesso disponível, credenciais inválidas, perfil bloqueado, serviço indisponível ou resposta incompatível, alternar os temas e encerrar a sessão simulada. No cenário de gabinete padrão, qualquer e-mail e senha preenchidos produzem identidade sintética; no cenário de administrador convidado, o e-mail deve coincidir com o vínculo simulado. A senha não é persistida. A prévia não chama Firebase Auth e não representa uma sessão real. Em TEST, as rotas operacionais só são apresentadas após a sessão sintética chegar a `ready-workspace`; a biblioteca visual permanece acessível, e sair limpa a sessão em memória. Este bloqueio visual não substitui autorização real nem a projeção de permissões C02 v2. Faltam integrar o acesso ao cliente de produção e completar a proteção de produção, convite, verificação, onboarding e troca de identidade dos contratos C01/C02/C10. O build TEST, o teste existente da máquina de sessão e os testes dos cenários sintéticos passaram; entrada, saída, acesso direto e alternância de tema foram conferidos no navegador.

### Console da plataforma em andamento

A rota `#/plataforma`, acessível a partir do cenário de superadmin, apresenta consultas C10 v1 de mandatos/convites, planos e faturas por meio de `mandatoPlatformBilling` e dados sintéticos em `app/stitch-test/platform.json`. A resposta é validada antes da exibição e há cenários TEST para vazio, falha, negação e resposta incompatível. O resumo usa somente resultados confirmados; registros manuais não são descritos como liquidação bancária. A consulta de faturas aceita intervalo de até 12 competências, gabinete e situação, com totais do filtro. O console usa a estrutura visual do ZIP, mas não promete acesso irrestrito a gabinetes nem recuperação de links antigos: suporte depende de autorização específica e links só são retornados no momento da emissão. O build TEST passou; gabinete e planos foram conferidos no navegador, inclusive troca de tema. Testes novos permanecem adiados a pedido do usuário. Criação e edição de planos usam `listPermissionCatalog` e `savePlan`, teto de ações do catálogo canônico, confirmação de recibo, revisão e idempotência; os dados criados são mantidos em memória até a recarga. Um plano sintético foi criado na interface para conferência. A implantação TEST consulta um catálogo sintético, exige CPF com dígitos verificadores e revisão dos termos, cria o gabinete em memória e apresenta o link somente na resposta de emissão. Detalhes consultam `getDeployment` e permitem reemitir o convite com revisão. O convite emitido pelo console compartilha estado com a ativação dentro da mesma aba TEST: aceite atualiza o gabinete, reemissão ou cancelamento invalida o convite anterior e o acesso convidado usa o vínculo e teto do plano. O estado não atravessa abas nem sobrevive à recarga; nenhum e-mail é enviado. Um gabinete sintético foi criado e seus detalhes foram abertos no navegador. Detalhes permitem configurar e ativar implantações e cancelar com motivo e confirmação; o cancelamento preserva o registro e revoga o convite pendente no estado TEST. A consulta de faturamento oferece geração de cobrança, histórico, registro manual de pagamento e estorno integral, com revisão e recibos; foi conferido no navegador um estorno seguido de pagamento parcial. A troca de plano oferece prévia de ações, perfis e membros afetados, revisão e competência futura; o reajuste mantém a próxima cobrança elegível no preço anterior e aplica o novo preço ao vencimento seguinte. Ambas as operações preservam cobranças já emitidas. O suporte TEST permite iniciar sessão temporária para gabinete ativo, com justificativa e permissões de consulta de equipe e perfis, e encerrá-la; o token permanece em memória. As consultas de suporte permitem carregar páginas adicionais e revalidam a sessão e a revisão de política antes de acrescentar resultados. Foram conferidos no navegador a troca, o reajuste e a abertura e o encerramento de suporte. O fluxo de convite do console não é compartilhado entre abas e não comprova a implementação remota de revogação, expiração ou uso único. Operações C10 com resultado incerto mantêm o UUID em memória e oferecem `inspectOperation`; enquanto houver pendência, novas alterações C10 ficam bloqueadas. Após recarga, o estado TEST é reiniciado. A integração real e a verificação completa da cobertura contratual permanecem pendentes. Os testes novos foram adiados a pedido do usuário; a etapa 5 continua em andamento.

### Cobertura apresentada para revisão da etapa 5

| Grupo | Disponível na prévia TEST |
| --- | --- |
| Gabinetes | Listagem C10, catálogo sintético de identidade, criação com revisão de termos, detalhe validado, configuração, ativação e cancelamento com motivo preservado. |
| Convites | Emissão/reemissão, link na resposta, aceite e vínculo compartilhados na mesma aba; revogação e expiração consultadas no estado em memória. |
| Planos | Catálogo canônico de ações, criação/edição/arquivamento, histórico de termos, troca com prévia de impacto e reajuste por seleção explícita. |
| Faturamento | Filtro de até 12 competências, gabinete/situação, totais, geração, detalhe, pagamento manual e estorno integral. |
| Suporte C02 | Prazo e justificativa, seleção de permissões de leitura, consultas paginadas de equipe/perfis, expiração e encerramento. |
| Resultado incerto C10 | UUID mantido em memória, bloqueio de novas alterações e consulta manual do recibo. |

Limites da revisão: estado reiniciado ao recarregar e restrito à aba; identidade e catálogo são sintéticos; backend, Auth e App Check reais não foram integrados ou verificados. Os gabinetes anteriores ao C10 conservam sua interface original e não foram migrados para esta prévia. Os testes automatizados novos continuam adiados por solicitação expressa do usuário. O build TEST, a verificação TypeScript dos arquivos do console e a documentação passaram. O histórico de termos e o motivo de cancelamento agora são exibidos no detalhe; reemitir um convite expirado também atualiza a prontidão mostrada. A entrega em TEST foi aprovada pelo usuário. Registrar esta etapa em commit e seguir a etapa 6 em chat próprio, preservando os limites de integração e testes descritos acima.

### Entrada de administração da plataforma em TEST

O cenário sintético de superadmin usa uma resposta C01 v1 própria, com `platform.enter`, sem gabinete vinculado e sem `workspace`. A entrada abre um destino provisório da plataforma, enquanto a tentativa de abrir uma área de gabinete não cria vínculo nem seleção implícita. O console funcional pertence à etapa 5. A prévia também oferece os erros C01 de conta sem vínculo e gabinete indisponível. A abertura da plataforma foi conferida no navegador; os testes automatizados novos foram adiados por solicitação do usuário.

### Convite C10 em TEST

A prévia `#/ativar-mandato` simula a inspeção e o aceite da Callable `mandatoDeploymentActivation` conforme C10 v1.9. O destinatário sintético vem de JSON, o token é gerado em memória e as requisições usam uma fronteira que seleciona o transporte TEST antes de importar Firebase. A tela bloqueia o e-mail retornado, oferece criação de senha ou entrada, exige uma confirmação de e-mail explicitamente simulada e valida o recibo antes de mostrar o resultado. O aceite simulado distingue gabinete ativo de implantação incompleta; cenários adicionais cobrem convite indisponível, destinatário ausente e falha de serviço. O armazenamento e os recibos duram apenas enquanto a prévia permanece montada.

O build TEST e os testes locais de sessão e convite passaram; o caminho de aceite com implantação pronta foi verificado no navegador. A inspeção consulta C02 legado apenas depois de C10 retornar indisponível; falhas de infraestrutura interrompem o fluxo. A prévia também simula o aceite legado, o onboarding restrito por revisão e requisitos, e a retomada C10 após preparação administrativa simulada. Foram executados testes locais dos recibos, idempotência, bloqueio por revisão e prontidão; o percurso legado até a ativação foi conferido no navegador. Não há cadastro no Firebase, envio de e-mail, validação de App Check ou backend integrado. A prévia isolada gera link TEST sintético; os convites criados no console usam um fluxo distinto com estado compartilhado na mesma aba. Recarregar ou abrir em outra aba reinicia o estado, de modo que nenhum dos links comprova o comportamento remoto e nenhum é um convite de produção. A prévia não cria identidade real. A prévia agora consulta uma projeção C02 v2 sintética antes de montar a página implementada do Carômetro; valida o gabinete, restringe destinos e permissões, revalida ao navegar, voltar à aba, receber negação e a cada 60 segundos, e fecha o conteúdo durante falhas ou consultas. O cadastro respeita a ação de escrita; a biblioteca visual mantém seu catálogo independente. Há cenários TEST para consulta, nenhum destino, negação, indisponibilidade e resposta incompatível. A checagem no navegador cobriu o cenário somente leitura. Os novos testes automatizados desta projeção foram adiados por solicitação do usuário. A projeção de produção, a identidade real e a validação integrada continuam pendentes e não são cobertas pela prévia TEST. Os testes automatizados adicionais ficam para etapa posterior conforme solicitado.


As rotas abaixo são propostas para a entrada consolidada. Elas usam os caminhos do produto quando o destino é equivalente. A análise cruza o [catálogo C02](../../lib/mandato-navigation-v2.ts), as [rotas em uso](../../lib/app-routes.ts), a [prévia atual](../../firebase-app/political-preview.tsx) e os contratos locais. A matriz de [requisitos](mandato-prime-requirements-matrix.md) liga os domínios a seus RFs. A matriz de [permissões](mandato-prime-permission-matrix.md) define as ações aplicáveis a cada operação de gabinete.

## Entrada e Gestão do Gabinete

| Nº | Tela do ZIP | Rota ou posição proposta | Contrato local e escopo |
| --- | --- | --- | --- |
| 1 | Login e seleção de mandato | `/entrar` | C01 v1 resolve sessão, gabinete vinculado ou acesso à administração da plataforma. A jornada segue o vínculo atual do assessor. |
| 2 | Console Superadmin e links | `/administracao-plataforma/gabinetes`, `/planos`, `/faturamento` e `/suporte` sob a mesma base | C02 e C10 v1.9, com acesso global explícito. Incluir implantação com identidade oficial, CPF do parlamentar, plano, exercício, integração, destinatário, vencimento e valor negociado. Preservar convites, cancelamento com histórico, permissões por módulo e ação, faturamento por competência, pagamento manual, estorno, reajuste e troca de plano com prévia de impacto. O console legado conserva as operações aplicáveis aos gabinetes anteriores ao C10. |
| 3 | Onboarding do mandato | `/ativar-mandato`, entrada pelo fragmento do convite | C01/C02 e C10 v1.9. Inspeção do convite, e-mail preenchido e bloqueado quando disponível, criação de senha ou entrada com conta existente, verificação de e-mail e aceite. Gabinete pronto é ativado no aceite. Implantação incompleta conserva acesso restrito e permite retomada. Cobrir convite expirado/reemitido e reutilização de administrador de gabinete cancelado quando elegível. |
| 4 | Equipe e permissões | `/gabinete/equipe` | C02 v2 e teto C10. Membros, convites, perfis personalizados e atribuições. Acesso efetivo resulta das ações dos perfis ativos dentro do plano e do escopo. |
| 5 | Certificado A1 e APIs | `/integracoes` | C03 v1. Estado por fonte, última tentativa e último retrato válido. Configuração e teste GraphQL conforme o contrato. SOAP/A1 de orçamento sinalizado como indisponível enquanto sem conector. |
| 6 | Meu perfil e QR do assessor | `/meu-perfil` | C02/C07. Perfil próprio e gestão da credencial de captação. Controles de sessões e vínculo de QR do assessor a evento precisam de suporte específico. |
| 7 | Cartão mobile do QR do assessor | `/captacao/:token`, público | C07 v1. Formulário mínimo e recibo pela credencial, com origem resolvida no serviço. Município, assunto e ação de WhatsApp dependem da operação que os autorize. |

Fontes: [C01](mandato-prime-access-contract.md), [C02](mandato-prime-governance-contract.md), [C03](mandato-prime-integrations-contract.md), [C07](mandato-prime-political-contract.md), [C10](mandato-prime-platform-billing-contract.md), [onboarding atual](../../app/governance/mandato-onboarding-page.tsx) e [administração atual](../../app/platform/platform-admin.tsx).

## Orçamento

| Nº | Tela do ZIP | Rota ou posição proposta | Contrato local e escopo |
| --- | --- | --- | --- |
| 8 | Dashboard executivo | `/emendas` | C05 v1. Indicadores, funil, faixas, território, ministérios e cobertura no recorte. Posição carrega separadamente. |
| 9 | Posição na Câmara | `/emendas/posicao` | C05 v1. Universo, período, posição publicada, empates e simulação identificada. Cobrir exercício sem posição. |
| 10 | Consulta e filtros de emendas | `/emendas/consulta` | C04. Cards/tabela, filtros combinados, paginação, exportação no mesmo recorte e abertura dos detalhes. |
| 11 | Acompanhamento em Kanban | `/emendas/acompanhamento` | C04. Quadro/lista, movimento com alternativa ao arraste, etapa interna, anotações, revisão e recibo. |
| 12 | Alertas de execução | `/emendas/alertas-emendas` | C04. Filtros, leitura individual, evidência e navegação à emenda. Causas como CAUC dependem de evidência da fonte. |
| 13 | Beneficiários e entidades | `/emendas/beneficiarios?cnpj=…&exercicio=…` | C04. Consulta, perfil/modal, CNPJ e exercício, valores atribuíveis e cobertura. |
| 14 | Empenhos e ordens bancárias | Seção do dossiê em `/emendas/consulta` | C04. NE e OB por emenda, beneficiário, espécie e fonte. Consulta transversal e exportação própria dependem de contrato de lista. |
| 15 | Detalhe unificado da emenda | `/emendas/consulta?exercicio=…&emenda=…` | C04/C07. Resumo, timeline, fontes, conflitos, LOA e vínculos autorizados. Manter dado oficial, registro do gabinete, pagamento publicado e crédito bancário com seus significados próprios. |
| 16 | Mandato Coach | `/coach` | C09 v1. Perguntas de conferência e referências do recorte. Narrativa livre, previsão e execução de ações ficam pendentes. |

Fontes: [C04](../modules/amendments.md), [Acompanhamento](mandato-prime-tracking-design.md), [C05](mandato-prime-budget-contract.md) e [C09](mandato-prime-briefs-contract.md).

## Legislativo

| Nº | Tela do ZIP | Rota ou posição proposta | Contrato local e escopo |
| --- | --- | --- | --- |
| 17 | Produção e tramitação | `/legislativo/producao` na prévia unificada | C06 v1. Produção oficial por parlamentar, exercício e relação, histórico e cobertura por fonte. Usar esse caminho para evitar colisão com a página legada de planos eleitorais em `/propostas`. |
| 18 | Monitoramento por tema | `/propostas/monitores` | C06 v1. Configuração, baseline, execução, fontes e itens novos. A prévia anterior em `/monitoramento-legislativo` aponta ao mesmo fluxo quando migrada. Disparo externo depende de transporte. |
| 19 | Nova proposição interna | `/propostas/minutas`, com criação contextual | C06 v1. Minuta interna com revisão, estado e histórico. Protocolo externo permanece pendente. Esta tela é distinta da página legada de propostas eleitorais. |

Fonte: [C06](mandato-prime-legislative-contract.md).

## Atuação Política

| Nº | Tela do ZIP | Rota ou posição proposta | Contrato local e escopo |
| --- | --- | --- | --- |
| 20 | Diretório e carômetro | `/liderancas`, menu **Carômetro** | C07 v1. Busca, filtros contratados, cartões/lista e miniaturas que abrem o perfil. Filtros por vínculos dependem de suporte próprio. |
| 21 | Cadastro de liderança | `/liderancas/nova`, aberto pelo Carômetro | C07 v1, incluindo `createLeader` sem conta Auth. Manter o campo de detalhamento de “Outra atuação” na especificação e confirmar representação do texto livre e dos demais campos da prévia antes de gravá-los. |
| 22 | Perfil e dossiê | `/liderancas/:id`, aberto pelo Carômetro e vínculos | C07 v1 para perfil, visitas, demandas e relações paginadas. Manter histórico em largura total e atalhos para evento. A prévia busca emendas por exercício/número, pede valor direcionado, soma no topo e exporta PDF/PPTX. Vínculo v1 grava a referência à emenda. Ainda faltam contrato para valor/total e confirmação de fonte e autorização dos dados do dossiê exportado. |
| 23 | Recepção | `/recepcao` | C07 v1 para projeção mínima e entrada idempotente na fila. Escolha de assessor, retirada só de quem aguarda, motivo no histórico e ação “Recolocar” são ajustes da prévia a levar para revisão do contrato. Fotos permanecem desativadas. |
| 24 | Agenda e gestão de eventos | `/eventos` | C08 v1. Eventos em submenu com Agenda Oficial, Portaria, Comunicação e Pesquisas. QRCode Avulso permanece fora do agrupamento. |
| 25 | Portaria e check-in | `/eventos/portaria`, com evento selecionado | C08 v1. Lista de inscritos e check-in manual por inscrição, com recibo idempotente. Leitura de credencial QR individual fica pendente. |
| 26 | Inscrição pública via QR | `/inscricao/:token`, pública, clara e sem alternador de tema | C08 v1. Token opaco de convite, formulário, consentimento por finalidade e recibo. Reusar dados locais de preenchimento com edição e opção de apagar. Reconhecer cadastro existente por e-mail carece de operação adequada. |
| 27 | Cadastro de evento | Modal **Novo evento** em `/eventos` | C08 v1. Campos do evento e revisão. Solicitante, responsável, assessores e referências de emendas podem ser declarações textuais. Relações autorizadas exigem operação própria. |
| 28 | Acervo de fotos e busca facial | Destino reservado dentro de Eventos | C08 v1 tem acervo privado. A reativação, marcação múltipla e seleção com e-mail/retrato aguardam a etapa futura e a extensão C08 v2. Busca facial segue indisponível. |
| 29 | Comunicação segmentada e pesquisas | `/eventos/comunicacao`, `/eventos/pesquisas` e `/eventos/pesquisas/:id`. Resposta em `/pesquisa/:token`, pública | C08 v1 para preparar avisos e para formulários via `mandatoFeedback`. Expor somente **Pesquisa**, vinculada a evento ou avulsa. Formulário com dados obrigatórios e preenchimento local. Revisão de campanha exige dados completos e destinatários elegíveis na prévia. Seleção por evento/interesse, campanhas de envio e transporte aguardam contrato. Separar contagem de respostas da contagem de envios. |
| 30 | Resumo territorial e discurso | `/relatorios/territorial` | C09 v1. Briefing factual com recorte, fontes e cobertura. Rascunho generativo de discurso fica pendente. |
| 31 | Retrospectiva e relatórios | `/relatorios` | C09 v1. Relatório privado com recorte, evidências e exportação TXT/JSON/PDF. Recortes adicionais dependem do contrato. |
| 32 | Detalhe de evento e álbuns | `/eventos/:id`, aberto pela lista ou por vínculos | C08 v1. Detalhe, inscrições, QR de inscrição, links de portaria e pesquisas relacionadas. Sem item de menu próprio. Subálbuns e feed de fotos com pessoas marcadas entram quando o acervo for reativado. |
| 33 | Anotações do evento | Seção contextual em `/eventos/:id/anotacoes` | A prévia tem editor com Assunto tratado, Compromissos firmados e espaço para a assessoria. A gravação e o histórico das anotações precisam de operação própria. |

Fontes: [C07](mandato-prime-political-contract.md), [C08](mandato-prime-events-contract.md), [C09](mandato-prime-briefs-contract.md), [prévia de pessoas e recepção](../../app/political-screens/index.tsx) e [prévia de eventos](../../app/event-screens/index.tsx).

## Páginas do sistema que complementam o ZIP

| Área | Destinos | Base ou decisão |
| --- | --- | --- |
| Gestão do Gabinete | Central de alertas `/alertas` | Preservar leitura, origem e links, com o contrato atual de [Comunicação](../modules/communications.md). |
| Legislativo | Pesquisa legislativa `/pesquisa-legislativa` e Comunicação oficial/Notícias na web `/comunicacao` | Preservar os fluxos de [pesquisa](../modules/amendments.md#pesquisa-legislativa) e [fontes públicas](../modules/mandate.md#comunicação-e-atividade-parlamentar). Comunicação C08 usa o destino dentro de Eventos. |
| Orçamento | `/financeiro` para gastos, previsões, contratados, abastecimentos e veículos. `/pagamentos` e `/reembolsos` | Reutilizar as operações [financeiras](../specs/financeiro-pagamentos-e-reembolsos.md). Organizar as seções no menu do módulo, sem reintroduzir o menu duplicado no conteúdo. Equivalência de permissões no catálogo C02 ainda precisa ser definida. |
| Orçamento | `/emendas/programas` e links atuais de alertas de programas | Preservar a consulta e os links atuais. Subpáginas legadas de Emendas ficam fora do lote de cópia do legado. As telas de Emendas que constam no ZIP são tratadas no lote de Orçamento. |
| Orçamento | Registros Manuais | Aparece na navegação do ZIP, sem HTML próprio. Consumir as operações C04 dentro de Acompanhamento até haver contrato para consulta independente. |
| Atuação Política | `/meu-resultado`, `/resultados-2026`, `/estrategias` e seus detalhes | Preservar [recortes eleitorais](../modules/mandate.md#resultado-e-território) e [Estratégias/Instagram](../modules/strategy.md). A inclusão no catálogo C02 depende de mapeamento de acesso. |
| Atuação Política | `/mapa-territorial`, Agenda Oficial em `/eventos/agenda-oficial` e QRCode Avulso em `/qr-avulso` | Mapa e Agenda Oficial usam os fluxos atuais de [Mandato](../modules/mandate.md). Resolver a projeção de Território no C02. Conservar o significado de `/agenda` no contexto em que o link foi criado. QRCode Avulso usa captação C07, separado do convite de evento C08. |

Configurações, Conformidade e a página legada de propostas eleitorais ficam fora da migração visual deste escopo. Campanha conserva seu catálogo. O fluxo antigo de `/propostas` continua distinto de produção legislativa e de minutas.

## Critérios para aprovar esta etapa

- **Navegação.** Shell e cinco catálogos do ZIP entram como referência da etapa 2. O shell tem quatro módulos, menu lateral, voltar, histórico e selo Beta com data e hora. Cadastro de liderança, dossiê e detalhe de evento são contextuais. Atalhos e links diretos passam pela mesma autorização que o menu.
- **Contratos e dados TEST.** O componente chama o cliente normal da operação. Com `env === TEST`, a camada de requisições responde antes da rede com os JSONs de dados sintéticos e preserva a versão, os campos, as permissões e os erros dos contratos. IDs de gabinete, pessoa, evento, inscrição, emenda e pesquisa são coerentes entre páginas. O simulador devolve erro para operações fora do que foi especificado. A etapa 3 confirma a proposta de gravar mudanças em memória e restaurar os dados ao recarregar.
- **Prévia e revisão.** A aplicação consolidada será servida em porta separada nas entregas visuais. O protótipo estático do ZIP continua disponível para referência no endereço usado na revisão. Serviços marcados como pendentes voltam à revisão de contrato antes de receber controles operacionais.
- **Aprovação e commit.** A revisão deste inventário decide a cobertura, as rotas propostas e o destino dos ajustes identificados. Após sua aprovação, registrar somente a entrega da etapa 1 em um commit e iniciar a etapa 2. Repetir a revisão e o commit para cada etapa aprovada.
