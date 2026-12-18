import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const code = "202641200018";
const permissions = ["orcamento.emendas.read", "orcamento.registros.write", "gabinete.equipe.read"];
function service({ failure = "", noteFailure = false } = {}) {
  let revision = 1,
    stage = "queue",
    priority = "normal",
    ownerLabel = "",
    noteRevision = 0;
  let note: any = null;
  let fail = true;
  return (name: string, data: any) => {
    if (name !== "manageAmendments") return;
    const row = {
      amendment: code,
      paymentStatus: "Empenhada",
      rows: [
        {
          detail: "Ampliação da unidade de saúde",
          beneficiary: "Município de teste",
        },
      ],
    };
    switch (data.action) {
      case "trackedPage":
        return {
          result: {
            version: 1,
            year: 2026,
            items: [
              {
                amendment: code,
                year: 2026,
                stage,
                priority,
                ownerLabel,
                nextReviewDate: null,
                revision,
                noteCount: note && !note.deleted ? 1 : 0,
                latestNote: note?.deleted ? null : note?.text || null,
                row,
              },
            ],
            next: null,
          },
        };
      case "trackedNotes":
        return { result: { notes: note ? [note] : [], next: null } };
      case "moveTrackedAmendment":
      case "updateTrackedAmendment":
        if (failure && fail) {
          fail = false;
          return {
            error: {
              status: failure,
              message: "Falha simulada",
              details: {
                reason: failure === "ABORTED" ? "REVISION_CONFLICT" : undefined,
              },
            },
          };
        }
        stage = data.stage || stage;
        priority = data.fields?.priority || priority;
        ownerLabel = data.fields?.ownerLabel ?? ownerLabel;
        revision++;
        return { result: { amendment: code, stage, revision } };
      case "trackedOperation":
        return { result: { status: "completed", revision } };
      case "addTrackedNote":
        if (!note)
          note = {
            id: data.noteId,
            text: data.text,
            authorName: "Pessoa de teste",
            createdAt: "2026-12-15T12:00:00Z",
            revision: 0,
            deleted: false,
            updatedAt: null,
          };
        if (noteFailure && fail) {
          fail = false;
          return {
            error: { status: "UNAVAILABLE", message: "Conexão interrompida" },
          };
        }
        return { result: { id: note.id } };
      case "updateTrackedNote":
        note = {
          ...note,
          text: data.text,
          revision: ++noteRevision,
          updatedAt: "2026-12-15T13:00:00Z",
        };
        return {
          result: { id: note.id, revision: noteRevision, deleted: false },
        };
      case "deleteTrackedNote":
        note = {
          ...note,
          text: "Anotação excluída.",
          revision: ++noteRevision,
          deleted: true,
        };
        return {
          result: { id: note.id, revision: noteRevision, deleted: true },
        };
    }
  };
}
for (const mobile of [false, true])
  test(`cartão persistido, anotações e dossiê ${mobile ? "celular escuro" : "desktop claro"}`, async ({
    page,
  }) => {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.addInitScript(
      (theme) => localStorage.setItem("mp-theme", theme),
      mobile ? "dark" : "light",
    );
    const p = await persona(
      page,
      permissions,
      ["budget.tracking", "budget.consultation", "budget.detail"],
      false,
      service(),
    );
    await p.login("/acompanhamento-kanban");
    await expect(page.getByRole("link", { name: code, exact: true })).toHaveAttribute(
      "href",
      `/detalhe-emenda?codigo=${code}`,
    );
    await page.getByRole("button", { name: "Avançar →" }).click();
    await expect(
      page
        .locator("section")
        .filter({
          has: page.getByRole("heading", { name: "Em revisão", exact: true }),
        })
        .getByText("Ampliação da unidade de saúde"),
    ).toBeVisible();
    const move = p.calls.find((call) => call.data.action === "moveTrackedAmendment")!.data;
    expect(move.expectedRevision).toBe(1);
    expect(move.operationId).toMatch(/^[\da-f-]{36}$/);
    await page.getByRole("button", { name: `Abrir cartão ${code}` }).click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("combobox", { name: "Prioridade", exact: true }).selectOption("critical");
    await modal
      .getByRole("combobox", { name: "Responsável da equipe", exact: true })
      .selectOption("Assessor de teste");
    await modal.getByRole("button", { name: "Salvar planejamento", exact: true }).click();
    await modal.getByLabel("Nova anotação").fill("Aguardar documentação da prefeitura");
    await modal.getByRole("button", { name: "Adicionar anotação", exact: true }).click();
    await expect(
      modal.getByText("Aguardar documentação da prefeitura", { exact: true }),
    ).toBeVisible();
    await modal.getByRole("button", { name: "Editar", exact: true }).click();
    await modal.getByLabel("Editar anotação").fill("Documentação recebida");
    await modal.getByRole("button", { name: "Salvar anotação", exact: true }).click();
    await expect(modal.getByText("Documentação recebida", { exact: true })).toBeVisible();
    await modal.getByRole("button", { name: "Excluir", exact: true }).click();
    await modal.getByRole("button", { name: "Confirmar exclusão", exact: true }).click();
    await expect(modal.getByText("Anotação excluída.", { exact: true })).toBeVisible();
    await page.screenshot({
      path: `/tmp/mandato-kanban-${mobile ? "mobile-dark" : "desktop-light"}-card.png`,
    });
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Assessor de teste", { exact: true })).toBeVisible();
    await expect(page.getByText("Crítica", { exact: true }).last()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `/tmp/mandato-kanban-${mobile ? "mobile-dark" : "desktop-light"}.png`,
      fullPage: true,
    });
  });
test("resultado incerto de nota preserva a identidade da solicitação", async ({ page }) => {
  const p = await persona(
    page,
    permissions,
    ["budget.tracking"],
    false,
    service({ noteFailure: true }),
  );
  await p.login("/acompanhamento-kanban");
  await page.getByRole("button", { name: `Abrir cartão ${code}` }).click();
  await page.getByLabel("Nova anotação").fill("Solicitação única");
  await page.getByRole("button", { name: "Adicionar anotação", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar gravação da anotação" }).click();
  await expect(
    page.getByRole("dialog").getByText("Solicitação única", { exact: true }),
  ).toBeVisible();
  const writes = p.calls.filter((call) => call.data.action === "addTrackedNote");
  expect(writes).toHaveLength(2);
  expect(writes[0].data.noteId).toBe(writes[1].data.noteId);
});
test("leitura sem escrita abre e fecha cartão sem consultar equipe", async ({ page }) => {
  const p = await persona(page, [permissions[0]], ["budget.tracking"], false, service());
  await p.login("/acompanhamento-kanban");
  await expect(page.getByRole("button", { name: "Avançar →" })).toBeDisabled();
  await page.getByRole("button", { name: `Abrir cartão ${code}` }).click();
  await expect(page.getByLabel("Nova anotação")).toHaveCount(0);
  await page.getByRole("button", { name: "Fechar cartão" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    p.calls.some((call) => call.name === "mandatoTeam" && call.data.action === "listMembers"),
  ).toBe(false);
});
for (const failure of ["ABORTED", "UNAVAILABLE", "PERMISSION_DENIED"])
  test(`gravação com ${failure} não simula sucesso`, async ({ page }) => {
    const p = await persona(page, permissions, ["budget.tracking"], false, service({ failure }));
    await p.login("/acompanhamento-kanban");
    await page.getByRole("button", { name: "Avançar →" }).click();
    if (failure === "PERMISSION_DENIED") {
      await expect(
        page.getByText("Acesso ao acompanhamento indisponível. Os dados privados foram ocultados."),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: code, exact: true })).toHaveCount(0);
    } else {
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Falha simulada");
      if (failure === "UNAVAILABLE") {
        await expect(page.getByRole("button", { name: "Avançar →" })).toBeDisabled();
        await page.getByRole("button", { name: "Consultar operação pendente" }).click();
      } else {
        await expect(
          page
            .locator("section")
            .filter({
              has: page.getByRole("heading", {
                name: "Para revisar",
                exact: true,
              }),
            })
            .getByRole("article"),
        ).toBeVisible();
        await page.getByRole("button", { name: "Atualizar quadro" }).click();
      }
      await expect(page.getByRole("button", { name: "Avançar →" })).toBeEnabled();
    }
    expect(p.calls.filter((call) => call.data.action === "moveTrackedAmendment")).toHaveLength(1);
  });
test("planejamento incerto pode ser consultado dentro do cartão", async ({ page }) => {
  const p = await persona(
    page,
    permissions,
    ["budget.tracking"],
    false,
    service({ failure: "UNAVAILABLE" }),
  );
  await p.login("/acompanhamento-kanban");
  await page.getByRole("button", { name: `Abrir cartão ${code}` }).click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("combobox", { name: "Prioridade", exact: true }).selectOption("high");
  await modal.getByRole("button", { name: "Salvar planejamento", exact: true }).click();
  await expect(modal.getByRole("button", { name: "Fechar cartão" })).toBeDisabled();
  await modal.getByRole("button", { name: "Consultar operação pendente" }).click();
  await expect(modal.getByRole("button", { name: "Fechar cartão" })).toBeEnabled();
  expect(p.calls.filter((call) => call.data.action === "updateTrackedAmendment")).toHaveLength(1);
});
test("paginação não omite emendas e ausência do retrato é explícita", async ({ page }) => {
  const other = "202641200019";
  const p = await persona(page, permissions, ["budget.tracking"], false, (name, data) => {
    if (name !== "manageAmendments" || data.action !== "trackedPage") return;
    return {
      result: {
        version: 1,
        year: 2026,
        next: data.after ? null : code,
        items: [
          {
            amendment: data.after ? other : code,
            year: 2026,
            stage: "queue",
            priority: "normal",
            ownerLabel: "",
            nextReviewDate: null,
            revision: 0,
            noteCount: 0,
            latestNote: null,
            row: null,
          },
        ],
      },
    };
  });
  await p.login("/emendas/acompanhamento");
  await expect(page.getByText("Retrato oficial indisponível", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Carregar mais emendas" }).click();
  await expect(page.getByRole("link", { name: other, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carregar mais emendas" })).toHaveCount(0);
  expect(
    p.calls.filter((call) => call.data.action === "trackedPage").map((call) => call.data.after),
  ).toEqual([undefined, code]);
});
test("arraste altera apenas a etapa interna", async ({ page }) => {
  const p = await persona(page, permissions, ["budget.tracking"], false, service());
  await p.login("/acompanhamento-kanban");
  await page.getByRole("article").dragTo(
    page.locator("section").filter({
      has: page.getByRole("heading", {
        name: "Aguardando retorno",
        exact: true,
      }),
    }),
  );
  await expect(
    page
      .locator("section")
      .filter({
        has: page.getByRole("heading", {
          name: "Aguardando retorno",
          exact: true,
        }),
      })
      .getByRole("article"),
  ).toBeVisible();
  expect(p.calls.find((call) => call.data.action === "moveTrackedAmendment")?.data.stage).toBe(
    "waiting",
  );
  await expect(page.getByText("Situação oficial: Empenhada", { exact: true })).toBeVisible();
});

test("movimentação aparece antes da resposta e enfileira cliques com a revisão confirmada", async ({
  page,
}) => {
  const backend = service();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  const p = await persona(page, permissions, ["budget.tracking"], false, async (name, data) => {
    if (name === "manageAmendments" && data.action === "moveTrackedAmendment" && first) {
      first = false;
      await gate;
    }
    return backend(name, data);
  });
  await p.login("/acompanhamento-kanban");
  const column = (name: string) =>
    page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
  try {
    await page.getByRole("button", { name: "Avançar →" }).click();
    await expect(column("Em revisão").getByRole("article")).toBeVisible();
    await expect(page.getByText("Salvando movimentação…", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Avançar →" }).click();
    await expect(column("Aguardando retorno").getByRole("article")).toBeVisible();
    expect(p.calls.filter((call) => call.data.action === "moveTrackedAmendment")).toHaveLength(1);
  } finally {
    release();
  }
  await expect(page.getByText("Salvando movimentação…", { exact: true })).toHaveCount(0);
  await expect(column("Aguardando retorno").getByRole("article")).toBeVisible();
  const writes = p.calls.filter((call) => call.data.action === "moveTrackedAmendment");
  expect(writes.map((call) => [call.data.stage, call.data.expectedRevision])).toEqual([
    ["reviewing", 1],
    ["waiting", 2],
  ]);
  expect(writes[0].data.operationId).not.toBe(writes[1].data.operationId);
  await page.reload();
  await expect(column("Aguardando retorno").getByRole("article")).toBeVisible();
});

test("salvar um cartão não bloqueia outro nem depende da releitura", async ({ page }) => {
  const other = "202641200019";
  const backends = new Map([
    [code, service()],
    [other, service()],
  ]);
  let releaseMove!: () => void;
  let releaseRead!: () => void;
  const moveGate = new Promise<void>((resolve) => {
    releaseMove = resolve;
  });
  const readGate = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  let holdReads = false;
  const p = await persona(page, permissions, ["budget.tracking"], false, async (name, data) => {
    if (name !== "manageAmendments") return;
    if (data.action === "trackedPage") {
      if (holdReads) await readGate;
      const responses = [...backends].map(([id, backend]) => {
        const response = backend(name, data)! as any;
        const item = response.result.items[0];
        return {
          ...item,
          amendment: id,
          row: { ...item.row, amendment: id },
        };
      });
      return {
        result: { version: 1, year: 2026, items: responses, next: null },
      };
    }
    if (data.action === "moveTrackedAmendment") {
      if (data.amendment === code) await moveGate;
      holdReads = true;
      const response = backends.get(data.amendment)!(name, data)! as any;
      return {
        result: {
          ...response.result,
          amendment: data.amendment,
          stage: data.stage,
        },
      };
    }
  });
  await p.login("/acompanhamento-kanban");
  const card = (id: string) =>
    page.getByRole("article").filter({ has: page.getByRole("link", { name: id, exact: true }) });
  try {
    await card(code).getByRole("button", { name: "Avançar →" }).click();
    await card(other).getByRole("button", { name: "Avançar →" }).click();
    await expect(card(other).getByText("Salvando movimentação…", { exact: true })).toHaveCount(0);
    await expect(card(code).getByText("Salvando movimentação…", { exact: true })).toBeVisible();
    const reviewing = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Em revisão", exact: true }),
    });
    await expect(reviewing.getByRole("article")).toHaveCount(2);
    expect(p.calls.filter((call) => call.data.action === "moveTrackedAmendment")).toHaveLength(2);
    await card(other).getByRole("button", { name: "Avançar →" }).click();
    await expect(
      page
        .locator("section")
        .filter({
          has: page.getByRole("heading", {
            name: "Aguardando retorno",
            exact: true,
          }),
        })
        .getByRole("article"),
    ).toHaveCount(1);
    await expect(card(other).getByText("Salvando movimentação…", { exact: true })).toHaveCount(0);
    expect(
      p.calls.filter((call) => call.data.action === "moveTrackedAmendment").at(-1)?.data
        .expectedRevision,
    ).toBe(2);
  } finally {
    releaseMove();
    releaseRead();
  }
  await expect(page.getByText("Salvando movimentação…", { exact: true })).toHaveCount(0);
});
