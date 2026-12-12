# ADR 014 — Prévia isolada do Assistente com emuladores

- Estado: aceito
- Data: 2026-12-11
- Substitui: parcialmente o ADR 011, somente quanto à prévia de teste explicitamente solicitada para o Assistente.
- Complemento posterior: o [ADR 015](ADR-015-openai-previa-assistente.md) permite OpenAI por comando explícito, preservando o modo Gemini deste registro.

## Contexto

O usuário autorizou conectar a tela do Assistente a Auth e Firestore locais para testar sem alterar dados, configurações ou permissões na nuvem. O fluxo normal usa homologação remota e a política interna é inacessível à identidade do navegador. Esse bloqueio não autoriza enfraquecer regras ou supor autorização legada. O diagnóstico de backend isolado não valida a tela completa.

## Opções consideradas

Alterar regras/IAM da homologação contraria o escopo atual. Simular respostas e anunciá-las como Gemini real não fornece evidência de integração. Uma prévia explicitamente separada permite testar a SPA existente, autenticação, autorização canônica e dados fictícios locais.

## Decisão

Disponibilizar `preview:assistant:emulator` em `127.0.0.1:5175`, somente em desenvolvimento, com projeto fixo `demo-campanha-bb`, Auth local 9099 e Firestore local 8180. A opção `VITE_ASSISTANT_EMULATOR=true` exige a configuração pública fictícia exata e hostname 127.0.0.1; build e configurações divergentes falham. O fluxo padrão de homologação/produção do ADR 011 permanece vigente.

A mesma SPA mostra aviso de dados fictícios e entrada em dois gabinetes locais sem senha real. O backend valida token Auth emulado e tenant, chama o mesmo motor de autorização/leitura e descarta respostas canceladas. Outros endpoints privilegiados ficam indisponíveis nesse modo; SDKs Firebase ficam direcionados a endereços locais e a página restringe conexões externas. Nenhuma regra de banco é relaxada.

Metadados da IA e fixtures ficam no emulador; a chave existente é lida da proteção local apenas pelo backend. Gemini real é o padrão desse comando e o modo fictício exige comando explícito, identificado na tela. Não há fallback após falha. Cada interação real pode aguardar até 55 segundos, respeitando o prazo total de 120 segundos do motor e o cancelamento. O restante do produto conserva seus prazos/configurações.

## Consequências

Permite validação visual e de isolamento sem credenciais de leitura da homologação. Não comprova acesso HML, disponibilidade futura do Gemini, entrega WhatsApp ou conclusão dos demais módulos. Fixtures e contas locais conhecidas são removidas ao encerrar normalmente; não há exportação/importação de dados reais. Não habilita esse modo em deploy nem autoriza publicação.
