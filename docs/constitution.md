# Constituição e Guardrails do Projeto

**Status:** Proposto para adoção
**Versão:** 1.0
**Base da reconstrução:** código, regras, testes e documentação em 2026-11-01

Este documento transforma padrões observados em regras explícitas para mudanças humanas ou geradas por IA. Onde a implementação atual diverge, a divergência é débito técnico — não uma exceção automática à regra.

## 1. Fonte de verdade e rastreabilidade

1. Código executável, testes, regras Firebase e documentação versionada formam a fonte de verdade, conforme ADR 0001.
2. Mudança de regra de negócio atualiza no mesmo PR a spec, os testes e, quando estrutural, um ADR.
3. Evidência datada de deploy/teste não substitui especificação vigente.
4. Todo documento em `docs/` deve constar de `docs/SUMMARY.md` e passar por `npm run check:docs`.
5. Contexto não comprovado é marcado `[INFERIDO]`; hipótese de negócio não vira requisito sem validação do responsável.

## 2. Isolamento multi-tenant

1. `tenantId` é obrigatório em todo documento operacional, salvo subcoleção cuja raiz exclusiva já tenha sido validada.
2. Todo handler começa resolvendo: identidade autenticada, perfil ativo, papel/escopo, `tenantId` efetivo e estado do tenant.
3. Buscar um documento por ID nunca basta. Antes de ler, alterar, enviar mensagem ou derivar vínculos, comparar `document.tenantId` com o tenant autorizado.
4. Em atualização, validar tenant antes e depois; troca de tenant é operação de migração explícita.
5. Consultas administrativas devem filtrar por tenant no banco, não apenas em memória.
6. `platform_admin` é permissão persistida e auditada. Email, nome, rota oculta ou parâmetro do cliente não concedem privilégio.
7. Tenant pausado bloqueia operações do frontend e do backend, exceto administração de plataforma explicitamente autorizada.
8. Fallback de tenant legado não pode ser introduzido em código novo.

## 3. Autorização e privacidade

1. Negar por padrão. Interface oculta não é fronteira de segurança.
2. Cloud Functions reconstroem autorização; payload do navegador só contém intenção e dados de entrada.
3. Toda nova operação recebe testes: autorizado, papel inadequado, usuário inativo, tenant pausado e outro tenant.
4. CPF, telefone, endereço, mensagens, certificados, tokens e credenciais são dados sensíveis.
5. Logs usam identificadores mínimos e nunca incluem segredo, certificado, áudio integral, senha, token, resposta de login ou payload pessoal completo.
6. Links públicos com capacidade de alteração usam token aleatório, hash persistido, expiração/revogação e escopo mínimo.
7. Erro de autorização não revela se existe registro de outro tenant.

## 4. Organização do código

1. Frontend React/TypeScript fica em `app/`, componentes compartilhados em `components/`, regras puras/tipos em `lib/` e entrada Vite em `firebase-app/`.
2. Backend fica em `functions/src/`; cada domínio novo usa módulo próprio com handler, regras puras e testes correspondentes.
3. Não adicionar novas ações genéricas a `createPerson` ou namespaces não relacionados a `reviewFinanceDuplicate`. Preferir callable com nome do domínio e contrato explícito.
4. Funções de autorização, envelope de erro, proveniência e idempotência devem ser reutilizadas, não copiadas.
5. Código novo evita `any`; entradas externas recebem validação runtime de forma, tamanho, enum e limites.
6. Arquivo gerado (`firebase-dist`, catálogos e snapshots) deve declarar gerador e não ser editado manualmente.
7. Configuração específica de ambiente/cliente não fica hardcoded em módulo de domínio.

## 5. Contratos e erros

1. Cada callable/HTTP documenta entradas, respostas e códigos de erro na spec.
2. Usar erros distintos para: não autenticado, não autorizado, entrada inválida, estado incompatível, não encontrado, conflito/concorrência, limite e indisponibilidade externa.
3. Não converter toda falha externa em `failed-precondition`; preservar categoria útil sem vazar detalhes sensíveis.
4. Operação concorrente usa versão otimista, transação, claim ou chave idempotente conforme o efeito.
5. Listas retornam paginação/limite explícito; atingir o limite não pode parecer histórico completo.

## 6. Fontes externas e IA

1. Persistir ou retornar fonte, ID externo, período, instante da consulta e limitação relevante.
2. Distinguir `not_found`, vazio, `not_configured`, `unavailable`, erro de autenticação e parcial.
3. Campo ausente não vira zero; falha não vira ausência factual.
4. Dados de fontes distintas só são unidos quando identidade e semântica forem comprovadas.
5. IA classifica, resume ou sugere; não autoriza, escolhe tenant, publica, paga ou altera estado por conta própria.
6. Saída estruturada de IA é validada e referências devem pertencer ao conjunto permitido.
7. Enviar ao modelo o menor contexto suficiente, preferindo schema e agregados a registros pessoais completos.

## 7. Finanças e efeitos externos

1. Preparado, enviado, aceito, consistente, provisionado e pago são estados diferentes.
2. Pagamento concluído exige a evidência definida na spec financeira.
3. Operação financeira ou comunicação repetível possui chave idempotente e resultado por item.
4. Timeout após envio exige consulta/conciliação antes de retry.
5. Produção não é usada para teste exploratório e liberação bancária permanece no canal autorizado.
6. Nome Pix não comprova titularidade.

## 8. Dados, auditoria e retenção

1. Audit log contém `tenantId`, ator, ação, alvo mínimo e timestamp; eventos globais identificam explicitamente escopo de plataforma.
2. Exclusão de entidade operacional sensível prefere inativação/arquivo quando rastreabilidade for necessária.
3. Retenção de mensagens, áudio, anexos, tokens públicos e caches deve ser definida por tipo de dado. **[VALIDAÇÃO PENDENTE]** Os prazos ainda não estão documentados.
4. Snapshots públicos removem campos pessoais não necessários.
5. Importação oferece modo auditoria antes de aplicar e produz conflitos revisáveis.

## 9. Testes e entrega

1. Correção de defeito inclui teste de regressão.
2. Mudança de tenant/autorização inclui teste positivo e negativos entre tenants, papéis e estados.
3. Integração externa cobre sucesso, vazio, timeout, autenticação, paginação e parcial.
4. Webhook/fila cobre assinatura inválida, duplicata, concorrência, retry e evento de outro tenant.
5. Antes do merge: `npm run check:docs`, `npm run check:deploy` e `npm run test:unit`; quando regras/Firestore mudarem, executar a suíte `npm run test:integration` isolada no CI.
6. Deploy requer autorização, verificação pós-deploy e tratamento explícito de falha parcial.

## 10. Critério de pronto para IA e humanos

Uma mudança só está pronta quando:

- o tenant e a autorização foram verificados em cada caminho de leitura/escrita;
- contrato, estados, erros e falhas parciais estão documentados;
- testes protegem invariantes e regressões;
- nenhum segredo/dado pessoal novo foi exposto;
- spec e ADR afetados foram atualizados;
- build, testes e documentação passaram;
- riscos residuais e validações pendentes estão explícitos.
