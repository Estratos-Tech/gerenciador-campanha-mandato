import { useResource, useCursor, ResourceState, Pager } from "./ui";
import {
  page,
  validEvent,
  type ContractSource,
  type CabinetEvent,
} from "../../lib/mandato-workbench";
export function EventPicker({
  source,
  value,
  onChange,
  multiple = false,
  disabled = false,
}: {
  source: ContractSource;
  value: string;
  onChange: (v: string) => void;
  multiple?: boolean;
  disabled?: boolean;
}) {
  const cursor = useCursor(),
    selected = value.split(/[\s,]+/).filter(Boolean);
  const resource = useResource(
    () =>
      source.request("events", {
        version: 1,
        action: "listEvents",
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: CabinetEvent[]; nextAfterId: string | null } =>
      page(v, validEvent),
    [source, cursor.afterId],
  );
  return (
    <div className="sp-work-section">
      <ResourceState {...resource} />
      {resource.data && (
        <>
          {multiple ? (
            <fieldset disabled={disabled}>
              <legend>Até 10 eventos · {selected.length} selecionados</legend>
              {resource.data.items.map((event) => (
                <label className="sp-picker-option" key={event.id}>
                  <input
                    type="checkbox"
                    disabled={!selected.includes(event.id) && selected.length >= 10}
                    checked={selected.includes(event.id)}
                    onChange={(e) =>
                      onChange(
                        (e.target.checked
                          ? [...selected, event.id]
                          : selected.filter((id) => id !== event.id)
                        ).join(", "),
                      )
                    }
                  />
                  {event.title}
                </label>
              ))}
            </fieldset>
          ) : (
            <select
              disabled={disabled}
              aria-label="Evento autorizado"
              value={value}
              onChange={(e) => onChange(e.target.value)}
            >
              <option value="">Sem evento vinculado</option>
              {value && !resource.data.items.some((e) => e.id === value) && (
                <option value={value}>Evento selecionado em outra página</option>
              )}
              {resource.data.items.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
          )}
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => cursor.next(resource.data!.nextAfterId!)}
            onBack={cursor.previous}
            label="opções de evento"
          />
        </>
      )}
    </div>
  );
}
