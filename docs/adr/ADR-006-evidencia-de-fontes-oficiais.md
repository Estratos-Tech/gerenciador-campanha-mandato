# ADR 006 — Preservação de evidência de fontes oficiais

**Status:** Aceito

## Contexto

Mandato, emendas, conformidade, reembolsos e estratégia consultam TSE, Câmara, Senado, SIOP, Portal da Transparência, Transferegov e outras fontes. Os testes protegem casos de paginação parcial, campos ausentes, divergência de autoria, indisponibilidade e estados intermediários.

**[INFERIDO]** Não foi localizado um documento anterior que compare a consolidação agressiva com a preservação da proveniência; a decisão é reconstruída do código, dos testes e da documentação atual.

## Decisão

Preservar fonte, identificador, período, instante de consulta e limites relevantes. Distinguir resposta vazia, ausência factual, falta de configuração, indisponibilidade, erro de autenticação e cobertura parcial. Não somar ou promover informações de fontes diferentes sem equivalência semântica comprovada.

## Consequências

### Positivas

- afirmações permanecem auditáveis;
- falhas externas não fabricam ausência, zero ou irregularidade;
- resultados parciais podem ser exibidos com avisos;
- análises por IA ficam limitadas ao conjunto de evidências validado.

### Negativas e dívidas

- modelos de resposta e interface ficam mais complexos;
- consumidores precisam carregar metadados e avisos;
- cada integração exige normalização e testes específicos;
- ainda não existe um envelope de proveniência único compartilhado por todos os módulos.
