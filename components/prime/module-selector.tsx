import type { NavigationModule } from "@/lib/prime-navigation";
import "./module-selector.css";

export function ModuleSelector({ modules, activeModule, onSelect }: {
  modules: readonly NavigationModule[];
  activeModule: NavigationModule["id"] | null;
  onSelect: (path: string) => void;
}) {
  return <label className="mp-module-picker">
    <span>Módulo</span>
    <select aria-label="Módulo" value={activeModule ?? ""} disabled={modules.length === 0 || modules.length === 1 && activeModule !== null}
      onChange={(event) => {
        const destination = modules.find((module) => module.id === event.target.value)?.pages[0]?.path;
        if (destination) onSelect(destination);
      }}>
      {!activeModule && <option value="">{modules.length ? "Selecione um módulo" : "Sem módulos disponíveis"}</option>}
      {modules.map((module) => <option key={module.id} value={module.id}>{module.label}</option>)}
    </select>
  </label>;
}
