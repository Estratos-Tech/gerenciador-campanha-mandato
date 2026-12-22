import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("AP04 emite QR real após confirmação e mantém link manual quando cópia falha", async ({
  page,
}) => {
  test.setTimeout(90_000);
  let saved: {
    linkId: string;
    token: string;
    expiresAt: string;
    state: string;
    createdAt: string;
  } | null = null;
  const p = await persona(
    page,
    ["politica.liderancas.read", "politica.liderancas.write"],
    ["political.leaders"],
    false,
    (name, q) => {
      if (name === "mandatoIntake" && q.action === "listCaptures")
        return { result: { version: 1, items: [], nextAfterId: null } };
      if (name === "mandatoIntake" && q.action === "listLinks")
        return {
          result: {
            version: 1,
            items: saved ? [saved] : [],
            nextAfterLinkId: null,
          },
        };
      if (name === "mandatoIntake" && q.action === "getLink")
        return {
          result: {
            version: 1,
            ...saved,
            token: saved?.state === "active" ? saved.token : undefined,
          },
        };
      if (name === "mandatoIntake" && q.action === "createLink") {
        saved = {
          linkId: "a".repeat(64),
          token: "b".repeat(43),
          expiresAt: q.expiresAt,
          state: "active",
          createdAt: new Date().toISOString(),
        };
        return {
          result: {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            linkId: "a".repeat(64),
            token: "b".repeat(43),
            expiresAt: q.expiresAt,
            state: "active",
          },
        };
      }
      if (name === "mandatoIntake" && q.action === "revokeLink") {
        saved = { ...saved!, state: "revoked", token: "" };
        return {
          result: {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            linkId: q.linkId,
            state: "revoked",
          },
        };
      }
    },
  );
  await p.login("/cartao-qr-assessor");
  await expect(
    page.getByRole("heading", {
      name: "Cartão Privado do Assessor & Capturas",
    }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("img", { name: "QR Code do link de captação emitido" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Emitir link", exact: true }).click();
  await expect(page.getByText("Link emitido. Confirme")).toBeVisible();
  await page.getByRole("checkbox", { name: "Confirmo a exibição" }).check();
  await expect(
    page.getByRole("img", { name: "QR Code do link de captação emitido" }),
  ).toBeVisible();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(Error("blocked")) },
    }),
  );
  await page.getByRole("button", { name: "Copiar", exact: true }).click();
  await expect(
    page.getByText("A cópia automática foi bloqueada."),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Link emitido" })).toHaveValue(
    /\/captacao\/b{43}/,
  );
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.getByRole("textbox", { name: "Link emitido" })).toHaveValue(
    /\/captacao\/b{43}/,
  );
  await expect(
    page.getByRole("checkbox", { name: "Confirmo a exibição" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("img", { name: "QR Code do link de captação emitido" }),
  ).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Confirmo a exibição" }).check();
  await expect(
    page.getByRole("img", { name: "QR Code do link de captação emitido" }),
  ).toBeVisible();
  expect(p.calls.some((c) => c.data.action === "getLink")).toBe(true);
  await page.getByRole("button", { name: "Revogar link atual" }).click();
  await expect(page.getByText("Link revogado. Novas capturas")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "QR Code do link de captação emitido" }),
  ).toHaveCount(0);
});

for (const permission of ["read", "write"] as const) {
  test(`AP04 perfil somente ${permission} consulta apenas a operação autorizada`, async ({
    page,
  }) => {
    const p = await persona(
      page,
      [`politica.liderancas.${permission}`],
      ["political.leaders"],
      false,
      (name, q) => {
        if (name !== "mandatoIntake") return;
        if (q.action === "listCaptures")
          return { result: { version: 1, items: [], nextAfterId: null } };
        if (q.action === "listLinks")
          return { result: { version: 1, items: [], nextAfterLinkId: null } };
      },
    );
    await p.login("/cartao-qr-assessor");
    await expect(
      page.getByRole("heading", {
        name: "Cartão Privado do Assessor & Capturas",
      }),
    ).toBeVisible();
    if (permission === "read") {
      await expect(
        page.getByText("Selecione um link para consultar seus cadastros."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Emitir link", exact: true }),
      ).toHaveCount(0);
      expect(
        p.calls.some((c) =>
          ["listLinks", "getLink", "createLink", "revokeLink"].includes(
            c.data.action,
          ),
        ),
      ).toBe(false);
    } else {
      await expect(
        page.getByText("Nenhum link emitido nesta página."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Emitir link", exact: true }),
      ).toBeEnabled();
      await expect(
        page.getByRole("heading", { name: "Registros capturados" }),
      ).toHaveCount(0);
      expect(p.calls.some((c) => c.data.action === "listCaptures")).toBe(false);
    }
  });
}

test("AP04 pagina links, recupera falha e revoga token indisponível", async ({
  page,
}) => {
  const first = "a".repeat(64),
    second = "c".repeat(64);
  let state = "active",
    fail = true;
  const summary = (linkId: string) => ({
    linkId,
    state: linkId === second ? state : "active",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    createdAt: new Date().toISOString(),
  });
  const p = await persona(
    page,
    ["politica.liderancas.write"],
    ["political.leaders"],
    false,
    (name, q) => {
      if (name !== "mandatoIntake") return;
      if (q.action === "listLinks")
        return {
          result: {
            version: 1,
            items: [summary(q.afterLinkId ? second : first)],
            nextAfterLinkId: q.afterLinkId ? null : first,
          },
        };
      if (q.action === "getLink") {
        if (q.linkId === first && fail)
          return {
            error: { status: "UNAVAILABLE", message: "Falha temporária" },
          };
        return {
          result: {
            version: 1,
            ...summary(q.linkId),
            ...(q.linkId === first
              ? { token: "b".repeat(43) }
              : { tokenUnavailable: true }),
          },
        };
      }
      if (q.action === "revokeLink") {
        state = "revoked";
        return {
          result: {
            version: 1,
            operationId: q.operationId,
            linkId: q.linkId,
            state,
          },
        };
      }
    },
  );
  await p.login("/cartao-qr-assessor");
  await expect(
    page.getByRole("button", { name: "Tentar recuperar link novamente" }),
  ).toBeVisible();
  fail = false;
  await page
    .getByRole("button", { name: "Tentar recuperar link novamente" })
    .click();
  await expect(page.getByRole("textbox", { name: "Link emitido" })).toHaveValue(
    /\/captacao\/b{43}/,
  );
  await page.getByRole("button", { name: "Mais links", exact: true }).click();
  await page.getByRole("button", { name: /cccccccccccc/ }).click();
  await expect(
    page.getByText("Link indisponível para cópia devido à rotação de chave."),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Confirmo a exibição" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Copiar", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Revogar link atual" }).click();
  await expect(page.getByText("Link revogado. Novas capturas")).toBeVisible();
  expect(p.calls.find((c) => c.data.action === "revokeLink")?.data.linkId).toBe(
    second,
  );
  expect(p.calls.some((c) => c.data.action === "listCaptures")).toBe(false);
});

test("AP04 público usa token sem login e consentimentos opcionais desmarcados", async ({
  page,
}) => {
  const p = await persona(page, [], [], false, (name, q) => {
    if (name === "mandatoIntake" && q.action === "getPublicForm")
      return {
        result: {
          version: 1,
          consentPolicy: {
            version: "intake_v1",
            service: "Usar dados para atendimento.",
            whatsapp: "Receber por WhatsApp.",
            email: "Receber por e-mail.",
          },
        },
      };
    if (name === "mandatoIntake" && q.action === "submit")
      return {
        result: {
          version: 1,
          status: "received",
          submissionId: q.submissionId,
          managementToken: "c".repeat(43),
        },
      };
    if (name === "mandatoIntake" && q.action === "withdraw")
      return { result: { version: 1, status: "withdrawn" } };
  });
  await page.goto("/captacao/" + "b".repeat(43));
  await expect(
    page.getByRole("heading", {
      name: "Cadastro para atendimento do gabinete",
    }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Nome completo" })
    .fill("Pessoa sintética");
  await page.getByRole('group',{name:'Tipo de cadastro'}).getByRole('button',{name:'Eleitor'}).click();
  await page
    .getByRole("textbox", { name: "E-mail", exact: true })
    .fill("pessoa@example.test");
  await expect(
    page.getByRole("checkbox", { name: "Receber por WhatsApp." }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Receber por e-mail." }),
  ).not.toBeChecked();
  await page
    .getByRole("checkbox", { name: "Usar dados para atendimento." })
    .check();
  await page
    .getByRole("button", { name: "Registrar cadastro", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Cadastro registrado com sucesso" }),
  ).toBeVisible();
  const submit = p.calls.find((c) => c.data.action === "submit")!;
  expect(submit.data.consents).toEqual({
    service: true,
    whatsapp: false,
    email: false,
  });
  await page
    .getByRole("button", { name: "Retirar cadastro", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Cadastro retirado", exact: true }),
  ).toBeVisible();
  expect(p.calls.some((c) => c.name === "mandatoPolitical")).toBe(false);
});

test("AP05 cancelar preserva fila e duas retiradas persistem após recarga", async ({
  page,
}) => {
  let state = "waiting",
    revision = 1;
  const events: any[] = [];
  const p = await persona(
    page,
    [
      "politica.recepcao.read",
      "politica.atendimentos.create",
      "politica.recepcao.manage",
      "politica.recepcao.history.read",
    ],
    ["political.reception"],
    false,
    (name, q) => {
      if (name !== "mandatoPolitical") return;
      if (q.action === "listAttendance")
        return {
          result: {
            version: 1,
            items: [
              {
                id: "attendance-1",
                leaderId: "leader-1",
                name: "Liderança sintética",
                kind: "visit",
                state,
                revision,
                createdAt: "2026-12-21T12:00:00.000Z",
              },
            ],
            nextAfterId: null,
          },
        };
      if (q.action === "listReception")
        return {
          result: {
            version: 1,
            items: [{ id: "leader-1", name: "Liderança sintética" }],
            nextAfterId: null,
          },
        };
      if (q.action === "listAttendanceHistory")
        return {
          result: {
            version: 1,
            leaderId: q.leaderId,
            items: [...events].reverse(),
            nextAfterId: null,
          },
        };
      if (q.action === "transitionAttendance") {
        events.push({
          id: "event-" + revision,
          attendanceId: q.attendanceId,
          fromState: state,
          toState: q.state,
          reason: q.reason ?? null,
          revision: ++revision,
          createdAt: new Date(
            Date.UTC(2026, 11, 21, 12, revision),
          ).toISOString(),
        });
        state = q.state;
        return {
          result: {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: q.attendanceId,
            revision,
          },
        };
      }
    },
  );
  await p.login("/modo-recepcao");
  await expect(page.getByRole("link", { name: "Fila da recepção" })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Fila de atendimento" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Marcar como retirado", exact: true }).click();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(
    p.calls.filter((c) => c.data.action === "transitionAttendance"),
  ).toHaveLength(0);
  for (const reason of ["Primeira retirada", "Segunda retirada"]) {
    await page.getByRole("button", { name: "Marcar como retirado", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Motivo da retirada" })
      .fill(reason);
    await page
      .getByRole("button", { name: "Confirmar retirada", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (reason.startsWith("Primeira"))
      await page.getByRole("button", { name: "Recolocar na fila" }).click();
  }
  await page.getByRole("button", { name: "Recolocar na fila" }).click();
  await page.getByRole("button", { name: "Marcar como chamado" }).click();
  await expect(page.getByRole("button", { name: "Marcar como concluído" })).toBeVisible();
  await page.getByRole("button", { name: "Marcar como concluído" }).click();
  await expect(page.getByText("Concluído", { exact: true }).first()).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Ver histórico", exact: true })
    .click();
  await expect(
    page.getByText("Primeira retirada", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Segunda retirada", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("Recepção e Carômetro abre a fila no painel lateral da mesma página", async ({ page }) => {
  const p = await persona(page,
    ["politica.liderancas.read", "politica.recepcao.read", "politica.atendimentos.create", "politica.recepcao.manage"],
    ["political.leaders", "political.reception"], false,
    (name, q) => {
      if (name !== "mandatoPolitical") return;
      if (q.action === "listLeaders") return { result: { version: 1, items: [], nextAfterId: null, scanned: 0, total: null, filterScope: "SCAN_WINDOW" } };
      if (q.action === "listReception") return { result: { version: 1, items: [{ id: "leader-1", name: "Liderança sintética" }], nextAfterId: null } };
      if (q.action === "listAttendance") return { result: { version: 1, items: [{ id: "attendance-1", leaderId: "leader-1", name: "Liderança sintética", kind: "visit", state: "waiting", revision: 1, createdAt: "2026-12-21T12:00:00.000Z", updatedAt: "2026-12-21T12:05:00.000Z" }], nextAfterId: null } };
    },
  );
  await p.login("/diretorio-liderancas");
  await expect(page.getByRole("heading", { name: "Recepção e Carômetro" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Fila da recepção" })).toHaveCount(0);
  await page.getByRole("button", { name: "Abrir fila da recepção" }).click();
  const panel = page.getByRole("complementary", { name: "Fila da recepção" });
  await expect(panel.getByRole("heading", { name: "Registrar Liderança na Fila" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Fila de atendimento" })).toBeVisible();
  const registrationTop = (await panel.getByRole("heading", { name: "Registrar Liderança na Fila" }).boundingBox())?.y;
  const queueTop = (await panel.getByRole("heading", { name: "Fila de atendimento" }).boundingBox())?.y;
  expect(registrationTop).toBeLessThan(queueTop!);
  await expect(panel.getByText(/Registrado em/)).toBeVisible();
  await expect(panel.getByText(/Última movimentação em/)).toBeVisible();
  await page.getByRole("button", { name: "Fechar painel da recepção" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/\/diretorio-liderancas$/);
});

test("AP06 período muda consulta e conflito conserva rascunho ao recarregar revisão", async ({
  page,
}) => {
  let revision = "revision-existing-01",
    saveCount = 0;
  const item = {
    id: "commitment-1",
    revision,
    title: "Compromisso sintético",
    startsAt: "2026-12-21T12:00:00.000Z",
    endsAt: null,
    address: "Gabinete",
    allDay: false,
    calendarType: "ulissis",
    status: "scheduled",
    notes: null,
    churchCommunityId: null,
    churchType: null,
    churchName: null,
    churchAddress: null,
    churchRegion: null,
    needsFilmmaker: false,
    needsCoverageTeam: false,
  };
  const p = await persona(
    page,
    ["politica.agenda.read", "politica.agenda.write"],
    ["political.officialAgenda"],
    false,
    (name, q) => {
      if (name !== "mandatoOfficialAgenda") return;
      if (q.action === "listCommitments")
        return {
          result: {
            items: [{ ...item, revision }],
            nextCursor: null,
            coverage: "partial",
          },
        };
      if (q.action === "publicAgenda")
        return {
          result: {
            source: q.source,
            date: q.date,
            days: q.days,
            rows: [],
            warnings: [],
            coverage: "complete",
            checkedAt: "2026-12-21T12:00:00.000Z",
          },
        };
      if (q.action === "getCommitment")
        return { result: { item: { ...item, revision } } };
      if (q.action === "saveCommitment") {
        saveCount++;
        if (saveCount === 1) {
          revision = "revision-existing-02";
          return {
            error: { status: "ABORTED", message: "Revisão concorrente" },
          };
        }
        return {
          result: {
            status: "confirmed",
            operationId: q.operationId,
            id: item.id,
          },
        };
      }
    },
  );
  await p.login("/agenda-oficial");
  await expect(
    page.getByRole("heading", { name: "Agenda Oficial & Fontes Públicas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mês", exact: true }).click();
  await expect
    .poll(() =>
      p.calls
        .filter((c) => c.data.action === "listCommitments")
        .some((c) => c.data.start !== c.data.end),
    )
    .toBe(true);
  await page
    .getByRole("button", { name: "Editar compromisso", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Título", exact: true })
    .fill("Rascunho preservado");
  await page
    .getByRole("button", { name: "Salvar compromisso", exact: true })
    .click();
  await expect(page.getByText("Conflito de revisão detectado.")).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Título", exact: true }),
  ).toHaveValue("Rascunho preservado");
  await page
    .getByRole("button", {
      name: "Recarregar revisão (mantendo rascunho)",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Título", exact: true }),
  ).toHaveValue("Rascunho preservado");
});
