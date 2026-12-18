# C04-B1 v1 — Perfil de beneficiário e filtros de vínculos

## Escopo e revisão

Contrato de apresentação RF-15, RF-11 e RN-02/03/07, baseado nas operações existentes de [amendments.ts](../../functions/src/amendments.ts) e nos DTOs de amendments-beneficiary-profile.tsx. Escopo revisado: consulta de CNPJ exato, exercícios e filtros locais dos vínculos retornados. Não inclui diretório de todos os beneficiários, pesquisa remota por nome, exportação ou escrita cadastral. A regra financeira permanece no [Módulo Emendas](../modules/amendments.md).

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

Uma consulta por exercício; a interface usa `Promise.allSettled` para múltiplos anos e combineBeneficiaryYears para somar somente a mesma etapa, deduplicando exercícios e identificando falhas/lacunas. Nenhuma consulta bem-sucedida significa erro, sem perfil. Algum ano com falha mantém apenas os dados confirmados com aviso e cobertura parcial.

A consulta principal exige CNPJ e pelo menos um exercício. A barra de perfil resume identidade, localização publicada, situação e fonte do cadastro. A barra de filtros segue o padrão visual da Consulta de Emendas: busca textual e filtros avançados multisseleção para exercício, emenda, fonte, situação, tipo de vínculo e município. As dimensões selecionadas se cruzam (AND), e busca textual localiza termos em nome, proposta, código, objeto e demais campos publicados. Opções e resultados vêm somente dos registros carregados. Aplicar/limpar não consulta novamente o backend; limpar restaura todos os vínculos carregados e a primeira página. Esses filtros não recalculam os indicadores do perfil: título e ajuda mantêm o alcance CNPJ/exercícios explícito.

`cnpj` e `exercicio` (lista de anos separados por vírgula, aceitando também um único ano) ficam no link da tela. Na prévia HashRouter os parâmetros pertencem à rota após `#`. Recarregar restaura a consulta apenas depois de validar o contexto. Alterar rascunho não troca silenciosamente o resultado; a interface indica seleção pendente até Consultar.

## Estados e erros

Inicial sem perfil; carregamento de contexto e consulta; validação inválida; resultado; nenhum vínculo no retrato; retrato `not_collected`; cobertura parcial; cadastro indisponível; fonte/consulta indisponível; acesso negado. CNPJ válido sem vínculos não confirma inexistência de beneficiário. Resposta incompatível com CNPJ/ano solicitado é rejeitada. `invalid-argument` orienta corrigir entrada; `failed-precondition` exige rever contexto/identidade; `unauthenticated` e `permission-denied` removem resultados privados; `unavailable`, `deadline-exceeded` e falhas transitórias oferecem nova consulta explícita. Não há mutação nem retentativa automática de escrita.

## Implementação Next.js

A tela ativa está em `frontend/src/components/screens/BeneficiariesView.tsx`, com filtros, validação e agregação em `frontend/src/lib/beneficiaries.ts`. Substitui a listagem demonstrativa por consulta real via `manageAmendments`, sem apresentar regularidade CAUC, FGTS ou fiscal que o contrato não fornece. A situação cadastral empresarial é exibida conforme a fonte.

A rota `/beneficiarios-entidades` e o alias compatível `/emendas/beneficiarios` aceitam `cnpj` e `exercicio`. O formulário mantém o resultado aplicado até uma nova consulta. Os filtros locais multisseleção se cruzam e não alteram os indicadores financeiros. Cada emenda é expansível e conserva os nove campos publicados de cada vínculo, com paginação local de dez emendas e doze registros. O dossiê permanece acessível pelo código da emenda; nenhum total global da emenda é inferido do recorte do CNPJ.

Leituras dos exercícios são iniciadas em paralelo e armazenadas separadamente no `ScopedQueryProvider`, por tenant, identidade, CNPJ e ano, com validade de cinco minutos. Falha transitória de um ano mantém os anos disponíveis com aviso de cobertura parcial e opção explícita de nova consulta. Falhas de autenticação, autorização ou contexto retiram o perfil inteiro. Mudanças de conta, gabinete e revisões de acesso reiniciam o estado da tela; os limites do provedor e a autorização de cada Callable continuam vigentes.

O cadastro informa fonte, horário e eventual desatualização. Se estiver indisponível, o nome publicado nos vínculos é usado como referência independente do cadastro. Ausência de retrato não confirma inexistência de vínculos. Valores ausentes continuam nulos e cada etapa financeira é somada somente entre exercícios distintos.

## Verificação local

Os testes em `frontend/tests/beneficiaries.test.ts` verificam identidade/ano da resposta, valores incompatíveis, agregação sem duplicação, lacunas e interseção dos filtros. Os cenários em `frontend/e2e/beneficiaries.spec.ts` usam respostas sintéticas para conferir restauração de link, consulta de vários exercícios, filtros locais, tela móvel e falha parcial. Esses cenários não certificam as fontes remotas nem a autorização de uma sessão real.
