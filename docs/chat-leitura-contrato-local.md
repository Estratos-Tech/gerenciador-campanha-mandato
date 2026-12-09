# Chat de leitura — contrato da implementação local

Estado em 09/12/2026: implementação preparada em `codex/chat-leitura-site-whatsapp-20261209`, sobre `347f3606da5bb3ea26c539467d67ceff84aa4441`. O solicitante autorizou posteriormente publicar essa nova branch para revisão, sem merge ou ativação remota. O [registro de validações](validation-log.md) distingue testes simulados, emulador e verificação visual. O [plano aprovado](chat-whatsapp-leitura-plano-local.md) registra a origem do pedido. Publicar o código não habilita Gemini/Meta nem conclui a validação visual autenticada.

## Superfícies e execução

A SPA inclui **Assistente**, rota `/assistente`, com perguntas independentes, limpeza/cancelamento, avisos e dados usados na resposta. O cliente envia apenas `{action: 'readChat', message}` à Callable existente `createPerson`. Identidade vem de `request.auth`, nunca de tenant/UID fornecido pela IA ou pelo payload. O componente não abre listeners de todas as coleções. A conversa mantém até dez perguntas/respostas somente na RAM da página; trocar de gabinete, sair da tela, limpar ou atualizar descarta esse estado. Cancelar na Callable impede a exibição tardia; o transporte Callable não cancela uma execução já recebida pelo servidor, que continua sujeita ao prazo do backend.

O worker WhatsApp reaproveita a vinculação consentida telefone → usuário. Quando `WHATSAPP_READ_CHAT_ENABLED=true`, perguntas passam pelo mesmo motor de leitura do site. Rejeição, erro de IA ou ferramenta inválida não cai no fluxo legado de criação de agenda. O perfil é revalidado antes das leituras, ao concluir e imediatamente antes do envio. Com a flag desligada, o fluxo legado continua vigente; sua remoção não faz parte desta entrega.

`MANDATO_AI_CHAT_ENABLED=true` habilita o novo caminho do site. Ambas as flags ficam desativadas por padrão. `GEMINI_API_KEY` é segredo exclusivamente do backend e `MANDATO_AI_CHAT_MODEL` deve ser definido explicitamente; não há modelo ou provedor alternativo automático. As Functions só vinculam esse segredo quando o respectivo caminho está habilitado. Não habilitar as flags sem a preparação operacional e aprovação de publicação.

## Ferramentas e limites

| Ferramenta | Leitura e limite |
| --- | --- |
| `get_my_workspace` | Projeção pública do próprio gabinete, sem credenciais ou cadastro completo de pessoas. |
| `consult_records` | Reutiliza filtros e leitores de registros internos autorizados do WhatsApp legado. Exclui pesquisa salva, propostas TSE arquivadas, comunicação pública, mapa público de mandato, emendas legadas e agenda externa; esses caminhos têm retenção/incompatibilidades próprias. Agenda é interna. Até vinte registros, textos limitados e aviso explícito quando há corte; não representa total global. |
| `get_budget_summary` | Contagem/cobertura de retrato materializado já existente, do exercício e código de autor cadastrados. `metrics:null`: este adaptador **não calcula totais financeiros globais**. |
| `search_amendments` | Página de vinte registros ativos do mesmo retrato; confere identidade de autor/ano também no intervalo dos IDs. Não atualiza fontes nem cria retrato. |
| `get_proposition` | Detalhe e movimentos oficiais da Câmara ou Senado por ID, reutilizando o serviço existente. Até vinte movimentos/trechos na resposta, com aviso de limite. Não prepara proposições internas. |
| `search_official_sources` | Consulta nova de uma fonte, temas e período explícitos, até 31 dias de diferença entre início/fim. Reutiliza conectores existentes; até dois lotes e vinte registros na resposta. Cobertura pendente continua parcial. Encerra e descarta o serviço/cursor ao terminar ou cancelar. |

Cada pergunta tem até 2.000 caracteres, até três ferramentas, validação do conjunto inteiro antes da primeira leitura e autorização atualizada antes de cada operação. IDs duplicados, ferramenta de escrita, campos desconhecidos ou alteração do escopo são recusados. Não há ferramenta para escolher tenant, coleção arbitrária, URL de download, comando ou segredo. O prazo total é de 120 segundos; cada interação Gemini tem limite de 25 segundos. Há limite local de oito perguntas simultâneas por instância, uma por usuário; isso não é um rate limit distribuído.

As projeções de registros têm orçamento de aproximadamente 22 mil caracteres por resultado, vinte linhas e 500 caracteres por campo textual. A consulta estruturada retorna `ok`, `empty`, `partial`, `stale` ou `unavailable`, dados, posição, fontes e avisos. Falha de fonte ou configuração ausente não confirma vazio/valor zero. O site exibe todos os resultados de ferramentas e seus avisos separadamente do resumo da IA. WhatsApp envia um resumo textual limitado ao canal, com cobertura, posição e fontes; a tela do módulo continua necessária para consulta extensa.

## Matriz de autorização e compatibilidade

- **Perfis legados:** reutilizam `linkedModules` e os leitores existentes, incluindo o recorte territorial/usuário já aplicado por esses leitores. O catálogo de registros do chat é reduzido aos leitores compatíveis com consulta sem arquivamento/cache documental. Pesquisa/tramitação e orçamento têm ferramentas separadas; não há promessa de adaptação de todos os dezessete módulos legados. O telefone é um meio de autenticação do mesmo login, não uma concessão paralela de permissões. A presença de um módulo no catálogo não comprova disponibilidade de fonte ou dados.
- **C02 v2:** a autorização canônica é resolvida em transação somente de leitura. Nesta implementação, somente `orcamento.emendas.read` está adaptada às ferramentas de orçamento. Outros grants C02 não são convertidos em acesso a coleções legadas; são recusados. Não se trata de migração completa da navegação ou de todos os módulos da developer.
- **Suporte/plataforma:** não recebe acesso implícito aos gabinetes. Perfil/tenant inativo, onboarding, consentimento revogado, vinculação divergente e mudança de revisão interrompem a resposta.

Os auxiliares `mandato-authorization`, `mandato-page-cursor`, `mandato-policy`, `mandato-policy-v2`, `mandato-plan-entitlements`, `mandato-platform-support` e `mandato-permission-catalog` foram reaproveitados da revisão `a754cf337c35760c246baa855cc32073fe48b866` da developer para a leitura C02. Nenhuma operação administrativa desses auxiliares foi exposta como ferramenta do chat ou nova Callable.

O backend `mandatoAiChat` descrito no C11 da developer não foi localizado no código das revisões verificadas. A implementação foi reconstruída localmente, preservando o envelope `version`, `answer`, `tool`, `result`, `toolResults`, mas usa a action **`createPerson/readChat`**. Não substitui uma Function remota, não constitui implementação integral de C05/C11 e não altera a exceção de App Check descrita para outro endpoint. O protocolo MCP e acesso por clientes externos continuam sem decisão; function calling interno não é um servidor MCP.

## Provedor, dados e retenção

O adaptador Gemini usa Interactions API, origem fixa oficial, chave no header, `store:false` e duas interações sem histórico remoto referenciado: seleção das ferramentas e resumo com todos os resultados. A segunda interação proíbe novas ferramentas. Respostas inválidas, excessivas, cota e indisponibilidade geram erros controlados, sem registrar corpo de resposta/chave. A compatibilidade real do modelo configurado em HML permanece por validar; os testes atuais usam transporte simulado conforme decisão do solicitante.

As perguntas e projeções necessárias à resposta serão enviadas ao provedor quando o caminho real estiver habilitado. `store:false` não é uma declaração de retenção zero de toda a infraestrutura do fornecedor. O resumo é texto gerado por IA, não uma prova de exatidão; os dados e avisos estruturados são apresentados para conferência. Pagamento registrado não comprova crédito bancário ou entrega física.

Documentos oficiais, resultados e checkpoints do novo fluxo ficam em RAM durante a pergunta e são descartados, sem pesquisa salva ou fallback silencioso para histórico. Dados operacionais existentes são apenas lidos. O worker WhatsApp conserva o mecanismo operacional existente de fila/deduplicação/entrega e limpeza do conteúdo; portanto, o produto integrado ao WhatsApp **não é inteiramente sem banco**. Isso não autoriza gravações remotas nesta etapa local. A cópia da mensagem entregue pela Meta/aparelho do destinatário é outra fronteira de retenção.

## Como experimentar localmente

`npm run preview:monitor -- --port 4176` disponibiliza `http://127.0.0.1:4176/`. Escolha **Chat do site (simulado)** ou **WhatsApp (simulado)** e pergunte “Minha agenda e as emendas de 2026”. “Agende uma visita” demonstra a recusa de escrita. Ambos usam o mesmo motor e o adaptador Gemini com transporte fictício, sem chave, banco ou mensagem real. Os dados e o banner identificam a simulação. Apenas loopback/origem exata são aceitos pelo endpoint de demonstração.

No site completo, `npm run preview:site` usa a configuração pública explícita de HML já exigida pela prévia, mantém login real e oferece `/assistente`. Exclusivamente nessa prévia de desenvolvimento, a rota de chat devolve a mesma simulação, após autenticação do usuário. Isso não comprova operação do chat com Gemini ou WhatsApp reais; o fluxo visual autenticado exige validação separada do usuário. O ensaio isolado permite testar sem acesso à configuração protegida de HML.

Antes de validar remotamente: aprovação de branch/publicação, configuração protegida do modelo/chave, revisão de permissões/grants necessários, conta de teste consentida e autorização específica para envio Meta. Antes de concluir o cartão MCP, confirmar com Davi se o protocolo é requisito; não marcar implementação de protocolo como pronta com base nesta simulação.
