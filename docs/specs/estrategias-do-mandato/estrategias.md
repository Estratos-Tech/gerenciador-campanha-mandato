# Ficha EST01 — Estratégias do Mandato

## Objetivo

Permitir que pessoas autorizadas consultem o portfólio estratégico do mandato,
compare prioridades territoriais e solicitem recomendações de IA sem conceder à
IA autoridade para publicar, alterar dados sem comando ou cruzar tenants.

## Rota e dependências

- Rota: `/estrategias`
- Destino: `political.strategies`
- Permissão de entrada: `politica.estrategias.read`
- Escrita: `politica.estrategias.write`
- Análise: `politica.estrategias.analyze`
- Contrato: `docs/specs/estrategia-e-instagram.md`
- Dependência de integração: adapter `strategy` em `bootstrapAdmin`.

## Comportamento atual

A rota ativa carrega perfil, portfólio e inteligência pelo namespace `strategy`
de `bootstrapAdmin`. Criação, edição, seleção de posts e conversas usam as ações
do contrato, com grants de leitura, escrita e análise. Indicadores ausentes
aparecem como indisponíveis; a validação visual com sessão autenticada e fontes
remotas ainda depende do ambiente de homologação.

## Comportamento esperado

Carregar dados pelo contrato `strategy`, exibir origem e indisponibilidade,
separar fato/meta/recomendação, controlar ações pelos grants e preservar o
histórico de conversa somente após sucesso.

## Tasks e critérios de aceitação

### EST01-01 · Stitch

Executor: Design/Stitch. Depende de: nenhuma.

- [ ] Entregar ZIP versionado com a visão geral e estados da rota.
- [ ] Demonstrar carregamento, erro, vazio, indisponibilidade e sucesso da IA.
- [ ] Demonstrar a distinção visual entre dado, meta, hipótese e recomendação.
- [ ] Validar desktop, celular, claro, escuro, foco e `aria-live`.
- [ ] Registrar na ficha o arquivo ZIP, a versão e as interações aprovadas.

### EST01-INT · Integração Codex

Executor: Codex. Depende de: EST01-01.

- [ ] Comparar ZIP, base Stitch anterior quando disponível e árvore local.
- [ ] Registrar diff, divergências e decisões antes de incorporar os trechos.
- [ ] Preservar navegação, permissões e contratos existentes.
- [ ] Conferir a prévia local nos estados claro/escuro e desktop/celular.
- [ ] Entregar resumo, arquivos, verificações e mensagem sugerida para o commit.

### EST01-02 · Engenharia Codex

Executor: Codex. Depende de: EST01-INT.

- [ ] Trocar fixtures e `/api/ai/coach` pelo fluxo `strategy` autorizado.
- [ ] Aplicar read/write/analyze sem ampliar tenant ou expor segredo.
- [ ] Preservar texto digitado e não duplicar turnos em erro ou repetição.
- [ ] Diferenciar fonte indisponível, lista vazia e zero confirmado.
- [ ] Cobrir a rota com testes de permissão, falha parcial e retry.
- [ ] Entregar resumo, arquivos, verificações e mensagem sugerida para o commit.

## Sugestão de commit por etapa

- `EST01-01`: `feat(stitch): aprovar apresentação de Estratégias do Mandato`
- `EST01-INT`: `feat(integracao): incorporar ZIP de Estratégias do Mandato`
- `EST01-02`: `feat(estrategias): integrar contrato autorizado de estratégia`
