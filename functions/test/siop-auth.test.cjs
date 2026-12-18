const { test } = require("node:test");
const assert = require("node:assert/strict");
const { siopAccessToken, siopCredentials, siop, testSiopItemsConnection } = require("../lib/amendments-core");
test("connection probe verifies items access and discards unrelated or malformed results", async () => {
  const original = global.fetch;
  const config = { year: 2025, authorCode: "0001", siopToken: "synthetic-probe-token" };
  const cases = [
    [{ data: { itens: [] } }, true],
    [{ data: { itens: [{ classificacao: { autor: 1, exercicio: 2025 } }] } }, true],
    [{ data: { itens: [{ classificacao: { autor: "0002", exercicio: 2025 } }] } }, false],
    [{ data: { itens: [{ classificacao: { autor: "0001", exercicio: 2024 } }] } }, false],
    [{ data: { itens: [] }, errors: [{ message: "synthetic" }] }, false],
    [{ data: { itens: {} } }, false],
  ];
  try {
    for (const [body, expected] of cases) {
      let calls = 0;
      global.fetch = async (url, init) => {
        calls++;
        assert.match(String(url), /\/modulo\/impositivo\/itens\/api$/);
        assert.equal(init.headers.Authorization, `Bearer ${config.siopToken}`);
        assert.equal(init.redirect, "error");
        assert.match(JSON.parse(init.body).query, /exercicio:"2025",autor:"0001"/);
        assert.doesNotMatch(JSON.parse(init.body).query, /beneficiario|detalhamento|valor/);
        return new Response(JSON.stringify(body));
      };
      assert.equal(await testSiopItemsConnection(config), expected);
      assert.equal(calls, 1);
    }
  } finally {
    global.fetch = original;
  }
});
test("SIOP preserves, replaces and removes credentials without mixing users", () => {
  const old = { siopCpf: "12345678901", siopPassword: "old secret" };
  assert.deepEqual(siopCredentials({}, old), old);
  assert.throws(() => siopCredentials({ siopCpf: "12345678902" }, old), /senha/);
  assert.throws(() => siopCredentials({ siopCpf: "123" }, {}), /juntos/);
  assert.deepEqual(siopCredentials({ clear_siopLogin: true }, old), {
    siopCpf: "",
    siopPassword: "",
  });
  assert.equal(siopCredentials({ siopPassword: " new secret " }, old).siopPassword, " new secret ");
});
test("each tenant logs in independently and fresh credentials override expired manual tokens", async () => {
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(
      JSON.stringify("abcdefghijklmnopqrstuv." + JSON.parse(init.body).cpf.replace(/\D/g, "")),
    );
  };
  try {
    for (const cpf of ["12345678901", "12345678902", "12345678901"])
      assert.equal(
        await siopAccessToken({ siopCpf: cpf, siopPassword: "private", siopToken: "expired" }),
        "abcdefghijklmnopqrstuv." + cpf,
      );
    assert.equal(calls.length, 3);
    assert.equal(calls[0].init.redirect, "error");
  } finally {
    global.fetch = original;
  }
});
test("login failures never expose response secrets or silently use a stale token", async () => {
  const original = global.fetch;
  try {
    for (const response of [
      new Response("password secret", { status: 401 }),
      new Response(JSON.stringify({ error: "password secret" })),
      new Response("<html>password secret</html>"),
    ]) {
      global.fetch = async () => response;
      await assert.rejects(
        () =>
          siopAccessToken({
            siopCpf: "12345678901",
            siopPassword: "private",
            siopToken: "fallback",
          }),
        (e) => !e.message.includes("secret") && !e.message.includes("private"),
      );
    }
  } finally {
    global.fetch = original;
  }
});
test("fresh login token is used for the GraphQL query and only results are returned", async () => {
  const original = global.fetch;
  let count = 0;
  global.fetch = async (url, init) => {
    if (++count === 1) {
      assert.equal(JSON.parse(init.body).cpf, "123.456.789-01");
      return new Response(
        JSON.stringify({ tokenSiop: "abcdefghijklmnopqrstuv", refreshToken: "not-exposed" }),
      );
    }
    assert.equal(init.headers.Authorization, "Bearer abcdefghijklmnopqrstuv");
    return new Response(JSON.stringify({ data: { itens: [] } }));
  };
  try {
    assert.deepEqual(
      await siop({
        siopCpf: "12345678901",
        siopPassword: "private",
        authorCode: "4360",
        year: 2025,
      }),
      [],
    );
    assert.equal(count, 2);
  } finally {
    global.fetch = original;
  }
});
test("SIOP reuses the same login token after an intermittent 401", async () => {
  const original = global.fetch;
  let logins = 0,
    queries = 0;
  const delays = [];
  global.fetch = async (url, init) => {
    if (String(url).includes("/login/")) {
      logins++;
      return new Response(JSON.stringify("abcdefghijklmnopqrstuv" + logins));
    }
    queries++;
    assert.equal(init.headers.Authorization, 'Bearer abcdefghijklmnopqrstuv1');
    return queries === 1
      ? new Response("", { status: 401 })
      : new Response(JSON.stringify({ data: { itens: [] } }));
  };
  try {
    assert.deepEqual(
      await siop({ siopCpf: "12345678901", siopPassword: "private", authorCode: "4360", year: 2026 },
        async (value) => delays.push(value)),
      [],
    );
    assert.equal(logins, 1);
    assert.equal(queries, 2);
    assert.deepEqual(delays, [5000]);
  } finally {
    global.fetch = original;
  }
});
test("SIOP tolerates alternating 401 and token-not-ready responses with one token", async () => {
  const original = global.fetch;
  let logins = 0, queries = 0;
  const delays = [];
  global.fetch = async (url, init) => {
    if (String(url).includes('/login/')) {
      logins++;
      return Response.json('abcdefghijklmnopqrstuv1');
    }
    queries++;
    assert.equal(init.headers.Authorization, 'Bearer abcdefghijklmnopqrstuv1');
    if (queries === 1 || queries === 3) return new Response('', { status: 401 });
    if (queries === 2) return Response.json({ errors: [{ message: 'token used before issued' }] });
    return Response.json({ data: { itens: [] } });
  };
  try {
    assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},
      async value=>delays.push(value)),[]);
    assert.equal(logins,1);
    assert.equal(queries,4);
    assert.deepEqual(delays,[5000,5000,5000]);
  }finally{global.fetch=original;}
});
test("SIOP stops at the first valid response after 20 seconds", async () => {
  const original = global.fetch;
  let logins = 0, queries = 0;
  const delays = [];
  global.fetch = async (url) => {
    if (String(url).includes('/login/')) {
      logins++;
      return Response.json('abcdefghijklmnopqrstuv1');
    }
    queries++;
    return queries < 5 ? new Response('', {status:401}) : Response.json({data:{itens:[]}});
  };
  try {
    assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},
      async value=>delays.push(value)),[]);
    assert.equal(logins,1);
    assert.equal(queries,5);
    assert.deepEqual(delays,[5000,5000,5000,5000]);
  }finally{global.fetch=original;}
});
test("SIOP waits for a freshly issued token when its services have clock skew", async () => {
  const original = global.fetch;
  let logins = 0,
    queries = 0;
  const delays = [];
  global.fetch = async (url) => {
    if (String(url).includes("/login/")) {
      logins++;
      return new Response(JSON.stringify("abcdefghijklmnopqrstuv"));
    }
    queries++;
    return new Response(
      JSON.stringify(
        queries < 3
          ? { errors: [{ message: "erro ao buscar autores: token used before issued" }] }
          : { data: { itens: [] } },
      ),
    );
  };
  try {
    assert.deepEqual(
      await siop(
        { siopCpf: "12345678901", siopPassword: "private", authorCode: "4360", year: 2026 },
        async (value) => {
          delays.push(value);
        },
      ),
      [],
    );
    assert.equal(logins, 1);
    assert.equal(queries, 3);
    assert.deepEqual(delays, [5000, 5000]);
  } finally {
    global.fetch = original;
  }
});
test("SIOP opens one new session after the first token keeps receiving 401", async () => {
  const original = global.fetch;
  let logins = 0, queries = 0;
  const delays = [];
  global.fetch = async (url, init) => {
    if (String(url).includes('/login/')) {
      logins++;
      return Response.json(`abcdefghijklmnopqrstuv${logins}`);
    }
    queries++;
    assert.equal(init.headers.Authorization, `Bearer abcdefghijklmnopqrstuv${queries <= 7 ? 1 : 2}`);
    return queries <= 7 ? new Response('', {status:401}) : Response.json({data:{itens:[]}});
  };
  try {
    assert.deepEqual(await siop({siopCpf:'12345678901',siopPassword:'private',authorCode:'4360',year:2026},
      async value=>delays.push(value)),[]);
    assert.equal(logins,2);
    assert.equal(queries,8);
    assert.deepEqual(delays,[5000,5000,5000,5000,5000,5000]);
  }finally{global.fetch=original;}
});
test("SIOP reports persistent clock skew without calling it an invalid credential", async () => {
  const original = global.fetch;
  global.fetch = async (url) =>
    String(url).includes("/login/")
      ? new Response(JSON.stringify("abcdefghijklmnopqrstuv"))
      : new Response(JSON.stringify({ errors: [{ message: "token used before issued" }] }));
  try {
    await assert.rejects(
      () =>
        siop(
          { siopCpf: "12345678901", siopPassword: "private", authorCode: "4360", year: 2026 },
          async () => {},
        ),
      /diferença de horário/,
    );
  } finally {
    global.fetch = original;
  }
});
test("SIOP renews once only after bounded 401 retries and does not retry a manual token", async () => {
  const original = global.fetch;
  let logins = 0,
    queries = 0;
  const delays = [];
  global.fetch = async (url) => {
    if (String(url).includes("/login/")) {
      logins++;
      return new Response(JSON.stringify("abcdefghijklmnopqrstuv"));
    }
    queries++;
    return new Response("", { status: 401 });
  };
  try {
    await assert.rejects(
      () =>
        siop({ siopCpf: "12345678901", siopPassword: "private", authorCode: "4360", year: 2026 },
          async value=>delays.push(value)),
      /HTTP 401/,
    );
    assert.equal(logins, 2);
    assert.equal(queries, 8);
    assert.deepEqual(delays, [5000,5000,5000,5000,5000,5000]);
    await assert.rejects(
      () => siop({ siopToken: "manual", authorCode: "4360", year: 2026 }),
      /HTTP 401/,
    );
    assert.equal(logins, 2);
    assert.equal(queries, 9);
  } finally {
    global.fetch = original;
  }
});
test("SIOP uses string filters and joins short official codes only with matching year and author", async () => {
  const original = global.fetch;
  let author = "4360";
  global.fetch = async (url, init) => {
    const q = JSON.parse(init.body).query;
    assert.ok(q.includes('exercicio:"2025",autor:"4360"'));
    return new Response(
      JSON.stringify({
        data: {
          itens: [
            {
              classificacao: { emenda: "43600001", exercicio: "2025", autor: author },
              valor: { dotacao: 0 },
              detalhamento: [],
            },
          ],
        },
      }),
    );
  };
  try {
    const cfg = { siopToken: "manual", year: 2025, authorCode: "4360" };
    const rows = await siop(cfg);
    assert.equal(rows[0].amendment, "202543600001");
    author = "9999";
    await assert.rejects(() => siop(cfg), /outro autor/);
  } finally {
    global.fetch = original;
  }
});
