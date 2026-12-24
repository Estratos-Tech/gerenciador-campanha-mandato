# Registro de validações

## 2026-12-18 — Gate C07 ativo na prévia local

Após relato de bloqueio na conta administrativa, a leitura de homologação confirmou que o titular vinculado ao acordo de Fernando Máximo possui `politica.liderancas.read` e `politica.liderancas.write` efetivos, enquanto a outra conta administrativa ativa não possui esses grants. `MANDATO_POLITICAL_ENABLED` estava `false` tanto no arquivo montado pela prévia local quanto nas três Functions publicadas em HML. Por solicitação do responsável, somente o arquivo local ignorado pelo Git foi alterado para `true`; o Compose local foi reconstruído e reiniciado pelo launcher do projeto. Frontend e Functions ficaram saudáveis. Chamadas anônimas válidas a `mandatoPolitical` e `mandatoPoliticalRelations` passaram a retornar `UNAUTHENTICATED`, confirmando que o gate local deixou de bloquear antes da autenticação. A interface autenticada da conta mencionada não foi verificada, pois não havia sessão do usuário disponível neste chat. As permissões da segunda conta e os gates remotos não foram alterados; não houve deploy, commit ou push nesta correção.

## 2026-12-18 — Integração local do AP02 e AP03 no Next.js atual

As entregas específicas de `codex/ap02-cadastro-lideranca` e `codex/ap03-perfil-lideranca` foram portadas para a árvore Next.js atual. O menu Atuação Política abre o cadastro real sob `politica.liderancas.write`; o diretório oferece **Nova liderança** para o mesmo grant. O cadastro valida, revisa, envia `createLeader`, reconcilia resposta incerta por `inspectOperation` e abre o ID do recibo. O perfil AP03 usa as leituras e escritas C07, contato sob ação explícita, abas e histórico; a consulta de detalhes financeiros das emendas já presente nesta árvore foi preservada para o grant de orçamento. A desvinculação de relação revalida o grant do módulo de origem. Os ZIPs e PDFs de comparação das branches de origem foram incorporados como evidência de referência; não houve nova comparação direta com o Stitch neste checkout.

Passaram cinco cenários Playwright sintéticos de AP02/AP03, três de AP01 e o cenário existente de paginação de emendas vinculadas. As capturas móveis de cadastro e perfil foram inspecionadas, sem rolagem horizontal a 390 px. Oito testes C07 passaram no Firestore emulado, incluindo rejeição de desvínculo sem grant de orçamento e preservação do histórico após religação. Passaram build das Functions e do frontend, TypeScript, `npm run lint` com avisos preexistentes, `check:docs` e `git diff --check`. Os testes sintéticos não comprovam Auth e Functions reais em homologação. Não houve deploy, commit ou push.

Na conferência das permissões, a projeção C02 foi ajustada para anunciar `political.leaders` a quem possui leitura **ou** escrita. O menu mostra Diretório e Perfil somente com leitura, Cadastro somente com escrita; a rota e as Callables preservam suas verificações específicas. Passaram o teste C02 dirigido no Firestore emulado, o cenário Playwright de operador somente com escrita, o build das Functions, a tipagem do frontend e `check:docs`. A suíte C02 completa teve 25 de 26 testes aprovados; o caso de proteção do último gestor falhou também ao ser repetido isoladamente, fora do fluxo de Lideranças. Nenhum grant foi atribuído a perfis ou usuários reais e não houve publicação.

## 2026-12-18 — Recuperação do Dashboard de emendas de 2026

Leitura administrativa em homologação confirmou a ausência de registros no snapshot SIOP vigente, com status `not_configured`, e três revisões anteriores com coleta SIOP bem-sucedida. A leitura de recuperação, executada localmente contra o Firestore HML em transação somente de leitura, retornou a revisão de 16/12 às 20:57 UTC, com 12 emendas e R$ 40.252.006 de dotação conhecida, sob cobertura parcial. O arquivo público de 18/12 às 04:55 UTC permitiu calcular a posição de 464º entre 492 deputados inequivocamente conciliados. A build, a integração em emulador e a tipagem do frontend passaram. A autenticação pessoal no SIOP requer uma sessão do titular da credencial e não foi exercitada nesta validação. A revisão publicada em HML e as Functions remotas permanecem sem alterações.

Na mesma data, a comparação somente de leitura mostrou quatro emendas com rota FNS e nenhum CNPJ de indicação no retrato vigente. As referências SIOP arquivadas recuperaram 30 vínculos emenda–beneficiário nessas quatro emendas. Um ensaio público limitado a dois beneficiários da emenda `202643600013` obteve uma proposta vinculada ao código e CNPJ exatos. A situação e o conteúdo da proposta foram verificados pelo conector FNS, com cobertura parcial. A coleta completa da carteira e a autenticação SIOP continuam pendentes de atualização na sessão autorizada. Nenhum documento remoto foi alterado pelo ensaio.

A atualização manual do usuário às 09:08 UTC terminou às 09:11 UTC, com SIOP autenticado e 115 registros persistidos, além de 240 respostas HTTP 200 do FNS. As quatro emendas de saúde mantiveram 60 respostas cada nos checkpoints retomáveis, com adiamento pelo limite interno, sem falha HTTP do FNS. Parcerias retornou HTTP 500. A revisão materializada permanecia com a data anterior: a condição de nova observação exigia um identificador de execução que os snapshots dos conectores principais ainda não gravavam. Corrigida a condição para reconhecer sucessos posteriores à última materialização, inclusive quando o sucesso ocorreu em uma tentativa anterior. O conector também passa a gravar seu identificador. A validação dos logs foi somente de leitura e não publicou uma nova revisão remota.

## 2026-12-15 — Navegação do Legislativo no Compose local HML

Após solicitação do responsável para exibir todas as telas permitidas do Legislativo, os três gates do ambiente local de Functions (`MANDATO_LEGISLATIVE_ENABLED`, `MANDATO_LEGISLATIVE_RESEARCH_ENABLED` e `MANDATO_ELECTORAL_PLANS_ENABLED`) foram ligados e o Compose foi reiniciado pelo launcher. O frontend e as Functions ficaram saudáveis; chamadas sem Auth para as três Callables passaram a retornar `UNAUTHENTICATED`, em vez de bloqueio por gate. A leitura transacional da política C02 v2 mostrou cinco destinos legislativos para o administrador vinculado e quatro para o outro membro, que não possui `legislativo.pesquisa.read`. Após recarga e revalidação da sessão, o usuário confirmou que a área Legislativo apareceu no navegador. Esta alteração é local ao Compose; as Functions remotas não foram republicadas, e nenhuma permissão ou dado do gabinete foi modificado.

## 2026-12-15 — Edição completa do perfil administrativo após reconstrução local

O usuário confirmou que “Selecionar todas as permissões” e “Salvar Alterações” funcionaram após reconstruir o emulador local de Functions, que antes usava uma imagem anterior à antecipação do Premium. A releitura remota do gabinete `fernando-maximo-mandato` confirmou `plan_administrator` com 56 ações (revisão 8), administrador com 56 ações efetivas e nenhuma ação Premium faltante; a política passou à revisão 22. O acordo comercial, os termos e o vencimento no dia 10 conservaram o mesmo digest registrado na antecipação. A Function remota já havia sido publicada pelo usuário; esta correção reiniciou apenas o Compose local.

## 2026-12-15 — Acesso antecipado ao Premium em homologação

Por solicitação do responsável, uma transação administrativa restrita ao gabinete `fernando-maximo-mandato` em `campanha-ulissis-lima-hml` ativou `earlyAccess` para o Premium revisão 2, agendado para 2027-01. A prévia conferiu gabinete ativo, acordo revisão 9, guard C02 v2 pronto, próximo termo com 20 ações adicionais e nenhuma removida. A transação elevou a revisão do acordo a 10 e a revisão de política a 20, com recibo privado `362f554f-d11f-43ee-a7b8-f4cbee8f3c96` e auditoria. A releitura remota confirmou que o teto de acesso usa Premium, enquanto o termo comercial de dezembro, `terms`, preços e vencimento no dia 10 permaneceram idênticos pelo digest do acordo. Perfis de membros não foram alterados nesta operação.

Após autorização específica do responsável, uma segunda transação acrescentou ao perfil `plan_administrator` as 17 novas ações Premium que ainda faltavam nos perfis ativos do administrador vinculado. O perfil tinha um único membro ativo; o outro membro do gabinete não recebeu esse perfil. A revisão do perfil passou de 6 a 7 e a revisão de política de 20 a 21, com recibo administrativo `b0939b6f-d039-43ac-b925-b4b5a90f941a` e auditoria privada. A leitura da autorização C02 v2 confirmou as 20 ações novas efetivas para o administrador, sem falta; o acordo permaneceu na revisão 10, com termos comerciais e vencimento inalterados.

## 2026-12-15 — Leitura de Propostas no teto do plano em homologação

Com autorização do responsável para alterar o plano, a transação administrativa do [ADR 060](adr/ADR-060-leitura-planos-eleitorais-hml.md) acrescentou somente `legislativo.planos-eleitorais.read` ao termo vigente de dezembro do gabinete `fernando-maximo-mandato` no projeto `campanha-ulissis-lima-hml`. A revisão do acordo passou de 5 para 6; o conjunto de permissões passou de 35 para 36. O recibo privado da operação é `f80585ac-3419-4909-8d73-4dba7b5d0888`.

A releitura remota comparou o termo atual com os estados anterior e posterior guardados no recibo: uma ação adicionada, nenhuma removida, preço preservado e ação já presente na delegação do guard. Passaram os dois testes direcionados do script e `check:docs`. A concessão ao perfil Assessor Legislativo continua no código local; esta operação alterou apenas o teto do plano. O gate de Propostas permanece desligado conforme solicitação anterior. Não houve deploy, commit ou push.

## 2026-12-14 — Percentual e candidatura de 2026 em Meu Resultado

A busca automática estava limitada ao cargo de deputado federal por causa da Câmara de origem do parlamentar vinculado ao gabinete. O cadastro oficial do TSE confirmou a candidatura da mesma identidade ao Senado em RO no exercício 2026; o serviço passou a consultar os cargos 5 e 6 por exercício e a exigir correspondência única de nome civil e data de nascimento. A evidência de vínculo passou à versão 2 para reavaliar o padrão anteriormente gravado em 2022. O resultado oficial consultado para 2026 confirmou 570.799 votos e 31,973701752% dos votos válidos, apresentados como **31,97%**. Para 2022, o denominador oficial da apuração histórica produz **9,85%**.

Passaram build das Functions, TypeScript do frontend, 14 testes unitários dirigidos, 20 testes de integração no Firestore demo emulado, seis cenários Playwright com transporte sintético e `check:docs`. Após dry run, foi publicada somente `mandatoMyResult` em `campanha-ulissis-lima-hml`, `southamerica-east1`. O Firebase CLI concluiu a atualização e a API Cloud Functions confirmou estado `ACTIVE`, revisão `mandatomyresult-00004-kub`, às 20:54:19 (America/Sao_Paulo).

Na sessão real do navegador local conectada à homologação, a recarga de `/meu-resultado` selecionou 2026, exibiu a candidatura de Senado e **31,97%**. Selecionar 2022 exibiu a candidatura histórica e **9,85%**. O retorno a 2026 confirmou também a distribuição territorial de 52 municípios. Não houve publicação do frontend, de outras Functions, de regras ou índices, nem commit ou push.

## 2026-12-14 — Percentual histórico de Meu Resultado

A projeção legada de 2022 traz 85.604 votos do parlamentar de RO, mas deixa `percent:null`. O ZIP oficial `detalhe_votacao_munzona_2022.zip`, membro RO, confirmou 869.148 votos válidos para deputado federal no primeiro turno; o quociente arredondado é **9,85%**. O mesmo leitor confirmou disponibilidade do recorte RO/2018. A implementação usa ano, UF, cargo, turno, eleição ordinária, deduplicação de zonas e hash da fonte; se o denominador falhar, só o percentual permanece indisponível.

Build das Functions, cinco testes unitários do território, dezenove testes de integração de Meu Resultado em Firestore emulado e `check:docs` passaram. A nova leitura do denominador não foi publicada: a tela conectada a homologação continua usando a Function anterior até uma publicação solicitada. Nenhuma permissão, dado do gabinete ou contrato financeiro foi alterado.

## 2026-12-14 — Catálogo C02 e acesso ao dashboard restaurados

A sessão real autenticava em C01, mas `mandatoTeam.getNavigationContext` retornava `failed-precondition/POLICY_UNAVAILABLE`. A comparação do pacote efetivamente publicado com o código local confirmou que o catálogo remoto ainda não continha as quatro permissões de Meu Resultado já provisionadas em homologação. A leitura local da mesma política remota pelo resolvedor atualizado confirmou os grants; não foi necessária concessão adicional nem alteração de perfil, plano ou dados de negócio.

Após build e 21 testes de integração C02 no Firestore emulado do projeto demo, dry run e publicação restrita de `mandatoTeam` concluíram em `campanha-ulissis-lima-hml`, `southamerica-east1`, no escopo da autorização de publicação e liberação de Meu Resultado. A API confirmou `ACTIVE`, revisão `mandatoteam-00015-gew`, gates de equipe e Meu Resultado ativos. O catálogo compilado no pacote publicado coincide com o local. Na sessão real, **Tentar novamente** abriu o dashboard. A navegação posterior para Meu Resultado confirmou exercício 2022, candidatura vinculada, votação e distribuição dos 52 municípios; Instagram permanece sem conexão. Não houve autorização Meta nem inferência real. Essa conferência conclui a validação autenticada que ficou pendente no registro anterior.

No frontend local, falhas de consulta oferecem detalhes normalizados da etapa/código sem mensagem bruta nesse diagnóstico; a entrada deixa de anunciar acesso autorizado quando há falha de navegação. Três testes Playwright com Firebase sintético passaram, incluindo recuperação, diagnóstico da política e bloqueio do botão de entrada em falha. TypeScript e `check:docs` passaram. Demais Functions, frontend remoto, regras e índices ficaram fora desta publicação; não houve commit ou push.

## 2026-12-14 — Tela completa de Meu Resultado e conversa destinada ao Coach

A interface foi recomposta segundo a referência enviada e a skill de design: identidade/foto e votação, três indicadores, ranking territorial, grade pesquisável de locais, período e seis indicadores do Instagram, formatos e publicações. A conversa com IA, o formulário e as ações de histórico/limpeza foram retirados de Meu Resultado por decisão do responsável; a integração futura está documentada no [C09](specs/mandato-prime-briefs-contract.md#integração-futura-da-conversa-sobre-o-parlamentar), sem declaração de implementação no Coach. A análise pontual do Instagram permanece separada, sem conversa.

Passaram onze testes unitários de identidade/território/projeção, dezenove testes do serviço no Firestore emulado e dois testes de regras privadas com clientes autenticado/anônimo, incluindo OAuth, reservas e recibos. Seis cenários Playwright com Firebase/Meta sintéticos passaram: exercícios e identidade, vínculo legado/timeout, cobertura parcial e autorização, métricas/período/análise conciliada e callback sem código na URL. Também confirmam ausência de chat, histórico e solicitações de conversa. Capturas em 1280 px e 390 px, nos temas claro/escuro, foram inspecionadas; corrigida a compressão do nome no cartão móvel e acrescentada assertiva de legibilidade. Builds, TypeScript, análise estática dirigida e `check:docs` passaram.

A leitura real do ZIP TSE para a candidatura confirmada de 2022 encontrou 52 municípios de RO, somando exatamente o total oficial já vinculado. A inspeção administrativa de metadados confirmou que as três credenciais legadas estão cadastradas e habilitadas em HML; isso não comprova validade nos provedores. O gabinete ainda não tem conexão Instagram. Nenhuma autorização Meta nem inferência paga real foi executada; dependem da autorização do titular e da configuração do retorno no aplicativo.

Dry run e publicação de somente `mandatoMyResult` concluíram com sucesso em `campanha-ulissis-lima-hml`, `southamerica-east1`. A consulta de configuração confirmou `ACTIVE`, gate ativo, 180 segundos e vínculo ao segredo de proteção já configurado. A chamada anônima retornou HTTP 401 com `AUTH_REQUIRED`. A sessão real mostrou a nova estrutura sem conversa antes da atualização; na recarga final, a consulta de acesso falhou e impediu concluir a verificação autenticada da distribuição publicada. O teste HTTP anônimo de `getMandatoAccess` respondeu 401 JSON, sem comprovar a validade da sessão do navegador. Naquele momento, a conferência permaneceu pendente; sua conclusão está no registro de correção do catálogo C02 desta data. Os testes Playwright usam Firebase sintético. Frontend, regras e índices não foram publicados nesta operação.

## 2026-12-14 — Candidatura parlamentar por exercício em Meu Resultado

Implementado o [ADR 052](adr/ADR-052-candidatura-do-parlamentar-por-exercicio.md): candidatura automática do parlamentar oficial, número registrado no tenant e vínculos separados para 2018/2022/2026. O frontend oferece seletor de exercício e abre a candidatura mais recente confirmada. Ano explícito não usa outro ano; cadastro com parlamentar oficial não oferece escolha manual de pessoa. C10 tenta provisionar o padrão e acesso autorizado pode completar/renovar a evidência por transação.

Passaram sete testes unitários da correspondência oficial/ambiguidade e do histórico, treze testes do serviço no Firestore emulado, 34 testes C10 no mesmo emulador e dezesseis regressões eleitorais legadas. Quatro cenários Playwright com Firebase sintético passaram, incluindo ano inicial, alternância de exercício, ausência de candidatura, mesma identidade, recarga, recuperação de operação legada e permissões. Capturas nos temas claro/escuro em 1280 px e 390 px foram inspecionadas. Builds das Functions e do frontend, TypeScript, análise estática dirigida e `check:docs` passaram.

A consulta externa de leitura confirmou a correspondência do parlamentar oficial do gabinete de homologação com o cadastro TSE de 2022 e a votação na projeção histórica por sequência, sem persistir dados pessoais de cruzamento. Dry run e publicação de `mandatoMyResult` e `mandatoPlatformBilling` em `campanha-ulissis-lima-hml`, `southamerica-east1`, concluíram com sucesso. A sessão real no navegador local abriu automaticamente o exercício 2022 e o parlamentar esperado, com número e votos confirmados. Ao selecionar 2026, a tela exibiu candidatura não confirmada e retirou o resultado de 2022; o retorno a 2022 e a recarga restauraram o padrão corretamente. A leitura administrativa posterior confirmou o número no tenant, vínculo por exercício, uma única auditoria automática e preservação das condições comerciais. O frontend foi verificado localmente; a criação de nova implantação com fontes reais continua como teste manual próprio.

## 2026-12-14 — Permissões de Meu Resultado em homologação

Após autorização explícita, o dry run passou e foram publicados 70 endpoints nomeados em `campanha-ulissis-lima-hml`, incluindo a nova `mandatoMyResult`. A consulta administrativa posterior confirmou os 70 em `ACTIVE` e `MANDATO_MY_RESULT_ENABLED=true` em `mandatoMyResult` e `mandatoTeam`. A chamada HTTP anônima à nova Callable retornou JSON HTTP 401 com `AUTH_REQUIRED`.

A concessão única descrita no [ADR 051](adr/ADR-051-permissoes-meu-resultado-hml.md) criou o perfil personalizado `meu_resultado` e o atribuiu ao administrador inicial ativo de `fernando-maximo-mandato`. As quatro ações foram acrescentadas ao teto vigente e à delegação, com recibo privado e auditoria transacional. O membro passou à revisão 2, a política à revisão 9 e o acordo à revisão 4. A comparação dos campos comerciais com o inventário anterior confirmou preservação de plano, preços, competência e vencimento.

Os leitores canônicos locais, executados administrativamente sobre os dados remotos, confirmaram as quatro permissões efetivas, o destino `political.myResult` autorizado e o estado inicial `not_linked`. Essa verificação não substitui a chamada autenticada pelo navegador. A rota local `/meu-resultado` respondeu HTTP 200; entrar com o administrador destinatário, atualizar a página e pesquisar/revisar a candidatura ainda faz parte da validação manual. O frontend, as regras e os índices não fizeram parte desta publicação.

## 2026-12-14 — Meu Resultado no frontend Next.js

Integração local de Meu Resultado pelo contrato v1 e ADR 050. A Callable resolve candidatura pelo gabinete C02, confirma no TSE 2026, oferece vínculo com revisão/UUID/recibo e lê distribuição de votos, custo agregado e Instagram por grants separados. Por escolha do responsável, custos somam todas as despesas não canceladas do gabinete, de todos os períodos. A interface usa a composição Stitch com dados reais do transporte, estados de indisponibilidade e consulta manual de território. O menu depende do destino anunciado pelo gate inicialmente desligado.

Passaram dez testes do novo serviço no Firestore emulado, vinte testes dos leitores eleitorais/territoriais existentes e três cenários Playwright com Firebase sintético. Os cenários cobrem revisão do vínculo, recuperação de resposta incerta, recarga, autorização, cobertura parcial e os temas claro/escuro em desktop de 1280 px e celular de 390 px. TypeScript do frontend, builds do frontend e das Functions, análise estática dirigida e check:docs passaram. Publicação, gate e concessão em homologação foram concluídos no registro acima; a validação autenticada pelo navegador permanece pendente. O roteiro está no [contrato de Meu Resultado](specs/mandato-prime-my-result-contract.md#validação-manual).

## 2026-12-14 — Convite de equipe na Jornada 2

O gestor pode emitir e copiar um convite C02. O link abre a tela de aceite mesmo para uma conta sem vínculo. A leitura de equipe continua exigindo a navegação autorizada do gabinete. Dois cenários Playwright locais com Firebase sintético passaram. O primeiro emite e copia o convite, abre o link em outra sessão, aceita e recarrega o dashboard. O segundo verifica a entrada com Google e o bloqueio do aceite de equipe enquanto a conta por senha estiver com e-mail pendente.

Em homologação, a configuração inicial habilitava a navegação em `mandatoTeam` e mantinha os vínculos desligados em `mandatoMembership`. Após autorização, o build e o dry run passaram e foi publicada somente `mandatoMembership`. A leitura remota confirmou `ACTIVE` em `southamerica-east1` com `MANDATO_TEAM_V2_ENABLED=true`. A consulta anônima de recibo retornou HTTP 401 com `AUTH_REQUIRED`. A chave de convites de equipe foi criada no Firestore protegido por operação exclusiva de criação. A leitura e a decifragem pelo leitor de credenciais do backend foram verificadas. Os dez testes de contrato de vínculos passaram no Firestore emulado.

O navegador disponível estava autenticado como Superadmin e o acesso direto ao dashboard do gabinete foi negado. A validação real com duas contas continua pendente. Com o gestor do gabinete, emitir o convite para uma conta de teste, copiar o link e abri-lo com essa conta verificada em janela privativa. Após o aceite, conferir o vínculo em Gestão de Acessos e as páginas permitidas depois da recarga.

## 2026-12-14 — Navegação C02 do gabinete em homologação

Após o aceite do convite, a inspeção somente de leitura em `campanha-ulissis-lima-hml` mostrou o único tenant `fernando-maximo-mandato` ativo, proprietário com perfil C02 v2 ativo e `onboardingOnly:false`, guard v2 `ready` e convergido, e permissão `orcamento.emendas.read` no perfil do gestor e no acordo comercial. O dashboard permanecia indisponível porque `MANDATO_TEAM_V2_ENABLED=false` impedia `mandatoTeam.getNavigationContext` de anunciar destinos.

O gate foi ajustado para `true` apenas no arquivo de ambiente das Functions de homologação e publicada somente `mandatoTeam` em `southamerica-east1`. Build das Functions, sete testes de configuração e dry run passaram. O deploy retornou `Successful update operation` e a listagem remota confirmou a Function `ACTIVE` com `MANDATO_TEAM_V2_ENABLED=true`. Não foram alterados frontend, regras, índices nem os outros gates. Ainda falta validar a navegação com a sessão do destinatário no navegador; a leitura de configuração não equivale a esse teste.

## 2026-12-14 — Publicação das Functions em homologação

Publicação explicitamente solicitada para `campanha-ulissis-lima-hml`, região `southamerica-east1`. O projeto padrão do repositório aponta para produção; o comando usou `--project campanha-ulissis-lima-hml` e 69 alvos `functions:<nome>` explícitos. O dry run passou. O deploy real concluiu 69 operações bem-sucedidas, sem erros, incluindo seis criações. A leitura posterior de `firebase functions:list` retornou 69 endpoints e nenhum export local ausente; `getMandatoAccess` e `mandatoDeploymentActivation` constam da lista.

Antes do deploy passaram o build das Functions, o teste de metadados das Callables sem App Check, `npm run test:ci-config` e `npm run check:docs`. A publicação não incluiu frontend, regras ou índices. O aceite real do convite e o acesso ao gabinete pelo destinatário ainda precisam de validação no navegador; o deploy por si só não os comprova.

## 2026-12-14 — App Check retirado do código local

O frontend deixou de inicializar o SDK de App Check, solicitar token ou exigir chave reCAPTCHA. As Callables exportadas pelo backend deixaram de exigir e consumir token App Check; os guards de aceite/retomada de convite foram retirados. Firebase Auth, autorização de operação, gates e validação do destinatário permanecem. O [ADR 048](adr/ADR-048-desativacao-app-check.md) registra a mudança; os roteiros de atestação anteriores neste log são históricos.

Verificações locais: builds do frontend e das Functions passaram; o teste de metadados das 49 Callables passou; Playwright passou em 1 cenário IAM e 7 cenários de ativação/perfil; `npm run check:docs` e `git diff --check` passaram. Nenhuma Function ou frontend foi publicado nesta validação. Um backend remoto antigo pode continuar exigindo App Check até a publicação autorizada.

## 2026-12-14 — Recuperação do App Check na tela de convite

Após novo relato de falha no convite em aba normal, uma aba recém-aberta do console conseguiu consultar o IAM com atestação real. Isso confirmou o token no navegador local, mas não comprovou o estado do convite que apresentou o erro. A ativação passou a oferecer o controle **App Check de desenvolvimento** em loopback HML e uma ação explícita para recarregar a página quando o token foi configurado em outra aba. A recarga preserva o fragmento do convite. A mensagem de falha local orienta essa recuperação.

Uma primeira inspeção da nova tela encontrou divergência de hidratação entre servidor e cliente porque a disponibilidade do controle depende de `window`. O controle foi ajustado para aparecer somente após a montagem no navegador. Uma segunda abertura real da tela não registrou erro de hidratação. Build Next.js, `check:docs`, `git diff --check` e os seis testes Playwright dirigidos do App Check local passaram com transporte Firebase sintético. A suíte cobre a configuração compartilhada, a recarga sem perder o convite, a inspeção sem atestação, a orientação após falha no aceite e a remoção do token. O aceite real do convite não foi executado nesta verificação; não houve publicação de Functions ou frontend.

## 2026-12-14 — App Check do navegador local de homologação

O erro `APP_CHECK_REQUIRED` no aceite C10 levou à inspeção do registro do app web no Firebase. `Campanha Homologacao Web` estava sem provedor App Check. Após autorização do responsável, o app foi registrado com Fraud Defense/reCAPTCHA Enterprise e a chave pública já configurada no frontend. A execução em `127.0.0.1` ainda recebeu `appCheck/recaptcha-error`; por isso foi registrado um token de depuração específico para o navegador local e configurado na interface de desenvolvimento, sem gravar seu valor no repositório. A consulta real de leitura da aba IAM concluiu e mostrou a lista autorizada, comprovando a troca do token e a chegada da atestação à Callable.

O frontend local passou a usar `ReCaptchaEnterpriseProvider` e aguardar o token antes de IAM, confirmação de conta e aceite/retomada de convites. A inspeção pública continua sem esse pré-requisito. Build Next.js, `check:docs`, `git diff --check` e 30 cenários Playwright de Jornada 1/ativação passaram; um cenário condicionado ao ambiente foi ignorado. Nenhuma Function ou versão do frontend foi publicada. Abas já abertas antes da configuração precisam reinicializar o SDK para adotar o token local.

## 2026-12-14 — Ativação C10 antes da confirmação e limpeza HML

O fluxo local C10 passou a aceitar conta Auth com e-mail correspondente ao convite antes da confirmação, mantendo o token e o HMAC. A confirmação foi movida para Meu Perfil. O build das Functions e do frontend, `check:docs`, 33 testes de integração C10, 7 testes da confirmação por e-mail, o teste emulado de IAM e 7 testes Playwright da ativação passaram. A suíte Playwright da Jornada 1 passou com 23 cenários e 1 cenário condicionado ao App Check ignorado. A publicação deste novo backend não foi executada.

Em `campanha-ulissis-lima-hml`, a limpeza autorizada removeu 3 contas Auth sem IAM elegível ou concessão ativa, 1 perfil legado sem proteção, 2 gabinetes C10, 2 acordos, 2 governanças com seus perfis, 5 tokens, 7 auditorias, 7 recibos e 1 reserva de identidade. A conferência posterior encontrou 0 tenants, usuários, acordos, governanças, tokens e reservas; permaneceram 2 contas Auth protegidas, 2 planos e registros globais da plataforma. Não havia objeto de Storage associado aos dois gabinetes; os 2 objetos públicos globais foram preservados. A exclusão não publica o novo fluxo de ativação.

## 2026-12-13 — App Check local entre abas

Uma investigação posterior encontrou registros de inspeção com Auth válido e App Check ausente. O cliente passou a inicializar App Check antes dos serviços Firebase e aguardar a credencial antes de inspecionar convites. Uma inspeção recusada com 401 sem motivo de negócio renova a atestação e repete a leitura uma vez. Os 23 testes Playwright da Jornada 1 e do App Check passaram juntos, incluindo atraso na emissão da atestação, presença do cabeçalho `X-Firebase-AppCheck` e recuperação após 401 com payload preservado. TypeScript do frontend e `check:docs` passaram.

O cliente de desenvolvimento em loopback HML compartilha a configuração de depuração entre abas da mesma origem por até oito horas, com migração da configuração anterior por aba. Os três testes específicos de migração/abertura independente, expiração e remoção passaram com rede Firebase simulada. Os 19 testes da Jornada 1, o TypeScript do frontend e `check:docs` passaram. A compatibilidade da inspeção legada foi corrigida para aceitar o envelope `kind:'activation'` do contrato executável.

A inspeção real em uma aba nova alcançou o backend sem erro de App Check. O token do convite que estava aberto foi identificado como pertencente a uma revisão substituída, com convite atual pendente. Esse link anterior permanece indisponível pelo contrato de reemissão. [Configuração local](operations.md#corte-da-administração-global-por-iam)

## 2026-12-13 — Gestão IAM disponível no console de homologação

Publicação direcionada de `mandatoPlatformIam` em `campanha-ulissis-lima-hml`, região `southamerica-east1`, concluída pelo Firebase CLI. O build das Functions, os quatro testes unitários de gestão IAM, a integração emulada `test:e2e:iam`, o TypeScript do frontend e `check:docs` passaram.

Na sessão proprietária do console local em `/superadmin-console?tab=iam`, a Callable publicada retornou a autorização de gestão e a lista de três contas do projeto. A interface apresentou três ações de troca de papel, duas de remoção de acessos diretos e uma revogação de grant global. A janela de troca de papel foi aberta e fechada para conferir a revisão, com confirmação desabilitada até a seleção do novo papel. Alterações reais de papéis e revogações ficam pendentes de validação pelo proprietário. [Contrato e limites](adr/ADR-042-gestao-iam-delegada.md)

## 2026-12-10 — Retirada do frontend Vite e preparação do Next.js

- A árvore ativa conserva o backend Firebase e o site de apresentação separado. Functions, ativos do backend, regras e índices foram comparados com a cópia anterior à limpeza. O [guia de integração do Next.js](specs/stitch-mapa-de-rotas.md) concentra rotas, operações Callable, permissões, links públicos e o encaminhamento de contratos financeiros.
- O backup local em `.local/retirada-frontend/20261210T120148Z/` conserva 1.744 arquivos com SHA-256, incluindo alterações locais pendentes e os 480 arquivos do acervo público. A lista `retirados.txt` identifica os arquivos retirados. O envio do acervo ao Storage e a troca da hospedagem pertencem ao corte posterior. [ADR 039](adr/ADR-039-retirada-vite-transicao-nextjs.md)
- As instalações npm com lockfile, o build das Functions, o lint, `check:docs`, `test:ci-config` e 712 testes unitários passaram. O Compose resolveu somente o serviço Functions. O preflight e o seletor foram verificados localmente para HML, com 67 Functions nomeadas e alvos de regras e índices do Firestore. Nenhum deploy ou mudança remota foi executado.
- Os 414 testes de integração passaram nos emuladores `demo-campanha-bb` e `demo-mandato-governance`. O catálogo global C10 foi verificado em banco sintético limpo, separado das fixtures financeiras parciais. A integração de autenticação usa o SDK Firebase e os handlers do backend com Auth e Firestore emulados.

## 2026-12-09 — Persistência explícita do login Stitch

O usuário confirmou que o login precisava ser refeito ao atualizar `http://127.0.0.1:5178/`. A entrada usa o adapter Firebase real; o cenário TEST de memória não era o destino relatado. O host de acesso ao navegador pessoal continuou indisponível, portanto não foi inspecionada a configuração de armazenamento da sessão real.

O adapter Stitch agora aguarda `setPersistence(auth, browserLocalPersistence)` antes de registrar o observador de identidade e autenticar. A preparação é compartilhada durante a vida da sessão; desmontagem durante essa espera cancela a inscrição tardia. A restauração continua usando Firebase Auth e refaz a resolução C01/C02, sem persistir senha ou DTO/grants como autorização. Se o armazenamento falhar, a tela permanece fechada e apresenta mensagem específica, sem aceitar credenciais para uma sessão silenciosamente volátil. A política de inicialização do painel legado não foi alterada.

Passaram testes do adapter e do estado de sessão, lint dirigido e build Stitch homologação (mantém aviso de chunks grandes). O teste `tests/firebase-auth-persistence.browser.mjs` usou SDK Firebase Auth real no Chrome isolado, com todos os pedidos externos interceptados/simulados ou bloqueados e identidade sintética. A fixture inicia o Auth em memória para verificar que o adapter prepara a persistência: após uma autenticação, a recarga restaurou `ready-workspace` sem novo sign-in e refez a resolução de acesso; após logout e recarga, permaneceu `signed-out`. O campo de senha ficou vazio e a senha sintética não apareceu no localStorage. Nenhum pedido externo inesperado; nenhuma conta, senha ou sessão do usuário foi usada.

A execução inicial do roteiro não concluiu a fixture; o carregamento do módulo da fixture e os preflights sintéticos foram corrigidos, e a reexecução completa passou. A verificação não comprova a configuração de armazenamento do navegador do usuário. Próxima ação: recarga completa na 5178, um login após a mudança se a sessão anterior já foi perdida e nova recarga para conferir no navegador real. A atribuição dos seis perfis base permanece aplicada; a autorização das três leituras adicionais continua pendente e não foi inferida deste relato. Sem configuração remota, deploy, commit ou push.

## 2026-12-09 — Perfis base do gabinete Fernando Máximo em HML

O usuário solicitou ajustar a matriz e incluir os perfis base para acessar os menus. A inspeção confirmou seis perfis de sistema existentes, mas apenas Gestor e Orçamento atribuídos à conta administrativa única. O grant `gabinete.perfis.read` não fazia parte dessa união, de modo que a lista de perfis ficava fora da projeção de leitura da tela. A leitura dos gates de `mandatoTeam` confirmou apenas Team e IA ligados entre os domínios de gabinete auditados; vários consumidores da prévia real permanecem sem integração/anúncio.

Preparado `scripts/fernando-base-profiles-hml.mjs`, limitado a esse projeto/gabinete e inventário de um administrador ativo full com governança v2 pronta, sem faturamento versionado. Usa validadores canônicos, confere todos os perfis protegidos/revisões/hash da origem, preserva campos funcionais e aplica uma transação com backup somente de autoridade e auditoria. A proposta inicial incluía os seis perfis e três leituras complementares. A revisão automática rejeitou sua aplicação porque essas três leituras não tinham aprovação específica para o destinatário/escopo; nenhuma escrita foi feita nessa tentativa. Foi solicitada ao usuário essa aprovação separada.

A alternativa restrita aos seis perfis base foi preparada/testada e aplicada com a autorização já existente, sem complemento de leitura nem expansão de delegação. Operação `01834110-48fe-40eb-85bf-b8cfd67bab8a`, recibos em `.local/fernando-base-profiles-only/`. A releitura confirmou os seis IDs atribuídos, seis perfis de sistema intactos, memberRevision 3, policyRevision 2, limite de delegação igual ao backup e 26 permissões efetivas. O handler canônico de navegação anunciou Equipe e os destinos Orçamento/Assistente disponíveis na configuração; o transporte foi administrativo, sem certificação da sessão do navegador.

A prévia complementar foi refeita após a atribuição para não reutilizar revisões antigas; `.local/fernando-base-profiles/request.json` propõe somente `gabinete.perfis.read`, `politica.territorio.read` e `politica.estrategias.read`, ainda não aplicados e aguardando resposta à solicitação de aprovação. A prévia anterior foi arquivada localmente, sem descarte de evidência.

Passaram testes do planejador/validação do recorte e da opção base-only, lint dirigido e documentação. Não houve edição de perfis protegidos, mudança de Auth/plataforma/gates, deploy, commit ou push. O pedido de acesso a todos os menus permanece limitado pela aprovação das três leituras e pelas integrações/gates existentes; a atribuição dos perfis não constitui aceite dessas integrações. Próxima ação: receber a decisão sobre as três leituras e, se aprovada, aplicar a prévia atualizada e verificar listagens/permissões; manter a auditoria legada da Agenda pendente conforme a orientação anterior.

## 2026-12-09 — Chave de paginação C02 criada em HML

O novo erro “A política ou o estado atual impedem esta alteração” foi localizado em `profileFailure`, que representava `failed-precondition` também durante a leitura inicial de Equipe. Os logs confirmaram Auth e App Check válidos, chamadas bem-sucedidas e POST 400 posteriores. A leitura administrativa de metadados encontrou HTTP 404 em `integrationCredentials/MANDATO_GOVERNANCE_CURSOR_KEY`; a chave de proteção estava vinculada à Function. A consulta Firestore usada pela listagem retornou um membro, descartando falta de índice nesse recorte.

Preparado `scripts/provision-governance-cursor-hml.mjs` com prévia e criação única: material independente de 32 bytes em base64url, envelope AES-GCM/AAD existente, proteção na versão vinculada à Function, precondição `currentDocument.exists=false`, recibo e verificação por releitura/descriptografia. A primeira tentativa de aplicar foi rejeitada pela revisão automática porque a autorização anterior cobria somente App Check. Nenhuma escrita foi executada nessa tentativa. Após o usuário autorizar explicitamente “Autorizar criação da chave de paginação”, a aplicação criou o documento e confirmou a descriptografia. Não houve substituição ou rotação da raiz de proteção, nem alteração de Auth, perfis, grants, IAM ou gates.

O handler canônico `listMembers` foi executado administrativamente sobre HML com o valor real recuperado do envelope e retornou um membro, policyRevision 1 e cursor final nulo. Isso verifica configuração, autorização e consulta no backend administrativo; não equivale a chamada autenticada do navegador do usuário. Recibos sem valores de chaves em `.local/stitch-governance-cursor/result.json` e `list-verification.json`.

A mensagem do cliente para razões de credencial ausente/proteção/descriptografia agora informa indisponibilidade de configuração, sem sugerir que houve uma alteração e sem expor erro bruto. Passaram testes do provisionador/governança, lint dirigido, build Stitch homologação e documentação. O build manteve o aviso de chunks grandes. Próxima ação: atualizar a Equipe na 5178 e conferir a leitura na sessão autenticada. Sem deploy, commit ou push; etapa 2 e auditoria legada da Agenda continuam pendentes.

## 2026-12-09 — App Check debug HML cadastrado e atestação local verificada

Após autorização explícita do usuário, foi cadastrado um único debug token no app HML do plano `.local/stitch-app-check-debug/registration-plan.json`. A credencial foi gerada e guardada em arquivo regular modo 0600, diretório temporário 0700, fora do repositório e das raízes permitidas do Vite. O identificador remoto e caminho local ficam no recibo privado `registration-result.json`, sem o token. Não houve repetição de cadastro. A releitura do recurso e a troca do token por atestação passaram; uma chamada à `mandatoTeam` com App Check e sem Auth continuou retornando 401/UNAUTHENTICATED.

O processo da 5178 foi inspecionado antes da reinicialização: Node deste repositório, iniciado por stdin e ouvindo somente loopback 5178, servindo o módulo Stitch confirmado. O launcher privado foi ajustado a essa forma de execução e reiniciou somente essa prévia, mantendo homologação e Functions remotas, com o bootstrap autorizado e sem token em variável VITE, HTML, fonte ou bundle. O token não foi mostrado em ferramentas, chat ou logs.

`preview-verification.json` confirmou bootstrap antes da aplicação, token ausente no HTML, script funcional/no-store, cross-site bloqueado e arquivo privado inacessível por `/@fs`. `browser-verification.json` confirmou no Chrome isolado a execução real de `ensureAppCheckToken()` sem erro reCAPTCHA e a recusa por `functions/unauthenticated` na Callable sem usuário. Logs sanitizados do serviço confirmaram `app:VALID` com `auth:MISSING`, registrados em `callable-verification.json`. O teste não acessou perfil, senha ou sessão do usuário e não comprova o percurso autenticado dele.

A prévia está disponível em `http://127.0.0.1:5178/`; a sessão já aberta precisa de recarga completa para executar o bootstrap antes dos módulos Firebase. Testes do bootstrap, build HML e ausência dele no bundle haviam passado na preparação; nesta execução foram feitas verificações reais do cadastro, exchange, servidor local, SDK no navegador isolado e barreira de Auth. Documentação/links foram conferidos com `npm run check:docs`. Nenhum deploy, migração adicional, regra, grant, gate novo, commit ou push. Próxima ação: validar a entrada e navegação com Auth real do usuário; etapa 2 continua aberta.

## 2026-12-09 — Bootstrap privado App Check local preparado

O usuário retornou `appCheck/recaptcha-error` na prévia 5178. A orientação oficial do Firebase para ambientes localhost é o [debug provider](https://firebase.google.com/docs/app-check/web/debug-provider), sem adicionar localhost à lista de domínios confiáveis do reCAPTCHA. O cadastro de uma credencial debug é separado da migração/gate C02 e não foi executado nesta preparação.

Preparado `scripts/stitch-local-app-check.mjs`, usado somente pelo servidor de desenvolvimento da prévia Stitch e desligado por padrão. Exige opção explícita, modo homologação, projeto/app HML coincidentes, arquivo regular privado do usuário fora das raízes servidas, bind estrito 127.0.0.1:5178 e filesystem estrito. Um script externo same-origin inicializa o debug token antes dos módulos Firebase; o token não aparece no HTML, fonte ou bundle. O endpoint não aceita origem externa, Host diferente, método distinto ou query adicional e responde com no-store e política de recurso same-origin. Nenhuma chave/token real foi gerada, registrada, armazenada ou servida nesta rodada.

Passaram `node --test scripts/stitch-local-app-check.test.mjs`, lint dirigido e build Stitch homologação, mantendo o aviso de chunks grandes. Os testes usam somente UUID sintético nunca registrado; cobrem exclusão de build, ativação, bootstrap, isolamento de origem/host/URL/método, modo/projeto, permissão do arquivo e proteção contra servir diretamente o arquivo da credencial. Atestação real e entrada autenticada continuam não verificadas. O plano sem segredos está em `.local/stitch-app-check-debug/registration-plan.json`; a execução depende da autorização específica para cadastrar o token debug no app HML e habilitar seu uso nesta prévia. Sem alteração remota, deploy, novo gate, commit ou push.

## 2026-12-09 — Auth válido e App Check ausente na entrada HML

Após o novo relato de erro, a releitura de `mandatoTeam` confirmou `ACTIVE` e `MANDATO_TEAM_V2_ENABLED=true`. Logs recentes do serviço mostraram chamadas POST HTTP 401 com `auth:VALID` e `app:MISSING`, inclusive às 23:05 UTC: a requisição falha antes da consulta de permissões. Não foram expostos identidade, conteúdo, headers ou tokens. A consulta dos logs de App Check não retornou falha registrada que explicasse a troca do token; ausência de log não comprova saúde do provider.

A configuração pública servida em 5178 corresponde ao app HML e à chave pública do arquivo local; a chave não foi mostrada. O GET administrativo de `recaptchaV3Config` retornou HTTP 200 para esse app. Isso confirma a existência do registro, não a correspondência do par de chaves, domínio autorizado ou atestação do navegador. Referências oficiais: [registro v3](https://firebase.google.com/docs/reference/appcheck/rest/v1/projects.apps.recaptchaV3Config/get) e [desenvolvimento local](https://firebase.google.com/docs/app-check/web/debug-provider).

O cliente agora aguarda `getToken` em `ensureAppCheckToken()` antes da Callable de Equipe. Uma falha de atestação impede o envio da requisição protegida; a navegação continua fechada e mostra somente códigos conhecidos do provider, sem erro bruto. A inicialização permanece única e a obtenção pode ser repetida após uma falha. A exceção com chave ausente permanece limitada ao transporte explicitamente emulado; App Check remoto não foi desligado e nenhum token debug foi criado ou registrado.

Passaram os testes de App Check/configuração, lint dirigido, build Stitch de homologação com configuração pública local e 12 cenários de navegador TEST de entrada/navegação. O build manteve o aviso de chunks grandes. Os testes de SDK usam substitutos sintéticos e não certificam atestação real. O motivo da ausência de App Check no navegador ainda depende do código de erro do provider; foi solicitado ao usuário o texto do Console, pois o host de acesso à sessão está indisponível. Recarregar completamente a 5178 aplica o transporte corrigido e permite obter uma mensagem específica. Sem deploy, novos gates, migração adicional, commit ou push nesta rodada.

## 2026-12-09 — Corte C02 v2 em HML e ativação da entrada

Após o usuário autorizar a continuidade aqui da janela descrita, `--preview` reconfirmou as 34 Functions legadas/regras compatíveis, hash da origem igual ao anterior, um membro e nenhuma permissão adicionada. A comparação do backup com o estado remoto confirmou 61 serviços, 10 agendamentos e 4 filas sem divergência. Evidências privadas em `.local/stitch-c02-readiness/preview-current.json` e `maintenance-snapshot-verification.json`.

A pausa inicial interrompeu no HTTP 409 do PATCH de checagem IAM em `bootstrapadmin`, depois de pausar filas/agendamentos e restringir dois serviços. O serviço foi inspecionado e estava pronto. Corrigido `scripts/mandato-hml-maintenance.mjs` para usar `gcloud run services update --invoker-iam-check`/`--no-invoker-iam-check`, com limite de projeto/região e comparação dos templates antes/depois; o teste cobre direção e rejeição de alvo fora de HML. A manutenção foi continuada após inspeção e concluiu a restrição dos 61 serviços. `--observe-maintenance` relê IAM, checagem de invocação, filas/agendamentos e implantação e exigiu 600 s; esse prazo foi cumprido antes de `--apply`, que repetiu as conferências.

A transação `7306faa3-7d20-48d2-9e8f-f9efe4015ec6` aplicou v2 ao único membro e ao guard, criou seis perfis de sistema e reservas de nomes, backup de autoridade e auditoria. UID, vínculo, senha e demais campos funcionais foram preservados; as atribuições continuam `assessor_orcamento` e `gestor_gabinete`. A verificação por leitura comparou todos os hashes do alvo ao recibo e executou o handler canônico de navegação sobre o Firestore real: policyRevision 1, memberRevision 2, permissões efetivas iguais às da prévia e destino `office.team` disponível. Essa chamada administrativa não passa por Auth/App Check/Callable do navegador. Recibos `cutover-request.json`, `cutover-result.json` e `cutover-authority-verification.json` no mesmo diretório privado.

O controlador restaurou as entradas, filas e agendamentos; uma comparação independente conferiu políticas IAM, checagem de invocação, inventário e estados originais nos 61/10/4 recursos. Em seguida foi atualizado somente `MANDATO_TEAM_V2_ENABLED` de `mandatoTeam` para `true`. A Function voltou a `ACTIVE`. A comparação inicial detectou referência de origem regenerada pelo Cloud Functions; a inspeção demonstrou que, substituindo apenas essa referência pela original, todos os demais campos têm o hash capturado antes da ativação. Foram baixados os dois pacotes e comparados os hashes de todos os arquivos: conteúdo idêntico. Recibos `team-gate-activation.json`, `team-gate-inspection.json` e `maintenance-restoration-verification.json` preservam o resultado sem valores de ambiente ou credenciais. Nenhum outro gate foi ativado; não houve publicação de código, Hosting ou índices.

Passaram build de Functions, testes dos controladores de migração/manutenção, lint dirigido e `npm run check:docs`. As prévias 5178 e 5180 responderam; o módulo servido na 5178 confirmou modo homologação e presença da chave pública App Check, sem mostrar seu valor. O host de acesso ao navegador estava indisponível, portanto sessão real, App Check, transporte Callable e percurso integrado continuam sem comprovação. Próxima ação: revalidar a entrada com a sessão do usuário na 5178 e conferir os fluxos autorizados. A etapa 2 continua aberta pela auditoria legada da Agenda e verificações restantes. Nenhum commit ou push.

## 2026-12-09 — Rotas privadas exatas no shell Stitch

A revisão local encontrou que o shell descartava segmentos extras ao resolver os aliases TEST: `/political/carometro/desconhecido` abria o Carômetro. O roteiro ampliado reproduziu o defeito antes da correção. A resolução agora exige o alias completo ou um caminho canônico cadastrado; filhos desconhecidos e barras internas duplicadas permanecem indisponíveis, sem montar o shell privado nem trocar a URL. Rotas privadas reconhecidas aceitam barra final e preservam query, fragmento e grants. Notícias e Pesquisa deixam de apresentar o rótulo de prévia C06; os consumidores C06 continuam identificados como sintéticos.

Passaram os 12 cenários de `tests/stitch-entry.browser.mjs` no Chrome local com origem TEST isolada na porta 5180, incluindo cinco caminhos desconhecidos, links C06 convertidos, barras finais em Minutas/Monitores/Notícias/Pesquisa/Comunicação C08 e negação C06 sem grant. As capturas de Minutas e Monitores nos dois temas e tamanhos estão em `.local/stitch-entry/c06-*.png`; foram inspecionadas capturas desktop e celular, sem transbordamento horizontal nos cenários móveis. Uma execução intermediária não iniciou por encerramento do servidor (`ERR_CONNECTION_REFUSED`); após reiniciá-lo, o roteiro completo passou. A prévia HML da porta 5178 não foi substituída.

Passaram o teste dirigido `node --test tests/mandato-governance-v2.test.mjs`, lint dirigido e builds Stitch TEST e homologação. O build homologação usou configuração Firebase/App Check fictícia e não chamou serviços remotos; ambos emitiram aviso de chunks grandes. `npm run check:docs` e a conferência de whitespace também passaram.

A etapa 2 permanece aberta. A auditoria legada continua pendente conforme orientação anterior, e a janela de manutenção HML foi submetida à autorização específica do usuário; não houve pausa remota, corte, ativação, deploy, commit ou push nesta rodada. O procedimento remoto segue em [Operação](operations.md#migração-administrativa-c02-v2-do-gabinete-único-em-hml).

## 2026-12-09 — Checagem IAM de invocação desabilitada nas 40 Functions de produção

Após solicitação explícita do responsável para todas as Functions de produção, o inventário de todas as regiões em `campanha-ulissis-lima` encontrou 40 Functions `GEN_2`, todas ativas em `southamerica-east1`, correspondentes a 40 serviços Cloud Run. O backup administrativo registrou um serviço com `invokerIamDisabled:true` e 39 com o campo desligado/ausente. A configuração anterior, ETags e hashes de templates foram preservados em `.local/prod-function-invoker-iam/backup.json`, sem credenciais ou conteúdo de variáveis de ambiente.

O controlador `scripts/disable-prod-function-invoker-iam.mjs` limitou os alvos ao projeto e inventário aprovados, releu cada template e executou `gcloud run services update --no-invoker-iam-check` nos 39 serviços restantes. A leitura final repetiu o inventário completo e os metadados dos 40 serviços: todos com a checagem desabilitada, nenhum em reconciliação e todos com hash de template idêntico ao original. `execution.json` e `verification.json`, no mesmo diretório privado, confirmam `changed:39`, `alreadyDisabled:1`, `total:40` e `success:true`.

A tentativa REST inicial retornou HTTP 409; o registro administrativo atribuiu o conflito a nome de revisão já existente com configuração distinta, sem operação aceita. Uma falha local de retomada foi corrigida antes do comando oficial; o fluxo de leitura/alteração/releitura recebeu testes próprios. Passaram cinco testes do controlador, lint dirigido e `npm run check:docs`. A decisão operacional e os limites estão no [ADR 038](adr/ADR-038-invocacao-sem-checagem-iam-producao.md).

A operação não alterou imagens, código, templates, identidades de execução, bindings/papéis IAM, regras de dados, configuração Firebase Auth, App Check ou grants de gabinete. Nenhum endpoint de negócio, webhook, job ou pagamento foi invocado para validar o ajuste. A checagem de invocação removida não equivale a certificado de autorização dos handlers. HML, migração C02, manutenção pendente, commit e push ficaram fora desta operação.

## 2026-12-09 — Deploy das barreiras C02 em HML e manutenção bloqueada

Após aprovação explícita do recorte de implantação, os hashes do candidato foram conferidos e `npm run check:deploy` passou com configuração pública HML. Foi criado snapshot isolado em `.local/stitch-c02-deploy-2026-12-09`, com Functions/regras, sem Hosting ou índices. A única diferença posterior ao manifesto era a formatação do módulo administrativo sem exportação de endpoint; os arquivos dos serviços e das regras permaneceram iguais. A primeira tentativa não interativa foi recusada antes de atualizar Functions por falta de seis parâmetros novos; foram explicitados como `false` somente no snapshot, preservando os gates fechados. A reexecução terminou com código zero, 34 confirmações de atualização e publicação da release de regras. O console do deploy foi tratado sem registrar credenciais.

`node scripts/migrate-mandato-hml-v2.mjs --preview` após a publicação conferiu individualmente as 34 origens e a release Firestore: zero divergências, regras correspondentes e `readyForMaintenance:true`. O hash da origem de autoridade permaneceu o da prévia anterior; continua com um membro/guard v1 e nenhuma ação adicional proposta. Isso confirma implantação das barreiras, não corte ou autenticação integrada. `deploy-final.log`, `deploy-execution.json` e `preview-after-deploy.json` guardam os comprovantes sanitizados em `.local/stitch-c02-readiness`.

Foi implementado o controlador administrativo `scripts/mandato-hml-maintenance.mjs`, com snapshot privado de políticas IAM e estados de Scheduler/Cloud Tasks, fechamento temporário de invocação e restauração das configurações originais. O teste de conservação de política/condições/auditoria e lint dirigido passaram. A consulta de preparação registrou 61 serviços, 10 agendamentos e 4 filas; 27 serviços tinham a verificação IAM de invocação desabilitada, por isso remover apenas bindings não seria suficiente. A observação de manutenção agora exige também a verificação IAM efetiva. A drenagem calculada é de no mínimo 600 segundos após fechar as entradas, além do tempo de corte/restauração. O snapshot ficou em `maintenance-backup.json`, privado, sem credenciais e fora do versionamento.

A execução `node scripts/mandato-hml-maintenance.mjs pause` foi rejeitada pela revisão automática antes da criação do processo. O motivo foi indisponibilidade ampla de HML sem autorização explícita da manutenção; a aprovação então recebida cobria o deploy. Nenhum agendamento/fila foi pausado nem política de invocação alterada. Foi solicitada autorização específica da janela ao usuário. Não houve migração de autoridade, ativação de gate, alteração de Auth/senha, commit, push ou auditoria das coleções legadas da Agenda. O login Stitch continua dependente do corte e da validação Auth/App Check reais.

## 2026-12-09 — Adaptador administrativo HML e bloqueio por implantação legada

O usuário solicitou preparar/aplicar a migração C02 v1→v2. Foram criados `functions/src/mandato-hml-migration.ts` e `scripts/migrate-mandato-hml-v2.mjs`, sem exportar Callable ou agenda. O recorte administrativo usa IAM existente do Firebase CLI e aceita somente HML, gabinete contratado e exatamente um membro v1 reconciliado com as duas atribuições já existentes. Não cria conta, altera senha, promove a plataforma ou acrescenta ações. O corte é transação única com revisão/hash de tenant/guard/membro, criação dos seis perfis de sistema e nomes, atualização somente da autoridade, backup privado e auditoria. A recuperação exige alvo sem divergência e gate desligado; conserva o histórico. O executor de ensaio existente continua sem acesso remoto.

O transporte verifica os pacotes individuais das 34 Functions legadas enumeradas no script, por geração de origem e SHA-256 do conteúdo, os arquivos de segurança e a release de regras. Não agrupa aprovações por CRC32C. A observação de manutenção verifica Scheduler/Cloud Tasks pausados e fechamento de invocação, vincula a observação local à origem/implantação e exige permanência pelo timeout máximo mais 60 segundos antes da aplicação. O script não publica código/regras, altera IAM ou ativa gates.

A prévia somente leitura real passou e retornou um membro v1, revisão de origem 1, seis perfis de destino, nenhuma ação adicional e recusa de prontidão operacional. Os 34 pacotes legados diferiram do compilado protegido; o pacote `createPerson` de `2026-12-09T13:03:48.832386814Z` contém 335 arquivos, sem `mandato-authorization` ou chamada `requireLegacyMandato`, enquanto `mandatoTeam` de `2026-12-09T09:46:19.147996847Z` contém outro pacote com as barreiras. A release Firestore consultada não contém `legacyClient`, `legacyCabinet`, `policyVersion` ou o match privado `mandatoGovernance`. O resumo sanitizado fica em `.local/stitch-c02-readiness/migration-preview.json`; metadados e regras consultadas ficam no mesmo diretório. `deployment-review.json` delimita os 34 alvos, os hashes do compilado candidato, as origens anteriores e a release de regras, excluindo Hosting e índices da Agenda; é material para revisão, não aprovação do diff acumulado. Isso comprova implantação heterogênea e bloqueia declarar convergência, não autoriza publicar o diff acumulado do workspace.

Passaram quatro cenários do adaptador no emulador, dois testes do transporte executados diretamente com Node e a regressão de 27 cenários de migração/consumidores v2/regras privadas no emulador Firestore. O percurso inclui navegação do handler real após o corte sintético, conservação exata dos grants, reserva canônica de nomes, idempotência, restauração de autoridade e recusa de recuperação após mutação operacional. A rede externa dos testes foi bloqueada. Na primeira rodada, a expectativa de erro sem identidade de operador estava incorreta; foi ajustada para verificar a recusa por falta de convergência com operador válido. A primeira tentativa de prévia SDK com credencial `refreshToken` foi recusada pela inicialização do Firestore; o transporte passou a usar o cliente Firestore com credencial administrativa authorized_user mantida apenas em memória. A compilação também identificou quatro erros de tipo locais, corrigidos antes do ensaio final. Functions build, lint dirigido e `npm run check:docs` passaram. Não houve migração, manutenção, atribuição de grants, ativação de gate, deploy, push ou escrita remota. O acesso do navegador continua bloqueado até implantação protegida, corte e validação real.

## 2026-12-09 — Pré-requisitos remotos C02 antes da ativação

Após pedido de continuidade, a conferência somente leitura em `campanha-ulissis-lima-hml` limitou a projeção Firestore aos campos de estado/autoridade do tenant, guard e membros do gabinete HML previsto no contrato. Foram encontrados tenant ativo em modo Mandato, guard v1 `ready`, revisão 1, `managerCount:1`, e um único membro ativo com `policyVersion:1`, revisão 1 e perfis `gestor_gabinete`/`assessor_orcamento`. O membro não possui o vínculo v2 de governança coincidente; o guard não contém os metadados v2 exigidos pelo resolvedor. Portanto `readyForV2:false`. A consulta não leu contatos, nomes ou credenciais; o resultado omite UID e identifica o membro por alias. Roteiro e resumo sanitizado locais: `.local/stitch-c02-readiness/audit-readonly.cjs` e `result.json`.

A ativação foi retida por pré-requisito não satisfeito: o serviço C02 v2 continuaria recusando esse estado mesmo com gate ligado. O contrato exige adaptador administrativo HML separado do executor de emulador, releitura transacional com revisões/hashes, backup dos campos de autoridade, auditoria, recuperação e convergência legada efetivamente conferida antes do corte v1→v2. Não houve migração, alteração de perfil, atribuição de grants, ativação de gate, deploy ou escrita remota. A auditoria de `events`/`people`/`sources` permanece pendente por orientação do usuário e não foi executada nesta conferência.

## 2026-12-09 — Gate remoto C02 desligado em HML

Após trocar a prévia da porta 5178 de TEST para homologação e confirmar o formulário sem seletor TEST no Chrome, o usuário relatou falha na verificação de permissões. A consulta somente leitura `gcloud functions describe mandatoTeam --gen2 --region=southamerica-east1 --project=campanha-ulissis-lima-hml`, limitada a estado, atualização, URI e ao gate, retornou `state:ACTIVE`, `MANDATO_TEAM_V2_ENABLED:false` e atualização `2026-12-09T09:46:19.147996847Z`. O handler local recusa com `POLICY_UNAVAILABLE` quando o gate está desligado. Isso confirma um bloqueio remoto da navegação, mas não identifica o erro da requisição específica do usuário: o host de acesso ao navegador estava indisponível, e não foram consultados tokens, credenciais nem payloads privados. Auth, App Check e a preparação do gabinete ainda precisam de validação própria. Não houve ativação de gate, migração, deploy ou escrita remota. A auditoria legada da Agenda continua pendente por orientação do usuário.

## 2026-12-09 — Destinos C06 e negação de links sem integração

Continuação após o commit local `7071ca0`. A revisão encontrou que `/propostas/minutas` e `/propostas/monitores` convertiam a URL, mas o shell original não reconhecia `/legislativo/minutas` e `/legislativo/monitores`, exibindo indisponibilidade. Foram registrados os três caminhos canônicos C06 no roteamento e no menu. O teste passou a exigir os títulos e o shell das páginas após a conversão, além da conservação de query e fragmento. A montagem C06 continua restrita a TEST; não houve liberação operacional.

A mesma revisão encontrou `/political/agenda-oficial` ligado a `political.events` e a uma fixture que exigia grants de Eventos. A montagem e sua associação foram retiradas da entrada integrada; a fixture isolada foi preservada para revisão futura, sem representar política C02. `/agenda` e `/political/agenda-oficial` continuam fechados até consumidor e auditoria próprios da Agenda Oficial. O menu mantém a opção indisponível, sem conceder acesso pelo grant C08.

Passaram os 12 cenários de `tests/stitch-entry.browser.mjs` no Chrome local, com requisições externas bloqueadas. Além de minutas e monitores autorizados, foram verificados os caminhos canônicos C06 e o filho antigo de monitores negados para perfis de Notícias, Eventos somente leitura e Comunicação C08. Para os perfis amplo TEST, Notícias e Eventos somente leitura, os dez caminhos `/agenda`, `/political/agenda-oficial`, `/alertas`, `/resultados-2026`, `/meu-resultado`, `/financeiro`, `/pagamentos`, `/reembolsos`, `/configuracoes` e `/conformidade` mantiveram indisponibilidade, URL, query e fragmento sem montar o shell privado. Capturas de minutas e monitores em claro/escuro foram inspecionadas em `.local/stitch-entry/c06-{minutas,monitores}-{light,dark}.png`. Os ícones locais do shell apareceram corretamente com rede externa bloqueada.

Passaram builds da prévia original em `--mode test` e `--mode homologacao`, lint dirigido nos dois arquivos alterados de código/teste e `npm run check:docs`. Ambos os builds emitiram aviso de chunks acima de 500 kB. A primeira inicialização Vite foi bloqueada pelo sandbox (`listen EPERM`); a execução autorizada fora desse limite iniciou a porta 5178. Não houve alteração de Functions nesta rodada. Sessão, grants e fontes do navegador são sintéticos, em memória: não comprovam restauração Auth, App Check, Callables remotas, link público independente ou aceite visual do usuário. A auditoria legada continua dependendo da identificação do projeto autorizado com registros; a varredura HML anterior retornou zero. O usuário solicitou deixar essa auditoria pendente nesta continuação. Não houve novo commit, push, deploy, ativação de gate ou escrita remota.

## 2026-12-09 — Seleção isolada do commit C08 e dependências do shell

Após autorização para consolidar as dependências necessárias, o recorte foi reconstruído sobre HEAD em `/tmp/c08-review`, sem depender dos demais arquivos locais. Foram incluídos os componentes, estilos e fixtures já importados pelo shell, o carregamento compartilhado e a importação tardia do cliente territorial para evitar inicialização Firebase em TEST. A seleção preserva fora do commit os consumidores de Notícias e Pesquisa Legislativa e os destinos de backend de outras famílias. Os roteiros selecionados cobrem dez cenários de entrada/shell, Evento, Feedback público e avaliação operacional, todos aprovados no Chrome TEST com porta configurável. Os três testes dirigidos do cliente/adaptadores passaram. O teste C02 no emulador Firestore confirmou negação de Portaria sem leitura/escrita conjunta e de Comunicação sem leitura de Eventos/Segmentos. Builds isolados TEST e Functions, lint dirigido e documentação isolada passaram. A primeira seleção incompleta não compilou; uma tentativa de navegador sem configuração TEST inicializou Firebase antecipadamente, corrigida pela importação tardia; os roteiros públicos antigos usavam porta fixa e passaram após receber configuração de origem. O roteiro operacional foi separado do cenário de Notícias, fora deste commit. Não houve autenticação HML, App Check remoto, Callable remota, upload Storage, deploy, gate ou push. A etapa 2 segue aberta; a auditoria legada da Agenda requer recorte autorizado com registros.


## 2026-12-09 — Eventos C08 no Stitch original com transporte protegido

O shell original passou a montar `/eventos`, `/eventos/detalhe`, `/eventos/portaria`, `/eventos/acervo` e `/eventos/qr-evento` no modo real sob projeção C02. Links internos apontam para esses caminhos canônicos. O adaptador C08 encaminha operações de acervo a `mandatoEventMedia`. Portaria exige leitura e escrita de Eventos, inclusive no destino C02 projetado pelo backend; o perfil apenas de leitura foi negado em acesso direto no navegador TEST, enquanto acervo e QR do evento abriram pelos caminhos canônicos. O link de pesquisas do Evento também aponta para `/eventos/pesquisas` em TEST. O percurso de edição, detalhe, retorno à Agenda Interna, convite, inscrição e retirada passou no Chrome local com fixture TEST; o roteiro do shell passou em 12 cenários. Passaram também dois testes dirigidos do adaptador, teste de projeção de destinos no emulador Firestore, build de Functions, builds Stitch TEST e homologação com configuração pública fictícia e lint dirigido. Uma primeira tentativa do roteiro de navegador não tinha `PLAYWRIGHT_MODULE`; a reexecução com a instalação local passou. O modo HML foi apenas compilado: não houve login autenticado, atestação, upload Storage, chamada remota, ativação de gate ou deploy.

## 2026-12-09 — Varredura sanitizada da Agenda em HML

O usuário executou `agenda-export` no projeto `campanha-ulissis-lima-hml` e obteve `collectionCounts:{events:0,people:0,sources:0}`. Conferi o manifesto local em `.local/stitch-agenda-sanitized-2026-12-09`: `sourceProject` corresponde a HML, `documents:0`, `authUsers:0`, `policy.sanitized:true` e `policy.agendaOnly:true`; o NDJSON possui zero linhas. Reexecutei somente o auditor local, que confirmou `snapshotHasEvents:false` e todas as contagens zero. Isso comprova ausência de documentos nessas três coleções raiz no recorte exportado de HML naquele momento; não avalia linhas legadas de outro projeto, cobertura `UNINDEXED_LEGACY_ROWS`, proveniência de coordenadas ou custo com cardinalidade real. Não houve escrita remota.

## 2026-12-09 — Rota de Eventos no Stitch original

O destino C02 `political.events` ganhou o caminho canônico `/eventos` no shell original em TEST. O menu e o encaminhamento inicial usam esse caminho, sob `politica.eventos.read`. O perfil somente leitura abriu a Agenda Interna, seguiu `/eventos?event=…#detalhe` para um evento autorizado preservando query e fragmento e manteve `/agenda?data=2026-12-09#compromissos` indisponível, sem trocar a finalidade; ao voltar para `/eventos`, abriu a mesma página. O perfil TEST com C06 também manteve `/propostas?tema=saude#documento` indisponível, sem herdar acesso a planos eleitorais; os dois filhos legados C06 continuaram convertidos após autorização. Passaram 12 cenários de `tests/stitch-entry.browser.mjs` no Chrome local, lint dirigido e build TEST com configuração pública fictícia. A fonte e a sessão são sintéticas; `/eventos` permanece fechado no modo real, onde a montagem completa e a integração remota continuam pendentes.

O novo modo `agenda-export` de `scripts/firebase-prod-snapshot.mjs` foi registrado em `docs/operations.md` para execução no projeto Firebase que contém os dados legados. Ele varre somente as coleções raiz `events`, `people` e `sources`, inclusive linhas sem `tenantId`, e grava uma projeção mínima com caminhos fictícios, indicadores de campos, equivalência pseudonimizada dos endereços e classificação de coordenadas. Não lê Auth nem copia nomes, contatos, endereços, coordenadas ou texto livre; o formato somente de auditoria é recusado por importação e geração de seed. Dois arquivos de testes locais do auditor/sanitizador e lint dirigido passaram. Nenhum export ou leitura remota foi executado nesta rodada; uma varredura de coleção viva não é um snapshot transacional de todas as páginas.

## 2026-12-09 — Concorrência de revogação C08 no emulador

O teste de `mandato-event-surveys.integration.cjs` pausa a emissão do convite após a leitura transacional de autorização e inicia a revogação do perfil sem aguardá-la dentro da transação. Em seguida, libera a emissão e aguarda ambas as operações. Aceita as duas ordens seriais possíveis: se o convite foi confirmado antes da revogação, o token deixa de abrir a avaliação; se a revogação venceu, a emissão é negada. Depois da revogação, novo convite é negado e a quantidade persistida corresponde ao resultado confirmado. `npm --prefix functions run build`, o teste dirigido e a suíte completa de 12 testes C08 passaram no Firestore emulado de projeto demo. A suíte emitiu um aviso de timeout de lock do emulador durante uma disputa, sem falha de teste. O cenário não comprova a ordem de commits em HML, Callable remota, Auth ou App Check.

## 2026-12-09 — Filhos legados C06 no shell Stitch original

No `firebase-app/stitch-shell-preview.tsx`, os links `/propostas/minutas` e `/propostas/monitores` passam a trocar para `/legislativo/minutas` e `/legislativo/monitores` somente após a projeção C02 autorizar o destino correspondente. Query e fragmento são preservados. O perfil TEST com acesso C06 abriu os dois caminhos; o perfil somente de Notícias manteve `/propostas/minutas?filtro=abertas#rascunhos` indisponível sem mudar a URL. `tests/stitch-entry.browser.mjs` passou em 12 cenários no Chrome local contra Vite `--mode test` isolado na porta 5188. Passaram também lint dirigido, build TEST com configuração pública fictícia e whitespace dirigido. A sessão e os dados são sintéticos; C06 não está montado em modo real e a conversão não comprova integração HML.

## 2026-12-09 — Entrada Stitch local com login real selecionado

Após autorização explícita do usuário, a prévia local `http://127.0.0.1:5178/` foi reiniciada em `--mode homologacao` com a configuração pública HML. O build da prévia nesse modo passou e incluiu o módulo `firebase-mandato-session`. No Chrome local, `/entrar` exibiu o formulário de login e não apresentou o seletor de cenário TEST. Nenhuma credencial foi usada; não houve autenticação bem-sucedida, restauração de sessão após recarga, atestação App Check, chamada de Callable autenticada, mudança de gate ou deploy. `node --test tests/mandato-session.test.mjs tests/mandato-governance-v2.test.mjs` passou. Uma invocação anterior do runner incluiu por engano um roteiro de navegador sem `PLAYWRIGHT_MODULE` e falhou na preparação; os dois testes de unidade foram reexecutados separadamente e passaram.

## 2026-12-09 — Revogação no consumidor C08 e links legados em TEST

O roteiro `tests/stitch-c08-operational-survey.browser.mjs` passou no Chrome local com a emissão de convite deliberadamente pendente na fonte sintética. A negativa `permission-denied` acionou nova projeção C02 sem o destino, removeu o painel e não exibiu link de avaliação pública; a URL permaneceu `/eventos/comunicacao`. O mesmo roteiro manteve query e fragmento de `/agenda?data=2026-12-09#compromissos` e `/propostas?tema=saude#documento` quando o perfil somente de Notícias recebeu indisponibilidade, sem redirecionar para outra finalidade. O percurso anterior de criação, resposta, retirada, encerramento e token inválido também passou. A simulação de negativa fica apenas na fonte TEST; não comprova a corrida transacional do backend ou a projeção remota.

Passaram os três arquivos de testes dirigidos de navegação/fonte C08, lint dirigido, build da prévia TEST com configuração pública fictícia e `git diff --check` dirigido. Não houve teste em homologação, deploy, commit ou push.

## 2026-12-09 — Barreira de leitura da avaliação C08

O painel `OperationalSurveys` passou a exigir simultaneamente `politica.segmentos.read` e `politica.eventos.read` na projeção C02 antes de mostrar avaliações e inscrições já carregadas. A opção de escrita também depende dessas leituras e de `politica.comunicacao.send`. Passaram `npx oxlint firebase-app/stitch-political/operational-surveys.tsx`, `node --test tests/stitch-c08-operational-source.test.mjs`, build da prévia TEST com configuração pública fictícia e `tests/stitch-c08-operational-survey.browser.mjs` com Chrome local. O roteiro de navegador cobriu o percurso completo anterior, mas não injetou revogação durante uma operação pendente. Nenhum teste remoto ou em homologação foi feito.

## 2026-12-09 — Revogação na fixture C08 e auditoria local da Agenda

A fonte sintética da avaliação operacional passou a revalidar os grants após a leitura assíncrona do evento e da inscrição, antes de devolver listas ou criar convites. Dois testes dirigidos comprovaram que a revogação nesses intervalos retorna `permission-denied`, sem recibo de convite. Isso melhora a fidelidade da fixture TEST; não substitui a verificação do consumidor sob revogação no navegador nem a corrida transacional do backend. `node --test tests/stitch-c08-operational-source.test.mjs tests/stitch-c08-source.test.mjs`, lint dirigido, build da prévia TEST, `npm run check:docs` e diff dirigido passaram. O roteiro `tests/stitch-c08-operational-survey.browser.mjs` passou novamente após a mudança, sem injetar revogação durante a operação.

O auditor local executado sobre `.local/firebase-dr-fernando-sanitized` retornou `snapshotHasEvents:false`, com zero documentos `events`, `people` e `sources`. Esse recorte não permite resolver `UNINDEXED_LEGACY_ROWS`, proveniência de coordenadas ou custo com cardinalidade real. Não houve leitura de HML.

## 2026-12-09 — Negação durante operação C08 local

O teste dirigido de `createStitchC08Source` passou com uma emissão de convite ainda pendente: uma resposta `permission-denied` da Callable rejeitou a operação e acionou a revalidação da navegação, sem produzir recibo de sucesso no adapter. `node --test tests/stitch-c08-source.test.mjs` e `npm --prefix functions run build` passaram. No navegador TEST, o cenário com grant somente de notícias manteve `/comunicacao?origem=alerta#publicacao` com query e fragmento, e bloqueou o acesso direto a `/eventos/comunicacao` sem mudar a URL. O roteiro completo `tests/stitch-c08-operational-survey.browser.mjs` passou novamente depois dessa verificação. `npm run check:docs` e lint dirigido também passaram.

Uma tentativa de testar revogação transacional durante a emissão no emulador Firestore foi interrompida: a atualização do perfil aguardou o bloqueio da transação, criando um impasse no cenário de teste. O cenário instável foi retirado; não há evidência nova sobre essa corrida no backend. Permanecem pendentes a verificação do consumidor C08 sob revogação durante operações, outros links e parâmetros legados, abertura pública independente e integração remota. Nenhum teste em homologação foi executado. `git diff --check` global apontou uma linha em branco ao fim de `.env.homologacao.example`, fora desta entrega.

## 2026-12-09 — Homologação suspensa por orientação do usuário

O usuário determinou que, por enquanto, não sejam feitos testes em homologação. A partir desta orientação, as verificações continuam apenas em código, fixtures, testes e builds locais. A disponibilidade pública da raiz HML registrada abaixo ocorreu antes desta orientação e não será repetida nesta fase. Auth restaurado, App Check, Callables e gates remotos permanecem sem comprovação.

O QR sintético do assessor, o endereço exibido e a ação de cópia agora usam `/captacao/:token`, atendido pela prévia TEST com rota limpa. O formulário e a fonte permanecem sintéticos; Perfil próprio real e captação pública real seguem fechados. Build TEST, lint dirigido, documentação e whitespace dos arquivos da entrega passaram. Sem navegador disponível, não houve conferência visual ou abertura do link nesta rodada.

## 2026-12-09 — Disponibilidade pública do HML informado

O usuário informou `https://campanha-ulissis-lima-hml.web.app`. A leitura somente pública de `HEAD /` retornou `HTTP/2 200`, `content-type: text/html` e `Last-Modified: Tue, 01 Dec 2026 20:18:43 GMT`. O HTML aponta para `/assets/painel-BMtaWznQ.js`, não para um bundle identificável da prévia Stitch original desta rodada. O host de navegador deste chat continuou indisponível e não houve autenticação, App Check, chamada de Callable, escrita remota ou deploy. Essa resposta prova apenas disponibilidade pública da raiz.

## 2026-12-09 — Pesquisa legislativa no shell original

`/pesquisa-legislativa` passou a montar o consumidor Stitch já contratado, sob `legislative.research` e `legislativo.pesquisa.read`. O cenário TEST usa apenas histórico vazio e resultado fictício sem consulta externa; fora de TEST, seleciona `mandatoLegislativeResearch` com App Check inicializado antes da Callable. Negativas de autorização solicitam nova projeção C02. Passaram sete arquivos de testes locais dirigidos, a regressão adicional que separa pesquisa de produção/planos, lint dirigido, builds locais da prévia em TEST e compilação isolada com configuração fictícia, documentação e whitespace dos arquivos da entrega. A checagem TypeScript geral continua com 70 diagnósticos fora destes arquivos. O roteiro de navegador recebeu esse cenário, mas o host permanece indisponível; não houve execução visual nem consulta oficial. Gate, integração remota, deploy, commit e push continuam fora desta rodada.

## 2026-12-09 — App Check em pesquisa legislativa e planos C02

Os clientes de `mandatoLegislativeResearch` e `mandatoElectoralPlans` passaram a inicializar App Check antes das Callables protegidas. O cliente de pesquisa carrega Firebase somente ao executar a consulta, mantendo o parser independente do transporte. O teste dirigido de parser de pesquisa e o lint dos dois clientes passaram. Não houve consulta oficial, atestação real, mudança de gate ou deploy. A checagem global de whitespace passou a apontar uma linha final em `.env.homologacao.example`, alterado fora deste recorte durante a rodada; os arquivos desta entrega não apresentam o problema.

Os transportes de ativação e onboarding também passaram a inicializar App Check antes das Callables que exigem atestação. Passaram os dois testes locais de fonte TEST e o lint dirigido; isso não verifica os endpoints remotos nem altera os gates.

Na fonte compartilhada do workspace Stitch, apenas Eventos e Feedback inicializam App Check antes das Callables que o exigem. O teste local de workbench, lint dirigido e build da prévia TEST passaram após esse ajuste. Nenhuma Callable remota foi chamada.

## 2026-12-09 — Notícias C02 no shell original

`/comunicacao` passou a montar a origem Mandato do consumidor Stitch no shell original, sob `political.officialNews` e `politica.noticias.read`. Em TEST, um cenário somente leitura usa publicação fictícia e não acessa Firebase; fora de TEST o consumidor seleciona `mandatoNews`, com o gate ainda desligado. O cliente compartilhado da Central agora inicializa App Check antes de chamar `mandatoNews` ou `mandatoAlertCenter`, que exigem atestação fora do emulador HML explícito. O cliente C08 compartilhado também inicializa App Check antes dos serviços de Eventos/Pesquisas que o exigem. Uma negativa da Callable força a projeção C02 a fechar o conteúdo enquanto revalida. O roteiro `tests/stitch-entry.browser.mjs` recebeu o cenário de Notícias, mas não foi executado nesta rodada porque o host de navegador continua indisponível.

Passaram quatro arquivos de testes dirigidos (`mandato-session`, `mandato-governance-v2`, `mandato-alert-center-model`, `mandato-event-communications-client`), `oxlint` dirigido, builds da prévia em TEST e homologação (esta última com configuração Firebase e chave App Check fictícias para compilação), `npm run check:docs` e `git diff --check`. Os builds avisaram sobre chunks grandes. A checagem TypeScript geral continua com 70 diagnósticos fora dos arquivos desta rodada. Uma primeira tentativa de recompilar após o ajuste de importação dinâmica falhou ao iniciar `npx` com `EPERM`; a execução direta em TEST e a compilação de homologação com saída herdada passaram em seguida. Não houve inspeção visual, sessão Auth restaurada, atestação, Callable remota, ativação de gate, deploy, commit ou push.

## 2026-12-09 — Retomada da verificação C02 no shell original

`node --test tests/mandato-session.test.mjs tests/mandato-governance-v2.test.mjs` passou (2 arquivos) e `git diff --check` não apontou problemas. A inspeção visual foi tentada novamente, mas o host retornou `The browser access host is unavailable`. O ambiente desta sessão não expõe `VITE_FIREBASE_CONFIG` ou `VITE_APP_CHECK_SITE_KEY`; a configuração local de homologação contém somente nomes de variáveis do fluxo Compose. Não houve sessão Auth real, atestação App Check nem chamada remota nesta verificação. Nenhum deploy, ativação de gate, commit ou push foi executado.

## 2026-12-09 — App Check no transporte C02 do shell original

As fontes de navegação e Equipe da prévia original fora de TEST passaram a reutilizar `firebaseTeamSourceV2`. O adaptador existente inicializa App Check antes de cada chamada a `mandatoTeam`; anteriormente essas duas fontes criavam a Callable diretamente, sem esse passo. TEST continua usando as fontes sintéticas. Integrações usa uma Callable distinta, sem `enforceAppCheck` na configuração local atual.

Passaram `node --test tests/mandato-session.test.mjs tests/mandato-governance-v2.test.mjs`, `oxlint` dirigido e build isolado da prévia em homologação, com aviso de chunks grandes. `tsc --noEmit` terminou com 70 diagnósticos em outros arquivos já alterados do repositório e nenhum nos arquivos tocados nesta rodada; a tipagem geral não está aprovada. Os testes usam fontes/identidades sintéticas; o build comprova montagem do adaptador, mas não executa atestação, restauração Auth após recarga nem Callable remota. Gate, versão implantada e identidade HML seguem sem comprovação. Não houve deploy, publicação, commit ou push.

## 2026-12-09 — Ícones locais no shell Stitch

O componente `Icon` compartilhado por `stitch-shell-preview.tsx` e pelas páginas de Equipe/Integrações passou a renderizar SVGs de `lucide-react`, já instalado, com mapeamento dos nomes usados na prévia. A barra lateral foi ajustada para conservar o espaço dos ícones. Isso remove a dependência de fonte remota nesses controles; outros elementos que usam diretamente `material-symbols-outlined` não foram alterados.

Passaram builds isolados da prévia em TEST e homologação, `oxlint` dirigido, `npm run check:docs` e `git diff --check`. Os builds avisaram sobre chunks grandes. A prévia local iniciou na porta 5178 após autorização do ambiente, mas o host de acesso ao navegador retornou `The browser access host is unavailable`; não houve nova inspeção visual nesta rodada. A apresentação visual e o Auth/Callables remotos seguem sem comprovação. Não houve deploy, publicação, commit ou push.

## 2026-12-09 — Sessão e gabinete no shell original

No `firebase-app/stitch-shell-preview.tsx`, a entrada passou a escolher `createFirebaseMandatoSession` fora de TEST, mantendo a sessão sintética em `--mode test`. A seleção de aliases do Vite também ficou restrita a TEST, para que o transporte real não receba o substituto Firebase da prévia. A projeção C02 e os grants efetivos filtram os destinos; em modo real, somente Equipe e Integrações têm montagem de páginas/fontes Callable nesta entrada. Perfil próprio continua fechado porque seu QR ainda aponta para o fluxo público TEST. Plataforma e demais famílias não foram abertas por esse transporte. Textos de confirmação de Equipe/Integrações deixaram de anunciar TEST no modo real; seletor de cenários permanece só em TEST. O shell original, sua composição e suas páginas foram preservados.

Passaram builds isolados da prévia nos modos TEST e homologacao (`vite build --config stitch-preview.vite.config.ts --mode ...`), `npm run check:docs`, lint dirigido e `git diff --check`; os builds avisaram sobre chunks grandes. O build de homologacao não executa a sessão nem verifica configuração Firebase remota. `tests/stitch-entry.browser.mjs` passou em oito cenários sintéticos. `tests/stitch-office-shell.browser.mjs` passou em oito cenários adicionais no shell original: Equipe e Integrações em desktop/celular, claro/escuro, com navegação, ausência de erro JavaScript e sem overflow horizontal. Capturas em `.local/stitch-office-shell/`; foram inspecionadas Equipe desktop claro e Integrações celular escuro. A fonte de ícones da prévia não carregou com rede externa bloqueada, deixando nomes abreviados visíveis em alguns botões; isso exige correção visual antes de aceite. A checagem TypeScript geral falhou em arquivos de emendas, snapshot, orçamento, funções e fixtures já alterados fora deste recorte; não foi considerada aprovação global.

Os testes de navegador usam sessão, projeção e dados sintéticos. Não houve teste com Auth Firebase restaurado após recarga, Callable remota, gate ativo, integração das demais famílias, deploy, publicação, commit ou push.

## 2026-12-09 — Reconciliação documental do fluxo confirmado

A passagem atual passou a abrir com o estado consolidado: integração das alterações legadas ainda não concluída, base original confirmada, entrada/URLs implementadas apenas com sessão sintética e consumidores externos pendentes. A próxima ação independente foi alinhada ao shell confirmado; a auditoria da Agenda permanece uma dependência específica. As evidências dos shells alternativos foram explicitamente limitadas aos percursos exercitados, sem tratá-las como integração ou aceite da base original. Registros históricos continuam preservados como evidência da época.

Corrigida também a abrangência dos índices: sete ausentes foram auditados em HML, mas cinco correspondem a Agenda/mobilização e dois a filtros de lideranças C07. A documentação de navegação aponta para o estado consolidado e para a revisão por família, sem duplicar o controle de avanço. Passaram `npm run check:docs` e `git diff --check`. Esta rodada alterou somente documentação; não houve integração nova, teste remoto, deploy, commit ou push.

## 2026-12-09 — Revisão das alterações legadas para a base integrada

Após a confirmação do usuário de que o frontend a integrar é o shell original `firebase-app/stitch-shell-preview.tsx`, foi revisado o diff acumulado por família e rastreados os consumidores na prévia. O mapa na matriz registra alterações, relação com a base confirmada e tratamento necessário. Não se presume autoria das demais alterações locais.

Constatações: Agenda, Território, cards de emendas, Posição e Kanban já reaproveitam componentes/modelos compartilhados; parte das mudanças já chega à prévia, com fontes sintéticas. Montagens de Notícias, Central e outros consumidores no workspace antigo não os integram ao shell original. O shell ainda instancia sessão e fontes explicitamente sintéticas; trocar o modo Vite não estabelece integração Firebase. O mapeamento TEST da Agenda Oficial para Eventos não é equivalente ao contrato operacional C02 da Agenda. Wrappers/classes Stitch no financeiro não demonstram paridade funcional. Alterações de autorização, cache por identidade/exercício, evidência financeira, recibos e regras devem ser preservadas e verificadas independentemente da camada visual.

Passaram seis arquivos de testes direcionados: `stitch-official-agenda.test.mjs`, `mandato-house-design.test.mjs`, `mandato-workbench.test.mjs`, `stage-drag.test.mjs`, `mandato-alert-center-model.test.mjs` e `mandato-event-communications-client.test.mjs`. Passaram `check:docs` e `git diff --check`. Esta revisão não certifica exaustivamente todos os hunks do diff, segurança do backend inteiro, paridade visual, restauração Auth remota ou homologação das famílias. Nesta rodada foram atualizados somente os registros da revisão; nenhum componente foi transplantado, removido ou reestilizado, e não houve deploy, commit ou push.

## 2026-12-09 — Landing na raiz e entrada conforme permissões

Correção solicitada pelo usuário: `/` representa a landing, e não o login ou uma rota fixa do gabinete. O frontend integrado reutiliza o corpo e CSS da landing existente de `firebase-app/index.html`, isolando os estilos no Shadow DOM para preservar o shell privado. As interações da landing têm inicialização e limpeza compartilhadas com a página estática. Entrar navega para `/entrar`.

Após resolução da sessão, `/` e `/entrar` encaminham automaticamente para a primeira rota implementada permitida pela projeção C02 e pelo grant efetivo, na ordem dos módulos existentes. Plataforma exige capacidade própria e vai para `/plataforma`. Projeção vazia permanece sem destino; erro permanece fechado com retentativa. Durante restauração/autenticação/resolução não se exibe conteúdo privado. A autenticação desta prévia continua sintética e em memória: a rodada não comprova restauração de Firebase Auth após recarga nem autoriza gravar estado de autenticação no armazenamento do navegador.

Passaram oito cenários de `tests/stitch-entry.browser.mjs` no Chrome com requisições externas bloqueadas: landing pública, entrada completa para Equipe, leitura restrita para Carômetro, Agenda Interna somente leitura, nenhum destino, serviço indisponível, negação da projeção e acesso de plataforma; retorno à raiz na mesma sessão e landing em celular também foram verificados. Capturas em `.local/stitch-entry/landing-desktop.png` e `landing-mobile.png`. Passaram lint dirigido, build TEST isolado em `/tmp/stitch-entry-build` (aviso de chunks grandes), `check:docs` e `git diff --check`. Não houve deploy, commit ou push.

## 2026-12-09 — Raiz da prévia Stitch integrada

Por solicitação do usuário, a prévia integrada original passou a abrir em `/` na porta local 5178. O servidor Vite de desenvolvimento/preview entrega `stitch-shell-preview.html` internamente para navegações HTML sem extensão; a entrada de produção e a landing permanecem com sua configuração própria. O frontend usa BrowserRouter, com caminhos limpos como `/political/carometro`. A raiz apresenta a entrada sintética; a biblioteca visual passou a ter somente `/design-system`. Links antigos da prévia com hash são convertidos antes da montagem do React, preservando caminho e parâmetros.

Passaram as verificações HTTP da raiz e do link direto, lint dirigido e build TEST isolado em `/tmp/stitch-root-build` (com aviso de chunks grandes). No Chrome com solicitações externas bloqueadas, passaram abertura da raiz, login sintético, abertura do Carômetro pelo botão do gabinete, navegação até Recepção, histórico voltar, conversão de `stitch-shell-preview.html#/political/carometro?check=legacy` e recarga na URL limpa, sem erros JavaScript. Roteiro local: `/tmp/check-stitch-root.mjs`. Passaram também `check:docs` e `git diff --check`. Não houve mudança de layout, teste Firebase real, deploy, commit ou push.

## 2026-12-09 — Correção do shell de Comunicação para Stitch

O usuário identificou corretamente que as capturas anteriores de Notícias e Comunicação C08 usavam o shell legado `operational`. Os dez cenários anteriores comprovam comportamento funcional com transporte sintético, mas não comprovam apresentação Stitch. A seleção de shell nas rotas C02 `/comunicacao` e `/eventos/comunicacao` e na fixture foi corrigida para reutilizar `StitchTerritoryOperationalShell`, já existente. A alteração não anuncia destinos ou ativa gates.

Os testes agora exigem `.stitch-operational-shell`, ausência de `.mandate-shell`/`.mp-console` e o tema esperado em `html`. A inspeção das capturas revelou ícones renderizados como palavras; o shell passou a usar os ícones SVG da dependência existente, sem depender de fonte externa. Títulos dos consumidores passaram a declarar a família Plus Jakarta Sans e peso 700.

Passaram novamente os dez cenários `communications`, com transporte sintético, incluindo desktop/celular e claro/escuro, recarga, revogação, somente leitura e repetição idempotente após timeout. Relatório e capturas corrigidas: `.local/mandato-e2e/run-gJaLtn/report.json`. As capturas C08 em desktop claro e celular escuro foram inspecionadas. Passaram lint dirigido, `check:docs` e `git diff --check`. Essa rodada não constitui aceite visual, paridade integral com todas as telas do ZIP ou integração remota. Não houve deploy, commit ou push.

## 2026-12-09 — Aceitação do ADR 020 e consumidores de comunicação

O usuário aceitou explicitamente o ADR 020. Estado atualizado para aceito, com data de aceitação e preservação da data original; índice, arquitetura, contrato C02 e referências atuais foram alinhados. Registros históricos mantêm o estado da época. Aceitação arquitetural não ativa gates, grants, migração ou implantação.

No consumidor de Notícias, negação de autorização ou expiração da sessão em qualquer consulta agora solicita revalidação da barreira C02, fechando o conteúdo privado em vez de apenas manter o retrato anterior. Falhas temporárias continuam preservando o último resultado com aviso. As superfícies de Notícias e Comunicação C08 receberam estilos compartilhados em `components/stitch/communications.css`, limitados a esses consumidores e derivados dos tokens Stitch, eliminando a dependência de estilos da prévia.

Passaram dez cenários de navegador `communications` com os consumidores reais e transporte sintético: desktop/celular × claro/escuro para leitura, recarga e revogação; em C08, preparação sem envio; em Notícias, preservação de resultado sob falha temporária; dois casos adicionais verificaram somente leitura e repetição com comando/UUID idênticos após timeout. Relatório final e capturas: `.local/mandato-e2e/run-7P7Rir/report.json`. As capturas de C08 foram inspecionadas após a correção visual. A fixture não acessa Firebase, não envia mensagens e não comprova App Check ou integração remota. Não foram verificados edição/emissão C08, percursos públicos ou parâmetros de links legados.

Passaram os testes locais de modelo da Central, navegação C02 e parser C08, lint completo (com avisos existentes), build isolado do frontend em `/tmp/stitch-stage2-build` com configuração fictícia e aviso de chunks grandes, `check:docs` e `git diff --check`.

A consulta somente leitura `firebase firestore:indexes --project campanha-ulissis-lima-hml` encontrou 31 índices compostos; nenhum dos sete índices locais com tenant em `events`, `people` e `sources` consta do ambiente. A comparação normalizou metadados extras e ordenação implícita de `__name__`. Resumo sem dados pessoais: `.local/stitch-agenda-index-audit.json`. Ausência foi confirmada; prontidão/latência das consultas não foram comprovadas. A publicação de índices exige autorização específica, conforme AGENTS. A falta de recorte autorizado com documentos legados impede a auditoria de cobertura e coordenadas. Etapa 2 segue aberta. Não houve escrita remota, ativação de gate, deploy, commit ou push.

## 2026-12-09 — Isolamento das rotas no navegador

Localizado Playwright já instalado no runtime, sem instalação de dependências. A regressão `governance-v2/operational-navigation` passou no Chrome. O grupo novo `route-scopes` passou nos quatro cenários desktop/celular × claro/escuro: cada finalidade (`/agenda`, `/comunicacao`, `/eventos/comunicacao`) abre somente com sua projeção sintética própria, mantém a URL após recarga, recusa as outras duas finalidades antes/depois de recarregar e fecha o conteúdo quando a autoridade é revogada. Os três destinos foram disponibilizados somente na fixture com `route-scopes=1`, sem mudança no catálogo operacional ou nos gates. O teste usa a barreira real de navegação com projeções e conteúdo de domínio sintéticos; não comprova os consumidores, App Check ou Firebase remoto.

Relatórios locais: `.local/mandato-e2e/run-gIRQwH/report.json` (uma regressão) e `.local/mandato-e2e/run-Qt455l/report.json` (quatro cenários e doze capturas, com assertiva explícita do tema renderizado; a primeira execução identificou a chave de tema incorreta na fixture, corrigida antes desta evidência). As tentativas no sandbox falharam na preparação por saída vazia de subprocessos; a execução fora dessa restrição passou. Passaram também os testes locais de navegação/parser C08, `check:docs` e `git diff --check`. A etapa 2 continua aberta; auditoria legada, índices remotos, consumidores e decisão do ADR 020 permanecem pendentes. Nenhum deploy, commit ou push.

## 2026-12-09 — Regressão da rota da Agenda Oficial

O cenário sintético de navegador `governance-v2/operational-navigation` foi alinhado à separação C02: sem destino/grant da Agenda Oficial, `/agenda` deve continuar indisponível na mesma URL antes e depois de recarregar, sem abrir Eventos. A passagem também deixou de descrever o destino da Agenda como pendente; consumidor, auditoria legada e índices remotos ainda estão pendentes.

Passaram `node --test tests/mandato-governance-v2.test.mjs tests/mandato-event-communications-client.test.mjs`, `npm run check:docs` e `git diff --check`. A tentativa de executar o cenário de navegador não iniciou: Playwright não está instalado neste ambiente (`0` cenários executados). Não houve verificação visual, integração remota, ativação de gate, deploy, commit ou push.

## 2026-12-09 — Destino C02 da Agenda Oficial

O catálogo local passou a associar `political.officialAgenda` a `/agenda` e `politica.agenda.read`, sem herdar `politica.eventos.read` de `/eventos`. A lista de destinos anunciados por `mandatoTeam` não inclui a Agenda Oficial; o gate da Callable continua desligado, e não há consumidor operacional. O contrato condiciona esse consumidor à auditoria de `events` legados e à validação dos índices. Corrigida a documentação que ainda descrevia o alias antigo de `/agenda` para `/eventos`.

Passaram o build das Functions, o build isolado do frontend em `/tmp` com configuração web pública local e chave fictícia de App Check, o teste de navegação, 19 cenários de `mandato-team-v2.integration.cjs` no Firestore emulado, `npm run check:docs` e `git diff --check`. A primeira tentativa de iniciar o emulador foi impedida pela porta local no sandbox; a execução autorizada do mesmo comando passou. Não houve auditoria remota, medição de custo real, ativação de gate ou integração do consumidor.

## 2026-12-09 — Consumidor local de comunicação e pesquisas C08

`/eventos/comunicacao` ganhou uma superfície Stitch local para listar eventos, inscrições sem contatos, pesquisas operacionais e formulários; permite preparar um aviso para inscrições selecionadas com recibo agregado e aviso explícito de que não há transporte configurado. Não implementa edição, emissão, respostas públicas ou entrega. A navegação exige simultaneamente `politica.eventos.read` e `politica.segmentos.read`; preparar aviso exige `politica.comunicacao.send` no servidor. O destino permanece fora da lista operacional anunciada, mesmo se o gate geral C08 for ligado; nenhum perfil/plano recebeu grants. Páginas inválidas são recusadas; falha de leitura preserva a última página válida, enquanto negação limpa a projeção e solicita revalidação da barreira.

Passaram o build das Functions, o build isolado do frontend em `/tmp` com configuração web pública local e chave fictícia de App Check (repetido após os ajustes finais), o teste do parser C08, `npm run lint` com avisos e 18 cenários de `mandato-team-v2.integration.cjs` no Firestore emulado, inclusive negações com apenas um dos grants. `npm run check:docs` e `git diff --check` passaram após a atualização da passagem. `tsc --noEmit` ainda aponta 70 erros em outros arquivos do repositório e nenhum nos dois arquivos novos. A superfície não passou por verificação visual dos dois temas nem integração real; o build isolado não comprova App Check ou disponibilidade remota.

## 2026-12-08 — Consumidor local de notícias C02

`/comunicacao` passou a ter destino `political.officialNews` e montagem local da origem Mandato da Central C02, sem exibir origens de Emendas/Programas. A projeção preparada exige `politica.noticias.read`, mas o destino ficou fora da lista operacional anunciada e `MANDATO_NEWS_ENABLED` continua desligado por padrão; o grant `politica.segmentos.read` corresponde apenas a `/eventos/comunicacao`, que não é anunciada enquanto seu consumidor C08 estiver em preparação. Passaram o build das Functions, o teste dirigido de navegação e 18 cenários de `mandato-team-v2.integration.cjs` no Firestore emulado, incluindo a separação dos dois grants. `npm run lint` passou com avisos; `npm run check:docs` e `git diff --check` passaram antes desta anotação. O build padrão do frontend não iniciou sem `VITE_FIREBASE_CONFIG`. Uma segunda compilação isolada em `/tmp`, com configuração web pública local e chave de App Check fictícia apenas para validação estática, passou; não comprova integração, atestação ou ambiente implantado. `tsc --noEmit` encontrou 70 erros em outros arquivos do repositório, sem diagnóstico nos três arquivos de frontend alterados, e não é evidência de tipagem geral limpa. A montagem ainda exige build configurado, verificação visual nos dois temas, integração remota e aceite.

## 2026-12-08 — Separação local das rotas de Agenda e Comunicação

O catálogo C02 deixou de converter `/agenda` em `/eventos` e moveu `political.communications` de `/comunicacao` para `/eventos/comunicacao`. A barreira mantém `/agenda` e `/comunicacao` indisponíveis enquanto faltam os destinos próprios e consumidores de Agenda Oficial e notícias; o grant de Eventos ou Segmentos não abre essas finalidades. O teste dirigido `tests/mandato-governance-v2.test.mjs` passou, incluindo links diretos distintos. `npm run build:firebase` foi tentado, mas não iniciou porque falta `VITE_FIREBASE_CONFIG` no ambiente; a compilação do frontend continua pendente. Nenhum gate, perfil ou plano foi ativado.

## 2026-12-08 — Auditoria local da Agenda em snapshot sanitizado

O comando `node scripts/audit-stitch-agenda-snapshot.mjs <diretório-sanitizado>` passou a contar, sem imprimir documentos ou identificadores, linhas `events` com tenant, início, endereço ou coordenadas ausentes/inválidas e endereço divergente da comunidade, além da cardinalidade de `people` e `sources`. Ele recusa manifestos sem marca de sanitização. O teste sintético do auditor passou. Executado contra `.local/firebase-dr-fernando-sanitized`, retornou `events:0`, `people:0` e `sources:0` em um snapshot com 9.001 documentos; logo esse snapshot não permite concluir cobertura legada, cardinalidade do elenco, quantidade de entradas de índice nem qualidade das coordenadas. A auditoria requer recorte autorizado que contenha `events` e conferência de completude do export. Passaram também `npm run check:docs` e `git diff --check`.

## 2026-12-08 — Invalidação de coordenadas na edição C02 da Agenda

A edição C02 de `address`, `churchCommunityId` ou `churchAddress` agora remove `latitude` e `longitude` legadas na mesma transação, evitando que a sugestão use a localização anterior. Uma edição sem mudança de local preserva as coordenadas e os demais campos legados, inclusive atribuições. Passaram `npm --prefix functions run build` e os sete cenários de `mandato-official-agenda.integration.cjs` no Firestore emulado, incluindo o caso novo de mudança de local. A consulta somente leitura ao snapshot sanitizado local encontrou 9.001 documentos, mas nenhum `events`; portanto esse material não comprova cobertura, formato dos compromissos ou qualidade de coordenadas da Agenda. Auditoria em recorte autorizado permanece pendente. Nenhum gate, rota ou dado remoto foi alterado.

## 2026-12-08 — Endereço divergente e pessoa removida na mobilização C02

A sugestão local deixou de usar a coordenada da comunidade catalogada quando o endereço efetivo do compromisso diverge do endereço do catálogo. Sem coordenadas próprias, responde `EVENT_LOCATION_UNAVAILABLE`; com coordenadas próprias válidas, mantém a sugestão. A leitura de atribuições preserva o vínculo de pessoa excluída com nome indisponível e telefone nulo, inclusive para ator com grant de contatos. Passaram `npm --prefix functions run build` e os quatro cenários de `mandato-agenda-mobilization.integration.cjs` no Firestore emulado. A primeira tentativa de emulação falhou porque o sandbox impediu abrir portas locais; a execução fora dessa restrição passou. A proveniência de coordenadas próprias legadas, localização de endereços externos, índices e custo com dados reais continuam pendentes. Nenhum gate ou rota foi ativado.

## 2026-12-08 — Sugestão local da mobilização C02

O adapter C02 passou a sugerir pessoas pela distância entre o compromisso e a comunidade catalogada, com consultas limitadas por tenant, projeção de contatos sob grant separado e cobertura parcial quando faltam dados de localidade. A consulta não grava coordenadas nem chama o cálculo legado ou serviço externo. Um evento sem coordenadas próprias ou comunidade catalogada retorna `EVENT_LOCATION_UNAVAILABLE`.

Passaram `npm --prefix functions run build` e quatro cenários de `mandato-agenda-mobilization.integration.cjs` no Firestore emulado, incluindo isolamento entre tenants, filtro de colaboração, ocultação de telefone, cobertura parcial, ausência de escrita e revogação durante a sugestão. A verificação é local. Endereços fora do catálogo, qualidade real das coordenadas, custo/latência com cardinalidade autorizada, índices implantados e consumidor ainda precisam de validação. Gate, perfis e rotas seguem inalterados.

## 2026-12-08 — Revogação durante a mobilização da Agenda Oficial

Três cenários de `mandato-agenda-mobilization.integration.cjs` passaram no Firestore emulado. Além do fluxo anterior de elenco, contato, escrita e recibo, a leitura de atribuições e a página de elenco agora são testadas com revogação após a primeira autorização e antes da revalidação; ambas retêm a resposta. A escrita é testada com revogação antes da transação: não altera `events`, não cria recibo e a inspeção posterior é negada. Passaram `npm --prefix functions run build` e `git diff --check`. A verificação é local e não mede custo ou latência de dados reais; sugestão C02, consumidor, índices remotos e gate continuam pendentes.

## 2026-12-08 — Paginação indexada da Agenda Oficial

O adapter local de `listCommitments` passou a consultar `events` por tenant em dois recortes indexados: inícios no período e compromissos que começaram antes e o atravessam. O cursor relê a âncora e é vinculado ao recorte e às revisões de autorização. A página solicita no máximo `limit+1` documentos de resultado, mais a âncora quando há cursor. Como a consulta não detecta linhas legadas sem `startsAt` indexável, a cobertura permanece `partial/UNINDEXED_LEGACY_ROWS` até auditoria/migração verificável. Os índices novos estão apenas no repositório; sua implantação e custo de entradas de índice ainda não foram verificados.

Passaram o build das Functions, `npm run lint` (com avisos), `npm run check:docs`, `git diff --check` e seis cenários de `mandato-official-agenda.integration.cjs` no Firestore emulado: isolamento, grants, recibo/revisão, fonte simulada, mais de mil documentos anteriores, 121 compromissos no mesmo dia em três páginas e 60 compromissos que atravessam o período com transição para a página dos iniciados dentro dele. Não houve IDs repetidos. Em uma execução sintética emulada com 5.000 `events`, 1.000 `people` e 1.000 `sources`, a primeira página de 50 compromissos levou 384 ms e a segunda 208 ms; o limite de documentos de resultado solicitados foi 51 e 52, respectivamente (a segunda inclui a âncora). A página do elenco levou 411 ms. A semeadura levou 1.332 ms e ficou fora das leituras. São tempos de uma execução local, sem latência remota, concorrência, cardinalidade real ou medição de entradas de índice. Gate, consumidores e destinos continuam desligados.

## 2026-12-08 — Mobilização C02 e custo da varredura da Agenda

O parser e adapter locais de `mandatoOfficialAgendaMobilization` passaram a separar elenco, contatos e escrita, sob gate desligado. O Firestore emulado verificou tenant cruzado, ausência de telefone sem grant, cursor vinculado à capacidade de contato, revisão de writer legado, recibo repetido/conflitante, pessoa inativa e grant revogado. `suggest` retorna indisponibilidade explícita; não chama a sugestão legada. Passaram `npm --prefix functions run build`, teste do parser, integração emulada, `npm run check:docs` e `git diff --check`. Não houve integração de UI, deploy, commit ou push.

Em medição sintética no Firestore emulado, com 5.000 `events`, 1.000 `people` e 1.000 `sources` do tenant, a primeira página de 50 compromissos levou 3.570 ms e percorreu aproximadamente 5.000 documentos de evento. A primeira página de 50 pessoas levou 419 ms e percorreu aproximadamente 2.000 documentos de elenco. A semeadura levou 1.369 ms e foi excluída das medidas de leitura. São medições de uma única execução local, sem latência de rede remota, concorrência ou cardinalidade real do gabinete. O custo por página é linear no tamanho das coleções; redesenhar a leitura antes de ativar o consumidor e repetir a medição no recorte autorizado.

## 2026-12-08 — Cobertura da Agenda Oficial além de mil documentos

O adapter C02 passou a ler `events` por tenant em lotes de 500, ordenados por ID, com índice composto e revalidação de autorização após cada lote. A cobertura é `complete` somente quando a leitura termina sem linha inválida; falha da consulta não é transformada em lista vazia. A leitura não fixa um snapshot entre lotes, e custo/latência em gabinete com volume representativo ainda precisam ser medidos antes da liberação.

Passaram `npm --prefix functions run build`, `npm run check:docs`, lint dirigido, `git diff --check` e os quatro cenários de `mandato-official-agenda.integration.cjs` no Firestore emulado, incluindo 1.002 documentos do mesmo tenant com um compromisso elegível após o antigo limite de 1.001. A verificação é local; não houve teste de fonte externa, rota, deploy, commit ou push.

## 2026-12-08 — Adapter C02 local da Agenda Oficial

O serviço `mandatoOfficialAgenda` implementou lista/detalhe de compromissos do tenant, consulta da programação pública, escrita com revisão do `updateTime`, recibo idempotente e auditoria mínima. Gate `MANDATO_OFFICIAL_AGENDA_ENABLED` inicia desligado; não houve atribuição de grants, mudança de rotas, deploy ou consulta externa real. Lista de até 1.000 documentos do tenant é marcada parcial quando a cobertura não pode ser comprovada; consumidor e mobilização seguem pendentes.

`npm --prefix functions run build`, `npm run check:docs`, lint dirigido e `git diff --check` passaram. Os três cenários de `mandato-official-agenda.integration.cjs` passaram no Firestore emulado: isolamento de tenant/grants, paginação, compromisso que atravessa a janela e cobertura parcial por linha inválida; edição concorrente com writer legado, repetição/conflito de recibo e revogação; fonte parcial/falha total simulada. O parser foi verificado por `mandato-official-agenda-contract.test.cjs`. Os testes não comprovam fonte externa real, UI ou implantação.

## 2026-12-05 — App Check do console da plataforma

`mandatoPlatform` deixou de exigir App Check; autenticação Firebase, autorização persistida de plataforma e validação de cada ação continuam no backend. `mandatoTeam` e as demais Functions mantêm a exigência. A mudança está registrada no [ADR 022](adr/ADR-022-app-check-plataforma.md).

- Build das Functions e `npm run check:docs` aprovados; `git diff --check` aprovado.
- Deploy direcionado de `mandatoPlatform` concluído em `campanha-ulissis-lima-hml`; `firebase functions:list` confirmou a Function ativa.
- Após autorização do usuário, uma chave `MANDATO_PLATFORM_KEY` aleatória foi cifrada com a `BB_BANK_CONFIG_KEY` já existente e gravada com pré-condição de criação em `integrationCredentials/MANDATO_PLATFORM_KEY`. A releitura confirmou somente projeto, escopo, estado e revisão; o valor não foi exibido. O console local via Functions Emulator leu o cadastro e exibiu a lista do gabinete, sem App Check (`app=MISSING`, `auth=VALID`).
- A consulta inicial do console também revelou que o frontend serializava filtros opcionais como `null`; o adapter agora omite `status` e `cursor` quando ausentes. Após recomeçar a listagem, o painel mostrou o gabinete e o seletor do suporte recebeu a opção correspondente.
- Em `campanha-ulissis-lima`, a consulta de Functions não encontrou `mandatoPlatform`, `mandatoActivation` nem `mandatoTeam`. O deploy direcionado não iniciou: falta provisionar `MANDATO_PLATFORM_KEY` nesse projeto. Nenhum segredo foi criado ou alterado e nenhuma Function de produção foi publicada.
- A verificação de configuração Cloud Run via `gcloud` não foi possível porque as credenciais ADC estavam expiradas. A CLI Firebase confirmou o estado da Function em HML.

Produção ainda não recebeu a funcionalidade de plataforma. Sua publicação requer provisionamento autorizado da chave `MANDATO_PLATFORM_KEY` antes de repetir o deploy direcionado; não declarar o App Check de produção desativado enquanto a Function não existir.

## 2026-11-28 — Deploy automático de homologação a partir de `developer`

- A PR [#13](https://github.com/Estratos-Tech/gerenciador-campanha-mandato/pull/13) foi integrada no SHA `4b4a1f512d935d98d75950ad5de39e05171ab16e`. A [execução automática 46195709865, tentativa 3](https://github.com/Estratos-Tech/gerenciador-campanha-mandato/actions/runs/46195709865/attempts/3) passou nos jobs de validação estática/unitária e integração Firestore e concluiu o job `Deploy validated SHA` no projeto `campanha-ulissis-lima-hml`.
- O Firebase CLI confirmou release completa nos sites `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`. Ambos responderam HTTP 200 em `/emendas`. O deploy incluiu os endpoints de Functions presentes no build, regras e índices do Firestore. A Function remota legada `refreshPublicBudgetCatalog` permaneceu `ACTIVE`; sua exclusão não foi autorizada nem executada.
- O WIF usa IDs imutáveis do repositório e proprietário e restringe `push` em `developer` no environment `homologacao`. A conta de deploy recebeu leitura de metadados em 12 segredos existentes, individualmente; `roles/iam.serviceAccountUser` somente na conta compute de HML; e papel personalizado com oito permissões de criação, leitura e atualização de jobs do Scheduler e filas do Cloud Tasks. Não foi concedido acesso a payloads de segredos nem alterado IAM de produção.
- Limite: o plano GitHub do repositório privado retornou HTTP 403 para proteção de branches e rulesets. A execução demonstra o fluxo automático e o bloqueio por falha nos jobs, mas não comprova que pushes diretos em `developer` estejam proibidos. Não houve teste autenticado de navegação ou de envio de alertas após a release.

## 2026-11-25 — Amostras do ensaio do DOU

- No terminal local com Node.js 24, `node scripts/dou-homologacao.mjs --once --date=2026-11-24` encontrou a regular 220 e as extras 220-A e 220-B e abriu um artigo de cada edição. O índice devolveu 400 publicações regulares e 25 extras. O comando saiu com código 0.
- Um ciclo local com a data corrente encontrou a regular 221 e registrou ausência explícita de extra no momento da consulta. Os três testes de `node --test tests/dou-homologacao.test.mjs` cobriram repetição entre ciclos, aparecimento de extra após uma consulta vazia e leitura parcial.
- Pendências de aceite: executar os dois ciclos reais no host de homologação e verificar a cobertura além da resposta observada no índice.

## 2026-11-22 — Limpeza local de filtros e datas nas coletivas

- Na tela React real, “Limpar filtros” redefine facetas e datas e preserva “Somente com pagamentos registrados”. A regressão confere as duas buscas já feitas, seus parâmetros e a ausência de uma terceira. O intervalo das coletivas inclui o dia dos limites e exclui emendas com data nula ou ausente quando qualquer limite está preenchido.
- Passaram 32 testes direcionados de frontend, 21 cenários no Chrome, TypeScript direcionado, build frontend isolado, lint com avisos, documentação e diff. O TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp.
- As duas regressões reproduziram os achados no Chrome usando as versões anteriores dos componentes. Os resultados e o delta reaplicável ficam em `.local/fns-visual-review-final/`. A comparação dos 158 arquivos versionados de Functions com o HEAD `07a69e8` confirma igualdade byte a byte.

## 2026-11-22 — Hierarquia visual com as Functions idênticas ao HEAD

- Os quatro arquivos de backend e testes que ainda divergiam foram restaurados ao commit `07a69e826684b7891b72eff749ea16ca8979b98f`. `git diff --quiet HEAD -- functions` retornou 0 e `git diff --name-only HEAD -- functions` retornou vazio. Os hashes dos arquivos versionados de Functions coincidem com os blobs do HEAD.
- Os quatro autocompletes e o intervalo de datas filtram somente o que já foi carregado. O ensaio no Chrome confirmou zero chamadas ao aplicar e limpar esses controles locais e verificou os campos originais enviados para paginação e pagamentos registrados. Os cards, a expansão FNS, os temas e as regressões do modal passaram.
- Passaram 32 testes de frontend, 52 de backend e 20 cenários no Chrome, além do TypeScript direcionado, dos builds isolados, do lint com avisos, da documentação e do diff. O TypeScript global manteve os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp. Os logs, os hashes e os patches reaplicados ficam em `.local/fns-visual-head/`. A verificação foi local e usou dados fictícios.

## 2026-11-22 — Hierarquia visual com filtros locais de emendas

- O backend e seus testes coincidem byte a byte com a cópia anterior à hierarquia sobre `07a69e8`. A coleta pública do Portal da Transparência, Transferegov, Planejamento e FNS e o complemento SIOP mantêm seus conectores e contratos. O recorte visual usa apenas as emendas recebidas da página. O total da consulta e a contagem local de itens exibidos são apresentados separadamente.
- Passaram 31 testes direcionados de frontend, 56 testes direcionados de backend, TypeScript dos arquivos da entrega e builds isolados do frontend e das Functions. O build frontend usou configuração Firebase pública sintética e manteve o aviso de chunks grandes. O lint passou com avisos. A checagem TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes em três arquivos do WhatsApp.
- Passaram 20 cenários em Chrome com a tela real e Callables fictícias. O teste de autocomplete registrou zero novas chamadas ao aplicar ou limpar os quatro filtros. Paginação, pagamento e datas conservaram os campos da consulta existente. A expansão da proposta FNS e as regressões de foco e carregamento foram verificadas em desktop e celular, com temas claro e escuro.
- O manifesto SHA-256, os patches reproduzíveis e os logs ficam em `.local/fns-visual-only/`. A conferência foi local com dados fictícios. O runtime da aplicação e os dados remotos ficaram fora da validação.

## 2026-11-22 — Correções P2/P3 da revisão do modal de emendas

- Delta restrito à revisão independente, sobre a entrega de UI `5ec2f32129c6345d119cc7ec334bff17fe07752b7706d6894d111b10a5773a7b`. O pacote anterior, preimages e evidências permanecem imutáveis. Somente dois arquivos de produto mudam: invalidação/retorno de foco em `app/amendments-view.tsx` e propagação de disabled em `app/amendment-report-autocomplete.tsx`; backend/contrato, integração pública e runtime não foram alterados.
- P2-1: invalidar/fechar detalhes libera imediatamente apenas sua ocupação e preserva a geração que rejeita sucesso/erro tardios. Uma resposta cancelada não reabre o modal nem preenche cache; a conclusão antiga não libera uma consulta nova. P2-2: guarda o acionador antes de desabilitá-lo e usa `finalFocus` do diálogo existente, com verificação de conexão, escopo/filtros/página e indisponibilidade do elemento. P3: input recebe disabled nativo e aria-disabled, propagando também a indisponibilidade ao acionador do autocomplete.
- Node22.21.1: 28/28 testes direcionados de frontend, TypeScript direcionado, build frontend isolado, lint e documentação passaram. Build usou configuração pública sintética e saída própria, sem substituir artefatos do runtime; permanece o aviso de chunks grandes e avisos de lint preexistentes. Backend não foi recompilado porque não mudou.
- `node tests/amendment-report-dialog.browser.mjs`: 14/14 regressões no componente React real passaram. Cobrem fechamento durante carga em desktop/mobile, sucesso/erro posteriores, nova consulta pendente, foco na primeira carga/cache, erro ativo, acionador de operação, inputs/acionadores nativos e ARIA, descarte por tenant/ano/página. Sem erros JavaScript/console ou requests inesperados; arquivos interceptados localmente, sem iniciar serviços de aplicação.
- O mesmo roteiro com `AMENDMENT_DIALOG_BASELINE=1` carrega as preimages antigas em compilação isolada e falha em 13/14 cenários, reproduzindo os três achados e seus efeitos de bloqueio. São cenários derivados dos achados, não treze defeitos distintos. As tentativas preliminares ajustaram seletores para inspecionar controles sob o modal inerte e diferenciar a vista de registro, que não usa o skeleton da emenda; os resultados finais usam o mesmo roteiro para baseline e correção.
- Evidências e delta reprodutível em `.local/fns-hierarchy-review-fixes/`. Sem commit, push, deploy, coleta/escrita remota, operação de runtime ou alteração de arquivos alheios. Pronto para rechecagem independente; o relatório não é aceite.


## 2026-11-22 — Hierarquia e autocomplete das emendas por fontes públicas

- Implementação local na `feat/fns-fontes-publicas`, sobre HEAD `07a69e8`, preservando as alterações anteriores do worktree. A referência `/tmp/cas-chat-images-S3wpJC/...html` estava ausente; foi lida a cópia local de mesmo nome em Downloads (106498 bytes, SHA-256 `b1e7df6565c833aa213c81058ffa49da4ac1d1a36b7be9b1c9121361900be22c`). Nenhum número estático do relatório foi incorporado como dado real.
- Cartões por emenda com programa no topo, execução retornada e expansão por beneficiário/operação, indicações separadas e documentos sem somar etapas. Fonte+ID precede CNPJ; conflitos de identidade e variantes ficam explícitos. Botões nativos Ver detalhes reutilizam modal/breadcrumb/cache; todas as observações e referências de documentos/cálculo/eventos do registro permanecem disponíveis. Referências textuais não são contadas como pessoas distintas. Tokens, labels e campos responsivos respeitam os dois temas.
- Autocomplete de programa, ação, município/localidade e órgão, com busca normalizada, teclado, vazio e limpeza. Escape/sair do campo restaura a seleção confirmada. Ação/localidade acrescentam contrato de leitura `reportFilterVersion: 1`, opções do acervo autorizado antes da paginação e eco dos filtros, sem coleta ou persistência adicional. Favorecido de execução, entidade e CNPJ não viram município. Recortes individuais não exibem conflitos coletivos ocultos.
- Node.js 22.21.1: 27/27 testes direcionados de frontend e 22/22 de backend passaram; TypeScript direcionado sem erros. Backend compilado em saída isolada, sem substituir `functions/lib`. Frontend compilado pelo comando canônico com `--outDir` isolado e configuração pública sintética apenas para build; o ambiente não tinha `VITE_FIREBASE_CONFIG`. Isso não valida a identidade/API key HML. Lint sem erros, mantendo avisos anteriores; documentação e diff verificados. Permanece o aviso de chunks grandes.
- Chrome com tela real e Callables fictícias: seis grupos de verificações cobrem página posterior, combinação/vazio/limpeza, setas/Enter/Escape, modal por Enter/Espaço, cache, variantes e seus dois documentos, filtros/tenant com respostas fora de ordem. Oito combinações de tema e largura (1440/768/390/320) ficaram sem overflow; contraste medido de texto/rótulo/estado acima de 4,5:1. Sem exceções ou erros de console. Os arquivos são interceptados pelo navegador, sem abrir servidor/porta de aplicação e sem tráfego remoto.
- Logs, capturas, preimages, mapa da referência e delta próprio em `.local/fns-hierarchy-ui/`. A compilação e os ensaios finais não iniciaram nem reiniciaram serviços da aplicação/Functions, não fizeram coleta/escrita remota e não tocaram configurações, launchers, CI ou coletores FNS/públicos. Sem commit, push, deploy ou publicação. Integração autenticada/live e aplicação do novo contrato ao runtime são verificações posteriores do responsável pelo ambiente.


Este arquivo indexa evidências datadas. A especificação vigente está nos documentos de módulo; uma validação antiga não garante o estado atual.

## 2026-11-12 — Deploy manual no Firebase de produção

- Ambiente: Windows, branch `codex/emendas-cache-fontes-ux`, HEAD `538d710`, com alterações locais de emendas ainda não commitadas; projeto `campanha-ulissis-lima`.
- Verificações locais: lint sem erros (com avisos), `node scripts/check-docs.mjs` aprovado, 42 testes de configuração de deploy aprovados e `node scripts/validate-local.mjs` aprovado (300 testes unitários, 45 de integração com emuladores, build das Functions e do frontend). O frontend foi novamente compilado com `VITE_DEPLOY_ENVIRONMENT=producao` e configuração pública explícita do projeto de produção.
- Publicação: regras e índices do Firestore, 28 Functions presentes no código local e os sites Hosting `campanha-ulissis-lima` e `gerenciador-campanha-mandato`. A primeira tentativa conjunta parou porque duas Functions remotas ausentes do código local exigiam confirmação de exclusão. A publicação seletiva preservou `instagramAnalytics` e `instagramOAuthCallback`.
- A atualização de `processWeekdayMassAuditBatch` exigiu uma correção transitória somente em `node_modules/firebase-tools/lib/gcp/cloudtasks.js`: tratar como lista vazia uma política IAM de Cloud Tasks retornada sem `bindings`. A tentativa isolada posterior concluiu com sucesso. O código versionado do projeto não foi alterado por essa correção do CLI.
- Pós-deploy: `/emendas` retornou HTTP 200 nos dois domínios `web.app`; o SHA-256 do `painel.html` servido em ambos correspondeu ao arquivo local `firebase-dist/painel.html`. `functions:list` mostrou `manageAmendments`, `pollAmendments` e `processWeekdayMassAuditBatch` ativos, além das duas Functions antigas preservadas.
- Limitações: não foi executado fluxo autenticado no navegador nem operação real de busca de emendas após o deploy. Não houve commit ou push; a publicação inclui alterações locais ainda não registradas em Git.

## 2026-10-31 — Estrutura documental

- Criado índice canônico da documentação.
- Separadas especificação, decisão arquitetural e evidência histórica.
- Registradas decisões iniciais sobre fonte de verdade, tenant e confirmação financeira.
- Adicionado `npm run check:docs` para verificar documentos canônicos e links locais.
- Configurado GitBook com raiz em `docs/`, página inicial e navegação explícita em `SUMMARY.md`.

## 2026-11-12 — Roteamento e carregamento inicial do frontend

- Ambiente: build e preview locais, sem deploy.
- Escopo: React Router, links diretos, chunks tardios, escopo de listeners e cache do Hosting.
- Procedimento: build Vite de produção, `tests/app-routes.test.mjs`, smoke headless no Edge para `/` e `/emendas`, e medição pela Navigation/Performance API.
- Resultado: build aprovado; 3 testes específicos aprovados; nenhum erro no console do preview. O bundle inicial passou de 1.828,78 kB/512,36 kB gzip para 1.219,60 kB/360,53 kB gzip, redução aproximada de 29,6% no gzip. Na rota `/`, o preview local mediu TTFB de 60,6 ms, FCP de 1.220 ms e LCP de 1.408 ms. O link direto `/emendas`, sem sessão, exibiu corretamente o login e não gerou erro no console. Na suíte ampla, 188 de 189 testes passaram; o único arquivo que não executou depende do binário `openssl`, ausente no ambiente.
- Avaliação Next.js: um protótipo isolado e ignorado pelo Git usou Next.js 16.4.6 com App Router e exportação estática. O build de três rotas estáticas passou em 29,9 s e produziu aproximadamente 181,8 kB gzip de JavaScript somando todos os chunks, mas sem Firebase, autenticação ou telas reais. A comparação não demonstrou ganho que justifique migrar o produto; React Router e divisão de chunks preservam a arquitetura vigente com risco menor.
- Limitações: as métricas são locais, em uma execução headless, e não substituem RUM nem medição pós-deploy. A produção não recebeu a nova política de cache porque nenhum deploy foi solicitado. O protótipo Next mede somente o custo mínimo do framework, não uma migração funcional.

## 2026-11-09 — Validação local da implementação de CI/CD

- Ambiente: Linux/Nix local, branch `feat/ci-cd`, alterações de CI/CD ainda não commitadas.
- Toolchain: Node.js `22.23.4`, npm `10.9.9`, OpenJDK `21.0.12.1`; repetição dos testes com OpenSSL `3.6.5` disponível no `PATH`.
- Escopo: instalação pelos dois lockfiles, lint, documentação, builds, testes unitários, integração Firestore e proteções da configuração de deploy.
- Dados: projeto fictício `demo-campanha-bb` no emulador; nenhum deploy ou teste bancário externo executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes instalados; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes instalados; lockfile inalterado |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | estrutura canônica e links locais válidos |
| `npm run check:deploy` | aprovado | frontend Vite e TypeScript de Functions compilados; aviso não fatal de chunks maiores que 500 kB |
| `npm run test:unit` com OpenSSL | falhou | 155 testes reportados: 154 aprovados, 1 falhou ao carregar o arquivo de certificados |
| `npm run test:integration` com OpenSSL | falhou | 39 testes: 38 aprovados, 1 falhou; emulador iniciado e encerrado corretamente |
| `npm run test:ci-config` após revisão | aprovado | 42 testes das proteções e geração de configuração de deploy |
| `actionlint .github/workflows/ci-deploy.yml` | aprovado | actionlint `1.7.12`, sem achados |
| Diagnósticos do editor | aprovado na revisão | nenhum diagnóstico reportado |

### Bloqueios encontrados

1. **Certificado legado:** `functions/test/certificate-settings.test.cjs` executa OpenSSL para gerar `legacy.pfx` com `PBE-SHA1-RC2-40` e `PBE-SHA1-3DES`. Na primeira execução faltava o binário (`ENOENT`). Com OpenSSL instalado, a geração ainda termina com código 1. O teste suprime stderr, portanto a causa exata de configuração/provider não foi confirmada. O arquivo falha antes de registrar todos os seus cenários; a contagem reportada não representa todos os casos pretendidos. Investigar compatibilidade da fixture com o OpenSSL utilizado, preservando a cobertura de RC2 e de identidade do certificado.
2. **Emendas:** `functions/test/amendments-auth-handler.test.cjs`, cenário `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos`, retorna `UF do parlamentar não está configurada no cliente.` durante a sincronização. Investigar a preparação do tenant e o contrato da sincronização antes de alterar a regra ou o cenário.

Nenhum teste foi removido, ignorado ou enfraquecido para tornar o pipeline verde. Os arquivos desses testes não foram alterados nesta implementação. O CI deve continuar bloqueando a publicação enquanto essas falhas persistirem.

### Avisos e limites

- O relatório automático do npm na instalação apontou 59 vulnerabilidades na raiz (2 baixas, 28 moderadas, 26 altas, 3 críticas) e 13 em `functions` (9 moderadas, 3 altas, 1 crítica). Esses números são evidência desta instalação, não triagem de explorabilidade. Não foi executado `npm audit fix`; a atualização das dependências exige análise própria.
- O build do frontend não substitui uma checagem TypeScript independente do frontend; o workflow atual compila TypeScript do backend e empacota o frontend.
- Os testes novos de resolução da configuração Firebase estão incluídos em `test:unit`; a falha de certificado é independente deles.
- Não houve execução dos workflows no GitHub, autenticação real por OIDC/WIF, publicação em homologação/produção ou ensaio de recuperação remoto.
- Aprovações, proteção de branches, projeto de homologação, sites e permissões ainda precisam ser configurados externamente. Consulte [CI/CD](ci-cd.md).
- Os logs locais desta execução ficaram em `/tmp/campanha-validation-*.log`; são temporários e não constituem artefatos publicados ou permanentes.

## 2026-11-10 — CI isolado, devenv e confirmação das falhas

- Ambiente: NixOS, branch local `developer`, HEAD `facd89a`, com alterações locais de CI/documentação/devenv ainda não commitadas.
- O job `deploy` foi explicitamente desativado com `if: ${{ false }}`. Os dois jobs de validação e a dependência `needs: [validate, integration]` foram preservados. Mesmo um CI verde não habilita publicação nesta etapa.
- Toolchain fornecida pelo `devenv.nix`: Node.js `22.23.4`, npm `10.9.9`, OpenJDK headless `21.0.12.1`, OpenSSL `3.5.9` e actionlint. Todas as validações da tabela foram executadas por `devenv shell`, sem complementar ferramentas por um shell Nix separado.
- Dados de integração: emulador Firestore, projeto fictício `demo-campanha-bb`. Nenhum deploy executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes; lockfile inalterado |
| `npm run test:ci-config` | aprovado | 42 aprovados, nenhum falhou |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos canônicos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados; aviso de chunks maiores que 500 kB |
| `npm run test:unit` | falhou | 155 reportados: 154 aprovados, 1 falhou na geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 39 testes: 38 aprovados, 1 falhou por UF não configurada; emulador encerrado corretamente |
| actionlint com exceção específica | aprovado | `actionlint -ignore 'constant expression "false" in condition' .github/workflows/ci-deploy.yml`; somente o aviso da trava deliberada do CD é filtrado |

### Comparação com a base

Antes do ajuste do devenv, os dois arquivos problemáticos também foram executados na revisão atual `facd89a` e em uma cópia isolada de `3b354de` (base comum com a `main` local), extraída em `/tmp`, sem trocar a branch de trabalho. Foram usadas as mesmas dependências dos lockfiles inalterados e a mesma toolchain em ambas: Node.js `22.23.4`, Java `21.0.12.1` e OpenSSL `3.6.5`, complementadas temporariamente via Nix a partir do devenv que ainda estava incompleto.

- `certificate-settings.test.cjs`: ambas as revisões falham no comando OpenSSL de geração de `legacy.pfx`, linha 19. A causa exata continua pendente; stderr é suprimido pelo teste.
- `amendments-auth-handler.test.cjs`: ambas reportam 1 cenário aprovado e 1 falho, com `UF do parlamentar não está configurada no cliente.` em `programUf`/`syncPrograms`.
- Todo o diretório `functions`, ambos os lockfiles e `firebase.test.json` estão inalterados entre a base e a implementação de CI/CD.

Isso confirma que as duas falhas são reproduzíveis na base e não foram introduzidas pelas mudanças de CI/CD. As correções ficam para uma etapa própria, sem enfraquecer o CI nesta entrega.

### Limitações e pendências

- A execução agregada local continuou para os demais comandos depois de uma falha apenas para coletar evidências; seu resultado final foi código 1. O workflow continua falhando normalmente nos testes, sem `continue-on-error`.
- Sem a exceção específica, actionlint acusa a condição constante `false` do deploy. Essa condição é deliberada e não foi substituída por uma variável externa que pudesse reativar publicação acidentalmente.
- Instalação novamente reportou 59 vulnerabilidades na raiz e 13 em Functions; não houve triagem nem `npm audit fix`.
- Não houve push, criação de PR, execução remota, alteração de proteção de branches/environments ou autenticação de deploy. GitHub CLI não está disponível no devenv. É necessário publicar as alterações mediante autorização, conferir os dois checks no GitHub e então configurar sua exigência conforme a política do repositório.
- Como os testes continuam vermelhos, tornar os checks obrigatórios bloqueará merges até que as correções sejam integradas; não contornar removendo testes ou dependências do deploy.
- Logs locais em `/tmp/campanha-ci-*.log`, temporários. O build não substitui checagem TypeScript independente do frontend.

## 2026-11-10 — Resolução local da integração do assistente com developer

- Ambiente: NixOS, `devenv shell`, Node.js `22.23.4` e npm `10.9.9`.
- Revisões: branch `integracao-assistente-virtual` em `6fba623`, integrando `origin/developer` em `54f6187` com `git merge --no-commit --no-ff`. Evidência obtida antes de commit/push da resolução.
- Conflitos resolvidos: `.gitignore` mantém os dois conjuntos de arquivos locais/gerados; `AmendmentRow` mantém `actionCode` e os novos campos financeiros/cobertura; `amendments.ts` mantém tanto `paymentDateCache` quanto `programUf`, além de programas, cache, preservação parcial e deduplicação de notificações.
- Workflow preservado com deploy explicitamente desativado. Nenhum teste foi editado manualmente para contornar falhas; o Git também combinou automaticamente as adições de ambos os lados em `amendment-documents.test.cjs`.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| Instalações `npm ci` na raiz e em Functions | aprovado | dependências reinstaladas pelos lockfiles integrados |
| `npm run test:ci-config` | aprovado | 42 testes |
| `npm run lint` | aprovado com avisos | 62 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados |
| `npm run build:mandatoprime` | aprovado | frontend e empacotamento da landing page |
| `npm run test:unit` | falhou | 244 reportados: 243 aprovados, falha conhecida de geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 45 testes: 43 aprovados, 2 falharam por UF ausente |
| actionlint com exceção específica da trava de CD | aprovado | nenhum outro achado |

Os dois cenários de integração que falham são `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos` e `payment notifications preserve read state on repeated events and carry the official date`. O segundo é novo na branch do assistente e também cria tenant sem UF. A combinação preserva o fluxo de programas de developer e confirma que a nova branch não corrigia essa causa: `programUf` continua sendo chamado antes do `try` em `syncPrograms`.

Limitações: unitários e integração foram executados com um preload temporário em `NODE_OPTIONS` que bloqueia `fetch` para hosts externos; isso evita consultar APIs reais com credenciais de teste. Testes que fornecem seus próprios mocks continuam usando-os. Firestore executado apenas no emulador, projeto `demo-campanha-bb`. Não foi validado o contrato das APIs governamentais reais nem o CI remoto. Nenhum deploy, commit ou push foi feito nesta validação. Logs temporários em `/tmp/campanha-merge-*.log`.

## Registros anteriores preservados

- [Emendas e pesquisa legislativa](emendas-e-pesquisa-legislativa.md): implementações, testes e verificações externas de outubro de 2026.
- [Fontes públicas do mandato](mandato-fontes-publicas.md): verificações de propostas e comunicação.
- [Layout e histórico do mandato](mandato-layout.md): validações de interface, mapas, fotos e histórico eleitoral.

Esses arquivos contêm detalhes úteis de execução e contexto. Regras permanentes extraídas deles estão resumidas nos documentos normativos de módulo.

## Modelo de entrada

```markdown
## AAAA-MM-DD — título

- Ambiente: local, homologação ou produção.
- Versão/commit: identificador, quando disponível.
- Escopo: componentes e integrações testados.
- Procedimento: comandos ou cenário executado.
- Resultado: aprovado, parcial ou falhou.
- Limitações: o que não foi testado ou depende de terceiro.
- Dados: somente identificadores não sensíveis.
```

## 2026-11-23 — Transplante do protótipo de Emendas

- Interface limitada ao dashboard e à consulta expansível, com HTML/CSS de `prototypes/amendments-neural-dashboard.html` transpostos para React. Backend, regras e contratos Callable não foram alterados nesta entrega.
- `npm run build:firebase` aprovado com Node 22.21.1 e configuração pública HML já existente, sem publicação. `npm --prefix functions run build` aprovado no início de `npm run test:unit`.
- `npm run lint` aprovado com avisos em arquivos fora desta alteração; `npm run check:docs` aprovado.
- `node --test tests/amendments-ui.test.mjs tests/amendment-card-program.test.mjs`: 35 testes aprovados.
- `node tests/amendments-prototype.browser.mjs`: aprovado com transporte isolado e dados fictícios; paginação completa, totais independentes da página e filtros, expansão nativa, troca de exercício, coletivas e ausência de overflow global em 1440/390/320px. Capturas da implementação e do HTML de referência foram comparadas em desktop e celular. Essa validação não comprova os dados remotos do tenant.
- Acesso à página real `http://127.0.0.1:5175/emendas` confirmou a tela de autenticação. A sessão de navegador usada no teste não estava autenticada; não foi possível validar o tenant real visualmente.
- Suíte geral: 517 testes, 508 aprovados e 9 falhas fora dos arquivos alterados nesta entrega: chave do cache, revisão de credenciais, eleições gerais, configuração do demo e cinco testes de configuração Firebase. A checagem TypeScript geral também aponta 17 erros de tipo `unknown` nos módulos WhatsApp election/history/vote-origin; nenhum erro nos arquivos desta entrega.
- Sem commit, push ou deploy.

### Complemento — legibilidade dos cards e configuração SIOP

- Ampliadas as fontes de títulos, metadados, valores, resumo e tabelas dos cards. Em telas até 380px, os indicadores usam uma coluna para preservar a leitura dos valores completos.
- Adicionado bloco recolhível de acesso SIOP com os contratos existentes `state`, `save` e `sync`, controle de revisão, CPF/senha ou token, máscaras de presença e limpeza dos campos ao fechar/salvar. Nenhuma credencial real foi cadastrada nesta validação.
- Navegador isolado aprovado em 1440/390/320px, incluindo gravação fictícia por CPF/senha, troca para token, preservação por campo vazio sem envio da máscara e atualização no exercício selecionado. O transporte foi interceptado integralmente.
- 35 testes de interface/projeção e 5 testes do contrato de autenticação SIOP aprovados; build frontend, lint e documentação aprovados. A validação real autenticada continua dependente da sessão do tenant.

### Complemento — ativação SIOP e estado do snapshot

- O estado exibido do SIOP passa a combinar metadados atuais de configuração com o último retrato coletado. Credencial cadastrada em modo enriquecido com retrato `not_configured` mostra “Acesso salvo · atualizar fontes”; isso não confirma login ou coleta. O modo público continua identificado como complemento desativado, e erros de coleta não viram sucesso.
- Metadados de presença/revisão são lidos na entrada da área, sem recuperar segredos no frontend. Salvar e atualizar propagam os metadados devolvidos pelo contrato existente.
- 36 testes focados e o teste de navegador isolado aprovados, incluindo alteração do indicador após gravação fictícia. Build frontend, lint e documentação aprovados. Sem alteração de configuração real, backend ou publicação.

### Complemento — propostas vigentes na expansão

- A expansão dos cards individuais passa a consumir `unifiedDetails`, contrato existente que consulta propostas/instrumentos de Parcerias não necessariamente presentes no snapshot materializado. A projeção financeira retornada atualiza somente Propostas vigentes do card; totais do dashboard não misturam o resultado individual com o escopo completo.
- Número da proposta e parcela atribuída à emenda aparecem separadamente do valor global. A consulta mantém cache somente em memória por tenant/exercício/emenda/revisão, reutiliza resultados ao reabrir e invalida ao atualizar ou trocar escopo/configuração. Falha preserva o retrato e oferece nova tentativa. Nenhum backend ou modal foi adicionado.
- 55 testes focados aprovados, incluindo projeção financeira e apresentação. Navegador isolado aprovado em desktop/celular, com proposta fictícia ausente do snapshot adicionada pela consulta individual, valor global separado, total do panorama estável e reutilização da consulta. Build, lint e documentação aprovados. A emenda real relatada ainda não foi identificada pelo usuário.

### Complemento — FNS com múltiplos beneficiários

- Diagnóstico somente leitura do estado HML e reprodução com orçamento HTTP zero identificaram rejeição anterior à coleta: a emenda afetada possuía 19 CNPJs oficialmente indicados, excedendo o antigo limite de dez. Nenhuma credencial, CNPJ ou resposta bruta foi registrada nesta evidência.
- O conector aceita até cem beneficiários oficiais por emenda, mantendo os orçamentos de requisições/tempo/bytes, validação de autoria/CNPJ e checkpoints existentes. Limites de beneficiários/grupos/propostas agora recebem classificação segura `RESPONSE_LIMIT_EXCEEDED`, sem falha genérica. Não há confirmação financeira ou ausência inferida por coleta incompleta.
- 29 testes FNS/setoriais aprovados, incluindo duas etapas de retomada para 19 beneficiários, reaproveitamento de vinte respostas sem novo HTTP e bloqueio seguro acima de cem. Build das Functions, lint, documentação e `git diff --check` aprovados.
- Serviço Functions local reconstruído e reiniciado. Container saudável, preflight Callable HTTP 204 e reprodução no runtime novo confirmaram que 19 beneficiários passam à etapa de orçamento/continuação, sem HTTP externo. Nenhuma coleta real completa ou atualização do snapshot HML foi executada nesta verificação; a próxima ação Atualizar fontes usará a correção. Sem deploy remoto, commit ou push.

### Complemento — escopo de beneficiários conforme cada emenda

- Por orientação do usuário, foi removido também o teto fixo de cem CNPJs. O aceite considera o conjunto de beneficiários oficialmente vinculados à emenda; não existe corte administrativo por quantidade de beneficiários.
- Permanecem os limites operacionais por execução/resposta, a validação de vínculo, a cobertura parcial, os checkpoints e a retomada. Os limites técnicos de descoberta por beneficiário continuam documentados em Integrações; esta mudança não afirma cobertura irrestrita do portal.
- 29 testes focados aprovados, incluindo aceite de conjuntos fictícios com 1, 19, 101 e 251 vínculos e adiamento por orçamento, sem chamadas HTTP quando não há orçamento. O teste de 19 beneficiários conserva a retomada em duas etapas sem repetir as respostas anteriores. Build das Functions, lint e documentação aprovados.

## 2026-11-24 — Materialização e aceitação dos cards de Emendas

- Referências: snapshot sanitizado criado em `2026-11-24T09:43:32.219Z` e relatório HTML de Emendas fornecido pelo usuário. O HTML definiu composição e checklist; seus valores e situações não foram importados. Alterações locais anteriores foram preservadas.
- Parcerias agora materializa distribuição, proposta e instrumento durante a coleta, com ID interno, número público quando relacionado oficialmente, papel, documento, situação, data e parcela atribuída. A leitura compatível do esquema 1 recalcula a projeção preservada sem rede/escrita. A expansão complementa operações e não recalcula os indicadores do card.
- Regressão 012 confirmada no retrato de revisão: dotação/indicação de R$ 4.260.000, empenhado de R$ 3.910.000, sem indicação e excesso iguais a zero, indicado ainda não empenhado de R$ 350.000. As duas indicações de R$ 200.000 permanecem em GND distintos. Na 006, dotação/indicação de R$ 430.000 e excesso zero; o acréscimo histórico do HTML não foi importado.
- Reconciliação pública somente leitura concluída às `2026-11-24T10:28:11.421Z`: 29 consultas dirigidas de propostas FNS responderam HTTP 200 e seis planos foram vinculados oficialmente. O estado histórico `unauthorized` não se reproduziu nessas consultas; isso não certifica toda a descoberta municipal nem acesso futuro. Pagamentos agregados publicados na proposta permanecem separados de “Pago” pela emenda. A coleta mantém tentativas, falhas por alvo, evidência anterior e retentativas.
- Dos 45 números de propostas/planos do checklist, 35 foram reconciliados com vínculo oficial. Dez números convencionais foram localizados em Discricionárias e Legais, mas o endpoint consultado não confirmou a emenda nem sua parcela financeira: permanecem divergências a investigar. A diferença de identificadores internos versus públicos não foi tratada como ausência de treze propostas. Quatro aplicações diretas foram localizadas pela modalidade oficial.
- FNAS e FNDE permanecem sem contrato conectado. As 43 propostas de Parcerias da 012 não foram convertidas nos 34 repasses FNAS. A leitura das tabelas do HTML identificou 34 repasses nomeados e uma execução agregada sem beneficiário na tabela FNAS, além de cinco linhas explícitas sem proposta nas demais tabelas; a execução agregada não foi convertida artificialmente no sexto valor sem proposta. Cada linha possui classificação na reconciliação local.
- Evidências locais: `.local/emendas-acceptance/reconciliation.html`, `reconciliation.json`, `public-evidence.json` e `materialized-review.json`. Identidades sanitizadas não foram fundidas com CNPJs reais das consultas novas. Não houve escrita no Firebase nem alteração do snapshot original.
- Interface: seis indicadores com memória acessível no card; narrativa determinística; papéis e datas preservados; limites com âncora/foco; agrupamentos com rolagem interna; cache mantido ao reabrir e retornar. O mapa compartilhado foi exercitado com município selecionado, sem inferir localidade pelo nome do fundo.
- Validação focada: 77 testes aprovados em projeção financeira, Parcerias, leitura materializada, FNS, interface e mapa; após os últimos ajustes de apresentação, 52 testes de interface, hierarquia e programas aprovados. O roteiro de navegador do protótipo passou em paginação, cache, filtros, exercícios e 1440/390/320 px. A aceitação visual passou em 1440/1024/390 px e temas claro/escuro, incluindo ausência de overflow global, valores sem corte, explicação de indicadores e foco das limitações.
- Capturas produzidas e inspecionadas em `.local/emendas-acceptance/visual/gallery.html`: dashboard, card fechado, proposta expandida, múltiplas partes, aplicação direta, valor sem proposta, crítico, financeiro, indisponibilidade, mapa selecionado e versões móveis/temas. Situações fictícias estão identificadas como cenários de teste. O navegador utilizou transporte local interceptado; não certifica uma sessão autenticada do tenant nem uma implantação.
- Builds de frontend e Functions aprovados com Node 22.21.1; lint aprovado com avisos e build frontend com aviso de tamanho de chunks. A suíte geral executada teve 542 testes, 534 aprovados e oito falhas fora do escopo alterado: revisão de credenciais (uma), eleições gerais (uma comparação de timestamps com diferença de 1 ms), entrada/configuração local (uma) e configuração Firebase (cinco). Essas falhas não foram encobertas nem corrigidas por alteração de trabalho não relacionado.
- Sem commit, push ou deploy. A atualização do ambiente executando versões anteriores e a coleta autenticada completa não foram realizadas nesta entrega local.

### Complemento — investigação de integração FNAS

- Em 24/11, a exportação pública de microdados do painel FNAS gerou XLSX com 24.670 linhas de dados e colunas de programação, GND, ordem bancária, fundo, parlamentar e valor de repasse; sem coluna de número da emenda. O arquivo foi mantido somente em `.local/fnas-review/`, sem importação no Firebase.
- A publicação FNAS de 09/03/2026 apresentou 37 linhas históricas de pendências para Dr. Fernando Máximo/43600012, incluindo 21 números de programação e 16 linhas então não cadastradas. O cruzamento exato da programação, com parlamentar e GND conferidos, localizou 19 repasses no XLSX, somando R$ 1.500.000. Duas programações da publicação não apareceram na exportação; isso não prova falta de pagamento. A data da publicação não foi reutilizada como data de mudança da situação atual.
- `node scripts/reconcile-fnas-export.mjs <exportacao.xlsx>` produziu `.local/fnas-review/reconciliation.json` e `.rows.json`, com URLs, hashes SHA-256, chaves conciliadas e cobertura parcial. Essas linhas são preparação local para revisão, não conector ativado no monitor nem confirmação do total de 34 repasses do HTML. O indicador pago do Portal permanece separado.
- Complemento de apresentação: os 19 registros FNAS normalizados foram renderizados em cenário de navegador com expansão, fundo recebedor, programação e OB; a cobertura parcial aparece no card. A linha FNAS não entra em “Propostas vigentes” nem em “Pago”; teste de regressão de duas OBs para a mesma programação foi acrescentado. A URL XLSX observada em `/public/tempcontent/` foi gerada por sessão Qlik e não constitui endpoint agendável estável.

### Complemento — coleta FNAS sem navegador

- A chamada pública Qlik `OpenDoc` → `GetObject` → `ExportData` foi reproduzida pelo backend com sessão WebSocket e cookie da própria sessão. A exportação temporária retornou 24.670 linhas; o cruzamento com a publicação FNAS de 09/03/2026 produziu 19 repasses e R$ 1.500.000 para a emenda 202643600012, com duas programações publicadas sem linha correspondente no XLSX. O monitor agora executa essa coleta apenas para emendas 2026 com rota FNAS, marca cobertura `partial` e preserva linhas anteriores diante de falha ou lacuna da exportação. Nenhuma atualização foi feita no Firebase nesta validação local.
- `npm --prefix functions run build`, `npm run lint` e `npm run check:docs` passaram. Os 27 testes dirigidos de FNAS, roteamento setorial e projeção financeira passaram com Node 22. A suíte geral com Node 22 terminou em 543/550: uma falha em teste de credenciais/roster e seis em testes de configuração Firebase/local, sem relação com os arquivos FNAS alterados nesta etapa. A tentativa anterior com Node 20 falhou adicionalmente ao carregar `.ts`; o projeto exige Node 22.
- O detalhamento individual passou a carregar o FNAS já materializado do mesmo escopo, sem nova exportação Qlik na abertura do card. O dossiê deixou de rotular um snapshot parcial como “não conectado”. O seletor de snapshot rejeita outro tenant/ano/emenda, a fusão conserva repasses anteriores com aviso de cobertura e IDs de payloads do monitor são aceitos pela consulta auditável.
- Na simulação com o snapshot sanitizado de 24/11, a classificação orçamentária encaminhou 202643600006 e 202643600012 ao FNAS. A inclusão das 19 linhas conciliadas elevou de 163 para 182 os registros da emenda 012, enquanto o valor Pago do Portal permaneceu R$ 3.310.000 em ambos os retratos. Foram aprovados 29 testes dirigidos de backend e 39 testes de interface; builds de Functions e frontend de homologação com configuração sintética, lint, documentação e `git diff --check` passaram. O frontend oferece download do XLSX/PDF arquivado sem renderizar o base64 como texto.
- A checagem TypeScript global (`npx tsc --noEmit --incremental false`) ainda falha em `app/amendments-html-export.ts`, módulos WhatsApp e fixture de protótipo; não relatou erro nos arquivos FNAS alterados nesta etapa. Nenhum deploy ou escrita no Firebase remoto foi feito.
- A validação de ponta a ponta local passou em duas camadas: o monitor real com fonte FNAS simulada materializou o repasse e preservou a linha após falha; no emulador Firestore do projeto fictício `demo-campanha-bb`, a leitura retornou cobertura parcial, Pago do Portal isolado, histórico preservado em erro e payload bruto acessível apenas ao tenant autorizado. O teste foi integrado a `test:integration`. A suíte de integração completa ainda encerrou com 26 falhas em casos antigos de configuração de credenciais, modo de coleta e WhatsApp; o caso FNAS passou. A alteração do harness manteve os seis testes dirigidos de retomada e falha FNS/FNAS aprovados.

### Complemento — vínculo direto do painel público EstruturaSUAS em 24/11/2026

- O painel público de acompanhamento do EstruturaSUAS exportou 25.752 linhas, com recarga informada pelo Qlik em `2026-11-24T17:05:43.570Z`. Ao contrário da exportação isolada de repasses, suas colunas incluem emenda completa, programação, GND, ente, CNPJ, situação, OB e valores. A coleta local salvou o XLSX em `.local/fnas-review/estruturasuas-2026-public.xlsx`; nenhum dado foi enviado ao Firebase remoto.
- Para `202643600012`, a exportação publica 46 programações distintas, R$ 4.260.000 programados, R$ 3.910.000 empenhados e R$ 3.310.000 com OB. As 39 linhas com OB têm correspondência exata na exportação de repasses por programação, GND, UF, IBGE, município, autor, OB e valor. Sete programações estão sem OB no painel: uma em análise técnica, quatro empenhadas e duas em complementação/retificação. Essas sete linhas não foram classificadas como repasses nem como valores sem proposta.
- Nenhuma linha de `202643600006` apareceu nessa exportação; a cobertura parcial não permite concluir ausência de repasse ou proposta. A tabela do HTML reúne 34 fundos recebedores em linhas agregadas; as 39 OBs atuais correspondem exatamente aos mesmos 34 CNPJs e aos mesmos valores por CNPJ, totalizando R$ 3.310.000. Porto Velho aparece no HTML em uma linha de R$ 700.000 e na fonte atual em cinco OBs; Ji-Paraná aparece em uma linha de R$ 550.000 e em duas OBs. As demais 32 linhas têm uma OB cada. O cruzamento de 19 repasses pelo PDF histórico foi superado pela conciliação direta entre os dois painéis públicos. A lista de março continua evidência histórica, sem prevalecer sobre o painel de 24/11.
- A rotina de coleta do backend foi executada contra os dois painéis públicos em 24/11, sem escrita remota. Retornou 46 programações, 39 OBs conciliadas, sete programações sem OB e R$ 3.310.000 em repasses; a recarga EstruturaSUAS informada nessa execução foi `2026-11-24T17:35:44.532Z`. O build das Functions, o build Vite com identidade Firebase sintética de homologação, `check:docs`, `lint`, nove testes dirigidos de backend, 41 testes de interface e o caso FNAS no emulador Firestore passaram. O build Vite sem `VITE_FIREBASE_CONFIG` falhou como esperado na validação obrigatória da configuração. Nenhum commit, push ou deploy foi feito.
- Revisão visual posterior dos cards: a expansão ficou mais compacta, os cabeçalhos da tabela passaram a quebrar dentro de suas colunas, o estado crítico usa fundo discreto com marca lateral e texto legível nos temas claro e escuro, e o comando dos beneficiários não acrescenta uma linha vertical. Identificadores iguais de proposta/programação deixaram de ser repetidos na mesma célula. A captura com cenário fictício e a revisão do retrato materializado corrigido (`materialized-review.json`) com 46 linhas FNAS locais passaram em 1440, 1024 e 390 px, ambos os temas; 42 testes de interface e o build Vite com configuração sintética passaram. O teste visual usa dados locais e não certifica o estado do Firebase remoto.
- A exportação EstruturaSUAS publica CNPJ na mesma programação e OB que concilia o repasse. Após confirmar que os 39 registros com OB representam os 34 CNPJs e valores agrupados do HTML, o CNPJ passou a acompanhar a linha FNAS com o rótulo explícito da fonte; o nome do fundo permanece originário da exportação de repasses. A expansão local agora agrupa os 39 registros pagos em 34 fundos, mantendo as sete programações sem OB em grupos de papel distinto. O badge de sucesso dessas transferências diz “OB publicada”, sem atribuir novamente o valor ao indicador Pago da emenda.
- O usuário observou que o painel ainda mostrava FNAS como “Não conectado”. O retrato local de 24/11 confirmou `sourceCoverage.fnas=not_connected` e zero linhas FNAS, pois foi materializado antes do novo conector. A apresentação de 2026 passou a dizer “Sem coleta neste retrato”, inclusive nos limites e no dossiê; a consulta individual sem snapshot usa `never_checked`. Isso não altera o estado gravado nem disponibiliza os dados no Firebase remoto. A captura local reproduziu o estado histórico e mostrou a mensagem revisada; a integração exige publicação do código e nova atualização das fontes para materializar os 46 registros.

### Complemento — conciliação de indicação SIOP e Parcerias

- A projeção passou a usar as indicações do SIOP como posição vigente e a tratar valores de Parcerias como evidência de vínculo, sem adicioná-los à soma. Beneficiário ou valor de Parcerias sem correspondência segura causa conflito e bloqueia “Sem indicação”, “Excesso indicado” e “Indicado ainda não empenhado”; sem SIOP, o valor de Parcerias permanece parcial. A explicação aparece em “Limites da consulta”.
- No retrato local de 24/11, o antigo excesso de R$ 5.185.000 da emenda 202643600012 deixou de ser confirmado. A emenda 202643600006 continua com R$ 430.000 de indicações do SIOP e nenhum registro adicional de Parcerias; os R$ 200.000 do HTML histórico não foram incorporados sem evidência oficial. As emendas 007, 008, 009 e 013 também passam a indicar conflito onde Parcerias publica beneficiários ou valores não conciliados. A leitura materializada recalcula a projeção a partir das linhas preservadas; nenhuma escrita remota foi feita nesta validação.
- Passaram 19 testes dirigidos da projeção, 48 testes de interface, builds de Functions e Vite, lint dos arquivos alterados, `check:docs` e `git diff --check`. O HTML local de revisão das emendas 009 e 012 conservou as contagens de propostas, fundos e OBs após a mudança de cálculo.

### Complemento — confronto dos 12 cards com o relatório e conciliação oficial em 24/11/2026

- O `siconv_emenda.csv` oficial do Transferegov contém, para a 006, uma indicação de R$ 200.000 ao CNPJ 15.862.741/0001-59 no programa 5500020260005, sem ID de proposta. A coleta local de Discricionárias inclui esse registro. Com status `ok` da fonte, a projeção combina esse beneficiário distinto com R$ 430.000 do SIOP, chega a R$ 630.000 indicados e calcula R$ 200.000 acima da dotação. A chamada do card passa a mostrar “3 propostas vigentes e 1 valor sem proposta”; a tabela mostra o CNPJ e declara que o número oficial não foi publicado. A linha da 004 com mesmo CNPJ e valor SIOP é excluída da soma duplicada.
- Na 012, 46 programações FNAS somam R$ 4.260.000 e coincidem por CNPJ e valor com as indicações SIOP, inclusive as duas parcelas legítimas de R$ 200.000 em classificações diferentes. Com FNAS `partial`, o card exibe o valor SIOP conhecido e os vínculos de Parcerias divergentes, enquanto os saldos derivados permanecem parciais. Os 34 fundos pagos, 39 OBs e sete programações sem OB mantêm identidades e contagens separadas.
- A conferência dos 12 cards contra o HTML de 13/11 e o retrato local de 24/11 registrou: 002–003 preservam proposta/aplicação direta, mas a situação atual inclui impedimento ou análise; 004 tem três propostas na coleta atual contra ausência no HTML antigo; 005 mantém proposta e aplicação direta com ação 2E87; 006 incorpora a indicação oficial sem proposta; 007–008 mantêm contagens de propostas, mas as situações de atraso do HTML não são afirmadas com FNS parcial; 009 mantém cinco propostas e aplicação direta, com três aguardando formalização no retrato atual; 010 mantém seis planos de ação, complementação e impedimento; 011 mantém uma proposta em análise com ação 20ZG; 012 distingue fundos, OBs e programações; 013 tem três propostas no retrato local atual, mas a cobertura FNS parcial impede afirmar paridade com as duas do HTML. Os badges refletem a situação publicada no retrato, não a data histórica do HTML.
- A página local `http://127.0.0.1:5175/emendas` foi observada autenticada no tenant Fernando Máximo após reconstrução das Functions: 12 emendas, Discricionárias `ok` com 16 registros, FNAS `partial`, FNS `partial`; o radar mostra R$ 200 mil confirmados acima da dotação com cobertura de 7/12 emendas. O card 006 expandido foi conferido em viewport desktop e 390 px; a tabela fica rolável horizontalmente no celular. Isso valida a homologação local, sem deploy. Os limites das fontes parciais seguem apontados no fim da página.

### Complemento — mapa, descrições, linha do tempo e alertas em 24/11/2026

- O mapa deduplica grafias equivalentes de municípios e deixou de atribuir a dotação integral da emenda a cada localidade. A lista territorial agora mostra contagem de emendas e identifica que o valor municipal não foi atribuído; os indicadores financeiros da seleção continuam identificados como pertencentes às emendas completas.
- Na 006, a indicação oficial de R$ 200 mil continua sem número de proposta publicado. O nome do beneficiário foi recuperado apenas do retrato histórico de impedimentos para o mesmo CNPJ e emenda, com essa origem temporal explicitada na tabela; nenhum número foi inventado.
- O card mostra o nome de programa publicado, objeto da proposta quando disponível e abre as descrições sob demanda. A linha do tempo usa somente eventos com datas verificáveis, separa emenda, proposta, plano e programação, e não converte a posição do impedimento histórico em evento atual. O modal respeita `prefers-reduced-motion`.
- A rota de alertas foi restaurada no painel. O assunto apresenta a situação pública e o vínculo com proposta, plano ou programação, sem promover IDs internos a números oficiais. O link abre a emenda no exercício e tipo corretos; a leitura foi conferida em uma emenda coletiva RP7 de 2024. A consulta de alertas usa índice composto quando disponível e possui fallback restrito ao tenant para o ambiente HML sem esse índice, com custo de leitura maior até sua publicação.
- A página autenticada foi conferida em desktop e em 390 × 844 px: sem estouro horizontal global; a tabela de propostas rola dentro do card. O build Firebase/Vite passou, assim como 49 testes de interface, os testes dirigidos de mapa, eventos, alertas e cobertura FNS, a retomada da coleta FNS, lint, documentação e `git diff --check`. Não houve commit, push ou deploy nesta etapa.
- Após reconstruir a imagem local das Functions, a coleta HML FNS retomou as emendas 007, 008, 009 e 013 até não restarem alvos adiados: o painel mostrou quatro emendas consultadas e 31 propostas vinculadas. O status da fonte continua `partial` pela limitação declarada do portal público FAF, sem alegar cobertura integral de repasses ou pagamentos. O teste de retomada passou em 3/3 casos, inclusive atualização forçada que preserva alvos já concluídos. A interface da 013 passou a atribuir o aviso de adiamento somente à emenda afetada durante a coleta, sem repetir o número global de pendências no card.


### Complemento — deploy parcial das Functions HML em 25/11/2026

- A compilação `npm --prefix functions run build` passou. Após a ativação da Secret Manager API no projeto `campanha-ulissis-lima-hml`, a tentativa de deploy deixou de falhar na API e revelou a ausência do segredo `BB_WEBHOOK_EDGE_KEY`. Nenhum segredo substituto foi criado.
- A publicação direcionada de `mandatePublicData` e `manageAmendments` usou pacote temporário com somente esses exports e o projeto HML explícito, preservando os arquivos versionados e as demais Functions. O Firebase informou atualização bem-sucedida de `mandatePublicData` e falha ao configurar a política de invocação do serviço Cloud Run `manageamendments`.
- `firebase functions:list` passou a listar ambas. Uma requisição GET sem payload retornou HTTP 400 em `mandatePublicData` (a Callable foi alcançada) e HTTP 403 em `manageAmendments` (invocação bloqueada). Não houve teste autenticado dos dados do tenant. A Function `createPerson` não foi publicada. O deploy de Functions permanece incompleto; a permissão de invocação de `manageAmendments` exige correção por administrador do projeto, sem alterar políticas de forma improvisada.


### Complemento — conclusão da invocação de Emendas HML em 25/11/2026

- Leitura somente de configuração confirmou `invokerIamDisabled=true` no Cloud Run `mandatepublicdata` e ausência da opção em `manageamendments`; ambos os serviços tinham bindings IAM vazios. O código da Callable de Emendas permanece com `invoker: 'private'`, e seu handler exige Firebase Auth, administrador ativo, tenant autorizado e cliente ativo.
- Após validação `validateOnly` da alteração restrita ao serviço `manageamendments`, a checagem IAM de invocação foi desativada somente nele, sem alterar política da organização nem criar binding `allUsers`. A operação Cloud Run terminou sem erro. O deploy direcionado de `manageAmendments` foi repetido e concluído com sucesso; a revisão pronta passou a `manageamendments-00003-gaw`, mantendo `invokerIamDisabled=true`.
- Uma POST sem autenticação com `action=state` retornou HTTP 401 e `UNAUTHENTICATED` pelo handler, em vez do 403 anterior do Cloud Run. Isso valida o caminho de invocação e a barreira de autenticação; não valida uma consulta autenticada de tenant. O pacote de deploy temporário foi removido e alterações locais anteriores foram preservadas. A publicação geral das Functions e `createPerson` não fizeram parte desta conclusão.


### Complemento — restauração das fontes no Hosting HML em 25/11/2026

- `functions:list` mostrou `manageAmendments` e `mandatePublicData`, mas não `createPerson` nem `pollAmendments`. O frontend de Emendas ainda enviava suas ações por `createPerson`; isso impedia a leitura do painel apesar de `manageAmendments` já estar publicada. O transporte do dashboard, propostas, documentos, votos, evidências e catálogo de autores foi direcionado à Callable dedicada, mantendo `action`, `tenantId` e o contrato de autorização do handler. O cruzamento suplementar de cargo no seletor de autores ainda depende de `createPerson` e é não bloqueante.
- `npm run check:deploy` passou com a configuração pública HML fornecida ao processo de build. `npm run lint` passou com avisos preexistentes. O Hosting foi publicado com sucesso em `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`; ambos serviram o novo bundle `assets/painel-BgCicxN0.js`. A publicação de Hosting avisou que o rewrite `syncCompletedContractToFinance` não tem endpoint HML, sem impedir a publicação.
- `pollAmendments` foi publicada com sucesso como Function agendada a cada 60 minutos. A leitura somente dos estados do monitor `fernando-maximo-mandato` confirmou `publicMonitoring=true`; em 2026, SIOP, Parcerias, Transferegov, Transparência, Coletivas e Discricionárias estavam `ok`, FNS e FNAS `partial`, FNDE `not_connected`. As fontes principais foram consultadas em 25/11 por volta de 21h30 UTC. Isso comprova registros materializados, não uma coleta nova produzida pelo agendamento recém-publicado. Não houve consulta autenticada pelo navegador nem confirmação de que cada indicador renderizou corretamente após o deploy.
- Os pacotes de deploy temporários foram removidos. Nenhum commit ou push foi feito; alterações locais anteriores permaneceram intactas.

### Diagnóstico de valores em DEV — 29/11/2026

- Ambiente: checkout de desenvolvimento servido em `127.0.0.1:5175`, Functions Emulator em `127.0.0.1:5011`, Auth/Firestore HML remotos. A conta previamente autorizada foi reautenticada pelo fluxo padrão do CLI. A credencial temporária do launcher permanece restrita ao processo local; o arquivo temporário do código de autorização foi removido após a troca. Nenhuma configuração de identidade ou credencial foi adicionada ao repositório.
- `npm --prefix functions run build`, `npm run build:firebase`, `npm run check:docs` e `git diff --check` passaram. A análise estática dirigida aos arquivos afetados terminou sem erros, com quatro avisos em trechos anteriores. A build manteve o aviso de bundles grandes.
- A bateria ampliada de diagnóstico, observabilidade, projeção financeira, monitor público, FNS, FNAS, Parcerias, captura bruta, cache e políticas de atualização passou em 85 testes. Após os últimos ajustes de identificação da fonte, endpoint e filtros, 28 testes diretamente relacionados foram repetidos e passaram. Os testes cobrem autorização dev/tenant, cursores, chamada API localizada após a primeira página, memória paginada, correlação HTTP/captura, sanitização e neutralidade dos metadados de rastreabilidade nos alertas e hashes semânticos.
- A navegação autenticada no ambiente aberto carregou 12 emendas reais do retrato autorizado. A pesquisa por código exato restringiu a resposta; a memória de uma métrica paga preservou suas duas parcelas e fórmula. A cadeia de seis etapas identificou corretamente a ausência de vínculos históricos de API. A lista de execuções apresentou eventos HML reais com status e duração; abrir uma execução sem etapas mostrou estado vazio, sem erro nem eventos fabricados. A projeção local conferiu com os indicadores do dashboard.
- Foram reiniciados somente os processos locais desta sessão; o frontend recebeu o opt-in de Functions Emulator no ambiente do processo, sem alterar `.env`. Não houve sincronização de fontes, coleta financeira nova, seed, envio de alertas, deploy, commit ou push. O teste da interface não demonstra a coleta futura dos novos metadados; essa coleta exige autorização própria.

### Indicação municipal em substituição à dotação integral — 29/11/2026

- A leitura autorizada do retrato de 2026 em HML, sem consultar fontes externas, confirmou que a soma integral de dotação das emendas vinculadas a Porto Velho era R$ 23.402.006,00. O novo helper canônico municipal encontrou R$ 8.803.095,00 em indicações localizadas: R$ 7.853.095,00 em parcelas financeiras confirmadas e R$ 950.000,00 com cobertura parcial. Fontes alternativas, propostas, programações e repasses não foram somados como novas indicações. A cobertura territorial permanece parcial pelas lacunas de localização e indicação.
- A navegação autenticada em `127.0.0.1:5175`, com Functions locais em `5011`, exibiu **Valor indicado ao município**, R$ 8.803.095,00 e cobertura parcial para Porto Velho. A ajuda informou oito emendas com parcela localizada e 18 indicações sem localização segura fora da soma. Trocar para Vilhena exibiu R$ 5.785.123,00 parcial e retornar a Porto Velho restaurou seu subtotal. O diagnóstico de interface e a opção municipal do ranking conferiram com o mesmo valor do helper backend.
- `npm --prefix functions run build`, `npm run build:firebase`, `npm run check:docs` e `git diff --check` passaram. Cinquenta testes backend e 83 testes frontend relacionados passaram; incluem identidade territorial, UF homônima, duplicatas, conflito de outro beneficiário, corroboração FNAS, ausência de dados, preservação de sinal/centavos, diagnóstico sanitizado, cache e leitura sem rede/escrita financeira. A análise estática dirigida terminou sem erros e com quatro avisos anteriores. A build manteve o aviso de bundles grandes.
- O worker antigo das Functions locais precisou ser reiniciado para servir o contrato novo. O namespace do cache de leitura do navegador passou para `v4`, descartando respostas anteriores sem a projeção municipal. Houve releitura do retrato existente; nenhuma atualização de fontes, seed, envio, deploy, commit ou push foi executada. Totais gerais e financeiros por emenda permaneceram inalterados. O ambiente local permaneceu ativo para revisão.

### Cards agregados e retorno hierárquico do mapa — 29/11/2026

- O panorama passou a exibir quatro cards: dotação, propostas vigentes, empenhado e pago. Foram retirados o card global de indicações publicadas e o agregado “Indicações totais das emendas” do detalhamento territorial. Memórias, cobertura, análises e indicações individuais continuam disponíveis.
- A parcela municipal passou a usar o rótulo **Dotação do município**, com subtítulo **Valor indicado ao município**. Ranking e diagnóstico usam rótulo equivalente. O helper, os valores e a cobertura municipais não foram alterados nesta revisão; não houve retorno à dotação integral das emendas vinculadas.
- **Voltar** segue somente Município → UF → País, limpa a busca municipal ao subir e fica desabilitado no país. A troca entre municípios não cria histórico cronológico; uma seleção direta pela busca também retorna à sua própria UF. O botão não usa o histórico do navegador nem altera exercício ou filtros financeiros da consulta.
- `npm run build:firebase`, `npm run check:docs`, análise estática dirigida e `git diff --check` passaram. Oitenta testes frontend/mapa/SSR passaram, incluindo quatro cards/três setas, ausência dos agregados removidos, rótulo municipal com valor parcial preservado e retorno hierárquico. O cenário de navegador existente foi ajustado às novas expectativas, mas não foi executado nesta revisão.
- Os processos locais foram reiniciados após a interrupção da sessão: frontend em `5175` respondeu HTTP 200 e Functions Emulator em `5011` respondeu HTTP 204 ao preflight. A sessão autenticada do gabinete no navegador havia encerrado; por isso, a validação interativa com dados reais não foi repetida nesta revisão. Não houve alteração de autenticação, coleta, atualização de fontes, envio, deploy, commit ou push. O ambiente permaneceu ativo.

## 2026-11-29 — Execução municipal por parcelas e preservação documental

- Implementado normalizador Portal CSV v3: valores documentais separados dos totais consolidados, classificação/identidade estável, destino distinto da sede do favorecido e baseline sem alertas retroativos por enriquecimento.
- Leitura derivada `municipalFinancials` v1, sem sync: empenho SIOP por beneficiário/classificação, FNAS alternativo, repasses por OB/programação e saldo por parcela com operandos compatíveis. Ausências, conflitos, estornos e operações compartilhadas impedem confirmação indevida. Documentos Portal sem prova de parcela exclusiva e totais globais FNS permanecem excluídos. Conciliação operacional entre fontes é parcial; chave completa coincidente não promove valor global à emenda.
- Cache do navegador v5 recusa resposta antiga sem DTO; reconstrução de documentos salvos valida tenant/ano/autor, posição materializada, versão e integridade, com cache/limites explícitos. Na HML atual, nenhuma captura da janela limitada corresponde à versão do retrato; evidência documental reconstruída permanece indisponível, sem substituir a posição por captura antiga.
- Backend: build TypeScript e 82 testes focados passaram (projeção financeira/fatos, Portal/monitor, indicações/execução municipal, reconstrução e diagnóstico/ACL). Frontend: 92 testes passaram (mapa, interface SSR, modelo/cache do dashboard e PDF). Build Vite passou; documentação/links, lint dirigido e `git diff --check` verificados. O teste browser prototype foi atualizado, mas não executado nesta bateria.
- Leitura HML autorizada e somente leitura: 12 emendas. Porto Velho: indicado R$ 8.803.095 parcial, empenho localizado R$ 8.087.553 parcial, repasse FNAS conhecido R$ 700.000 parcial e sem empenho não informado. Guajará-Mirim/emenda 202643600006: indicação R$ 130.000 parcial, empenho R$ 130.000 parcial, pago e sem empenho não informados. O saldo técnico da parcela conciliada é zero; outra parcela sem identidade/localização impede tratá-lo como total municipal.
- Revisão interativa pelo agente principal no ambiente local autenticado: mesmos valores de Porto Velho e Guajará-Mirim; Voltar sobe à UF e depois ao país; diagnóstico municipal da emenda 006 mostrou três localidades (R$ 200 mil, R$ 130 mil e R$ 100 mil), memória com inclusão e lacuna excluída, seis etapas e ausência histórica de ligação API explícita. Layout da Dotação corrigido e conferido em viewport de aproximadamente 719 px. Captura visual salva no ambiente de revisão, sem dados pessoais no registro.
- Somente Functions locais foram reiniciadas para carregar o backend compilado; Vite mantido. Nenhuma coleta, sync, seed, envio, escrita financeira, commit, push ou deploy foi executado.

## 2026-11-29 — Grade uniforme dos indicadores do detalhamento

Dotação, Empenhado, Pago / repasse publicado e Sem empenho agora são quatro cards irmãos na mesma grade e com o mesmo nível visual. Os títulos não usam sufixo territorial; o cabeçalho mantém o município selecionado e a Dotação explica “Valor indicado”. Ajuda, cálculos e cobertura preservados. Grade com quatro colunas, duas até 900 px e uma até 480 px, sem bloco de Dotação ampliado separado.

Verificado: 73 testes de interface SSR passaram, build frontend, documentação/links, lint dirigido e `git diff --check` aprovados. Vite permaneceu HTTP 200 e Functions locais HTTP 204; backend não alterado nem reiniciado nesta mudança. Teste browser prototype atualizado, sem execução nesta bateria. Nenhuma coleta, sync, envio, publicação, commit ou push.


A grade uniforme foi revisada interativamente pelo agente principal em Vilhena: duas colunas legíveis no viewport de aproximadamente 762 px e quatro cards lado a lado em 1280 × 900. O viewport original foi restaurado após a conferência.

## 2026-11-29 — Cobertura somente na ajuda dos cards territoriais

Os quatro cards recolhidos do detalhamento territorial não exibem mais status de cobertura. Títulos, valores, subtítulo “Valor indicado”, “Entenda o indicador” e valores ausentes como “Não informado” foram preservados. Cobertura permanece na ajuda expandida, nos contratos e no diagnóstico. Outras áreas não foram alteradas. Verificados 73 testes de interface SSR, build frontend, documentação/links, lint dirigido e diff check; backend e fontes preservados, sem coleta ou reinício dos serviços.

A remoção dos avisos de cobertura também foi conferida interativamente pelo agente principal: os quatro summaries mantêm títulos, valores, “Valor indicado” e “Entenda o indicador”, sem avisos de cobertura.

## 2026-11-29 — Ranking após o detalhamento municipal

Ranking extraído para `AmendmentsMunicipalityRanking` no mesmo módulo de gráficos e apresentado imediatamente após o mapa e seu detalhamento condicional, na Consulta de emendas. Sem seleção municipal, permanece no mesmo ponto após o mapa. A seção Análises conserva situação das propostas, cobertura e comparação por emenda, sem cópia do ranking. Universo do retrato RP6 completo, seletores, cálculos e cobertura do ranking preservados; a mudança é de apresentação.

Verificados 74 testes de interface SSR (incluindo posição única após o mapa e preservação das demais análises), build frontend, documentação/links, lint dirigido e diff check. Backend, fontes e serviços preservados; sem coleta, sync, publicação, commit ou push.

## 2026-11-29 — PDF territorial, dropdown e detalhamento estadual

- Causa comprovada no código: a seleção já restringia códigos de emendas por vínculo, mas a construção do relatório usava todas as propostas/beneficiários de cada emenda. A visão operacional e o gráfico agora usam somente registros territorialmente atribuíveis por localidade oficial direta ou CNPJ completo unívoco; registros excluídos são contabilizados. Totais financeiros originais permanecem identificados como totais das emendas completas. O contrato do relatório também valida explicitamente UF/município/exercícios, preservando os demais filtros do conjunto recebido.
- Corrigido o contador de propostas que ignorava propostas reais agrupadas em programações FNAS: lista e gráfico compartilham a união deduplicada dos registros principal e vinculados, filtrando vigência no gráfico; OBs, repasses e programações não são contados como propostas.
- Gerar PDF abre prévia do HTML real em iframe na aplicação; imprimir/salvar é ação explícita sobre a mesma prévia. Não depende de popup nem imprime automaticamente. Leitura territorial tornou-se dropdown nativo, preservando ranking e controles.
- Novo `projectStateFinancials` deriva memórias municipais completas, deduplica chaves canônicas antes de resumir, exclui geografia divergente e métricas municipais anuladas, mantém FNAS alternativo e recusa saldo sem operandos completos. DTO estadual derivado na leitura e cache frontend v6; valores ou contagens ausentes não viram zero. Diagnóstico estadual usa o mesmo helper sanitizado. Nenhuma alteração de arquitetura ou nova fonte.
- Verificação: 88 testes backend e 99 frontend passaram; builds backend/frontend, documentação/links, lint dirigido e diff check aprovados. Testes cobrem códigos exatos UF/município/ano e homônimos, proposta multimunicipal/território ambíguo, gráfico local e proposta FNAS vinculada, dedup estadual, estado homônimo, UF-only, falta de valor, estorno e paridade diagnóstico/DTO. Worker Functions reiniciado para código compilado; serviços locais preservados.
- Leitura HML autorizada sem coleta: 12 emendas; RO com 10 emendas e 45 municípios identificados, subtotal conhecido de indicação R$ 32.197.934, empenho R$ 28.402.034, repasses FNAS R$ 3.310.000 e sem empenho não informado. Subtotais estaduais têm cobertura parcial e não representam todo valor exclusivo da UF.
- Revisão CUA pelo agente principal: Colorado teve os mesmos quatro códigos na tela e na prévia (202643600004, 202643600007, 202643600008 e 202643600012), propostas/beneficiários sem Porto Velho, Vilhena ou Curitiba e gráfico com quatro propostas vigentes. RO teve exatamente os mesmos dez códigos da tela na prévia, sem Curitiba; “Paraná” observado em texto pertencia legitimamente a Ji-Paraná/RO. Dropdown abriu/fechou e valores/contagens estaduais conferiram. Atualizar retrato usado somente para releitura, sem fontes externas. Capturas da prévia e do detalhe estadual preservadas na pasta de revisão local.
- Limite: conferida a prévia HTML real e o caminho que imprime o iframe; não foi salvo nem auditado um arquivo PDF nativo nesta revisão. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — PDF direto com tema incorporado, resumo e mini dashboard

- A impressão HTML dependia da preferência de fundos do navegador. A tentativa de camada SVG não foi validada em impressão nativa: acesso às aplicações Chrome/Safari por automação ficou indisponível. Esse caminho não é apresentado como correção comprovada. A ação principal foi substituída por **Baixar PDF**, gerando bytes PDF no cliente com `pdf-lib` e fontes Manrope locais incorporadas por `@pdf-lib/fontkit`, carregados sob demanda. Cada página contém seu preenchimento vetorial claro/escuro e rodapé numerado; nenhuma fonte financeira ou serviço externo é consultado. Loading e falha de geração/fonte aparecem no modal.
- `prepareAmendmentsReport` é compartilhado por prévia HTML e PDF para preservar códigos, exercícios, filtros, recorte operacional, métricas e limites. O renderizador somente pagina e desenha. Fichas mostram o resumo operacional e os mesmos seis indicadores da interface; propostas opcionais ficam em seção própria e metodologia/exclusões são centralizadas, sem repetir texto técnico em cada ficha. Cabeçalho e mini dashboard permanecem juntos; textos longos continuam sem truncamento. Título da seção de fichas reserva espaço junto à primeira ficha.
- Verificados 101 testes frontend na bateria completa; os 10 testes de PDF foram repetidos após o último ajuste de paginação e passaram. Build frontend, lint dirigido, documentação/links e diff check aprovados. Testes incluem geração de PDF real em Node, cor do tema em todas as páginas, fontes Unicode incorporadas, resumo e indicadores da apresentação canônica, além dos recortes territoriais já protegidos.
- Fixtures sintéticas do builder/modelo real produziram PDF claro e escuro com 14 páginas cada. Extração confirmou primeiro/último código, resumos e início/fim de descrição longa. Renderização Poppler das 28 páginas e revisão visual aprovaram legibilidade, acentos, valores, continuidade e ausência de cortes visíveis; todas as páginas escuras tiveram canto RGB (7,11,22), e claras (244,248,252).
- Download real pela interface foi confirmado pelo evento da ferramenta de revisão. PDF escuro de 25 páginas foi salvo e renderizado com Poppler; todas as páginas mantiveram fundo RGB (7,11,22). Novo download após ajuste final foi conferido nas páginas 2 e 3: título da seção junto da primeira ficha, seis indicadores e resumo legíveis. Arquivo final e provas visuais foram preservados fora do repositório na área local de revisão, sem copiar conteúdo pessoal para este registro.
- Servidor temporário de fixtures da porta 5186 encerrado após a revisão; Vite 5175 e Functions 5011 preservados. Backend não alterado nem reiniciado nesta mudança. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Multisseleção de estados e municípios

- Foco de navegação separado do filtro: nomes/mapa/Abrir UF detalham o território; caixas marcam UFs inteiras e municípios qualificados por UF+nome canônico. A seleção é uma união. UFs abrangem suas cidades sem duplicar códigos ou valores; marcas explícitas de municípios são preservadas ao retirar a UF. Chips removem cada escolha e limpar marcações restaura todos os territórios compatíveis com os demais filtros. Voltar/Ver Brasil mudam somente o foco hierárquico, preservando as marcações.
- Detalhes financeiros permanecem exclusivamente da localidade em foco, derivados dos DTOs canônicos no mesmo recorte anterior ao filtro geográfico do mapa. Diagnóstico separa o foco da seleção da lista/PDF e não incorpora emendas de outra UF apenas por estar marcada. Nenhum agregado financeiro novo da multisseleção foi inventado.
- Lista, preparação compartilhada, prévia e PDF direto usam o mesmo normalizador/matcher. Contrato de filtro múltiplo vazio prevalece sobre foco legado e significa todos; identidades inválidas não são descartadas para produzir todos. Seleção única legada do relatório continua aceita. Códigos e visão operacional são deduplicados; recortes de exercício e demais filtros são preservados. Não houve alteração backend ou novo acesso a fontes.
- Verificados 105 testes frontend (mapa, interface SSR, modelo/cache e PDF), build frontend, documentação/links, lint dirigido e diff check aprovados. Casos sintéticos incluem homônimos em UFs diferentes, união estado+cidade, retirada de UF preservando cidades explícitas, normalização, identidade inválida, prioridade do filtro vazio e paridade de códigos/totais no relatório. Homônimos foram conferidos por testes automatizados, sem alegar esse caso na base HML. O browser prototype teve expectativas ajustadas, mas não foi executado nesta bateria.
- CUA pelo agente principal: Porto Velho isolado resultou em oito emendas; Porto Velho+Vilhena em dez; as duas cidades+Curitiba em onze. Marcar RO e PR inteiros com cidades redundantes manteve onze códigos e os mesmos valores/contagens do panorama do relatório. Foco em Curitiba, Voltar para PR e depois país preservou as marcações. Remover Vilhena resultou em nove; remover Curitiba deixou oito; busca global permitiu restaurar escolhas.
- Prévia das três cidades e download PDF real de 14 páginas confirmaram onze códigos exatos: 202643600002, 202643600003, 202643600004, 202643600005, 202643600006, 202643600007, 202643600008, 202643600009, 202643600011, 202643600012 e 202643600013. Emenda 010 não entrou nesse recorte; propostas de Guajará-Mirim/Colorado não apareceram na visão operacional selecionada. Prévia das UFs sobrepostas às cidades manteve exatamente os mesmos códigos e totais, sem duplicação. Captura da seleção múltipla preservada na área local de revisão.
- Vite e Functions preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Filtros avançados compartilhados e leitura coletiva salva

- Consulta e modal de exportação passam a usar o mesmo componente e predicado de filtragem avançada: anos/exercícios, tipos, órgãos, programas, seleção territorial múltipla e badges canônicas com qualquer/todas. O rascunho de exportação possui leitura própria de exercícios, preservando URL e seleção da consulta; prévia/PDF recebem o conjunto exato já filtrado. Facetas ausentes preservam escolhas e não alargam o recorte.
- Nova ação Callable `collectiveSnapshot` lê apenas `normalizedRows` da posição materializada autorizada, validando autoria/exercício/hash. Não executa o coletor financeiro legado nem escreve retratos financeiros. A consulta externa coletiva continua em botão explícito; não foi acionada nesta validação. Amount legado ambíguo não é convertido em pago/indicação. Logs operacionais registram a leitura salva, sem eventos HTTP inventados.
- Contexto parlamentar é revalidado antes de reutilizar retratos, com identidade opaca no escopo local. Cache legado sem identidade é recusado. Leituras pendentes de outro tenant/autoria não restauram entradas invalidadas; acompanhamento indisponível permanece desconhecido. Troca de escopo invalida rascunho/prévia/relatório e cancela download antes de criar arquivo; geração de PDF foi testada com cancelamento durante o carregamento/geração.
- Verificados 118 testes frontend (interface, mapa, PDF, cache e filtros/carregador), 52 backend (ACL/leitura coletiva, diagnóstico e projeções territoriais) e mais 11 regressões de escopo/cache/tipos coletivos/múltiplos exercícios. Builds frontend/backend, documentação/links e diff check passaram. Lint dirigido de componentes/modelos e novos handlers passou sem alertas; uma execução ampliada sobre o arquivo legado `amendments.ts` apontou três avisos preexistentes fora das mudanças desta tarefa. Testes incluem falha na segunda página, RP6 disponível e tipos coletivos ausentes no mesmo ano, histórico institucional `amount` ambíguo, zero explicitamente salvo, hash/ano/autoria divergentes, acompanhamento desconhecido com nenhum resultado conhecido e anos parcialmente indisponíveis, preservação de critério indisponível, cancelamento de PDF e invalidação de promessa/cache entre tenants.
- CUA inicial pelo agente principal: RP6 em 2026+2025 resultou em 22 emendas; RP6+RP7 em 2026 resultou em 20, sendo oito coletivas salvas, sem executar coleta externa. UO 36901 + programa 5119 + badge de conferência resultou nas emendas 007/013; combinação com acompanhamento em “todas” resultou em zero com os critérios preservados, e “qualquer” recuperou duas. Rascunho independente 2026+2025 com RP6+RP7 e sem os demais critérios apresentou 38 emendas e prévia correspondente. Fechar preservou as duas emendas da consulta e a URL de 2026. Marcas RO+PR+Porto Velho+Vilhena não duplicaram quatro registros do rascunho; “Usar filtros da consulta” recuperou exatamente 007/013 na prévia. Rótulos humanos foram conferidos sem IDs internos no relatório. Captura da prévia preservada fora do repositório. Esta rodada conferiu prévia HTML real, sem alegar novo download de PDF.
- Ajustes finais compartilham o vínculo oficial já existente LOA 2026 UO 36901 → órgão 36000 entre ficha e faceta, preservam UO distinta e recusam inferência em outro exercício/código; acompanhamento desconhecido não mostra contagem zero. Avisos de lacuna aparecem sempre no cabeçalho da prévia/PDF, inclusive com a seção Limites desmarcada; anos com apenas um tipo disponível não são descritos como inteiramente excluídos. Etapa de leitura coletiva e fonte unitária são reconhecidas na projeção sanitizada do diagnóstico.
- CUA final aprovada pelo agente principal: Saúde 36000 identificou quatro fichas, Saúde+Cultura cinco; programas 5118+5119 com badge de conferência identificaram quatro, e 5119 isolado preservou exatamente 007/013. A combinação de anos/tipos/UFs/municípios no relatório permaneceu independente da consulta. Parágrafo do dropdown no modal escuro teve contraste corrigido e conferido visualmente; captura final da exportação arquivada na área local de revisão.
- Download real `emendas-2026-2025-dark.pdf` confirmado, com sete páginas e exatamente os códigos 202643600007/202643600013. Texto extraído confirmou os filtros humanos efetivos de órgãos, programa, badge, territórios, anos e tipos, sem IDs internos. Página 1 foi renderizada com Poppler e conferida legível, com fundo escuro; não se afirma inspeção visual de todas as sete páginas nesta rodada. A consulta permaneceu com duas emendas/ano 2026 após o rascunho independente de 38 emendas e o recorte final de duas. O botão externo coletivo não foi acionado.
- Functions locais reiniciadas exclusivamente para carregar a versão compilada final; health OPTIONS 204 e Vite 200 conferidos. Nenhuma coleta financeira, sync, escrita financeira, envio, alteração de autenticação, commit, push ou deploy.

## 2026-11-29 — Filtros no topo, campos multiselect e PDF do recorte atual

- Um único bloco de filtragem avançada fica imediatamente após o banner e antes das ações superiores. Anos/exercícios, tipos, órgãos, programas, estados, municípios e badges usam campos multiselect buscáveis com chips removíveis dentro do campo, sem listas de checkboxes como controles principais. Busca ignora acentos; setas/Enter navegam e selecionam, Escape fecha opções e Backspace em campo vazio remove a última escolha. Seleções sem opção disponível continuam identificadas, sem alargar os critérios.
- Seletores legados de ano/tipo do topbar e bloco repetido na consulta foram retirados. O modal PDF mantém tema/seções e um resumo somente de leitura: usa `queryFilters` e exatamente `queryResult.rows`/`visible`, sem estado ou critérios independentes. Cache, validação de autoria/tenant, leitura de anos completos, desconhecidos e cancelamento seguro de download foram preservados.
- A seção Leitura territorial/Ranking de municípios e o eyebrow homônimo do mapa foram removidos. Mapa, marcações territoriais, detalhes municipal/estadual e as demais análises permanecem; a descrição de Análises agora menciona somente situações, comparações e cobertura. Nenhuma regra financeira ou backend foi alterada.
- Verificação: 119 testes frontend passaram (interface SSR, mapa, PDF, cache e filtros/carregador); build frontend, lint dirigido, documentação/links e diff check aprovados. Testes conferem bloco único após banner/antes topbar, ausência do ranking e seletores legados, sete comboboxes e chips removíveis sem checkboxes, além das regressões financeiras/territoriais e de segurança já protegidas. Não foi executado harness browser legado nem nova bateria backend, pois esta mudança é de apresentação e composição frontend.
- CUA pelo agente principal aprovou a posição dos filtros e a escolha de 2025 como chip. Modal de PDF mostrou 2026/2025 sem filtros próprios e a consulta foi restaurada para 2026 ao final. Não se afirma novo download de arquivo PDF nesta rodada. Vite e Functions foram mantidos ativos; nenhuma coleta, sync, escrita financeira, alteração de autenticação, envio, commit, push ou deploy.

## 2026-11-29 — Ranking em Análises e detalhes territoriais sem mapa

- Ranking de municípios restaurado exclusivamente em Análises, recolhido por padrão e com as mesmas métricas/projeção e universo RP6 dos exercícios selecionados. As demais análises permanecem.
- O bloco identificado pelo título “Distribuição das emendas no mapa”, em `app/amendments-map.tsx`, foi substituído por `AmendmentsTerritoryDetails`: removidos geometria/SVG geográfico, mapas nacional/municipal e carregamentos cartográficos/IBGE. O gráfico decorativo do banner não pertence a essa distribuição e não foi alterado.
- Detalhes municipal/estadual continuam usando os mesmos DTOs/helpers e quatro cards, sem mudar cálculo. O seletor explícito Território em foco abre UF/município por UF+nome publicado. Adicionar uma marca no multiselect abre o último território adicionado, sem apagar escolhas; trocar o foco e Voltar município → UF → país preservam a união que filtra listagem/PDF. Nenhuma soma de territórios múltiplos foi criada.
- Verificação: 120 testes frontend passaram, incluindo detalhes estadual/municipal, ausência de geometria/filtros duplicados no painel, foco entre municípios homônimos de RO/SC, preservação de marcações, ranking único dentro de Análises/recolhido, filtros e paridade territorial do PDF. Build frontend, lint dirigido, documentação/links e diff check passaram. Backend não alterado nem reiniciado.
- CUA pelo agente principal aprovou ranking recolhido em Análises e o painel Detalhamento territorial na Consulta, com opções de RO/Porto Velho e sem mapa. Não se afirma nova auditoria dos valores financeiros HML nem novo PDF baixado nesta rodada. Vite/Functions preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Simplificação dos critérios avançados

- Retirados Combinação de badges, Etapa da execução e Cobertura dos indicadores dos controles, contrato de filtro, estado do dashboard, predicado e rótulos do relatório. Esses critérios não eram persistidos em URL ou cache; não houve migração nem invalidação de retratos financeiros.
- Badges e situações permanece multiselect e combina qualquer badge selecionada. Correspondência conhecida prevalece; acompanhamento desconhecido continua desconhecido quando nenhuma badge conhecida satisfaz o recorte. Badges canônicas de cobertura/situação, pagamentos e demais filtros permanecem; metadados e memórias de cobertura financeira não foram removidos.
- Verificados 121 testes frontend, build, lint dirigido, documentação/links e diff check. Regressão confirma ausência dos controles/labels, ineficácia de campos legados removidos, OR entre badges, tracking desconhecido e filtro de pagamento positivo/zero preservado. CUA pelo agente principal confirmou os filtros expandidos com badges e Pagamentos, sem os três controles retirados.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Retirada do critério de pagamentos

- Pagamentos removido da filtragem avançada, do campo/default do modelo compartilhado, do estado do dashboard, do predicado e do resumo de critérios do modal/PDF. `onlyPaid` saiu do contrato de exportação e não produz metadado no HTML. O leitor de retratos continua solicitando o conjunto completo; o contrato backend usado por outros consumidores não foi alterado.
- Valores de Pago/repasse, zeros publicados, métricas, memórias, fontes, badges e demais filtros foram preservados. Não havia preferência de pagamento persistida em URL/cache da filtragem avançada, portanto não se invalidaram retratos financeiros.
- Verificados 122 testes frontend, build, lint dirigido, documentação/links e diff check. Regressões confirmam que propriedade legada de pagamento não exclui registro com pago zero nem gera rótulo de filtro no PDF; os valores financeiros permanecem intactos.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Rascunho de filtros com aplicação explícita

- Campos e busca editam rascunho local separado dos filtros aplicados. Aplicar fica abaixo de Limpar filtros avançados e transfere o recorte para a consulta; somente então anos/tipos atualizam URL, leituras autorizadas e foco decorrente de novas marcações. Lista, contagem, diagnóstico, ranking por exercícios e PDF continuam ligados ao recorte aplicado, sem leitura de novos exercícios por edição do rascunho.
- Limpar prepara somente o rascunho com seus anos selecionados e os demais padrões, sem alterar os resultados/PDF até Aplicar. Mensagens distinguem alterações não aplicadas de carregamento. Durante a leitura o botão aguarda, mas os campos continuam editáveis e edições subsequentes permanecem visíveis. A busca inicial de `?emenda=` é preservada.
- Rascunho usa cópia dos campos e vínculo ao usuário/tenant/autoria e à base de filtros aplicados. Outra navegação aplicada ou troca de escopo não reaproveita edição antiga. Navegação de foco/Voltar e as regras financeiras/cache permanecem preservadas; nenhuma soma territorial nova foi introduzida.
- Verificados 125 testes frontend, build, lint dirigido, documentação/links e diff check. Regressões incluem busca/ano/tipo/território pendentes sem alterar filtros/lista/PDF aplicados, Limpar sem mutar estado aplicado, cópia sem referências compartilhadas, invalidação de rascunho por outro escopo/navegação e apresentação/ordem dos botões com estados pendente/carregando. Backend não alterado nem reiniciado.
- CUA pelo agente principal: busca editada sem Aplicar manteve PDF com 12 emendas e busca “todas”; Aplicar executou a alteração. Limpar e aplicar novamente restauraram o estado de filtros aplicados. Esta rodada interativa não acrescenta afirmação de inspeção de rede para todos os tipos/anos; os efeitos de leitura continuam dependentes somente do estado aplicado. Serviços preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Tabela de detalhamento no PDF

- Retiradas fichas/apêndice individualizado de propostas. Cada emenda mantém resumo e mini dashboard e recebe a Tabela de detalhamento, opção que substitui o rótulo Propostas. Linhas de propostas continuam somente quando pertencem à tabela canônica do site, junto de fundos, programações, planos, aplicações diretas e indicações.
- Montagem original extraída para `amendment-report-table-model.tsx` sem duplicar regras financeiras. Site mantém interações/paginação de 12; HTML/PDF usam a projeção completa de nove colunas, grupos, valores, rótulos e qualificadores relevantes. As métricas gerais não são recalculadas com as linhas operacionais. Detalhes já abertos podem ser reutilizados somente do cache exato autorizado, com ano/emenda validados e fontes/posições identificadas; não há nova consulta ou resolução cadastral no PDF.
- PDF direto em A4 paisagem, cabeçalhos repetidos, continuação de células extensas sem corte e tema incorporado em cada página. HTML usa as mesmas linhas. Agregados operacionais, fontes, lacunas e metodologia permanecem; ausência não vira zero nem pagamento confirmado.
- Otimização autorizada após espera observada no modal: exportação agrega sincronamente as posições completas já carregadas da consulta, pelo mesmo agregador de metadados, sem reler `unifiedSearch`/`collectiveSnapshot` ou reconstruir evidência ao abrir o PDF. Datas, métricas e lacunas são as da tela aplicada. Atualizar retrato permanece separado.
- Verificados 128 testes frontend, build, lint dirigido, documentação/links e diff check. Paridade das nove células foi comparada ao HTML do site; teste com 15 registros confirma inclusão além das 12 linhas da tela. Há regressões de isolamento do cache de detalhes, ano/emenda divergentes, conservação das métricas originais e agregação síncrona sem nova leitura. Backend não alterado nem reiniciado.
- Fixtures sintéticas claro/escuro geraram 18 páginas cada; stress de 20 registros/célula extensa gerou 26 páginas por tema. Extração confirmou início/fim integral da célula longa, último identificador e cabeçalhos de continuação. Páginas representativas foram renderizadas com Poppler e conferidas, sem alegar inspeção visual de todas as páginas das fixtures.
- CUA pelo agente principal confirmou a opção, a tabela real da emenda 003 com nove colunas/quatro linhas e ausência do apêndice. Download real de cinco páginas A4 paisagem foi confirmado; página 3 renderizada/inspecionada mostrou tema escuro legível e colunas completas, sem truncamento aparente. Extração confirmou ausência dos títulos do apêndice. A otimização de reaproveitar a posição carregada foi concluída após essa revisão e protegida por teste, sem nova alegação de download após ela.
- Serviços preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — PDF sem comparação por emenda

- Removida Comparação por emenda da preparação/renderização do relatório: barras, legenda, escala e nota correspondentes não aparecem na prévia HTML nem no PDF direto. A comparação do site permanece intacta.
- Resumo agregado Propostas vigentes identificadas foi preservado. A opção Gráficos passou a Situações das propostas; o campo interno `charts` permanece por compatibilidade, contendo somente essa seção operacional. Resumo, mini dashboard, tabela completa, fontes e demais seções foram preservados.
- Verificados 129 testes frontend, build, lint dirigido, documentação/links e diff check. Regressão confirma ausência da comparação/barras/legenda e controle independente da situação operacional, sem retirar tabela e resumo.
- Fixtures sintéticas claro/escuro regeneradas com 16 páginas cada; extração pypdf de ambos confirmou ausência do título da comparação e presença de situações/tabela. Página 1 escura renderizada com Poppler e inspecionada: indicadores e agregado operacional legíveis, sem barras. Não se afirma novo download real nesta rodada.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.


## 2026-12-03 — Núcleo local de política Mandato Prime

Branch `codex/mandato-prime-governanca`, derivada do checkout existente e preservando alterações locais. Passaram `npm --prefix functions run build`, `node --test functions/test/mandato-policy.test.cjs functions/test/mandato-access.test.cjs`, `./node_modules/.bin/oxlint functions/src/mandato-policy.ts functions/test/mandato-policy.test.cjs` e `npm run check:docs`. Uma tentativa de teste antes do término do build falhou por artefato ainda ausente; após a compilação concluída, a execução passou.

Escopo: catálogo imutável, união de grants, contexto restrito ao gabinete/versão, delegação limitada, rejeição de autoelevação e plano de atribuição com revisão/contagem de gestores. Leitores e snapshots são locais; não houve teste de transação real, E2E, implantação, alteração de usuários ou ativação de grants no legado. Garantia de concorrência/idempotência/auditoria permanece dependente da futura Callable. Frontend não retomado. [Contrato e limites](specs/mandato-prime-governance-contract.md#primeira-fatia-executável--política-local).

## 2026-12-03 — Revisão transacional e alcance do superadmin C02

Na branch `codex/mandato-prime-governanca`, preservadas as alterações locais, foram revisados `mandato-policy.ts` e `mandato-team.ts`, sem registrar Callable C02. Corrigida a projeção de recibo histórico para retornar somente os campos do DTO, com teste de regressão. Ampliadas negações para ator/alvo inativo, plataforma sem grant local, tenant inativo, outro gabinete, autoatribuição e campos de elevação. Contrato C02 documenta DTOs efetivos, erros, guard/contador, auditoria, idempotência, limites de superadmin e propostas de bootstrap/recuperação/delegação; política permanece desabilitada.

Executados com saída 0:

- `npm --prefix functions run build`.
- `node --test functions/test/mandato-access.test.cjs functions/test/mandato-policy.test.cjs functions/test/mandato-team.test.cjs` — três arquivos de testes locais, com leitores/double em memória.
- `./node_modules/.bin/oxlint functions/src/mandato-access-contract.ts functions/src/mandato-access.ts functions/src/mandato-policy.ts functions/src/mandato-team.ts functions/test/mandato-access.test.cjs functions/test/mandato-policy.test.cjs functions/test/mandato-team.test.cjs functions/test/mandato-team.integration.cjs` — análise direcionada.
- Comando de emulador documentado em [Testes C02](testing.md#validação-local-da-integração-transacional-c02), com projeto `demo-mandato-governance` e porta 8288 — seis cenários passaram. Verificou adaptador Firestore emulado e regras com identidade simulada: um recibo/auditoria por repetição concorrente, preservação de um gestor em remoção mútua, negações de vínculo/estado/perfil/payload, conflito/revogação e negação de leitura/escrita/exclusão dos registros privados para plataforma.

A primeira tentativa de iniciar o emulador no sandbox falhou por `EPERM` ao abrir sockets de loopback; repetição com permissão de execução ampliada passou. As mensagens `PERMISSION_DENIED` emitidas pelo cliente Firestore são negações esperadas nos testes de regras. Não houve integração com Auth real, transporte Callable, HML/produção, migração de contas, ativação de guard remoto, suite frontend, commit, push ou deploy. A existência do serviço não libera telas C02 nem resolve os bypasses legados inventariados no contrato.

Após a atualização documental, `npm run check:docs` passou, confirmando documentos canônicos e links locais.

## 2026-12-03 — Consulta local de recibos C02

Implementada `inspectMandatoTeamOperation`, sem transporte Callable registrado, com o mesmo gate desligado por padrão e resolução transacional de autorização da atribuição. Lê somente recibo do ator no próprio tenant, revalida alvo/estado/política, devolve DTO histórico mínimo ou `unknown` sem confirmação. Não grava dados nem repete mutação; `unknown` não autoriza reenvio. A consulta de provisionamento global permanece proposta e não foi confundida com esse serviço de equipe.

Passaram `npm --prefix functions run build`, `node --test functions/test/mandato-access.test.cjs functions/test/mandato-policy.test.cjs functions/test/mandato-team.test.cjs` e `./node_modules/.bin/oxlint functions/src/mandato-team.ts functions/test/mandato-team.test.cjs functions/test/mandato-team.integration.cjs`. Pelo comando em [Testes C02](testing.md#validação-local-da-integração-transacional-c02), passaram sete cenários no emulador demo porta 8288, incluindo consulta sem alteração de revisão/recibo/auditoria, isolamento entre gestores e revogação. Identidade de regras simulada e adaptador sobre Firestore emulado não comprovam Auth real, transporte Callable ou E2E. Não houve suite frontend, abertura de gate remoto, alteração de conta, migração, commit, push ou deploy.

Após a atualização desta continuação, `npm run check:docs` passou.

## 2026-12-03 — Leitura local de perfis atribuíveis C02

Implementada `readAssignableMandatoProfiles`, com DTO finito de IDs, labels, descrições e grants do catálogo v1. Exige grant local de atribuição e os mesmos estados/gates; papel de plataforma não acrescenta perfis. A consulta não escreve, não enumera usuários e não concede autorização reutilizável para a mutação seguinte. C01, catálogo de grants, regras e endpoints publicados não foram alterados.

Passaram build Functions, `node --test functions/test/mandato-access.test.cjs functions/test/mandato-policy.test.cjs functions/test/mandato-team.test.cjs` e lint direcionado aos três arquivos `mandato-team` de código/testes. A execução direta `node functions/test/mandato-team.test.cjs` confirmou 25 cenários individuais aprovados; o runner `--test` neste ambiente resume esses resultados por arquivo. Pelo comando documentado em [Testes C02](testing.md#validação-local-da-integração-transacional-c02), passaram oito cenários no emulador Firestore demo porta 8288, incluindo catálogo restrito, revogação e nenhuma escrita adicional. Rede externa bloqueada no processo de teste e identidade simulada; sem prova de Auth real, transporte Callable ou E2E. Sem suite frontend, migração, guard remoto, commit, push ou deploy.

Nesta continuação, `npm run check:docs` e a checagem de whitespace dos documentos afetados também passaram.

## 2026-12-03 — Inventário estático de bloqueios legados C02

Inspecionados no código os writers de users/tenants em bootstrap, isolamento histórico, provisionamento e branches de createStaff, além de escrita direta de tenant na administração e scripts locais de fixture/importação. O C02 passou a conter inventário por operação, proposta de reconciliação de papéis/vínculos e sequência de transição com critérios de saída. Registradas especificamente a possibilidade de criação de admin full por admin territorial, convite que mescla conta sem validar vínculo, inativação fora do contador C02 e efeitos Auth/Firestore sem atomicidade conjunta. São conclusões estáticas dos controles inspecionados; não houve execução de exploit nem inventário remoto de contas.

Nenhuma alteração de comportamento, conta, regra, grant, migração ou endpoint nesta rodada. Verificação proporcional: `npm run check:docs` passou. Os cenários de integração/concorrência adicionais listados no contrato são requisitos futuros, não execuções aprovadas. Suites de runtime/frontend não foram executadas para esta mudança documental. Sem commit, push ou deploy.

## 2026-12-03 — Correção local de isolamento em createStaff

Adicionados guards em `legacy-staff-access.ts` e aplicados à Callable legada: tenant persistido ativo sem fallback histórico; source/proprietário do mesmo gabinete; bloqueio de ator/proprietário/convite já marcado com política C02; bloqueio de criação full por admin territorial. Convite existente só aceita líder ativo na mesma source/tenant, sem reassociar conta ou reativá-la. Exclusão filtra pessoas pelo tenant e usa fallback isolado com slug próprio. UID do proprietário validado não é truncado. Não houve migração, alteração de grants ou abertura do C02.

Executados com saída 0: build Functions; sete cenários diretos de `legacy-staff-access.test.cjs`; runner direcionado de quatro arquivos (`mandato-access`, `mandato-policy`, `mandato-team`, `legacy-staff-access`); oxlint direcionado de `index.ts`, guard e dois arquivos de teste; roteiro do emulador em [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe), com 19 cenários na rodada final (onze legado, oito C02), incluindo proteção de fallback preexistente de outro tenant. Execuções anteriores com menos cenários também passaram; após revisão, os guards ganharam teste do vínculo reverso source/owner, para impedir alteração de admin ou conta de outra liderança no mesmo tenant. O lint de `index.ts` apontou dez avisos em expressões existentes fora das mudanças, sem erros; não foram feitas limpezas alheias.

Auth e sessão são simulados e o banco é emulado, com rede externa bloqueada no processo de teste. Não se alega integração Auth real ou Callable publicada. Restam falhas parciais, migração/ownership concorrentes, bootstrap/provisionamento e outros writers fora do guard; ativação permanece bloqueada. Sem suite frontend, contas remotas, alteração de regras, migração, commit, push ou deploy.

A rodada final de isolamento, incluindo vínculo reverso de owner e fallback estrangeiro, terminou com 19/19 cenários aprovados. `npm run check:docs` e whitespace passaram após as atualizações. Lint final manteve os dez avisos preexistentes de index.ts, sem erros.

## 2026-12-03 — Exclusão legada transacional no Firestore

Extraída a etapa de banco para `legacy-staff-delete.ts`: relê ator, tenant, source, owner, fallback e pessoas na transação e grava remanejamento/inativação/auditoria em um commit. UID de auditoria vem da sessão; registros novos não copiam nome/contato. Limite de 450 usa leitura de até 451 documentos e aborta sem escrita parcial. Auth permanece posterior; erro é sanitizado como `unavailable/STAFF_AUTH_PENDING`, preservando banco já confirmado, sem alegar rollback ou recuperação automática.

Passaram build Functions, runner dos quatro arquivos locais C01/policy/team/legacy-access, lint direcionado (sem erros; dez avisos existentes de index.ts) e 23 cenários conjuntos no emulador demo porta 8288. Quatro cenários novos cobrem alterações após o preflight e antes de iniciar transação, duas exclusões concorrentes com um efeito/auditoria, limite sem escrita parcial e falha Auth simulada após commit. Identidade/sessão/métodos Auth são simulados; o banco é emulado, com rede externa bloqueada no processo de teste. Não comprova Auth real ou publicação de Callable.

Não há outbox/recuperação durável de etapa Auth, proteção contra writers posteriores não coordenados ou correção concorrente dos outros ramos de createStaff. C02 continua desabilitado; sem migração, conta remota, suite frontend, commit, push ou deploy. Comando reproduzível em [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe).

Documentação/links e whitespace passaram após esta continuação.

## 2026-12-03 — Criação legada com confirmação transacional de vínculo

O ramo padrão de createStaff agora confirma perfil/source/auditoria em uma transação Firestore após a criação Auth. Relê ator, tenant, escopo e ausência de política C02; source existente precisa continuar ativa/livre e corresponder ao updateTime do preflight. Perfil novo/source nova/auditoria usam precondição de criação. UID e DTO legados foram preservados; compensação Auth continua externa, sem garantia de rollback/recuperação durável.

Passaram build Functions, runner direcionado dos quatro arquivos C01/policy/team/legacy-access, lint direcionado sem erros (dez avisos nos padrões de index.ts) e 28 cenários no emulador demo porta 8288. Cinco casos adicionados: criação com source existente; source nova; disputa concorrente de vínculo com compensação Auth simulada; alterações de estado/política/snapshot após Auth; e perfil Firestore já existente. Não houve integração Auth real: sessão e métodos Auth foram simulados e a rede externa bloqueada no processo de teste.

A proposta inicial de reordenar a atualização foi revista ao constatar que ela pode mudar email de login: o fluxo permaneceu intacto, pois a recuperação durável precisa de contrato de identidade. Nenhuma fila, protocolo de saga ou migração foi introduzido. Compensação pode falhar ou ser inadequada com commit incerto/outro writer; isso segue bloqueando ativação C02. Sem suite frontend, conta remota, commit, push ou deploy. Comando em [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe).

Após a atualização dos contratos e registros, check:docs e whitespace passaram.

## 2026-12-03 — Compensação conservadora para criação com resultado incerto

Restrita a limpeza Auth no catch da criação padrão. Erro desconhecido de infraestrutura/commit retorna STAFF_CREATE_OUTCOME_UNCERTAIN sem exclusão Auth. Rejeição de validação conhecida só tenta limpeza depois de transação de leitura confirmar perfil ausente e source sem claim do UID. Perfil/claim existente ou observação que falha preserva a conta para conciliação. Falha na exclusão deixa STAFF_AUTH_CLEANUP_PENDING sanitizado; Auth user-not-found equivale a limpeza já concluída, propagando a rejeição de validação original.

Passaram build Functions, runner direcionado de quatro arquivos C01/policy/team/legacy-access, lint direcionado sem erros (dez avisos dos padrões de index.ts) e 32 cenários no emulador demo porta 8288. Quatro cenários novos cobrem injeção de erro antes/depois do commit, claim sem perfil, falha da observação e falha/ausência de conta na limpeza Auth simulada. Também foi atualizada a expectativa de perfil preexistente: preserva documento e conta, retorna resultado incerto. Sessão e métodos Auth são simulados, com rede externa bloqueada no processo de teste. Não há prova de falha real do provedor ou recuperação em produção.

Sem fila, reserva de UID ou conciliação durável nova. A leitura não impede adoção do UID por outro writer depois da observação; conta Auth sem perfil pode permanecer para conciliação, sem grants/vínculo concedidos. C02 e migração permanecem bloqueados. Sem frontend, contas remotas, commit, push ou deploy. Comando em [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe).

Check documental e whitespace passaram após a atualização desta continuação.

## 2026-12-03 — Convite legado com confirmação transacional

O ramo inviteLeaderAccess agora confirma source/perfil/auditoria em transação após resolver a identidade Auth. Relê ator, tenant, source/owner, updateTime e perfil-alvo. Conta existente precisa permanecer líder ativo vinculado à mesma source/tenant e sem política C02; conta nova exige perfil ausente. Auditoria nova usa tenant/UID autenticado e não copia email/nome/telefone. DTO legado preservado, sem endpoint C02, token, aceite ou entrega de mensagem.

Conta Auth nova com confirmação que falha retorna STAFF_INVITE_OUTCOME_UNCERTAIN, sem limpeza automática; infraestrutura desconhecida também é sanitizada nesse motivo. Conta existente conserva rejeições de validação. Não há operação durável/recuperação ou tratamento completo do timeout Auth anterior ao retorno de UID; a ativação segue bloqueada.

Passaram build Functions, quatro arquivos locais C01/policy/team/legacy-access, lint direcionado sem erros (dez avisos dos padrões de index.ts) e 37 cenários no emulador demo porta 8288. Comando de [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe) executado com `--test-reporter=spec`. Cinco cenários novos verificam conta nova confirmada ou sem vínculo após revogação, revalidação transacional de identidade/estado/política, concorrência para conta existente, concorrência de contas novas e erro de transporte injetado antes/depois do commit. Uma vinculação vence; conta perdedora não é apagada. Auth e sessão são simulados e a rede externa bloqueada no processo de teste; não comprova Auth real, mensagem entregue ou migração.

Sem frontend, regra, ADR/SUMMARY, conta remota, migração, commit, push ou deploy.

Check documental e whitespace passaram após esta continuação.

## 2026-12-03 — Atualização legada com confirmação transacional

adminUpdateLeader agora relê ator/tenant/source/owner e updateTime na transação e confirma source/perfil/auditoria em um commit. Exige proprietário original e recusa perfis C02, sem trocar alvo, status, papel ou vínculo. Auditoria nova usa tenant/UID autenticado, sem contato. UID, DTO e ordem Auth anterior ao banco foram preservados; falha Auth ou erro de confirmação após essa etapa retorna STAFF_UPDATE_OUTCOME_UNCERTAIN sanitizado, sem reverter identidade/dados confirmados.

Passaram build Functions, runner dos quatro arquivos locais C01/policy/team/legacy-access, lint direcionado sem erros (dez avisos dos padrões de index.ts) e 43 cenários no emulador demo porta 8288. Seis cenários novos cobrem revalidação após preflight, duas atualizações sem Auth concorrentes, UID/ordem com email, erro Auth anterior ao banco, mudanças após Auth e transporte antes/depois do commit. Usado o comando de [Testes](testing.md#isolamento-local-do-endpoint-legado-de-equipe) com reporter spec. Sessão/Auth simulados e rede externa bloqueada no processo; não comprova alteração real de email ou recuperação em produção.

O controle é do snapshot do servidor, não de revisão de formulário. CPF permanece validado antes, sem nova garantia global de unicidade concorrente; Auth permanece externo, sem reserva/outbox/estado durável. Bootstrap/provisionamento, writers diretos e transição de perfis continuam bloqueadores C02. Sem frontend, regra, ADR/SUMMARY, conta remota, migração, commit, push ou deploy.

Check documental e whitespace passaram após esta continuação.

## 2026-12-03 — Confirmação transacional do provisionamento legado

O provisionamento protege contas globais e perfis C02 antes da mutação Auth. Conta Auth existente exige vínculo persistido com o gabinete. Firestore revalida operador, gabinete e perfis antes de confirmar responsável, perfil e auditoria no mesmo commit. O fluxo preserva o estado de onboarding. Erros de resultado incerto após a etapa Auth pedem conciliação.

Build das Functions, quatro arquivos de testes locais, lint direcionado e 48 testes no Firestore emulado passaram. Cinco cenários novos exercitam provisionamento válido, proteção de perfis, revogação ou alteração após a etapa Auth, perda de resposta pós-commit e disputa concorrente pelo responsável. Auth e sessão foram simulados. A implantação e a migração continuam pendentes.

## 2026-12-03 — Inicialização legada da plataforma

A ação inicial grava perfil e marcador interno em uma transação. Um administrador estabelecido conserva o perfil existente e repetição após o registro não grava dados. Perfil inativo, removido ou com papel e escopo incompatíveis exige revisão administrativa.

Passaram build das Functions, quatro arquivos de testes locais, lint direcionado com dez avisos preexistentes, validação documental e 55 testes no Firestore emulado. Sete testes novos cobrem confirmação inicial e concorrente, repetição, estados incompatíveis, perfil removido, negação na Callable e proteção do marcador pelas regras. Os 48 cenários de regressão de equipe, provisionamento e C02 também passaram. As identidades dos testes foram simuladas.

## 2026-12-03 — Migração histórica por páginas

A rotina de isolamento histórico passou a revalidar o papel de plataforma persistido por página. Preserva tenant e configuração financeira existentes, vínculos preenchidos e perfis protegidos. A resposta distingue registros preservados por incompatibilidade e sinaliza resultado parcial quando um lote posterior falha.

Passaram build das Functions, lint direcionado com dez avisos existentes, validação documental e 60 cenários no Firestore emulado. Cinco casos novos verificaram autorização, preservação de dados, compatibilidade da cópia financeira, paginação com mudança de vínculo e revogação seguida de repetição. A validação usou dados sintéticos, com rede externa bloqueada nos testes. A execução histórica em ambiente real continua pendente.

## 2026-12-03 — Listagem local de gabinetes da plataforma

O serviço interno `listTenants` revalida o papel persistido por página e devolve quatro campos administrativos. A ordem por ID inclui cadastros legados sem data de criação. Revisão ausente ou inválida é devolvida como nula. A assinatura vincula o cursor à ação, ao operador e ao filtro. A configuração mantém a entrada desativada por padrão.

Passaram build das Functions, lint direcionado, documentação e seis cenários no Firestore emulado. Os cenários cobrem projeção, paginação, cursores adulterados ou usados em outro contexto, mudança da âncora, revogação e entradas inválidas. A chave foi gerada para a suíte. A futura Callable depende de configuração de chave e implantação autorizada.

## 2026-12-03 — Consulta individual interna da equipe C02

A ação `getMember` exige permissão de equipe no próprio gabinete e projeta UID, nome, estado, perfis e revisão. Um alvo inexistente, estrangeiro ou incompatível com a política recebe a mesma negativa. A consulta também cobre membro inativo do mesmo gabinete e omite contatos.

Passaram o build, quatro arquivos de testes locais, lint direcionado, validação documental e 11 cenários de equipe no Firestore emulado. Três casos novos verificaram a projeção, a equivalência das negativas e a releitura da autorização. A entrada interna segue desativada por padrão.

## 2026-12-03 — Listagem interna paginada da equipe C02

`listMembers` aplica autorização por gabinete a cada página, filtra pelo estado do membro e devolve a mesma projeção da consulta individual. Adicionados índice versionado e assinatura compartilhada de cursores com escopo específico por ação, operador, gabinete e filtro. Um registro selecionado com metadados de política inválidos bloqueia a página para reconciliação.

Build, três arquivos de testes locais, lint direcionado, documentação e 20 testes no Firestore emulado passaram. A equipe executou 14 casos, incluindo três novos, e a plataforma executou seis. A chave dos testes é temporária. O índice de produção e o registro da Callable continuam pendentes.

## 2026-12-03 — Console C02 encaminhado e primeira fatia C03

Os serviços locais do C02 cobrem o Console Superadmin, convites de ativação, aceite, onboarding e alteração do estado de equipe. O contrato RF-02 foi encaminhado ao chat frontend existente para design com fixtures. O backend iniciou o C03 pela projeção de saúde por gabinete/exercício/autoria. A documentação oficial separa o Bearer da API GraphQL do A1 ICP-Brasil exigido pelo Web Service SOAP de produção.

Passaram o build, lint direcionado, check documental, 17 testes de equipe, seis de plataforma e oito de ativação/onboarding no Firestore emulado. As suítes de plataforma e ativação rodaram em sequência na confirmação final. A primeira execução paralela reuniu gabinetes sintéticos na mesma base e alterou a página esperada por um teste de listagem. Passaram também os testes locais direcionados de acesso, política, equipe e os três cenários da projeção C03. Os testes usaram identidades e catálogo sintéticos, com rede externa bloqueada no emulador.

## 2026-12-03 — Leitura Firestore de saúde C03

A governança C02 protege a leitura por gabinete. O monitor associa exercício e autoria aos metadados da tentativa e do último sucesso. O adaptador separa a configuração GraphQL da situação da coleta e mascara evidências até que exista proveniência para o recorte.

Passaram o build, a validação documental, as suítes locais direcionadas de saúde, política, equipe, cache de emendas e autenticação SIOP, além de 22 cenários em Firestore emulado, sendo cinco de C03 e 17 de equipe. O lint direcionado terminou com três avisos em trechos existentes de `amendments.ts`. O emulador verificou negativas de leitura e escrita direta na configuração e na coleta. As credenciais e fontes usadas nos cenários foram sintéticas.

`npm run test:unit` aprovou 125 arquivos. A única falha ocorreu porque o sandbox bloqueou a abertura da porta local da suíte FNS. A reexecução isolada, com acesso restrito a loopback, aprovou os seis casos desse arquivo.

## 2026-12-03 — Teste de conexão GraphQL C03

O teste interno verifica acesso à API de itens com a configuração ativa, a autoria confirmada e o exercício solicitado. Uma reserva por gabinete limita repetições. A resposta é descartada se permissão, identidade ou revisão mudarem durante a consulta. O teste mantém a tentativa de coleta e o último retrato nas suas posições anteriores.

Passaram o build das Functions, a validação documental, as suítes direcionadas de saúde, política e SIOP e os dez cenários C03 no Firestore emulado. Cinco cenários do emulador exercitaram o teste de conexão. As verificações de SIOP usaram respostas simuladas e chaves temporárias. O lint direcionado terminou com quatro avisos em código preexistente.

## 2026-12-03 — Gravação GraphQL C03 e início do C04

A Callable `mandatoIntegrations` ganhou uma gravação transacional de credenciais GraphQL com revisão, auditoria e ativação explícita do complemento. O parâmetro de exposição permanece desativado por padrão. A anotação de acompanhamento do C04 passou a distinguir repetição da mesma solicitação de conflito de autor ou conteúdo.

Passaram o build das Functions, a validação documental, três suítes direcionadas e 15 cenários C03 no Firestore emulado, incluindo os três fluxos na Callable registrada. Passou também o cenário de acompanhamento C04, com repetição, conflitos e verificação da anotação original. Os cenários usaram chaves sintéticas e SIOP simulado. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Revisão do acompanhamento C04

A lista devolve a revisão de cada registro interno. Edição, movimentação e alteração de acompanhamento passam pela conferência transacional quando o cliente envia a revisão esperada. O contrato legado segue disponível durante a transição, e notas conservam identidade própria.

Passaram o build das Functions, a validação documental e três cenários do acompanhamento no Firestore emulado. Os testes verificaram disputa entre edição e movimentação, acolhimento de registros legados, encerramento e retomada, bloqueio de revisão inválida e preservação do retrato financeiro. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Histórico de mudanças do acompanhamento C04

Mudanças de planejamento, etapa e estado do acompanhamento geram um evento na mesma transação, com revisão, autor, data e valores anteriores e posteriores. A Callable lista eventos por revisão, inclusive após encerramento, com autorização de gabinete e autoria. O histórico começa nas mudanças registradas por esta versão.

Passaram o build das Functions, a validação documental, as suítes direcionadas de dossiê e cache e cinco cenários de acompanhamento no Firestore emulado. A verificação cobriu atomicidade, concorrência, isolamento, paginação, bloqueio de acesso direto e preservação do retrato oficial. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Prévia interna do dossiê C04

`dossierTracking` oferece estado, notas e histórico sob a mesma autorização de acompanhamento. A autoria confirmada no cache permite leitura local. A ação mantém as prévias internas fora do fluxo de evidência oficial.

Passaram o build das Functions, a validação documental, as suítes direcionadas de dossiê, cache e auditoria, sete cenários C04 e 15 cenários de regressão C03 no Firestore emulado. Os cenários C04 verificaram escopo, paginação das prévias, ausência de chamada ao catálogo, encerramento e preservação da revisão da evidência oficial. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Revalidação transacional das gravações C04

As gravações do acompanhamento revalidam perfil, gabinete e identidade parlamentar na transação. A confirmação de autoria usa a identidade obtida na autorização inicial, cuja continuidade é conferida antes de salvar.

Passaram o build das Functions, a validação documental e nove cenários de acompanhamento no Firestore emulado. Os dois novos cenários cobrem mudanças de acesso entre autorização e gravação e a repetição de uma nota após revogação. Os registros sintéticos, o histórico e as notas conservaram seu estado nas negativas. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Recuperação de gravações do acompanhamento C04

Planejamento, etapa e estado do acompanhamento aceitam identificador de operação junto à revisão esperada. O recibo transacional confirma a revisão original nas repetições autorizadas e recusa uso divergente do identificador. A ativação também confere a existência da emenda materializada dentro da transação.

Passaram o build das Functions, a validação documental, as suítes de cache e dossiê e 12 cenários de acompanhamento no Firestore emulado. Os três novos cenários verificaram repetição concorrente, recuperação após alterações posteriores, recibos de operações sem mudança, conflitos, revogação e cancelamento do recibo após falha de gravação. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Autorização das páginas de acompanhamento C04

Notas e histórico revalidam a autorização e a identidade parlamentar na transação de cada página. A leitura de notas inclui o acompanhamento, a âncora e a consulta paginada na mesma transação.

Passaram o build das Functions, a validação documental e 14 cenários de acompanhamento no Firestore emulado. Os dois novos cenários verificaram a ordem de notas com horários iguais, inclusão posterior sem duplicação na continuação e negativas após revogação ou troca de identidade. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Listagem paginada do acompanhamento C04

`trackedPage` consulta até 20 acompanhamentos ativos por exercício com autoria materializada confirmada. Cada página revalida a autorização e lê os retratos das emendas selecionadas. A listagem legada continua disponível para a interface atual. O índice composto foi adicionado ao arquivo versionado e aguarda publicação.

Passaram o build das Functions, a validação documental, a suíte de cache e 16 cenários de acompanhamento no Firestore emulado. Os dois novos cenários verificaram duas páginas de 25 registros, filtros de escopo, registros legados, retrato ausente e negativas de acesso e cursor. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Totais por etapa do acompanhamento C04

`trackedSummary` devolve contagens das etapas internas de todos os acompanhamentos ativos do recorte autorizado. As agregações e a autorização usam a mesma transação de leitura. O índice que inclui etapa foi versionado e aguarda publicação.

Passaram o build das Functions, a validação documental e 18 cenários de acompanhamento no Firestore emulado. Os dois novos cenários conferiram os totais contra as duas páginas da lista, registros legados, encerramento, conjunto vazio e negativas de autorização. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Consulta privada de operações C04

`trackedOperation` consulta o resultado pelo identificador e pela emenda no recorte materializado autorizado. Recibos novos guardam um vínculo privado de titularidade. A resposta confirma revisão e horário ao operador original ou informa resultado desconhecido.

Passaram o build das Functions, a validação documental e 20 cenários de acompanhamento no Firestore emulado. Os dois novos cenários cobriram consulta após encerramento, privacidade entre operadores, recibos anteriores sem titularidade, dados inválidos, revogação e mudança da identidade. O lint direcionado terminou com dois avisos preexistentes em `amendments.ts`.

## 2026-12-03 — Resumo executivo C05

A busca materializada acrescenta o resumo financeiro do conjunto completo dos filtros do servidor. Totais completos, subtotais confirmados e contagens de cobertura são explícitos. O cálculo preserva centavos, ajustes e as etapas canônicas.

Passaram o build das Functions, a validação documental, quatro cenários unitários C05 e quatro cenários da integração administrativa de Emendas no Firestore emulado. Uma expectativa antiga de falha de fonte quando a autoria estava indisponível foi corrigida para verificar o exercício sem autoria confirmada e a ausência de uma falsa tentativa SIOP. O lint dos novos arquivos e da suíte administrativa terminou sem avisos.

## 2026-12-03 — Cinco faixas executivas C05

O resumo executivo classifica cada emenda em uma única faixa com precedência explícita. Conflitos registrados têm prioridade e preservam a indicação de pagamento positivo confirmado. As faixas de ausência de execução exigem zero confirmado.

Passaram o build das Functions, a validação documental, seis cenários unitários C05 e quatro cenários administrativos de Emendas no Firestore emulado. Os novos cenários verificaram exclusividade, soma das contagens, sobreposição, lacunas e conflitos da própria emenda. O lint direcionado terminou sem avisos.

## 2026-12-03 — Funil canônico e consulta executiva pelo assistente

O resumo C05 calcula taxas sobre as mesmas emendas confirmadas para cada par de indicadores. Base não positiva ou cobertura incompleta mantém a taxa indisponível. A consulta executiva do assistente usa o resumo materializado do gabinete e formata os resultados de forma determinística, incluindo o texto exportável.

Passaram o build das Functions, a validação documental, cinco arquivos de testes direcionados e o cenário executivo do assistente no Firestore emulado, com Auth simulado. O cenário conferiu taxa de 40%, modo público sem envelope, negativa após revogação e autoria alterada. Os testes locais cobriram populações incompatíveis, base zero, taxa acima de 100% e transição entre resumo e consulta comum. A integração real com envio de mensagens não foi executada. O lint dos novos módulos ficou sem avisos. A verificação ampliada apontou sete avisos em trechos preexistentes do assistente e de sua suíte.

## 2026-12-03 — Múltiplos exercícios no resumo da IA

O assistente aceita um ano, listas e intervalos de exercícios e consulta os anos materializados quando não há seleção. A resposta conserva os resultados anuais e calcula o consolidado a partir das contribuições confirmadas. Um ano ausente ou com falha de leitura mantém o consolidado parcial.

Passaram o build das Functions, a validação documental, cinco arquivos de testes direcionados e o cenário executivo ampliado em Firestore emulado com Auth simulado. O cenário verificou dois exercícios, taxa consolidada de 73,33%, seleção automática, ano ausente e falha isolada de um retrato. O lint dos módulos e testes direcionados terminou sem avisos. A leitura ampliada do arquivo de conversa apontou dois avisos preexistentes.

## 2026-12-03 — Respostas executivas paginadas no WhatsApp

A resposta de múltiplos exercícios agora apresenta até cinco detalhamentos anuais por mensagem. A continuação preserva o recorte resolvido e repete consolidado e limites. A exportação TXT conserva todos os exercícios.

Passaram o build das Functions, a validação documental, cinco arquivos de testes direcionados e a integração executiva em Firestore emulado. A verificação local usou uma resposta com 18 exercícios e mais de 4000 caracteres para conferir páginas completas e ausência de duplicações. A integração conferiu “mais” e cobertura parcial em duas páginas. O lint direcionado terminou sem avisos.

## 2026-12-03 — Comparativos nominais entre exercícios C05

O consolidado executivo acrescenta diferenças absolutas e percentuais entre os exercícios selecionados em ordem cronológica. O cálculo preserva centavos, queda e crescimento acima de 100%. Percentuais exigem base anterior positiva; lacunas, conflitos e limites de precisão têm motivos próprios. O texto da IA apresenta a variação nominal do pago, a posição dos retratos e os motivos de indisponibilidade.

Passaram o build das Functions, cinco arquivos de testes direcionados, a validação documental e a integração executiva no Firestore emulado com Auth simulado. A integração conferiu a diferença de -R$ 70,00 (-77,78%) entre dois exercícios, o cálculo de um par completo mesmo com outro ano ausente e a indisponibilidade após falha isolada do retrato. Os testes locais cobriram centavos, anos não consecutivos, bases zero e negativa, ajustes, conflito e precisão segura. O lint dos novos módulos e testes locais terminou sem avisos; a suíte emulada mantém dois avisos preexistentes de variáveis não usadas. Publicação e envio real por WhatsApp permanecem pendentes.

## 2026-12-03 — Subtotais territoriais por UF no C05

O resumo executivo acrescenta `territory` com subtotais das parcelas municipais já projetadas por UF, cobertura, contadores e contribuições por emenda. Os subtotais territoriais permanecem parciais e separados dos totais globais. O consolidado recompõe as contribuições dos exercícios selecionados.

Passaram o build das Functions, quatro arquivos de testes locais, a validação documental e dois cenários em Firestore emulado. O cenário da busca verificou o mesmo agregado em duas páginas de 21 emendas, filtro de pagas, tenant, autoria alterada e revogação. O cenário executivo da IA verificou subtotal por UF entre dois exercícios. Os cinco novos cenários locais usaram as projeções canônicas para conferir centavos, cópias, zero, ajustes, várias UFs, registros somente estaduais, falta de projeção, conflito geográfico, OB compartilhada e precisão segura. O lint dos módulos, do novo teste local e da suíte administrativa terminou sem avisos. A consulta textual territorial, o frontend e a publicação permanecem pendentes.

## 2026-12-03 — Consulta territorial por UF no assistente C05

O assistente aceita agrupamento por UF e seleção estadual por nome ou sigla, com um ou múltiplos exercícios. A resposta usa somente parcelas municipais conhecidas do agregado territorial, distingue indisponibilidade de zero e apresenta cobertura, conflitos, lacunas e posições anuais. Conversa paginada e TXT usam o mesmo recorte. Seleções territoriais inválidas ou filtros adicionais sem suporte recebem orientação determinística.

Passaram o build das Functions, sete arquivos de testes direcionados, a validação documental e a integração executiva ampliada em Firestore emulado, com Auth e provedores simulados. A integração executou o processamento real do job para resposta territorial, arquivo TXT com dois exercícios e orientação para múltiplas UFs, sem chamada ao modelo ou envio real. Também conferiu UF sem projeção, ano sem retrato, filtros rejeitados e acesso revogado. A paginação local cobriu 27 UFs e posições anuais sem duplicação e dentro do limite da mensagem. O lint dos módulos e testes locais diretamente alterados terminou sem avisos; a leitura ampliada do assistente, catálogo de conversa e suíte de integração manteve avisos preexistentes. Frontend, envio real, publicação e recortes territoriais adicionais permanecem pendentes.

## 2026-12-03 — Dimensões municipais, órgãos e benchmark vigente C05

O resumo executivo acrescenta parcelas por município qualificado e órgãos orçamentários por exercício. A atribuição usa decisões territoriais/financeiras canônicas e o vínculo explícito UO–órgão dos grafos SIOP de 2009–2026, consultados nesta data. As 18 respostas brutas, consultas, capturas e hashes estão no catálogo versionado; os testes conferem integridade e unicidade. O endpoint oficial foi consultado com SPARQL restrito por exercício; a ferramenta web não abriu a URL parametrizada, e a leitura HTTP pública direta retornou os catálogos. Não se realizou coleta financeira de tenants ou comparação real de posição parlamentar.

O benchmark vigente usa correspondência positiva, completa e unívoca com a Câmara, ranking com empates, médias em reais, cota exclusivamente RP6 e cenário identificado como simulação. Percentuais médios sem cotas dos pares ficam indisponíveis. Revogação e troca de identidade são revalidadas após a operação. A proveniência separa posição do CSV, composição da Câmara e retrato da cota.

Passaram o build das Functions, 12 arquivos de testes direcionados e as duas suítes completas de autorização/WhatsApp no Firestore emulado: 21 cenários, sem rede externa não simulada. O processamento do job foi exercitado com resposta municipal, resposta por órgão e TXT simulado de vários exercícios. O lint direcionado dos novos módulos e testes terminou sem avisos; a leitura do arquivo principal de Emendas apontou dois avisos preexistentes. Validação documental e verificação de espaços passaram. Frontend, publicação e homologação financeira/entrega real permanecem pendentes.

## 2026-12-03 — Núcleo legislativo C06: minutas e monitor temático

A Callable aditiva `mandatoLegislative` foi registrada com ativação desabilitada. Minutas têm versão imutável, revisão, recibo privado, auditoria sem texto, referência à pesquisa do próprio tenant e indicação explícita de documento interno sem protocolo. O serviço aplica grants C02 e exige governança pronta; papel de plataforma não contorna a política.

O monitor temático por chamada explícita reutiliza a pesquisa oficial e implementa lease, retomada, recibo, baseline independente por fonte, comparação de hashes confirmados e eventos internos deduplicados. Resultado parcial não elimina evidência nem confirma ausência; resposta de proprietário antigo não sobrescreve uma retomada. Capturas brutas e hashes pertencem à execução e só são persistidos na publicação autorizada. O limite por resposta é de 2 MiB e o limite bruto da execução é de 3 MiB.

Passaram build, validação documental, verificação de espaços e lint dos novos módulos/teste. A execução final no Firestore emulado passou 11 cenários nas suítes C06 e pesquisa legada, com fontes simuladas e bloqueio de rede não simulada. Foram conferidos concorrência, versões, referências e tenant, grants, paginação, baseline, parcial, A→B→A, cap de fonte, revogação, configuração alterada, fencing e retenção de captura bruta. A primeira tentativa de paginação de eventos encontrou limitação de scan descendente por chave primária do emulador; a implementação usa sequência indexada e âncora de documento e a suíte completa passou após essa correção. O lint da pesquisa legada mantém dois avisos preexistentes de variáveis extraídas não usadas.

Agendamento automático, ampliação da produção oficial por autoria/relatoria/comissão/fase, ativação, frontend e homologação real permanecem pendentes. Nenhum protocolo, mensagem, deploy, commit ou push foi realizado.

## 2026-12-03 — Agendamento e produção oficial do C06

O C06 recebeu agendador de agendas vencidas, fila persistente e processador com recibos, retomada, até três falhas efetivas e vínculo fixado ao tenant. Consultas oficiais usam identidade do gabinete, parâmetros conferidos nas especificações públicas da Câmara e do Senado, cache privado e última posição preservada. Relatoria da Câmara permanece explicitamente indisponível no conector; não se substitui essa consulta por autoria ou pesquisa temática.

Passaram build, lint dos módulos novos e 17 cenários emulados de C06/pesquisa legada. A suíte unitária do conector também passou, verificando os parâmetros documentados, ano, cópias e vínculo de relatoria. Os cenários emulados cobriram concorrência do agendador, retomada de job concluído, limite de tentativas, falha parcial por fonte, revogação e transferência de gabinete, identidade alterada durante leitura, cache autorizado e detalhe ausente. As especificações oficiais foram consultadas por HTTP público; a URL YAML inicialmente tentada não estava disponível e os endereços JSON publicados pelo Swagger forneceram os schemas. Não houve coleta real de produção de parlamentares, execução de agenda em nuvem, publicação ou envio de mensagem. O gate C06 permanece desativado.

## 2026-12-03 — Diretório e recepção C07

Implementados diretório com filtros/janelas, edição revisada de liderança existente, contatos restritos, notas imutáveis, recibos privados e atendimento mínimo de recepção. Fonte/tenant/raiz não são criados ou transferidos pelo serviço. Cargo/partido/localidade são declarações internas, sem alegação de exercício oficial. Perfil complementar preserva vínculo da origem e bloqueia acesso após reatribuição de raiz até revisão explícita.

Build e lint direcionado passaram; quatro cenários emulados verificaram concorrência, revisão, isolamento, grants, recepção sem PII, paginação após janela vazia e recusa de reatribuição/elevação. A ampliação final também conferiu leitura de contato autorizada e bloqueio do perfil/nota/recibo após mudança de raiz. Migração, ativação, frontend e homologação continuam pendentes.

## 2026-12-03 — Eventos, consentimentos, acervo e avisos C08

Implementados eventos revisados, convites opacos, cadastro público autodeclarado, escolhas explícitas por finalidade, retirada/revogação por capacidade e check-in interno único. O adaptador exige App Check; a chave de assinatura segue o contrato protegido do ambiente, sem cadastrá-la ou imprimi-la. Rotação não retorna token reconstruído inválido como sucesso, e recibos comuns dispensam leitura da chave. Há limite de 5.000 inscrições cumulativas por evento.

Acervo reserva upload e grava objeto imutável, relê autorização/consentimentos na publicação e emite link temporário por geração. Testes simulam Storage, incluindo revogação entre upload/publicação e entre assinatura/retorno. Órfãos privados não são publicados; retenção/limpeza e assinatura IAM real precisam de homologação. Busca facial permanece indisponível.

Preparação de avisos operacionais guarda referências privadas, elegibilidade e estados. O processador interno verifica consentimento, versão, prova atual de contato, emissor, tenant, raiz, revisão e cancelamento. Transportes simulados cobriram aceite único, incerteza sem reenvio, revogação, mudança de contato, concorrência e lease vencido. Não há trigger ou transporte real configurado, nem prova de titularidade produzida pelo cadastro público. Pesquisas e comunicação livre não foram implementadas.

## 2026-12-03 — Resumos factuais e relatórios C09; regressão conjunta

Implementados briefing factual/territorial, perguntas de conferência, referências por exercício e relatórios imutáveis privados TXT/JSON. O leitor executivo preserva escopo/hash/posição das fontes, reutilizando os cálculos C05. Eventos entram por contagens mínimas; produção oficial usa somente o cache exato C06. Nenhuma coleta externa ou chamada a modelo é disparada pelo relatório. Permissões por seção, identidade do gabinete e escopo territorial são revalidados ao publicar e exportar.

Cinco cenários C09 passaram, incluindo leitor canônico real no emulador com exercício ausente, referências, filtros, exportação/hashes, repetição concorrente e revogação durante coleta. A regressão conjunta de C06–C09, pesquisa legada, autorização de emendas e WhatsApp passou 57 cenários. As regras reais emuladas passaram outros sete cenários, incluindo acesso direto negado nas novas árvores para cliente anônimo e administrador de plataforma. Após ampliar limites/concorrência e reatribuição de raiz, passaram os 13 cenários das suítes C07, eventos e avisos, com dois casos adicionais em relação à regressão conjunta. Todas essas execuções bloquearam rede externa não simulada.

Passaram também o build das Functions, 11 arquivos de testes unitários direcionados, lint dos módulos/testes diretamente alterados, `check:docs` e `git diff --check`. Os 39 índices versionados não têm definições duplicadas. A descoberta de fonte oficial do C06 foi leitura pública; nenhuma validação local comprova App Check do navegador, assinatura IAM, transporte, coleta de dados reais ou implantação. Flags permanecem desativadas. Não houve alteração de tela, mensagem real, deploy, commit ou push nesta continuação. Modelos generativos específicos, relatórios longos/PDF, fontes/capacidades ainda pendentes nos contratos e aprovação visual não foram marcados como concluídos.

A conferência ampliada de `functions/src/index.ts` terminou sem erros e manteve dez avisos de spreads em trechos fora dos novos adaptadores. A última revisão dos avisos também separou elegibilidade do cadastro de evento alterado/inativo e transporte ausente; a suíte final de avisos passou quatro cenários.

O build final e os nove cenários de acervo/C09 passaram após a revisão de isolamento do bucket e unicidade semântica da consulta legislativa. O caso de bucket de outro ambiente exercitou o adaptador padrão e recusou a operação antes de qualquer acesso externo; os demais cenários de Storage continuaram simulados. Lint desses módulos/testes, links documentais e verificação de espaços também passaram.

## 2026-12-03 — Exportação PDF factual C09

O backend C09 acrescentou `format:pdf` ao mesmo relatório imutável e recorte dos formatos TXT/JSON. O renderizador não coleta fontes nem recalcula valores. Devolve arquivo, páginas, hash e referência ao conteúdo salvo; relê autorização por seção, identidade e escopo após gerar os bytes. Limites explícitos recusam tamanho/paginação excessivos e caracteres sem suporte, sem entregar relatório cortado ou trocar texto por interrogações.

As Functions receberam versões fixas de `pdf-lib`/`@pdf-lib/fontkit` e o asset Inter já usado no repositório, preservando fonte, licença e proveniência/hash. A tentativa de instalação offline em cache temporário não encontrou metadados; a instalação pública pelo registro npm concluiu sem executar scripts. O build e a árvore local de dependências passaram. Nenhuma configuração ou credencial externa foi alterada.

Os três cenários unitários passaram com preservação de acentos, valores com sinal, lacunas, referências, paginação sem perda e limites. Os seis cenários emulados C09 passaram com bloqueio de rede externa, incluindo exportação PDF real e revogação durante renderização impedindo devolver os bytes. Lint direcionado, links documentais e espaços passaram.

A amostra visual sintética de três páginas foi rasterizada e todas as páginas conferidas. A primeira versão extraía texto correto, mas o subset da fonte variável perdia glifos na imagem. A fonte integral corrigiu a renderização; o teste protege o programa da fonte incorporada. O Poppler empacotado não executou por incompatibilidade GLIBC; o Poppler de sistema renderizou a versão corrigida sem defeitos visuais observados. Os artefatos de revisão ficam em `tmp/pdfs/`, ignorado pelo Git, sem dados reais.

Esta entrega conclui a exportação PDF local limitada. Não conclui o projeto inteiro: modelos generativos específicos, fontes/capacidades pendentes nos contratos, relatórios longos assíncronos, ativação/migração, homologação e avanço aprovado de frontend permanecem distintos. Não houve deploy, commit, push ou envio real.

## 2026-12-03 — Exportações assíncronas C09

Adicionados fila privada, Callable de criação/inspeção/cancelamento/download, trigger com lease/backoff e recuperação periódica. O job fixa operador, tenant, relatório e hash de origem. Retomada após upload reutiliza a geração imutável; publicação e download revalidam a fonte e as permissões, sem gravar URL assinada. A validade de 24 horas não equivale a exclusão física; retenção/lifecycle e órfãos privados seguem como pré-requisito operacional. O modo PDF background tem limites maiores, sem ampliar a memória ou o recorte do relatório salvo.

Passaram build e os 22 cenários emulados de fila, relatórios, acervo e regras privadas, com IA/Storage simulados e rede externa bloqueada. Os quatro testes do PDF passaram, incluindo documento com mais de 80 páginas e marcador final íntegro. Nenhum worker, scheduler, bucket ou assinatura IAM foi exercitado em nuvem. Contrato e limites em C09; gate permanece desativado.

## 2026-12-03 — Visitas, demandas e referências C07

Adicionados registros administrativos versionados, vínculos manuais com evento/emenda, desvinculação e histórico. A revisão é compartilhada com o perfil da liderança. Referências exigem grant do módulo e fonte/raiz atuais, sem ampliar acesso ou alterar check-in, emenda e financeiro. Destino movido/indisponível não expõe detalhes ou vira confirmação de ausência. Auditoria não copia o texto reservado; recepção continua sem esses registros.

Passaram build, lint e os dez cenários conjuntos de diretório/recepção e relações, incluindo paginação, resolução de demanda, versões, repetição concorrente, tenant/raiz, autoria/identidade, grants e inexistência de efeitos nos módulos de origem. Campos e projeções estão no C07. Nenhuma tela ou ativação integra essa entrega.

## 2026-12-03 — Coach C09 com contexto mínimo e múltiplos exercícios

Adicionada Callable de geração/inspeção com lease, recibo por operador, rate limit e revalidação do contexto antes/depois da inferência. Reutiliza a integração Workers AI existente. O modelo recebe somente foco, exercícios e IDs/tipos de candidatos; não recebe valores, nomes, notas, contatos ou registros brutos. A resposta deve selecionar IDs conhecidos/distintos, e o servidor monta as perguntas/citações. Saída livre/inventada é recusada. Sem contexto confirmado não chama modelo; mudança dos fatos invalida a análise.

Passaram os cenários C09/Coach com modelo simulado: insucesso explícito de JSON/texto/ID inválido, dados mínimos, exercícios materializados/ausentes pelo leitor canônico, cache de operação, limites, revogação/identidade, posse da execução e bloqueio de inferência após troca de tenant. Não houve chamada ou cobrança real de modelo. Geração livre de narrativa/discurso continua fora deste Coach; fonte e comportamento canônico permanecem no C09.

## 2026-12-03 — Perfil próprio C02 e regressão final da rodada

`mandatoSelf` edita somente nome de exibição e preferências em coleção privada separada. Preserva `users.name`, role, scopes, revisão de autorização e Firebase Auth, inclusive diante de nomes escolhidos pelo usuário. Recibos/revisão são próprios e não transferem dados após troca de tenant. Complemento com vínculo ou preferência corrompido falha explicitamente. A adoção visual não foi iniciada; flag self permanece desativada.

A regressão final passou 45 cenários emulados de exportações/relatórios, Coach, lideranças/relações, perfil próprio, acervo e acesso direto, sempre com rede externa não simulada bloqueada. Passaram build das Functions, quatro testes unitários de PDF, lint direcionado, documentação e verificação de espaços. Os 41 índices versionados não têm duplicatas. A leitura ampliada de `index.ts` mantém avisos de spreads fora dos novos adaptadores, sem erros. Os nomes/dados das fixtures novas são sintéticos.

O backend avançou em quatro capacidades locais nesta rodada. O projeto inteiro não foi marcado como concluído: QR/captação do assessor, pesquisas/transportes, narrativas/fontes adicionais, migração/ativação, IAM/lifecycle e homologação, além do avanço aprovado de frontend, continuam conforme os contratos. Nenhuma tela, implantação, credencial, commit, push ou mensagem real foi alterada/executada.

## 2026-12-04 — Captação C07, pesquisas C08 e regressão conjunta

Implementados `mandatoIntake` e `mandatoEventSurveys`, com Callables aditivas sob os gates C07/C08 desativados, App Check no adaptador e coleções privadas. Captação resolve tenant/emissor/raiz no servidor, recebe atendimento autodeclarado, mantém consentimentos/recibos/cotas e permite retirada/revogação de canal sem feature/chave. Usa chave independente `MANDATO_INTAKE_TOKEN_KEY` pela origem protegida existente, sem gerar ou cadastrar valor real.

Pesquisa usa template operacional fixo com três notas, consentimento próprio e uma resposta por inscrição, sem alterar presença/canais. Estatística é suprimida abaixo de cinco respostas vigentes; retirada limpa respostas correntes e ajusta histogramas. Configuração/recibos e inscrições são vinculados à raiz do evento: reassociação externa bloqueia dados antigos, inclusive para administrador; capacidade negativa continua disponível. Não há transporte/distribuição real nem anonimização prometida.

O comando padrão `npm run test:integration` passou a descobrir todas as suítes `*.integration.cjs`, preservando os nove testes legados. Governança usa projeto/porta demo próprios e reset local entre arquivos para isolar catálogos/migrações globais. Guard recusa qualquer outro destino de limpeza. `test:unit` usa bloqueio de rede externa, concorrência limitada e timeout por arquivo; o limite final de cinco minutos acomoda os testes que mantêm throttling de fonte, sem alterar a lógica de produção.

Evidências locais:

- `npm run test:integration`: 265 cenários aprovados, zero falhas/omissões, em 29 arquivos e dois projetos demo; log `/tmp/mandato-complete-integration.log`. Inclui sete cenários de captação e a versão de nove cenários da pesquisa.
- Validação final de pesquisa/regras: 13/13 aprovados, incluindo os 11 cenários atuais da pesquisa, limite diário e reassociação de raiz para líder/administrador; log `/tmp/c08-surveys-scope-final.log`.
- `npm run test:unit` com rede externa bloqueada: 929/929 aprovados, zero falhas/omissões; log `/tmp/mandato-complete-unit-guarded.log`. Essa execução passou com timeout de dois minutos, antes de ampliar somente esse limite para cinco minutos no roteiro final. Inclui PDF real, chave protegida e guards do inventário/reset.
- `npm run check:build`: compilação de frontend e Functions aprovada com a fixture pública exclusiva de compilação; log `/tmp/mandato-fixture-build.log`. `npm run check:deploy` direto recusou a ausência de `VITE_FIREBASE_CONFIG`, conforme o contrato de configuração. A fixture não prova ambiente remoto nem deve ser usada para publicar.
- Build final das Functions aprovado; lint direcionado sem avisos nos novos módulos/testes. Lint global sem erros, com 62 avisos em outros arquivos; documentação e `git diff --check` aprovados.

Somente fixtures sintéticas em Firestore emulado e provedores simulados; rede externa proibida nos testes. Sem deploy, ativação, migração remota, alteração de credenciais reais, envio de mensagem, commit ou push. Frontend não avançou. App Check/Callable/QR visual, homologação, IAM/retenção, transporte/verificação de contato e demais capacidades não implementadas da matriz continuam pendentes; não representa conclusão dos 31 RFs.


## 2026-12-04 — prévias C06 a C09 e avanço contínuo

As superfícies dos contratos disponíveis foram implementadas em React/Vite com fixtures. A autorização de avanço contínuo foi registrada no AGENTS.md e na passagem local, sem ativação de backend ou aceite visual individual presumido.

- E2E sintético: 37 cenários C06–C09 passaram, cobrindo desktop/celular, dois temas, minutas/revisões/recibos, lideranças/recepção, eventos/consentimentos/acervo/avisos e resumos/Coach/exportações.
- Regressão: 11 cenários de navegação e 20 de produção legislativa passaram.
- Fronteira/fixtures: quatro testes passaram; não substituem a autorização dos handlers.
- Eventos: cinco testes do handler com Firestore emulado passaram, incluindo publicRegistrationEnabled em getEvent/listEvents e ausência desse campo em getPublicEvent. Rede externa bloqueada.
- TypeScript e oxlint focados, build de Functions, build frontend e links documentais passaram. O frontend mantém aviso de chunks maiores que 500 KB.

Fontes, identidades e contatos de teste são sintéticos. Não houve chamada real a modelo, envio por canal, assinatura IAM/Storage, integração App Check de navegador, deploy, commit ou push. Limitações de cada RF permanecem nos contratos canônicos.

## 2026-12-04 — Backend C02 v2, preparação de migração e compatibilidade v1

Implementados `mandato-policy-v2.ts`, `mandato-team-v2.ts` e `mandato-migration-v2.ts`. A Callable `mandatoTeam` aceita envelope v2 sob `MANDATO_TEAM_V2_ENABLED:false`, com App Check no adaptador. Inclui catálogo/listas, criação/edição/arquivo de perfil, membros, atribuição, recibo e projeção de navegação. Nomes ativos têm reserva transacional por gabinete; revisões, contagens, geração e auditoria são atômicas. Delegação confere diferenças de atribuição e o perfil atual/resultante. Sistema/perfil próprio são protegidos. Último gestor considera também outro gestor real ativo, sem confiar somente em contador alto. Cursor usa chave protegida independente, com ator/filtro/gabinete/ação/geração vinculados.

A preparação interna cria plano privado completo de até 200 membros v1 reconciliados, com perfis de sistema preservados, atribuições explícitas, revisões e hashes. Não modifica `users`, guard v1, Auth, regras ou habilitação. Não existe aplicação automática/remota da migração. `governanceTenantId` impede transportar atribuições apenas trocando tenant. Novos consumidores operacionais ainda exigem convergência; por isso o adaptador implantável anuncia somente `office.team`. As prévias continuam com fixtures, sem adapter Firebase v2 conectado.

O ADR 020 foi corrigido para referenciar a regra vigente de avanço das telas no AGENTS, eliminando sua exigência duplicada de aprovação por etapa. Continua proposto, sem aceite ou ativação presumidos. Esquemas/limites, preparação e implantação foram registrados no contrato C02 v2 e nos documentos canônicos. Índices: 43 sem duplicação, versionados e não publicados. Regras existentes de negação recursiva cobrem todas as novas árvores; os testes de SDK verificam perfis, nomes, recibos e planos.

Verificações executadas:

- Build final Functions aprovado, antes da execução sincronizada dos roteiros.
- `node scripts/test-unit.mjs`: 940/940 testes aprovados, sem falhas/omissões, com rede externa bloqueada; `/tmp/c02-v2-full-unit-final.log`.
- `node scripts/integration-suite.mjs`: 289/289 cenários aprovados em 31 arquivos e dois projetos demo emulados, sem falhas/omissões; `/tmp/c02-v2-full-integration-final.log`. Inclui 15 cenários de equipe v2, sete de preparação e regressão dos serviços/regras v1. Esses são os mesmos roteiros dos comandos npm após o build.
- Testes diretos de fixture frontend v2: 6/6; credenciais protegidas: 13/13. Não são homologação real.
- Lint direcionado dos novos módulos/testes limpo. Lint global sem erros, com 62 avisos em outros arquivos; documentação e `git diff --check` aprovados.

Uma execução ampla anterior pegou um teste de plano corrompido adicionado após a compilação e falhou por código/teste dessincronizados; foi descartada como evidência final. Código e testes foram estabilizados, recompilados e a regressão final acima passou, incluindo a recusa do plano corrompido.

Sem deploy, ativação, aplicação remota de migração, criação de credencial real, envio, commit ou push. Callable/App Check reais, adapter frontend, convergência de outros consumidores e aplicação revisada do plano continuam etapas operacionais separadas, não comprovadas pelo emulador.

## 2026-12-04 — Consumidores operacionais C02 v2 e barreiras legadas

`mandato-authorization.ts` resolve v1/v2 a partir dos documentos persistidos, sem fallback entre versões e com contexto de servidor. C03, C04/C05, perfil próprio e C06–C09 reutilizam a fronteira, preservando envelopes funcionais e conferências de tenant, raiz, identidade, recibo e publicação. Alteração da definição de perfil revoga acesso sem depender da revisão do membro. Emendas separa consulta de acompanhamento, revalida autoridade/identidade antes de entregar consultas e mantém ações legadas sem equivalência negadas em v2. Navegação cruza consumidores disponíveis e gates do servidor.

Entradas autenticadas adaptadas, cadastro/conclusão pública e clique de grupos legados recusam gabinete v2. Escritas públicas conferem o guard na transação; o teste do link verifica v1 e corte após mudança de versão. Regras Firestore fecham coleções operacionais legadas para contas v2 ou membro v1 em gabinete v2, preservando bootstrap próprio. WhatsApp cruza módulos vinculados com grants atuais de Emendas/configuração própria; propostas eleitorais e agenda não ganham equivalência implícita. E-mail legado é cancelado por política v2; falha de leitura antes de enviar adia o job, sem tratar infraestrutura como revogação.

Validação com código/testes congelados após a última barreira pública:

- Build Functions aprovado.
- `node scripts/test-unit.mjs`: 940/940, sem falhas/omissões; `/tmp/mandato-operational-v2-unit-final-2.log`.
- `node scripts/integration-suite.mjs`: 307/307, 32 arquivos em dois projetos demo, sem falhas/omissões; `/tmp/mandato-operational-v2-integration-final-2.log`. Inclui 18 cenários operacionais v2, regressão v1 e regras reais do SDK no emulador.
- Lint global sem erros, com 62 avisos; novos módulo/teste sem avisos. Documentação e `git diff --check` aprovados.

A primeira regressão identificou fixtures de banco sem operações transacionais e injeções de falha que atingiam a nova leitura antes do commit pretendido. As fixtures passaram a representar referências/getAll/transações; injeções de falha de escrita ignoram transações somente de leitura, preservando as assertivas de segurança e incerteza de Auth. Os roteiros finais acima passaram após essas correções.

Convergência ainda parcial: integrações por token e tarefas antigas sem operador C02 permanecem no inventário de corte. Não há ciclo de identidade v2 completo, aplicação de plano, ativação ou homologação remota. Flags e guard remotos não foram alterados; não houve fonte/modelo/transporte real, deploy, commit ou push. Contrato disponível não significa backend implantado ou frontend integrado.

## 2026-12-04 — Encerramento local antes da homologação remota

Implementados os serviços de primeiro gestor, convites/aceite/estado de membros v2 e corte/rollback paginado. Adaptadores Callable de plataforma, ativação, onboarding e membros são executáveis sob gates desligados, com App Check e chaves independentes da origem protegida. O fluxo local completo usa conta já autenticada com e-mail verificado; não cria/apaga Auth nem reassocia conta existente. `onboardingOnly` e regras impedem acesso operacional antes da conclusão.

Aplicação do plano foi ensaiada com guard fechado durante todas as páginas, inventário/hashes/revisões conferidos, retomada concorrente e conferência final. Rollback local preserva histórico e exige hashes originais, inclusive de backup/guard, recusando alterações externas e uso operacional posterior. O executor recusa ambiente remoto. Limites e manutenção pré-corte constam no contrato C02; nenhum plano real foi aplicado.

Provisionamento/isolamento legados passam a consultar guard nas transações. Escritores globais ambíguos de finanças/música ficam bloqueados na coexistência com v2; Instagram verifica cada conexão. C07 ganha cadastro de liderança sem Auth, derivando raiz/gabinete e conciliando UUID. C04 ganha ações atuais de leitura individual/em lote de alertas, sem expor configuração, alterar fonte ou mudar leitura de outro membro; grants são revalidados no commit de cada página. As APIs legadas de marcação conservam sua restrição em v2.

Validação final com código/testes estabilizados:

- `npm run check:build`: frontend e Functions aprovados com configuração pública de compilação; `/tmp/mandato-completion-check-build.log`. Aviso existente de chunk PDF grande não impediu compilação. Não usou credencial real.
- `node scripts/test-unit.mjs`: **940/940**, sem falhas/omissões; `/tmp/mandato-completion-unit.log`.
- `node scripts/integration-suite.mjs`: **338/338**, em **36 arquivos** e dois projetos demo emulados, sem falhas/omissões; `/tmp/mandato-completion-integration.log`. Novas suítes cobrem membros, primeiro gestor/onboarding, aplicação/rollback e fechamento funcional; SDK privado inclui tokens/recibos/backups.
- Lint global sem erros, com 62 avisos existentes; novos módulos/testes sem avisos. Documentação e `git diff --check` aprovados.

A rodada direcionada inicial aprovou 26 cenários; a regressão final também inclui as proteções adicionais de corrupção do backup/guard e cadastro/marcadores atuais. Todos os roteiros de teste usaram bloqueio de rede externa; Auth e provedores são fixtures/ports, sem identidade remota, fonte oficial/modelo real, transporte real ou assinatura IAM de Storage.

A preparação local do escopo contratado está encerrada no [dossiê do backend](specs/mandato-prime-backend-readiness.md). A homologação/ativação exige manutenção, inventário real, adoção do ADR, configuração protegida, publicação de versões/regras/índices e provas com provedores reais. Recursos expressamente excluídos dos contratos não foram declarados completos. Não houve deploy, migração remota, ativação de gates, gravação de chaves reais, commit, push ou início de homologação remota.

## 2026-12-04 — Configuração declarativa de App Check para Equipe

Fechado o caminho `vars.FIREBASE_APP_CHECK_SITE_KEY` do GitHub Environment → preflight → `GITHUB_ENV/VITE_APP_CHECK_SITE_KEY` → build Vite. A preparação e o build recusam configuração ausente/inválida antes de publicação. A chave pública informada no ambiente local também é encaminhada por launcher/Compose; omissão continua permitida somente para o fluxo de desenvolvimento que usa Functions emuladas, sem afirmar atestação remota. O build de validação usa marcador público sintético separado do deploy. `mandatoTeam` mantém App Check obrigatório e os gates C02 não foram alterados.

Verificações desta correção:

- **64/64** testes direcionados de preflight/targets, Firebase config, App Check e Compose, com bloqueio de rede externa; `/tmp/app-check-config-tests.log`.
- `npm run check:build` aprovado para frontend e Functions, com configuração pública sintética; `/tmp/app-check-build.log`. Aviso existente de chunk grande permanece.
- Build Vite sem chave pública rejeitado com erro de `VITE_APP_CHECK_SITE_KEY`; o bundle positivo contém o marcador sintético esperado. Não houve emissão de token ou chamada ao provedor.
- Lint dos arquivos de configuração/testes alterados sem avisos; documentação e `git diff --check` aprovados.

A primeira execução dos testes/subprocessos sob a sandbox retornou somente falha agregada/saída vazia. As verificações com subprocessos foram repetidas fora dessa restrição, usando fixtures locais, e passaram; essas execuções finais são a evidência acima. Não houve validação de E2E com Auth/App Check reais.

O [roteiro de ambiente para o frontend](specs/mandato-prime-backend-readiness.md#e2e-autenticado-de-equipe-em-homologação) separa o que existe no código do que precisa ser comprovado em HML. Permanecem não verificados nesta execução: registro/domínios e par de chaves App Check, cadastro da variável pública no Environment, versão/gate/key backend implantados e gabinete sintético com duas contas Auth e grants distintos. Cadastro/deploy/provisionamento remoto exigem execução autorizada posterior. Nenhuma leitura ou alteração do estado remoto, conta, gate, provedor ou Environment foi executada; sem CodeAgentSwarm, commit ou push.

## 2026-12-04 — Verificação local de cadastro/login, onboarding e revogação temporária

Seguindo a prioridade de homologar por último, foi fechada uma lacuna de integração local: o fluxo anterior usava identidade Auth simulada. `mandato-auth-lifecycle.integration.cjs` agora usa SDK cliente/Admin e o serviço Firebase Auth emulado em loopback, o núcleo de sessão do frontend e os handlers reais de acesso/ativação/onboarding/C02. Antes de inicializar serviços, exige projeto demo e os endereços exatos de Auth/Firestore; o preload bloqueia rede externa.

O caso prova cadastro sem acesso operacional, aceite negado antes da verificação do e-mail, onboarding, entrada do gestor sem obrigar convite de assessor, corte local v2, logout/login, aceite e consulta de assessor restrito. A verificação de e-mail é controlada no Auth emulado, sem entrega real. Revogação modifica exclusivamente o perfil temporário do assessor: o documento/revisão do membro, o token/sessão Auth e o perfil de sistema do gestor são preservados; a geração muda e a próxima consulta de Equipe é negada.

O grupo principal do runner passa a iniciar Auth 9099 junto do Firestore 8180; governança conserva o projeto/Firestore isolado. A nova suíte é descoberta por `test:integration`; não é um roteiro remoto nem usa o Auth HML do fluxo de desenvolvimento Compose. O identificador/nome do job de CI foi preservado, para não exigir remapeamento de checks existentes.

Validações executadas:

- Build Functions aprovado; `/tmp/local-auth-lifecycle-build.log`.
- Ensaio direcionado aprovado com Auth/Firestore emulados; `/tmp/local-auth-lifecycle-target.log`.
- Descoberta e bloqueios de limpeza: 2/2 testes; `/tmp/local-auth-lifecycle-discovery.log`.
- Regressão completa: **339/339 cenários**, **37 arquivos**, dois projetos demo; sem falhas/omissões; `/tmp/local-auth-lifecycle-full-integration.log`.
- Lint direcionado dos arquivos alterados sem avisos; documentação e `git diff --check` aprovados.

Essa evidência não executa tela de navegador, transporte HTTP Callable, App Check ou Auth remoto. O roteiro autenticado e os pré-requisitos existentes permanecem para a última etapa do fluxo de demonstração. Não houve provisão remota, mudança de gates, deploy, commit, push ou envio de mensagem a outro chat. A produção não foi alterada; as telas e seus testes visuais continuam de responsabilidade da frente frontend.

## 2026-12-06 — Plataforma Mandato C10: planos, implantação e faturamento

Contrato [C10 v1.1.0](specs/mandato-prime-platform-billing-contract.md) e [ADR 024](adr/ADR-024-planos-implantacao-faturamento-mandato.md). Implementação local completa do servidor: catálogo/versionamento, teto transacional C02, implantação/ativação sem aceite obrigatório, primeiro administrador verificado, troca de plano/prévia, reajuste selecionado no segundo vencimento elegível, cobrança mensal explícita, pagamentos/estornos imutáveis e cancelamento preservando competência corrente/histórico. Sem gateway, envio automático de convite ou agendador financeiro.

Verificações executadas:

- `npm --prefix functions run build`: aprovado.
- `node scripts/test-unit.mjs`, com preload de bloqueio de rede: 948/948 testes.
- `node scripts/integration-suite.mjs`: rodada final 353/353 casos em 38 arquivos, somente emuladores loopback e projetos demo; nenhum skip/falha. Inclui 14 cenários C10 e privacidade de suas coleções.
- `npm run lint`: sem erros; 65 avisos no checkout compartilhado. Oxlint focado nos módulos/testes alterados: sem avisos.
- `npm run check:docs` e `git diff --check`: aprovados.

Uma rodada intermediária detectou interferência do fixture de regras, que criava acordo incompleto na coleção listada. O teste de privacidade foi isolado em subcaminho privado; a listagem mantém rejeição de dados inconsistentes. A rodada completa final passou após a correção. Testes chamam serviços com identidades sintéticas e catálogo simulado; não comprovam transporte remoto, App Check real ou aceite visual. Nenhum deploy, publicação, commit, push, gate, concessão real de acesso ou alteração de dados remotos foi executado.

## 2026-12-06 — Destinatário recuperável da implantação C10

C10 v1.3 / ADR 025: `check:build` concluiu compilação frontend/Functions; `check:docs` passou. Suíte `mandato-platform-billing.integration.cjs` passou com 15 testes em Firestore demo `demo-campanha-bb`/8180 e bloqueio de rede externa. O novo cenário cobre endereço cifrado sem texto puro no acordo, recuperação em detalhes, reemissão após ativação sem aceite, rejeição de envelope de outro gabinete e compatibilidade com ausência de cifra. Não constitui teste de entrega de e-mail, deploy ou validação de dados remotos. A primeira execução do cenário adicional falhou ao consultar a listagem global contaminada por cadastro incompatível intencional de outro cenário; removida a consulta global desse cenário, suíte reexecutada completa com sucesso.

## 2026-12-06 — Senha e login na página de convite

C10 v1.4 / ADR 026: `check:build` passou com configuração sintética. `check:docs` e `tests/mandato-invitation-flow.test.mjs` passaram (seleção C10/C02, interrupção em falha e convite inválido). `mandato-auth-lifecycle.integration.cjs` passou nos emuladores demo Auth/Firestore: dois cenários, incluindo cadastro pelo SDK cliente, senha existente preservada, login inválido/válido, ausência de perfil antes do aceite, verificação por código do emulador e aceite C10 com acesso C01. Uma primeira execução do cenário novo usava UUID na identidade parlamentar; corrigido para o formato numérico contratual e suíte reexecutada com sucesso. Sem envio de e-mail real, navegação de navegador ou homologação remota declarados.

## 2026-12-06 — E-mail preenchido pelo convite C10

C10 v1.5 / ADR 027: `check:docs` passou. Os 15 testes de `mandato-platform-billing.integration.cjs` passaram em Firestore demo local. O cenário do destinatário verifica inspeção do token válido com e-mail recuperado, token aleatório sem destinatário, token anterior revogado sem destinatário e decifragem vinculada ao gabinete. Não houve envio de e-mail ou migração de dados remotos nesta verificação. O endereço não integra a URL; o frontend C10 usa o valor retornado em campo somente leitura, bloqueando o envio enquanto consulta ou sem endereço recuperável.

## 2026-12-06 — Endereço codificado no link C10

C10 v1.6 / ADR 028: `check:build`, `check:docs` e `tests/mandato-invitation-flow.test.mjs` passaram. Teste de URL confirma codificação/decodificação de + e @, com parâmetros somente no fragmento. Os 15 testes C10 passaram em Firestore demo local; o cenário adicional confirma recuperação pelo endereço do link com HMAC correspondente mesmo sem envelope, e rejeição de endereço adulterado. Nenhum convite real foi reemitido e nenhum e-mail foi enviado nessa validação. Ambiente remoto não foi publicado.

## 2026-12-06 — 401 na inspeção local de convite

ADR 029: reproduzido `mandatoDeploymentActivation.inspect` no endpoint local 5011 com token sintético, sem Auth/App Check: antes da correção retornava HTTP 401 genérico `Unauthenticated` antes do handler. Após reconstrução do Compose, mesma inspeção retornou HTTP 200 com estado unavailable para o token inexistente; aceite sem login retornou HTTP 401 com reason AUTH_REQUIRED do handler. Nenhum convite real foi aceito ou alterado. Compilação das Functions, teste `mandato-activation-app-check.test.cjs`, `check:docs` e verificação de whitespace passaram. O teste exige a combinação exata de flags do emulador HML para dispensar App Check; projeto remoto, produção, variáveis ausentes ou valores diferentes mantêm enforcement. Não houve deploy remoto.

## 2026-12-06 — Ativação automática e retomada no login

C10 v1.7 / ADR 030: frontend compilou e Functions passaram na compilação TypeScript após correção dos tipos do serviço de retomada. `mandato-login-recovery.test.mjs` passou: login normal não ativa, conta não verificada não retoma, sucesso exige nova leitura C01 e falhas não concedem acesso. Suíte C10 em Firestore demo passou com 17 testes, incluindo aceite com ativação atômica, implantação incompleta restrita, retomada de vínculo aceito da versão anterior, identidade divergente, usuário externo, campo de tenant injetado, idempotência concorrente e bloqueio de pausados/cancelados. Suíte Auth/Firestore demo passou com dois cenários; C10 percorre cadastro de senha, login, verificação por código local, aceite com ativação e acesso C01 sem ativação manual antecipada. `check:docs` e whitespace passaram. Compose local foi reconstruído; não houve deploy, migração em massa ou ativação administrativa direta de gabinete HML. A retomada real usa a sessão do próprio administrador no próximo acesso.

## 2026-12-06 — Reutilização de conta após cancelamento

C10 v1.8 / ADR 031: build frontend/Functions passou; Functions recompiladas após a última validação de metadados. `check:docs` e whitespace passaram. Suíte C10 em Firestore demo: 20 testes aprovados, incluindo substituição transacional do vínculo após cancelamento, arquivo privado dos perfis antigos, ausência de herança de perfil, conservação do acordo/cobrança, bloqueio de ativo/onboarding/pausado/desativado/inconsistente e disputa de dois convites com somente um vencedor. Suíte Auth/Firestore demo: dois cenários aprovados; o caso C10 cancela o gabinete, entra com o mesmo e-mail/senha e UID, aceita novo convite e obtém acesso C01 ao novo gabinete mantendo o anterior cancelado. Não houve alteração de senha, exclusão de conta Auth, reatribuição administrativa direta de dados HML ou deploy remoto. Compose local atualizado; a reutilização real ocorre no novo aceite do próprio usuário.


## 2026-12-06 — 401 no contexto de navegação C02 local

ADR 033: identificado bloqueio no transporte do SDK por App Check ausente antes de executar `mandatoTeam`, embora o log de verificação informe sucesso. A consulta direta ao handler e C01 com dados HML em somente leitura retornou contexto válido, mas não exercitava esse transporte. Compilação das Functions, três testes de fronteira/transporte HTTP (`mandato-app-check.test.cjs` e regressão da ativação), `check:docs` e whitespace passaram. O teste HTTP exige Express/loopback; a primeira tentativa no sandbox não passou, e o ensaio final foi executado com acesso a loopback.

Compose reconstruído na porta 5174 com gate C02 habilitado na cópia temporária local já em uso. Endpoint real em 5011, sem Auth/App Check, retornou 401 com reason `AUTH_REQUIRED` do handler, confirmando ingresso na autorização em vez da recusa genérica anterior; frontend retornou 200. Nenhum dado de usuário, tenant, perfil ou plano foi alterado. Não houve deploy remoto. A tela autenticada do usuário no navegador não foi verificada nesta execução; testes de transporte não constituem E2E autenticado completo.

## 2026-12-07 — Reconciliação C02 v1 do administrador único em HML

Aplicada por solicitação expressa ao gabinete `fernando-maximo-mandato`, conforme ADR 035. Prévia transacional conferiu um único membro ativo admin/full e guard ausente. A transação atribuiu os perfis explícitos de gestor e orçamento, criou guard v1 ready com um gestor e gravou origem/revisão na subcoleção privada de reconciliações. Nenhuma conta Auth, senha ou gate foi alterado. A primeira tentativa com cliente gRPC foi recusada antes de qualquer escrita; o adapter REST com a mesma sessão CLI executou a transação.

Releitura dos documentos e resolvedor canônico `resolveMandatoPolicy`, `assertMandatoGovernanceReady` e `assertMandatoAction` confirmaram acesso a `orcamento.emendas.read` e auditoria aplicada. Passaram validações de recusa de inventário adicional, autoridade anterior, membro inativo/limitado/estrangeiro, testes do script, `check:docs` e whitespace. Sem teste HTTP autenticado da conversa nem chamada real ao modelo nesta etapa. A reconciliação v1 não declara migração v2, convergência legada ou aceite operacional de gestão de equipe.

## 2026-12-08 — Diagnóstico da credencial Gemini em HML

GEMINI_API_KEY existe e está habilitada no cadastro protegido. Teste sintético sem dados de gabinete na Interactions API retornou HTTP 400 / INVALID_ARGUMENT / API_KEY_INVALID. O valor da chave não foi exibido. Não se declara resposta funcional de Gemini nem validação de function calling real com essa credencial. A substituição por chave válida exige o provisionador com --rotate.

Repetida a consulta sintética, o mesmo `API_KEY_INVALID` persistiu. A Callable passou a mapear esse motivo para `failed-precondition` com orientação de troca da chave, sem devolver o corpo bruto da API. Build das Functions, teste direcionado e `check:docs` passaram. A publicação direcionada de `mandatoAiChat` em HML concluiu; Cloud Run está `Ready` e manteve `run.googleapis.com/invoker-iam-disabled=true`. Ainda falta uma chave válida para verificar resposta real e function calling.

Com a chave substituída pelo usuário, nova consulta sintética retornou HTTP 503 por alta demanda em `gemini-4-hydrogen`; `gemini-3.8-flash` também retornou 503. `gemini-3.5-flash-lite` retornou HTTP 200 e completou dois turnos sintéticos, incluindo chamada de função e resposta factual baseada em dados fictícios. O primeiro turno real veio com estado `requires_action`, corrigido no adapter que antes exigia `completed` em ambos os turnos. O ambiente HML passou a selecionar `gemini-3.5-flash-lite`. Isso não constitui teste autenticado com dados reais do gabinete.

Após a correção, compilação das Functions, testes direcionados do chat e validação documental passaram. A publicação direcionada de `mandatoAiChat` em HML concluiu; releitura do Cloud Run confirmou revisão `Ready`, `MANDATO_AI_CHAT_MODEL=gemini-3.5-flash-lite` e invocação sem verificação IAM. A aba autenticada do usuário não pôde ser inspecionada pelo controle do navegador nesta execução; falta confirmar uma pergunta real no chat.

Uma tentativa autenticada do usuário retornou `O Gemini não concluiu uma resposta válida` (HTTP 503) mesmo após a troca do modelo. A reprodução sintética com as três ferramentas e uma saudação completou os dois turnos. O parser passou a aceitar `completed` com chamada de função no primeiro turno e a registrar somente fase, estado, quantidade de passos e presença de erro em respostas inesperadas, sem pergunta, resposta, argumentos ou chave. Compilação e testes direcionados passaram; publicação direcionada concluiu e Cloud Run manteve `Ready`, o modelo Flash Lite e invocação sem IAM. A causa específica da resposta da pergunta autenticada ainda depende de nova tentativa para produzir o diagnóstico estruturado.

Após recarregar a página e repetir a pergunta sobre o nome do gabinete, o usuário confirmou que a resposta apareceu no chat. A resposta exata e a evidência exibida não foram inspecionadas pelo agente; a confirmação cobre a experiência manual dessa consulta, sem declarar todas as ferramentas ou perguntas aprovadas.

Na pergunta autenticada “emendas de 2026 resumo”, o usuário informou `A IA não selecionou uma consulta válida [503]`. Um teste sintético com os três schemas reais mostrou duas chamadas do Gemini no primeiro turno: `get_my_workspace` e `get_budget_summary` para 2026. O limite de uma chamada rejeitava ambas. Após o ADR 037, o backend aceita até três leituras validadas e reautorizadas, preserva os resultados de todas e mantém o campo de resultado principal para clientes anteriores. O Firestore emulado executou a combinação gabinete + resumo com retrato ausente sem converter ausência em zero; o teste real da Interactions API com dois resultados sintéticos retornou resposta final com cobertura parcial explícita. `check:build`, testes direcionados, emulador e `check:docs` passaram. A publicação direcionada de `mandatoAiChat` em HML concluiu; Cloud Run está `Ready`, com Flash Lite e invocação sem verificação IAM. A consulta autenticada de emendas após a correção ainda aguarda confirmação do usuário.

O usuário confirmou que recebeu o resumo ao repetir a pergunta na página de teste. O registro HTTP da Callable em HML no momento da repetição retornou 200. O conteúdo da resposta, os valores e as fontes apresentados não foram inspecionados pelo agente; a confirmação cobre o funcionamento dessa consulta, sem validar a exatidão de cada dado exibido.
## 2026-12-08 — Invocação de `bootstrapAdmin` em HML

Com autorização do responsável, foi aplicado `--no-invoker-iam-check` somente ao serviço Cloud Run `bootstrapadmin` do projeto `campanha-ulissis-lima-hml`, região `southamerica-east1`. Antes, POST sem credenciais à URL da Function retornava HTTP 403 em HTML do Google Frontend. Depois, o serviço ficou Ready com `run.googleapis.com/invoker-iam-disabled: 'true'`; o mesmo POST chegou ao handler e retornou HTTP 403 em JSON com `PERMISSION_DENIED` para o bootstrap inicial. POST sem credenciais ao namespace `strategy` retornou HTTP 401 em JSON com `UNAUTHENTICATED`; o preflight OPTIONS da origem HML retornou HTTP 204 com CORS para POST e os cabeçalhos solicitados. Não houve teste autenticado com a conta do usuário, publicação de código, alteração de regras ou mudança em produção.
## 2026-12-08 — Troca de e-mail da conta administrativa em HML

Após pedido do responsável, o e-mail principal da conta Firebase Auth do administrador do gabinete `fernando-maximo-mandato` foi alterado no projeto `campanha-ulissis-lima-hml`. O mesmo UID foi preservado e o campo `users/{uid}.email` foi sincronizado com o novo endereço mediante pré-condição de revisão do documento. A consulta posterior confirmou ausência da identidade Auth no endereço anterior, presença no novo endereço, perfil vinculado ao mesmo gabinete e e-mail ainda não verificado. Senha, papel, política e vínculo não foram alterados. Não houve teste de login com senha, alteração de conta Google Cloud, publicação de código ou mudança em produção. Endereços pessoais não são reproduzidos neste registro.

## 2026-12-08 — Invocação de `createPerson` em HML

Com autorização específica do responsável, foi aplicado `--no-invoker-iam-check` somente ao serviço Cloud Run `createperson` do projeto `campanha-ulissis-lima-hml`, região `southamerica-east1`. Antes, POST sem credenciais à URL da Function retornava HTTP 403 em HTML do Google Frontend. Depois, o serviço ficou Ready com `run.googleapis.com/invoker-iam-disabled: 'true'`; o mesmo POST chegou ao handler e retornou HTTP 401 em JSON com `UNAUTHENTICATED`. Não houve teste autenticado no navegador, publicação de código, alteração de regras ou mudança em produção.

## 2026-12-08 — HTTP 500 intermitente no catálogo LOA da Câmara em HML

Às 10:14 UTC, a operação de atualização de fontes de 2026 registrou HTTP 500 na primeira tentativa de `GET /orcamento-da-uniao/loa/emendas` e encerrou com `FAILED_PRECONDITION`. Uma consulta direta posterior à mesma página respondeu HTTP 200. A leitura do log confirmou uma tentativa de integração; a versão HML de `manageAmendments` havia sido atualizada às 00:12 UTC. Foi preparada uma repetição limitada para falha de rede ou HTTP 5xx no catálogo de anos da LOA, preservando a falha quando a segunda tentativa não obtém resposta válida. Essa alteração ainda não foi publicada. A consulta de homologação autenticada após publicação permanece pendente.

## 2026-12-08 — Núcleo financeiro Stitch no emulador

Registro transferido da passagem anterior. O Firestore emulado passou 11 testes de FI04 e das operações financeiras locais, incluindo revisão concorrente, repetição, categoria padrão ou em uso, revogação de perfil, teto do plano e leitura de parâmetros FI04. A rodada também registrou build das Functions, três arquivos de testes unitários financeiros, lint com avisos, `check:docs` e `git diff --check` aprovados. Em FI02, a disputa observada serializou o commit antes da revogação. A ordem inversa segue pendente. A evidência é local e antecede Callable, grants operacionais e integração remota. [Contrato financeiro](specs/stitch-financeiro-api-v1.md#4-erros-persistência-e-itens-ainda-pendentes)

## 2026-12-08 — Refatoração da documentação Stitch

A matriz da etapa 1 passou a ter arquivo de consulta próprio. A passagem do plano registra a etapa 2 em andamento. A conferência preservou os 87 IDs de funções e as 17 bases na mesma ordem e verificou 47 links para seções. Passaram `npm run check:docs` e a verificação de whitespace. A mudança é documental.

## 2026-12-09 — Comunicação C08 na composição Stitch original

- `/eventos/comunicacao` monta `PoliticalSuite`/`EventWorkspace`, preservando a composição visual existente. Pesquisas/Feedback usam `/eventos/pesquisas` e o formulário público `/eventos/pesquisa?token=…`. A projeção C02 exige `political.communications`, `politica.segmentos.read` e `politica.eventos.read`; a preparação exige também `politica.comunicacao.send`. TEST continua sintético. Fora de TEST, Eventos, Avisos e Feedback selecionam o transporte Callable protegido, sem ativar gates.
- Verificações locais executadas: build Stitch TEST e build `homologacao` com configuração pública fictícia (ambos de compilação local), `node tests/stitch-c08-source.test.mjs`, `node tests/mandato-event-communications-client.test.mjs`, `npm run lint`, `npm run check:docs` e `git diff --check` nos arquivos da rodada. `tsc --noEmit` não passou devido a erros em vários módulos fora deste recorte; a filtragem das mensagens não encontrou erro nos arquivos Stitch/C08 modificados. Não foi estabelecida a linha de base desses erros.
- O roteiro de navegador ganhou cenários C08 com e sem o grant de Eventos, mas não foi executado: esta sessão não dispõe de `PLAYWRIGHT_MODULE` nem `CHROME_BIN`. Não houve teste em homologação, Auth/App Check/Callable remota, deploy, commit ou push. Edição/emissão C08 além do fluxo de Feedback e integração remota seguem pendentes.

## 2026-12-09 — Avaliação operacional C08 no shell original

O painel de Comunicação C08 agora integra `mandatoEventSurveys` para a avaliação operacional fixa RF-29, separada de Feedback. A rota pública `/eventos/avaliacao` recebe três notas, consentimento específico e capacidade própria de retirada. `tests/stitch-c08-operational-survey.browser.mjs` passou no Chrome local em modo TEST para criação, convite individual, resposta, retirada, encerramento com invalidação do convite e token inválido; as capturas do painel nos temas claro/escuro e no celular, além da rota pública em desktop/mobile, foram inspecionadas em `.local/stitch-c08-operational-survey/`, sem rolagem horizontal em 390 px. As regressões `tests/stitch-c08-event.browser.mjs`, `tests/stitch-c08-public.browser.mjs` e `tests/stitch-entry.browser.mjs` passaram. Build Vite TEST passou com aviso de tamanho do chunk. A fonte é sintética e mantém dados apenas na sessão; não houve abertura pública independente, Auth/App Check/Callable remota, homologação, deploy, commit ou push. O `tsc --noEmit` geral ainda falha por erros de tipos em áreas existentes fora desta integração.

## 2026-12-09 — Navegador local da Comunicação C08 no shell original

O roteiro `tests/stitch-entry.browser.mjs` passou em 12 cenários locais com Chrome/Playwright instalado no host. A rota `/eventos/comunicacao` exibiu o `EventWorkspace` com evento e inscrições sintéticos, navegação para `/eventos/pesquisas` e retorno por URL; o cenário C08 sem leitura de Eventos permaneceu fechado. A assertiva foi ajustada para aguardar o participante visível, e capturas em `.local/stitch-entry/c08-communication-{desktop,dark,mobile}.png` foram inspecionadas. Comunicação apareceu nos temas claro e escuro, em desktop e celular, sem rolagem horizontal no tamanho de 390 px. Este resultado substitui apenas a pendência de execução do navegador TEST anotada acima. Formulário público, revogação durante operação, edição/emissão C08 restante e integração Auth/App Check/Callables remotas não foram verificados. Não houve homologação, deploy, commit ou push.

## 2026-12-09 — Formulário público C08 na rota limpa

O link e o QR emitidos pela pesquisa em TEST passaram a apontar para `/eventos/pesquisa?token=…`. A rota pública foi excluída da atualização automática da navegação privada: durante a troca de página, a projeção C02 ficava temporariamente sem grants e a fixture recusava o token recém-emitido. O formulário agora volta ao topo após abrir o link. O roteiro `tests/stitch-c08-public.browser.mjs` passou no Chrome local com criação de pesquisa aberta, emissão, resposta, retirada e recusa de token inválido. Capturas em `.local/stitch-c08-public/form-{light,mobile}.png` foram inspecionadas; não houve rolagem horizontal em 390 px. A fixture TEST depende da sessão em memória do emissor. Não se comprovou abertura independente/anônima de link real, revogação remota, Auth, App Check ou Callable. Não houve homologação, deploy, commit ou push.

Após a correção, a regressão `tests/stitch-entry.browser.mjs` passou novamente em 12 cenários. Build Stitch TEST, `npm run lint` (com avisos preexistentes), `npm run check:docs` e `git diff --check` passaram localmente. O build emitiu aviso de tamanho de chunks; isso não representa falha de compilação.

## 2026-12-09 — Edição e convite de evento C08 no shell original

`/eventos/comunicacao` passou a expor criação/edição de evento e emissão de convite somente com `politica.eventos.write`. O modal salva pelo contrato `saveEvent` e retorna à mesma rota, inclusive para eventos fora da página atual da listagem. O convite e o QR usam `/eventos/inscricao?convite=…`; a gestão usa `?gestao=…`. Os links internos usam navegação SPA, preservando a fixture TEST em memória. A rota pública seleciona a fonte C08 Callable fora de TEST, mas permanece sob gate desligado e não foi verificada remotamente.

O roteiro `tests/stitch-c08-event.browser.mjs` passou no Chrome local: criar, editar, emitir convite, inscrever, abrir gestão, revogar autorizações opcionais e retirar inscrição. A regressão de 12 cenários do shell confirmou ausência das ações de escrita no perfil C08 somente leitura; o formulário público de Feedback também passou novamente. Capturas em `.local/stitch-c08-event/` foram inspecionadas para Comunicação em temas claro/escuro e celular, e inscrição pública em desktop; não houve rolagem horizontal em 390 px. Build Stitch TEST e `npm run lint` passaram, com avisos de chunk e lint. O cenário usa dados sintéticos; link aberto em sessão independente, Auth/App Check/Callables e operação em homologação continuam sem verificação. Não houve deploy, commit ou push.

## 2026-12-13 — Inspeção de convite sem App Check

Conforme o ADR 043, a ação `inspect` de `mandatoDeploymentActivation` e `mandatoActivation` passa a aceitar chamadas sem App Check. O aceite e a retomada continuam exigindo atestação verificada em execução remota; o token e o destinatário continuam sujeitos à validação do domínio. O frontend deixa de solicitar credencial App Check como pré-condição para inspecionar o convite.

Compilação das Functions e cinco testes direcionados do backend passaram localmente. O teste HTTP local da Callable confirmou inspeção sem App Check com HTTP 200 e aceite/retomada sem atestação com HTTP 401. As suítes Playwright `jornada-1-stitch` e `app-check-local` passaram em 23 cenários no Chromium local com dados sintéticos e transporte Firebase simulado, incluindo inspeção quando a emissão App Check retorna HTTP 403. TypeScript do frontend e validação documental passaram. Não houve publicação remota nesta alteração; a verificação do comportamento em homologação depende do deploy dos dois endpoints.

Após autorização explícita do responsável, foram publicados somente `mandatoDeploymentActivation` e `mandatoActivation` em `campanha-ulissis-lima-hml`, região `southamerica-east1`. O Firebase CLI confirmou atualização dos dois endpoints. Chamadas HTTP remotas sem Auth nem App Check, usando token sintético inválido, retornaram HTTP 200 e estado `unavailable` para `inspect` nos dois endpoints; `accept` nos dois e `resume` no C10 retornaram HTTP 401 com `APP_CHECK_REQUIRED`. Essas chamadas não aceitaram convites nem alteraram dados de implantação. A aba local de ativação foi recarregada e deixou de mostrar erro de autenticação; o token já aberto retornou indisponível. A validação de um convite atual e disponível permanece pendente. Não houve publicação de outros endpoints, produção, commit ou push.

## 2026-12-13 — E-mail do convite e confirmação Auth

A inspeção do código confirmou que emissão/reemissão C10 apenas disponibilizavam o link. Foi implementado `sendAdministratorInvitation` e uma ação explícita no console conforme ADR 044, com destinatário validado no servidor, recibo antes do SMTP, estados de entrega e consulta após resultado incerto. O cadastro por senha passa a informar falha parcial quando a conta existe mas a solicitação de verificação falha, preservando a sessão para reenvio. As mensagens não afirmam chegada à caixa postal.

Em HML, leituras da configuração confirmaram provedor e-mail/senha habilitado, envio Auth DEFAULT, template de verificação presente e origens localhost/127.0.0.1 autorizadas. A credencial SMTP protegida estava habilitada; a autenticação TLS/SMTP da Hostinger passou com `verify()`, sem enviar mensagens. A sessão Google observada no navegador já tinha e-mail verificado. Nenhuma entrega real de confirmação Auth ou convite foi comprovada na caixa do destinatário.

Compilação das Functions, 24 testes C10 no Firestore demo emulado, TypeScript e build de produção do frontend passaram. No Chromium com rede Firebase simulada, passaram 21 cenários da Jornada 1 (incluindo envio e consulta após timeout) e dois de cadastro/verificação, cobrindo solicitação VERIFY_EMAIL, recusa, preservação da conta e reenvio. Na primeira execução os dois novos testes usavam uma resposta sintética incompatível para onboarding de conta sem vínculo; a fixture foi corrigida para a recusa prevista, e ambos passaram na repetição direcionada. Validação documental e `git diff --check` passaram. Não houve publicação desta extensão de `mandatoPlatformBilling`, envio de mensagem real, criação de conta remota, commit ou push.

Após autorização explícita, a extensão foi publicada somente em `mandatoPlatformBilling`, projeto `campanha-ulissis-lima-hml`, região `southamerica-east1`. O Firebase CLI concluiu o deploy; a API Cloud Functions confirmou estado `ACTIVE`, atualização em 13/12/2026 às 16:03:30 (America/Sao_Paulo) e revisão `mandatoplatformbilling-00008-nil`. POST anônimo à ação de envio com dados sintéticos retornou HTTP 401 `UNAUTHENTICATED`, preservando a barreira de autenticação e sem enviar mensagem. O frontend local já contém a ação de envio explícito após emissão/reemissão. Recebimento real de convite e confirmação Auth na caixa do destinatário continuam sem comprovação. Não houve publicação de outros endpoints ou produção, envio de mensagem real, criação de conta, commit ou push.

## 2026-12-13 — Visibilidade do envio no gerenciamento da implantação

O botão de envio estava somente no painel externo do token recém-emitido, encoberto pela janela de gerenciamento. O controle passou a aparecer também na seção Convite do Administrador Inicial, inclusive desabilitado com orientação de reemissão quando não há token em memória. A tentativa e seu recibo agora pertencem ao console e permanecem ao fechar/reabrir a janela, evitando um segundo envio inadvertido.

TypeScript e 22 cenários Playwright da Jornada 1 passaram localmente com transporte Firebase simulado. A regressão adicionada abre uma implantação sem token em memória, verifica o controle visível/desabilitado, reemite, envia com resposta sintética, fecha/reabre e confirma que o resultado é preservado sem novo envio. No navegador real de desenvolvimento, a janela de uma implantação pendente exibiu a instrução e o botão desabilitado. A captura dos controles foi recortada para excluir destinatário e identificadores. Não foram reemitidos convites nem enviados e-mails reais nesta conferência; o backend publicado permaneceu igual.

## 2026-12-13 — Central de e-mails e confirmação pela Hostinger

Implementados a aba E-mails do Superadmin, filtros combináveis por tipo/gabinete/status/período, consulta paginada em 50 registros, catálogo de gabinetes paginado e distinção entre lista vazia e erro. O histórico privado registra somente tentativas novas, com destinatário cifrado e sem corpo, senha, códigos, token ou link. Foram instrumentados convites, confirmação da própria conta, alertas oficiais/notícias e testes de entrega. A Callable `mandatoAccountEmail` substitui o envio de verificação pelo SDK cliente, obtendo destinatário no Firebase Auth e gerando o link com Admin SDK; a conta continua criada se o envio falhar. A autoridade do gabinete não é concedida por essa operação.

Os modelos prontos de convite e confirmação foram conectados ao layout dos alertas existentes. A prévia HTML é gerada pelos renderizadores de envio, usando somente fixtures fictícias. As capturas em `/tmp/mandato-email-center-{desktop,mobile-dark,invitation-template,verification-template}.png` foram inspecionadas. O histórico coube em 390 px sem rolagem horizontal da página; a tabela usa rolagem interna. As prévias preservaram paleta, cartões, botões e rodapés dos modelos de conta.

Ambiente local: Node.js 22, Firestore emulado em `127.0.0.1:8180`, projeto demo-campanha-bb, SMTP simulado e bloqueio de rede externa nos testes backend. Passaram 26 cenários C10 e 23 cenários de confirmação, alertas, SMTP/templates e regras privadas, totalizando 49. C10 foi executado isoladamente, como exige o runner do repositório: a rodada manual conjunta inicial encontrou interferência de um acordo mínimo usado pela fixture de associação de convite. A repetição isolada passou sem alterar a validação do domínio. A regressão cobriu idempotência, concorrência, limites, destinatário histórico, associação de gabinete, filtros, paginação/cursor por operador, falhas, resultado incerto e bloqueio SDK.

No Chromium com transporte Firebase simulado, passaram 22 cenários da Jornada 1, dois de cadastro/verificação pela nova Callable e três da central/prévia, totalizando 27. Um seletor inicialmente ambíguo entre opção e célula de status foi corrigido para a célula; a suíte direcionada passou. Compilação das Functions, TypeScript e build de produção Next.js, sete checks de configuração CI, geração das prévias, `check:docs` e `git diff --check` passaram.

Não houve publicação, importação de histórico, mudança de credenciais, alteração IAM, criação de conta remota ou envio real nesta etapa. A ativação em HML depende da publicação autorizada das quatro Functions e dos oito índices novos descritos no contrato, preservando índices e alterações não relacionados. Recebimento efetivo, link Firebase real e App Check da nova Callable no ambiente publicado permanecem pendentes de homologação.

## 2026-12-13 — Teste de entrega na central de e-mails

Adicionado formulário Teste de entrega na aba E-mails do Superadmin, com destinatário editável inicialmente preenchido pela conta da sessão, gabinete opcional e botão de envio explícito. A ação C10 `sendEmailDeliveryTest` usa o template pronto, valida autoridade e destino, aplica limite por operador e cria recibo, auditoria e histórico cifrado antes do SMTP. Resultado incerto mantém a tentativa para consulta/repetição segura; o histórico é atualizado sem alterar os filtros. O teste de alertas anterior continua restrito ao emulador.

Passaram compilação das Functions, TypeScript e build de produção Next.js, 38 testes direcionados de C10/regras/templates/SMTP no Firestore demo emulado e cinco cenários Playwright da central/prévias. As regressões verificaram envio, destinatário escolhido, atualização do histórico, consulta após timeout sem segundo envio, concorrência/idempotência, limites, ausência de alteração da implantação e negação de acesso direto ao contador. A captura `/tmp/mandato-email-center-delivery-test.png` foi inspecionada com dados fictícios. `check:docs` e `git diff --check` passaram. Não houve publicação, mudança de credenciais nem envio real. A ação integra a publicação pendente de `mandatoPlatformBilling`, sem nova Function ou índice.

## 2026-12-13 — Publicação da central de e-mails em homologação

Após autorização explícita, foram criados somente os oito índices `platformEmailDeliveries`, aguardando estado `READY` antes de publicar as Functions. A consulta administrativa confirmou a preservação dos 45 índices anteriores. Não foi publicado o arquivo completo de índices nem alterações de regras não relacionadas; as novas coleções permanecem privadas pela negação padrão já vigente.

O Firebase CLI concluiu os dois cortes no projeto `campanha-ulissis-lima-hml`, região `southamerica-east1`: primeiro `sendMandateAlertEmails`, depois `queueMandateAlertDeliveries`, `mandatoPlatformBilling` e `mandatoAccountEmail`. A API Cloud Functions confirmou as quatro em estado `ACTIVE`, com as revisões `sendmandatealertemails-00018-nok`, `queuemandatealertdeliveries-00018-qeb`, `mandatoplatformbilling-00009-hub` e `mandatoaccountemail-00001-cob`, atualizadas entre 17:48 e 17:50 (America/Sao_Paulo).

No navegador local em `127.0.0.1:5173`, usando a sessão real de plataforma e Callables remotas de HML, Atualizar e-mails passou a retornar a lista vazia prevista, sem a falha de consulta. A combinação tipo Teste de entrega, Sem gabinete e status Aceito pelo servidor também retornou lista vazia sem erro, e os filtros foram restaurados. POSTs anônimos para `mandatoPlatformBilling/listEmailDeliveries` e `mandatoAccountEmail/inspectOperation` retornaram HTTP 401 `UNAUTHENTICATED`, sem disparar mensagens.

A publicação se limitou ao backend e aos índices em HML; o frontend continua no servidor local existente. Não houve envio manual de e-mail real, criação de conta remota, importação de histórico, publicação em produção, commit ou push. Recebimento efetivo na caixa do destinatário, confirmação pelo link Firebase real e atestação da nova Callable com conta de usuário continuam pendentes de validação explícita de envio.

## 2026-12-13 — Espera entre testes de entrega

Após o relato com dois testes aceitos e o aviso de limite, a inspeção do componente confirmou que a mensagem de espera não expirava e o botão continuava habilitado. A interface local passou a bloquear novos testes por até 60 segundos após resultado definitivo ou recusa por limite, com contagem regressiva e remoção automática do aviso. Consultas de recibo permanecem disponíveis; terminar a espera não dispara outro envio. O limite e as autorizações do backend permanecem vigentes.

TypeScript e os seis cenários Playwright da central passaram no Chromium local com transporte Firebase sintético. A regressão cobre liberação após a espera, manutenção do resultado aceito e ausência de novo envio automático, inclusive após recusa do servidor. O navegador local exibiu os dois registros existentes, sem o aviso antigo; não foram realizados envios adicionais nem publicação de backend nesta rodada. O recebimento na caixa do destinatário não foi comprovado nesta inspeção.

## 2026-12-14 — Contato parlamentar e contas por implantação

Novas implantações exigem e-mail do parlamentar no formulário, na revisão e no contrato C10. O backend valida e cifra o contato no acordo privado; o endereço é distinto do administrador destinatário e só retorna nos detalhes administrativos. Acordos antigos retornam null sem migração. Gerenciar implantação passou a consultar contas vinculadas e a situação Auth do administrador convidado, com atualização, paginação de 50, cursor por operador/tenant, estados de vínculo/conta/verificação e distinção de falha versus vazio. A autorização é revalidada após consultar o Auth; a consulta não cria nem vincula identidades.

Cadastro normaliza o endereço e mantém a decisão atômica de unicidade no Firebase Auth. A recusa de e-mail existente volta ao login, limpa a senha e não solicita verificação nem aceita convite. A leitura administrativa da configuração HML confirmou `allowDuplicateEmails:false`; nenhuma configuração remota foi alterada.

Ambiente local: Node.js 22, Auth emulado em 127.0.0.1:9099, Firestore emulado em 127.0.0.1:8180, projeto demo-campanha-bb e bloqueio de rede externa nos testes backend. Passaram 32 cenários C10 e três do ciclo Auth, incluindo dois cadastros simultâneos com diferença de caixa: somente um criou identidade e o outro recebeu email-already-in-use. A suíte C10 foi isolada da suíte Auth. Na primeira rodada, a nova assertiva de listagem encontrou acordos mínimos propositalmente incompatíveis de fixtures anteriores; a assertiva foi antecipada para antes dessas fixtures, preservando a recusa do domínio. A repetição passou integralmente.

No Chromium local com transporte Firebase sintético, passaram 26 testes da Jornada 1 e confirmação; um cenário IAM foi ignorado por configuração. A conferência adicional da consulta de contas em desktop/celular e temas claro/escuro passou e as capturas `/tmp/mandato-deployment-accounts{,-mobile-light,-mobile-dark}.png` foram inspecionadas; não houve rolagem horizontal da página em 390 px. A tentativa inicial de trocar tema sob modal aberto foi corrigida no roteiro para fechar a janela antes de alternar. TypeScript, compilação Functions, build de produção Next.js, lint do backend (com avisos existentes), check:docs e git diff --check passaram.

A nova leitura e o contato obrigatório estão implementados localmente; dados reais dependem de publicar `mandatoPlatformBilling` em HML, sem novos índices ou regras. Não houve publicação, alteração IAM, criação de conta remota, envio de e-mail real, migração, commit ou push.

## 2026-12-14 — Remoção autorizada de conta e inventário de gabinetes HML

Após pedido explícito, a conta por senha indicada pelo responsável foi localizada e removida exclusivamente no Auth de `campanha-ulissis-lima-hml`. A consulta posterior por e-mail retornou user-not-found. A identidade não possuía perfil de aplicação nem binding; nenhuma outra identidade Auth foi excluída. Não se registram aqui endereço, UID ou credenciais.

O inventário somente leitura identificou 12 tenants de Mandato, três perfis associados e mais de 25 mil registros diretamente relacionados, predominantemente operações de monitoramento, antes de contabilizar todas as subcoleções. Há um gabinete ativo no conjunto. Foi preparada uma lista restrita de caminhos em diretório temporário com modo 0700 e arquivos 0600, preservando coleções compartilhadas, credenciais de integrações, planos e IAM. Nenhum gabinete, vínculo, histórico ou objeto Storage foi alterado nesta etapa. A remoção dos gabinetes aguarda esclarecimento do alcance solicitado: cadastros/convites/vínculos com histórico preservado, ou exclusão dos dados históricos também. Não houve publicação, commit ou push.

## 2026-12-14 — Exclusão definitiva dos 12 gabinetes de homologação

O responsável esclareceu expressamente que a remoção dos 12 gabinetes deveria incluir todos os dados e o histórico, inclusive o gabinete que estava ativo. A operação foi executada somente em `campanha-ulissis-lima-hml`, sobre os IDs do inventário anterior. Este procedimento excepcional não altera o cancelamento com preservação de histórico definido no ADR 023.

Antes da exclusão, os tenants foram bloqueados e os convites pendentes revogados. Foram removidos os cadastros, acordos privados, governança/perfis, vínculos, reservas e índices de convites, recibos/auditorias associados, filas, caches, monitoramentos e suas subcoleções. A etapa recursiva realizou cerca de 260 mil exclusões antes de uma interrupção gRPC ABORTED. Uma consulta de todos os descendentes, limitada aos metadados de vínculo e caminhos autorizados, enumerou 183.869 documentos restantes; eles foram removidos em lotes. Os últimos nove cadastros/vínculos foram concluídos por commit explícito e confirmado no servidor.

A verificação final percorreu os 8.461 documentos que permaneceram no banco e encontrou zero resíduos no recorte autorizado. As consultas confirmaram zero tenants, zero acordos C10 e ausência da conta Auth indicada na etapa anterior. Foram removidos três perfis/vínculos de aplicação; nenhuma outra identidade Auth foi excluída. A comparação dos 25 documentos compartilhados de planos/versões, credenciais, administração IAM, bootstrap e integração privada confirmou conteúdo inalterado. Catálogos públicos, infraestrutura e demais recursos compartilhados ficaram fora do recorte. O inventário dos buckets Firebase do projeto não encontrou objetos vinculados aos gabinetes removidos.

Os inventários temporários com IDs/caminhos e a credencial administrativa temporária foram eliminados ao encerrar a operação. O recibo local remanescente contém somente ambiente, contagens e resultado das verificações, sem dados pessoais ou conteúdo dos documentos excluídos. Não houve alteração de regras, índices, gates, IAM Google Cloud, publicação, commit ou push.

## 2026-12-14 — Contrato de nova implantação publicado em homologação

O formulário de implantação do Superadmin envia `identity.email` conforme o ADR 046. A inspeção do pacote publicado confirmou que a revisão `mandatoplatformbilling-00009-hub` rejeitava esse campo. Após autorização, foi publicada somente `mandatoPlatformBilling` em `campanha-ulissis-lima-hml`, região `southamerica-east1`. A API Cloud Functions confirmou a revisão `mandatoplatformbilling-00010-lif` ativa com todo o tráfego. O código do novo pacote aceita o campo e cifra o contato no acordo.

A compilação das Functions e os 32 testes de integração C10 passaram com Firestore emulado no projeto demo. Quatro testes Playwright do frontend Stitch passaram com transporte sintético, cobrindo o campo obrigatório e sua revisão, a inspeção do convite em sessão separada e a recuperação de operações com e sem token. A verificação remota foi de leitura. A criação de um gabinete pela interface em homologação continua pendente de validação pelo operador.

## 2026-12-14 — Fontes públicas e autenticadas em novas implantações C10

Após autorização explícita, foi publicada somente `mandatoPlatformBilling` em `campanha-ulissis-lima-hml`, região `southamerica-east1`. O Firebase CLI concluiu o deploy, e a API Cloud Functions confirmou a revisão `mandatoplatformbilling-00011-soj` em estado `ACTIVE`, recebendo todo o tráfego. A inspeção do pacote publicado confirmou que a configuração de novas implantações grava `sourceMode:both` e aceita o valor no contrato. Não foi criada implantação remota para esta verificação.

A compilação das Functions, os 32 testes C10 no Firestore emulado, o teste Playwright de revisão da implantação, TypeScript do frontend e `check:docs` passaram. A consulta administrativa de leitura encontrou um acordo C10 anterior em homologação com `sourceMode:public`. Esse acordo permaneceu inalterado, conforme a regra de preservação dos registros anteriores documentada no C10 v1.11. Não houve migração, publicação do frontend, alteração de regras ou índices, commit ou push.

## 2026-12-15 — Permissões e disponibilidade do Kanban em homologação

Após solicitação de atribuição e liberação do acompanhamento, a inspeção administrativa somente leitura em `campanha-ulissis-lima-hml` confirmou que `orcamento.emendas.read`, `orcamento.registros.write` e `gabinete.equipe.read` já constavam do catálogo Premium revisão 2, dos snapshots do acordo de Fernando Máximo e do perfil personalizado ativo `plan_administrator` revisão 9. O titular vinculado ao acordo mantém esse perfil e `gestor_gabinete`; a política transacional vigente, revisão 23, confirmou as três permissões efetivas e o destino `budget.tracking`. Não foram duplicadas concessões nem alterados planos, termos comerciais, perfis ou usuários.

A API administrativa confirmou `MANDATO_TEAM_V2_ENABLED=true` e as Functions ativas `manageAmendments` (`manageamendments-00040-jim`) e `mandatoTeam` (`mandatoteam-00019-hub`). Os pacotes publicados foram baixados para inspeção em memória: os módulos compilados de acompanhamento, Emendas, Equipe v2, política v2 e teto de plano coincidem byte a byte com os módulos locais correspondentes. A configuração publicada de Equipe já anuncia `budget.tracking`. Assim, não havia alteração de backend pendente para esta integração, e nenhum redeploy foi realizado. A checagem administrativa da política não representa teste de navegador autenticado nem mutação de emenda real.

O `gcloud` recusou a renovação de sua sessão expirada; as verificações foram concluídas com a identidade administrativa existente do Firebase CLI, sem expor credenciais nem alterar autenticação. TypeScript do frontend e `check:docs` passaram. A liberação do roteador Next.js permanece no código local. O usuário determinou expressamente não publicar o frontend nesta etapa; Hosting e infraestrutura de frontend permaneceram inalterados. Não houve commit ou push.

## 2026-12-18 — Integração local do AP01 no Next.js atual

A entrega específica de `codex/ap01-diretorio-liderancas` foi portada para `codex/integracao-mandato-prime` sem mesclar o frontend antigo. O Diretório passou a usar filtros combinados, paginação por janela C07, cartões/lista, perfil pelo ID e retorno com consulta, página, foco e rolagem. O perfil manteve a aba de vínculos de emendas já presente no checkout atual. O ZIP e a comparação visual da branch de origem foram preservados como referências versionadas.

A build de produção e a tipagem do frontend passaram. Quatro cenários Playwright sintéticos passaram: três do AP01 cobrem janela vazia com continuação, homônimos, retorno ao segundo perfil, bloqueio sem grant, rejeição de contato inesperado e ações ainda em integração; o quarto confirmou a paginação dos vínculos de emendas no perfil preservado. Capturas locais em desktop/celular e temas claro/escuro foram inspecionadas; a largura móvel não apresentou rolagem horizontal da página. Esses testes não comprovam Auth, Firestore, Functions ou dados reais em homologação. A prévia com emuladores da branch de origem não foi repetida neste checkout. Não houve deploy, commit ou push.

## 2026-12-21 — Integração local do Guarda-Chuva na rollback

O C12 foi integrado à branch `rollback` no worktree `/home/eu/gerenciador-campanha-mandato-rollback`, preservando as alterações locais existentes. O backup anterior está em `.local/antes-guarda-chuva-20261221/alteracoes.tar.gz`, com manifesto. Os conflitos no shell e na gestão de equipe foram resolvidos preservando a navegação e a infraestrutura de consultas/prefetch da rollback. As chaves de cache de equipe, perfis e catálogo distinguem o contexto delegado para impedir reutilização de dados entre gabinetes. O ADR da funcionalidade é o 067, pois 065 e 066 já estavam ocupados nesse worktree.

TypeScript, builds Next.js e Functions, verificação documental e os cinco testes C12 no emulador Firestore passaram. Os E2E de Guarda-Chuva e gestão de perfis tiveram dez testes aprovados e um benchmark opcional ignorado. A funcionalidade mantém a flag desativada por padrão. A revisão visual integral, a administração delegada dos demais domínios e a homologação remota continuam pendentes. A integração permanece local.

## 2026-12-21 — Permissões atuais do plano e Guarda-Chuva

A branch `rollback` passa a resolver o teto funcional pelo catálogo atual do plano selecionado pelo termo de acesso, incluindo antecipação válida. O ADR 068 substitui apenas a definição anterior do teto. Acordos, snapshots comerciais e faturas não são reescritos. A remoção do Guarda-Chuva bloqueia operações delegadas imediatamente e a reconciliação suspende vínculos ativos; políticas explícitas de perda por troca continuam respeitadas. A prévia de troca compara permissões atuais para exigir a política de perda mesmo quando o snapshot antigo não incluía o recurso.

Build Functions, análise estática dos arquivos alterados, quatro testes unitários e 42 testes C10/C12 no emulador Firestore passaram, assim como documentação e `git diff --check`. As suítes de integração rodam sequencialmente para evitar que fixtures C12 incompletas para o console interfiram nas listagens globais C10. Os testes cobrem propagação, remoção, catálogo indisponível, plano arquivado, antecipação, preservação do acordo e fatura emitida, navegação e revogação do contexto delegado.

O Compose local foi reconstruído a partir da rollback. Uma consulta administrativa somente de leitura usando a política de navegação atual confirmou `office.umbrella` para o administrador do gabinete em análise. O controle do navegador ficou indisponível, portanto a confirmação visual do menu não foi concluída. Nenhum dado remoto foi alterado diretamente, e não houve deploy, commit ou push.

## 2026-12-21 — Diagnóstico do bloqueio de identidade C12 na porta 75

A imagem anterior do frontend da porta 75 tinha o cadastro da rota C12, mas não a implementação no roteador. Foi substituída por uma imagem de desenvolvimento construída no worktree rollback, com os arquivos locais de frontend montados somente para leitura e configuração pública analisada sem aspas literais. O container anterior foi preservado como `rollback-local-75-before-router-fix`.

A conta em análise tem e-mail ainda não verificado no Firebase Auth. A autorização C12 real exige esse atributo, além de plano, perfil e gate. A consulta administrativa anterior da política verificava plano e perfil, mas não reproduzia o gate de identidade do wrapper Callable; portanto não comprovava o ingresso autenticado completo. O roteador agora explica a confirmação pendente e aponta para o fluxo existente em Meu Perfil. Nenhum atributo Auth ou permissão pessoal foi modificado. O navegador confirmou a mensagem e o link na sessão real; o ingresso no módulo depende da confirmação pelo próprio usuário.

## 2026-12-21 — Retirada da confirmação de e-mail no C12

Por solicitação explícita do usuário, o ADR 069 remove a exigência `emailVerified` da navegação, operações administrativas, contexto delegado de equipe e aceite dos convites Guarda-Chuva existentes/novos. A identidade do destinatário, Auth, plano, gestor, consentimento, token e isolamento continuam sendo validados. O cadastro iniciado no convite C12 não envia confirmação automaticamente. Políticas de outros módulos e atributos Firebase Auth foram preservados.

Build Functions, TypeScript do frontend, documentação e `git diff --check` passaram. Análise estática terminou sem erros, com avisos preexistentes no index. Os 42 testes C10/C12 passaram no emulador e os cinco E2E C12 passaram. Cobertura inclui administradores sem confirmação, destinatário incompatível e ausência de autenticação. O backend local foi reconstruído a partir da rollback. A sessão real no navegador exibiu o shell Guarda-Chuva e o menu correspondente sem confirmar o e-mail. Não houve deploy, commit, push ou alteração direta dos dados Auth.
