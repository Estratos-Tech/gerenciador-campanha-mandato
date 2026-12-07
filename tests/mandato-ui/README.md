# E2E programados do Mandato Prime

Suíte headless dos componentes reais do login C01 e do design do Console C02. Reutiliza as mesmas fixtures das prévias, com contexto de navegador novo por cenário e bloqueio de toda requisição externa. **Não testa Firebase real, envio de e-mail, aceite público ou produção.** Não precisa de contas, credenciais ou servidores de prévia em execução e não altera as abas abertas pelo usuário.

## Executar

Requisitos: dependências já instaladas do projeto, Playwright e Chromium disponíveis. Não há instalação automática nem alterações de package/lockfile. Se Playwright e seu navegador estiverem instalados no projeto, basta executar os comandos abaixo. Para usar outra instalação existente, configure uma vez no terminal:

```bash
export PLAYWRIGHT_MODULE=/caminho/para/playwright/index.mjs
export CHROME_BIN=/caminho/para/chrome
```

No ambiente em que esta suíte foi criada, foram utilizados `/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs` e `/opt/google/chrome/chrome`, respectivamente. Esses caminhos são configuração local, não dependências portáteis do projeto. `CHROME_BIN` pode ser omitido quando o Chromium instalado pelo Playwright estiver disponível. Em ambientes restritos, a inicialização do navegador pode exigir permissão de execução; falha de preparação resulta em exit code 1, nunca em sucesso sem testes.

```bash
# Toda a suíte, antes de entregar uma tela:
node tests/mandato-ui.browser.mjs

# Regressão específica do fechamento: desktop/mobile × claro/escuro:
node tests/mandato-ui.browser.mjs --group=modal-close

# Somente deslizamento do seletor e brilho de foco:
node tests/mandato-ui.browser.mjs --group=theme-switch
node tests/mandato-ui.browser.mjs --group=motion
node tests/mandato-ui.browser.mjs --group=typography
node tests/mandato-ui.browser.mjs --group=integrations
node tests/mandato-ui.browser.mjs --group=navigation
node tests/mandato-ui.browser.mjs --group=tracking
node tests/mandato-ui.browser.mjs --group=budget
node tests/mandato-ui.browser.mjs --group=house
node tests/mandato-ui.browser.mjs --group=legislative

# Apenas a área alterada:
node tests/mandato-ui.browser.mjs --group=login
node tests/mandato-ui.browser.mjs --group=console
node tests/mandato-ui.browser.mjs --group=console-list
node tests/mandato-ui.browser.mjs --group=console-invites
node tests/mandato-ui.browser.mjs --group=login-errors

# Fluxos principais ou um cenário específico:
node tests/mandato-ui.browser.mjs --group=smoke
node tests/mandato-ui.browser.mjs --group=console --match=REVISION_CONFLICT

# Conferir seleção sem abrir navegador/compilar:
node tests/mandato-ui.browser.mjs --group=modal-close --list

# Gerar capturas nos checkpoints ao alterar o visual:
node tests/mandato-ui.browser.mjs --screenshots
```

O padrão usa três cenários em paralelo, cada um com seu contexto isolado. Ajuste por `--workers=1` até `--workers=8` conforme os recursos. Os cenários de interpolação visual são executados em série, após os demais, para não competir por quadros de renderização. O runner não faz retries automáticos: uma falha precisa ser analisada, e uma mutação de resultado incerto não é repetida para fabricar sucesso. `--match` filtra pelo nome, sem diferenciar maiúsculas; seleção sem cenários falha explicitamente.

## Resultados compactos

- Sucesso: apenas contagem, duração e caminho do relatório no terminal.
- Falha: nome do cenário e primeira linha do erro; screenshot e trace salvos automaticamente.
- Sem `--screenshots`, cenários aprovados não geram capturas. Os traces dos cenários aprovados são descartados.
- `.local/mandato-e2e/latest.json` é um resumo pequeno com contagens, caminhos e falhas.
- `.local/mandato-e2e/run-*/report.json` contém o relatório completo, separado por cenário. Falhas incluem `failure.png` e `trace.zip`. `--screenshots` acrescenta capturas em checkpoints de login, listagem e modal.
- Bundles temporários são removidos ao final. Relatórios e evidências ficam em `.local/`, já ignorado pelo Git. A suíte usa diretório novo por execução e não sobrescreve os bundles das prévias nas portas 5186/5196.

O exit code é 0 somente quando todos os cenários selecionados foram executados e aprovados. Falha de preparação ou execução parcial também retorna 1. Para abrir um trace local, use `playwright show-trace /caminho/trace.zip` na instalação configurada; não envie o artefato para serviços externos.

## Fluxos cobertos

Login: campos e validação, visibilidade de senha, progresso, erro genérico de credenciais, sete motivos C01, DTO incompatível, falta de backend sem fallback, perfil pendente/alterado/indisponível, restauração, administrador explícito, corridas entre UID/logout, desmontagem privada, teclado e preferência de tema.

Console: autorização de entrada e ausência de consulta indevida, listagem/filtros/cursor/vazios/erros, revisão nula, estados dos convites, catálogo e seleção Câmara/Senado, revisão e criação, cópia inicial e descarte do link, reemissão/revogação, conflitos, resultado incerto confirmado/desconhecido sem reenvio, concorrência, perda de permissão e troca de UID.

A regressão `modal-close` mede conteúdo e altura por uma sonda passiva da fixture durante a saída, aguarda a remoção real do elemento, verifica retorno de foco e confirma que o link não reaparece ao reabrir detalhes. Não usa apenas uma captura estática para alegar estabilidade da animação.

O grupo `theme-switch` cobre login e Console em desktop/mobile: confirma uma única elipse persistente, interpolação real da transição CSS para a direita e esquerda, visibilidade durante todo o deslocamento, alinhamento com o botão, brilho sem contorno afastado e respeito a movimento reduzido. A interpolação é medida em posições determinísticas da animação do próprio navegador, evitando falsos negativos por perda de quadros sob carga.

## Manutenção e economia de tokens

1. Após uma correção pequena, escolha o grupo afetado; não reconstrua o fluxo manualmente no navegador.
2. Leia o resumo do comando ou `latest.json`. Abra apenas os relatórios, screenshots e traces dos cenários que falharam.
3. Rode a suíte completa antes da entrega da tela. Use `--screenshots` quando o visual mudar, mantendo a análise de imagens nos checkpoints relevantes.
4. Acrescente novos fluxos a `login-cases.mjs` ou `console-cases.mjs`; reutilize as ações em `actions.mjs`. Conserve os cenários de negócio junto da área correspondente.
5. A revisão visual e a aprovação explícita do usuário continuam necessárias conforme `AGENTS.md`. Testes aprovados não autorizam outra tela nem demonstram integração remota.

O builder compartilhado fica em `tests/helpers/mandato-fixture.mjs`; as prévias também o consomem. Cada raiz de fixture é compilada em um processo separado, pois o scanner nativo do Tailwind mantém estado entre builds no mesmo processo. Nenhuma fixture ou controle de teste é importado pelo bundle operacional.

O grupo `motion` verifica a expansão a partir de dois botões de origem, a posição central final, a duração proporcional, as curvas de entrada/saída e a redução de movimento nos dois temas e tamanhos de tela. A origem permanece ligada ao disparador quando o conteúdo muda de altura.

O grupo `typography` verifica a escala de 16/14 px, entrelinha, números tabulares e ausência de transbordamento na página e no modal, nos dois temas e tamanhos. Confere o contraste dos tokens de texto auxiliar e destaque sobre amostras conservadoras da paleta; não substitui uma auditoria de todos os estados e fundos renderizados.

## Integrações C03

`node tests/mandato-integrations-preview.mjs` serve a prévia sintética em `http://127.0.0.1:5197/integracoes`; `--build-only` recompila sem abrir servidor. O grupo `integrations` cobre saúde por exercício/fonte, falha com retrato anterior preservado, leitura sem gestão, cadastro inicial, troca de método, remoção, teste e cooldown, resultado incerto sem repetição, conflito, indisponibilidade e respostas tardias após troca de exercício ou acesso. Utilize somente valores fictícios: a fixture não faz conexões nem grava credenciais reais e retém apenas estados sanitizados e contadores. Não habilita a Callable C03 em ambiente remoto.

O contrato e a validação dos DTOs do frontend ficam em `lib/mandato-integrations-design.ts`. Testes de projeção, datas, revisão e preservação de evidências: `node --test tests/mandato-integrations.test.mjs`.

## Navegação por módulos

O grupo `navigation` usa uma fixture exclusiva do shell (`mandato-navigation.tsx`) para testar dois módulos com destinos locais, sem montar operações de negócio. Cobre troca de módulo e página, sidebar contextual, teclado, histórico, recarga, permissão removida e recuperação pelo único módulo disponível; verifica também o contexto real de design C03 com um único módulo. O catálogo puro é protegido por `node --test tests/prime-navigation.test.mjs`. Regras canônicas: `docs/frontend-navigation.md`.

## Acompanhamento C04

`node tests/mandato-tracking-preview.mjs` publica a fixture local em `http://127.0.0.1:5198/emendas/acompanhamento`. O grupo `tracking` verifica paginação de 20 registros, totais separados, notas e histórico, revisão, recibos, encerramento, resultado incerto, escopo, fechamento e gesto de arraste com confirmação. A fonte é sintética; não acessa Firestore nem a Callable real. Unitários: `node --test tests/mandato-tracking.test.mjs`. O contrato consumido e os limites ficam em `docs/specs/mandato-prime-tracking-design.md`.

C06–C09: `node tests/mandato-ui.browser.mjs --group=workbench --screenshots`. Subgrupos: `drafts`, `monitors`, `political`, `events`, `briefs`, `workbench-errors`. O transporte e as fontes continuam sintéticos.

Shell/perfis personalizados C02 v2: `node tests/mandato-ui.browser.mjs --group=governance-v2 --screenshots`. Fonte sintética e entrada exclusivas; não acessa o endpoint lógico v2 no ambiente.

C02 v2 completo: grupo `governance-v2`; recortes `mandate-shell-v2`, `profiles-v2`, `team-v2`, `receipts-v2`. A recuperação após recarga usa serviço sintético no processo do runner, com rota interceptada: mantém somente o UUID no navegador e não acessa Firebase.

### Roteiro E2E operacional de Equipe

Executar somente em ambiente de teste autorizado, com `mandatoTeam` v2, App Check e gabinete C02 v2 prontos. Usar duas contas reais de teste no mesmo gabinete: gestor com `office.team` e ações de equipe, e assessor ativo sem `gabinete.equipe.read`/`office.team`. A prévia da porta 5201/5202 não serve para este roteiro.

1. Em sessão limpa, abrir `/gabinete/equipe` diretamente. Confirmar que o login C01 aparece antes de qualquer dado de equipe.
2. Entrar como gestor. Confirmar que a projeção anuncia `office.team`, a página abre, o gabinete autenticado aparece e não há aviso de prévia ou dados sintéticos. Conferir chamadas autenticadas com App Check e ausência de listeners de outro gabinete.
3. Usar **Sair** na própria tela. Confirmar retorno ao login e que voltar/recarregar o link direto não revela equipe antes de nova autenticação.
4. Entrar como assessor restrito por link direto. Confirmar página indisponível ou acesso não confirmado, sem lista, perfis ou controles de mutação.
5. No assessor, receber temporariamente o perfil de leitura já preparado pelo gestor, conferir Equipe em modo leitura e manter a página aberta. Pelo gestor em outra sessão, remover a atribuição do perfil temporário (ou retirar os grants dele), revalidar a projeção e confirmar que a página fecha, descarta respostas tardias e não relê Equipe. Isso testa revogação granular sem alterar o perfil restrito original do assessor.

Registrar URL/ambiente, versão e gate da Callable, identidade de teste anonimizada, resultado de cada passo e se o fluxo usou Firebase real ou fixture. Não usar contas pessoais, nem atribuir sucesso ao E2E real a partir do grupo sintético `governance-v2`.
