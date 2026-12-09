# Contrato C11 v1 — Chat factual do gabinete

## Escopo desta entrega

O backend local oferece `mandatoAiChat`, Callable Firebase em `southamerica-east1`, para uma pergunta factual por chamada. O contrato v1 é **sem histórico persistido**: a interface mostra os turnos apenas na memória da página, mas cada nova pergunta é independente. Não há publicação, gravação de dados de negócio, acesso ao Storage ou envio de mensagens.

A Callable fica desativada por padrão por `MANDATO_AI_CHAT_ENABLED=false`. Usa `GEMINI_API_KEY` na origem protegida por ambiente e o modelo de `MANDATO_AI_CHAT_MODEL`, com padrão `gemini-4-hydrogen`. A integração usa a Interactions API do Gemini com `store:false`, chamada de função estruturada e retorno de resultado ao modelo, conforme a [documentação oficial do Gemini](https://ai.google.dev/gemini-api/docs/function-calling). Os passos originais do modelo são preservados no retorno da ferramenta; somente o texto final é exibido. A adoção do provedor está registrada no [ADR 036](../adr/ADR-036-gemini-chat-factual.md). Por decisão do [ADR 034](../adr/ADR-034-app-check-chat-ia.md), não exige App Check; Firebase Auth, permissão `orcamento.emendas.read` e flag de ativação continuam obrigatórios. Em HML, a verificação IAM invoker do serviço também está desativada para permitir que a Callable aplique a própria autenticação. Nenhuma credencial é entregue ao navegador ou ao modelo como argumento de ferramenta.

No espaço C02 v2, o destino `budget.assistant` aparece no módulo Orçamento somente quando a flag está ativa e a pessoa possui `orcamento.emendas.read`. A tela em `/emendas/assistente` usa a Callable e mostra a posição e as fontes da leitura. O acesso legado à Callable continua sujeito à mesma autorização, sem uma nova entrada de menu nesta versão.

Para testar sem navegar pelo produto, execute `npm run dev` e, depois que o servidor indicar que iniciou, copie `http://127.0.0.1:5173/ai-chat-test.html` para a barra de endereço do navegador local. Visualizadores embutidos podem bloquear endereços de loopback. A página usa Firebase Auth e a mesma Callable, mostra o resultado factual em “Ver dados e fontes da resposta” e mantém apenas os turnos na página. O HTML não consta nas entradas do build do Hosting.

## Entrada e resposta

Entrada: `{message:string}`. A mensagem deve ter 1 a 2.000 caracteres após validação; campos extras são recusados. O backend ignora qualquer tentativa de informar tenant, papel ou identidade parlamentar. Resposta: `{version:1,answer:string,tool:string,result:ReadToolResult,toolResults:{tool:string,result:ReadToolResult}[]}`. `answer` tem até 8.000 caracteres; `toolResults` preserva todas as leituras e suas evidências na ordem solicitada. `tool` e `result` preservam compatibilidade com os clientes anteriores e apontam para a última leitura diferente de `get_my_workspace`, ou para a primeira quando ela for a única.

`ReadToolResult` contém `status` (`ok`, `empty`, `partial`, `stale` ou `unavailable`), `data`, `asOf`, `evidence[]` e `warnings[]`. `evidence` identifica fonte e horários de consulta/sucesso quando disponíveis. Ausência de retrato e valores nulos não significam zero. Emendas exibem a posição do retrato materializado, não uma consulta remota nova. O resumo usa as métricas C05 e conserva `amount`, `knownAmount` e `coverage` separados.

## Ferramentas v1

| Ferramenta | Argumentos | Dados devolvidos |
| --- | --- | --- |
| `get_my_workspace` | `{}` | Nome do gabinete e identidade parlamentar pública persistida. |
| `get_budget_summary` | `{year:integer}` | Contagem de emendas e métricas C05 do exercício, sem contribuições individuais. |
| `search_amendments` | `{year:integer,page:integer}` | Uma página de até 20 emendas, código, RP, situação de pagamento e métricas selecionadas. `total` e `hasMore` vêm da busca autorizada. |

Os anos vão de 2009 ao ano corrente e as páginas de 1 a 10.000. `tenantId`, código do autor, filtros livres, URLs, caminhos de Firestore e ações de escrita não fazem parte dos argumentos. A Callable aceita até três chamadas de leitura por pergunta, valida todas antes da execução e reautoriza cada leitura. IDs de chamadas repetidos, excesso ou ferramenta fora da lista são recusados, conforme o [ADR 037](../adr/ADR-037-leituras-multiplas-chat-factual.md).

## Autorização e falhas

Exige Firebase Auth, gabinete Mandato ativo e permissão `orcamento.emendas.read`. O backend resolve o vínculo e a política C02 na leitura inicial, antes da ferramenta e antes de devolver a resposta. A busca também passa pela autorização própria de `manageAmendments` e confere o parlamentar do tenant. Mudança de gabinete ou identidade durante a pergunta aborta a resposta. Acesso de plataforma ou suporte não cria um gabinete implícito.

Entradas e argumentos inválidos retornam `invalid-argument`; acesso negado segue a política Mandato; flag ou credencial ausente retornam `failed-precondition`; indisponibilidade do modelo retorna `unavailable`. Falhas de fonte são apresentadas como cobertura parcial, retrato vencido ou indisponível conforme a busca canônica, sem fabricar ausência de emenda ou pagamento.

## Limites e próximo passo

A versão Gemini foi implantada em HML, a chave foi substituída e o modelo respondeu a uma consulta autenticada sobre o gabinete. A consulta autenticada de resumo de emendas motivou a alteração do limite de ferramentas; sua validação após a correção ainda precisa ocorrer. A decisão de produto sobre histórico, retenção e tratamento de dados pessoais permanece pendente. O mapa e as próximas ferramentas estão em [Mapa do backend](../ai-chat-backend-map.md). A semântica do orçamento é a do [C05](mandato-prime-budget-contract.md); isolamento e evidência seguem [Modelo de segurança](../security-model.md) e [ADR 006](../adr/ADR-006-evidencia-de-fontes-oficiais.md).
