# ADR 013 — Ciclo efêmero e acesso técnico

- Estado: aceito
- Data: 2026-12-02
- Substitui: parcialmente o [ADR 012](ADR-012-consultas-tematicas-efemeras.md), quanto à retenção após a consulta e à configuração temporária do operador local.

## Contexto

O solicitante escolheu descartar os dados ao terminar cada consulta, sem cache entre consultas. Autorizou fontes públicas, APIs com chave técnica protegida e autenticação automática do INLABS com a conta já fornecida, sem digitação recorrente nem login do cliente nas fontes. Documentos e resultados não podem ser gravados em banco ou arquivo. A configuração técnica protegida é distinta desses dados.

## Opções consideradas

Cache de documentos entre consultas e sessões de resultados mantidas após o término reduzem leituras, mas contrariam a decisão de descarte. Configuração de senha somente em RAM exige nova entrada após reinício. Credencial no frontend, no código ou no payload de pesquisa expõe o acesso. A escolha mantém o frontend e a Callable existentes, com estado da consulta em RAM e segredo exclusivo do backend.

## Decisão

Cada pesquisa pode selecionar fontes e UFs; as fontes são lidas em sequência. O servidor mantém apenas a consulta ativa, vinculada a tenant, usuário e filtros. Retorna lotes novos ou alterados para a tela e descarta documentos, resultados e checkpoint ao concluir, cancelar, falhar, atingir um limite ou expirar por quinze minutos de inatividade. O navegador acumula e pagina os resultados apenas na memória da tela, removida ao limpar, trocar de tenant, sair ou atualizar. Nova pesquisa lê as fontes novamente.

Nos pilotos DF e SP, atos com texto, identidade e proveniência verificáveis, mas órgão sem confirmação, podem aparecer em um grupo separado chamado “Órgão ainda não confirmado”, com link e aviso. Não são classificados como Executivo confirmado. Outro Poder ou natureza privada comprovados continuam fora desse recorte. Lacunas de texto, identidade ou fronteira continuam parciais; essa decisão não autoriza criar conteúdo ou órgão.

O solicitante também aprovou em 02/12 a apresentação separada de “Trecho de documento oficial” de DF quando publicação, páginas, link e evidência estão confirmados, mas a data do ato ou sua separação dos atos vizinhos não foi comprovada. A data exibida é a da publicação. O trecho usa identidade documental derivada e não se torna ato individual validado, evento notificável ou evidência persistida. Essa apresentação não certifica completude ou autoria e não autoriza preencher lacunas textuais.

Cancelamento usa identificador opaco gerado antes da primeira chamada. Marcadores limitados a trinta segundos e 256 entradas impedem uma chamada atrasada de iniciar após cancelar; não contêm temas, documentos ou resultados. O encerramento exige identidade autenticada correspondente à consulta; permanece permitido para liberar memória após revogação do perfil, sem devolver conteúdo. Requisições externas da consulta recebem seu sinal de cancelamento. A autenticação técnica compartilhada tem timeout próprio e não é abortada pelo cancelamento de outro usuário.

O INLABS autentica e renova o cookie automaticamente no backend, com tentativas limitadas. Cookie e documentos ficam em RAM. Na prévia Windows, somente a configuração técnica é cifrada pela DPAPI da conta do operador, fora do repositório; o processo a lê por canal privado. Configuração incompleta do ambiente falha sem recuperar silenciosamente um acesso antigo. A tela de manutenção do operador é exclusiva de loopback e não integra o produto. Em futura implantação autorizada, os segredos vêm do Secret Manager já previsto na plataforma; valores não são enviados ao frontend nem versionados. Este trabalho não provisiona segredos remotos.

## Consequências

Não há pesquisa durável nem cache entre clientes. Atualizar a tela ou perder a instância exige nova leitura, aumentando tráfego em relação a um índice persistente. Limites de tempo, bytes, páginas e resultados produzem cobertura parcial explícita; nenhuma dessas condições prova ausência. Fontes sem texto verificável continuam sinalizadas, sem inventar conteúdo ou classificação. Proveniência e hashes acompanham as representações em RAM conforme o ADR 006. As demais decisões do ADR 012 permanecem vigentes. Mudanças locais não desativam funções previamente implantadas.
