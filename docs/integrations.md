# Integrações

O inventário detalhado de endpoints, arquivos materializados, coleções intermediárias e telas consumidoras está no [Mapa de fontes e linhagem de dados](data-lineage.md). Este documento mantém as regras normativas das integrações; o mapa mantém a rastreabilidade ponta a ponta.

## Política comum

Toda integração deve ter proprietário funcional, autenticação protegida, timeout, tratamento de paginação, limite de volume, comportamento de falha e fonte identificável. Uma fonte indisponível gera resultado parcial explícito; não autoriza inventar, completar ou afirmar ausência de dados.

| Integração | Uso | Autenticação/configuração | Comportamento crítico |
| --- | --- | --- | --- |
| Firebase Auth | sessão dos usuários | projeto Firebase | perfil persistido ainda precisa ser validado |
| Firestore | dados operacionais | Auth no cliente; Admin SDK no backend | isolamento por `tenantId` |
| Cloud Storage | propostas/documentos públicos arquivados | backend | acesso direto bloqueado |
| Banco do Brasil | Pix, lotes, conferência e webhook | configuração cifrada por tenant, certificado e segredos | aceite técnico não é pagamento concluído |
| TSE | candidatos, resultados, propostas e fotos | fonte pública | validar eleição, cargo, território e identificador |
| Câmara dos Deputados | agenda, discursos, proposições e notas | fonte pública | paginação e cobertura parcial explícitas |
| Senado Federal | agenda, pronunciamentos e processos | fonte pública | paginação e cobertura parcial explícitas |
| Portal da Transparência | execução/pagamentos de emendas | token protegido | fase/documento não prova crédito em conta |
| SIOP | orçamento, autoria e remanejamentos | CPF/senha cifrados ou token legado | sessão em memória; não registrar resposta de login |
| Transferegov | planos, documentos, programas, chamamentos, prazos e elegibilidade | fonte pública | não somar valores sem semântica compatível; RP inferido deve ser sinalizado |
| InvestSUS/FNS, EstruturaSUAS e SIMEC/FNDE | propostas, instrumentos e situações operacionais de emendas com rota setorial confirmada | token e endpoint institucional cifrados por tenant quando aplicável | exigir código oficial completo; falha parcial preserva snapshot e não confirma ausência nem pagamento |
| Meta WhatsApp | mensagens, templates, webhook e status | tokens/segredos protegidos | validar assinatura e consentimento/destino |
| Meta Instagram | métricas e snapshots | OAuth/segredos protegidos | vínculo com tenant e validade do token |
| OpenAI/Workers AI | classificação, análise e transcrição | chave protegida | limitar dados enviados e validar saída |

## Regras de implementação

- Nunca confiar em nome livre quando existe identificador oficial.
- Persistir a origem, o identificador externo e o instante de coleta quando necessário à auditoria.
- Separar erro de autenticação, indisponibilidade, limite, resposta vazia e dado ausente.
- Não repetir automaticamente operações com efeito financeiro sem idempotência.
- Aplicar deduplicação em webhooks, notificações e lotes.
- Não registrar tokens, senhas, certificados, payloads pessoais completos ou respostas de login.
- Testes externos devem usar credenciais e destinatários de teste autorizados.

## Fonte normativa por área

- Emendas e pesquisa: [Módulo Emendas](modules/amendments.md).
- Pagamentos BB: [Módulo Financeiro](modules/finance.md).
- TSE e atividade pública: [Módulo Mandato](modules/mandate.md).
- Meta/WhatsApp: [Módulo Comunicação](modules/communications.md).
- Evidências datadas: [Registro de validações](validation-log.md).
