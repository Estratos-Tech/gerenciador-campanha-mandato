# Homologação recuperada e otimizações

## Base verificada

A referência anterior está preservada em backup/rollback-before-deploy-reconciliation. As alterações documentais locais foram salvas fora do worktree antes da reconciliação.

A revisão publicada é mandato-prime-frontend-hml-00001-q59, com imagem sha256:c73a22b0abbcc429add2f86940f44c6ba9ac48da30d71adae7553838e518bb1d. Ela continua disponível na porta 74.

O cache Docker qlhmcbmcc6ryjt7a0hbchlrdu tem o mesmo BUILD_ID KRwxMPp1dojMj9eBQrMIv. Os 47 arquivos estáticos desse cache são byte a byte idênticos aos extraídos da imagem publicada. Os 143 arquivos-fonte do frontend foram recuperados das camadas anteriores da mesma cadeia de build. A [evidência dos hashes](../references/hml-build-20261218.json) identifica os artefatos.

O commit 74f9d43 serve como estrutura do repositório. Antes de aplicar as otimizações, os 16 arquivos de frontend divergentes foram substituídos pelos recuperados. A base de funções veio dos pacotes das 72 Functions de southamerica-east1, que retornaram conteúdo idêntico.

## Integração seletiva

Foram reaplicados antecipação por intenção, cache isolado por acesso, primeira leitura privada do orçamento no servidor, consultas paralelas e eliminação de duplicações. Os arquivos amendments.ts e amendments-house-position.ts preservam as otimizações do backend e os ADRs 065 e 066.

Os estilos publicados foram preservados. A migração visual de controles do backup foi excluída. Foram reconectados handlers, callbacks e rótulos acessíveis necessários às consultas. As verificações da reconstrução são registradas abaixo após execução. As evidências anteriores do guia de integração não substituem a regressão desta branch.

## Verificações desta integração

- Build de produção Next.js, lint do frontend e compilação das Functions aprovados.
- 158 cenários de regressão passaram na build com Firebase sintético.
- Um cenário adicional de SSR passou, cobrindo documento, hidratação, worker, revogação e acesso anônimo. Esse teste usa build demo com Auth/Functions locais e fixture na porta 18733.
- 15 testes unitários de programas e classificação da Câmara passaram.
- Oito testes de integração de autorização e cache passaram no Firestore demo, com bloqueio de rede externa pelo fixture.
- Documentação, links e git diff --check aprovados.
- Foram capturados 16 pares comparativos de Dashboard, Meu Perfil, Alertas e Estratégias, nos temas claro/escuro e larguras 390/1280. As fontes do build de comparação foram alinhadas aos arquivos da imagem publicada, pois a recompilação havia baixado variantes diferentes do provedor. Os 18 arquivos de fonte da rollback coincidem com os do deploy. Após aguardar as transições do cabeçalho, os 16 pares finais ficaram pixel a pixel idênticos. O [resultado comparativo](../references/rollback-visual-comparison.json) registra os cenários.
- Os cenários adicionais de teste usaram exclusivamente dados sintéticos. O backend real de HML não foi alterado.

## Medições da rollback

Foram cinco pares por cenário, Chromium, build local de produção, 400 ms de atraso sintético e 800 ms de intenção antes do clique. O controle usou economia de dados. Cada leitura antecipada foi solicitada uma vez por cenário.

| Conteúdo observado | Sem antecipação | Com antecipação |
| --- | ---: | ---: |
| Primeiro alerta do sininho | 869 ms | 74 ms |
| Diagnóstico de cobertura | 520 ms | 161 ms |
| Nome do perfil próprio | 859 ms | 93 ms |
| Saúde das integrações | 826 ms | 65 ms |

Os 15 cenários de medição passaram. As medianas descrevem o ambiente local simulado.

A referência original permanece na porta 74. As mudanças desta branch estão no worktree local e aguardam solicitação explícita de commit, push ou publicação.
