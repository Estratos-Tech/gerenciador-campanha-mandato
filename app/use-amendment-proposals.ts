import { useEffect, useMemo, useState } from "react";
import { requestAmendments } from "./amendments-client";
import { cachedAmendmentsRead, peekAmendmentsCache } from "./amendments-dashboard-cache";
import type { AmendmentDetails, Unified } from "./amendments-types";

export type AmendmentProposalCache = { scope: readonly unknown[] };

function validateDetails(data: AmendmentDetails, amendment: string, year: number) {
  if (
    (data.financial && data.financial.amendment !== amendment) ||
    data.rows.some(
      (record) =>
        record.amendment !== amendment || (record.year !== undefined && record.year !== year),
    )
  )
    throw new Error("Detalhamento de outro escopo.");
  return data;
}

/** Fetch on disclosure and reuse resolved details without entering a loading state again. */
export function useAmendmentProposals(
  row: Unified,
  expanded: boolean,
  tenantId?: string,
  cache?: AmendmentProposalCache,
) {
  const year = row.essential.year,
    amendment = row.amendment;
  const detailScope = useMemo(
    () => (cache ? [...cache.scope, year, amendment] : null),
    [cache, year, amendment],
  );
  const cached = detailScope
    ? peekAmendmentsCache<AmendmentDetails>("proposal-detail", detailScope)
    : undefined;
  const [details, setDetails] = useState<AmendmentDetails | null>(cached || null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!tenantId || !expanded) return;
    let active = true;
    const immediate = detailScope
      ? peekAmendmentsCache<AmendmentDetails>("proposal-detail", detailScope)
      : undefined;
    if (immediate) {
      setDetails(immediate);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    const load = async () => {
      const { data } = await requestAmendments<AmendmentDetails>(tenantId, "unifiedDetails", {
        amendment,
        filter: { year },
      });
      return validateDetails(data, amendment, year);
    };
    const pending = detailScope
      ? cachedAmendmentsRead("proposal-detail", detailScope, load)
      : load();
    void pending
      .then((data) => {
        if (active) setDetails(data);
      })
      .catch(() => {
        if (active)
          setError("Não foi possível consultar as propostas. O retrato anterior foi preservado.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenantId, year, amendment, expanded, detailScope, retry]);
  return { details, loading, error, retry: () => setRetry((value) => value + 1) };
}
