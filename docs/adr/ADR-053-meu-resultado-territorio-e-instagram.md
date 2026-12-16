# ADR 053 — Território e Instagram em Meu Resultado

- Estado: aceito
- Data: 2026-12-14
- Substitui: a indisponibilidade geral da distribuição municipal histórica do ADR 052. O limite histórico por RA do DF permanece. Complementa os ADRs 006, 007 e 050.

## Contexto

O responsável solicitou reproduzir a estrutura visual do legado e suas integrações. Em seguida, destinou a conversa com IA ao AI Mandato Coach, retirando-a de Meu Resultado. O gabinete de homologação usa uma candidatura confirmada de 2022; a distribuição anterior atendia somente 2026. A coleta legada de métricas também invocava um escritor bloqueado para C02.

## Decisão

Manter em Meu Resultado identidade/foto, votos, custos agregados, ranking e detalhe territorial, período e indicadores completos do Instagram e sua análise pontual. Não implementar chat, histórico, pergunta livre ou limpeza de conversa nessa página. A integração futura da conversa no Coach está delimitada no [C09](../specs/mandato-prime-briefs-contract.md#integração-futura-da-conversa-sobre-o-parlamentar).

Reutilizar o acervo TSE e o leitor ZIP do legado para os municípios de 2018/2022, processando o membro da UF por streaming limitado e confrontando candidatura, número, exercício, cargo, turno, zonas e total oficial. Preservar origem, data e hash do membro. Somar votos nominais válidos, distinguir divergência de total e não relabelar Brasília como RA. Em 2026, reutilizar o leitor municipal/RA existente.

Reutilizar a integração Meta em leitura C02 sem executar o escritor legado de snapshots. A autorização é relida após o provedor. A conexão OAuth usa os segredos já protegidos e exige gestão de integrações; estado temporário vinculado a UID/gabinete/retorno, uso único, conciliação e reserva da conta impedem adoção por outro gabinete. Somente retornos de homologação e desenvolvimento local explicitamente permitidos são aceitos. O titular autoriza a conta profissional na Meta; não há conexão simulada ou credencial no navegador.

A análise pontual usa o provedor OpenAI do legado, `store:false`, apenas com métricas autorizadas do Instagram. Exige leitura do Instagram e gestão de Meu Resultado; não recebe despesas, histórico compartilhado ou contexto enviado pelo cliente. Reserva e recibo por UUID impedem repetir automaticamente inferência de resultado incerto. Não existe coleção de conversa nessa integração. Contratos executáveis e limites no [contrato de Meu Resultado](../specs/mandato-prime-my-result-contract.md).

## Consequências

As ações novas são aditivas à Callable existente, sem novos grants nem concessão automática de acesso. Percentual histórico e RAs históricas sem fonte confirmada permanecem indisponíveis. A autorização real na Meta e o cadastro do retorno no aplicativo são pré-requisitos externos; testes sintéticos não os comprovam. Publicação e aceitação real devem constar do registro de validações.

O [ADR 055](ADR-055-percentual-eleitoral-historico.md) substitui posteriormente a indisponibilidade geral do percentual histórico ao integrar o denominador oficial do TSE. O limite das RAs históricas permanece.
