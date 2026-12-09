import { useSyncExternalStore } from "react";
// @ts-expect-error The isolated Vite graph has no Firebase transport.
import { MandateAgenda } from "../../app/mandate-agenda?legacyMock";
import type { createOfficialAgendaFixture } from "./official-agenda-source";
import { stitchColorVariables } from "./ui";

export function OfficialAgenda({
  tenantId,
  canWrite,
  fixture,
}: {
  tenantId: string;
  canWrite: boolean;
  fixture: ReturnType<typeof createOfficialAgendaFixture>;
}) {
  const events = useSyncExternalStore(fixture.subscribe, fixture.getSnapshot);
  return (
    <div className="stitch-official-agenda" style={stitchColorVariables}>
      <MandateAgenda
        tenantId={tenantId}
        canCreate={canWrite}
        events={events}
        dependencies={fixture.dependencies}
        publicQuery={fixture.publicQuery}
        legislativeDesignSystem="stitch"
      />
      <p className="sp-preview-note">
        Prévia TEST · compromissos e consultas simulados nesta sessão.
      </p>
    </div>
  );
}
