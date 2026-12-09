# ADR 032 — CPF do parlamentar na implantação

- Estado: aceito
- Data: 2026-12-06
- Complementa: [ADR 024](ADR-024-planos-implantacao-faturamento-mandato.md) e contrato C10 v1.9.

## Contexto

O superadmin precisa informar o CPF do parlamentar ao criar um gabinete C10. CPF é dado pessoal identificador. A identidade parlamentar é consultada no catálogo oficial, que não fornece nem confirma esse CPF.

## Opções consideradas

- Persistir CPF em claro no documento do tenant: facilita leitura, mas amplia acesso de membros e leitores administrativos.
- Não persistir ou guardar somente fingerprint: limita exposição, mas impede consultar o dado informado nos detalhes de implantação.
- Guardar envelope cifrado em coleção comercial privada e revelar em uma consulta administrativa autorizada: conserva o dado com acesso restrito e permite revisar a implantação.

## Decisão

Adotar a terceira opção. `createDeployment.identity.cpf` é obrigatório, aceita somente dígitos/pontuação usual e é validado por dígitos verificadores. Essa validação não prova identidade nem associa CPF à identidade oficial; o valor é informado pelo superadmin.

Persistir apenas `parliamentarianCpfEncrypted` no acordo C10 privado, usando AES-256-GCM, chave derivada por HMAC-SHA256 com domínio `deployment.parliamentarian.cpf.encryption.v1` e AAD `deployment-parliamentarian-cpf:{tenantId}`. `getDeployment` pode decifrar e retornar `identity.cpf` após autorização normal do superadmin. `listDeployments`, documentos do tenant, recibos, tokens, auditorias e logs não incluem CPF em claro. O fingerprint no hash de idempotência usa HMAC-SHA256 com domínio `deployment.parliamentarian.cpf.v1`; não persistir hash simples do CPF.

Registros C10 anteriores sem esse envelope retornam `identity.cpf:null`; nenhuma migração ou consulta externa é presumida. O CPF acompanha o acordo privado e o histórico de cancelamento segundo as regras gerais de retenção do tenant.

## Consequências

- A implantação exige preenchimento do CPF e permite revisá-lo nos detalhes administrativos.
- Os clientes precisam enviar o CPF no contrato C10 v1.9; tentativas sem CPF ou inválidas são rejeitadas antes da criação.
- A verificação da Câmara/Senado continua confirmando apenas os dados que a fonte oficial fornece. Uma validação cadastral do CPF em fonte oficial é uma integração futura, caso venha a ser definida.
- Rotação da chave de proteção deve preservar a leitura dos envelopes históricos de CPF.
