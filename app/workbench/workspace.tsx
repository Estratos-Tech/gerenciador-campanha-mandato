import { useMemo, useRef, useState } from "react";
import { DraftsPage, MonitorsPage } from "./legislative";
import { LeadersPage, ReceptionPage } from "./political";
import { EventsPage, PublicRegistrationPage } from "./events";
import { BriefsPage } from "./briefs";
import { ContractFrame, Empty } from "@/components/prime/contract-workspace";
import {
  confirmedOperation,
  scopeKey,
  hasGrant,
  failure,
  type WorkbenchScope,
  object,
  type ContractSource,
} from "@/lib/mandato-workbench";
export const workbenchDestinations = [
  { path: "/propostas/minutas", grant: "legislativo.proposicoes.read" },
  { path: "/propostas/monitores", grant: "legislativo.proposicoes.read" },
  { path: "/liderancas", grant: "politica.liderancas.read" },
  { path: "/recepcao", grant: "politica.recepcao.read" },
  { path: "/eventos", grant: "politica.eventos.read" },
  { path: "/relatorios", grant: "orcamento.emendas.read" },
  { path: "/coach", grant: "orcamento.emendas.read" },
] as const;
export function ContractWorkspace({
  path,
  source,
  scope,
  navigationPaths,
  onNavigate,
}: {
  path: string;
  source: ContractSource;
  scope: WorkbenchScope;
  navigationPaths: readonly string[];
  onNavigate: (path: string) => void;
}) {
  const [denied, setDenied] = useState(false),
    [receiptMessage, setReceiptMessage] = useState("");
  const storageKey = `mandato-unconfirmed:${JSON.stringify([scope.uid,scope.tenantId])}`;
  type Pending = { service: import("@/lib/mandato-workbench").Service; operationId: string };
  const [pending, setPending] = useState<Pending[]>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
      return Array.isArray(value)
        ? value.filter(
            (v) =>
              object(v) &&
              ["legislative", "political", "relations", "briefs", "coach", "exports"].includes(
                String(v.service),
              ) &&
              typeof v.operationId === "string",
          )
        : [];
    } catch {
      return [];
    }
  });
  const pendingRef = useRef(pending);
  const guarded = useMemo<ContractSource>(
    () => ({
      async request(service, input) {
        const inspect = ["inspectOperation", "inspect", "inspectExportOperation"].includes(
            input.action,
          ),
          id = typeof input.operationId === "string" ? input.operationId : null;
        if (
          id &&
          !inspect &&
          pendingRef.current.length &&
          !pendingRef.current.some((p) => p.service === service && p.operationId === id)
        )
          throw Object.assign(new Error("Reconcile pending operation"), {
            code: "failed-precondition",
          });
        const save = (items: Pending[]) => {
          pendingRef.current = items;
          setPending(items);
          try {
            if (items.length) sessionStorage.setItem(storageKey, JSON.stringify(items));
            else sessionStorage.removeItem(storageKey);
          } catch {
            /* In-memory protection remains active when storage is unavailable. */
          }
        };
        try {
          const value = await source.request(service, input);
          if (
            id &&
            !inspect &&
            [
              "legislative",
              "political",
              "relations",
              "events",
              "briefs",
              "coach",
              "exports",
            ].includes(service) &&
            !confirmedOperation(value, service, id)
          )
            throw Error("Invalid operation projection");
          if (inspect && id && confirmedOperation(value, service, id))
            save(pendingRef.current.filter((p) => p.service !== service || p.operationId !== id));
          return value;
        } catch (error) {
          const f = failure(error);
          if (f.denied) setDenied(true);
          if (
            id &&
            !inspect &&
            f.ambiguous &&
            ["legislative", "political", "relations", "briefs", "coach", "exports"].includes(
              service,
            ) &&
            !pendingRef.current.some((p) => p.service === service && p.operationId === id)
          )
            save([...pendingRef.current, { service, operationId: id }]);
          throw error;
        }
      },
    }),
    [source, storageKey],
  );
  async function reconcile(item: Pending) {
    try {
      const v = await guarded.request(item.service, {
        version: 1,
        action:
          item.service === "coach"
            ? "inspect"
            : item.service === "exports"
              ? "inspectExportOperation"
              : "inspectOperation",
        operationId: item.operationId,
      });
      setReceiptMessage(
        object(v) && ["unknown", "processing"].includes(String(v.status ?? v.state))
          ? "Resultado ainda não confirmado. Novas gravações permanecem bloqueadas."
          : "Recibo recuperado. Reabra o registro para conferir sua versão atual.",
      );
    } catch (e) {
      setReceiptMessage(failure(e).message);
    }
  }

  const destination = workbenchDestinations.find((d) => d.path === path),
    allowed = destination && hasGrant(scope, destination.grant),
    isPublic = path === "/inscricao";
  return (
    <ContractFrame
      navigationPaths={isPublic || denied ? [] : navigationPaths}
      onNavigate={onNavigate}
    >
      {!denied && pending.length > 0 && (
        <section className="mp-console-panel mp-work-section" role="status">
          <h2>Uma gravação precisa ser conciliada</h2>
          <p>
            Novas operações estão bloqueadas. Apenas o identificador da operação é mantido nesta
            sessão, sem o texto privado.
          </p>
          {pending.map((p) => (
            <button
              className="mp-console-secondary"
              key={p.operationId}
              onClick={() => reconcile(p)}
            >
              Conciliar operação pendente
            </button>
          ))}
          {receiptMessage && <p>{receiptMessage}</p>}
        </section>
      )}
      {!denied&&!pending.length&&receiptMessage&&<p role="status" className="mp-work-message">{receiptMessage}</p>}
      {denied ? (
        <div role="alert">
          <Empty title="Acesso revogado">
            Sua sessão ou autorização mudou. O conteúdo privado foi removido.
          </Empty>
        </div>
      ) : isPublic ? (
        <PublicRegistrationPage key={location.hash} source={guarded} />
      ) : allowed ? (
        <div key={`${scopeKey(scope)}:${path}`}>
          {path === "/propostas/minutas" ? (
            <DraftsPage source={guarded} scope={scope} />
          ) : path === "/propostas/monitores" ? (
            <MonitorsPage source={guarded} scope={scope} />
          ) : path === "/liderancas" ? (
            <LeadersPage source={guarded} scope={scope} />
          ) : path === "/recepcao" ? (
            <ReceptionPage source={guarded} scope={scope} />
          ) : path === "/eventos" ? (
            <EventsPage source={guarded} scope={scope} />
          ) : (
            <BriefsPage source={guarded} scope={scope} coach={path === "/coach"} />
          )}
        </div>
      ) : (
        <Empty title="Acesso protegido">
          O gabinete e o grant da ação precisam estar autorizados. Administração da plataforma não
          concede acesso operacional.
        </Empty>
      )}
    </ContractFrame>
  );
}
