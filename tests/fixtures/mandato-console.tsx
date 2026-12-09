import { useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ConsoleSuperadmin } from "../../app/platform/console-superadmin";
import type { MandatoAccessContext } from "../../lib/mandato-access-contract";
import { createConsoleFixture } from "./mandato-console-source";
import "../../app/globals.css";
const params = new URLSearchParams(location.search);
const fixture = createConsoleFixture(params.get("scenario") || "", params.get("mutation") || "");
const initialAccess: MandatoAccessContext = {
  version: 1,
  uid: "synthetic-platform-user",
  linkedTenantId: null,
  platformAdmin: true,
  legacy: { role: "admin", accessScope: "full" },
  capabilities: ["platform.enter"],
  workspace: null,
};
function Fixture() {
  const [uid, setUid] = useState(params.has("denied") ? "ordinary-user" : initialAccess.uid);
  useSyncExternalStore(fixture.subscribe, fixture.snapshot);
  const { listCalls, detailCalls, mutationCalls, inspectionCalls, catalogCalls } =
    fixture.metrics();
  return (
    <>
      <ConsoleSuperadmin source={fixture.source} access={initialAccess} uid={uid} />
      {params.has("controls") && (
        <aside
          aria-label="Controles da fixture C02"
          style={{
            padding: 16,
            background: "#fff",
            color: "#111",
            fontSize: 12,
            position: "relative",
            zIndex: 1,
          }}
        >
          <p role="status">
            Leituras: {listCalls} · Detalhes: {detailCalls} · Mutações: {mutationCalls} · Consultas:{" "}
            {inspectionCalls} · Catálogo: {catalogCalls}
          </p>
          <button onClick={() => setUid("another-user")}>Simular troca de sessão</button>
          <ClosingProbe />
        </aside>
      )}
    </>
  );
}

/** Passive DOM probe for the exit transition; records geometry only, never form values. */
function ClosingProbe() {
  const [report, setReport] = useState<{ message: string; count: number; stable: boolean | null }>({
    message: "Nenhum fechamento observado.",
    count: 0,
    stable: null,
  });
  useEffect(() => {
    let beforeHeight = 0,
      beforeLength = 0,
      exiting = false,
      finished = false,
      stable = false;
    const current = () => document.querySelector<HTMLElement>('.mp-console-dialog[role="dialog"]');
    const capture = () => {
      const popup = current();
      if (popup && !popup.hasAttribute("data-closed")) {
        beforeHeight = popup.offsetHeight;
        beforeLength = popup.querySelector(".mp-dialog-body")?.textContent?.length || 0;
      }
    };
    const observer = new MutationObserver(() => {
      const popup = current();
      if (popup && !popup.hasAttribute("data-closed")) {
        capture();
        exiting = false;
        finished = false;
      } else if (popup && popup.hasAttribute("data-closed")) {
        if (!exiting) stable = true;
        exiting = true;
        stable =
          stable &&
          Math.abs(popup.offsetHeight - beforeHeight) <= 1 &&
          (popup.querySelector(".mp-dialog-body")?.textContent?.length || 0) === beforeLength &&
          beforeLength > 0;
      } else if (!popup && exiting && !finished) {
        finished = true;
        setReport((previous) => ({
          count: previous.count + 1,
          stable,
          message: stable
            ? "Fechamento: altura e conteúdo preservados até a remoção."
            : "Fechamento: alteração de altura ou conteúdo antes da remoção.",
        }));
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-closed", "data-open"],
    });
    document.addEventListener("pointerdown", capture, true);
    document.addEventListener("keydown", capture, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", capture, true);
      document.removeEventListener("keydown", capture, true);
    };
  }, []);
  return (
    <p
      data-testid="closing-probe"
      data-close-count={report.count}
      data-stable={report.stable === null ? "pending" : String(report.stable)}
      role="status"
    >
      {report.message}
    </p>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
