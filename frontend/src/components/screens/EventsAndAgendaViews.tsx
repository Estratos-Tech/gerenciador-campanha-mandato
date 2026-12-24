"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CalendarRange,
  Plus,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  Camera,
  QrCode,
  Search,
  ChevronLeft,
  ChevronRight,
  Tag,
  ArrowLeft,
  UserCheck,
} from "lucide-react";
import { EVENTOS_DATA, LIDERANCAS_DATA } from "@/lib/mockData";
import { useMandato } from "@/components/MandatoProvider";
import {
  AvatarInitials,
  Badge,
  CursorCard,
  GlassPanel,
  Modal,
  PageHeader,
} from "@/components/ui/SpatialPrimitives";

export function AgendaOficialView() {
  const [dayFilter, setDayFilter] = useState("Esta Semana");
  const compromissos = [
    { hora: "09:00", dia: "Hoje • 07/12", titulo: "Reunião Técnica Ministério da Saúde (FNS)", local: "Esplanada dos Ministérios — Bloco G", tipo: "Orçamento", com: "Sec. Atenção Especializada" },
    { hora: "14:30", dia: "Hoje • 07/12", titulo: "Sessão Deliberativa — Votação PL 1842/2026", local: "Plenário Ulysses Guimarães", tipo: "Legislativo", com: "Comissão CCJC" },
    { hora: "10:00", dia: "Amanhã • 08/12", titulo: "Despacho com Prefeito Carlos Mendes (Campinas)", local: "Gabinete 412 — Anexo IV", tipo: "Território", com: "Campinas — SP" },
    { hora: "09:30", dia: "12/12/2026", titulo: "Fórum Regional de Saúde & Entrega de Emendas", local: "Santa Casa de Campinas", tipo: "Evento", com: "184 inscritos" },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Calendário Parlamentar Unificado"
        title="Agenda Oficial da Deputada"
        description="Compromissos em Brasília, sessões de comissão, atendimentos no gabinete e agendas regionais."
        actions={
          <div className="flex gap-2">
            {(["Hoje", "Esta Semana", "Mês"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDayFilter(d)}
                className={
                  dayFilter === d
                    ? "px-3 py-1.5 rounded-full prime-gradient text-light-on-primary text-label-sm"
                    : "px-3 py-1.5 rounded-full bg-light-surface dark:bg-dark-surface atomic-border text-label-sm"
                }
              >
                {d}
              </button>
            ))}
          </div>
        }
      />

      <div className="flex flex-col gap-3">
        {compromissos.map((c) => (
          <CursorCard key={c.titulo} className="p-gutter-md flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-24 shrink-0 text-center p-2 rounded bg-light-primary-container/60 dark:bg-dark-primary-container/60">
                <span className="block font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                  {c.hora}
                </span>
                <span className="block text-[11px] text-light-on-surface-variant">{c.dia}</span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone="primary">{c.tipo}</Badge>
                  <span className="text-label-sm text-light-outline">{c.com}</span>
                </div>
                <h2 className="font-headline text-title-md mt-1">{c.titulo}</h2>
                <p className="text-body-sm text-light-on-surface-variant flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" /> {c.local}
                </p>
              </div>
            </div>
            <Link
              href="/modo-recepcao"
              className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Modo Recepção
            </Link>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function AgendaEventosView() {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Operação Territorial & Mobilização"
        title="Agenda de Eventos do Mandato"
        description="Acompanhe inscritos, taxa de confirmação, equipe escalada e portaria QR de cada evento regional."
        actions={
          <Link
            href="/cadastro-evento"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            <Plus className="w-4 h-4" />
            Criar Evento
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
        {EVENTOS_DATA.map((ev) => {
          const pct = Math.round((ev.inscritos / ev.capacidade) * 100);
          return (
            <CursorCard key={ev.id} className="p-gutter-lg flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={ev.status === "Confirmado" ? "secondary" : "primary"}>
                    {ev.status}
                  </Badge>
                  <span className="font-mono text-mono-sm text-light-outline">{ev.data}</span>
                </div>
                <h2 className="font-headline text-title-md">{ev.titulo}</h2>
                <p className="text-body-sm text-light-on-surface-variant flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{ev.local}</span>
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex justify-between text-body-sm tabular-nums">
                  <span>Lotação ({ev.inscritos}/{ev.capacidade})</span>
                  <strong>{pct}%</strong>
                </div>
                <div className="h-2 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden">
                  <div className="h-full prime-gradient rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link
                    href="/detalhe-evento"
                    className="flex-1 text-center px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                  >
                    Painel
                  </Link>
                  <Link
                    href="/portaria-checkin"
                    className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                  >
                    Portaria QR
                  </Link>
                  <Link
                    href="/anotacoes-evento"
                    className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                  >
                    Ata
                  </Link>
                </div>
              </div>
            </CursorCard>
          );
        })}
      </div>
    </div>
  );
}

export function CadastroEventoView() {
  const { showToast } = useMandato();
  const [titulo, setTitulo] = useState("");
  const [municipio, setMunicipio] = useState("Campinas — SP");
  const [data, setData] = useState("2026-12-22");
  const [capacidade, setCapacidade] = useState("200");

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    showToast(`Evento "${titulo}" criado com página de inscrição pública gerada.`, "success");
    setTitulo("");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Novo Compromisso Territorial"
        title="Cadastro de Evento"
        description="Configure data, capacidade, assessores responsáveis e habilite o link público de credenciamento."
      />
      <GlassPanel className="p-gutter-lg max-w-3xl">
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-on-surface-variant">Título do Evento</label>
            <input
              type="text"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex.: Entrega de Ambulâncias & Prestação de Contas Regional"
              className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Município</label>
              <input
                type="text"
                value={municipio}
                onChange={(e) => setMunicipio(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Data</label>
              <input
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Capacidade</label>
              <input
                type="number"
                value={capacidade}
                onChange={(e) => setCapacidade(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Link href="/agenda-eventos" className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm">
              Voltar
            </Link>
            <button type="submit" className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn">
              Publicar Evento &amp; Link QR
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
}

export function DetalheEventoView() {
  const ev = EVENTOS_DATA[0];
  const { showToast } = useMandato();
  const [slideIdx, setSlideIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [taggedPeople, setTaggedPeople] = useState<string[]>([
    "Dep. Elena Vance",
    "Pref. Carlos Eduardo Mendes",
  ]);

  const slides = [
    { title: "Abertura Institucional — Mesa Diretora", time: "09:42", gradient: "from-[#0A2A72] to-[#1D4ED8]" },
    { title: "Assinatura do Termo de Repasse R$ 1,8M (FNS)", time: "10:15", gradient: "from-[#047857] to-[#0A2A72]" },
    { title: "Plenário com Lideranças e Diretores Hospitalares", time: "11:05", gradient: "from-[#1E355B] to-[#3B82F6]" },
  ];

  const peopleOptions = [
    "Dep. Elena Vance",
    "Pref. Carlos Eduardo Mendes",
    "Dr. Ricardo Silveira",
    "Ver. Helena Vasconcelos",
    "Marcos Aurélio Lima",
  ];

  function toggleTag(name: string) {
    setTaggedPeople((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow={`${ev.categoria} • ${ev.data} • ${ev.horario}`}
        title={ev.titulo}
        description={ev.local}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/inscricao-publica" className="px-3 py-1.5 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm">
              Link Público
            </Link>
            <Link href="/portaria-checkin" className="px-3.5 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn">
              Abrir Portaria QR
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Inscritos Confirmados</span>
          <p className="font-display text-display-lg tabular-nums mt-1">
            {ev.confirmados} <span className="text-body-sm font-normal text-light-outline">/ {ev.inscritos}</span>
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Lideranças Presentes</span>
          <p className="font-display text-display-lg text-light-primary dark:text-dark-primary tabular-nums mt-1">
            27
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Equipe Escalada</span>
          <p className="font-headline text-title-md mt-2">{ev.assessoresResp}</p>
        </CursorCard>
      </div>

      {/* Carrossel de Registros Fotográficos + Marcação */}
      <GlassPanel className="p-gutter-lg flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline text-title-md">Galeria do Evento &amp; Marcação de Pessoas</h2>
            <p className="text-body-sm text-light-on-surface-variant">
              Selecione registros da cobertura fotográfica e vincule autoridades presentes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="px-3 py-1.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container text-label-sm"
          >
            Ampliar Registro
          </button>
        </div>

        <div className="relative rounded-lg overflow-hidden h-64 bg-gradient-to-br text-white p-6 flex flex-col justify-between shadow-soft-premium">
          <div className={`absolute inset-0 bg-gradient-to-br ${slides[slideIdx].gradient} opacity-95`} />
          <div className="relative z-10 flex items-center justify-between">
            <span className="px-2.5 py-1 rounded-full bg-white/20 text-label-sm backdrop-blur-sm">
              Foto {slideIdx + 1} de {slides.length} • {slides[slideIdx].time}
            </span>
            <Camera className="w-5 h-5 opacity-80" />
          </div>
          <div className="relative z-10 flex items-end justify-between gap-4">
            <div>
              <h3 className="font-headline text-headline-md">{slides[slideIdx].title}</h3>
              <p className="text-body-sm opacity-90 mt-1">
                Marcados: {taggedPeople.join(", ") || "Nenhuma pessoa marcada"}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
                aria-label="Foto anterior"
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
                aria-label="Próxima foto"
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label-sm text-light-outline inline-flex items-center gap-1 mr-1">
            <Tag className="w-3.5 h-3.5" /> Marcar autoridades:
          </span>
          {peopleOptions.map((person) => {
            const active = taggedPeople.includes(person);
            return (
              <button
                key={person}
                type="button"
                onClick={() => {
                  toggleTag(person);
                  showToast(`Marcação atualizada para ${person}.`, "info");
                }}
                className={
                  active
                    ? "px-2.5 py-1 rounded-full prime-gradient text-light-on-primary text-label-sm"
                    : "px-2.5 py-1 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                }
              >
                {person} {active ? "✓" : "+"}
              </button>
            );
          })}
        </div>
      </GlassPanel>

      <Modal open={lightboxOpen} onClose={() => setLightboxOpen(false)} title={slides[slideIdx].title}>
        <div className={`h-72 rounded-md bg-gradient-to-br ${slides[slideIdx].gradient} text-white p-6 flex flex-col justify-end`}>
          <p className="text-body-sm opacity-90">Registro oficial • {ev.municipio} • {ev.data}</p>
          <p className="font-headline text-headline-md mt-1">{slides[slideIdx].title}</p>
        </div>
      </Modal>
    </div>
  );
}

export function AnotacoesEventoView() {
  const { showToast } = useMandato();
  const [blocks, setBlocks] = useState([
    { id: 1, tipo: "Pauta", texto: "Apresentação do cronograma de repasse de R$ 1,80M para UTI da Santa Casa de Campinas.", concluido: true },
    { id: 2, tipo: "Encaminhamento", texto: "Solicitar certidão atualizada do FNS junto à Secretaria Municipal até sexta-feira (11/12).", concluido: false },
    { id: 3, tipo: "Texto", texto: "Prefeito Carlos Mendes confirmou contrapartida municipal para reforma da ala pediátrica.", concluido: false },
  ]);
  const [novoTexto, setNovoTexto] = useState("");
  const [novoTipo, setNovoTipo] = useState("Encaminhamento");

  function addBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!novoTexto.trim()) return;
    setBlocks((prev) => [...prev, { id: Date.now(), tipo: novoTipo, texto: novoTexto.trim(), concluido: false }]);
    setNovoTexto("");
    showToast("Bloco adicionado à ata do evento.", "success");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Ata Colaborativa • Fórum Campinas"
        title="Anotações e Encaminhamentos do Evento"
        description="Editor em blocos para registro em tempo real de decisões, demandas e tarefas pós-evento."
      />
      <GlassPanel className="p-gutter-lg flex flex-col gap-3">
        {blocks.map((b) => (
          <div
            key={b.id}
            onClick={() =>
              setBlocks((prev) =>
                prev.map((x) => (x.id === b.id ? { ...x, concluido: !x.concluido } : x))
              )
            }
            className="cursor-pointer p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 atomic-border flex items-start gap-3"
          >
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                b.concluido ? "text-light-secondary dark:text-dark-secondary" : "text-light-outline"
              }`}
            />
            <div className="flex-1">
              <Badge tone={b.tipo === "Encaminhamento" ? "tertiary" : "primary"}>{b.tipo}</Badge>
              <p className={`text-body-md mt-1 ${b.concluido ? "line-through opacity-70" : ""}`}>
                {b.texto}
              </p>
            </div>
          </div>
        ))}

        <form onSubmit={addBlock} className="flex flex-wrap gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <select
            value={novoTipo}
            onChange={(e) => setNovoTipo(e.target.value)}
            className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
          >
            <option>Texto</option>
            <option>Pauta</option>
            <option>Encaminhamento</option>
          </select>
          <input
            type="text"
            value={novoTexto}
            onChange={(e) => setNovoTexto(e.target.value)}
            placeholder="Adicionar novo bloco de pauta ou encaminhamento..."
            className="flex-1 min-w-[220px] px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
          />
          <button type="submit" className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm">
            + Inserir Bloco
          </button>
        </form>
      </GlassPanel>
    </div>
  );
}

export function PortariaCheckinView() {
  const { showToast } = useMandato();
  const [search, setSearch] = useState("");
  const [guests, setGuests] = useState([
    { id: "QR-901", nome: "Carlos Eduardo Mendes", cargo: "Prefeito de Campinas", status: "Confirmado", checkin: true },
    { id: "QR-902", nome: "Dr. Ricardo Silveira", cargo: "Provedor Santa Casa", status: "Aguardando", checkin: false },
    { id: "QR-903", nome: "Ver. Helena Vasconcelos", cargo: "Câmara de Ribeirão Preto", status: "Aguardando", checkin: false },
    { id: "QR-904", nome: "Ana Paula Freitas", cargo: "Sec. Saúde Municipal", status: "Aguardando", checkin: false },
  ]);

  const filtered = guests.filter(
    (g) => g.nome.toLowerCase().includes(search.toLowerCase()) || g.id.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen p-4 sm:p-6">
      <div className="max-w-5xl mx-auto frosted-screen-container p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-3">
            <Link href="/agenda-eventos" className="w-9 h-9 rounded bg-light-surface-variant dark:bg-dark-surface-variant flex items-center justify-center">
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Modo Portaria &amp; Credenciamento</span>
              <h1 className="font-headline text-headline-md">Fórum Regional de Saúde — Campinas</h1>
            </div>
          </div>
          <Badge tone="secondary">
            {guests.filter((g) => g.checkin).length} / {guests.length} presentes
          </Badge>
        </div>

        <GlassPanel className="p-gutter-md flex flex-wrap items-center gap-3">
          <QrCode className="w-5 h-5 text-light-primary dark:text-dark-primary" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ler código QR ou buscar por nome do convidado..."
            className="flex-1 bg-transparent text-body-md focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const firstPending = guests.find((g) => !g.checkin);
              if (firstPending) {
                setGuests((prev) => prev.map((x) => (x.id === firstPending.id ? { ...x, checkin: true, status: "Confirmado" } : x)));
                showToast(`QR ${firstPending.id} validado: ${firstPending.nome}.`, "success");
              }
            }}
            className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            Simular Leitura QR
          </button>
        </GlassPanel>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((g) => (
            <CursorCard key={g.id} className="p-gutter-md flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <AvatarInitials name={g.nome} tone={g.checkin ? "secondary" : "primary"} />
                <div>
                  <span className="font-mono text-[11px] text-light-outline">{g.id}</span>
                  <h2 className="font-headline text-title-md">{g.nome}</h2>
                  <p className="text-body-sm text-light-on-surface-variant">{g.cargo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGuests((prev) =>
                    prev.map((x) => (x.id === g.id ? { ...x, checkin: !x.checkin, status: !x.checkin ? "Confirmado" : "Aguardando" } : x))
                  );
                  showToast(`Presença de ${g.nome} atualizada.`, "success");
                }}
                className={
                  g.checkin
                    ? "px-3 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container text-label-sm"
                    : "px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                }
              >
                {g.checkin ? "Presente ✓" : "Check-in"}
              </button>
            </CursorCard>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ModoRecepcaoView() {
  const { showToast } = useMandato();
  const [fila, setFila] = useState([
    { id: 1, nome: "Pref. Carlos Mendes", cidade: "Campinas — SP", pauta: "Custeio Santa Casa", status: "Em Atendimento" },
    { id: 2, nome: "Ver. Helena Vasconcelos", cidade: "Ribeirão Preto — SP", pauta: "Tomógrafo Regional", status: "Aguardando" },
    { id: 3, nome: "Marcos Aurélio Lima", cidade: "Sorocaba — SP", pauta: "Agenda Comunitária", status: "Aguardando" },
  ]);

  return (
    <div className="min-h-screen p-4 sm:p-6">
      <div className="max-w-4xl mx-auto frosted-screen-container p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex items-center justify-between pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-3">
            <Link href="/agenda-oficial" className="w-9 h-9 rounded bg-light-surface-variant dark:bg-dark-surface-variant flex items-center justify-center">
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Gabinete 412 • Modo Recepção</span>
              <h1 className="font-headline text-headline-md">Fila de Atendimento Presencial</h1>
            </div>
          </div>
          <Badge tone="primary">{fila.length} visitantes hoje</Badge>
        </div>

        <div className="flex flex-col gap-3">
          {fila.map((f) => (
            <CursorCard key={f.id} className="p-gutter-lg flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AvatarInitials name={f.nome} tone={f.status === "Em Atendimento" ? "secondary" : "tertiary"} />
                <div>
                  <h2 className="font-headline text-title-md">{f.nome}</h2>
                  <p className="text-body-sm text-light-on-surface-variant">
                    {f.cidade} • Assunto: {f.pauta}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={f.status === "Atendido" ? "secondary" : f.status === "Em Atendimento" ? "primary" : "tertiary"}>
                  {f.status}
                </Badge>
                {f.status !== "Atendido" && (
                  <button
                    type="button"
                    onClick={() => {
                      setFila((prev) =>
                        prev.map((x) =>
                          x.id === f.id
                            ? { ...x, status: x.status === "Aguardando" ? "Em Atendimento" : "Atendido" }
                            : x
                        )
                      );
                      showToast(`Status de ${f.nome} atualizado.`, "info");
                    }}
                    className="px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                  >
                    {f.status === "Aguardando" ? "Chamar" : "Concluir"}
                  </button>
                )}
              </div>
            </CursorCard>
          ))}
        </div>
      </div>
    </div>
  );
}

export function InscricaoPublicaView() {
  const { showToast } = useMandato();
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [cidade, setCidade] = useState("Campinas — SP");
  const [enviado, setEnviado] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEnviado(true);
    showToast("Inscrição confirmada! Seu QR Code de acesso foi gerado.", "success");
  }

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-xl frosted-screen-container !min-h-0 p-gutter-xl flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <Badge tone="primary">Inscrição Aberta • Mandato Dep. Elena Vance</Badge>
          <Link href="/detalhe-evento" className="text-label-sm text-light-primary dark:text-dark-primary hover:underline">
            Voltar ao gabinete
          </Link>
        </div>

        <div>
          <h1 className="font-display text-headline-lg">Fórum Regional de Saúde — Campinas</h1>
          <p className="text-body-sm text-light-on-surface-variant mt-1">
            12/12/2026 • 09:30 • Auditório da Santa Casa de Campinas
          </p>
        </div>

        {enviado ? (
          <GlassPanel className="p-gutter-lg text-center flex flex-col items-center gap-3">
            <UserCheck className="w-10 h-10 text-light-secondary dark:text-dark-secondary" />
            <h2 className="font-headline text-title-md">Credencial Confirmada!</h2>
            <p className="text-body-sm text-light-on-surface-variant">
              Apresente o código <strong className="font-mono">QR-EV-2026-908</strong> na portaria do evento.
            </p>
            <button
              type="button"
              onClick={() => setEnviado(false)}
              className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Fazer nova inscrição
            </button>
          </GlassPanel>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo"
              className="px-3 py-2.5 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
            <input
              type="tel"
              required
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="WhatsApp (com DDD)"
              className="px-3 py-2.5 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
            <input
              type="text"
              value={cidade}
              onChange={(e) => setCidade(e.target.value)}
              placeholder="Município / Instituição"
              className="px-3 py-2.5 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
            <button
              type="submit"
              className="mt-2 px-4 py-3 rounded prime-gradient text-light-on-primary text-label-lg shadow-soft-btn"
            >
              Confirmar Presença e Gerar QR Code
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function CartaoQrAssessorView() {
  const { showToast } = useMandato();
  return (
    <div className="min-h-screen p-4 flex items-center justify-center">
      <div className="w-full max-w-sm rounded-lg bg-light-surface dark:bg-dark-surface shadow-soft-premium atomic-border overflow-hidden">
        <div className="result-hero p-6 text-center flex flex-col items-center gap-2">
          <AvatarInitials name="Lucas Andrade" size="xl" tone="neutral" />
          <h1 className="font-headline text-headline-md mt-1">Lucas Andrade</h1>
          <p className="text-body-sm opacity-90">Assessor Territorial • Gabinete Dep. Elena Vance</p>
          <Badge tone="secondary">Credencial Ativa • RMC Campinas</Badge>
        </div>
        <div className="p-6 flex flex-col items-center gap-4 text-center">
          <div className="w-40 h-40 rounded-lg bg-light-surface-variant dark:bg-dark-surface-variant atomic-border flex items-center justify-center">
            <QrCode className="w-28 h-28 text-light-primary dark:text-dark-primary" />
          </div>
          <p className="font-mono text-mono-sm text-light-outline">
            mp.leg.br/c/lucas-andrade-412
          </p>
          <div className="flex gap-2 w-full">
            <button
              type="button"
              onClick={() => showToast("Link de captação copiado.", "success")}
              className="flex-1 px-3 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
            >
              Copiar Link QR
            </button>
            <Link
              href="/diretorio-liderancas"
              className="px-3 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Gabinete
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
