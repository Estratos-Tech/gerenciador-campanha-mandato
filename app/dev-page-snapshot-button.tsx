import { Download, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { createPageSnapshot, downloadPageSnapshot } from "./dev-page-snapshot";
import { setDevSnapshotDialogsForced } from "./dev-snapshot-state";

export function DevPageSnapshotButton() {
  const [busy, setBusy] = useState<"" | "current" | "expanded">("");
  const [message, setMessage] = useState("");

  if (!import.meta.env.DEV) return null;

  const exportSnapshot = async (mode: "current" | "expanded") => {
    setBusy(mode);
    setMessage("");
    try {
      if (mode === "expanded") {
        setDevSnapshotDialogsForced(true);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      const result = await createPageSnapshot(document, { expanded: mode === "expanded" });
      downloadPageSnapshot(result);
      const size = (result.sizeBytes / 1_000_000).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      setMessage(
        result.warnings.length
          ? `Snapshot de ${size} MB gerado com ${result.warnings.length} aviso(s).`
          : `Snapshot autocontido gerado com ${size} MB.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar o snapshot.");
    } finally {
      setDevSnapshotDialogsForced(false);
      setBusy("");
    }
  };

  return (
    <div
      data-dev-snapshot-exclude
      className="fixed bottom-4 right-4 z-[100] flex max-w-[min(24rem,calc(100vw-2rem))] flex-col items-end gap-2"
    >
      {message && (
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-card-foreground shadow-xl"
        >
          {message}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void exportSnapshot("current")}
          className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold text-card-foreground shadow-xl transition hover:bg-muted disabled:cursor-wait disabled:opacity-70"
          title="Exporta exatamente o estado visual atual"
        >
          {busy === "current" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          {busy === "current" ? "Gerando…" : "Snapshot atual · dev"}
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void exportSnapshot("expanded")}
          className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-2xl transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
          title="Abre seções e monta diálogos disponíveis antes de exportar"
        >
          {busy === "expanded" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          {busy === "expanded" ? "Preparando tudo…" : "Snapshot completo · dev"}
        </button>
      </div>
    </div>
  );
}
