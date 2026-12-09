import { useMemo, useState } from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Unified } from "./amendments-types";
import { amendmentEvents } from "./amendment-event-model";
import { reportSources } from "./amendment-report-projection";
import { stitchCardTheme } from "../components/stitch/card-theme";

const dateLabel = (date: string) => date.split("-").reverse().join("/");

export function AmendmentTimelineModal({ row, open, onOpenChange, stitchLayout = false }: {
  row: Unified; stitchLayout?: boolean; open: boolean; onOpenChange: (value: boolean) => void;
}) {
  const events = useMemo(() => amendmentEvents(row), [row]);
  const tracks = useMemo(() => [...new Set(events.map(event => event.track))], [events]);
  const [selected, setSelected] = useState("Todas");
  const visible = selected === "Todas" ? events : events.filter(event => event.track === selected);
  const currentId = [...visible].reverse().find(event => event.current)?.id;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent showCloseButton={!stitchLayout} style={stitchLayout ? stitchCardTheme : undefined} className={`amendment-timeline-modal${stitchLayout?" stitch-reference-modal":""}`}>
      {stitchLayout ? <header className="stitch-timeline-header">
        <DialogHeader>
          <DialogTitle>Linha do tempo · emenda {row.amendment}</DialogTitle>
          <DialogDescription>Eventos datados publicados pelas fontes. Situação e pagamento de uma proposta não são atribuídos automaticamente à emenda inteira.</DialogDescription>
        </DialogHeader>
        <DialogClose type="button" aria-label="Fechar linha do tempo" className="stitch-timeline-icon-close"><span className="material-symbols-outlined" aria-hidden="true">close</span></DialogClose>
      </header> : <DialogHeader>
        <DialogTitle>Linha do tempo · emenda {row.amendment}</DialogTitle>
        <DialogDescription>Eventos datados publicados pelas fontes. Situação e pagamento de uma proposta não são atribuídos automaticamente à emenda inteira.</DialogDescription>
      </DialogHeader>}
      <div className={`amendment-timeline-tracks${stitchLayout?" stitch-timeline-tracks":""}`} role="group" aria-label="Trilhas da linha do tempo">
        {["Todas", ...tracks].map(track => <button key={track} type="button" aria-pressed={selected === track} onClick={() => setSelected(track)}>{track}</button>)}
      </div>
      <div className="amendment-timeline-scroll">
        {visible.length ? <ol className="amendment-timeline-list">
          {visible.map(event => <li key={event.id} className={`timeline-${event.kind}`}>
            <span className={`timeline-node${event.id === currentId ? " timeline-current" : ""}`} aria-hidden="true" />
            <div><time dateTime={event.date}>{dateLabel(event.date)}</time><strong>{event.title}</strong><small className="timeline-track">{event.track}</small>
              {event.detail && <p>{event.detail}</p>}
              <div className="timeline-provenance"><span className="timeline-source">Fonte: {reportSources[event.source] || event.source}</span><small className="timeline-record-id">Registro: {event.sourceId}</small></div>
            </div>
          </li>)}
        </ol> : <p className="amendment-timeline-empty">Nenhum evento com data confirmada nesta trilha. Isso não comprova ausência de movimentação.</p>}
      </div>
      {stitchLayout && <DialogFooter className="stitch-timeline-footer"><DialogClose type="button" className="stitch-timeline-footer-close">Fechar</DialogClose></DialogFooter>}
    </DialogContent>
  </Dialog>;
}
