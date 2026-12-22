"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { useIntentPrefetch } from "@/components/useIntentPrefetch";
import { legislativeAccessDenied, propositionDetailOptions, type TrackingTarget } from "./legislative-query-options";

export function useTrackingPrefetch() {
  const { user, accessContext, hasPermission, hasDestination, sessionRevoked, accessLoading,
    accessError, refreshSessionContext } = useMandato();
  const tenant = accessContext?.workspace?.tenantId;
  const enabled = Boolean(tenant && user && accessContext?.uid === user.uid && !sessionRevoked && !accessLoading && !accessError &&
    hasPermission("legislativo.proposicoes.read") && hasDestination("legislative.production"));
  const client = useQueryClient();
  const intent = useIntentPrefetch(enabled);
  function prepare(target: TrackingTarget) {
    intent.prepare(() => {
      const queryKey = ["legislative-tracking", user?.uid, tenant];
      // Official detail lookups can contact external sources. Limit concurrent speculative reads.
      if (client.isFetching({ queryKey })) return;
      void client.fetchQuery(propositionDetailOptions(user?.uid, tenant, target)).catch(error => {
        if (!legislativeAccessDenied(error)) return;
        void client.cancelQueries({ queryKey });
        client.removeQueries({ queryKey });
        void refreshSessionContext();
      });
    });
  }
  return { prepare, cancel: intent.cancel };
}
