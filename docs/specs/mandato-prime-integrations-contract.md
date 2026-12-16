# Mandato Prime — integrações e saúde de fontes C03

## Estado da entrega local

O C03 cobre RF-05 e RN-11. A Callable `mandatoIntegrations` registra leitura de saúde, teste de conexão e gravação de credenciais SIOP GraphQL. Ela exige governança C02 preparada e o parâmetro `MANDATO_INTEGRATIONS_ENABLED`, cujo padrão é `false`. A leitura separa a última tentativa do último retrato válido. O teste usa a credencial da conta autenticada, conforme o [ADR 062](../adr/ADR-062-credencial-siop-por-usuario.md). A ativação em ambiente remoto e a homologação com fonte oficial seguem pendentes.

## Modos do SIOP e credenciais

| Modo | Autenticação e situação |
| --- | --- |
| Coleta pública em fontes oficiais | Portal da Transparência, Transferegov e Parcerias seguem o modo principal do [ADR 015](../adr/ADR-015-emendas-fontes-publicas.md). Disponibilidade e cobertura são independentes dos complementos. |
| `siop_graphql` | A API de Orçamento Impositivo usa token Bearer. O conector atual obtém esse token com CPF e senha ou usa o token legado. Permissões da conta limitam o acesso à API. [Manual da API de Orçamento Impositivo](https://www1.siop.planejamento.gov.br/siopdoc/doku.php/orientacoes_de_acesso) |
| `siop_soap` | A orientação oficial de Web Services de produção prevê certificado A1 ICP-Brasil de máquina cliente. O produto ainda precisa de um conector e de homologação para esse modo. Na primeira projeção aparece como `not_supported`. [FAQ oficial de Web Services](https://www1.siop.planejamento.gov.br/siopdoc/doku.php/faq:web-services) |

O GraphQL usa envelope privado por UID e gabinete em `mandatoGovernance/{tenantId}/siopCredentials/{uid}`. O backend resolve ambos pela sessão e mantém a chave de proteção fora do banco, conforme [Integrações](../integrations.md#cadastro-do-painel-máscara-e-falha-de-descriptografia). A primeira gravação pessoal retira a credencial compartilhada anterior do envelope do gabinete sem copiá-la para nenhuma conta. O A1 usado pelo conector bancário possui a própria finalidade. Um futuro cadastro A1 para SOAP precisa de escopo e revisão próprios, validação de cadeia, proteção criptográfica e evidência de autorização da fonte. A interface oferece configuração e teste apenas para modos suportados.

## Contrato de leitura

- Nome lógico `mandatoIntegrations`, ação `{version:1,action:'getHealth',year}`.
- A autorização exige sessão Firebase, vínculo persistido com gabinete ativo, governança pronta e `gabinete.integracoes.read`. O cliente envia o exercício inteiro entre 2009 e o ano corrente UTC. A leitura usa a autoria que o coletor confirmou na LOA para aquele exercício e confere se a identidade parlamentar continua a mesma. Gabinete e autoria são resolvidos no servidor.
- Resposta `{version:1,year,graphqlRevision,sources:[{source,credential,lastAttempt,lastGoodSnapshot}]}`. O catálogo v1 contém `transparencia`, `transferegov`, `parcerias`, `siop_graphql` e `siop_soap`. `graphqlRevision` e o estado da credencial SIOP pertencem exclusivamente à conta autenticada; sem cadastro pessoal ou permissão de gestão, a revisão vale `null`.
- `credential` pode indicar `not_required`, `not_configured`, `configured`, `unavailable`, `unknown` ou `not_supported`. No GraphQL, `configured` indica que a revisão ativa contém configuração de acesso. Modo público indica `not_configured` para a conexão ativa. Configuração enriquecida cuja revisão ainda não tem metadado validado fica `unknown`. O resultado da coleta pertence a `lastAttempt`.
- `lastAttempt` contém `{status,checkedAt}` ou `null`. Estados conhecidos são `ok`, `partial`, `error`, `unavailable` e `not_linked`.
- `lastGoodSnapshot` contém `{successAt,sourcePublishedAt}` ou `null`. Posição de publicação ausente vira `null` mesmo com sucesso conhecido. Falha ou expiração da credencial preserva a evidência anterior daquele mesmo recorte.
- O handler usa `AUTH_REQUIRED`, `ACTION_FORBIDDEN`, `INVALID_REQUEST`, `POLICY_UNAVAILABLE` e `DEPENDENCY_UNAVAILABLE`. O erro bruto do provedor, credenciais, payloads e caminhos privados ficam no backend.

O [adaptador Firestore](../../functions/src/mandato-integrations.ts) lê apenas os campos necessários em uma transação somente leitura. Ele usa os metadados produzidos no [cache do coletor de emendas](../modules/amendments.md). Registros legados sem prova de autoria e do último sucesso entram após uma nova coleta. Por fonte, as tentativas parciais, com erro ou sem integração ativa preservam juntos o horário e a posição de publicação do último sucesso do mesmo recorte. Datas sem fuso explícito ficam sem horário de publicação, enquanto datas que a fonte publica com precisão de dia preservam esse formato.

## Teste de conexão GraphQL

- Ação `{version:1,action:'testConnection',source:'siop_graphql',year,revision}`. Usa a revisão retornada em `graphqlRevision` na saúde. Exige `gabinete.integracoes.manage`, configuração autenticada e autoria confirmada pelo monitor no exercício. O cliente envia somente esses cinco campos.
- A consulta usa apenas a credencial pessoal da conta autenticada e verifica se a API de itens responde para a autoria e o exercício autorizados. Uma lista vazia válida confirma que a consulta foi aceita. Esse resultado só descreve acesso à API. Nenhuma linha é devolvida ao cliente ou publicada como evidência de coleta.
- Resposta `{version:1,source:'siop_graphql',year,revision,status,checkedAt}`. Estados são `ok`, `provider_error`, `not_configured` e `credential_unavailable`. O backend usa o envelope cifrado do próprio gabinete e converte falhas em estados sanitizados.
- A reserva transacional admite um teste por minuto por gabinete. Antes de devolver o resultado, o backend revalida vínculo, permissão, revisão e autoria. `RATE_LIMITED`, `REVISION_CONFLICT` e `SCOPE_UNAVAILABLE` identificam os bloqueios adicionais.

## Gravação de credenciais GraphQL

- Ação `{version:1,action:'saveCredentials',source:'siop_graphql',year,revision,activateEnriched,credential}`. Exige `gabinete.integracoes.manage` e autoria confirmada para o exercício. A revisão deve coincidir com a configuração persistida. Use `null` somente no cadastro inicial sem revisão.
- `credential` recebe `{method:'login',cpf,password}`, `{method:'token',token}` ou `{method:'clear'}`. A substituição remove o método anterior do SIOP. A remoção limpa os dois métodos do SIOP e mantém as demais configurações do envelope e o modo autenticado.
- O cadastro ou a substituição exige `activateEnriched:true`; a remoção exige `activateEnriched:false`. Essas ações afetam apenas a credencial da conta autenticada. O monitor agendado não usa credencial pessoal. A coleta pública segue disponível.
- Resposta `{version:1,source:'siop_graphql',revision,credential}`. O estado `configured` indica cadastro pessoal. Use o teste de conexão para verificar acesso. Envelope cifrado, nova revisão, metadado sanitizado e registro de auditoria são gravados na mesma transação. A revisão anterior recusa reaplicação concorrente. O servidor preserva os registros e o retrato da coleta.
- `REVISION_CONFLICT`, `SCOPE_UNAVAILABLE`, `SOURCE_MODE_REQUIRED` e `COLLECTION_IN_PROGRESS` identificam os bloqueios da gravação. Chave ausente e falha de descriptografia seguem o [contrato de proteção de credenciais](../integrations.md#cadastro-do-painel-máscara-e-falha-de-descriptografia).

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.
