# ADR 015 — Emendas com fontes públicas e complemento autenticado

- Estado: aceito
- Data: 2026-11-21
- Substitui parcialmente: ADR 010, somente quanto à cadência de atualização dos exercícios históricos. Complementa ADRs 006, 007 e 014.

## Contexto

O painel precisa acompanhar emendas sem depender do acesso autenticado ao SIOP. O Portal publica arquivos CSV e o Transferegov publica vínculos e histórico de planos. Esses conjuntos têm coberturas e posições distintas; uma atualização do cache não torna recente uma publicação antiga.

## Decisão

Preservar Firebase Callable, isolamento por tenant e visão materializada. O modo padrão é público. Credenciais previamente cifradas são preservadas, mas não são lidas nesse modo. O complemento autenticado é uma escolha explícita; falha de leitura ou descriptografia nesse modo permanece um erro, sem fallback silencioso.

A coleta pública usa os CSVs oficiais do Portal, incluindo documentos, as transferências especiais, os vínculos de beneficiários do módulo Parcerias e relatórios datados de impedimentos do Planejamento. O SIOP é complemento opcional. A completude operacional da coleta principal exige Portal, Especiais e Parcerias; não equivale à cobertura integral de todos os estágios da emenda. Falhas setoriais e relatórios históricos têm cobertura própria e não demonstram ausência de execução.

O arquivo por emenda é agregado respeitando seu grão oficial, separado dos documentos e classificações. A leitura parcial do ZIP exige versão estável, limites de tamanho, colunas conhecidas, quantidade e CRC corretos. Apenas linhas do autor/exercício autorizado são conservadas. Valores ausentes não viram zero. O documento de pagamento permanece evidência de execução, sem confirmar crédito bancário.

Cada fonte mantém posição publicada, tentativa, sucesso, versão do conector e conteúdo. A posição publicada não é substituída pelo horário da consulta. A primeira coleta comparável estabelece baseline sem alertas retroativos. Mudanças de conteúdo geram eventos deduplicados; falhas, páginas incompletas e registros ausentes não geram cancelamento. A troca de conector estabelece nova baseline para evitar alertar todo o acervo como novidade.

O exercício mais recente é verificado pelo monitor horário. Exercícios anteriores são revalidados diariamente e preenchidos progressivamente, no máximo um por execução, respeitando o orçamento de tempo. Todos os escopos autorizados continuam acessíveis; um exercício sem primeira coleta permanece explicitamente pendente. Relatórios XLSX são verificados diariamente e exibidos como retrato histórico datado. Lista e documentos mantêm os TTLs do ADR 010; expiração não apaga evidências ou o último resultado válido.

O FNS aceita CNPJ de indicação publicado no SIOP ou no vínculo público de Parcerias, sempre para a mesma emenda, combinado com classificação oficial e os vínculos exigidos pelo conector FNS. CNPJ de favorecido de pagamento não substitui indicação. Os nomes de programas podem vir da classificação pública do Portal, por código e exercício, sem confundir programa orçamentário com programa de transferência.

## Consequências

- A navegação e a coleta pública independem de configurar tokens ou a chave de proteção dos envelopes.
- Dados de integração continuam backend-only e obedecem ao ADR 014 quando o complemento é selecionado.
- O monitor implantado pode gerar novidades sem a tela aberta. O Functions Emulator não instala automaticamente o Cloud Scheduler; preview local não comprova agendamento remoto ativo.
- Fontes públicas não revelam indicações ainda não publicadas, fila interna completa ou ciclo completo do pedido de remanejamento.
- Não há novos deploys, regras, índices publicados, integrações com efeitos externos ou migração de credenciais implícitos nesta decisão.

O [ADR 062](ADR-062-credencial-siop-por-usuario.md) restringe o login SIOP GraphQL ao usuário autenticado no C03. A coleta pública e a preservação do último retrato válido permanecem regidas por esta decisão.
