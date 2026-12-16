# ADR 055 — Percentual eleitoral histórico com denominador do TSE

- Estado: aceito
- Data: 2026-12-14
- Substitui: somente a indisponibilidade geral do percentual histórico nos ADRs 052 e 053.

## Contexto

A projeção histórica confirma os votos nominais do parlamentar, mas não traz o denominador; a interface mostrava “sem percentual” mesmo quando o TSE publica o total de votos válidos do mesmo recorte.

## Opções consideradas

- Manter o percentual indisponível.
- Usar a soma de votos nominais de candidatos como aproximação, excluindo votos de legenda.
- Consultar o detalhe oficial da apuração por município e zona para obter `QT_TOTAL_VOTOS_VALIDOS`.

## Decisão

Adotar a terceira opção para 2018/2022. Ler apenas o arquivo da UF no ZIP oficial do TSE com os limites de streaming existentes. Somar uma vez por município/zona/trânsito para eleição ordinária, mesmo ano, cargo, turno e UF da candidatura. Exigir eleição única, inteiros não negativos, total positivo e votos do candidato não superiores ao denominador. O percentual exibido é `votos do candidato / votos válidos × 100`, arredondado a duas casas. A resposta traz URL e hash do arquivo consultado. Se a fonte falhar ou divergir, manter somente o percentual indisponível; os votos confirmados continuam disponíveis.

## Consequências

Uma consulta histórica pode ler outro arquivo TSE, sujeito a prazo e limites de tamanho. O percentual é verificável por cargo/turno/UF e inclui votos válidos de legenda quando aplicável. 2026 continua usando o percentual da apuração já integrada.
