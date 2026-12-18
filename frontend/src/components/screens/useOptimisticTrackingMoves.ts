"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { amendmentErrorMessage, amendmentsCall } from "@/lib/backend/amendments";
import { generateOperationId } from "@/lib/backend/callables";
import { denied, uncertain, type Tracked, type TrackingPage } from "@/lib/backend/tracking";

type Stage = Tracked["stage"];
type Move = {
  confirmed: Tracked;
  desired: Stage;
  operationId: string;
  status: "saving" | "uncertain" | "failed" | "checking";
  error?: string;
};

// Each card has its own queue. Only server receipts advance its revision.
export function useOptimisticTrackingMoves({
  tenant,
  queryKey,
  onDenied,
}: {
  tenant: string;
  queryKey: readonly unknown[];
  onDenied: () => void;
}) {
  const client = useQueryClient();
  const jobs = useRef(new Map<string, Move>());
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [moves, setMoves] = useState(new Map<string, Move>());
  const publish = () =>
    setMoves(new Map([...jobs.current].map(([code, job]) => [code, { ...job }])));

  async function save(job: Move) {
    const code = job.confirmed.amendment;
    while (active.current) {
      const stage = job.desired;
      job.operationId = generateOperationId();
      try {
        await client.cancelQueries({ queryKey, exact: true });
        if (!active.current) return;
        const result = await amendmentsCall<{
          amendment: string;
          stage: Stage;
          revision: number;
        }>(tenant, "moveTrackedAmendment", {
          amendment: code,
          stage,
          expectedRevision: job.confirmed.revision,
          operationId: job.operationId,
        });
        if (!active.current) return;
        if (
          result?.amendment !== code ||
          !Number.isSafeInteger(result.revision) ||
          result.revision < job.confirmed.revision ||
          result.stage !== stage
        )
          throw new Error("Confirmação da operação inválida.");
        job.confirmed = { ...job.confirmed, stage, revision: result.revision };
        await client.cancelQueries({ queryKey, exact: true });
        client.setQueryData<InfiniteData<TrackingPage>>(
          queryKey,
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.map((item) =>
                  item.amendment === code && item.revision <= result.revision
                    ? { ...item, stage, revision: result.revision }
                    : item,
                ),
              })),
            },
        );
      } catch (cause) {
        if (!active.current) return;
        job.status = uncertain(cause) ? "uncertain" : "failed";
        job.error = `${amendmentErrorMessage(cause)} ${job.status === "uncertain" ? "Resultado incerto: consulte a operação antes de continuar." : "A movimentação não foi salva. Atualize o quadro antes de tentar novamente."}`;
        // Discard unsent intentions after an uncertain or rejected operation.
        job.desired = stage;
        publish();
        if (denied(cause)) {
          active.current = false;
          onDenied();
        }
        return;
      }
      if (job.desired === stage) break;
    }
    jobs.current.delete(code);
    publish();
    void client.invalidateQueries({ queryKey, exact: true });
    void client.invalidateQueries({ queryKey: ["amendments"] });
  }

  function move(item: Tracked, stage: Stage) {
    if (!active.current) return;
    const existing = jobs.current.get(item.amendment);
    if (existing) {
      if (existing.status !== "saving") return;
      existing.desired = stage;
      publish();
      return;
    }
    if (item.stage === stage) return;
    const job: Move = {
      confirmed: item,
      desired: stage,
      operationId: "",
      status: "saving",
    };
    jobs.current.set(item.amendment, job);
    publish();
    void save(job);
  }

  async function inspect(code: string) {
    const job = jobs.current.get(code);
    if (!job || job.status !== "uncertain") return;
    job.status = "checking";
    publish();
    try {
      const receipt = await amendmentsCall<{ status: string }>(tenant, "trackedOperation", {
        amendment: code,
        operationId: job.operationId,
      });
      if (!active.current) return;
      if (receipt.status !== "completed")
        throw new Error(
          "A operação ainda não foi confirmada. Consulte novamente antes de fazer outra alteração.",
        );
      await client.refetchQueries({ queryKey, exact: true }, { throwOnError: true });
      if (!active.current) return;
      jobs.current.delete(code);
    } catch (cause) {
      if (!active.current) return;
      job.status = "uncertain";
      job.error = amendmentErrorMessage(cause);
      if (denied(cause)) onDenied();
    }
    publish();
  }

  function clearFailures() {
    for (const [code, job] of jobs.current) if (job.status === "failed") jobs.current.delete(code);
    publish();
  }

  return { moves, move, inspect, clearFailures };
}
