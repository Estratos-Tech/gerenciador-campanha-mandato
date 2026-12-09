import type { NavigationModule } from "@/lib/prime-navigation";
export function MandateAreaNavigation({
  modules,
  active,
  onNavigate,
}: {
  modules: readonly NavigationModule[];
  active: string | null;
  onNavigate: (path: string) => void;
}) {
  if (!modules.length)
    return (
      <p className="mp-field-hint" role="status">
        Nenhuma área disponível
      </p>
    );
  if (modules.length === 1 && active) return <p className="mp-area-context">{modules[0].label}</p>;
  return (
    <>
      <nav className="mp-area-tabs" aria-label="Áreas do Mandato">
        {modules.map((m) => (
          <a
            key={m.id}
            href={m.pages[0].path}
            aria-current={active === m.id ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(m.pages[0].path);
            }}
          >
            {m.label}
          </a>
        ))}
      </nav>
      <label className="mp-area-select">
        Área
        <select
          aria-label="Área do Mandato"
          value={active ?? ""}
          onChange={(e) => {
            const path = modules.find((m) => m.id === e.target.value)?.pages[0].path;
            if (path) onNavigate(path);
          }}
        >
          <option value="">Selecione uma área</option>
          {modules.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
