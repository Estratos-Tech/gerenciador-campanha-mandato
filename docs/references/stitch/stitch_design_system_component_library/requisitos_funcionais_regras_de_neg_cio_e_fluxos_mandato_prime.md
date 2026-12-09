# Mandato Prime — Requisitos Funcionais, Regras de Negócio e Fluxos de Tela

> **Finalidade do documento:** Especificação consolidada para avaliação técnica, funcional e de UX por outra IA ou equipe de engenharia. Reúne o escopo completo das **4 macroáreas** do Mandato Prime, seus **requisitos funcionais (RF)**, **regras de negócio (RN)**, **fluxos de tela ponta a ponta (F)** e um **roteiro de auditoria** para validação de lacunas e contratos.

---

## 1. Visão Geral & Arquitetura do Produto

O **Mandato Prime** é uma plataforma SaaS B2G/política multi-tenant para gestão de mandatos parlamentares, execução orçamentária de emendas, produção legislativa e articulação territorial.

### 1.1 Estrutura de Navegação (App Shell)
O sistema organiza toda a operação em **4 Macroáreas Globais** na barra superior, com submenus contextuais laterais e barra de exercício/ações no topo:
1. **Gestão do Gabinete** — Autenticação, seleção de mandato, onboarding, equipe & permissões, certificado digital A1 & APIs, perfil e QR do assessor.
2. **Orçamento** — Dashboard Executivo, Posição na Câmara, Consulta & Filtros de Emendas, Detalhe da Emenda, Acompanhamento em Kanban, Alertas de Execução, Beneficiários & Entidades, Empenhos & Ordens, Registros Manuais e AI Mandato Coach.
3. **Legislativo** — Produção & Tramitação Legislativa, Cadastro de Proposição Interna e Monitoramento por Tema & Alertas.
4. **Atuação Política** — Diretório & Carômetro de Lideranças, Cadastro & Perfil da Liderança, Modo Recepção, Mapa Territorial & Eleitos, Agenda & Gestão de Eventos, Portaria & Check-in por QR, Inscrição Pública via QR, Acervo de Fotos & Busca Facial, Comunicação Segmentada & Pesquisas, Resumo Territorial & Rascunho de Discurso (IA) e Retrospectiva & Relatórios Configuráveis.

---

## 2. Requisitos Funcionais (RF)

### 2.1 Gestão do Gabinete, Acessos & Governança
| ID | Requisito Funcional | Tela(s) Associada(s) | Descrição Objetiva |
|---|---|---|---|
| **RF-01** | Autenticação e seleção de mandato | Login & Seleção de Mandato | Permitir login seguro do parlamentar ou assessor e seleção do mandato ativo quando o usuário tiver vínculo com mais de um gabinete. |
| **RF-02** | Console Superadmin & links de onboarding | Console Superadmin | Gerar links exclusivos de ativação/onboarding para novos mandatos, acompanhar status de implantação e gerenciar tenants ativos. |
| **RF-03** | Onboarding guiado do mandato | Onboarding do Mandato | Coletar dados iniciais do parlamentar, partido, UF, exercício base, equipe inicial e preferências de integração. |
| **RF-04** | Gestão de equipe e permissões multi-perfil | Gestão de Equipe & Permissões | Cadastrar assessores, atribuir um ou mais perfis simultâneos e definir permissões granulares por macroárea e ação (leitura, edição, exportação, disparo). |
| **RF-05** | Gestão de Certificado A1 e saúde de APIs | Certificado A1 & APIs | Upload e validação de validade do Certificado Digital A1 para consulta ao SIOP, além de telemetria de latência/status das fontes (SIOP, Transferegov, FNS, Portal da Transparência, Câmara). |
| **RF-06** | Perfil do assessor e Cartão QR | Meu Perfil / Cartão Mobile do QR | Exibir dados do assessor logado e gerar QR Code individual rastreável para captação de contatos e cadastros em campo/WhatsApp. |

### 2.2 Orçamento & Emendas Parlamentares
| ID | Requisito Funcional | Tela(s) Associada(s) | Descrição Objetiva |
|---|---|---|---|
| **RF-07** | Dashboard Executivo Orçamentário | Dashboard Executivo | Apresentar benchmark na Câmara, cenário preditivo, KPIs de Dotação (LOA), Indicações, Empenhado e Pago/Liquidado, funil orçamentário, execução temporal, distribuição ministerial/territorial, 5 faixas financeiras, matriz de cobertura e alertas prioritários. |
| **RF-08** | Posição na Câmara dos Deputados | Posição na Câmara | Comparar o desempenho de pagamento/liquidação do mandato frente à média da Casa e da bancada, com simulação de impacto ao liquidar empenhos pendentes. |
| **RF-09** | Consulta & Filtros Multi-dimensionais de Emendas | Consulta & Filtros de Emendas | Filtrar emendas combinando texto livre, tipo, situação, múltiplos exercícios/anos, estados inteiros, municípios/UF e badges/situações, com alternância entre **Cards expansíveis** e **Tabela de 9 colunas**. |
| **RF-10** | Card analítico de emenda e resumo narrativo | Consulta & Filtros de Emendas | Exibir em cada card: cabeçalho (código, exercício, área, badges), subtítulo (RP, tipo, fonte, prazo, ação, programa, unidade), botões de ação (**Linha do tempo**, **Em acompanhamento**, **Votações LOA**), barra do programa com botão **Info sobre programa e objetos**, 4 indicadores financeiros + Sem empenho, resumo textual inline (sem card) e tabela interna de propostas/empenhos/ordens bancárias. |
| **RF-11** | Modais de inspeção da emenda | Consulta & Filtros de Emendas | Abrir modais dedicados para: (a) **Info sobre programa e objetos** (detalhes do programa e objetos vinculados), (b) **Linha do tempo** (eventos filtráveis por trilha: Todas, SIOP, Transferegov, FNS, Gabinete) e (c) **Perfil do CNPJ / Beneficiário** (situação cadastral e histórico). |
| **RF-12** | Visão unificada da emenda | Detalhe da Emenda | Consolidar todos os dados oficiais sincronizados, instrumentos, notas de empenho, ordens bancárias e histórico de acompanhamento do gabinete em página única. |
| **RF-13** | Acompanhamento operacional em Kanban | Acompanhamento em Kanban | Organizar emendas por etapas operacionais do gabinete (ex.: Indicação, Plano de Trabalho, Análise Ministerial, Empenhada, Paga) com contagem e movimentação entre colunas. |
| **RF-14** | Alertas de execução e prazos | Alertas de Execução | Listar divergências de valor, pendências de CAUC, prazos de indicação próximos do vencimento e empenhos aguardando liquidação. |
| **RF-15** | Diretório de beneficiários e entidades | Beneficiários & Entidades | Consultar prefeituras, fundos municipais e entidades (CNPJ) contempladas, com volume indicado, empenhado, pago e situação cadastral. |
| **RF-16** | Empenhos & Ordens Bancárias | Empenhos & Ordens | Rastrear individualmente cada Nota de Empenho (`NE`) e Ordem Bancária (`OB`) sincronizada nas fontes oficiais. |
| **RF-17** | Registros manuais do gabinete | Registros Manuais | Permitir anotações, status internos, contatos e prazos inseridos pela equipe, mantendo separação visual e lógica dos dados oficiais. |
| **RF-18** | AI Mandato Coach | AI Mandato Coach (Expandido + Widget) | Assistente contextual para priorização de empenhos, identificação de gargalos e recomendações acionáveis sobre o orçamento do mandato. |

### 2.3 Legislativo
| ID | Requisito Funcional | Tela(s) Associada(s) | Descrição Objetiva |
|---|---|---|---|
| **RF-19** | Produção & Tramitação Legislativa | Produção & Tramitação Legislativa | Acompanhar proposições de autoria ou relatoria do parlamentar, fase atual, comissão, relator e últimas movimentações. |
| **RF-20** | Cadastro de Proposição Interna | Cadastro de Proposição Interna | Registrar minutas, ideias legislativas e proposições em elaboração interna antes do protocolo oficial. |
| **RF-21** | Monitoramento por Tema & Alertas | Monitoramento por Tema & Alertas | Configurar palavras-chave e temas estratégicos para monitorar pautas em tramitação e disparar alertas à assessoria. |

### 2.4 Atuação Política, Território & Eventos
| ID | Requisito Funcional | Tela(s) Associada(s) | Descrição Objetiva |
|---|---|---|---|
| **RF-22** | Diretório & Carômetro de Lideranças | Diretório & Carômetro | Listar prefeitos, vice-prefeitos, vereadores e lideranças com filtros por município, partido, cargo e vínculo com emendas/eventos. |
| **RF-23** | Cadastro e Perfil de Liderança | Cadastro / Perfil da Liderança | Registrar contatos, vínculos organizacionais e exibir dossiê completo com feed de visitas, emendas destinadas e demandas. |
| **RF-24** | Modo Recepção (Visão Enxuta) | Modo Recepção | Exibir versão simplificada e segura do perfil da liderança para uso rápido pela recepção do gabinete durante visitas presenciais. |
| **RF-25** | Mapa Territorial & Eleitos | Mapa Territorial & Eleitos | Selecionar foco geográfico (País, UF ou Município), visualizar mapa estadual interativo por polos municipais, detalhar Dotação/Empenhado/Pago/Sem empenho com explicações expansíveis (`Entenda`), resumo estadual e lista de eleitos/lideranças do município. |
| **RF-26** | Agenda, Cadastro e Portaria de Eventos | Agenda / Cadastro / Portaria Check-in | Criar eventos, gerenciar lista de inscritos e operar check-in presencial na portaria via leitura de QR Code ou busca nominal. |
| **RF-27** | Inscrição Pública via QR (Mobile) | Inscrição Pública via QR | Formulário mobile público para credenciamento em eventos com aceite explícito de LGPD e geração imediata de credencial QR. |
| **RF-28** | Acervo de Fotos & Busca Facial | Acervo de Fotos & Busca Facial | Armazenar registros fotográficos de agendas e eventos com marcação por município, evento e suporte (em avaliação) à busca por pessoa/rosto. |
| **RF-29** | Comunicação Segmentada & Pesquisas | Comunicação Segmentada | Segmentar público por território, cargo, evento ou vínculo e estruturar disparos/pesquisas respeitando consentimento e canal autorizado. |
| **RF-30** | Resumo Territorial & Discurso com IA | Resumo Territorial & Discurso (IA) | Consolidar entregas, emendas e lideranças de um município e gerar rascunho de discurso contextualizado para visitas do parlamentar. |
| **RF-31** | Retrospectiva & Relatórios Configuráveis | Retrospectiva & Relatórios | Montar relatórios executivos configuráveis por período, território ou eixo temático para prestação de contas e exportação. |

---

## 3. Regras de Negócio (RN)

| ID | Regra de Negócio | Escopo | Impacto e Critério de Validação |
|---|---|---|---|
| **RN-01** | **Separação estrita entre dado oficial e registro manual** | Orçamento, Território, Relatórios | Valores financeiros, datas de `NE`/`OB` e situações oriundas de SIOP, Transferegov, FNS e Câmara nunca podem ser sobrescritos por edição manual. Anotações do gabinete devem exibir identificação própria ("Nota do Gabinete" / "Registro Manual"). |
| **RN-02** | **Cobertura parcial e valores não informados** | Orçamento & Mapa Territorial | Ausência de registro estruturado em determinada fonte ou exercício **não equivale a zero**. A interface deve explicitar cobertura parcial, registros sem UF identificada e limites de consulta. |
| **RN-03** | **Consistência dos 4 estágios financeiros** | Consulta de Emendas, Mapa Territorial | Toda leitura de emenda ou território deve distinguir claramente: **Dotação (LOA)**, **Indicado**, **Empenhado**, **Pago / Liquidado** e **Sem empenho** (`Indicado - Empenhado` ou saldo não empenhado), com formatação tabular (`tabular-nums`). |
| **RN-04** | **Retrato em 5 faixas de execução** | Dashboard Executivo | A classificação consolidada das emendas deve cobrir 5 faixas mutuamente exclusivas: (1) Com pagamento, (2) Empenhada sem pagamento, (3) Dotada sem empenho, (4) Conflito/Pendência cadastral e (5) Sem valor/sem confirmação. |
| **RN-05** | **Filtro combinatório por dimensão** | Consulta & Filtros de Emendas | Filtros dentro da mesma dimensão (ex.: dois anos ou dois municípios) operam em união (`OR`); dimensões diferentes (Ano × UF × Município × Situação) operam em interseção (`AND`). |
| **RN-06** | **Regra de desempate e conflito entre fontes** | Consulta & Alertas | Quando houver divergência entre valor indicado/cadastrado (SIOP vs. Transferegov/FNS) ou pendência CAUC, a emenda deve receber badge de alerta/conflito e aparecer em **Alertas de Execução**. |
| **RN-07** | **Isolamento multi-tenant por mandato** | Toda a plataforma | Cada mandato possui workspace, base de lideranças, eventos, registros manuais e certificado A1 isolados. Um usuário vinculado a múltiplos mandatos deve alternar explicitamente de contexto. |
| **RN-08** | **RBAC multi-perfil e Modo Recepção** | Acessos & Lideranças | Um assessor pode acumular múltiplos perfis; a permissão efetiva é a união das capacidades concedidas. Perfis de recepção acessam apenas o **Modo Recepção** (sem dados sensíveis ou financeiros restritos). |
| **RN-09** | **Rastreabilidade de origem (QR do Assessor & Evento)** | Captação, Eventos & Lideranças | Todo cadastro originado via QR do Assessor ou QR de Inscrição Pública deve registrar automaticamente a origem (assessor responsável e/ou evento) para auditoria e atribuição. |
| **RN-10** | **Consentimento LGPD obrigatório para comunicação** | Inscrição Pública & Comunicação | Nenhum contato captado em inscrição pública pode ser incluído em listas de disparo sem registro de aceite explícito da finalidade LGPD e do canal autorizado (WhatsApp/e-mail). |
| **RN-11** | **Validade do Certificado A1** | Certificado A1 & APIs | Consultas autenticadas ao SIOP dependem de Certificado A1 válido. O sistema deve alertar preventivamente antes da expiração e sinalizar falha de sincronização sem apagar o último retrato válido em cache. |
| **RN-12** | **Geração com IA ancorada em dados rastreáveis** | AI Coach & Discurso Territorial | Rascunhos de discurso, resumos municipais e recomendações do Coach devem citar exclusivamente números, emendas e entregas presentes nos registros sincronizados/autorizados do mandato. |

---

## 4. Fluxos de Tela End-to-End (F)

### F-01 — Ativação de Novo Mandato e Acesso da Equipe
`Console Superadmin` → gera link de convite → `Onboarding do Mandato` (dados do parlamentar, UF, exercício) → `Certificado A1 & APIs` (upload A1 e teste de fontes) → `Gestão de Equipe & Permissões` (convite e perfis) → `Login & Seleção de Mandato` → `Dashboard Executivo`.

### F-02 — Análise Executiva e Investigação de Gargalo Orçamentário
`Dashboard Executivo` (identifica emendas em alerta ou queda no funil) → `Posição na Câmara` (simula impacto da liquidação) → `Alertas de Execução` (filtra pendência CAUC ou prazo) → `Consulta & Filtros de Emendas` (aplica filtros combinados) → `Detalhe da Emenda` (inspeciona `NE`/`OB` e registra nota em `Registros Manuais`).

### F-03 — Consulta Analítica de Emendas (Cards, Tabela e Modais)
`Consulta & Filtros de Emendas` → seleciona dimensões (Ano, UF, Município, Badges) → alterna entre **Cards** e **Tabela (9 colunas)** → expande card para ler resumo narrativo inline + tabela de propostas/empenhos/ordens → aciona modais **Info sobre programa e objetos**, **Linha do tempo** (com filtro por trilha) ou **Perfil do CNPJ**.

### F-04 — Operação Diária de Emendas e Execução Financeira
`Acompanhamento em Kanban` (move card entre etapas operacionais do gabinete) ↔ `Detalhe da Emenda` → `Beneficiários & Entidades` (consulta situação do município/entidade) → `Empenhos & Ordens` (confere repasse bancário) → `AI Mandato Coach` (solicita plano de destravamento).

### F-05 — Produção e Monitoramento Legislativo
`Produção & Tramitação Legislativa` (acompanha proposições protocoladas) ↔ `Cadastro de Proposição Interna` (cria minuta pré-protocolo) → `Monitoramento por Tema & Alertas` (configura palavras-chave e recebe alertas de pauta).

### F-06 — Preparação de Visita Municipal e Discurso com IA
`Mapa Territorial & Eleitos` (seleciona UF → clica no polo municipal no mapa → consulta `Detalhamento Municipal` e `Eleitos & Lideranças`) → abre `Perfil da Liderança` ou `Consulta & Filtros de Emendas` (filtrado pelo município) → `Resumo Territorial & Rascunho de Discurso (IA)` (gera roteiro de visita e fala).

### F-07 — Ciclo Completo de Evento, QR Code e Acervo
`Agenda & Gestão de Eventos` → `Cadastro de Evento` (gera QR público) → participante acessa `Inscrição Pública via QR` (mobile, aceite LGPD, recebe credencial) → equipe opera `Portaria & Check-in por QR` → pós-evento alimenta `Acervo de Fotos & Busca Facial` e consolida em `Retrospectiva & Relatórios Configuráveis`.

### F-08 — Captação em Campo e Atendimento na Recepção
`Meu Perfil & QR do Assessor` / `Cartão Mobile do QR do Assessor` (capta contato em campo) → `Cadastro de Nova Liderança` (origem rastreada) → `Diretório & Carômetro de Lideranças` → durante visita presencial ao gabinete, recepção abre `Modo Recepção` → pós-atendimento habilita `Comunicação Segmentada & Pesquisas`.

---

## 5. Roteiro de Avaliação para Outra IA

Ao avaliar este documento em conjunto com o repositório e as telas, verifique os seguintes pontos:
1. **Completude Funcional:** Há algum fluxo operacional do gabinete (orçamentário, legislativo ou territorial) sem tela ou requisito correspondente?
2. **Aderência às Regras de Negócio:** Os contratos de dados e estados de interface garantem a separação entre dado oficial e registro manual (`RN-01`) e a leitura de cobertura parcial (`RN-02`)?
3. **Permissões & Multi-tenancy:** A matriz RBAC multi-perfil (`RN-08`) e o isolamento por mandato (`RN-07`) cobrem todos os endpoints, exportações e disparos?
4. **Decisões em Aberto:** Quais integrações (ex.: provedor de disparo em massa, motor de busca facial no acervo, rede entre mandatos aliados) exigem definição de fornecedor, custo ou política de privacidade antes da implementação final?
