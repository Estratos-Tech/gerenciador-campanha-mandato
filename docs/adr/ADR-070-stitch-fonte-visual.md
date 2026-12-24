# ADR 070 — Stitch como fonte única de verdade visual

- Estado: aceito
- Data: 2026-12-21
- Substitui parcialmente: [ADR 0001](0001-repository-source-of-truth.md), exclusivamente quanto à autoria da apresentação visual do Mandato Prime. As decisões relativas a código, arquitetura, segurança, contratos, testes e documentação permanecem vigentes.

## Contexto

O Mandato Prime tem um projeto original do Stitch com App Shell, design system e catálogo de telas. Diretrizes antigas de outras identidades visuais e implementações locais concorrentes produziram divergências em Top Bar, Side Menu, background e componentes. O usuário decidiu manter o Stitch como referência visual exclusiva e exigir a transposição rastreável das telas para o código.

## Opções consideradas

- Manter uma especificação visual autônoma no repositório, com duplicação de tokens, layouts e componentes e risco de divergência.
- Usar o projeto original Stitch como autoridade visual e versionar suas exportações no Git, mantendo os contratos funcionais e de segurança no repositório.

## Decisão

Adotar o projeto original DESIGN_V2 (`8312957410390299811`) como fonte única de verdade da apresentação do Mandato Prime. Novas telas e alterações visuais são geradas ou editadas no mesmo projeto, usando seu design system. O código consome uma exportação identificada, reutiliza componentes e tokens compartilhados e comprova correspondência visual antes de considerar a integração concluída.

O Git permanece a fonte única de verdade do sistema executável, incluindo arquitetura, comportamento, regras de negócio, permissões, segurança, acessibilidade, contratos e testes. A exportação visual versionada permite reproduzir e auditar a versão consumida sem depender de acesso permanente ao Stitch. Se houver conflito entre apresentação e regra funcional, resolve-se a regra no repositório e atualiza-se a apresentação no Stitch.

O [fluxo obrigatório e os critérios de comparação](../../DESIGN.md) são canônicos. O [índice das referências](../references/stitch/README.md) identifica as exportações usadas por tela. A mudança não implica nova plataforma de frontend ou dependência do Stitch em tempo de execução.

## Consequências

- Uma mudança visual precisa de referência do projeto original, exportação rastreável e comparação com a rota renderizada, nos temas e dimensões aplicáveis.
- Componentes e tokens executáveis são derivados da referência visual original. A revisão do código observa as regras de acesso e os testes existentes.
- Se a geração ou exportação estiver indisponível, a tarefa visual registra a dependência e o trabalho independente pode continuar.
- Os registros históricos de identidades anteriores permanecem como evidências, enquanto suas prescrições visuais deixam de orientar novas telas.
- A validação visual, a funcional e a homologação real são verificações distintas. O avanço técnico não autoriza publicação ou commit sem solicitação.

Integração na rollback da decisão originalmente registrada como ADR 066 no worktree `guarda-chuva-stitch-atualizado`. O número 066 desta branch identifica a classificação pública da Câmara e foi preservado. As referências Figma da implementação existente passam a ser históricas.
