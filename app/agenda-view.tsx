'use client';

import { useId as useVisualFieldId } from 'react';
import { PresentationScope } from '@/components/ui/presentation-scope';
import './biblioteca-2.css';
import { useEffect, useState } from 'react';
import { agendaDateAllowed } from '@/lib/agenda-period';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Church,
  Clock3,
  LoaderCircle,
  MapPin,
  Pencil,
  Plus,
  Search,
  Sparkles,
  UserRoundCheck,
  UsersRound,
} from 'lucide-react';
import { db, functions } from '@/lib/firebase';
import type {
  CampaignEvent,
} from '@/lib/campaign-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CatholicCommunityField } from '@/components/catholic-community-field';
import communityCoordinates from '@/lib/catholic-community-coordinates.json';

type CalendarType = 'ulissis' | 'team_coverage';

function eventDateLabel(event: CampaignEvent) {
  const start = event.startsAt.toDate();
  if (!event.allDay) return start.toLocaleString('pt-BR');
  const end = event.endsAt?.toDate();
  if (!end) return start.toLocaleDateString('pt-BR');
  const inclusiveEnd = new Date(end.getTime() - 1);
  const startLabel = start.toLocaleDateString('pt-BR');
  const endLabel = inclusiveEnd.toLocaleDateString('pt-BR');
  return startLabel === endLabel ? startLabel : `${startLabel} a ${endLabel}`;
}

function localDateValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localDateTimeValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${localDateValue(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const calendarDetails: Record<CalendarType, { title: string; eyebrow: string; description: string }> = {
  ulissis: {
    title: 'Agenda do candidato',
    eyebrow: 'Compromissos do candidato',
    description: 'Compromissos em que o candidato estará presente.',
  },
  team_coverage: {
    title: 'Eventos para a equipe cobrir',
    eyebrow: 'Mobilização da equipe',
    description: 'Eventos para líderes e apoiadores cobrirem, mesmo sem a presença do candidato.',
  },
};

function presentationCalendars(candidateName?: string) {
  return {
    ...calendarDetails,
    ulissis: {
      ...calendarDetails.ulissis,
      title: candidateName ? `Agenda de ${candidateName}` : calendarDetails.ulissis.title,
      description: candidateName ? `Compromissos com ${candidateName}.` : calendarDetails.ulissis.description,
    },
  };
}

type SuggestedVolunteer = {
  id: string;
  name: string;
  phone: string;
  profile: string;
  collaborationType: 'paid' | 'volunteer';
  distanceKm: number;
};
type SuggestedCommunity = {
  id: string;
  name: string;
  type: 'parish' | 'chapel';
  address: string;
  region: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  volunteerCount: number;
  volunteers: SuggestedVolunteer[];
};
type ProximityResult = {
  event: {
    id: string;
    title: string;
    address: string;
    latitude?: number;
    longitude?: number;
  };
  communities: SuggestedCommunity[];
  volunteerCount: number;
  requestedQuantity?: number;
  foundQuantity?: number;
};

function ProximityMap({ result }: { result: ProximityResult }) {
  if (
    !Number.isFinite(result.event.latitude) ||
    !Number.isFinite(result.event.longitude) ||
    !result.communities.length
  )
    return null;
  const points = [
    {
      latitude: result.event.latitude!,
      longitude: result.event.longitude!,
      label: 'E',
      title: 'Evento',
    },
    ...result.communities.map((community, index) => ({
      latitude: community.latitude,
      longitude: community.longitude,
      label: String(index + 1),
      title: community.name,
    })),
  ];
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const latitudePadding = Math.max((Math.max(...latitudes) - Math.min(...latitudes)) * 0.18, 0.015);
  const longitudePadding = Math.max((Math.max(...longitudes) - Math.min(...longitudes)) * 0.18, 0.015);
  const minLatitude = Math.min(...latitudes) - latitudePadding;
  const maxLatitude = Math.max(...latitudes) + latitudePadding;
  const minLongitude = Math.min(...longitudes) - longitudePadding;
  const maxLongitude = Math.max(...longitudes) + longitudePadding;
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${minLongitude}%2C${minLatitude}%2C${maxLongitude}%2C${maxLatitude}&layer=mapnik`;
  return (
    <div className="overflow-hidden rounded-2xl border bg-muted/30">
      <div className="border-b px-4 py-3">
        <p className="font-bold">Mapa de mobilização</p>
        <p className="text-xs text-muted-foreground">
          Evento em amarelo e comunidades com voluntários em azul.
        </p>
      </div>
      <div className="relative h-[320px] overflow-hidden bg-slate-100">
        <iframe
          title="Mapa do evento e comunidades próximas"
          src={mapUrl}
          className="absolute inset-0 size-full border-0 opacity-80"
          loading="lazy"
          referrerPolicy="no-referrer"
          tabIndex={-1}
        />
        <div className="pointer-events-none absolute inset-0">
          {points.map((point) => {
            const left = ((point.longitude - minLongitude) / (maxLongitude - minLongitude)) * 100;
            const top = ((maxLatitude - point.latitude) / (maxLatitude - minLatitude)) * 100;
            const eventPoint = point.label === 'E';
            return (
              <span
                key={`${point.label}-${point.latitude}-${point.longitude}`}
                title={point.title}
                style={{ left: `${left}%`, top: `${top}%` }}
                className={`absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-sm font-black text-white shadow-lg ${eventPoint ? 'bg-amber-500' : 'bg-blue-800'}`}
              >
                {point.label}
              </span>
            );
          })}
        </div>
      </div>
      <p className="px-4 py-2 text-[11px] text-muted-foreground">
        Mapa © OpenStreetMap contributors
      </p>
    </div>
  );
}

function EventDialog({
  open,
  onClose,
  calendarType,
  tenantId,
  mandate = false,
  candidateName,
  selectedDate,
}: {
  open: boolean;
  onClose: () => void;
  calendarType: CalendarType;
  tenantId: string;
  mandate?: boolean;
  candidateName?: string;
  selectedDate?: string;
}) {
  const calendars = presentationCalendars(candidateName);
  const visualFieldId = useVisualFieldId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const startsAt = new Date(String(data.get('startsAt')));
      const endsValue = String(data.get('endsAt') || '');
      const endsAt = endsValue ? new Date(endsValue) : null;
      if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) throw new Error('O término precisa ser depois do início.');
      if (Number.isNaN(startsAt.getTime()))
        throw new Error('Informe a data e o horário do evento.');
      if (!agendaDateAllowed(startsAt.getTime(), mandate))
        throw new Error('A agenda da campanha vai somente até 5 de outubro de 2026.');
      const churchCommunityId = String(data.get('churchCommunityId') || '').trim();
      const churchAddress = String(data.get('churchAddress') || '').trim();
      const address = String(data.get('address') || '').trim() || churchAddress;
      const knownCoordinates = churchCommunityId
        ? (communityCoordinates as Record<string, { latitude: number; longitude: number }>)[churchCommunityId]
        : undefined;
      if (!address)
        throw new Error('Informe o endereço ou selecione uma paróquia/capela.');
      await addDoc(collection(db, 'events'), {
        tenantId,
        title: String(data.get('title') || '').trim(),
        startsAt: Timestamp.fromDate(startsAt),
        endsAt: endsAt ? Timestamp.fromDate(endsAt) : null,
        calendarType,
        address,
        churchCommunityId: churchCommunityId || null,
        churchType: String(data.get('churchType') || '') || null,
        churchName: String(data.get('churchName') || '').trim() || null,
        churchAddress: churchAddress || null,
        churchRegion: String(data.get('churchRegion') || '').trim() || null,
        latitude: knownCoordinates?.latitude ?? null,
        longitude: knownCoordinates?.longitude ?? null,
        notes: String(data.get('notes') || '').trim() || null,
        needsFilmmaker: data.get('needsFilmmaker') === 'on',
        needsCoverageTeam: data.get('needsCoverageTeam') === 'on',
        status: 'scheduled',
        createdAt: serverTimestamp(),
      });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o evento.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Novo evento · {mandate && calendarType === "ulissis" ? "Agenda do parlamentar" : calendars[calendarType].title}</DialogTitle>
          <DialogDescription>
            Informe o compromisso e pelo menos um endereço ou uma paróquia/capela.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor={`${visualFieldId}-field-1`}>Nome do evento</Label>
            <Input
              name="title"
              required
              placeholder="Missa, visita, encontro ou reunião" id={`${visualFieldId}-field-1`}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${visualFieldId}-field-2`}>Início</Label>
              <Input name="startsAt" type="datetime-local" defaultValue={selectedDate ? `${selectedDate}T09:00` : undefined} max={mandate ? undefined : "2026-10-05T23:59"} required id={`${visualFieldId}-field-2`} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${visualFieldId}-field-3`}>Término</Label>
              <Input name="endsAt" type="datetime-local" max={mandate ? undefined : "2026-10-05T23:59"} id={`${visualFieldId}-field-3`} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${visualFieldId}-field-4`}>Endereço completo</Label>
            <Input
              name="address"
              placeholder="Rua, número, bairro, cidade/DF" id={`${visualFieldId}-field-4`}
            />
          </div>
          <div className="relative flex items-center gap-3 py-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <span className="h-px flex-1 bg-border" />ou selecione o local religioso<span className="h-px flex-1 bg-border" />
          </div>
          <CatholicCommunityField required={false} />
          <div className="space-y-2">
            <Label htmlFor={`${visualFieldId}-notes`}>Observações</Label>
            <textarea
              id={`${visualFieldId}-notes`}
              name="notes"
              rows={3}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          {calendarType === 'ulissis' && (
            <div className="grid gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input name="needsFilmmaker" type="checkbox" className="size-4 accent-[#0a2a72]" />
                Precisa de filmmaker
              </label>
              <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input name="needsCoverageTeam" type="checkbox" className="size-4 accent-[#0a2a72]" />
                Precisa de equipe de cobertura
              </label>
            </div>
          )}
          {error && (
            <p className="text-sm font-semibold text-red-500">{error}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}
              Salvar evento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditEventDialog({ event, onClose, mandate = false }: { event: CampaignEvent; onClose: () => void; mandate?: boolean }) {
  const visualFieldId = useVisualFieldId();
  const [allDay, setAllDay] = useState(Boolean(event.allDay));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = event.startsAt.toDate();
  const existingEnd = event.endsAt?.toDate();
  const inclusiveEnd = existingEnd && event.allDay ? new Date(existingEnd.getTime() - 1) : existingEnd;

  async function submit(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(formEvent.currentTarget);
    try {
      const startValue = String(data.get('startsAt') || '');
      const endValue = String(data.get('endsAt') || '');
      const startsAt = new Date(allDay ? `${startValue}T00:00:00` : startValue);
      const endsAt = endValue ? new Date(allDay ? `${endValue}T00:00:00` : endValue) : null;
      if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime())))
        throw new Error('Informe uma data e um horário válidos.');
      if (!agendaDateAllowed(startsAt.getTime(), mandate))
        throw new Error('A agenda da campanha vai somente até 5 de outubro de 2026.');
      if (endsAt && allDay) endsAt.setDate(endsAt.getDate() + 1);
      if (endsAt && endsAt <= startsAt)
        throw new Error('O término precisa ser depois do início.');

      const churchCommunityId = String(data.get('churchCommunityId') || '').trim();
      const churchAddress = String(data.get('churchAddress') || '').trim();
      const enteredAddress = String(data.get('address') || '').trim();
      const communityChanged = churchCommunityId !== (event.churchCommunityId || '');
      const addressChanged = enteredAddress !== (event.address || '').trim();
      const address = communityChanged && !addressChanged && churchAddress
        ? churchAddress
        : enteredAddress || churchAddress;
      if (!address) throw new Error('Informe o endereço ou selecione uma paróquia/capela.');
      const knownCoordinates = churchCommunityId && address === churchAddress
        ? (communityCoordinates as Record<string, { latitude: number; longitude: number }>)[churchCommunityId]
        : undefined;
      const keepCoordinates = !addressChanged && !communityChanged;

      await updateDoc(doc(db, 'events', event.id), {
        startsAt: Timestamp.fromDate(startsAt),
        endsAt: endsAt ? Timestamp.fromDate(endsAt) : null,
        allDay,
        address,
        churchCommunityId: churchCommunityId || null,
        churchType: String(data.get('churchType') || '') || null,
        churchName: String(data.get('churchName') || '').trim() || null,
        churchAddress: churchAddress || null,
        churchRegion: String(data.get('churchRegion') || '').trim() || null,
        latitude: knownCoordinates?.latitude ?? (keepCoordinates ? event.latitude ?? null : null),
        longitude: knownCoordinates?.longitude ?? (keepCoordinates ? event.longitude ?? null : null),
        updatedAt: serverTimestamp(),
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o evento.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar data e local</DialogTitle>
          <DialogDescription>{event.title}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={allDay} onChange={(change) => setAllDay(change.target.checked)} className="size-4 accent-[#0a2a72]" />
            Evento de dia inteiro
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${visualFieldId}-field-5`}>Início</Label>
              <Input key={`start-${allDay}`} name="startsAt" type={allDay ? 'date' : 'datetime-local'} max={mandate ? undefined : allDay ? '2026-10-05' : '2026-10-05T23:59'} required defaultValue={allDay ? localDateValue(start) : localDateTimeValue(start)} id={`${visualFieldId}-field-5`} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${visualFieldId}-field-6`}>Término{allDay ? ' (último dia)' : ''}</Label>
              <Input key={`end-${allDay}`} name="endsAt" type={allDay ? 'date' : 'datetime-local'} max={mandate ? undefined : allDay ? '2026-10-05' : '2026-10-05T23:59'} defaultValue={inclusiveEnd ? (allDay ? localDateValue(inclusiveEnd) : localDateTimeValue(inclusiveEnd)) : ''} id={`${visualFieldId}-field-6`} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${visualFieldId}-field-7`}>Endereço completo</Label>
            <Input name="address" defaultValue={event.address} placeholder="Rua, número, bairro, cidade/DF" id={`${visualFieldId}-field-7`} />
          </div>
          <CatholicCommunityField required={false} defaultCommunityId={event.churchCommunityId || ''} />
          <p className="text-xs text-muted-foreground">Ao escolher outra paróquia ou capela, o endereço será atualizado se você não o tiver alterado manualmente.</p>
          {error && <p role="alert" className="text-sm font-semibold text-red-500">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <Pencil />}Salvar alterações</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type MobilizationTarget = Pick<CampaignEvent, 'id' | 'title' | 'mobilizationAssignments'>;

export function SuggestionsDialog({
  event,
  onClose,
  canEdit,
  candidateMode = false,
}: {
  event: MobilizationTarget | null;
  onClose: () => void;
  canEdit: boolean;
  candidateMode?: boolean;
}) {
  const visualFieldId = useVisualFieldId();
  type MobilizationFunction = 'music' | 'instrument' | 'video' | 'general';
  type RosterPerson = { id: string; name: string; phone: string; personType: 'leader' | 'supporter'; leaderId?: string };
  const [result, setResult] = useState<ProximityResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(10);
  const [collaborationFilter, setCollaborationFilter] = useState<'all' | 'paid' | 'volunteer'>('all');
  const [roster, setRoster] = useState<RosterPerson[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [expandedLeaders, setExpandedLeaders] = useState<Record<string, boolean>>({});
  const [assignments, setAssignments] = useState<Record<string, MobilizationFunction>>({});
  const [savingAssignments, setSavingAssignments] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    const people = new Map<string, RosterPerson>();
    let supporters: RosterPerson[] = [];
    let leaders: RosterPerson[] = [];
    const publish = () => {
      people.clear();
      [...leaders, ...supporters].forEach((person) => people.set(`${person.personType}:${person.id}`, person));
      setRoster([...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    };
    const stopSources = onSnapshot(collection(db, 'sources'), (snapshot) => {
      leaders = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() } as any))
        .filter((item) => item.active === true && item.type === 'leader')
        .map((item) => ({ id: item.id, name: item.name, phone: item.phone || '', personType: 'leader' as const }));
      publish();
    });
    const stopPeople = onSnapshot(collection(db, 'people'), (snapshot) => {
      supporters = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() } as any))
        .filter((item) => item.status === 'active' && item.participation === 'supporter')
        .map((item) => ({
          id: item.id,
          name: item.name,
          phone: item.phone || '',
          personType: 'supporter' as const,
          leaderId: item.rootLeaderId || item.sourceId || undefined,
        }));
      publish();
    });
    return () => { stopSources(); stopPeople(); };
  }, []);
  async function loadSuggestions(
    requestedQuantity: number,
    requestedCollaboration = collaborationFilter,
  ) {
    if (!event) return;
    setLoading(true);
    setError('');
    const suggest = httpsCallable<
      { action: string; eventId?: string; candidateId?: string; quantity: number; collaborationFilter: 'all' | 'paid' | 'volunteer' },
      ProximityResult
    >(functions, 'createPerson');
    try {
      const response = await suggest({
        action: 'suggestEventVolunteers',
        ...(candidateMode ? { candidateId: event.id } : { eventId: event.id }),
        quantity: requestedQuantity,
        collaborationFilter: requestedCollaboration,
      });
      setResult(response.data);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(
        message.includes('localizar o endereço')
          ? 'Não foi possível localizar o endereço. Edite o evento informando rua, número, bairro e cidade/DF.'
          : 'Não foi possível calcular a proximidade agora. Tente novamente em instantes.',
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!event) {
      setResult(null);
      setError('');
      return;
    }
    setQuantity(10);
    setCollaborationFilter('all');
    setResult(null);
    setRosterSearch('');
    setExpandedLeaders({});
    setSaveMessage('');
    setAssignments(Object.fromEntries((event.mobilizationAssignments || []).map((item) => [
      `${item.personType}:${item.personId}`,
      item.function,
    ])));
    void loadSuggestions(10, 'all');
  }, [event, candidateMode]);

  function togglePerson(person: RosterPerson) {
    const key = `${person.personType}:${person.id}`;
    setAssignments((current) => {
      const next = { ...current };
      if (next[key]) delete next[key];
      else next[key] = 'general';
      return next;
    });
  }

  async function saveAssignments() {
    if (!event || !canEdit) return;
    setSavingAssignments(true);
    setSaveMessage('');
    try {
      const selected = roster.flatMap((person) => {
        const fn = assignments[`${person.personType}:${person.id}`];
        return fn ? [{ personId: person.id, personType: person.personType, name: person.name, phone: person.phone || null, function: fn }] : [];
      });
      if (candidateMode) {
        await httpsCallable(functions, 'createPerson')({
          action: 'music',
          musicAction: 'saveMobilization',
          id: event.id,
          assignments: selected,
        });
      } else {
        await updateDoc(doc(db, 'events', event.id), {
          mobilizationAssignments: selected,
          mobilizationUpdatedAt: serverTimestamp(),
        });
      }
      setSaveMessage(`${selected.length} pessoa(s) vinculada(s) ao evento.`);
    } catch {
      setSaveMessage('Não foi possível salvar a mobilização.');
    } finally { setSavingAssignments(false); }
  }

  const leaders = roster.filter((person) => person.personType === 'leader');
  const supporters = roster.filter((person) => person.personType === 'supporter');
  const normalizedSearch = rosterSearch.trim().toLocaleLowerCase('pt-BR');
  const matchesSearch = (person: RosterPerson) =>
    `${person.name} ${person.phone}`.toLocaleLowerCase('pt-BR').includes(normalizedSearch);
  const visibleLeaderGroups = leaders
    .map((leader) => {
      const team = supporters.filter((supporter) => supporter.leaderId === leader.id);
      const leaderMatches = !normalizedSearch || matchesSearch(leader);
      const matchingTeam = normalizedSearch ? team.filter(matchesSearch) : team;
      return { leader, team: leaderMatches ? team : matchingTeam, visible: leaderMatches || matchingTeam.length > 0 };
    })
    .filter((group) => group.visible);
  const unlinkedMatches = normalizedSearch
    ? supporters.filter((supporter) => !leaders.some((leader) => leader.id === supporter.leaderId) && matchesSearch(supporter))
    : [];
  const functionLabels: Record<MobilizationFunction, string> = {
    music: 'Música', instrument: 'Instrumento', video: 'Vídeo', general: 'Apoio geral',
  };
  return (
    <Dialog open={Boolean(event)} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Mobilização para o evento</DialogTitle>
          <DialogDescription>
            Selecione líderes e apoiadores e informe como cada pessoa ajudará em “{event?.title}”.
          </DialogDescription>
        </DialogHeader>
        <section className="rounded-2xl border p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="font-black">Equipe selecionada</p><p className="text-xs text-muted-foreground">Música, instrumento, vídeo ou qualquer apoio necessário.</p></div>
            <Badge variant="outline">{Object.keys(assignments).length} selecionado(s)</Badge>
          </div>
          <div className="relative mt-4"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={rosterSearch} onChange={(input) => setRosterSearch(input.target.value)} placeholder="Buscar líder, apoiador ou telefone" className="pl-9" /></div>
          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {visibleLeaderGroups.map(({ leader, team }) => {
              const leaderKey = `leader:${leader.id}`;
              const leaderSelected = Boolean(assignments[leaderKey]);
              const open = Boolean(expandedLeaders[leader.id]) || Boolean(normalizedSearch);
              return <div key={leaderKey} className={`overflow-hidden rounded-xl border ${leaderSelected ? 'border-primary bg-primary/5' : ''}`}>
                <div className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center">
                  <div className="flex min-w-0 items-start gap-3">
                    <input type="checkbox" aria-label={`Selecionar ${leader.name}`} checked={leaderSelected} onChange={() => togglePerson(leader)} className="mt-1 size-4 shrink-0 accent-[#0a2a72]" />
                    <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={() => setExpandedLeaders((current) => ({ ...current, [leader.id]: !open }))}>
                      {open ? <ChevronDown className="mt-0.5 size-4 shrink-0 text-primary" /> : <ChevronRight className="mt-0.5 size-4 shrink-0 text-primary" />}
                      <span className="min-w-0"><b className="block truncate">{leader.name}</b><span className="text-xs text-muted-foreground">Líder{leader.phone ? ` · ${leader.phone}` : ''} · {team.length} apoiador(es)</span></span>
                    </button>
                  </div>
                  {leaderSelected && <Select value={assignments[leaderKey]} onValueChange={(value) => setAssignments((current) => ({ ...current, [leaderKey]: value as MobilizationFunction }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(functionLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>}
                </div>
                {open && <div className="space-y-2 border-t bg-muted/20 p-3 pl-8">
                  {team.map((person) => {
                    const key = `supporter:${person.id}`;
                    const selected = Boolean(assignments[key]);
                    return <div key={key} className={`grid gap-3 rounded-lg border bg-background p-3 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center ${selected ? 'border-primary bg-primary/5' : ''}`}>
                      <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={selected} onChange={() => togglePerson(person)} className="mt-1 size-4 accent-[#0a2a72]" /><span><b className="block">{person.name}</b><span className="text-xs text-muted-foreground">Apoiador{person.phone ? ` · ${person.phone}` : ''}</span></span></label>
                      {selected && <Select value={assignments[key]} onValueChange={(value) => setAssignments((current) => ({ ...current, [key]: value as MobilizationFunction }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(functionLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>}
                    </div>;
                  })}
                  {!team.length && <p className="py-3 text-center text-xs text-muted-foreground">Nenhum apoiador vinculado a este líder.</p>}
                </div>}
              </div>;
            })}
            {unlinkedMatches.map((person) => {
              const key = `supporter:${person.id}`;
              const selected = Boolean(assignments[key]);
              return <div key={key} className={`grid gap-3 rounded-xl border border-dashed p-3 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center ${selected ? 'border-primary bg-primary/5' : ''}`}><label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={selected} onChange={() => togglePerson(person)} className="mt-1 size-4 accent-[#0a2a72]" /><span><b className="block">{person.name}</b><span className="text-xs text-muted-foreground">Apoiador sem líder vinculado{person.phone ? ` · ${person.phone}` : ''}</span></span></label>{selected && <Select value={assignments[key]} onValueChange={(value) => setAssignments((current) => ({ ...current, [key]: value as MobilizationFunction }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(functionLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select>}</div>;
            })}
            {!visibleLeaderGroups.length && !unlinkedMatches.length && <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma pessoa encontrada.</p>}
          </div>
          {saveMessage && <p className="mt-3 text-sm font-semibold text-primary">{saveMessage}</p>}
          {canEdit && <div className="mt-4 flex justify-end"><Button type="button" disabled={savingAssignments} onClick={() => void saveAssignments()}>{savingAssignments ? <LoaderCircle className="animate-spin" /> : <UserRoundCheck />}Salvar mobilização</Button></div>}
        </section>
        <div className="relative flex items-center gap-3 py-1 text-xs font-bold uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />sugestões por proximidade<span className="h-px flex-1 bg-border" /></div>
        <div className="grid gap-3 rounded-2xl border bg-muted/30 p-4 sm:grid-cols-[minmax(180px,1fr)_minmax(210px,1fr)_auto] sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="suggestion-quantity">Quantidade de pessoas</Label>
            <Input
              id="suggestion-quantity"
              type="number"
              min={1}
              max={100}
              value={quantity}
              onChange={(event) => setQuantity(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${visualFieldId}-field-8`}>Tipo de equipe</Label>
            <Select value={collaborationFilter} onValueChange={(value) => setCollaborationFilter(value as typeof collaborationFilter)}>
              <SelectTrigger id={`${visualFieldId}-field-8`}><SelectValue>{collaborationFilter === 'paid' ? 'Somente pagos' : collaborationFilter === 'volunteer' ? 'Somente voluntários' : 'Pagos e voluntários'}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Pagos e voluntários</SelectItem>
                <SelectItem value="paid">Somente pagos</SelectItem>
                <SelectItem value="volunteer">Somente voluntários</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="button" disabled={loading} onClick={() => void loadSuggestions(quantity)}>
            {loading ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
            Buscar sugestões
          </Button>
        </div>
        {result && (
          <p className="text-sm text-muted-foreground">
            {result.foundQuantity ?? result.communities.reduce((total, community) => total + community.volunteers.length, 0)} pessoa(s) selecionada(s), começando pelas mais próximas.
          </p>
        )}
        {loading ? (
          <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed">
            <div className="text-center">
              <LoaderCircle className="mx-auto animate-spin text-primary" />
              <p className="mt-3 font-bold">Calculando as menores distâncias…</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Na primeira consulta, alguns endereços podem levar mais tempo.
              </p>
            </div>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
            {error}
          </div>
        ) : result?.communities.length ? (
          <div className="grid gap-5 lg:grid-cols-[1.05fr_.95fr]">
            <ProximityMap result={result} />
            <div className="grid content-start gap-3">
              {result.communities.map((community, index) => (
                <article key={community.id} className="rounded-2xl border p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-sm font-black text-primary-foreground">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{community.name}</b>
                        <Badge variant="outline">
                          {community.type === 'chapel' ? 'Capela' : 'Paróquia'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {community.region} · {community.distanceKm.toFixed(1)} km do evento
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {community.address}
                      </p>
                    </div>
                    <Badge className="bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                      {community.volunteerCount}{' '}
                      {community.volunteerCount === 1 ? 'pessoa' : 'pessoas'}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                    {community.volunteers.map((volunteer) => (
                      <span
                        key={volunteer.id}
                        className="rounded-lg bg-muted px-2.5 py-1.5 text-xs"
                      >
                        <b>{volunteer.name}</b> · {volunteer.profile} · {volunteer.collaborationType === 'paid' ? 'Pago' : 'Voluntário'} · {volunteer.distanceKm.toFixed(1)} km
                        {volunteer.phone ? ` · ${volunteer.phone}` : ''}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <UserRoundCheck className="mx-auto text-muted-foreground" />
            <p className="mt-3 font-bold">Nenhuma pessoa com localização neste filtro</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Cadastre a paróquia ou capela dos integrantes pagos e voluntários
              para habilitar as sugestões.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AgendaView({
  events,
  canCreate,
  tenantId,
  mandate = false,
  candidateName,
  selectedDate,
}: {
  events: CampaignEvent[];
  canCreate: boolean;
  tenantId: string;
  mandate?: boolean;
  candidateName?: string;
  selectedDate?: string;
}) {
  const calendars = presentationCalendars(candidateName);
  const CalendarHeading = selectedDate ? 'h2' : 'h1';
  const [calendarType, setCalendarType] = useState<CalendarType | null>(mandate ? 'ulissis' : null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CampaignEvent | null>(null);
  const [selected, setSelected] = useState<CampaignEvent | null>(null);
  const [period, setPeriod] = useState<'upcoming' | 'past'>('upcoming');
  const now = Date.now();
  const isPast = (event: CampaignEvent) =>
    (event.endsAt ?? event.startsAt).toMillis() < now;
  const ordered = events
    .filter(event => agendaDateAllowed(event.startsAt.toMillis(), mandate))
    .filter((event) => calendarType === 'ulissis'
      ? (event.calendarType ?? 'ulissis') === 'ulissis'
      : event.calendarType === 'team_coverage')
    .filter((event) => selectedDate || (period === 'past' ? isPast(event) : !isPast(event)))
    .sort((a, b) => period === 'past'
      ? b.startsAt.toMillis() - a.startsAt.toMillis()
      : a.startsAt.toMillis() - b.startsAt.toMillis());
  return (
    <PresentationScope><>
      {calendarType && <EventDialog open={creating} onClose={() => setCreating(false)} calendarType={calendarType} tenantId={tenantId} mandate={mandate} candidateName={candidateName} selectedDate={selectedDate} />}
      {editing && <EditEventDialog key={editing.id} event={editing} mandate={mandate} onClose={() => setEditing(null)} />}
      <SuggestionsDialog
        event={selected}
        onClose={() => setSelected(null)}
        canEdit={canCreate}
      />
      {!calendarType ? (
        <>
          <div>
            <p className="eyebrow">{mandate ? "Agendas do mandato" : "Agendas da campanha"}</p>
            <h1 className="mt-2 text-3xl font-black">Qual agenda deseja abrir?</h1>
            <p className="mt-2 text-sm text-muted-foreground">{mandate ? "Os compromissos do parlamentar ficam separados dos eventos da equipe." : "Os compromissos do candidato ficam separados dos eventos destinados à cobertura da equipe."}</p>
          </div>
          <section className="mt-7 grid gap-4 md:grid-cols-2">
            {(['ulissis', 'team_coverage'] as CalendarType[]).map((type) => {
              const count = events.filter(event => agendaDateAllowed(event.startsAt.toMillis(), mandate)).filter((event) => type === 'ulissis'
                ? (event.calendarType ?? 'ulissis') === 'ulissis'
                : event.calendarType === type).length;
              return (
                <button key={type} type="button" onClick={() => setCalendarType(type)} className="group rounded-3xl border bg-card p-6 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-lg">
                  <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                    {type === 'ulissis' ? <CalendarDays /> : <UsersRound />}
                  </span>
                  <h2 className="mt-5 text-xl font-black">{mandate && type === "ulissis" ? "Agenda do parlamentar" : calendars[type].title}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">{mandate ? (type === "ulissis" ? "Compromissos do parlamentar deste mandato." : "Compromissos da equipe do gabinete.") : calendars[type].description}</p>
                  <Badge className="mt-5" variant="outline">{count} {count === 1 ? 'evento' : 'eventos'}</Badge>
                </button>
              );
            })}
          </section>
        </>
      ) : <>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          {!selectedDate && <Button variant="ghost" className="mb-3 -ml-3" onClick={() => setCalendarType(null)}><ArrowLeft /> Voltar para as agendas</Button>}
          <p className="eyebrow">{mandate ? "Compromissos do mandato" : calendarDetails[calendarType].eyebrow}</p>
          <CalendarHeading className="mt-2 text-3xl font-black">{mandate && calendarType === "ulissis" ? "Agenda do parlamentar" : calendars[calendarType].title}</CalendarHeading>
          <p className="mt-2 text-sm text-muted-foreground">
            {mandate ? "Compromissos do mandato, sem o limite de datas da campanha eleitoral." : `${calendars[calendarType].description} Use a localização para mobilizar as pessoas mais próximas. Agenda válida até 5 de outubro de 2026.`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {!selectedDate && <Select value={period} onValueChange={(value) => setPeriod((value ?? 'upcoming') as 'upcoming' | 'past')}>
            <SelectTrigger aria-label="Período da agenda" className="h-10 w-full sm:w-56"><SelectValue>{period === 'past' ? 'Compromissos passados' : 'Próximos compromissos'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="upcoming">Próximos compromissos</SelectItem>
              <SelectItem value="past">Compromissos passados</SelectItem>
            </SelectContent>
          </Select>}
          {canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              Novo evento
            </Button>
          )}
        </div>
      </div>
      <section className="mt-7 grid gap-4">
        {ordered.length ? (
          ordered.map((event) => (
            <article
              key={event.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(event)}
              onKeyDown={(keyEvent) => { if (keyEvent.key === 'Enter' || keyEvent.key === ' ') setSelected(event); }}
              className="cursor-pointer rounded-2xl border border-border bg-card p-5 transition hover:border-primary hover:shadow-md"
            >
              <div className="flex flex-col gap-4 md:flex-row md:items-center">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <CalendarDays />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-black">{event.title}</h2>
                    <Badge variant="outline">Agendado</Badge>
                    {event.mobilizationAssignments?.length ? <Badge>{event.mobilizationAssignments.length} mobilizado(s)</Badge> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Clock3 className="size-4" />
                      {eventDateLabel(event)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="size-4" />
                      {event.address}
                    </span>
                    {event.churchName && (
                      <span className="flex items-center gap-1.5">
                        <Church className="size-4" />
                        {event.churchName}
                      </span>
                    )}
                    {event.createdVia === 'whatsapp' && event.createdByName && (
                      <span className="flex items-center gap-1.5">
                        <UserRoundCheck className="size-4" />
                        Registrado por {event.createdByName}{event.createdByPhone ? ` · ${event.createdByPhone}` : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canCreate && <Button variant="outline" onClick={(clickEvent) => { clickEvent.stopPropagation(); setEditing(event); }}><Pencil />Editar data e local</Button>}
                  <Button variant="outline" onClick={(clickEvent) => { clickEvent.stopPropagation(); setSelected(event); }}><UsersRound />Mobilizar equipe</Button>
                </div>
              </div>
            </article>
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/55 px-6 py-14 text-center">
            <CalendarDays className="mx-auto size-10 text-muted-foreground" />
            <h3 className="mt-4 font-black">{selectedDate ? 'Nenhum compromisso nesta data' : period === 'past' ? 'Nenhum compromisso passado' : 'Nenhum próximo compromisso'}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {period === 'past' ? 'Os compromissos encerrados aparecerão aqui.' : `Cadastre o próximo compromisso em ${mandate && calendarType === "ulissis" ? "Agenda do parlamentar" : calendars[calendarType].title}.`}
            </p>
            {canCreate && period === 'upcoming' && (
              <Button className="mt-5" onClick={() => setCreating(true)}>
                <Plus />
                Cadastrar evento
              </Button>
            )}
          </div>
        )}
      </section>
      </>}
    </></PresentationScope>
  );
}
