# Integrações

O inventário detalhado de endpoints, arquivos materializados, coleções intermediárias e telas consumidoras está no [Mapa de fontes e linhagem de dados](data-lineage.md). Este documento mantém as regras normativas das integrações; o mapa mantém a rastreabilidade ponta a ponta.

## Política comum

Toda integração deve ter proprietário funcional, autenticação protegida, timeout, tratamento de paginação, limite de volume, comportamento de falha e fonte identificável. Uma fonte indisponível gera resultado parcial explícito; não autoriza inventar, completar ou afirmar ausência de dados.

| Integração | Uso | Autenticação/configuração | Comportamento crítico |
| --- | --- | --- | --- |
| Firebase Auth | sessão dos usuários | projeto Firebase | perfil persistido ainda precisa ser validado |
| Firestore | dados operacionais | Auth no cliente; Admin SDK no backend | isolamento por `tenantId` |
| Cloud Storage | propostas/documentos públicos arquivados | backend | acesso direto bloqueado |
| Banco do Brasil | Pix, lotes, conferência e webhook | configuração cifrada por tenant, certificado e segredos | aceite técnico não é pagamento concluído |
| TSE | candidatos, resultados, propostas e fotos | fonte pública | validar eleição, cargo, território e identificador |
| Câmara dos Deputados | agenda, discursos, proposições e notas | fonte pública | paginação e cobertura parcial explícitas |
| Senado Federal | agenda, pronunciamentos e processos | fonte pública | paginação e cobertura parcial explícitas |
| Portal da Transparência | execução/pagamentos de emendas | token protegido | fase/documento não prova crédito em conta |
| SIOP | orçamento, autoria e remanejamentos | CPF/senha cifrados ou token legado | sessão em memória; não registrar resposta de login |
| Transferegov | planos, documentos, programas, chamamentos, prazos e elegibilidade | fonte pública | não somar valores sem semântica compatível; RP inferido deve ser sinalizado |
| InvestSUS/FNS | recursos de saúde com rota setorial confirmada | token cifrado por tenant | exigir código oficial completo; falha parcial preserva snapshot e não confirma ausência nem pagamento |
| FNAS e FNDE | repasses da assistência social e programas educacionais | `not_connected`: contrato oficial de API de emendas não confirmado | painéis públicos não bastam para vínculo automatizado pelo código completo |

## Viabilidade das fontes setoriais de emendas — 12/11/2026

| Rota | Evidência oficial | Contrato e conclusão |
| --- | --- | --- |
| Assistência social | [Portal de Dados do FNAS](https://paineis.mds.gov.br/public/extensions/RFF/RFF.html); [orientação sobre EstruturaSUAS e repasses](https://fnas.mds.gov.br/novo-fluxo-para-execucao-financeira-de-emendas-parlamentares-no-suas/) | O painel público mostra repasses fundo a fundo, mas essas páginas não publicam endpoint de API, autenticação, paginação, limites ou esquema verificável para código completo da emenda, beneficiário, fundo, proposta, instrumento, situação e tipo de valor. FNAS fica `not_connected`; cadastro no EstruturaSUAS não comprova repasse ou pagamento. |
| Educação | [FNDE — SIMEC](https://www.gov.br/fnde/pt-br/assuntos/sistemas/simec); [dados abertos do FNDE](https://www.gov.br/fnde/pt-br/acesso-a-informacao/dados-abertos) | O nome oficial do fundo é **Fundo Nacional de Desenvolvimento da Educação (FNDE)**. “FDES” não foi confirmado como sigla desse órgão ou API de emendas. Essas páginas não publicam contrato de API com endpoint, autenticação, paginação, limites e código completo da emenda. FNDE fica `not_connected`. |

Os conectores genéricos anteriores aceitavam URLs institucionais configuradas sem contrato oficial versionado. Snapshots `estruturasuas` e `simec-fnde` permanecem como evidência histórica, com os identificadores originais; não atestam consulta ao FNAS ou a uma API de emendas do FNDE.
| Meta WhatsApp | mensagens, templates, webhook e status | tokens/segredos protegidos | validar assinatura e consentimento/destino |
| Meta Instagram | métricas e snapshots | OAuth/segredos protegidos | vínculo com tenant e validade do token |
| OpenAI/Workers AI | classificação, análise e transcrição | chave protegida | limitar dados enviados e validar saída |

## Regras de implementação

- Nunca confiar em nome livre quando existe identificador oficial.
- Persistir a origem, o identificador externo e o instante de coleta quando necessário à auditoria.
- Separar erro de autenticação, indisponibilidade, limite, resposta vazia e dado ausente.
- Não repetir automaticamente operações com efeito financeiro sem idempotência.
- Aplicar deduplicação em webhooks, notificações e lotes.
- Não registrar tokens, senhas, certificados, payloads pessoais completos ou respostas de login.
- Testes externos devem usar credenciais e destinatários de teste autorizados.

## Plataforma de contratos por ambiente

A ação `syncContractRosterFromPlatform` preserva a autorização administrativa e exige `CONTRACT_ROSTER_SYNC_URL` no runtime das Functions do projeto selecionado. Sem endpoint explícito, projeto registrado ou URL válida, a operação retorna `failed-precondition` antes de ler `FINANCE_SYNC_TOKEN` ou emitir HTTP. Não existe fallback para a plataforma de produção.

O endpoint deve usar HTTPS, caminho exato `/api/integrations/campaign/roster-sync`, sem credenciais na URL, porta alternativa, query ou fragmento. Sua origem deve ser um site de Hosting registrado para o próprio projeto ou uma origem externa explicitamente aprovada em `functions/src/firebase-environments.json`. Apenas produção possui a origem externa histórica `https://landing-page-ulissis.web.app`; homologação não pode usá-la nem por override. Configurar a variável de ambiente não amplia a lista de origens aprovadas.

O POST usa somente o segredo do ambiente e não segue redirecionamentos. Um endpoint de contratos em homologação ainda precisa ser disponibilizado e comprovado; não foi inventado um serviço externo equivalente. Os sites de Hosting registrados delimitam propriedade do destino, mas não comprovam que a rota de contratos está implantada. Inclusão de outra origem exige evidência de associação ao ambiente e revisão do registro versionado, nunca uma variável livre de bypass.

Configure valores públicos em `functions/.env.<projectId>` conforme `functions/.env.example` antes de uma publicação autorizada, sem copiar credenciais entre projetos. `FINANCE_SYNC_TOKEN` continua no Secret Manager daquele ambiente. Implementação: `functions/src/contract-roster-sync.ts` e delegação em `functions/src/index.ts`; regressões: `functions/test/contract-roster-sync.test.cjs`.

## Endereço do webhook WhatsApp

A interface deriva `assistantWhatsAppWebhook` de `firebaseApp.options.projectId`, validado na configuração do frontend, e da região `southamerica-east1`. Não oferece URL fixa de produção na homologação nem fabrica endereço para projeto desconhecido. A URL exibida não comprova que a Function foi publicada ou que a integração Meta está configurada; esses pré-requisitos continuam externos. Implementação: `lib/firebase-endpoints.mjs` e `app/whatsapp-assistant-settings.tsx`.

## Google News RSS — Notícias na web

Integração opcional do [Módulo Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4), separada da comunicação oficial Câmara/Senado/STF. Consulta exclusivamente `https://news.google.com/rss/search`, com `hl=pt-BR`, `gl=BR`, `ceid=BR:pt-419` e `q` formado pela frase entre aspas do nome persistido do parlamentar, `after:YYYY-MM-DD` e `before:YYYY-MM-DD`. Não há filtro de localidade. `before` recebe o dia seguinte ao fim solicitado, pois é exclusivo; os metadados retornados são também filtrados pelo dia UTC da publicação dentro do período inclusivo validado (até 32 dias reais).

- Apenas metadados: título, data, link Google News e veículo. Descrição/conteúdo do artigo não integra a resposta; HTML de título/veículo é convertido em texto com Cheerio, sem execução ou renderização HTML.
- Endpoint não configurável pelo cliente; redirecionamentos do fetch são rejeitados. Nenhum link de item, veículo ou artigo é acessado ou resolvido. Links retornados precisam ser HTTPS de `news.google.com/rss/articles/`, sem credenciais ou porta alternativa.
- Timeout de 18 segundos, limite de 2 MB do corpo e 100 itens por feed; exceder limites gera erro explícito. Não há paginação ou garantia de cobertura histórica/exaustiva.
- Exige MIME XML/RSS, XML bem formado e estrutura RSS 2.0; rejeita DTD/entidades declaradas, campos obrigatórios inválidos e links inesperados. XML é processado por `fast-xml-parser` já existente, sem novas dependências.
- HTTP/rede/redirecionamento/timeout retornam `unavailable`; formato inválido retorna `data-loss`; volume excedido retorna `resource-exhausted`. RSS válido sem itens é sucesso vazio, sem inferir ausência factual de notícias.
- Proveniência persistida no cache inclui fonte, URL do feed, frase/período, identidade resolvida e instante de sucesso. Não há armazenamento de RSS bruto ou artigos. O cache limita o resultado normalizado a 800.000 bytes UTF-8 serializados; os limites de 100 itens e comprimento de campos sozinhos não garantem documento menor que 1 MiB, especialmente com Unicode. Exceder o orçamento retorna `resource-exhausted`, preservando o último sucesso, sem truncamento silencioso.
- Reutilização e concorrência seguem a [política de cache do Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4); estrutura e retenção estão no [Modelo de domínio](domain-model.md#cache-de-notícias-na-web). Disponibilidade e formato do feed externo podem mudar; a integração não pressupõe SLA nem confirma a identidade de pessoas mencionadas nas notícias.

## Assistência IA de emendas

`functions/src/amendment-assistance.ts` reutiliza `legislativeAI` de `functions/src/whatsapp-assistant.ts`, com a configuração protegida existente de conta e token Workers AI. Não exige nova chave no navegador. O modelo utilizado é `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, com orçamento de saída de 2.500 tokens herdado do adaptador. O envio ocorre somente na geração autorizada; leituras de assistência salva não chamam o provedor.

O prompt recebe a emenda normalizada persistida, suas evidências e cobertura/frescor, sem credenciais ou configuração do cliente. Trata registros como dados não confiáveis, não como instruções. A saída precisa ser JSON válido com texto e referências pertencentes ao conjunto enviado; saída inválida ou falha do provedor gera erro, sem fallback heurístico. O texto é orientação revisável, não confirmação financeira ou jurídica. Limites, autorização e política de persistência estão no [Módulo Emendas](modules/amendments.md#assistência-ia-sobre-o-retrato-da-emenda).

## Fonte normativa por área

- Emendas e pesquisa: [Módulo Emendas](modules/amendments.md).
- Pagamentos BB: [Módulo Financeiro](modules/finance.md).
- TSE e atividade pública: [Módulo Mandato](modules/mandate.md).
- Meta/WhatsApp: [Módulo Comunicação](modules/communications.md).
- Evidências datadas: [Registro de validações](validation-log.md).
