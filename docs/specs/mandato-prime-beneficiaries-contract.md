# C04-B1 v1 — Perfil de beneficiário e filtros de vínculos

> A fixture, o componente de emenda e o adaptador Stitch citados abaixo ainda não estão versionados nesta revisão. Os registros de verificação descrevem uma prévia local.

## Escopo e revisão

Contrato de apresentação RF-15, RF-11 e RN-02/03/07, baseado nas operações existentes de [amendments.ts](../../functions/src/amendments.ts) e nos DTOs de [amendments-beneficiary-profile.tsx](../../app/amendments-beneficiary-profile.tsx). Escopo revisado: consulta de CNPJ exato, exercícios e filtros locais dos vínculos retornados. Não inclui diretório de todos os beneficiários, pesquisa remota por nome, exportação ou escrita cadastral. A regra financeira permanece no [Módulo Emendas](../modules/amendments.md).

## Transporte e autorização

A Callable existente recebe `tenantId`, `action` e os campos da ação; sua resposta de dados é consumida por `requestAmendments`. O servidor valida sessão, tenant e identidade/autoria e requer `orcamento.emendas.read` no modelo de permissões v2; a compatibilidade administrativa existente continua no servidor. Parâmetros de URL e filtros não concedem autorização. Troca de usuário, tenant ou identidade invalida resultados pendentes e limpa perfis. Sem contexto autorizado a interface não consulta nem mostra dados anteriores.

| Ação existente | Entrada | Dados de resposta consumidos |
| --- | --- | --- |
| `context` | Sem filtros | `name`, `years:number[]`; `identityKey` disponível no contexto atual. |
| `beneficiaryProfile` | `cnpj:string` normalizado com 14 dígitos; `year:number` inteiro, entre 2009 e ano atual + 1, escolhido entre os exercícios do contexto | `cnpj`, `year`, `company`, `companyStatus`, `companyMessage`, `scopeStatus`, `scopePartial`, `scopeGeneratedAt`, `summary?`, `amendments[]`. |

`company` é nulo ou o cadastro tipado existente: razão social, nome fantasia, situação cadastral, município/UF, atividade/endereço e metadados `sourceName`, `sourceUrl`, `checkedAt`, `stale`. Cadastro empresarial e vínculos oficiais são independentes; não atribuir origem cadastral ao nome publicado numa emenda.

Cada item de `amendments` contém `amendment`, `year` e `records[]`. Cada registro contém `id`, `source`, `role`, `name`, `proposalNumber`, `status`, `object`, `municipality`, `date`, `amount`, `amountLabel`; campos opcionais/ausentes seguem os tipos existentes, sem preencher zero. A resposta atual não possui cursor: retorna os vínculos do retrato para o CNPJ; paginação da interface é local, de 10 emendas; os registros de cada emenda são paginados em blocos de 12. Não criar paginação remota fictícia.

`summary` possui `indicated`, `proposals`, `committed`, `transfers`, `paid`, `received`, cada qual `{amount:number|null,coverage:"confirmed"|"partial"|"unavailable",note:string}`. Ausência de resumo equivale a informação indisponível. Valores são atribuíveis ao CNPJ e à própria etapa, nunca soma entre etapas/fontes alternativas. Repasse publicado não confirma crédito em conta.

## Exercícios, filtros e links

Uma consulta por exercício; a interface usa `Promise.allSettled` para múltiplos anos e [combineBeneficiaryYears](../../app/beneficiary-multi-year.ts) para somar somente a mesma etapa, deduplicando exercícios e identificando falhas/lacunas. Nenhuma consulta bem-sucedida significa erro, sem perfil. Algum ano com falha mantém apenas os dados confirmados com aviso e cobertura parcial.

A consulta principal exige CNPJ e pelo menos um exercício. A barra de perfil resume identidade, localização publicada, situação e fonte do cadastro. A barra de filtros segue o padrão visual da Consulta de Emendas: busca textual e filtros avançados multisseleção para exercício, emenda, fonte, situação, tipo de vínculo e município. As dimensões selecionadas se cruzam (AND), e busca textual localiza termos em nome, proposta, código, objeto e demais campos publicados. Opções e resultados vêm somente dos registros carregados. Aplicar/limpar não consulta novamente o backend; limpar restaura todos os vínculos carregados e a primeira página. Esses filtros não recalculam os indicadores do perfil: título e ajuda mantêm o alcance CNPJ/exercícios explícito.

`cnpj` e `exercicio` (lista de anos separados por vírgula, aceitando também um único ano) ficam no link da tela. Na prévia HashRouter os parâmetros pertencem à rota após `#`. Recarregar restaura a consulta apenas depois de validar o contexto. Alterar rascunho não troca silenciosamente o resultado; a interface indica seleção pendente até Consultar.

## Estados e erros

Inicial sem perfil; carregamento de contexto e consulta; validação inválida; resultado; nenhum vínculo no retrato; retrato `not_collected`; cobertura parcial; cadastro indisponível; fonte/consulta indisponível; acesso negado. CNPJ válido sem vínculos não confirma inexistência de beneficiário. Resposta incompatível com CNPJ/ano solicitado é rejeitada. `invalid-argument` orienta corrigir entrada; `failed-precondition` exige rever contexto/identidade; `unauthenticated` e `permission-denied` removem resultados privados; `unavailable`, `deadline-exceeded` e falhas transitórias oferecem nova consulta explícita. Não há mutação nem retentativa automática de escrita.

## Implementação e limites

[StitchBeneficiaries](../../firebase-app/stitch-beneficiaries.tsx) usa a referência original [Beneficiários e entidades](../references/stitch/stitch_design_system_component_library/benefici_rios_entidades_mandato_prime/code.html) e componentes/tokens Stitch compartilhados. A rota `/budget/beneficiarios` no shell TEST usa uma fixture explicitamente sintética (`tests/fixtures/stitch-beneficiaries-source.ts`); o backend real não é chamado. DTOs do contrato existente não autorizam declarar integração remota. Filtros, estados e agregação são verificáveis localmente; autorização real permanece responsabilidade da Callable.

## Verificação local

`node --test tests/stitch-beneficiaries.test.mjs tests/beneficiary-multi-year.test.mjs` cobre identidade/ano de resposta, valores ausentes, interseção dos filtros e agregação por exercício. Build da prévia, lint dos novos módulos e verificação documental executados. No navegador TEST foram conferidos abertura pelo menu, exemplo sintético, filtro por fonte, paginação, consulta em dois exercícios, restauração do link após login sintético e temas claro/escuro. Backend real e demais cenários de falha não foram homologados.

## Ajuste de apresentação

A consulta enfatiza as emendas vinculadas, agrupadas por exercício e código. O componente completo `amendment-card.tsx`, também consumido pela Consulta de Emendas, exibe somente vínculos do CNPJ; o DTO do perfil não fornece dotação ou execução global da emenda e não deve fabricá-las. Filtros restringem os registros dentro de cada emenda. O resumo financeiro do CNPJ fica recolhido inicialmente. Cards desta tela não aplicam gradiente no hover. O campo CNPJ recebe máscara progressiva `00.000.000/0000-00`, com transporte e URL em dígitos.


O card específico de Beneficiários foi removido. `StitchAmendmentCard` fixa o layout Stitch e o comportamento expansível sobre `AmendmentResultCard`; seu CSS é propriedade do componente. Consulta e Beneficiários usam o mesmo renderizador de identidade, indicadores, ações, programa, linha do tempo e tabela canônica de nove colunas. O adaptador `beneficiaryAmendmentCardRow` em `stitch-beneficiaries.ts` preserva os registros do CNPJ/ano sem produzir projeção financeira global, RP ou programas ausentes. A ausência de totais globais permanece `null`; não usar o resumo agregado do CNPJ como total de uma emenda individual. A prévia não passa tenant nem habilita chamadas remotas ao expandir.

O adaptador marca registros do DTO resumido como `publishedLink`; a tabela canônica conserva cada registro e seu rótulo de valor, sem inferir metadados operacionais ausentes. A verificação posterior da componentização executou os testes de Beneficiários, multiexercício e `tests/amendments-ui.test.mjs`. No navegador, Consulta e Beneficiários apresentaram as mesmas três ações, sete indicadores e nove colunas, com os cinco registros do CNPJ de exemplo preservados na primeira emenda. Os dois temas foram conferidos.
