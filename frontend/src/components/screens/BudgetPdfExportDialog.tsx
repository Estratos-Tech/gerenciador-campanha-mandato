"use client";
import { SpatialButton } from "@/design-system";

import { useState } from "react";
import { Download, FileText, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/ui/SpatialPrimitives";
import { useRegisterBudgetPdfExport } from "@/components/BudgetPdfExportProvider";
import { createBudgetReportPdf, type BudgetReportAmendmentTable, type BudgetReportRow, type BudgetReportSections } from "@/lib/mandato-budget-report-pdf";
import type { BudgetResponse, HousePosition } from "@/lib/budgetDashboardData";

const defaultSections: BudgetReportSections = { summary: true, funnel: true, organs: true, temporal: false, amendments: true };

export function BudgetPdfExportDialog({
  dashboard,
  position,
  rows = [],
  year,
  filterSummary,
  disabled = false,
  loadAmendmentTables,
  showTrigger = true,
}: {
  dashboard?: BudgetResponse | null;
  position?: HousePosition | null;
  rows?: BudgetReportRow[];
  year: number;
  filterSummary: string;
  disabled?: boolean;
  loadAmendmentTables?: () => Promise<BudgetReportAmendmentTable[]>;
  showTrigger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<BudgetReportSections>(defaultSections);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  useRegisterBudgetPdfExport({ open: () => setOpen(true), disabled });
  const toggle = (key: keyof BudgetReportSections) => setSections(current => ({ ...current, [key]: !current[key] }));
  const exportPdf = async () => {
    if (!Object.values(sections).some(Boolean)) { setError("Selecione ao menos uma seção."); return; }
    setExporting(true); setError("");
    try {
      const amendmentTables = loadAmendmentTables ? await loadAmendmentTables() : [];
      const bytes = createBudgetReportPdf({ dashboard, position, rows, amendmentTables, year, filterSummary, sections });
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/pdf" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `relatorio-orcamentario-${year}.pdf`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível preparar o PDF.");
    } finally { setExporting(false); }
  };
  return <>
    {showTrigger && <SpatialButton variant="primary" type="button" disabled={disabled} onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-md prime-gradient px-3.5 py-2 text-label-sm text-light-on-primary shadow-soft-btn disabled:cursor-not-allowed disabled:opacity-50">
      <FileText size={16} aria-hidden="true" /> Exportar relatório PDF
    </SpatialButton>}
    <Modal open={open} onClose={() => !exporting && setOpen(false)} title="Exportar relatório orçamentário" subtitle="Escolha os blocos e gráficos que devem aparecer no PDF formal.">
      <div className="flex flex-col gap-4">
        <div className="rounded-md bg-light-surface-variant/40 p-3 text-body-sm dark:bg-dark-surface-variant/40">
          <strong>Recorte atual</strong><p className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{filterSummary} · exercício {year}</p>
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Seções do relatório</legend>
          {([
            ["summary", "Resumo executivo"], ["funnel", "Funil orçamentário"], ["organs", "Distribuição por órgão"], ["temporal", "Série temporal"], ["amendments", "Tabela de emendas"],
          ] as const).map(([key, label]) => <label key={key} className="flex items-center gap-2 rounded-md border border-light-outline-variant p-3 text-body-sm dark:border-dark-outline-variant"><input type="checkbox" checked={sections[key]} onChange={() => toggle(key)} />{label}</label>)}
        </fieldset>
        {error && <p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-light-outline-variant pt-4 dark:border-dark-outline-variant">
          <SpatialButton variant="outline" type="button" disabled={exporting} onClick={() => setOpen(false)} className="rounded-md px-3 py-2 text-label-sm text-light-on-surface-variant hover:bg-light-surface-variant dark:text-dark-on-surface-variant">Cancelar</SpatialButton>
          <SpatialButton variant="primary" type="button" disabled={exporting} onClick={exportPdf} className="inline-flex items-center gap-2 rounded-md prime-gradient px-3.5 py-2 text-label-sm text-light-on-primary shadow-soft-btn disabled:opacity-50">{exporting ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />} {exporting ? "Preparando PDF…" : "Baixar PDF"}</SpatialButton>
        </div>
      </div>
    </Modal>
  </>;
}
