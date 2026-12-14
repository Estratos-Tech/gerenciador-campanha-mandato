"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Award,
  TrendingUp,
  MapPin,
  Users,
  Instagram,
  AlertCircle,
  Loader2,
  Inbox,
  Search,
  CheckCircle2,
} from "lucide-react";
import { TERRITORIOS_DATA, formatBRL } from "@/lib/mockData";
import { Badge, CursorCard, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { useMandato } from "@/components/MandatoProvider";

export function MeuResultadoView({
  initialDark = false,
  initialMobile = false,
  showStatesBar = false,
}: {
  initialDark?: boolean;
  initialMobile?: boolean;
  showStatesBar?: boolean;
}) {
  const { darkMode, setDarkMode } = useMandato();
  const [stateMode, setStateMode] = useState<"populado" | "carregando" | "vazio" | "indisponivel">("populado");
  const [mobilePreview, setMobilePreview] = useState(initialMobile);

  React.useEffect(() => {
    if (initialDark && !darkMode) {
      setDarkMode(true);
    }
  }, [initialDark, darkMode, setDarkMode]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Análise Pós-Eleitoral • TSE + Despesas + Digital"
        title="Meu Resultado Eleitoral"
        description="Consolidação de votos nominais, custo por voto, presença territorial e alcance digital do mandato."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMobilePreview((v) => !v)}
              className="px-3 py-1.5 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm"
            >
              {mobilePreview ? "Visualização Desktop" : "Simular Mobile (390px)"}
            </button>
            <Link
              href="/resultados-2026"
              className="px-3.5 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              Explorar Zonas TSE 2026
            </Link>
          </div>
        }
      />

      {showStatesBar && (
        <GlassPanel className="p-gutter-md flex flex-wrap items-center justify-between gap-3">
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
            Estados de Interface • Meu Resultado
          </span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "populado", label: "Populado" },
                { id: "carregando", label: "Carregando (Skeleton)" },
                { id: "vazio", label: "Sem Dados Importados" },
                { id: "indisponivel", label: "Métrica TSE Indisponível (—)" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStateMode(st.id)}
                className={
                  stateMode === st.id
                    ? "px-3 py-1 rounded-full prime-gradient text-light-on-primary text-label-sm"
                    : "px-3 py-1 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                }
              >
                {st.label}
              </button>
            ))}
          </div>
        </GlassPanel>
      )}

      <div className={mobilePreview ? "max-w-[390px] mx-auto w-full border-4 border-light-outline/30 rounded-lg p-3 bg-light-background dark:bg-dark-background" : ""}>
        {stateMode === "carregando" && (
          <div className="flex flex-col gap-4">
            <div className="h-36 rounded-lg skeleton-shimmer" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-28 rounded-lg skeleton-shimmer" />
              <div className="h-28 rounded-lg skeleton-shimmer" />
              <div className="h-28 rounded-lg skeleton-shimmer" />
            </div>
          </div>
        )}

        {stateMode === "vazio" && (
          <GlassPanel className="p-gutter-xl text-center flex flex-col items-center gap-3">
            <Inbox className="w-10 h-10 text-light-outline" />
            <h2 className="font-headline text-headline-md">Nenhum resultado eleitoral importado</h2>
            <p className="text-body-sm text-light-on-surface-variant max-w-md">
              Vincule o registro de candidatura do TSE para consolidar votação por município, custo por voto e desempenho digital.
            </p>
            <button
              type="button"
              onClick={() => setStateMode("populado")}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
            >
              Importar Dados TSE (Exemplo)
            </button>
          </GlassPanel>
        )}

        {(stateMode === "populado" || stateMode === "indisponivel") && (
          <div className="flex flex-col gap-gutter-md">
            {/* Hero Eleitoral */}
            <section className="rounded-lg result-hero p-gutter-lg shadow-soft-premium flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="w-14 h-14 rounded-full bg-white/15 border border-white/30 flex items-center justify-center font-headline text-headline-md font-bold">
                  EV
                </span>
                <div>
                  <span className="text-label-sm uppercase opacity-80">Deputada Federal Eleita • SP • PL</span>
                  <h2 className="font-display text-headline-lg">Dep. Elena Vance</h2>
                  <p className="text-body-sm opacity-90">Coligação Renovação &amp; Desenvolvimento • Prestação de contas aprovada</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-label-sm uppercase opacity-80 block">Votação Total TSE</span>
                <span className="font-display text-display-lg tabular-nums">
                  {stateMode === "indisponivel" ? "—" : "212.480"}
                </span>
                <span className="block text-label-sm opacity-85 tabular-nums">
                  {stateMode === "indisponivel" ? "Aguardando TSE" : "2,18% dos votos válidos (UF)"}
                </span>
              </div>
            </section>

            <div className={`grid gap-gutter-md ${mobilePreview ? "grid-cols-1" : "grid-cols-1 md:grid-cols-3"}`}>
              <CursorCard className="p-gutter-md">
                <span className="text-label-sm uppercase text-light-outline">Investimento Declarado</span>
                <p className="font-display text-headline-md tabular-nums mt-1">
                  {stateMode === "indisponivel" ? "—" : "R$ 1.840.000,00"}
                </p>
                <p className="text-body-sm text-light-on-surface-variant">Limite legal TSE: R$ 3,17M</p>
              </CursorCard>

              <CursorCard className="p-gutter-md">
                <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">Custo Médio por Voto</span>
                <p className="font-display text-headline-md text-light-secondary dark:text-dark-secondary tabular-nums mt-1">
                  {stateMode === "indisponivel" ? "—" : "R$ 8,66"}
                </p>
                <p className="text-body-sm text-light-on-surface-variant">31,97% abaixo da média da bancada</p>
              </CursorCard>

              <CursorCard className="p-gutter-md">
                <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary flex items-center gap-1">
                  <Instagram className="w-3.5 h-3.5" /> Desempenho Digital
                </span>
                <p className="font-display text-headline-md tabular-nums mt-1">
                  {stateMode === "indisponivel" ? "—" : "1,42M alcance/mês"}
                </p>
                <p className="text-body-sm text-light-on-surface-variant">Taxa de engajamento: 4,8%</p>
              </CursorCard>
            </div>

            <GlassPanel className="p-gutter-lg">
              <h3 className="font-headline text-title-md mb-3">Principais Municípios por Votação</h3>
              <div className="flex flex-col gap-2.5">
                {TERRITORIOS_DATA.map((t) => (
                  <div key={t.nome} className="flex items-center justify-between gap-3 p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40">
                    <div>
                      <span className="font-medium text-body-sm">{t.nome} — {t.uf}</span>
                      <span className="block text-[11px] text-light-outline">{t.regiao}</span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="font-semibold text-body-sm block">
                        {stateMode === "indisponivel" ? "—" : `${t.votos2026.toLocaleString("pt-BR")} votos`}
                      </span>
                      <span className="text-[11px] text-light-primary dark:text-dark-primary">
                        {stateMode === "indisponivel" ? "—" : `${t.percentual}% do total`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>
          </div>
        )}
      </div>
    </div>
  );
}

export function Resultados2026View() {
  const [search, setSearch] = useState("");
  const zonas = [
    { zona: "033ª ZE", municipio: "Campinas", secoes: 412, votos: 18420, var: "+22,4%" },
    { zona: "274ª ZE", municipio: "Campinas", secoes: 318, votos: 13000, var: "+18,1%" },
    { zona: "108ª ZE", municipio: "Ribeirão Preto", secoes: 390, votos: 14890, var: "+31,5%" },
    { zona: "137ª ZE", municipio: "Sorocaba", secoes: 295, votos: 11210, var: "+12,0%" },
    { zona: "393ª ZE", municipio: "Guarulhos", secoes: 460, votos: 16940, var: "+9,4%" },
    { zona: "127ª ZE", municipio: "São José dos Campos", secoes: 280, votos: 10340, var: "+26,7%" },
  ].filter((z) => z.municipio.toLowerCase().includes(search.toLowerCase()) || z.zona.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Explorador Oficial TSE • Boletins de Urna"
        title="Resultados 2026 por Zona Eleitoral"
        description="Detalhamento granular de votação por zona eleitoral, variação histórica e prioridade de retorno em emendas."
      />
      <GlassPanel className="p-gutter-md flex items-center gap-3">
        <Search className="w-4 h-4 text-light-outline" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar por município ou zona eleitoral (ex.: Campinas, 108ª)..."
          className="flex-1 bg-transparent text-body-sm focus:outline-none"
        />
      </GlassPanel>

      <GlassPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-outline">
                <th className="px-4 py-3">Zona Eleitoral</th>
                <th className="px-4 py-3">Município</th>
                <th className="px-4 py-3 text-right">Seções</th>
                <th className="px-4 py-3 text-right">Votos Nominais</th>
                <th className="px-4 py-3 text-right">Crescimento vs 2022</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              {zonas.map((z) => (
                <tr key={z.zona}>
                  <td className="px-4 py-3 font-mono text-mono-sm font-semibold text-light-primary dark:text-dark-primary">
                    {z.zona}
                  </td>
                  <td className="px-4 py-3 font-medium">{z.municipio} — SP</td>
                  <td className="px-4 py-3 text-right tabular-nums">{z.secoes}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {z.votos.toLocaleString("pt-BR")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Badge tone="secondary">{z.var}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassPanel>
    </div>
  );
}

export function MapaTerritorialView() {
  const [selected, setSelected] = useState(TERRITORIOS_DATA[0]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Geointeligência Política & Orçamentária"
        title="Mapa Territorial de Emendas e Votos"
        description="Cruze densidade eleitoral, liderança local e volume de recursos destinados em cada polo regional."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <GlassPanel className="lg:col-span-7 p-gutter-lg flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md">Malha Regional — Estado de São Paulo</h2>
            <Badge tone="primary">{TERRITORIOS_DATA.length} polos prioritários</Badge>
          </div>
          <div className="relative h-80 rounded-lg bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 atomic-border overflow-hidden">
            {/* Estilização cartográfica SVG da malha regional */}
            <svg viewBox="0 0 100 100" className="w-full h-full opacity-35">
              <path
                d="M18,45 L35,24 L62,20 L86,38 L88,68 L65,80 L38,76 L20,62 Z"
                fill="currentColor"
                className="text-light-primary/20 dark:text-dark-primary/20"
                stroke="currentColor"
                strokeWidth="0.8"
              />
              <line x1="0" y1="50" x2="100" y2="50" stroke="currentColor" strokeDasharray="1 2" strokeWidth="0.3" />
              <line x1="50" y1="0" x2="50" y2="100" stroke="currentColor" strokeDasharray="1 2" strokeWidth="0.3" />
            </svg>

            {TERRITORIOS_DATA.map((t) => {
              const active = selected.nome === t.nome;
              return (
                <button
                  key={t.nome}
                  type="button"
                  onClick={() => setSelected(t)}
                  style={{ left: `${t.x}%`, top: `${t.y}%` }}
                  className={`-translate-x-1/2 -translate-y-1/2 absolute flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm shadow-soft-btn transition-transform ${
                    active
                      ? "prime-gradient text-light-on-primary scale-110 z-10"
                      : "bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface atomic-border hover:scale-105"
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  <span>{t.nome}</span>
                </button>
              );
            })}
          </div>
        </GlassPanel>

        <CursorCard className="lg:col-span-5 p-gutter-lg flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
                {selected.regiao}
              </span>
              <Badge tone="secondary">{selected.status}</Badge>
            </div>
            <h2 className="font-display text-headline-lg mt-1">
              {selected.nome} — {selected.uf}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50">
              <span className="text-label-sm text-light-outline">Votos 2026</span>
              <p className="font-display text-headline-md tabular-nums">
                {selected.votos2026.toLocaleString("pt-BR")}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50">
              <span className="text-label-sm text-light-outline">Emendas Destinadas</span>
              <p className="font-display text-headline-md text-light-secondary dark:text-dark-secondary tabular-nums">
                {formatBRL(selected.emendasTotal)}
              </p>
            </div>
            <div className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50">
              <span className="text-label-sm text-light-outline">Lideranças Ativas</span>
              <p className="font-display text-headline-md tabular-nums">{selected.liderancas}</p>
            </div>
            <div className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50">
              <span className="text-label-sm text-light-outline">Participação Regional</span>
              <p className="font-display text-headline-md tabular-nums">{selected.percentual}%</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              href="/resumo-territorial-discurso"
              className="flex-1 text-center px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              Gerar Discurso para {selected.nome}
            </Link>
            <Link
              href="/diretorio-liderancas"
              className="px-3.5 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Ver Lideranças
            </Link>
          </div>
        </CursorCard>
      </div>
    </div>
  );
}
