# Encomenda ao Stitch — Estratégias do Mandato

## Referência

- Rota: `/estrategias`
- Entrada: menu **Território, Eleitoral & Estratégia → Estratégias do Mandato**
- Referência visual recebida: captura do menu lateral com a rota selecionada.
- Entrega esperada: ZIP identificado por versão, contendo a tela aprovada e os
  estados demonstrados.

## Objetivo visual

Apresentar uma central de decisão estratégica do mandato sem transformar
recomendação de IA em fato confirmado. A página deve combinar contexto,
prioridade territorial, meta, impacto esperado e acesso explícito à análise.

## Primeira visualização

- Cabeçalho com eyebrow de inteligência decisória, título **Estratégias do
  Mandato** e descrição curta.
- Ação primária **Gerar Plano com IA**, com estado desabilitado e texto de
  progresso durante a consulta.
- Grade responsiva de estratégias com polo, meta, impacto e prioridade.
- Diferenciar claramente dado observado, hipótese, meta e recomendação.

## Estados obrigatórios

- carregamento inicial e carregamento da análise;
- sucesso com recomendação visível;
- falha da análise preservando o conteúdo já carregado;
- ausência de estratégias;
- ausência ou indisponibilidade de dados territoriais/financeiros;
- sem permissão para consultar estratégias ou IA;
- modo claro e escuro, desktop e celular.

## Interações e acessibilidade

- O foco deve retornar ao botão após o fim da análise.
- O progresso deve ser anunciado por `aria-live`; não depender apenas de cor.
- Cartões e prioridade precisam de texto acessível, não somente ícone ou badge.
- A ação de IA deve explicar que gera sugestão e não publica nem altera dados.
- Se houver detalhe de uma estratégia, o link deve transportar `strategyId` e
  permitir retorno à visão geral sem perder o estado relevante.

## Critérios visuais

- [ ] A rota é identificável no menu e mantém o item selecionado.
- [ ] A hierarquia cabeçalho → ação → estratégias é clara em desktop e celular.
- [ ] Prioridades crítica/alta têm texto, contraste e semântica suficientes.
- [ ] Carregamento, erro, vazio e indisponibilidade não usam números inventados.
- [ ] A recomendação de IA fica separada dos fatos e das metas informadas.
- [ ] O ZIP aprovado é registrado na ficha com versão, arquivo e interações.
