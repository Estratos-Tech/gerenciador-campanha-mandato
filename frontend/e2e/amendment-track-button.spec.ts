import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
import { samplePortfolio, summaryFixture } from "./support/amendment-snapshot";

for (const width of [390, 1280]) {
  test(`acompanhamento confirma, atualiza e remove sem esperar nova listagem (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    let active = false,
      revision = 0;
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fixture = await persona(
      page,
      ["orcamento.emendas.read", "orcamento.registros.write"],
      ["budget.amendments"],
      false,
      async (name, data) => {
        if (name !== "manageAmendments") return;
        if (data.action === "searchSummaries")
          return summaryFixture(samplePortfolio.slice(0, 2), data);
        if (data.action === "trackedList")
          return {
            result: {
              items: active
                ? [{ amendment: samplePortfolio[0].amendment }]
                : [],
              unavailableYears: [],
            },
          };
        if (data.action === "trackAmendment") {
          if (data.active) await delayed;
          active = data.active;
          return {
            result: { amendment: data.amendment, active, revision: ++revision },
          };
        }
      },
    );
    await fixture.login("/consulta-emendas");
    const card = page.locator("[data-amendment-card]").first();
    await card.locator("summary").first().click();
    const follow = card.getByRole("button", {
      name: "Acompanhar emenda",
      exact: true,
    });
    await expect(follow).toBeEnabled();
    await follow.scrollIntoViewIfNeeded();
    // Same-turn repeated clicks must send only one mutation.
    await follow.evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await expect(
      card.getByRole("button", { name: "Salvando acompanhamento…" }),
    ).toBeDisabled();
    expect(
      fixture.calls.filter((call) => call.data.action === "trackAmendment"),
    ).toHaveLength(1);
    await page.screenshot({
      path: `/tmp/acompanhamento-salvando-${width}.png`,
    });
    release();
    const remove = card.getByRole("button", {
      name: "Remover acompanhamento",
      exact: true,
    });
    await expect(remove).toBeEnabled();
    await expect(remove).toHaveAttribute("aria-pressed", "true");
    await expect(
      card.getByText("Em acompanhamento", { exact: true }),
    ).toBeVisible();
    expect(
      fixture.calls.filter((call) => call.data.action === "trackedList"),
    ).toHaveLength(1);
    await page.reload();
    await card.locator("summary").first().click();
    await expect(remove).toBeEnabled();
    await remove.click();
    await expect(follow).toBeEnabled();
    await expect(follow).toHaveAttribute("aria-pressed", "false");
    await expect(
      card.getByText("Em acompanhamento", { exact: true }),
    ).toHaveCount(0);
    expect(
      fixture.calls
        .filter((call) => call.data.action === "trackAmendment")
        .map((call) => call.data.active),
    ).toEqual([true, false]);
  });
}

test("falha na gravação preserva o estado e permite nova tentativa", async ({
  page,
}) => {
  let fail = true;
  const fixture = await persona(
    page,
    ["orcamento.emendas.read", "orcamento.registros.write"],
    ["budget.amendments"],
    false,
    (name, data) => {
      if (name !== "manageAmendments") return;
      if (data.action === "searchSummaries")
        return summaryFixture(samplePortfolio.slice(0, 1), data);
      if (data.action === "trackAmendment") {
        if (fail) {
          fail = false;
          return {
            error: {
              status: "UNAVAILABLE",
              message: "Falha temporária ao salvar",
            },
          };
        }
        return {
          result: { amendment: data.amendment, active: true, revision: 1 },
        };
      }
    },
  );
  await fixture.login("/consulta-emendas");
  const card = page.locator("[data-amendment-card]").first();
  await card.locator("summary").first().click();
  const follow = card.getByRole("button", {
    name: "Acompanhar emenda",
    exact: true,
  });
  await follow.click();
  await expect
    .poll(
      () =>
        fixture.calls.filter((call) => call.data.action === "trackAmendment")
          .length,
    )
    .toBe(1);
  await expect(follow).toBeEnabled();
  await expect(
    card.getByRole("alert").filter({ hasText: "Falha temporária ao salvar" }),
  ).toBeVisible();
  await expect(follow).toBeEnabled();
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await expect(card.getByRole("alert")).toHaveCSS("color", "rgb(220, 38, 38)");
  await card.getByRole("alert").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/acompanhamento-falha.png" });
  await follow.click();
  await expect(
    card.getByRole("button", { name: "Remover acompanhamento", exact: true }),
  ).toBeEnabled();
  await expect(card.getByRole("alert")).toHaveCount(0);
});

test("falha ao ler acompanhamento mostra retentativa e conta de leitura não pode gravar", async ({
  page,
}) => {
  let fail = true;
  const fixture = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.amendments"],
    false,
    (name, data) => {
      if (name !== "manageAmendments") return;
      if (data.action === "searchSummaries")
        return summaryFixture(samplePortfolio.slice(0, 1), data);
      if (data.action === "trackedList" && fail) {
        fail = false;
        return {
          error: { status: "UNAVAILABLE", message: "Falha na listagem" },
        };
      }
    },
  );
  await fixture.login("/consulta-emendas");
  await expect(
    page.getByText("Não foi possível consultar o acompanhamento.", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Tentar consultar acompanhamento" })
    .click();
  await expect(
    page.getByText("Não foi possível consultar o acompanhamento.", {
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .locator("[data-amendment-card]")
    .first()
    .locator("summary")
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Acompanhar emenda", exact: true }),
  ).toHaveCount(0);
  expect(
    fixture.calls.some((call) => call.data.action === "trackAmendment"),
  ).toBe(false);
});
