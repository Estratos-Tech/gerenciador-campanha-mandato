# Registro de validações

Este arquivo indexa evidências datadas. A especificação vigente está nos documentos de módulo; uma validação antiga não garante o estado atual.

## 2026-10-31 — Estrutura documental

- Criado índice canônico da documentação.
- Separadas especificação, decisão arquitetural e evidência histórica.
- Registradas decisões iniciais sobre fonte de verdade, tenant e confirmação financeira.
- Adicionado `npm run check:docs` para verificar documentos canônicos e links locais.
- Configurado GitBook com raiz em `docs/`, página inicial e navegação explícita em `SUMMARY.md`.

## 2026-11-09 — Validação local da implementação de CI/CD

- Ambiente: Linux/Nix local, branch `feat/ci-cd`, alterações de CI/CD ainda não commitadas.
- Toolchain: Node.js `22.23.4`, npm `10.9.9`, OpenJDK `21.0.12.1`; repetição dos testes com OpenSSL `3.6.5` disponível no `PATH`.
- Escopo: instalação pelos dois lockfiles, lint, documentação, builds, testes unitários, integração Firestore e proteções da configuração de deploy.
- Dados: projeto fictício `demo-campanha-bb` no emulador; nenhum deploy ou teste bancário externo executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes instalados; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes instalados; lockfile inalterado |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | estrutura canônica e links locais válidos |
| `npm run check:deploy` | aprovado | frontend Vite e TypeScript de Functions compilados; aviso não fatal de chunks maiores que 500 kB |
| `npm run test:unit` com OpenSSL | falhou | 155 testes reportados: 154 aprovados, 1 falhou ao carregar o arquivo de certificados |
| `npm run test:integration` com OpenSSL | falhou | 39 testes: 38 aprovados, 1 falhou; emulador iniciado e encerrado corretamente |
| `npm run test:ci-config` após revisão | aprovado | 42 testes das proteções e geração de configuração de deploy |
| `actionlint .github/workflows/ci-deploy.yml` | aprovado | actionlint `1.7.12`, sem achados |
| Diagnósticos do editor | aprovado na revisão | nenhum diagnóstico reportado |

### Bloqueios encontrados

1. **Certificado legado:** `functions/test/certificate-settings.test.cjs` executa OpenSSL para gerar `legacy.pfx` com `PBE-SHA1-RC2-40` e `PBE-SHA1-3DES`. Na primeira execução faltava o binário (`ENOENT`). Com OpenSSL instalado, a geração ainda termina com código 1. O teste suprime stderr, portanto a causa exata de configuração/provider não foi confirmada. O arquivo falha antes de registrar todos os seus cenários; a contagem reportada não representa todos os casos pretendidos. Investigar compatibilidade da fixture com o OpenSSL utilizado, preservando a cobertura de RC2 e de identidade do certificado.
2. **Emendas:** `functions/test/amendments-auth-handler.test.cjs`, cenário `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos`, retorna `UF do parlamentar não está configurada no cliente.` durante a sincronização. Investigar a preparação do tenant e o contrato da sincronização antes de alterar a regra ou o cenário.

Nenhum teste foi removido, ignorado ou enfraquecido para tornar o pipeline verde. Os arquivos desses testes não foram alterados nesta implementação. O CI deve continuar bloqueando a publicação enquanto essas falhas persistirem.

### Avisos e limites

- O relatório automático do npm na instalação apontou 59 vulnerabilidades na raiz (2 baixas, 28 moderadas, 26 altas, 3 críticas) e 13 em `functions` (9 moderadas, 3 altas, 1 crítica). Esses números são evidência desta instalação, não triagem de explorabilidade. Não foi executado `npm audit fix`; a atualização das dependências exige análise própria.
- O build do frontend não substitui uma checagem TypeScript independente do frontend; o workflow atual compila TypeScript do backend e empacota o frontend.
- Os testes novos de resolução da configuração Firebase estão incluídos em `test:unit`; a falha de certificado é independente deles.
- Não houve execução dos workflows no GitHub, autenticação real por OIDC/WIF, publicação em homologação/produção ou ensaio de recuperação remoto.
- Aprovações, proteção de branches, projeto de homologação, sites e permissões ainda precisam ser configurados externamente. Consulte [CI/CD](ci-cd.md).
- Os logs locais desta execução ficaram em `/tmp/campanha-validation-*.log`; são temporários e não constituem artefatos publicados ou permanentes.

## Registros anteriores preservados

- [Emendas e pesquisa legislativa](emendas-e-pesquisa-legislativa.md): implementações, testes e verificações externas de outubro de 2026.
- [Fontes públicas do mandato](mandato-fontes-publicas.md): verificações de propostas e comunicação.
- [Layout e histórico do mandato](mandato-layout.md): validações de interface, mapas, fotos e histórico eleitoral.

Esses arquivos contêm detalhes úteis de execução e contexto. Regras permanentes extraídas deles estão resumidas nos documentos normativos de módulo.

## Modelo de entrada

```markdown
## AAAA-MM-DD — título

- Ambiente: local, homologação ou produção.
- Versão/commit: identificador, quando disponível.
- Escopo: componentes e integrações testados.
- Procedimento: comandos ou cenário executado.
- Resultado: aprovado, parcial ou falhou.
- Limitações: o que não foi testado ou depende de terceiro.
- Dados: somente identificadores não sensíveis.
```
