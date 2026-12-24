import { Page } from "@playwright/test";
export async function persona(
  page: Page,
  permissions: string[],
  destinations: string[],
  platform = false,
  respond?: (name: string, data: any) => any,
  { emailVerified = true, email = "persona@example.invalid", providerId = "password" } = {},
) {
  const calls: { name: string; data: any }[] = [];
  let trackedStage = "queue",
    trackedRevision = 1,
    alertRead = false;
  const uid = "persona",
    now = Math.floor(Date.now() / 1000);
  const jwt = `e30.${Buffer.from(JSON.stringify({ sub: uid, user_id: uid, email, email_verified: emailVerified, aud: "demo-prime-e2e", iss: "https://securetoken.google.com/demo-prime-e2e", iat: now, exp: now + 3600, firebase: { sign_in_provider: providerId } })).toString("base64url")}.signature`;
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.includes("identitytoolkit.googleapis.com"))
      return route.fulfill({
        json: url.includes("accounts:lookup")
          ? {
              users: [
                {
                  localId: uid,
                  email,
                  emailVerified,
                },
              ],
            }
          : {
              localId: uid,
              email,
              idToken: jwt,
              refreshToken: "synthetic",
              expiresIn: "3600",
            },
      });
    if (
      url.includes("cloudfunctions.net") ||
      /^http:\/\/127\.0\.0\.1:5011\//.test(url)
    ) {
      const name = url.split("/").pop()!,
        data = route.request().postDataJSON().data;
      calls.push({ name, data });
      let result: any = { version: 1, items: [], nextAfterId: null };
      if (name === "manageAmendments" && data.action === "trackedPage")
        result = {
          version: 1, year: 2026, next: null,
          items: [
            {
              year: 2026, ownerLabel: "", nextReviewDate: null, noteCount: 0, latestNote: null,
              amendment: "202641200018",
              stage: trackedStage,
              revision: trackedRevision,
              priority: "normal",
              row: {
                amendment: "202641200018",
                rows: [
                  { detail: "Emenda de teste", source: "siop", year: 2026 },
                ],
                financial: { metrics: { budget: { amount: null } } },
              },
            },
          ],
        };
      if (
        name === "manageAmendments" &&
        data.action === "moveTrackedAmendment"
      ) {
        trackedStage = data.stage;
        trackedRevision++;
        result = {
          amendment: data.amendment,
          stage: trackedStage,
          revision: trackedRevision,
        };
      }
      if (name === "manageAmendments" && data.action === "notificationPage")
        result = {
          kind: data.kind,
          items: [
            {
              id: "a".repeat(64),
              amendment: "202641200018",
              title: "Alerta de teste",
              read: alertRead,
            },
          ],
        };
      if (
        name === "manageAmendments" &&
        data.action === "markNotificationRead"
      ) {
        alertRead = true;
        result = { marked: 1 };
      }
      if (name === "manageAmendments" && data.action === "addTrackedNote")
        result = { id: data.noteId };
      if (name === "manageAmendments" && data.action === "trackedNotes")
        result = {notes: [], next: null};
      if (name === "manageAmendments" && data.action === "context")
        result = { name: "Parlamentar de teste", years: [2026], identityKey: "e2e" };
      if (name === "manageAmendments" && data.action === "housePosition")
        result = { year: 2026, status: "unavailable", coverage: "unavailable", rank: null,
          totalDeputies: null, paidPercentage: null, houseAveragePercentage: null,
          stateAveragePercentage: null, committedAwaitingPayment: null, scenario: null,
          message: "Comparação sem cobertura confirmada.", sourcePublishedAt: null };
      if (name === "manageAmendments" && data.action === "searchSummaries")result={rows:[],page:1,total:0,matched:0,organs:[],municipalities:[],ufs:[],budget:null,snapshots:[]};
      if (name === "manageAmendments" && (data.action === "unifiedSearch" || data.action === "savedDashboard"))
        result = {
          rows: [], page: 1, total: 0, hasMore: false, cacheStatus: "partial", stale: false,
          generatedAt: Date.parse("2026-12-12T10:00:00.000Z"), sources: [],
          partial: true,
          executiveSummary: {
            amendments: 0,
            scopeComplete: false,
            metrics: [],
            ministries: { organs: [] },
            municipalTerritory: { municipalities: [] },
            extensions: { ministerialAxes: { options: [] }, budgetStageProgress: { stages: [] },
              temporalExecution: { series: [] }, attentionIndications: { eligible: 0, items: [] } },
            bands: {
              counts: {
                conflict: 0,
                paid: 0,
                committed_unpaid: 0,
                budget_uncommitted: 0,
                unconfirmed: 0,
              },
              assignments: [],
            },
          },
        };
      if (name === "manageAmendments" && data.action === "unifiedDetails")
        result = { rows: [], financial: { metrics: {} }, sources: [], provenance: [] };
      if (name === "manageAmendments" && data.action === "dossierTracking")
        result = { tracking: { active: true, revision: 1 } };
      if (name === "manageAmendments" && data.action === "collectiveSnapshot")
        result = { year: data.filter.year, cacheStatus: "miss", partial: true, checkedAt: null, rows: [], sources: [] };
      if (name === "manageAmendments" && data.action === "collectiveDocuments")
        result = { year: data.filter.year, amendment: data.amendment, page: data.filter.page, hasMore: false, checkedAt: "2026-12-12T10:00:00.000Z", documents: [] };
      if (name === "mandatoTeam" && data.action === "listMembers")
        result = {
          version: 2,
          policyRevision: 1,
          items: [
            {
              uid: "staff-test",
              displayName: "Assessor de teste",
              active: true,
              profileIds: ["leitura"],
              revision: 1,
            },
          ],
        };
      if (name === "mandatoSelf" && data.action === "get")
        result = {
          version: 1,
          revision: 1,
          displayName: "Pessoa de teste",
          preferences: {
            theme: "light",
            density: "comfortable",
            reduceMotion: false,
          },
        };
      if (name === "mandatoEvents" && data.action === "listEvents")
        result.items = [
          {
            id: "1cb3b53f-bd5a-4fb1-b414-44d7e484c5b1",
            title: "Encontro institucional de teste",
            startsAt: "2026-12-20T12:00:00.000Z",
            location: "Auditório de teste",
            active: true,
          },
        ];
      if (
        name === "mandatoPolitical" &&
        ["listReception", "listLeaders"].includes(data.action)
      )
        result.items = [
          {
            id: "leader-test",
            name: "Liderança de teste",
            active: true,
            officeDeclared: "community",
          },
        ];
      if (name === "mandatoEvents" && data.action === "listRegistrations")
        result.items = [
          {
            id: "93ca25b5-27ef-4928-9b02-f44669df7319",
            name: "Inscrito de teste",
            state: "registered",
            identityStatus: "unverified",
          },
        ];
      if (name === "mandatoEvents" && data.action === "getEvent")
        result = {
          version: 1,
          id: data.eventId,
          title: "Encontro institucional de teste",
          checkInCount: 0,
        };
      if (name === "getMandatoAccess")
        result = {
          version: 1,
          uid,
          linkedTenantId: platform ? null : "demo-office",
          platformAdmin: platform,
          legacy: { role: "admin", accessScope: "full" },
          capabilities: platform ? ["platform.enter"] : ["workspace.enter"],
          workspace: platform
            ? null
            : {
                tenantId: "demo-office",
                systemMode: "mandate",
                authorizationMode: "c02-v2",
              },
        };
      if (name === "mandatoTeam" && data.action === "getNavigationContext")
        result = {
          version: 2,
          tenantId: "demo-office",
          policyRevision: 1,
          memberRevision: 1,
          destinationIds: destinations,
          effectivePermissionIds: permissions,
        };
      if (name === "mandatoIntake" && data.action === "createLink")
        result = {
          version: 1,
          status: "completed",
          token: "A".repeat(43),
          state: "active",
        };
      if (name === "mandatoEventNotices" && data.action === "prepareNotice")
        result = {
          version: 1,
          status: "prepared",
          transport: "not_configured",
        };
      if (data.action === "getPublicEvent")
        result = {
          version: 1,
          title: "Evento de teste",
          consentPolicy: {
            version: "v1",
            participation:
              "Usar os dados informados para inscrição neste evento.",
          },
        };
      if (data.action === "inspect")
        result = {
          version: 1,
          state: "available",
          recipient: "persona@example.invalid",
        };
      if (
        [
          "saveDraft",
          "createLeader",
          "saveEvent",
          "checkIn",
          "registerPublic",
          "createAttendance",
        ].includes(data.action)
      )
        result = { version: 1, status: "completed", revision: 1 };
      if (name === "mandatoAlertCenter" || name === "mandatoNews" && ["alertSummary", "alertPage", "alertItem"].includes(data.action)) result = data.action === "summary" ? {version:1,unread:0,scopeStatus:"ready"} : data.action === "alertSummary" ? {version:1,unread:{official:0,news:0},scopeStatus:"ready"} : {version:1,events:[],nextCursor:null};
      if (name === "mandatoDeliveryHealth") result = data.action === "summary" ? {version:1,unread:0,coverage:{}} : {version:1,events:[],nextCursor:null,coverage:{},historicalCount:0};
      if (name === "mandatoLegislative" && data.action === "listMonitorSources")
        result = {details: []};
      if (name === "mandatoLegislative" && data.action === "getInterest")
        result = {interested: false, revision: 0};
      if (name === "mandatoLegislativeResearch" && data.researchAction === "officialSources")
        result = {details: []};
      if (name === "mandatoLegislativeResearch" && data.action === "history")
        result = {history: []};
      const custom = respond ? await respond(name, data) : undefined;
      if(custom===undefined && name==="manageAmendments" && data.action==="savedDetail"){
        return route.fulfill({json:{error:{status:"NOT_FOUND",message:"Emenda indisponível neste retrato."}}});
      }
      return route.fulfill({
        json: custom === undefined ? { result } : custom,
      });
    }
    if (
      new URL(url).origin !==
      (process.env.PRIME_E2E_BASE_URL || "http://127.0.0.1:3217")
    )
      return route.abort();
    return route.continue();
  });
  async function login(path: string) {
    await page.addInitScript(
      ({ uid, jwt, emailVerified, email, providerId }) => {
        localStorage.setItem(
          "firebase:authUser:fake-key:[DEFAULT]",
          JSON.stringify({
            uid,
            email,
            emailVerified,
            displayName: "Pessoa de teste",
            isAnonymous: false,
            providerData: [{ providerId, uid: providerId === "google.com" ? "synthetic-google" : email, email }],
            stsTokenManager: {
              refreshToken: "synthetic",
              accessToken: jwt,
              expirationTime: Date.now() + 3600000,
            },
            createdAt: String(Date.now()),
            lastLoginAt: String(Date.now()),
            apiKey: "fake-key",
            appName: "[DEFAULT]",
          }),
        );
      },
      { uid, jwt, emailVerified, email, providerId },
    );
    await page.goto(path);
  }
  return { calls, login };
}
