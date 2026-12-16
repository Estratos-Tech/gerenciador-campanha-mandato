# ADR 050 — Meu Resultado no gabinete C02

- Estado: aceito para implementação local
- Atualização: a escolha manual independente e o recorte exclusivo de 2026 são substituídos, para gabinetes com parlamentar oficial, pelo [ADR 052](ADR-052-candidatura-do-parlamentar-por-exercicio.md).
- Data: 2026-12-14
- Substitui: o bloqueio de integração de Meu Resultado do mapa de transição, para o recorte descrito no contrato v1. Complementa os ADRs 005 e 020.

## Contexto

A interface Stitch contém dados de exemplo. O legado oferece votação TSE 2026, distribuição territorial, despesas e Instagram por gabinete. A navegação C02 precisa de uma projeção autorizada que vincule as fontes à candidatura do gabinete.

## Decisão

Adicionar a Callable modular `mandatoMyResult`, com gate inicialmente desligado e destino `political.myResult`. Reutilizar leitores de eleição e território do WhatsApp e métricas Instagram do legado. A consulta usa a candidatura persistida no tenant do membro autenticado. A configuração exige ação própria, confirmação TSE e revisão com recibo transacional. Resultado, custo agregado e Instagram têm grants independentes. Revalidar autorização e identidade após chamadas externas.

Por escolha explícita do responsável, o custo segue o legado e soma todas as despesas não canceladas do gabinete, de todos os períodos cadastrados. A interface declara a origem e o recorte. A confirmação eleitoral se limita à eleição de 2026 coberta pelos leitores existentes. Dados ausentes ou fontes em falha não são convertidos em zero. A arquitetura continua no monólito modular Firebase com Next.js.

## Consequências

Grants e gate precisam de configuração remota autorizada. Nenhum perfil ou plano recebe acesso por nome de papel. A conexão do Instagram existente pode ser usada, mas OAuth de contas C02 permanece no fluxo de integração próprio. Histórico eleitoral de outros anos requer evolução explícita do leitor e do contrato. O [contrato v1](../specs/mandato-prime-my-result-contract.md) define operações, dados e validação.
