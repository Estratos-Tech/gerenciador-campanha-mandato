# Prévia de consultas reais

Ferramenta local de teste dos componentes, separada do runtime Firebase da aplicação.

Com Node.js 22 e dependências da raiz e de `functions/` instaladas:

```bash
npm run preview:monitor
```

Abra http://127.0.0.1:4175/ e informe os temas, fontes e datas desejados. A configuração de pesquisa e o modelo de boletim identificados como fictícios não são enviados a serviços externos. As consultas reais não salvam dados em Firestore/Storage e não enviam e-mails. Nenhuma configuração Firebase, senha ou token é necessário.

O servidor só escuta em loopback e não deve ser exposto como site público. Encerre o processo para apagar sessões em memória. Não há persistência de checkpoint ou garantia de continuação entre instâncias; resultados parciais continuam sinalizados.

Para testar no site completo com login HML, configure o JSON público real do frontend e execute `npm run preview:site`. Abra http://127.0.0.1:5174/pesquisa-legislativa e entre com um administrador existente do próprio cliente ativo. Só a pesquisa usa o backend local; as outras telas mantêm serviços HML. Não execute ações de cadastro/configuração durante esse teste. O token é validado e perfil/tenant são lidos com as regras existentes, sem gravar pesquisas ou documentos. Produção conserva a Callable; publicar código em uma branch não implanta esse backend no site remoto.

Contrato canônico e limites: [Integrações](../../docs/integrations.md#consulta-interativa-de-fontes-na-área-do-candidato). Verificação: [Testes](../../docs/testing.md#prévia-local-com-consultas-reais).
