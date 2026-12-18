// Diagnóstico local e somente leitura. Não imprima credenciais, token ou respostas brutas.
const [year, authorCode, ...extra] = process.argv.slice(2);
if (extra.length || !/^\d{4}$/.test(year || '') || !/^\d{4}$/.test(authorCode || '')) {
  console.error('Uso: npm run siop:probe -- <exercício> <código do autor com 4 dígitos>');
  process.exit(1);
}

function promptTerminal(label, hidden = false) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stdin.setRawMode)
    throw new Error('Execute em um terminal interativo para informar as credenciais.');
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const finish = (error) => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') return finish(new Error('Consulta cancelada.'));
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u007f' || char === '\b') {
          if (value) {
            value = value.slice(0, -1);
            if (!hidden) process.stdout.write('\b \b');
          }
          continue;
        }
        if (char < ' ') continue;
        value += char;
        if (!hidden) process.stdout.write(char);
      }
    };
    process.stdin.on('data', onData);
  });
}

async function request(url, init) {
  try {
    return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(25000) });
  } catch {
    throw new Error('Falha de rede, redirecionamento ou tempo esgotado na consulta ao SIOP.');
  }
}

function graphqlErrorCategory(errors) {
  if (!Array.isArray(errors) || !errors.length) return 'nenhum';
  const messages = errors.map((error) => String(error?.message || ''));
  if (messages.some((message) => /token used before issued|token (?:is )?not active|not valid before|\bnbf\b/i.test(message)))
    return 'token_ainda_nao_aceito';
  if (messages.some((message) => /token expired|expired token|jwt expired|token expirado/i.test(message)))
    return 'token_expirado';
  if (messages.some((message) => /unauthorized|unauthenticated|invalid token|invalid signature|acesso negado/i.test(message)))
    return 'autenticacao_recusada';
  return 'outro_erro_graphql';
}

try {
  const cpf = (await promptTerminal('CPF do SIOP (11 dígitos): ')).replace(/\D/g, '');
  if (!/^\d{11}$/.test(cpf)) throw new Error('CPF deve ter 11 dígitos.');
  const password = await promptTerminal('Senha do SIOP (entrada oculta): ', true);
  if (!password) throw new Error('Senha não informada.');

  const loginUrl = 'https://www.siop.planejamento.gov.br/modulo/login/rest/login';
  console.log(`Login: requisição POST ${loginUrl}; corpo={"cpf":"[oculto]","senha":"[oculta]"}`);
  const login = await request(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cpf: cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
      senha: password,
    }),
  });
  console.log(`Login: HTTP ${login.status}`);
  if (!login.ok) throw new Error('Login recusado pelo SIOP.');
  const loginText = (await login.text()).trim();
  let token;
  try {
    const parsed = JSON.parse(loginText);
    token = typeof parsed === 'string' ? parsed : parsed?.tokenSiop;
  } catch {
    token = loginText;
  }
  if (typeof token !== 'string' || token.length < 20 || token.length > 12000 || !/^[A-Za-z0-9._~+/=-]+$/.test(token))
    throw new Error('Login não retornou um token SIOP válido.');

  const query = `{itens(filtro:{exercicio:${JSON.stringify(year)},autor:${JSON.stringify(authorCode)}}){classificacao{programacao emenda exercicio autor dotacao} valor{dotacao} detalhamento{classificacao{beneficiario} valor{beneficiario empenhado impedimento} metadados{prioridade}}}}`;
  const itemsUrl = 'https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api';
  const queryBody = JSON.stringify({ query });
  const delays = Array(6).fill(5000);
  let printedItems = false;
  for (let attempt = 1; attempt <= delays.length + 1; attempt++) {
    console.log(`Consulta ${attempt}: requisição POST ${itemsUrl}; corpo=${queryBody}; Authorization=Bearer [oculto]`);
    const response = await request(itemsUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: queryBody,
    });
    if (!response.ok) {
      await response.body?.cancel();
      console.log(`Consulta ${attempt}: HTTP ${response.status}`);
    } else {
      let result;
      try { result = await response.json(); }
      catch { throw new Error(`Consulta ${attempt}: HTTP 200, resposta JSON inválida.`); }
      const items = Array.isArray(result?.data?.itens) ? result.data.itens.length : 'formato inesperado';
      const errors = Array.isArray(result?.errors) ? result.errors.length : 0;
      console.log(`Consulta ${attempt}: HTTP ${response.status}; itens=${items}; erros GraphQL=${errors}; categoria=${graphqlErrorCategory(result?.errors)}`);
      if (!printedItems && errors === 0 && Array.isArray(result?.data?.itens)) {
        console.log('Dados das emendas retornadas pelo SIOP:');
        console.log(JSON.stringify(result.data.itens, null, 2));
        printedItems = true;
        break;
      }
    }
    if (attempt <= delays.length) {
      const seconds = delays[attempt - 1] / 1000;
      console.log(`Aguardando ${seconds} s antes da próxima consulta com o mesmo token...`);
      await new Promise((resolve) => setTimeout(resolve, delays[attempt - 1]));
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
