import { useCursor, useResource, ResourceState, Pager } from "./ui";
import {
  page,
  validRegistration,
  type ContractSource,
  type Registration,
} from "../../lib/mandato-workbench";
export function ParticipantPicker({
  source,
  eventId,
  value,
  onChange,
  disabled,
}: {
  source: ContractSource;
  eventId: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const cursor = useCursor(),
    ids = value.split(/[\s,]+/).filter(Boolean),
    data = useResource(
      () =>
        source.request("events", {
          version: 1,
          action: "listRegistrations",
          eventId,
          limit: 20,
          ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
        }),
      (v): v is { version: 1; items: Registration[]; nextAfterId: string | null } =>
        page(v, validRegistration),
      [source, eventId, cursor.afterId],
    );
  return (
    <div className="sp-stack">
      <ResourceState {...data} />
      <fieldset disabled={disabled}>
        <legend>Participantes identificáveis · até 20 inscrições</legend>
        {data.data?.items.map((p) => (
          <label className="sp-picker-option" key={p.id}>
            <input
              type="checkbox"
              checked={ids.includes(p.id)}
              disabled={p.state !== "registered" || (!ids.includes(p.id) && ids.length >= 20)}
              onChange={(e) =>
                onChange(
                  (e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id)).join(", "),
                )
              }
            />
            {p.name}
          </label>
        ))}
      </fieldset>
      <small>
        A autorização de imagem de cada inscrição será conferida ao registrar o arquivo. A lista não
        concede consentimento.
      </small>
      {data.data && (
        <Pager
          {...cursor}
          next={data.data.nextAfterId}
          onNext={() => cursor.next(data.data!.nextAfterId!)}
          onBack={cursor.previous}
          label="participantes"
        />
      )}
    </div>
  );
}
