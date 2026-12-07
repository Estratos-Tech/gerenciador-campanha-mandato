# Mandato Prime — superfícies C06 a C09

## Autorização e fronteira

O avanço contínuo foi autorizado pelo usuário em 2026-12-04: “remova a exigencia explciita e faça tudo até o final”. A exigência de aprovação explícita entre telas foi removida do [AGENTS.md](../../AGENTS.md#avanço-do-frontend-por-etapa). Isso não registra aceite visual individual, aprovação do ADR 020, ativação de famílias, commit, push ou deploy.

Estas superfícies React/Vite adotam os contratos v1 disponíveis. São prévias sintéticas no mesmo workspace da produção legislativa. Não substituem os fluxos legados nem conectam automaticamente as Callables desativadas a produção.

## Superfícies implementadas

| Rota | RF / contrato canônico | Interface |
| --- | --- | --- |
| `/propostas/minutas` | RF-20 · [C06](mandato-prime-legislative-contract.md#minuta-interna-rf-20) | Lista por estado, criação/edição em modal, revisão otimista, arquivo como estado interno, histórico imutável paginado e leitura literal do corpo. Referências opcionais por IDs de pesquisa salva são validadas no servidor. |
| `/propostas/monitores` | RF-21 · [C06](mandato-prime-legislative-contract.md#monitor-temático-rf-21) | Configuração de tema, habilitação, execução explícita, baseline, cobertura por fonte, agenda e alterações internas paginadas. Sem transporte externo. |
| `/liderancas` | RF-22/23 · [C07](mandato-prime-political-contract.md) | Diretório de origens existentes, filtros declarados, perfil, edição com revisão, leitura/edição de contatos sob grant próprio, notas paginadas, visitas, demandas e vínculos autorizados. Não cria origens, contas ou convites. |
| `/recepcao` | RF-24 · [C07](mandato-prime-political-contract.md#recepção-mínima-rf-24) | Lista mínima e fila paginadas, registro idempotente de espera. Sem contatos, partido, finanças ou notas. |
| `/eventos` | RF-26/27/28 e preparação RF-29 · [C08](mandato-prime-events-contract.md) | Cadastro/edição em modal, inscrições paginadas, check-in, convite opaco com QR, acervo privado, declaração de imagem e preparação/cancelamento de aviso fixo por canal. |
| `/inscricao` | RF-27 · [C08](mandato-prime-events-contract.md#consentimentos-repetição-e-presença) | Formulário por convite, quatro escolhas explícitas com opcionais desmarcadas, contatos condicionados ao canal, conciliação pelo mesmo ID, gestão de retirada/revogação. Tokens só na memória/fragmento; sem persistir contatos no navegador. |
| `/relatorios` | RF-30/31 · [C09](mandato-prime-briefs-contract.md) | Recorte por exercícios/território, referências opcionais de eventos/produção salva, resumo factual, relatório imutável, download TXT/JSON/PDF verificado por SHA-256 e fila de exportação com consulta/cancelamento/link temporário. |
| `/coach` | RF-18 · [C09](mandato-prime-briefs-contract.md#coach-com-priorização-assistida-por-ia) | Seleção de exercícios/território/foco, perguntas citadas, modalidade e insuficiência explícitas; nenhuma ação de domínio executada. A fixture não chama modelo. |

O DTO interno de `getEvent` e `listEvents` inclui adicionalmente `publicRegistrationEnabled`, já persistido pelo backend, para não substituir silenciosamente a política de inscrição ao editar. A projeção pública não expõe esse controle administrativo.

## Componentes e estado

[ContractFrame e componentes compartilhados](../../components/prime/contract-workspace.tsx) reutilizam ConsoleTemplate, tema, Button/Input, Dialog, origem espacial, fechamento com conteúdo preservado e tokens semânticos existentes. Cards usam vidro, sombra suave e elevação discreta com preferência de movimento reduzido. Layouts têm uma coluna no celular; formulários e corpos mantêm quebras de linha e não executam HTML.

O [adaptador de fronteira](../../lib/mandato-workbench.ts) define tipos/guards. Requests não incluem tenant, UID, papel ou privilégio. O escopo local controla a apresentação; autorização efetiva continua no backend. Troca de usuário, gabinete, identidade, exercícios ou grants desmonta o estado anterior. Negação recebida remove todo o conteúdo privado da superfície. Listagens cancelam a aplicação de respostas tardias.

Gravações usam IDs de operação novos e revisão vigente. Resultado incerto bloqueia nova operação até consulta de recibo. Os serviços que expõem inspeção mantêm apenas serviço/ID pendentes em sessionStorage, sob chave do contexto, sem corpo, contatos ou tokens; o bloqueio sobrevive a fechar/reabrir modal e recarregar a página. `unknown` não libera nova gravação. Arquivo/foto e preparação de aviso conciliam a mesma operação enquanto seu formulário estiver aberto; não há alegação de recuperação de upload/preparação após perda da sessão local.

Paginação de listas respeita âncoras, sem total inventado. Histórico de minutas tem continuação por revisão. Históricos de visitas/demandas/vínculos também têm continuação explícita por revisão.

## Fixtures e verificações

A prévia usa [mandato-legislative.tsx](../../tests/fixtures/mandato-legislative.tsx) com [fonte sintética C06–C09](../../tests/fixtures/mandato-contract-source.ts). Os dados ficam em memória, reiniciam com recarga e não são material de homologação. O convite sintético deve ser aberto na mesma SPA para conservar o evento em memória. A fila sintética permite consulta/cancelamento e explicita ausência de Storage; não inventa assinatura, transporte ou link privado.

Testes programados em [workbench-cases.mjs](../../tests/mandato-ui/workbench-cases.mjs) cobrem desktop/celular e ambos os temas, minutas/histórico, declarações e revisão compartilhada, inscrições/check-in, consentimentos/retirada, avisos sem transporte, relatório/download/fila, Coach sem contexto, leitura sem escrita, negação, projeção inválida e conciliação de gravação incerta. Rodar com o [runner E2E](../../tests/mandato-ui/README.md). Testes sintéticos não comprovam integração Firebase, App Check, IAM, fonte oficial, modelo, scheduler ou envio real.

## Limites que permanecem

Integração e homologação reais, convergência/ativação C02, cadastro/QR do assessor, mapa eleitoral e recortes sem contrato próprio fechado, transporte/verificação de contato, pesquisas livres, busca facial, narrativas generativas e retenção operacional continuam pendentes nas fontes canônicas. O término da fila de superfícies disponíveis não equivale à conclusão integral dos 31 RFs ou à implantação do produto.
