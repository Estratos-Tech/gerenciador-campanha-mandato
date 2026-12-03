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
