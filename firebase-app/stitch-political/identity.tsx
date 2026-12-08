import { useMemo } from "react";
import { createStitchPersonalSource } from "../../lib/stitch-office-source";
import { useResource, stitchColorVariables } from "./ui";
import { initials } from "./layout";
import { object, text } from "../../lib/mandato-workbench";
export function PoliticalIdentity({
  tenantId,
  actorUid,
  permissions,
  office,
}: {
  tenantId: string;
  actorUid: string;
  permissions: readonly string[];
  office: string;
}) {
  const source = useMemo(
    () =>
      createStitchPersonalSource(
        import.meta.env.MODE.toUpperCase(),
        tenantId,
        actorUid,
        permissions,
      ),
    [tenantId, actorUid, permissions],
  );
  const self = useResource(
    () =>
      permissions.includes("gabinete.perfil.self.read")
        ? source.request({ version: 1, action: "get" })
        : Promise.resolve(null),
    (v): v is { displayName: string } | null =>
      v === null ||
      (object(v) && v.version === 1 && v.uid === actorUid && text(v.displayName, 200)),
    [source, actorUid],
  );
  const name = self.data?.displayName;
  return (
    <div className="sp-shell-profile" style={stitchColorVariables}>
      <span aria-hidden="true">{name ? initials(name) : "MP"}</span>
      <div>
        <strong>{name ?? office}</strong>
        <small>{name ? office : "Gabinete autorizado"}</small>
      </div>
    </div>
  );
}
