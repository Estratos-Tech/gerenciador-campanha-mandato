# Matriz de conformidade por CNPJ

A funcionalidade **Conformidade** consulta um CNPJ e apresenta uma matriz por área. Cadastro encontrado, situação cadastral regular, elegibilidade e habilitação em programa são fatos diferentes; portanto, o sistema não produz um “habilitado geral”.

Cada resultado informa status, fonte, data da consulta, eventual data de atualização, pendência e observação específica. `not_configured` representa integração ausente; `unavailable` representa falha técnica; nenhum dos dois significa irregularidade.

A rota `/conformidade` é acessível ao administrador autenticado. A interface usa as superfícies e controles do Mandato para o formulário, a identificação e as verificações por área. Regularidade recebe destaque azul; pendências, falhas de fonte e integração ausente mantêm rótulos próprios. Uma nova busca limpa o retrato anterior para não associá-lo a outro CNPJ; erro de consulta aparece separado da matriz. A tecla Enter envia o formulário, e o carregamento e os erros têm estados acessíveis.

Cada consulta autenticada é persistida integralmente em `complianceCnpjQueries`, incluindo a resposta normalizada e o payload recebido da fonte. `complianceCnpjLatest` mantém o retrato mais recente por tenant e CNPJ. As duas coleções são gravadas apenas pelo backend; o histórico registra o usuário, a fonte e a data da coleta, sem armazenar credenciais.

O classificador diferencia ONG/OSC, município/prefeitura, fundo municipal, secretaria, unidade executora/gestora, entidade pública e estabelecimento de saúde, além de matriz e filial. CNES só é aplicável a entidades com estabelecimento de saúde. Fundo municipal não é tratado como sinônimo de prefeitura.

## Configuração

As fontes são configuradas no backend, sem credenciais ou dados sensíveis no código:

```text
COMPLIANCE_RECEITA_URL=https://endpoint-oficial/{cnpj}
COMPLIANCE_MDS_URL=...
COMPLIANCE_CNES_URL=...
COMPLIANCE_CAUC_URL=...
COMPLIANCE_TRANSFEREGOV_URL=...
COMPLIANCE_TRANSPARENCIA_URL=...
```

Os adaptadores devem usar fontes oficiais e separar ausência de cadastro, resposta vazia, indisponibilidade e erro de autenticação. A consulta de MDS/SUAS deve manter separados CadSUAS, CNEAS, CMAS, CEBAS, fundo, conselho, plano e repasses FNAS. CAUC, Transferegov e CEIS/CNEP/CEPIM também dependem do escopo e da data da verificação.
