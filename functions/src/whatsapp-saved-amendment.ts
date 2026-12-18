import { HttpsError } from "firebase-functions/v2/https";
import type { Firestore } from "firebase-admin/firestore";
import { normal, type Query } from "./whatsapp-query";
import { readScope, readSavedEvidence } from "./amendment-saved-read";
import { applyDeliveryPreference } from "./whatsapp-delivery";

export function savedQuestion(
  question: string,
  previous: Query | null,
): Query | null {
  const text = normal(question),
    code = text.match(/\b20\d{10}\b/)?.[0];
  const previousCode = previous?.module === "emendas" ? previous.id : undefined;
  const order = text.match(/\b(?:\d{15}|\d{4})?ob\d{6}\b/i)?.[0].toUpperCase();
  const asksOrders =
    /\b(?:ordens bancarias|ordem bancaria|obs?)\b/.test(text) || !!order;
  const asksProposal =
    /\bproposta\b/.test(text) && (asksOrders || /\bordem\b/.test(text));
  const asksExecution =
    /\b(?:execucao|pago|paga|pagamento|empenhado|dotacao)\b/.test(text);
  const id = code ?? previousCode;
  if (
    !id ||
    !/^20\d{10}$/.test(id) ||
    (!asksOrders && !asksProposal && !asksExecution)
  )
    return null;
  if (
    /\b(?:municipio|estado|beneficiario|entre|acima|abaixo|bancada|comissao|rp[3789])\b/.test(
      text,
    )
  )
    return null;
  if (!code && /\bemendas\b/.test(text)) return null;
  const year = Number(id.slice(0, 4));
  if ([...text.matchAll(/\b(20\d{2})\b/g)].some((m) => Number(m[1]) !== year))
    return null;
  const documentCode =
    order ?? (asksProposal && !code ? previous?.documentCode : undefined);
  return applyDeliveryPreference(
    {
      module: "emendas",
      year,
      id,
      view: asksProposal
        ? "orderProposal"
        : asksOrders
          ? "bankOrders"
          : "savedExecution",
      ...(documentCode ? { documentCode } : {}),
    },
    question,
  );
}
const money = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export async function savedAnswer(db: Firestore, tenant: string, q: Query) {
  return db.runTransaction(
    async (tx) => {
      const monitor = db.doc("amendmentMonitors/" + tenant),
        year = Number(q.id!.slice(0, 4));
      const [account, config] = await tx.getAll(
        db.doc("tenants/" + tenant),
        monitor,
        {
          fieldMask: [
            "status",
            "parliamentarian",
            "identityFingerprint",
            "activeScopes",
            "programScope",
          ],
        },
      );
      if (account.get("status") !== "active") throw Error("Cliente inativo.");
      const scope = await readScope(
        tx,
        monitor,
        account.get("parliamentarian") || {},
        config.data(),
        year,
      );
      if (!scope) return "Retrato indisponível para a emenda neste exercício.";
      const detail = await readSavedEvidence(
        tx,
        scope,
        q.id!,
        config.get("programScope"),
      ).catch((error) => {
        if (error instanceof HttpsError && error.code === "not-found")
          return null;
        throw error;
      });
      if (!detail)
        return "Emenda sem registro no retrato autorizado deste exercício.";
      const head = "Emenda " + q.id + " · " + year;
      if (q.view === "savedExecution") {
        const fields = [
          ["budget", "Dotação"],
          ["committed", "Empenhado"],
          ["paidInYear", "Pago no exercício"],
          ["remainsPaid", "Restos pagos"],
        ] as const;
        return [
          head,
          ...fields.map(([key, label]) => {
            const m = detail.metrics[key];
            return (
              label +
              " · " +
              (m.amount == null ||
              !["confirmed", "partial"].includes(m.coverage)
                ? "Sem total confirmado"
                : money(m.amount) +
                  (m.coverage === "partial" ? " (parcial)" : ""))
            );
          }),
          "Retrato de " +
            new Date(scope.meta.generatedAt!).toLocaleDateString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            }) +
            ".",
        ].join("\n");
      }
      const orders = detail.orders.filter(
        (o) => !q.documentCode || o.number.endsWith(q.documentCode),
      );
      if (!orders.length)
        return (
          head + " · Nenhuma ordem bancária identificada no retrato consultado."
        );
      return [
        head,
        ...orders.map((o) =>
          [
            o.number,
            [...o.dates].join(" / "),
            [...o.sources]
              .map((s) =>
                s === "transparencia" ? "Portal da Transparência" : s,
              )
              .join(" / "),
            o.proposals.length
              ? "Proposta " + [...o.proposals].join(", ")
              : "Vínculo com a emenda. Proposta sem confirmação individual.",
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      ].join("\n");
    },
    { readOnly: true },
  );
}
