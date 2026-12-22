# Interface do modo Mandato

> Referência detalhada de interface e validações históricas. A especificação vigente está em [Módulo Mandato](modules/mandate.md).

Atualização de 24/10/2026. Tema Manrope/Barlow Condensed com paleta verde-petróleo, condicionado a `data-system-mode=mandate`. Campanha conserva o tema anterior. Meu Resultado é a entrada dos administradores de cliente em Mandato; links diretos e restrições de acesso continuam respeitados.

## Dados e limites

- Agenda privada utiliza os eventos existentes do cliente e mantém suas regras de gravação. Filtros públicos consultam Câmara e Senado (plenário/comissões). Um evento público não confirma presença do parlamentar.
- Malhas e municípios: IBGE. DF: malha de regiões administrativas já existente no projeto, sem inventar prefeitos ou vereadores.
- Representantes federais e senadores: catálogo oficial em exercício. Governadores, vices e assembleias: eleitos TSE 2022, identificados como base eleitoral histórica; não é garantia de ocupação atual após substituições. A opção 2026 consulta eleitos do primeiro turno. Prefeitos, vices e vereadores: resultado TSE 2024 do município selecionado.
- O catálogo estático de 2022 contém somente campos públicos necessários. Regeneração: scripts/build-mandate-elected-catalog.py. Não distribuir o ZIP bruto de candidatos.
- Fontes indisponíveis geram aviso; não completar com nomes fictícios.

## Publicação

Nova função callable: mandatePublicData, southamerica-east1. Exige Firebase Auth e usuário cadastrado. Consulta somente fontes públicas; não executa operações financeiras.

Domain Restricted Sharing impede binding IAM allUsers neste projeto. A função declara invoker private para o Firebase CLI; no serviço Cloud Run mandatepublicdata a configuração invokerIamDisabled=true permite chegada das requisições, mantendo a autenticação Firebase obrigatória no handler. Preservar essa configuração nos próximos deploys; não modificar a política da organização. Referência: https://docs.cloud.google.com/run/docs/authenticating/public

Validação: 127 testes unitários aprovados, TypeScript frontend/backend e build Vite aprovados. Consultas reais de Câmara, Senado, Amazonas e Guajará-Mirim; navegação local Safari em Codajás e layout de 390px. Endpoint publicado rejeitou chamada sem login como UNAUTHENTICATED. Não foram alterados dados de clientes nem chamadas de pagamentos.

Correção do mapa: projeção compartilhada Brasil/UF/municípios para interpolação contínua do enquadramento em 720ms; preferência de movimento reduzido respeitada. Rótulos visíveis com controle de colisão. Fotos de Wilson Lima (40001619528) e Tadeu de Souza (40001619527) obtidas dos registros oficiais DivulgaCandContas 2022 e armazenadas em public/images/representantes; referências de origem: https://divulgacandcontas.tse.jus.br/divulga/rest/arquivo/img/2040602022/40001619528/AM e https://divulgacandcontas.tse.jus.br/divulga/rest/arquivo/img/2040602022/40001619527/AM.

Fotos municipais: electedRows fornece URL de imagem pelo SQ_CANDIDATO, separando titular e vice e usando catálogo 619/2024 mesmo em segundo turno. MandatePortrait carrega conforme visibilidade; em falha, consulta autenticada action=photo busca a imagem oficial no DivulgaCandContas por ano/UF/identificador, com timeout, cache e limite de tamanho. Ausência é exibida explicitamente, sem substituição por outra pessoa. Validação real: Barcelos/AM 13 de 13 fotos e Guajará-Mirim/RO 15 de 15 fotos; oito testes do módulo aprovados.

## Histórico eleitoral e identidade visual (24/10/2026)
- Modo Mandato claro: fundo branco, texto preto, azul GC #0a2a72. Paleta escura compatível em azul. Campanha preservada.
- No Next.js, o Mapa Territorial reutiliza em memória a malha nacional e mantém as malhas estaduais e listas de municípios válidas por 15 minutos, com descarte após cinco minutos sem uso. A mudança de UF cancela as leituras do IBGE que perderam seus consumidores. As regiões do DF vêm da base local. A revalidação de representantes é independente.
- Com município selecionado, o foco em Período antecipa apenas o índice público IBGE–TSE em conexões sem restrição detectada. O arquivo de eleitos é solicitado após a seleção de ano e a validação do município. Erros de antecipação permitem nova tentativa. O piloto de IndexedDB roda apenas em teste local com `BENCH_TERRITORY=1` e [Playwright](../frontend/e2e/territory-cache-benchmark.spec.ts), em contexto isolado. O aplicativo mantém o índice em memória e não persiste o histórico eleitoral em IndexedDB.
- Avaliação local em 19/12/2026, Chromium e build de produção: índice com 5.569 municípios, 30 leituras por mecanismo, p75 de 9,6 ms para HTTP aquecido, 0,9 ms para IndexedDB e leitura em memória abaixo da resolução do cronômetro. Popular IndexedDB levou 209,5 ms. O piloto abre uma conexão por consulta e verifica igualdade dos resultados; não mede entrada autenticada, desempenho móvel ou tempo total da tela. A decisão de implementação é manter memória e cache HTTP para esse índice. IndexedDB acrescentaria migração de esquema, versionamento do conjunto, recuperação de falhas e tratamento de indisponibilidade ou remoção do armazenamento. Reavaliar para bases públicas maiores, acesso offline solicitado ou consultas entre sessões com ganho medido na primeira exibição. Uma eventual implementação precisa versionar os arquivos pelo manifesto, descartar versões incompatíveis e oferecer retorno ao HTTP quando o armazenamento falhar. Dados financeiros e grants seguem seus contratos canônicos de cache.
- Filtro “Ano da eleição” no mapa: 1990 e 1994–2024 com snapshots oficiais TSE; 2026 utiliza resultados ao vivo do primeiro turno. Brasil mostra Presidência; UF mostra cargos estaduais/federais; município mostra prefeito/vice/vereadores em eleição municipal. Não equivale a uma consulta de exercício por data: suplências, cassações e eleições suplementares não estão cobertas.
- 1992 informa indisponibilidade no catálogo nacional consultado. Bases antigas sinalizam lacunas. Mapas usam malhas atuais e vínculo IBGE–TSE.
- Build reproduzível: `python3 scripts/build-mandate-history.py /path/to/archives`. Importação utiliza descrição de situação (códigos numéricos mudam entre anos), turno final e somente eleição ordinária. Publica apenas campos de perfil público, sem CPF, contato ou data de nascimento. Snapshot por UF e ano, carregado sob demanda; arquivo bruto fica fora do projeto.
- Catálogo de eleições para fotos: resposta de `https://divulgacandcontas.tse.jus.br/divulga/rest/v1/eleicao/ordinarias`. Identificador 2024 correto: 2045202024. Consultas municipais usam código eleitoral municipal; anos antigos aceitam IDs curtos. Foto anterior a 2004 não é presumida. Erro técnico permite tentar novamente e não é descrito como ausência na fonte.
- Consulta de fotos tem limite de 4 em paralelo no navegador e cache de 64 imagens no serviço. Na prévia, reiniciar o servidor após compilar o backend: versões antigas retornavam “Consulta inválida” para action=photo.
- Validação real: 54/54 fotos de governadores/vices 2022; uma prefeitura AM em cada eleição 2004, 2008, 2012, 2016, 2020 e 2024. Testes de recorte municipal, ano, eleição nacional e exclusão de campos pessoais.
