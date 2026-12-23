# Mandato Prime — diretório e recepção C07

## Fronteira

`mandatoPolitical` é uma Callable aditiva, desativada por `MANDATO_POLITICAL_ENABLED=false`. Exige identidade Firebase, perfil persistido C02, tenant ativo e guard de governança pronto. Não altera a ativação da política, regras legadas ou telas. O serviço está em [mandato-political.ts](../../functions/src/mandato-political.ts).

O tenant vem exclusivamente do perfil persistido. Além do grant da ação, o serviço preserva a fronteira legada: papel `leader` exige `leaderId` válido e só acessa fontes com `rootLeaderId` correspondente; papel `admin` continua limitado ao tenant. Outros papéis legados não são promovidos automaticamente. `platform_admin` não contorna esses limites ou grants.

A liderança corresponde a uma origem existente em `sources`, de tipo `leader`, com tenant explícito. O cadastro de origem continua no fluxo legado autorizado; esta API não cria contas ou origens implicitamente. Captação pública usa a Callable separada descrita abaixo, sem promover inscrição a liderança. Edições não aceitam tenant, árvore, owner, papel ou slug. Os metadados complementares ficam em `mandatoPolitical/{tenant}/leaderProfiles/{leaderId}`.

## Ações v1

Todo request contém `version:1` e `action`. IDs de liderança seguem o formato existente do repositório; `operationId` é UUID. Limite padrão/máximo de listagem: 20.

| Action | Campos | Grant |
| --- | --- | --- |
| `listLeaders` | `afterId?`, `limit?`, `active?`, `officeDeclared?`, `partyDeclared?`, `uf?`, `municipalityCodeDeclared?`, `municipalityCodes?` (até 50 códigos IBGE) | `politica.liderancas.read` |
| `getLeader` | `leaderId` | `politica.liderancas.read` |
| `getLeaderContacts` | `leaderId` | `politica.liderancas.write` |
| `saveLeader` | `leaderId`, `operationId`, `expectedRevision`, `fields` | `politica.liderancas.write` |
| `addLeaderNote` | `leaderId`, `operationId`, `expectedRevision`, `body`, `photo?` | `politica.liderancas.write` |
| `editLeaderNote` | `leaderId`, `noteId`, `operationId`, `expectedRevision`, `body` | `politica.liderancas.write` |
| `removeLeaderNote` | `leaderId`, `noteId`, `operationId`, `expectedRevision` | `politica.liderancas.write` |
| `listLeaderPhotos` | `leaderId`, `afterId?`, `limit?` | `politica.liderancas.read` |
| `getLeaderPhoto` | `leaderId`, `noteId` | `politica.liderancas.read` |
| `listLeaderNotes` | `leaderId`, `afterId?`, `limit?` | `politica.liderancas.read` |
| `getReceptionLeader` | `leaderId` | `politica.recepcao.read` |
| `listReception` | `afterId?`, `limit?` | `politica.recepcao.read` |
| `createAttendance` | `leaderId`, `operationId`, `kind` | `politica.atendimentos.create` |
| `listAttendance` | `afterId?`, `limit?` | `politica.recepcao.read` |
| `transitionAttendance` | `leaderId`, `attendanceId`, `operationId`, `expectedRevision`, `state`, `reason?` | `politica.recepcao.manage` |
| `listAttendanceHistory` | `leaderId`, `afterId?`, `limit?` | `politica.recepcao.history.read` |
| `inspectOperation` | `operationId` | Grant original do recibo e escopo vigente da liderança |

Campos desconhecidos são rejeitados. `getLeader` não devolve telefone, e-mail, CPF, endereço, dados financeiros ou conteúdo completo de fontes. Contatos ficam na ação própria, sob o grant de gestão, com origem declarada. Mesmo um perfil com outros grants recebe somente a projeção solicitada nessa ação; não há expansão implícita da projeção de recepção.

## Dados declarados e edição

`fields` exige `name` (até 200 caracteres) e `active` booleano. Metadados opcionais/nulos: `officeDeclared` (`mayor`, `vice_mayor`, `councillor`, `deputy`, `community`, `other`), `partyDeclared` (até 20 caracteres maiúsculos), `uf`, `municipalityCodeDeclared` (sete dígitos) e `municipalityNameDeclared` (até 120 caracteres). Código municipal e UF precisam ser compatíveis pelo prefixo IBGE; essa verificação de forma não confirma a existência do município ou um vínculo oficial.

A projeção identifica `provenance:CABINET_DECLARATION`. Cargo, filiação e localidade informados pelo gabinete não se tornam mandato atual, resultado eleitoral, vínculo territorial oficial ou evidência de execução financeira. Consultas públicas TSE e os agregados territoriais de Emendas conservam suas próprias fontes e contratos. Fotos e relações com eventos não são inventadas quando ainda não houver acervo/vínculo autorizado.

Telefone e e-mail são opcionais na edição: omissão preserva o contato existente; `null` limpa o campo. Não há campo de CPF ou endereço nessa edição. Metadados declarados constituem a nova posição completa do perfil; campos declarados omitidos ficam nulos. A alteração conserva tenant e árvore da origem existente. Seu estado ativo afeta a origem existente, sem trocar sua identidade.

Cada alteração/nova nota exige revisão e operação. A transação atualiza a revisão, cria recibo privado e auditoria sem copiar contatos ou notas. Notas são internas e admitem até 5 mil caracteres. A criação aceita texto vazio quando houver foto. Repetição da mesma operação recupera a revisão original; conteúdo diferente ou revisão desatualizada retorna `aborted`. IDs de notas e atendimentos incluem o operador para impedir colisão entre operações de pessoas diferentes. Inspeção de recibo não dispensa grant e árvore vigentes.

O perfil consulta telefone e e-mail automaticamente por `getLeaderContacts` quando o operador possui o grant de gestão. A listagem do diretório e a recepção continuam sem esses dados.

A anotação pode incluir uma foto JPEG em base64 de até 2 MiB. O navegador converte JPEG, PNG ou WebP localmente. O backend valida o escopo antes do envio e antes de gravar a referência da geração privada no Storage. `listLeaderNotes` sinaliza `hasPhoto`, `listLeaderPhotos` pagina metadados com total, e `getLeaderPhoto` reautoriza a leitura dos bytes. Não há URL pública nem identificação de rostos. Editar preserva a foto e a data de criação. Remover exclui a anotação e o vínculo em transação e apaga a geração privada da foto. Repetir a operação ou consultar o recibo retoma a exclusão do arquivo caso necessário.

Metadados complementares registram tenant e raiz da fonte que lhes deram origem. Mudança externa dessa associação bloqueia o perfil até revisão; não transfere suas notas silenciosamente à nova árvore. Dados complementares sem versão de escopo também não são promovidos automaticamente.

## Diretório e paginação

O diretório consulta fontes do tenant, tipo, atividade e raiz autorizados. Inspeciona até 100 fontes por janela e aplica os filtros aos metadados correspondentes. Retorna até 20 itens com `filterScope:SCAN_WINDOW`, `scanned`, `total:null` e `nextAfterId` quando houver continuação. Uma janela sem correspondência pode ter próxima página; não significa diretório inteiro vazio. A posição de continuação não descarta correspondências que ficaram depois dos 20 itens retornados.

Âncoras precisam existir no tenant/raiz e estado ativo do recorte. Mudança de filtro deve reiniciar a paginação. Dados são relidos e não constituem um snapshot imutável de todas as páginas. Os índices de `sources` e atendimentos estão versionados, sem publicação implícita.

## Recepção mínima RF-24

A projeção contém somente ID, nome, cargo declarado, município/UF, horário agendado e estado do atendimento. Quando não há vínculo agendado, o horário é `null`; não se cria compromisso artificial. A busca direta exige liderança ativa. Listagem e leitura não incluem contatos, endereço, documento, finanças, partido declarado, notas privadas ou links de arquivos.

`createAttendance` aceita somente liderança autorizada e `kind:meeting|visit|delivery`. O estado inicial é `waiting`, com instante e operador atribuídos pelo servidor. Não aceita texto livre, contato, anexo, estado final ou horário informado pelo cliente. Registra atendimento interno, sem comprovar presença em evento C08 ou inscrição pública. Repetir a operação não cria outro atendimento. A fila retorna somente a projeção mínima, dentro do tenant e da raiz registrada no atendimento.

## Visitas, demandas e vínculos autorizados

A Callable aditiva `mandatoPoliticalRelations` usa o mesmo gate C07, contexto e raiz. Implementação em [mandato-political-relations.ts](../../functions/src/mandato-political-relations.ts). Não cria tela, liderança, conta, presença ou confirmação financeira.

| Ação v1 | Campos adicionais | Resultado |
| --- | --- | --- |
| `saveVisit` | `leaderId,visitId,operationId,expectedRevision,fields` | Registro interno e recibo revisado. |
| `saveDemand` | `leaderId,demandId,operationId,expectedRevision,fields` | Demanda administrativa e recibo revisado. |
| `getVisit` / `getDemand` | liderança e ID correspondente | Conteúdo declarado, revisão e instantes. |
| `listVisits` / `listDemands` | `leaderId,status?,afterId?,limit?` | Lista paginada, com revisão atual do perfil. |
| `linkEvent` | `leaderId,eventId,operationId,expectedRevision` | Vínculo manual com evento autorizado. |
| `listProposalOptions` | `leaderId,year,afterCode?` | Propostas do retrato autorizado, em páginas de seis emendas. Retorna `items` e `next`. |
| `linkProposals` | `leaderId,proposals:[{id,amendment}],operationId,expectedRevision` | Lote atômico de 1 a 20 propostas distintas, uma revisão e um recibo. |
| `linkAmendment` | `leaderId,year,amendment,operationId,expectedRevision` | Vínculo manual com referência oficial materializada. |
| `getRelation` | `leaderId,relationId` | Estado do vínculo e alvo atualmente autorizado, ou indisponível. |
| `listAmendmentSummaries` | `leaderId,afterId?,limit?` | Página de vínculos ativos declarados pelo gabinete com resumos oficiais das emendas disponíveis. |
| `getAmendmentDetail` | `leaderId,relationId,revision` | Detalhe salvo da emenda vinculada, revalidando o vínculo, a autoria, a revisão e ambas as permissões. |
| `listRelations` | `leaderId,kind:event|amendment|proposal,active?,afterId?,limit?` | Vínculos da família solicitada, sem expansão de permissão. |
| `unlinkRelation` | `leaderId,relationId,operationId,expectedRevision` | Desvincula sem apagar histórico. |
| `listRecordVersions` | `leaderId,kind:visit|demand|relation,recordId,beforeRevision?,limit?` | Versões imutáveis com continuação por revisão. |
| `inspectOperation` | `operationId` próprio | Recibo conhecido ou desconhecido sob os grants originais. |

IDs de visita, demanda, evento e operação são UUIDs; vínculo tem ID SHA-256 determinístico por tipo/alvo. `expectedRevision` é a revisão compartilhada do perfil da liderança, também usada por edição/notas C07. Mutação, incremento, versão imutável, recibo e auditoria são atômicos. Repetir a mesma operação devolve o recibo; novo ID de operação com mesma relação mantém um só vínculo e registra nova revisão. Auditoria não copia texto reservado, contatos ou valores financeiros.

Visita exige assunto até 200 caracteres, corpo de 1–5.000 caracteres, data civil válida `YYYY-MM-DD` e estado `planned|recorded|cancelled`. Demanda exige assunto/corpo, prazo válido ou `null`, estado `open|in_progress|closed|cancelled` e resolução de 1–5.000 caracteres quando encerrada. Reabrir conserva a resolução anterior no histórico e limpa a atual. Campo de tenant, CPF, autor, valor financeiro ou protocolo oficial é recusado. Novas gravações positivas exigem liderança ativa; desvinculação pode reduzir associação de liderança inativa.

Visita registrada, demanda encerrada e vínculo são `CABINET_DECLARATION`, com `officialConfirmation:null`. Não comprovam presença em evento, entrega física, exercício de mandato, pagamento ou autoria oficial. Não alteram evento/check-ins, emenda ou origem. Recepção não acessa esses corpos, históricos ou vínculos; sua projeção anterior permanece mínima.

Leitura usa `politica.liderancas.read`, gravação `politica.liderancas.write`. Vínculos exigem adicionalmente leitura do módulo de destino: `politica.eventos.read` ou `orcamento.emendas.read`. O alvo é resolvido no tenant derivado do operador. Emenda exige identidade/autoria atual verificada no monitor, código/exercício compatíveis, retrato v2 e documento ativo correspondente. A vinculação usa o recorte de autoria da Câmara atualmente suportado pelo leitor canônico; identidade/fonte sem esse vínculo não ganha fallback permissivo. As ações de criação de vínculo e `listRelations` devolvem a referência e a posição. O perfil usa Propostas Orçamentárias. A identidade de cada opção combina emenda, fonte e número da proposta (ou ID na falta do número). O servidor revalida o retrato e a emenda ativa antes de gravar e ao exibir. A seleção exige leitura de lideranças e de emendas, e o vínculo exige também escrita de lideranças. A busca filtra os itens por exercício, número, objeto ou beneficiário. Vínculos anteriores de emenda permanecem no histórico original sem conversão automática. O pagamento exibido pertence à execução oficial da emenda. Não há coleta externa pelo vínculo.

O Feed ordena as atividades pela atualização mais recente, usando a criação para notas. Os vínculos retornam `createdAt` e `updatedAt` em ISO 8601. A paginação de vínculos e de visitas e demandas sem filtro de situação ordena por atualização decrescente antes do limite de página.

As propostas desvinculadas permanecem no Feed com a data da desvinculação e a indicação “Desvinculada”. O Feed mantém cursores independentes para propostas ativas e inativas. Para propostas, `active:false` e `targetState:unlinked` preservam a leitura do alvo atual da emenda original, com os mesmos controles de acesso. Se a fonte deixar de disponibilizar a proposta, o alvo fica nulo e o histórico continua acessível. A desvinculação exclui a proposta dos totais e da contagem de vínculos ativos.

O resumo agrega todas as páginas de vínculos ativos autorizados, usando `target.amounts.registered` (valor cadastrado atribuível à emenda) e `target.amounts.paid` (pagamento publicado na proposta). Valores ausentes deixam o total parcial ou não informado. Visita presencial corresponde à última visita registrada com data até hoje em São Paulo. Compromissos contam visitas planejadas a partir de hoje. Eventos contam vínculos declarados, sem inferir presença. O Feed intercala as famílias autorizadas em páginas de três registros e mantém um cursor por família.

O modal da proposta usa `savedDetail` sem fixar revisão, sempre com o código e o exercício da emenda original. Cada abertura, retorno à janela e intervalo de um minuto com o modal visível consulta a versão atual do gabinete. O perfil não armazena cópia dos valores. A fonte e o número ou ID devem continuar presentes na emenda. A ausência da proposta ou uma falha de leitura impede a exibição de valores anteriores. A apresentação segue as nove colunas do relatório da emenda, sem atribuir totais da emenda à proposta.

A prévia local do dossiê pode solicitar um valor ao vincular emenda e exibir um total indicado ilustrativo, mas esse valor não integra `linkAmendment` v1 nem seu recibo. Persistir valor, consultar total indicado no recorte autorizado e definir se a parcela reduz saldo exigem extensão versionada de contrato, autorização e backend. A interface de produção não deve enviar `amount` ao C07 v1 nem tratar a prévia como confirmação financeira.

Associação não concede acesso ao destino. Evento fora da raiz atual, referência removida ou identidade parlamentar alterada faz o alvo ficar `unavailable`, sem expor seus detalhes; não afirma inexistência. Grant ausente continua sendo negação, inclusive em histórico/recibo. Troca externa da raiz da liderança bloqueia o complemento e suas versões, sem transferi-los silenciosamente.

Listas têm até 20 itens, âncora compatível com status/tipo/atividade e fim explícito. Histórico de relação expõe estado/revisão/instante, sem reapresentar detalhes de alvo antigo. O índice de tipo+atividade está versionado. [Testes emulados](../../functions/test/mandato-political-relations.integration.cjs) cobrem concorrência, revisão/histórico, paginação, fonte/árvore/tenant/grants, recepção, autoria e ausência de efeitos em eventos/financeiro.

## Segurança, ativação e verificação

A árvore `mandatoPolitical/{document=**}` é privada do backend. Regras legadas de `sources` não são ampliadas. Ativação exige também concluir a convergência de acessos legados prevista no C02; este serviço não torna seguro habilitar um perfil enquanto outro endpoint ou regra ainda conceder acesso excessivo.

Falta de recurso no escopo retorna `not-found`, falta de grant retorna `permission-denied`, política indisponível retorna `failed-precondition`, entrada inválida retorna `invalid-argument`, disputa de revisão/recibo retorna `aborted`. Falha de dependência retorna `unavailable` e orienta conciliar o recibo.

[mandato-political.integration.cjs](../../functions/test/mandato-political.integration.cjs) protege tenant, raiz, grants sem bypass de plataforma, recibos, revisão, notas, projeção mínima e paginação que atravessa janela vazia. C07 não cria exportação financeira ou identificação facial. As telas AP01–AP06 possuem adaptadores locais e testes com fixtures/emulador. Ativação/migração, publicação e homologação com integrações reais permanecem separadas dessas verificações.

## Captação por credencial do assessor RF-06

`mandatoIntake` tem [serviço local](../../functions/src/mandato-intake.ts), contrato `version:1`, sem App Check no adaptador implantável e com gate C07 desativado. O cliente `PoliticalIntakeViews` usa o token emitido para gerar o QR visual local e expõe o formulário público em `/captacao/:token`. O formulário exige a classificação autodeclarada `leadership` ou `voter`; o assessor pode corrigir essa classificação com `classifyCapture`. A emissão deve ser confirmada pelo serviço antes de liberar o QR; não há publicação ou ativação implícita do gate. Tenant, UID emissor e raiz vêm do perfil persistido. Não recebe outro assessor, liderança, evento, destino, papel ou origem no formulário.

| Ação | Campos adicionais | Fronteira |
| --- | --- | --- |
| `createLink` | `operationId,expiresAt` | `politica.liderancas.write`; emite somente para o próprio operador. |
| `listLinks` | `afterLinkId?,limit?` | `politica.liderancas.write`. Página de links do emissor e da raiz atuais, com nome de exibição do assessor, datas e estado. A listagem não contém tokens. |
| `getLink` | `linkId` | Mesmo acesso da listagem. Retorna também o nome de exibição do assessor. Recupera o token somente se o link estiver ativo, dentro da validade e o índice original corresponder ao emissor, gabinete, raiz e link. Em caso de divergência do índice, retorna `tokenUnavailable` e mantém a opção de revogar. |
| `revokeLink` | `linkId,operationId` | Mesmo grant e vínculo atual; impede novos usos do link. |
| `inspectOperation` | `operationId` | Recibo próprio, com grant de escrita e vínculo atual. |
| `listCaptureLinks` | `afterLinkId?,limit?` | `politica.liderancas.read`; resumo dos próprios links, com nome de exibição do assessor e sem tokens. |
| `listAdvisorMetrics` | `afterAdvisorId?,limit?` | `politica.liderancas.read`; totais agregados dos membros do mesmo gabinete, paginados, sem dados pessoais de participantes. |
| `listCaptures` | `afterId?,limit?,linkId?,category?,pendingOnly?` | `politica.liderancas.read`; capturas próprias, sem contatos, com link, categoria e referência de aceite, filtradas no servidor. |
| `getCapture` | `captureId` | `politica.liderancas.write`; cadastro próprio, com contatos declarados. |
| `classifyCapture` | `captureId,operationId,category` | `politica.liderancas.write`; corrige `leadership` ou `voter` com recibo idempotente, sem criar liderança. |
| `acceptCapture` | `captureId,operationId,details?` | `politica.liderancas.write`; aceita somente captura própria de liderança recebida, cria source e perfil com ID determinístico, origem e recibo na mesma transação. `details` completa dados legados. |
| `getPublicForm` | `token` | Somente título fixo e textos de consentimento; revalida emissor/tenant/raiz/link. |
| `submit` | `token,submissionId,name,phone?,email?,category,details?,consentVersion,consents` | Recebe cadastro autodeclarado de `leadership` ou `voter`. Liderança com consentimento `intake_v2` informa `details`; o aceite privado é que cria a liderança. |
| `withdraw` | token de gestão | Retira cadastro e limpa nome/contatos correntes. |
| `revokeConsent` | token de gestão, `purposes` | Revoga `whatsapp` e/ou `email`, sem retirar atendimento. |

IDs de operação/captura/continuação são UUIDs minúsculos; `linkId` é SHA-256 hexadecimal. Paginação por ID, padrão/máximo 20, com âncora existente no mesmo vínculo e `nextAfterId:null` no fim. Campos desconhecidos são recusados. `getCapture` não autoriza consultar outro operador, mesmo com papel de plataforma.

`expiresAt` usa ISO UTC com milissegundos; nova emissão exige futuro de até sete dias. Limites locais: 50 links por operador/dia UTC e 1.000 capturas cumulativas por link. Retirada não devolve cota. Limites não substituem proteção de abuso, monitoramento e homologação do fluxo público.

Assinatura HMAC usa `MANDATO_INTAKE_TOKEN_KEY`, chave própria de 32 bytes base64url da [origem protegida por ambiente](../integrations.md#chave-de-captação-do-assessor-c07). Claims são separados por finalidade. Índices privados `mandatoIntakeInvites` e `mandatoIntakeCapabilities` guardam hashes, nunca token em claro. Links, cadastros, cotas e recibos ficam em `mandatoPolitical/{tenant}/intakeOperators/{uid}`. Cadastros antigos sem `category` aparecem como sem classificação até a correção explícita do assessor. Auditoria não copia nome, contato ou consentimento. Regras negam acesso direto às árvores/índices.

`name` tem até 200 caracteres; ao menos telefone de 10–15 dígitos com `+` opcional ou e-mail de até 254 caracteres é obrigatório. `consentVersion:intake_v2` e escolhas booleanas completas `service,whatsapp,email` são exigidas na nova interface; o envelope `intake_v1` sem detalhes permanece aceito para clientes anteriores. Serviço precisa ser aceito, canais são opcionais e exigem contato correspondente. O texto limita os canais a informações operacionais de atendimento e autoriza a conferência do cadastro de liderança. `details` reutiliza cargo, partido declarado, UF, município e código IBGE do cadastro privado. Contato e identidade continuam não verificados, com `messaging:not_configured`. Não há CPF, endereço, texto livre, alterações de Auth ou transmissão externa.

O aceite estabelece `intakeOrigin` (captureId, linkId, issuerUid) no perfil e `acceptedLeaderId`, `acceptedAt`, `accepted` na captura. A classificação fica bloqueada após aceite ou retirada. A repetição usa o mesmo resultado e a criação tem ID derivado do escopo e da captura. Capturas aceitas ficam no histórico do link e saem da fila pendente do Diretório. Uma retirada posterior limpa os dados correntes da captura, revoga consentimentos e sinaliza `intakeReviewRequired` no perfil criado para revisão do gabinete.

As contagens dos links são reconciliadas por agregações dos documentos persistidos, inclusive legados: recebidos é o total histórico, aceitos é o total convertido e retirados é o total retirado (pode incluir aceitos). O comparativo por assessor consulta os membros do mesmo tenant e seus agregados, sem revelar capturas, tokens ou contatos de outros emissores. A listagem privada mantém a validação do emissor e raiz; a paginação aplica filtros por link e categoria antes da exibição e permite continuar janelas esparsas de legados.

Gravação, origem, recibo e cota são transacionais. Mesmo ID/conteúdo concilia sem duplicação; conteúdo diferente retorna `aborted`. Novos IDs são recusados com `already-exists` quando já existe uma captura recebida na fila do mesmo emissor e raiz com telefone (ignorando o `+` inicial) ou e-mail (ignorando maiúsculas/minúsculas) coincidente, inclusive por outro link ou categoria. A verificação inclui capturas antigas e usa uma trava transacional por fila. Cadastros retirados permitem novo envio. A resposta de duplicidade não fornece token de gestão nem dados do registro anterior. Contatos continuam autodeclarados. Replay não restaura nome/contatos retirados nem consentimento revogado. Recibo de emissão é histórico: pode reconstruir token já revogado/vencido, sem reativá-lo. Mudança da chave impede reconstrução, mas não revoga tokens já distribuídos, que continuam sujeitos a link/vínculo/validade. Após rotação, preservar comprovante original; não repetir cadastro com novo ID como solução automática.

Tokens de gestão não consultam contatos ou ampliam consentimento. Retirada/revogação continuam disponíveis sem feature/chave/grants do emissor. Limpar campos correntes não promete eliminação de backups/histórico externo ou política completa de retenção. Troca de raiz bloqueia cadastros/recibos antigos; troca de tenant consulta namespace novo. Grant perdido, perfil/tenant inativo, link revogado/vencido ou emissor ausente impede captação. Erros seguem as categorias C07; respostas não expõem erro bruto de dependência.

[Testes emulados](../../functions/test/mandato-intake.integration.cjs) cobrem origem, repetição concorrente, quotas, consentimento/retirada, paginação, rotação, tenant/raiz/grants e ausência de efeitos em `users`, `people` e `sources`. Integração real da Callable, chave, QR visual, retenção e migração/ativação permanecem pendentes.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.

## Cadastro de liderança independente de conta

`createLeader` aceita `{version:1,action:'createLeader',fields,operationId}` e requer `politica.liderancas.write`. `fields` usa os mesmos campos declarados/validações de `saveLeader`, incluindo `name` e `active` obrigatórios. Não aceita ID, tenant, raiz, proprietário ou conta Auth. O servidor deriva ID estável de tenant/ator/UUID e raiz do contexto territorial; para ator sem raiz, a origem é sua própria raiz. Cria source e metadados C07 com revisão 1, recibo e auditoria na mesma transação. Não cria usuário ou vínculo Auth. Repetição exata concilia o resultado e revalida grant/raiz atuais; campos diferentes com o mesmo UUID conflitam. Inspeção usa `inspectOperation` existente. Diretório/projeções continuam removendo contatos; o cadastro é declaração do gabinete e não comprova mandato ou origem financeira.


## Apresentação do diretório no Stitch TEST

O Carômetro Stitch substitui a lista simples da prévia em `/political/carometro`, sob `political.leaders` e o grant de leitura. Usa a referência original com cards/lista, avatar de iniciais quando não há foto autorizada e perfil declarado aberto por `getLeader`. A fonte TEST acrescenta essa leitura fiel à projeção, com grant e tenant/raiz conferidos; nenhum contato privado é retornado. Backend real continua sujeito ao gate C07 e não é chamado pela prévia.

Os filtros remotos já contratados de cargo, partido, UF, código municipal e atividade são aplicados ao enviar o formulário e reiniciam a âncora. A busca textual é local à página e informa esse limite. `scanned` é quantidade de origens examinadas na janela, não total do diretório; página vazia com `nextAfterId` mantém continuação. Totais globais, fotos, filtro por vínculos e contagens de emendas/eventos/demandas não são inferidos do DTO. O Carômetro não depende de exercício e o seletor anual não aparece nessa rota.

“Nova Liderança” abre a etapa de cadastro com revisão e campos declarados C07, incluindo contatos opcionais protegidos pela ação de escrita, usando `createLeader` existente. Não inclui descrição livre de “Outra atuação”, fotos ou campos fora do contrato. Tenant, árvore e ID são derivados pela fonte; confirmação exige recibo compatível. Resultado incerto conserva operação/payload e bloqueia nova escrita até conciliação. O estado é sintético e vive somente na sessão da prévia.

O dossiê Stitch agora oferece perfil, consulta explícita de contatos, anotações, visitas, demandas, relações e históricos paginados. Recepção usa somente sua projeção mínima e registro de espera. A passagem das etapas políticas registra rotas, verificações e limites de cada etapa; valores direcionados, exportação do dossiê e ampliação da fila continuam fora desta adoção v1. Não houve ativação dos gates ou integração remota.

## Transições e histórico durável da recepção AP05

O [serviço de recepção](../../functions/src/mandato-reception.ts) integra as novas ações ao mesmo endpoint C07. Cada atendimento possui revisão própria, iniciada em 1; atendimentos legados sem revisão são interpretados como revisão 1. `transitionAttendance` exige UUID de operação, revisão esperada e estado de destino. O servidor aceita somente `waiting → called | withdrawn`, `called → completed | withdrawn`, `withdrawn → waiting`; `completed` é terminal. Liderança inativa não pode ser chamada, concluída ou recolocada.

`reason` é obrigatório, não vazio e de até 2.000 caracteres ao retirar; nas demais transições é rejeitado. Cancelar um diálogo não produz request. A transação atualiza atendimento, cria ocorrência imutável, recibo privado e auditoria sem copiar o motivo. Mesmo UUID e payload retornam o resultado original; outro conteúdo com o mesmo UUID ou revisão desatualizada retorna `aborted`. Retry deve manter UUID e payload, sem gerar nova ocorrência. O frontend congela os campos de uma operação incerta até conciliá-la pela repetição.

As ocorrências ficam em `mandatoPolitical/{tenantId}/leaderProfiles/{leaderId}/attendanceHistory/{occurrenceId}`, incluindo a criação inicial. `listAttendanceHistory` retorna `{version:1,leaderId,items,nextAfterId}` com no máximo 20 registros, em ordem decrescente de instante e ID. Cada item contém `id`, `attendanceId`, `fromState` (nulo na entrada inicial), `toState`, `reason` (nulo fora da retirada), `revision` e `createdAt` ISO. A justificativa existe somente nesse DTO e não é expandida implicitamente na fila, no perfil básico ou na auditoria. Duas retiradas separadas por recolocação conservam motivos e instantes distintos.

Leitura exige `politica.recepcao.history.read` e acesso atual ao gabinete/árvore/liderança. Mutação exige `politica.recepcao.manage`; permissão de leitura da fila não libera nenhum desses acessos. A fila devolve `state` e `revision` persistidos, sem motivo. Toda consulta e replay revalida a origem; mudança de vínculo territorial torna o histórico antigo indisponível para revisão administrativa em vez de reatribuí-lo silenciosamente. As regras privadas C07 continuam negando acesso direto ao Firestore.

[mandato-reception.integration.cjs](../../functions/test/mandato-reception.integration.cjs) usa perfis V2 e protege transições, motivo, duas retiradas, horários, paginação, disputa, replay, tenant, ramo e revogação. [ap456-operacional.spec.ts](../../frontend/e2e/ap456-operacional.spec.ts) verifica as entradas operacionais com respostas sintéticas; esses testes não comprovam implantação remota.
