import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Unified } from "./amendments-types";
import { amendmentEvents } from "./amendment-event-model";
import { reportSources } from "./amendment-report-projection";
import { Button } from '@/components/ui/button';
import { OverlayBody } from '@/components/patterns/presentation';
import './biblioteca-2.css';

const dateLabel = (date: string) => date.split("-").reverse().join("/");

export function AmendmentTimelineModal({ row, open, onOpenChange }: {
  row: Unified; open: boolean; onOpenChange: (value: boolean) => void;
}) {
  const events = useMemo(() => amendmentEvents(row), [row]);
  const tracks = useMemo(() => [...new Set(events.map(event => event.track))], [events]);
  const [selected, setSelected] = useState("Todas");
  const visible = selected === "Todas" ? events : events.filter(event => event.track === selected);
  const currentId = [...visible].reverse().find(event => event.current)?.id;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="b2 amendment-timeline-modal">
      <DialogHeader>
        <DialogTitle>Linha do tempo · emenda {row.amendment}</DialogTitle>
        <DialogDescription>Eventos datados publicados pelas fontes. Situação e pagamento de uma proposta não são atribuídos automaticamente à emenda inteira.</DialogDescription>
      </DialogHeader>
      <div className="amendment-timeline-tracks" role="group" aria-label="Trilhas da linha do tempo">
        {["Todas", ...tracks].map(track => <Button variant="outline" key={track} type="button" aria-pressed={selected === track} onClick={() => setSelected(track)}>{track}</Button>)}
      </div>
      <OverlayBody className="amendment-timeline-scroll">
        {visible.length ? <ol className="amendment-timeline-list">
          {visible.map(event => <li key={event.id} className={`timeline-${event.kind}`}>
            <span className={`timeline-node${event.id === currentId ? " timeline-current" : ""}`} aria-hidden="true" />
            <div><time dateTime={event.date}>{dateLabel(event.date)}</time><strong>{event.title}</strong><small className="timeline-track">{event.track}</small>
              {event.detail && <p>{event.detail}</p>}
              <div className="timeline-provenance"><span className="timeline-source">Fonte: {reportSources[event.source] || event.source}</span><small className="timeline-record-id">Registro: {event.sourceId}</small></div>
            </div>
          </li>)}
        </ol> : <p className="amendment-timeline-empty">Nenhum evento com data confirmada nesta trilha. Isso não comprova ausência de movimentação.</p>}
      </OverlayBody>
    </DialogContent>
  </Dialog>;
}
