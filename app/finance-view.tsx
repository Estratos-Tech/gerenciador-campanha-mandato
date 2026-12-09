"use client";

import { monthBounds, dateInPeriod, validDate, validOptionalDateRange } from '@/lib/finance-period';
import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { BbPixSandboxView } from "@/app/bb-pix-sandbox-view";
import {
  AlertTriangle,
  Banknote,
  Calculator,
  Car,
  CheckCircle2,
  Download,
  Fuel,
  FlaskConical,
  Gauge,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Settings2,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { db, functions } from "@/lib/firebase";
import type {
  CampaignExpense,
  CampaignVehicle,
  FinanceContractor,
  FinanceDuplicateReview,
  FinanceSettings,
  FuelEntry,
  UserProfile,
} from "@/lib/campaign-types";
import { initialFinanceContractors, normalizeFinanceName } from "@/lib/finance-roster-data";
import { fillAccountantWorkbook } from "@/lib/accountant-workbook";
import { accountantExpenses } from "@/lib/accountant-export-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// Contratos de cabo que já haviam sido retirados da base ativa antes da
// conciliação de 29/09/2026. Eles continuam no histórico do contador, mas não
// podem voltar a gerar compromisso financeiro nem contratado ativo.
const revokedAccountantCaboIds = new Set([
  // Único nome dos 22 reimportados que não consta na lista oficial atualizada.
  "860273", // Camucé André de Lima Silva
]);

const defaultSettings: Omit<FinanceSettings, "id"> = {
  phase1Budget: 130000,
  phase2Budget: 260000,
  personnelLimit: 100,
  vehicleRentalPercentLimit: 20,
  fuelLimit: 5000,
};

const defaultCategories = [
  "Cabos eleitorais",
  "Pessoal - Contrato PF",
  "Serviços de Terceiros (PJ)",
  "Material de Campanha",
  "Locação de imóvel",
  "Locação de veículos",
  "Impulsionamento",
  "Combustível",
  "Outros",
];

const initialExpenses: Array<
  Omit<
    CampaignExpense,
    "id" | "createdAt" | "updatedAt" | "createdBy" | "createdByName"
  >
> = [
  {
    description: "Coordenadores (7) — contratos únicos",
    category: "Pessoal - Contrato PF",
    partyType: "PF",
    quantity: 7,
    unitValue: 4442.857143,
    totalValue: 31100,
    vehicleRentalValue: 14000,
    phase1Value: 15550,
    phase2Value: 15550,
    contractedPeopleCount: 7,
    isBudgetEnvelope: true,
    status: "committed",
    notes:
      "Contrato único por coordenador, reunindo serviço e eventual locação do veículo.",
    source: "spreadsheet_2026",
  },
  {
    description: "Cabos eleitorais (58) — contrato pessoal",
    category: "Pessoal - Contrato PF",
    partyType: "PF",
    quantity: 58,
    unitValue: 1500,
    totalValue: 87000,
    vehicleRentalValue: 0,
    phase1Value: 43500,
    phase2Value: 43500,
    contractedPeopleCount: 58,
    isBudgetEnvelope: true,
    status: "committed",
    notes: "Contrato de 45 dias, dividido igualmente entre as duas fases.",
    source: "spreadsheet_2026",
  },
  {
    description: "Gráfica — Pedido nº 559118",
    category: "Material de Campanha",
    partyType: "PJ",
    supplier: "RK Gráfica e Comunicação Visual LTDA",
    cpfCnpj: "31.142.054/0001-15",
    quantity: 1,
    unitValue: 15531,
    totalValue: 15531,
    vehicleRentalValue: 0,
    phase1Value: 15531,
    phase2Value: 0,
    phase1Paid: true,
    phase2Paid: false,
    contractedPeopleCount: 0,
    status: "paid",
    paymentDate: "2026-09-03",
    paymentMethod: "PIX",
    invoiceNumber: "000.000.397",
    notes: "Pedido entregue e pago integralmente na 1ª fase.",
    source: "spreadsheet_2026",
  },
  {
    description: "Impulsionamento Meta (Facebook/Instagram)",
    category: "Impulsionamento",
    partyType: "PJ",
    quantity: 1,
    unitValue: 10000,
    totalValue: 10000,
    vehicleRentalValue: 0,
    phase1Value: 5000,
    phase2Value: 5000,
    contractedPeopleCount: 0,
    status: "committed",
    source: "spreadsheet_2026",
  },
  {
    description: "Tcharles — Coordenador",
    category: "Pessoal - Contrato PF",
    partyType: "PF",
    supplier: "Tcharles Gomes Oliveira",
    cpfCnpj: "001.506.591-05",
    quantity: 1,
    unitValue: 10000,
    totalValue: 10000,
    vehicleRentalValue: 0,
    phase1Value: 5000,
    phase2Value: 5000,
    phase1Paid: true,
    phase2Paid: false,
    contractedPeopleCount: 1,
    status: "committed",
    dueDate: "2026-10-03",
    paymentMethod: "PIX",
    notes: "1ª parcela paga em 02/09/2026; 2ª parcela pendente.",
    source: "spreadsheet_2026",
  },
  {
    description: "Locação de imóvel comercial — sede",
    category: "Locação de imóvel",
    partyType: "PF",
    supplier: "Paulo Ulissis Batista Lima",
    quantity: 1,
    unitValue: 9000,
    totalValue: 9000,
    vehicleRentalValue: 0,
    phase1Value: 0,
    phase2Value: 9000,
    contractedPeopleCount: 0,
    status: "committed",
    notes:
      "QND 28, Lote 08, Taguatinga Norte/DF. Valor referente ao período eleitoral.",
    source: "spreadsheet_2026",
  },
  {
    description: "Comunicação e estratégia digital",
    category: "Serviços de Terceiros (PJ)",
    partyType: "PJ",
    supplier: "Vitória Terra Comunicações LTDA",
    cpfCnpj: "47.700.183/0001-11",
    quantity: 1,
    unitValue: 40000,
    totalValue: 40000,
    vehicleRentalValue: 0,
    phase1Value: 20000,
    phase2Value: 20000,
    phase1Paid: true,
    phase2Paid: false,
    contractedPeopleCount: 0,
    status: "committed",
    paymentMethod: "PIX",
    notes: "1ª fase paga; saldo da 2ª fase pendente.",
    source: "spreadsheet_2026",
  },
  {
    description: "100 camisetas personalizadas — A4 Confecções",
    category: "Material de Campanha",
    partyType: "PJ",
    supplier: "A4 Confecções e Comércio LTDA",
    cpfCnpj: "23.299.682/0001-80",
    quantity: 100,
    unitValue: 25,
    totalValue: 2500,
    vehicleRentalValue: 0,
    phase1Value: 0,
    phase2Value: 2500,
    phase1Paid: false,
    phase2Paid: true,
    contractedPeopleCount: 0,
    status: "paid",
    paymentMethod: "PIX",
    invoiceNumber: "000.000.722",
    source: "spreadsheet_2026",
  },
  {
    description: "Locação de veículos — provisão",
    category: "Locação de veículos",
    partyType: "PF",
    quantity: 1,
    unitValue: 4500,
    totalValue: 4500,
    vehicleRentalValue: 4500,
    phase1Value: 0,
    phase2Value: 4500,
    contractedPeopleCount: 0,
    status: "planned",
    notes: "Provisão mantida até a formalização do contrato.",
    source: "spreadsheet_2026",
  },
  {
    description: "Jaime — Coordenador",
    category: "Pessoal - Contrato PF",
    partyType: "PF",
    supplier: "Jaime",
    quantity: 1,
    unitValue: 3000,
    totalValue: 3000,
    vehicleRentalValue: 0,
    phase1Value: 0,
    phase2Value: 3000,
    contractedPeopleCount: 1,
    status: "committed",
    source: "spreadsheet_2026",
  },
  {
    description: "Gabriel — prestador de sistema",
    category: "Serviços de Terceiros (PJ)",
    partyType: "PJ",
    supplier: "Gabriel",
    quantity: 1,
    unitValue: 7120,
    totalValue: 7120,
    vehicleRentalValue: 0,
    phase1Value: 2120,
    phase2Value: 5000,
    phase1Paid: true,
    phase2Paid: false,
    contractedPeopleCount: 0,
    status: "committed",
    notes: "1ª parcela paga em 03/09/2026.",
    source: "spreadsheet_2026",
  },
  {
    description: "Sistema Trinca",
    category: "Serviços de Terceiros (PJ)",
    partyType: "PJ",
    supplier: "Sistema Trinca",
    quantity: 1,
    unitValue: 35000,
    totalValue: 35000,
    vehicleRentalValue: 0,
    phase1Value: 0,
    phase2Value: 35000,
    contractedPeopleCount: 0,
    status: "committed",
    source: "spreadsheet_2026",
  },
  {
    description: "Jingle político — Francisco Diego da Silva",
    category: "Pessoal - Contrato PF",
    partyType: "PF",
    supplier: "Francisco Diego da Silva",
    cpfCnpj: "028.796.913-46",
    quantity: 1,
    unitValue: 750,
    totalValue: 750,
    vehicleRentalValue: 0,
    phase1Value: 750,
    phase2Value: 0,
    phase1Paid: true,
    phase2Paid: false,
    contractedPeopleCount: 0,
    status: "paid",
    paymentMethod: "PIX",
    invoiceNumber: "23599",
    source: "spreadsheet_2026",
  },
  {
    description: "Gráfica — Pedido nº 559212",
    category: "Material de Campanha",
    partyType: "PJ",
    supplier: "RK Gráfica e Comunicação Visual LTDA",
    cpfCnpj: "31.142.054/0001-15",
    quantity: 1,
    unitValue: 4600,
    totalValue: 4600,
    vehicleRentalValue: 0,
    phase1Value: 4600,
    phase2Value: 0,
    phase1Paid: false,
    phase2Paid: false,
    contractedPeopleCount: 0,
    status: "committed",
    invoiceNumber: "000.000.408",
    notes: "Pedido entregue; pagamento pendente.",
    source: "spreadsheet_2026",
  },
];

function money(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value || 0);
}

function numberValue(value: string) {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function identifierDigits(value?: string) {
  return String(value || "").replace(/\D/g, "");
}

function financeNamesMatch(left: string, right: string) {
  const ignored = new Set(["da", "das", "de", "do", "dos", "e", "ltda"]);
  const tokens = (value: string) =>
    normalizeFinanceName(value)
      .split(" ")
      .filter((token) => token && !ignored.has(token));
  const leftTokens = tokens(left);
  const rightTokens = tokens(right);
  const shorter = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
  const longer = new Set(leftTokens.length <= rightTokens.length ? rightTokens : leftTokens);
  return shorter.length > 0 && shorter.every((token) => longer.has(token));
}

function statusLabel(status: CampaignExpense["status"]) {
  return {
    planned: "Previsto",
    committed: "Comprometido",
    paid: "Pago",
    canceled: "Cancelado",
  }[status];
}

function statusVariant(status: CampaignExpense["status"]) {
  return status === "paid"
    ? "default"
    : status === "canceled"
      ? "destructive"
      : "outline";
}

function phaseForecastAmount(item: CampaignExpense) {
  return (
    (!item.phase1Paid ? Number(item.phase1Value || 0) : 0) +
    (!item.phase2Paid ? Number(item.phase2Value || 0) : 0)
  );
}

function hasPhaseForecast(item: CampaignExpense) {
  return item.status !== "canceled" && phaseForecastAmount(item) > 0;
}

function isOutsideCampaignForecast(item: CampaignExpense) {
  return hasPhaseForecast(item) && item.forecastFunding === "outside_campaign";
}

type ExpenseDraft = {
  pixKeyType: string;
  pixKey: string;
  description: string;
  category: string;
  partyType: "PF" | "PJ";
  supplier: string;
  cpfCnpj: string;
  quantity: string;
  unitValue: string;
  vehicleRentalValue: string;
  phase1Value: string;
  phase2Value: string;
  contractedPeopleCount: string;
  status: CampaignExpense["status"];
  forecastFunding: NonNullable<CampaignExpense["forecastFunding"]>;
  phase1Paid: boolean;
  phase2Paid: boolean;
  dueDate: string;
  paymentDate: string;
  paymentMethod: string;
  invoiceNumber: string;
  receiptUrl: string;
  notes: string;
};

const blankExpense: ExpenseDraft = {
  pixKeyType: "",
  pixKey: "",
  description: "",
  category: "Outros",
  partyType: "PF",
  supplier: "",
  cpfCnpj: "",
  quantity: "1",
  unitValue: "",
  vehicleRentalValue: "0",
  phase1Value: "0",
  phase2Value: "0",
  contractedPeopleCount: "0",
  status: "committed",
  forecastFunding: "campaign",
  phase1Paid: false,
  phase2Paid: false,
  dueDate: "",
  paymentDate: "",
  paymentMethod: "",
  invoiceNumber: "",
  receiptUrl: "",
  notes: "",
};

const blankVehicleDraft = {
  plate: "",
  model: "",
  owner: "",
  link: "Cedido",
  contractNumber: "",
  startDate: "",
  endDate: "",
  driver: "",
  rentalValue: "",
  notes: "",
};

export function FinanceView({
  initialTab = "overview",
  onTabChange,
  expenses,
  fuelEntries,
  vehicles,
  contractors,
  duplicateReviews,
  settings,
  profile,
  tenantId,
}: {
  onTabChange?: (tab: "overview" | "forecast" | "expenses" | "contractors" | "fuel" | "vehicles" | "pix") => void;
  initialTab?: "overview" | "forecast" | "expenses" | "contractors" | "fuel" | "vehicles" | "pix";
  expenses: CampaignExpense[];
  fuelEntries: FuelEntry[];
  vehicles: CampaignVehicle[];
  contractors: FinanceContractor[];
  duplicateReviews: FinanceDuplicateReview[];
  settings?: FinanceSettings;
  profile: UserProfile;
  tenantId: string;
}) {
  const isUlissisCampaign = tenantId === "ulissis-lima-2026";
  const campaignDefaults = isUlissisCampaign ? defaultSettings : { phase1Budget: 0, phase2Budget: 0, personnelLimit: 0, vehicleRentalPercentLimit: 0, fuelLimit: 0 };
  const config = { id: "current", ...campaignDefaults, ...settings };
  const categories = [...new Set([...defaultCategories, ...(settings?.categories || []), ...expenses.map(item => item.category)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [newCategory, setNewCategory] = useState("");
  async function saveCategory() {
    const name = newCategory.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 80) return setMessage("Informe uma categoria com até 80 caracteres.");
    if (categories.some(item => item.localeCompare(name, 'pt-BR', { sensitivity: 'base' }) === 0))
      return setMessage("Esta categoria já existe.");
    setBusy(true);
    try {
      await setDoc(doc(db, "financeSettings", `${tenantId}--current`), {
        tenantId, categories: arrayUnion(name), updatedAt: serverTimestamp(), updatedBy: profile.id,
      }, { merge: true });
      setNewCategory(""); setMessage("Categoria cadastrada.");
    } catch { setMessage("Não foi possível cadastrar a categoria."); }
    finally { setBusy(false); }
  }

  const [tab, setTab] = useState<
    "overview" | "forecast" | "expenses" | "contractors" | "fuel" | "vehicles" | "pix"
  >(initialTab);
  const [lastSync, setLastSync] = useState(new Date());
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [editing, setEditing] = useState<CampaignExpense | null>(null);
  const [draft, setDraft] = useState<ExpenseDraft>(blankExpense);
  const [search, setSearch] = useState("");
  const [periodMode,setPeriodMode]=useState<'all'|'month'|'custom'>('all');
  const [periodMonth,setPeriodMonth]=useState(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;});
  const [periodStart,setPeriodStart]=useState(''),[periodEnd,setPeriodEnd]=useState('');
  const [dateBasis,setDateBasis]=useState<'dueDate'|'paymentDate'>('dueDate');
  const period=periodMode==='month'?monthBounds(periodMonth):periodMode==='custom'?{start:periodStart,end:periodEnd}:null;
  const periodInvalid=periodMode!=='all'&&(!period||!validDate(period.start)||!validDate(period.end)||period.start>period.end);
  const [statusFilter, setStatusFilter] = useState("all");
  const [contractorSearch, setContractorSearch] = useState("");
  const [contractorRole, setContractorRole] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [settingsDraft, setSettingsDraft] = useState({
    phase1Budget: String(config.phase1Budget),
    phase2Budget: String(config.phase2Budget),
    personnelLimit: String(config.personnelLimit),
    vehicleRentalPercentLimit: String(config.vehicleRentalPercentLimit),
    fuelLimit: String(config.fuelLimit),
  });
  const [fuelDraft, setFuelDraft] = useState({
    date: "2026-09-08",
    vehiclePlate: "",
    vehicleLink: "Cedido",
    contractLinked: "Outro",
    driver: "",
    stationName: "",
    stationCnpj: "",
    invoiceNumber: "",
    liters: "",
    valuePerLiter: "",
    totalValue: "",
    paymentMethod: "PIX",
    phase: "1",
    receiptUrl: "",
    notes: "",
  });
  const [vehicleDraft, setVehicleDraft] = useState(blankVehicleDraft);
  const vehicleDateInvalid = !validOptionalDateRange(vehicleDraft.startDate, vehicleDraft.endDate);
  const [forecast, setForecast] = useState({
    people: "",
    costPerPerson: "",
    material: "",
    services: "",
    vehicleRental: "",
    fuel: "",
    allocation: "50",
  });

  useEffect(
    () => setLastSync(new Date()),
    [expenses, fuelEntries, vehicles, settings, contractors, duplicateReviews],
  );

  const activeExpenses = useMemo(
    () => expenses.filter((item) => item.status !== "canceled"),
    [expenses],
  );
  const fuelTotal = useMemo(
    () =>
      fuelEntries.reduce((sum, item) => sum + Number(item.totalValue || 0), 0),
    [fuelEntries],
  );
  const totals = useMemo(() => {
    const expenseTotal = activeExpenses.reduce(
      (sum, item) => sum + Number(item.totalValue || 0),
      0,
    );
    const phase1 =
      activeExpenses.reduce(
        (sum, item) => sum + Number(item.phase1Value || 0),
        0,
      ) +
      fuelEntries
        .filter((item) => item.phase === "1")
        .reduce((sum, item) => sum + Number(item.totalValue || 0), 0);
    const phase2 =
      activeExpenses.reduce(
        (sum, item) => sum + Number(item.phase2Value || 0),
        0,
      ) +
      fuelEntries
        .filter((item) => item.phase === "2")
        .reduce((sum, item) => sum + Number(item.totalValue || 0), 0);
    const paid =
      activeExpenses.reduce(
        (sum, item) =>
          sum +
          (item.status !== "planned" && item.phase1Paid
            ? Number(item.phase1Value || 0)
            : 0) +
          (item.status !== "planned" && item.phase2Paid
            ? Number(item.phase2Value || 0)
            : 0),
        0,
      ) + fuelTotal;
    const registeredPeople = contractors.filter((item) =>
      item.active !== false &&
      item.contractStatus !== "Cancelado" &&
      ["Cabo Eleitoral", "Coordenador"].includes(item.role),
    ).length;
    const people = registeredPeople || activeExpenses.reduce(
      (sum, item) => sum + Number(item.contractedPeopleCount || 0),
      0,
    );
    const vehicleRental = activeExpenses.reduce(
      (sum, item) => sum + Number(item.vehicleRentalValue || 0),
      0,
    );
    return {
      total: expenseTotal + fuelTotal,
      phase1,
      phase2,
      paid,
      people,
      vehicleRental,
    };
  }, [activeExpenses, contractors, fuelEntries, fuelTotal]);
  const budgetTotal = config.phase1Budget + config.phase2Budget;
  const rentalLimit = totals.total * (config.vehicleRentalPercentLimit / 100);
  const filtered = useMemo(
    () =>
      expenses
        .filter((item) => {
          const text =
            `${item.description} ${item.supplier || ""} ${item.category}`.toLowerCase();
          return (
            (periodMode==='all'||(!periodInvalid&&!!period&&dateInPeriod(item[dateBasis],period.start,period.end))) &&
            text.includes(search.toLowerCase()) &&
            (statusFilter === "all" ||
              (statusFilter === "planned"
                ? hasPhaseForecast(item) && !isOutsideCampaignForecast(item)
                : statusFilter === "outside_campaign"
                  ? isOutsideCampaignForecast(item)
                  : item.status === statusFilter))
          );
        })
        .sort((a, b) => a.description.localeCompare(b.description)),
    [expenses, search, statusFilter, periodMode, periodInvalid, period?.start, period?.end, dateBasis],
  );
  const filteredContractors = useMemo(
    () =>
      contractors
        .filter((item) => {
          if (item.active === false || item.contractStatus === "Cancelado") return false;
          const text = `${item.name} ${item.cpfCnpj || ""} ${item.role}`.toLowerCase();
          return (
            text.includes(contractorSearch.toLowerCase()) &&
            (contractorRole === "all" || item.role === contractorRole)
          );
        })
        .sort((a, b) => {
          const roleOrder = a.role === "Cabo Eleitoral" ? 0 : a.role === "Coordenador" ? 1 : 2;
          const otherOrder = b.role === "Cabo Eleitoral" ? 0 : b.role === "Coordenador" ? 1 : 2;
          return roleOrder - otherOrder || a.name.localeCompare(b.name, "pt-BR");
        }),
    [contractors, contractorRole, contractorSearch],
  );
  const upcoming = useMemo(
    () =>
      activeExpenses
        .filter((item) => item.dueDate && item.status !== "paid")
        .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
        .slice(0, 6),
    [activeExpenses],
  );
  const categorySummary = useMemo(() => {
    const values = new Map<string, number>();
    activeExpenses.forEach((item) =>
      values.set(
        item.category,
        (values.get(item.category) || 0) + Number(item.totalValue || 0),
      ),
    );
    if (fuelTotal) values.set("Combustível", fuelTotal);
    return [...values.entries()].sort((a, b) => b[1] - a[1]);
  }, [activeExpenses, fuelTotal]);
  const plannedExpenses = useMemo(
    () => activeExpenses
      .filter(hasPhaseForecast)
      .sort((a, b) =>
        (a.supplier || a.description).localeCompare(
          b.supplier || b.description,
          "pt-BR",
        ),
      ),
    [activeExpenses],
  );
  const plannedTotal = useMemo(
    () => plannedExpenses.reduce((sum, item) => sum + phaseForecastAmount(item), 0),
    [plannedExpenses],
  );
  const outsideCampaignExpenses = useMemo(
    () => plannedExpenses.filter(isOutsideCampaignForecast),
    [plannedExpenses],
  );
  const campaignPlannedExpenses = useMemo(
    () => plannedExpenses.filter((item) => !isOutsideCampaignForecast(item)),
    [plannedExpenses],
  );
  const outsideCampaignForecastTotal = useMemo(
    () => outsideCampaignExpenses.reduce((sum, item) => sum + phaseForecastAmount(item), 0),
    [outsideCampaignExpenses],
  );
  const campaignForecastTotal = Math.max(0, plannedTotal - outsideCampaignForecastTotal);
  const plannedByPhase = useMemo(
    () => plannedExpenses.reduce(
      (values, item) => ({
        phase1: values.phase1 + (!item.phase1Paid && !isOutsideCampaignForecast(item) ? Number(item.phase1Value || 0) : 0),
        phase2: values.phase2 + (!item.phase2Paid && !isOutsideCampaignForecast(item) ? Number(item.phase2Value || 0) : 0),
        outsidePhase1: values.outsidePhase1 + (!item.phase1Paid && isOutsideCampaignForecast(item) ? Number(item.phase1Value || 0) : 0),
        outsidePhase2: values.outsidePhase2 + (!item.phase2Paid && isOutsideCampaignForecast(item) ? Number(item.phase2Value || 0) : 0),
      }),
      { phase1: 0, phase2: 0, outsidePhase1: 0, outsidePhase2: 0 },
    ),
    [plannedExpenses],
  );
  const campaignTotalWithForecast = Math.max(0, totals.total - outsideCampaignForecastTotal);
  const forecastResult = useMemo(() => {
    const peopleCost =
      numberValue(forecast.people) * numberValue(forecast.costPerPerson);
    const rental = numberValue(forecast.vehicleRental);
    const fuel = numberValue(forecast.fuel);
    const added =
      peopleCost +
      numberValue(forecast.material) +
      numberValue(forecast.services) +
      rental +
      fuel;
    const phase1Added =
      forecast.allocation === "1"
        ? added
        : forecast.allocation === "2"
          ? 0
          : added / 2;
    const phase2Added =
      forecast.allocation === "2"
        ? added
        : forecast.allocation === "1"
          ? 0
          : added / 2;
    const projectedTotal = totals.total + added;
    return {
      added,
      phase1: totals.phase1 + phase1Added,
      phase2: totals.phase2 + phase2Added,
      people: totals.people + numberValue(forecast.people),
      vehicleRental: totals.vehicleRental + rental,
      vehicleRentalLimit:
        (projectedTotal * config.vehicleRentalPercentLimit) / 100,
      fuel: fuelTotal + fuel,
      total: projectedTotal,
      balance: budgetTotal - projectedTotal,
    };
  }, [
    forecast,
    totals,
    fuelTotal,
    config.vehicleRentalPercentLimit,
    budgetTotal,
  ]);

  const draftExpectedTotal = (numberValue(draft.quantity) || 1) * numberValue(draft.unitValue);
  const draftPhaseTotal = numberValue(draft.phase1Value) + numberValue(draft.phase2Value);
  const draftPhaseMismatch = draftExpectedTotal > 0 && Math.abs(draftExpectedTotal - draftPhaseTotal) > 0.01;

  function openExpense(item?: CampaignExpense, initialStatus: CampaignExpense["status"] = blankExpense.status) {
    setEditing(item || null);
    setMessage("");
    setDraft(
      item
        ? {
            description: item.description,
            category: item.category,
            partyType: item.partyType || "PF",
            supplier: item.supplier || "",
            cpfCnpj: item.cpfCnpj || "",
            pixKeyType: item.pixKeyType || "",
            pixKey: item.pixKey || "",
            quantity: String(item.quantity),
            unitValue: String(item.unitValue),
            vehicleRentalValue: String(item.vehicleRentalValue || 0),
            phase1Value: String(item.phase1Value || 0),
            phase2Value: String(item.phase2Value || 0),
            contractedPeopleCount: String(item.contractedPeopleCount || 0),
            status: item.status,
            forecastFunding: item.forecastFunding || "campaign",
            phase1Paid: Boolean(item.phase1Paid),
            phase2Paid: Boolean(item.phase2Paid),
            dueDate: item.dueDate || "",
            paymentDate: item.paymentDate || "",
            paymentMethod: item.paymentMethod || "",
            invoiceNumber: item.invoiceNumber || "",
            receiptUrl: item.receiptUrl || "",
            notes: item.notes || "",
          }
        : { ...blankExpense, status: initialStatus },
    );
    setExpenseOpen(true);
  }

  async function saveExpense() {
    if (!draft.description.trim())
      return setMessage("Informe a descrição da despesa.");
    const quantity = numberValue(draft.quantity) || 1;
    const unitValue = numberValue(draft.unitValue);
    const phase1Value = numberValue(draft.phase1Value);
    const phase2Value = numberValue(draft.phase2Value);
    const totalValue = phase1Value + phase2Value || quantity * unitValue;
    if (totalValue <= 0)
      return setMessage("Informe o valor da despesa ou a divisão por fase.");
    if (phase1Value + phase2Value <= 0)
      return setMessage("Distribua o valor entre a 1ª e a 2ª fase.");
    const expectedTotal = quantity * unitValue;
    if (
      unitValue > 0 &&
      Math.abs(expectedTotal - (phase1Value + phase2Value)) > 0.01
    )
      return setMessage(
        `A soma das fases precisa ser igual a ${money(expectedTotal)} (quantidade × valor unitário).`,
      );
    if (numberValue(draft.vehicleRentalValue) > totalValue)
      return setMessage(
        "A parte de locação do veículo não pode ser maior que o valor total.",
      );
    if (
      draft.status === "paid" &&
      (!draft.paymentDate || (!draft.phase1Paid && !draft.phase2Paid))
    )
      return setMessage(
        "Para marcar como pago, informe a data e qual fase foi quitada.",
      );
    setBusy(true);
    try {
      const payload = {
        description: draft.description.trim(),
        category: draft.category,
        partyType: draft.partyType,
        supplier: draft.supplier.trim(),
        cpfCnpj: draft.cpfCnpj.trim(),
        pixKeyType: draft.pixKeyType,
        pixKey: draft.pixKey.trim(),
        quantity,
        unitValue: unitValue || totalValue / quantity,
        totalValue,
        vehicleRentalValue: numberValue(draft.vehicleRentalValue),
        phase1Value,
        phase2Value,
        contractedPeopleCount: numberValue(draft.contractedPeopleCount),
        status: draft.status,
        forecastFunding: draft.forecastFunding,
        phase1Paid: draft.status === "planned" ? false : draft.phase1Paid,
        phase2Paid: draft.status === "planned" ? false : draft.phase2Paid,
        dueDate: draft.dueDate,
        paymentDate: draft.status === "planned" ? "" : draft.paymentDate,
        paymentMethod: draft.status === "planned" ? "" : draft.paymentMethod,
        invoiceNumber: draft.invoiceNumber.trim(),
        receiptUrl: draft.receiptUrl.trim(),
        notes: draft.notes.trim(),
        source: "manual" as const,
        updatedAt: serverTimestamp(),
        createdBy: profile.id,
        createdByName: profile.name,
      };
      if (editing)
        await updateDoc(doc(db, "campaignExpenses", editing.id), payload);
      else
        await addDoc(collection(db, "campaignExpenses"), {
          ...payload,
          tenantId,
          createdAt: serverTimestamp(),
        });
      setExpenseOpen(false);
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível salvar a despesa.");
    } finally {
      setBusy(false);
    }
  }

  async function seedWorkbook() {
    if (!isUlissisCampaign || expenses.length) return;
    setBusy(true);
    setMessage("");
    try {
      await setDoc(doc(db, "financeSettings", `${tenantId}--current`), {
        ...defaultSettings,
        tenantId,
        updatedAt: serverTimestamp(),
        updatedBy: profile.id,
      });
      await Promise.all(
        initialExpenses.map((item) =>
          addDoc(collection(db, "campaignExpenses"), {
            ...item,
            tenantId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: profile.id,
            createdByName: profile.name,
          }),
        ),
      );
      await addDoc(collection(db, "fuelEntries"), {
        tenantId,
        date: "2026-09-04",
        vehiclePlate: "SGX4G76",
        vehicleLink: "Cedido",
        contractLinked: "Outro",
        invoiceNumber: "Importado da planilha",
        totalValue: 274.18,
        paymentMethod: "PIX",
        phase: "1",
        notes: "Lançamento inicial da planilha de controle de custos.",
        createdAt: serverTimestamp(),
        createdBy: profile.id,
        createdByName: profile.name,
      });
      setMessage("Dados atuais da planilha importados com sucesso.");
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível importar a planilha.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    setBusy(true);
    setMessage("");
    try {
      await setDoc(
        doc(db, "financeSettings", `${tenantId}--current`),
        {
          tenantId,
          phase1Budget: numberValue(settingsDraft.phase1Budget),
          phase2Budget: numberValue(settingsDraft.phase2Budget),
          personnelLimit: numberValue(settingsDraft.personnelLimit),
          vehicleRentalPercentLimit: numberValue(
            settingsDraft.vehicleRentalPercentLimit,
          ),
          fuelLimit: numberValue(settingsDraft.fuelLimit),
          updatedAt: serverTimestamp(),
          updatedBy: profile.id,
        },
        { merge: true },
      );
      setSettingsOpen(false);
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível salvar os limites.");
    } finally {
      setBusy(false);
    }
  }

  async function saveFuel() {
    const total =
      numberValue(fuelDraft.totalValue) ||
      numberValue(fuelDraft.liters) * numberValue(fuelDraft.valuePerLiter);
    if (
      !fuelDraft.date ||
      !fuelDraft.vehiclePlate.trim() ||
      !fuelDraft.invoiceNumber.trim() ||
      total <= 0
    )
      return setMessage(
        "Informe data, placa, nota/cupom fiscal e valor do abastecimento.",
      );
    setBusy(true);
    setMessage("");
    try {
      await addDoc(collection(db, "fuelEntries"), {
        tenantId,
        ...fuelDraft,
        vehiclePlate: fuelDraft.vehiclePlate.toUpperCase().trim(),
        liters: numberValue(fuelDraft.liters),
        valuePerLiter: numberValue(fuelDraft.valuePerLiter),
        totalValue: total,
        phase: fuelDraft.phase,
        createdAt: serverTimestamp(),
        createdBy: profile.id,
        createdByName: profile.name,
      });
      setFuelOpen(false);
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível salvar o abastecimento.");
    } finally {
      setBusy(false);
    }
  }

  async function saveVehicle() {
    if (
      !vehicleDraft.plate.trim() ||
      !vehicleDraft.model.trim() ||
      !vehicleDraft.owner.trim()
    )
      return setMessage("Informe placa, modelo e proprietário do veículo.");
    if (vehicleDateInvalid)
      return setMessage("Informe datas válidas e um fim igual ou posterior ao início.");
    setBusy(true);
    setMessage("");
    try {
      await addDoc(collection(db, "campaignVehicles"), {
        tenantId,
        ...vehicleDraft,
        plate: vehicleDraft.plate.toUpperCase().trim(),
        rentalValue: numberValue(vehicleDraft.rentalValue),
        active: true,
        createdAt: serverTimestamp(),
      });
      setVehicleOpen(false);
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível salvar o veículo.");
    } finally {
      setBusy(false);
    }
  }

  async function exportAccountantWorkbook() {
    setBusy(true);
    setMessage("");
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      fillAccountantWorkbook(workbook, expenses, fuelEntries, new Date().getFullYear());
      const buffer = await workbook.xlsx.writeBuffer();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      link.download = `exportacao_lancamentos_${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
      setMessage("Planilha gerada para conferência contábil. Previsões, envelopes e cancelamentos não são exportados. Datas de emissão ausentes devem ser conferidas nos documentos.");
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível gerar a planilha do contador.");
    } finally {
      setBusy(false);
    }
  }

  async function seedContractors() {
    if (!isUlissisCampaign || contractors.length) return;
    setBusy(true);
    setMessage("");
    try {
      await Promise.all(initialFinanceContractors.map((item) =>
        setDoc(doc(db, "financeContractors", `${tenantId}--${item.normalizedName.replace(/\s+/g, "-")}`), {
          ...item,
          tenantId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true }),
      ));
      setMessage("Base conferida importada: 58 cabos eleitorais e 7 coordenadores.");
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível importar os contratados.");
    } finally {
      setBusy(false);
    }
  }

  async function reconcileAccountantExport() {
    setBusy(true);
    setMessage("");
    try {
      const batch = writeBatch(db);
      const activeAccountantExpenses = accountantExpenses.filter(
        (item) => !revokedAccountantCaboIds.has(item.accountingIdentifier),
      );
      const revokedAccountantCabos = accountantExpenses.filter(
        (item) => revokedAccountantCaboIds.has(item.accountingIdentifier),
      );

      // Revoga as despesas reativadas indevidamente e as três provisões
      // administrativas indicadas em 29/09/2026. O histórico é preservado.
      expenses.forEach((expense) => {
        const revokeByAccountingId = Boolean(expense.accountingIdentifier) &&
          revokedAccountantCaboIds.has(expense.accountingIdentifier!);
        const revokeManualItem =
          expense.description.startsWith("Cabos eleitorais restantes (") ||
          expense.description === "Sistema Trinca" ||
          (expense.description === "Cabo eleitoral — Sarah Stefane" &&
            Math.abs(Number(expense.totalValue || 0) - 750) < 0.01);
        if (!revokeByAccountingId && !revokeManualItem) return;
        batch.set(doc(db, "campaignExpenses", expense.id), {
          status: "canceled",
          phase1Paid: false,
          phase2Paid: false,
          notes: `${expense.notes || ""}\nRevogado conforme decisão administrativa em 29/09/2026. Não recriar na conciliação.`.trim(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });

      contractors.forEach((contractor) => {
        const revokedMatch = revokedAccountantCabos.some((item) =>
          contractor.role === "Cabo Eleitoral" &&
          financeNamesMatch(contractor.name, item.name) &&
          (!identifierDigits(contractor.cpfCnpj) ||
            identifierDigits(contractor.cpfCnpj) === identifierDigits(item.cpfCnpj)),
        );
        if (!revokedMatch) return;
        batch.set(doc(db, "financeContractors", contractor.id), {
          active: false,
          contractStatus: "Revogado",
          notes: `${contractor.notes || ""}\nRevogado em 29/09/2026; não reativar pela exportação do contador.`.trim(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });
      const corruptedRosterIds = new Set<string>();
      initialFinanceContractors.forEach((rosterItem) => {
        const rosterId = rosterItem.normalizedName.replace(/\s+/g, "-");
        const current = contractors.find((item) => item.id === rosterId);
        const currentCpf = identifierDigits(current?.cpfCnpj);
        const cpfConfirmedForCurrent = Boolean(currentCpf) && activeAccountantExpenses.some((item) =>
          identifierDigits(item.cpfCnpj) === currentCpf && financeNamesMatch(item.name, rosterItem.name)
        );
        const conflictingCpf = !cpfConfirmedForCurrent && Boolean(currentCpf) && contractors.some((item) =>
          item.id !== rosterId &&
          identifierDigits(item.cpfCnpj) === currentCpf &&
          !financeNamesMatch(item.name, rosterItem.name),
        );
        const sameRosterName = Boolean(current) && financeNamesMatch(current!.name, rosterItem.name);
        if (!current || (sameRosterName && !conflictingCpf)) return;
        corruptedRosterIds.add(rosterId);
        batch.set(doc(db, "financeContractors", rosterId), {
          ...rosterItem,
          cpfCnpj: rosterItem.cpfCnpj || "",
          contractId: sameRosterName ? current.contractId || null : null,
          contractStatus: sameRosterName ? current.contractStatus || "Base inicial" : "Base inicial",
          expenseId: sameRosterName ? current.expenseId || null : null,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });
      const groupedContractors = new Map<string, typeof activeAccountantExpenses>();
      activeAccountantExpenses.filter((item) => Boolean(item.name)).forEach((item) => {
        const key = identifierDigits(item.cpfCnpj) || normalizeFinanceName(item.name);
        groupedContractors.set(key, [...(groupedContractors.get(key) || []), item]);
      });

      const matchedRosterIds = new Set<string>();
      groupedContractors.forEach((items, key) => {
        const first = items[0];
        const rosterId = initialFinanceContractors
          .find((item) => item.role === first.role && financeNamesMatch(item.name, first.name))
          ?.normalizedName.replace(/\s+/g, "-");
        const existing = contractors.find((item) => item.id === rosterId) || contractors.find((item) => {
          if (corruptedRosterIds.has(item.id)) return false;
          const sameCpf = identifierDigits(item.cpfCnpj) && identifierDigits(item.cpfCnpj) === key;
          const sameName = financeNamesMatch(item.name, first.name);
          return sameName || (sameCpf && sameName);
        });
        const contractorId = existing?.id || `accountant-${key}`;
        contractors
          .filter((item) =>
            item.id !== contractorId &&
            item.id.startsWith("accountant-") &&
            item.role === first.role &&
            financeNamesMatch(item.name, first.name),
          )
          .forEach((duplicate) => batch.delete(doc(db, "financeContractors", duplicate.id)));
        const totalValue = items.reduce((sum, item) => sum + item.totalValue, 0);
        const paidValue = items.reduce((sum, item) => sum + item.paidValue, 0);
        const role = first.role;
        if (existing?.source === "spreadsheet_2026") matchedRosterIds.add(existing.id);
        const splitFirst = ["Cabo Eleitoral", "Coordenador"].includes(role)
          ? totalValue / 2
          : paidValue;
        batch.set(doc(db, "financeContractors", contractorId), {
          active: true,
          normalizedName: normalizeFinanceName(first.name),
          name: first.name,
          partyType: first.partyType,
          cpfCnpj: first.cpfCnpj,
          role,
          firstValue: splitFirst,
          firstPaid: splitFirst > 0 && paidValue + 0.001 >= splitFirst,
          secondValue: Math.max(0, totalValue - splitFirst),
          secondPaid: totalValue - splitFirst > 0 && paidValue + 0.001 >= totalValue,
          totalValue,
          contractStatus: existing?.contractStatus || "Importado do contador",
          contractId: existing?.contractId && financeNamesMatch(existing.name, first.name)
            ? existing.contractId
            : null,
          source: existing?.source || "accountant_export",
          notes: `Conferido pela exportação de lançamentos. Identificadores: ${items.map((item) => item.accountingIdentifier).join(", ")}.`,
          createdAt: existing?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });

      let replacedCaboValue = 0;
      let replacedCoordinatorValue = 0;
      let replacedCabos = 0;
      let replacedCoordinators = 0;

      activeAccountantExpenses.forEach((item) => {
        const cpf = identifierDigits(item.cpfCnpj);
        const rosterMatch = contractors.find((contractor) =>
          !corruptedRosterIds.has(contractor.id) &&
          contractor.source === "spreadsheet_2026" &&
          contractor.role === item.role &&
          financeNamesMatch(contractor.name, item.name) &&
          (!identifierDigits(contractor.cpfCnpj) || !cpf || identifierDigits(contractor.cpfCnpj) === cpf),
        );
        if (rosterMatch && matchedRosterIds.has(rosterMatch.id)) {
          if (item.role === "Cabo Eleitoral") {
            replacedCaboValue += item.totalValue;
            replacedCabos += 1;
          } else if (item.role === "Coordenador") {
            replacedCoordinatorValue += item.totalValue;
            replacedCoordinators += 1;
          }
        }

        if (item.role === "Combustível") {
          const existingFuel = fuelEntries.find((fuel) =>
            fuel.invoiceNumber === item.documentNumber ||
            (item.documentNumber === "2538" && Math.abs(Number(fuel.totalValue) - item.totalValue) < 0.01),
          );
          batch.set(doc(db, "fuelEntries", existingFuel?.id || `accountant-${item.accountingIdentifier}`), {
            date: item.contractDate,
            vehiclePlate: existingFuel?.vehiclePlate || "NÃO INFORMADA",
            vehicleLink: existingFuel?.vehicleLink || "Outro",
            contractLinked: existingFuel?.contractLinked || "Outro",
            driver: existingFuel?.driver || "",
            stationName: item.name,
            stationCnpj: item.cpfCnpj,
            invoiceNumber: item.documentNumber,
            liters: existingFuel?.liters || 0,
            valuePerLiter: existingFuel?.valuePerLiter || 0,
            totalValue: item.totalValue,
            paymentMethod: existingFuel?.paymentMethod || "PIX",
            phase: existingFuel?.phase || "1",
            receiptUrl: existingFuel?.receiptUrl || "",
            notes: `Importado da exportação do contador. Identificador ${item.accountingIdentifier}.`,
            accountingIdentifier: item.accountingIdentifier,
            createdAt: existingFuel?.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: profile.id,
            createdByName: profile.name,
          }, { merge: true });
          return;
        }

        const matchingExpenses = expenses.filter((expense) => {
          if (expense.accountingIdentifier === item.accountingIdentifier) return true;
          if (expense.invoiceNumber === item.documentNumber && item.documentNumber) return true;
          const sameCpf = cpf && identifierDigits(expense.cpfCnpj) === cpf;
          if (sameCpf && Math.abs(Number(expense.totalValue) - item.totalValue) < 0.01) return true;
          if (item.accountingIdentifier === "790749") return expense.description.includes("prestador de sistema");
          if (item.accountingIdentifier === "809702") return expense.description.includes("Locação de veículos — provisão");
          if (item.accountingIdentifier === "802353") return expense.description.includes("Impulsionamento Meta");
          return false;
        });
        // Registros da plataforma de contratos são apenas vínculos. A despesa
        // contábil precisa de um registro próprio para não ser cancelada junto
        // com o vínculo quando a duplicidade é eliminada abaixo.
        const existingExpense =
          matchingExpenses.find((expense) => expense.status !== "canceled" && !expense.id.startsWith("contract-")) ||
          matchingExpenses.find((expense) => !expense.id.startsWith("contract-"));
        const expenseId = existingExpense?.id || `accountant-${item.accountingIdentifier}`;
        const isPersonnel = ["Cabo Eleitoral", "Coordenador"].includes(item.role);
        const reconciledTotal = item.totalValue;
        const defaultFirst = isPersonnel ? reconciledTotal / 2 : item.paidValue;
        const existingSplitMatches = Boolean(existingExpense) &&
          Math.abs(Number(existingExpense?.phase1Value || 0) + Number(existingExpense?.phase2Value || 0) - reconciledTotal) < 0.01;
        const phase1Value = existingSplitMatches ? Number(existingExpense?.phase1Value || 0) : defaultFirst;
        const phase2Value = existingSplitMatches
          ? Number(existingExpense?.phase2Value || 0)
          : Math.max(0, reconciledTotal - defaultFirst);
        const phase1Paid = phase1Value > 0 && item.paidValue + 0.001 >= phase1Value;
        const phase2Paid = phase2Value > 0 && item.paidValue + 0.001 >= phase1Value + phase2Value;
        const contractor = contractors.find((candidate) => {
          if (corruptedRosterIds.has(candidate.id)) return false;
          const sameName = financeNamesMatch(candidate.name, item.name);
          const sameCpf = identifierDigits(candidate.cpfCnpj) && identifierDigits(candidate.cpfCnpj) === cpf;
          return sameName || (sameCpf && sameName);
        });
        const descriptions: Record<string, string> = {
          "Cabo Eleitoral": `Cabo eleitoral — ${item.name}`,
          Coordenador: `Coordenador — ${item.name}`,
          Locação: `Locação de veículo com motorista — ${item.name}`,
          Outro: existingExpense?.description || `Serviço contratado — ${item.name}`,
          "Prestador PJ": existingExpense?.description || `Prestador PJ — ${item.name}`,
        };
        batch.set(doc(db, "campaignExpenses", expenseId), {
          description: item.description || descriptions[item.role] || existingExpense?.description || item.name,
          category: item.category || existingExpense?.category || "Outras despesas",
          partyType: item.partyType,
          supplier: item.name || "Banco do Brasil",
          cpfCnpj: item.cpfCnpj,
          quantity: 1,
          unitValue: reconciledTotal,
          totalValue: reconciledTotal,
          vehicleRentalValue: item.role === "Locação" ? reconciledTotal : 0,
          phase1Value,
          phase2Value,
          phase1Paid,
          phase2Paid,
          contractedPeopleCount: isPersonnel ? 1 : 0,
          status: item.paidValue >= reconciledTotal ? "paid" : "committed",
          paymentMethod: existingExpense?.paymentMethod || "PIX",
          paymentDate: item.paymentDate || "",
          invoiceNumber: item.documentNumber,
          bankDocument: item.bankDocument || "",
          notes: `Conferido pela exportação de lançamentos de 29/09/2026. Identificador ${item.accountingIdentifier}.`,
          source: "accountant_export",
          accountingIdentifier: item.accountingIdentifier,
          contractorId: contractor?.id || (item.name
            ? `accountant-${cpf || normalizeFinanceName(item.name).replace(/\s+/g, "-")}`
            : null),
          createdAt: existingExpense?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: existingExpense?.createdBy || profile.id,
          createdByName: existingExpense?.createdByName || profile.name,
        }, { merge: true });
      });

      const representedCabos = new Map<string, number>();
      const representedCoordinators = new Map<string, number>();
      const rememberRosterCost = (name: string, role: string, value: number, contractorId = "") => {
        const roster = initialFinanceContractors.find((candidate) =>
          candidate.role === role && (
            financeNamesMatch(candidate.name, name) ||
            candidate.normalizedName.replace(/\s+/g, "-") === contractorId
          ),
        );
        if (!roster) return;
        const target = role === "Cabo Eleitoral" ? representedCabos : representedCoordinators;
        target.set(roster.normalizedName, Math.max(target.get(roster.normalizedName) || 0, value));
      };
      activeAccountantExpenses
        .filter((item) => ["Cabo Eleitoral", "Coordenador"].includes(item.role))
        .forEach((item) => rememberRosterCost(item.name, item.role, item.totalValue));

      expenses
        .filter((item) => item.source === "contract_platform" && item.status !== "canceled")
        .forEach((contractExpense) => {
          const duplicateFromAccountant = activeAccountantExpenses.some((accountant) => {
            const sameCpf = identifierDigits(contractExpense.cpfCnpj) &&
              identifierDigits(contractExpense.cpfCnpj) === identifierDigits(accountant.cpfCnpj);
            const sameName = financeNamesMatch(
              contractExpense.supplier || contractExpense.description,
              accountant.name,
            );
            return sameName || (sameCpf && sameName);
          });
          if (duplicateFromAccountant) {
            batch.set(doc(db, "campaignExpenses", contractExpense.id), {
              status: "canceled",
              notes: `${contractExpense.notes || ""}\nCusto já representado pela exportação do contador; mantido apenas como vínculo do contrato.`.trim(),
              updatedAt: serverTimestamp(),
            }, { merge: true });
            return;
          }
          const role = contractExpense.description.startsWith("Coordenador")
            ? "Coordenador"
            : contractExpense.description.startsWith("Cabo Eleitoral")
              ? "Cabo Eleitoral"
              : "";
          if (role) rememberRosterCost(
            contractExpense.supplier || contractExpense.description.replace(/^.+? — /, ""),
            role,
            Number(contractExpense.totalValue || 0),
            contractExpense.contractorId || "",
          );
        });

      const expensesByAccountingId = new Map<string, CampaignExpense[]>();
      expenses
        .filter((item) => item.status !== "canceled" && Boolean(item.accountingIdentifier))
        .forEach((item) => expensesByAccountingId.set(
          item.accountingIdentifier!,
          [...(expensesByAccountingId.get(item.accountingIdentifier!) || []), item],
        ));
      expensesByAccountingId.forEach((items) => {
        if (items.length < 2) return;
        const keep = items.find((item) => !item.id.startsWith("contract-")) || items[0];
        items.filter((item) => item.id !== keep.id).forEach((item) => {
          batch.set(doc(db, "campaignExpenses", item.id), {
            status: "canceled",
            notes: `${item.notes || ""}\nLançamento repetido entre bases; custo contabilizado no registro ${keep.id}.`.trim(),
            updatedAt: serverTimestamp(),
          }, { merge: true });
        });
      });

      replacedCaboValue = [...representedCabos.values()].reduce((sum, value) => sum + value, 0);
      replacedCoordinatorValue = [...representedCoordinators.values()].reduce((sum, value) => sum + value, 0);
      replacedCabos = representedCabos.size;
      replacedCoordinators = representedCoordinators.size;

      const caboEnvelope = expenses.find((item) =>
        item.description.startsWith("Cabos eleitorais (") || item.description.startsWith("Cabos eleitorais restantes ("),
      );
      if (caboEnvelope) {
        batch.set(doc(db, "campaignExpenses", caboEnvelope.id), {
          description: "Cabos eleitorais restantes — provisão revogada",
          quantity: 0,
          unitValue: 0,
          totalValue: 0,
          phase1Value: 0,
          phase2Value: 0,
          phase1Paid: false,
          phase2Paid: false,
          contractedPeopleCount: 0,
          status: "canceled",
          notes: `${caboEnvelope.notes || ""}\nProvisão de R$ 19.500,00 revogada em 29/09/2026.`.trim(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }
      const coordinatorEnvelope = expenses.find((item) =>
        item.description.startsWith("Coordenadores (") || item.description.startsWith("Coordenadores restantes ("),
      );
      if (coordinatorEnvelope) {
        const totalValue = Math.max(0, 31100 - replacedCoordinatorValue);
        batch.set(doc(db, "campaignExpenses", coordinatorEnvelope.id), {
          description: `Coordenadores restantes (${Math.max(0, 7 - replacedCoordinators)}) — provisão`,
          quantity: Math.max(0, 7 - replacedCoordinators),
          unitValue: Math.max(0, 7 - replacedCoordinators) ? totalValue / Math.max(1, 7 - replacedCoordinators) : 0,
          totalValue,
          phase1Value: totalValue / 2,
          phase2Value: totalValue / 2,
          contractedPeopleCount: Math.max(0, 7 - replacedCoordinators),
          status: totalValue > 0 ? "planned" : "canceled",
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      await batch.commit();
      setMessage("Conciliação concluída. Os 21 cabos confirmados na lista oficial foram reativados. Camucé André permanece revogado; a provisão de R$ 19.500, o Sistema Trinca e a duplicata da Sarah continuam fora dos compromissos ativos.");
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível conciliar a exportação do contador.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewDuplicate(item: FinanceDuplicateReview, approveDuplicate: boolean) {
    setBusy(true);
    setMessage("");
    try {
      await httpsCallable(functions, "registerPublic")({
        action: "reviewFinanceDuplicate",
        reviewId: item.id,
        decision: approveDuplicate ? "create_separate" : "same_person",
      });
      setMessage(approveDuplicate ? "Duplicação aprovada e novo contratado criado." : "Registro vinculado à pessoa já existente.");
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível concluir a conferência.");
    } finally {
      setBusy(false);
    }
  }

  const alerts = [
    {
      label: "1ª fase",
      over: totals.phase1 > config.phase1Budget,
      detail: `${money(totals.phase1)} de ${money(config.phase1Budget)}`,
    },
    {
      label: "2ª fase",
      over: totals.phase2 > config.phase2Budget,
      detail: `${money(totals.phase2)} de ${money(config.phase2Budget)}`,
    },
    {
      label: "Contratações",
      over: totals.people > config.personnelLimit,
      detail: `${totals.people} de ${config.personnelLimit} pessoas`,
    },
    {
      label: "Locação de veículos",
      over: totals.vehicleRental > rentalLimit,
      detail: `${money(totals.vehicleRental)} de ${money(rentalLimit)}`,
    },
    {
      label: "Combustível",
      over: fuelTotal > config.fuelLimit,
      detail: `${money(fuelTotal)} de ${money(config.fuelLimit)}`,
    },
  ];

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Prestação de contas e orçamento</p>
          <h1 className="mt-2 text-3xl font-black">Controle de gastos</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            Um único lançamento atualiza automaticamente fases, saldos, limites
            de pessoal, locação de veículos e combustível.
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-emerald-600">
            <CheckCircle2 className="size-4" />
            Resumo conferido e atualizado às{" "}
            {lastSync.toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={reconcileAccountantExport}
            disabled={busy}
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
            Atualizar com contador
          </Button>
          <Button
            variant="outline"
            onClick={exportAccountantWorkbook}
            disabled={busy || (!expenses.length && !contractors.length)}
          >
            <Download />
            Exportar para o contador
          </Button>
          <Button variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 />
            Limites
          </Button>
          <Button onClick={() => openExpense()}>
            <Plus />
            Nova despesa
          </Button>
        </div>
      </div>
      {message && (
        <div className="mt-5 rounded-xl border bg-card p-3 text-sm">
          {message}
        </div>
      )}
      {isUlissisCampaign && !expenses.length && (
        <div className="mt-6 rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <h2 className="font-black">Trazer os dados atuais</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Importa uma única vez os valores, fases e observações do arquivo
            Controle_Custos_Campanha_2026.
          </p>
          <Button className="mt-4" onClick={seedWorkbook} disabled={busy}>
            {busy && <LoaderCircle className="animate-spin" />}Importar planilha
            inicial
          </Button>
        </div>
      )}
      <section className="mt-6 rounded-2xl border bg-card p-4">
        <h2 className="font-bold">Categorias de despesas</h2>
        <p className="mt-1 text-sm text-muted-foreground">Cadastre categorias desta campanha para organizar o Financeiro e filtrar os pagamentos.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input aria-label="Nova categoria" placeholder="Ex.: Cabos eleitorais" className="max-w-sm" maxLength={80} value={newCategory} onChange={event => setNewCategory(event.target.value)} />
          <Button variant="outline" disabled={busy || !newCategory.trim()} onClick={() => void saveCategory()}><Plus /> Cadastrar categoria</Button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{categories.join(" · ")}</p>
      </section>
      <div className="finance-section-tabs mt-7 flex gap-2 overflow-x-auto pb-1">
        {[
          ["overview", "Visão geral", Gauge],
          ["forecast", "Previsão de custos", Calculator],
          ["expenses", "Despesas", WalletCards],
          ["contractors", "Contratados", UsersRound],
          ["fuel", "Combustível", Fuel],
          ["vehicles", "Veículos", Car],
          ["pix", "Pagamentos", FlaskConical],
        ].map(([value, label, Icon]: any) => (
          <button
            type="button"
            key={value}
            aria-pressed={tab === value}
            onClick={() => { setTab(value); onTabChange?.(value); }}
            className={`mandate-action flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${tab === value ? "bg-primary text-primary-foreground" : "border bg-card"}`}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>
      {tab === "pix" && <BbPixSandboxView key={tenantId} tenantId={tenantId} expenses={expenses} />}
      {tab === "overview" && (
        <div className="mt-6 space-y-6">
          {duplicateReviews.length > 0 && (
            <section className="mandate-source-warning rounded-2xl border border-amber-400/60 bg-amber-50 p-5 text-amber-950">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5" />
                <div>
                  <h2 className="font-black">Possíveis nomes duplicados para conferir</h2>
                  <p className="mt-1 text-sm">Nenhum nome parecido é juntado automaticamente. Aprove como uma pessoa diferente ou informe que é a mesma pessoa.</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {duplicateReviews.map((item) => (
                  <article key={item.id} className="mandate-surface rounded-xl border border-amber-300 bg-white p-4">
                    <p className="font-bold">Novo contrato: {item.incomingName}</p>
                    <p className="text-sm">Já existe: {item.possibleName} · semelhança de {Math.round(item.similarity * 100)}%</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => reviewDuplicate(item, true)} disabled={busy}>São pessoas diferentes</Button>
                      <Button size="sm" variant="outline" onClick={() => reviewDuplicate(item, false)} disabled={busy}>É a mesma pessoa</Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <article className="rounded-2xl border bg-card p-5">
              <Banknote className="size-5 text-primary" />
              <p className="mt-4 text-sm text-muted-foreground">Recursos</p>
              <p className="mt-1 text-2xl font-black">{money(budgetTotal)}</p>
            </article>
            <article className="rounded-2xl border bg-card p-5 sm:col-span-2 xl:col-span-3">
              <div className="flex items-center gap-2">
                <WalletCards className="size-5 text-primary" />
                <p className="text-sm font-bold">Totais da campanha</p>
              </div>
              <div className="mt-4 grid grid-cols-3 divide-x">
                <div className="pr-3">
                  <p className="text-xs text-muted-foreground">Pago</p>
                  <p className="mt-1 text-lg font-black">{money(totals.paid)}</p>
                </div>
                <div className="px-3">
                  <p className="text-xs font-bold text-amber-600">Previsão</p>
                  <p className="mt-1 text-lg font-black text-amber-600">{money(campaignForecastTotal)}</p>
                </div>
                <div className="pl-3">
                  <p className="text-xs font-bold text-destructive">Previsão fora da campanha</p>
                  <p className="mt-1 text-lg font-black text-destructive">{money(outsideCampaignForecastTotal)}</p>
                </div>
              </div>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <Gauge className="size-5 text-primary" />
              <p className="mt-4 text-sm text-muted-foreground">Saldo da campanha após previsão</p>
              <p className="mt-1 text-2xl font-black">{money(budgetTotal - campaignTotalWithForecast)}</p>
            </article>
          </section>
          <section className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <article className="rounded-2xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-black">Orçamento por fase</h2>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-primary" />
                    Sem previsão
                  </span>
                  <span className="flex items-center gap-1.5 font-bold text-amber-600">
                    <span className="size-2 rounded-full bg-amber-500" />
                    Previsão
                  </span>
                  <span className="flex items-center gap-1.5 font-bold text-destructive">
                    <span className="size-2 rounded-full bg-destructive" />
                    Fora da campanha
                  </span>
                </div>
              </div>
              <div className="mt-5 space-y-5">
                {[
                  [1, totals.phase1, config.phase1Budget, plannedByPhase.phase1, plannedByPhase.outsidePhase1],
                  [2, totals.phase2, config.phase2Budget, plannedByPhase.phase2, plannedByPhase.outsidePhase2],
                ].map(([phase, used, limit, predicted, outside]) => {
                  const actual = Math.max(0, Number(used) - Number(predicted) - Number(outside));
                  const actualPercent = Math.min(
                    100,
                    (actual / Number(limit)) * 100,
                  );
                  const forecastPercent = Math.min(
                    100 - actualPercent,
                    (Number(predicted) / Number(limit)) * 100,
                  );
                  const outsidePercent = Math.min(
                    Math.max(0, 100 - actualPercent - forecastPercent),
                    (Number(outside) / Number(limit)) * 100,
                  );
                  const campaignUsed = Number(used) - Number(outside);
                  return (
                    <div key={phase}>
                      <div className="flex justify-between gap-4 text-sm">
                        <b>{phase}ª fase</b>
                        <span>
                          {money(campaignUsed)} de {money(Number(limit))}
                        </span>
                      </div>
                      <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${actualPercent}%` }}
                        />
                        {forecastPercent > 0 && (
                          <div
                            className="h-full bg-amber-500"
                            style={{ width: `${forecastPercent}%` }}
                            title={`Previsão: ${money(Number(predicted))}`}
                          />
                        )}
                        {outsidePercent > 0 && (
                          <div
                            className="h-full bg-destructive"
                            style={{ width: `${outsidePercent}%` }}
                            title={`Previsão fora da campanha: ${money(Number(outside))}`}
                          />
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs">
                        <p className="text-muted-foreground">
                          Saldo: {money(Number(limit) - campaignUsed)}
                        </p>
                        {Number(predicted) > 0 && (
                          <p className="font-bold text-amber-600">
                            Previsão: {money(Number(predicted))}
                          </p>
                        )}
                        {Number(outside) > 0 && (
                          <p className="font-bold text-destructive">
                            Fora da campanha: {money(Number(outside))}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <h2 className="font-black">Conferências automáticas</h2>
              <div className="mt-4 space-y-3">
                {alerts.map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-start gap-3 rounded-xl border p-3 ${item.over ? "border-destructive/50 bg-destructive/5" : "border-emerald-500/25 bg-emerald-500/5"}`}
                  >
                    {item.over ? (
                      <AlertTriangle className="mt-0.5 size-4 text-destructive" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 size-4 text-emerald-600" />
                    )}
                    <div>
                      <p className="text-sm font-bold">{item.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>
          <section className="grid gap-4 sm:grid-cols-3">
            <article className="rounded-2xl border bg-card p-5">
              <UsersRound className="text-primary" />
              <p className="mt-3 text-sm text-muted-foreground">
                Pessoas contratadas
              </p>
              <p className="text-2xl font-black">{totals.people}</p>
              <p className="text-xs text-muted-foreground">
                Margem: {config.personnelLimit - totals.people}
              </p>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <Car className="text-primary" />
              <p className="mt-3 text-sm text-muted-foreground">
                Locação de veículos
              </p>
              <p className="text-2xl font-black">
                {money(totals.vehicleRental)}
              </p>
              <p className="text-xs text-muted-foreground">
                Teto atual de {config.vehicleRentalPercentLimit}%:{" "}
                {money(rentalLimit)}
              </p>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <Fuel className="text-primary" />
              <p className="mt-3 text-sm text-muted-foreground">Combustível</p>
              <p className="text-2xl font-black">{money(fuelTotal)}</p>
              <p className="text-xs text-muted-foreground">
                Saldo: {money(config.fuelLimit - fuelTotal)}
              </p>
            </article>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="font-black">Próximos pagamentos</h2>
            <div className="mt-4 space-y-2">
              {upcoming.map((item) => {
                const overdue =
                  String(item.dueDate) < new Date().toISOString().slice(0, 10);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex-1">
                      <p className="text-sm font-bold">{item.description}</p>
                      <p
                        className={`text-xs ${overdue ? "font-bold text-destructive" : "text-muted-foreground"}`}
                      >
                        {overdue ? "Vencido em" : "Vence em"}{" "}
                        {new Date(
                          `${item.dueDate}T12:00:00`,
                        ).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                    <b>
                      {money(
                        !item.phase1Paid && Number(item.phase1Value || 0) > 0
                          ? Number(item.phase1Value || 0)
                          : !item.phase2Paid
                            ? Number(item.phase2Value || 0)
                            : 0,
                      )}
                    </b>
                  </div>
                );
              })}
              {!upcoming.length && (
                <p className="text-sm text-muted-foreground">
                  Nenhum vencimento pendente informado.
                </p>
              )}
            </div>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="font-black">Organização por categoria</h2>
            <div className="mt-4 space-y-4">
              {categorySummary.map(([category, value]) => (
                <div key={category}>
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="font-semibold">{category}</span>
                    <b>{money(value)}</b>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${totals.total ? Math.max(2, (value / totals.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {tab === "forecast" && (
        <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_1.1fr]">
          <section className="mandate-surface rounded-2xl border border-primary/25 bg-primary/5 p-5 xl:col-span-2">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">Previsões cadastradas</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Parcelas ainda não pagas, separando o que sai dos recursos da campanha do que será pago por fora.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Previsão: {money(campaignForecastTotal)}</Badge>
                <Badge variant="destructive">Fora da campanha: {money(outsideCampaignForecastTotal)}</Badge>
                <Button onClick={() => openExpense(undefined, "planned")}><Plus /> Cadastrar previsão</Button>
              </div>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {([
                ["Previsão", campaignPlannedExpenses, "border-amber-400/60 bg-amber-50/40", "text-amber-700"],
                ["Previsão fora da campanha", outsideCampaignExpenses, "border-destructive/50 bg-destructive/5", "text-destructive"],
              ] as const).map(([title, items, panelClass, titleClass]) => (
                <div key={title} className={`mandate-forecast-panel rounded-2xl border p-4 ${panelClass}`}>
                  <h3 className={`font-black ${titleClass}`}>{title}</h3>
                  <div className="mt-3 space-y-3">
                    {items.map((item) => (
                      <article key={item.id} className="mandate-forecast-item rounded-xl border bg-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-black">{item.supplier || item.description}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {item.category} · {item.source === "contract_platform" ? "contrato aguardando assinatura" : "despesa prevista"}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              {!item.phase1Paid && Number(item.phase1Value || 0) > 0 && (
                                <span>1ª fase: <b className="text-foreground">{money(item.phase1Value)}</b></span>
                              )}
                              {!item.phase2Paid && Number(item.phase2Value || 0) > 0 && (
                                <span>2ª fase: <b className="text-foreground">{money(item.phase2Value)}</b></span>
                              )}
                            </div>
                          </div>
                          <b className={`whitespace-nowrap ${titleClass}`}>{money(phaseForecastAmount(item))}</b>
                        </div>
                      </article>
                    ))}
                    {!items.length && (
                      <p className="mandate-forecast-empty rounded-xl border border-dashed bg-card/60 p-4 text-sm text-muted-foreground">Nenhuma despesa nesta categoria.</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="text-xl font-black">Simular antes de contratar</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Nada aqui altera os lançamentos. Use para saber se uma nova ideia
              cabe no orçamento.
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Pessoas adicionais">
                <Input
                  type="number"
                  min="0"
                  value={forecast.people}
                  onChange={(e) =>
                    setForecast({ ...forecast, people: e.target.value })
                  }
                />
              </Field>
              <Field label="Custo por pessoa">
                <MoneyInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={forecast.costPerPerson}
                  onChange={(e) =>
                    setForecast({ ...forecast, costPerPerson: e.target.value })
                  }
                />
              </Field>
              <Field label="Material gráfico">
                <MoneyInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={forecast.material}
                  onChange={(e) =>
                    setForecast({ ...forecast, material: e.target.value })
                  }
                />
              </Field>
              <Field label="Serviços e impulsionamento">
                <MoneyInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={forecast.services}
                  onChange={(e) =>
                    setForecast({ ...forecast, services: e.target.value })
                  }
                />
              </Field>
              <Field label="Nova locação de veículos">
                <MoneyInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={forecast.vehicleRental}
                  onChange={(e) =>
                    setForecast({ ...forecast, vehicleRental: e.target.value })
                  }
                />
              </Field>
              <Field label="Combustível previsto">
                <MoneyInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={forecast.fuel}
                  onChange={(e) =>
                    setForecast({ ...forecast, fuel: e.target.value })
                  }
                />
              </Field>
              <Field label="Distribuição do novo custo" wide>
                <Select
                  value={forecast.allocation}
                  onValueChange={(v) =>
                    setForecast({ ...forecast, allocation: v || "50" })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">100% na 1ª fase</SelectItem>
                    <SelectItem value="2">100% na 2ª fase</SelectItem>
                    <SelectItem value="50">50% em cada fase</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Novo custo simulado
                </p>
                <p className="text-3xl font-black">
                  {money(forecastResult.added)}
                </p>
              </div>
              <Badge
                variant={forecastResult.balance < 0 ? "destructive" : "outline"}
              >
                {forecastResult.balance < 0 ? "Não cabe" : "Cabe no orçamento"}
              </Badge>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                [
                  "Saldo geral",
                  money(forecastResult.balance),
                  forecastResult.balance >= 0,
                ],
                [
                  "1ª fase",
                  `${money(forecastResult.phase1)} / ${money(config.phase1Budget)}`,
                  forecastResult.phase1 <= config.phase1Budget,
                ],
                [
                  "2ª fase",
                  `${money(forecastResult.phase2)} / ${money(config.phase2Budget)}`,
                  forecastResult.phase2 <= config.phase2Budget,
                ],
                [
                  "Pessoas",
                  `${forecastResult.people} / ${config.personnelLimit}`,
                  forecastResult.people <= config.personnelLimit,
                ],
                [
                  "Locação",
                  `${money(forecastResult.vehicleRental)} / ${money(forecastResult.vehicleRentalLimit)}`,
                  forecastResult.vehicleRental <=
                    forecastResult.vehicleRentalLimit,
                ],
                [
                  "Combustível",
                  `${money(forecastResult.fuel)} / ${money(config.fuelLimit)}`,
                  forecastResult.fuel <= config.fuelLimit,
                ],
              ].map(([label, detail, ok]: any) => (
                <div
                  key={label}
                  className={`rounded-xl border p-3 ${ok ? "border-emerald-500/25 bg-emerald-500/5" : "border-destructive/40 bg-destructive/5"}`}
                >
                  <div className="flex items-center gap-2">
                    {ok ? (
                      <CheckCircle2 className="size-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="size-4 text-destructive" />
                    )}
                    <b className="text-sm">{label}</b>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 rounded-xl bg-muted p-3 text-sm">
              A simulação usa os lançamentos reais mais recentes. Ao mudar
              qualquer valor, todos os limites são recalculados na hora.
            </p>
          </section>
        </div>
      )}
      {tab === "expenses" && (
        <div className="mt-6">
          <div className="mandate-surface mb-4 grid gap-3 rounded-xl border p-4 sm:grid-cols-3">
            <label className="text-sm font-semibold">Período das despesas<select className="mandate-control block w-full rounded border bg-background p-2" value={periodMode} onChange={e=>setPeriodMode(e.target.value as typeof periodMode)}><option value="all">Todo o período</option><option value="month">Mês completo</option><option value="custom">Período personalizado</option></select></label>
            <label className="text-sm font-semibold">Filtrar pela data de<select className="mandate-control block w-full rounded border bg-background p-2" value={dateBasis} onChange={e=>setDateBasis(e.target.value as typeof dateBasis)}><option value="dueDate">Vencimento</option><option value="paymentDate">Pagamento</option></select></label>
            {periodMode==='month'&&<label className="text-sm font-semibold">Mês<Input type="month" value={periodMonth} onChange={e=>setPeriodMonth(e.target.value)}/></label>}
            {periodMode==='custom'&&<><label className="text-sm font-semibold">Data inicial<Input type="date" value={periodStart} onChange={e=>setPeriodStart(e.target.value)}/></label><label className="text-sm font-semibold">Data final<Input type="date" value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)}/></label></>}
            {periodInvalid?<p role="alert" className="text-sm text-destructive sm:col-span-3">Informe um período válido, com a data final igual ou posterior à inicial.</p>:period&&<p className="text-sm sm:col-span-3">De {period.start.split('-').reverse().join('/')} até {period.end.split('-').reverse().join('/')} — inclui os dois dias. Despesas sem a data escolhida não entram neste período.</p>}
            <p className="text-xs text-muted-foreground sm:col-span-3">Filtro da lista de despesas. A visão geral e os limites de orçamento continuam mostrando o total do cliente.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                aria-label="Buscar despesa, fornecedor ou categoria"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar despesa, fornecedor ou categoria"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v || "all")}
            >
              <SelectTrigger aria-label="Filtrar despesas por situação" className="sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                <SelectItem value="planned">Previstos</SelectItem>
                <SelectItem value="outside_campaign">Previsão fora da campanha</SelectItem>
                <SelectItem value="committed">Comprometidos</SelectItem>
                <SelectItem value="paid">Pagos</SelectItem>
                <SelectItem value="canceled">Cancelados</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="mt-4 text-sm font-semibold">{filtered.length} despesas exibidas · Total sem canceladas: {money(filtered.filter(i=>i.status!=='canceled').reduce((sum,i)=>sum+Number(i.totalValue||0),0))}</p>
          <div className="mt-4 space-y-3">
            {filtered.map((item) => (
              <article key={item.id} className="mandate-surface rounded-2xl border bg-card p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-black">{item.description}</h3>
                      <Badge variant={statusVariant(item.status) as any}>
                        {statusLabel(item.status)}
                      </Badge>
                      {isOutsideCampaignForecast(item) && (
                        <Badge variant="destructive">Previsão fora da campanha</Badge>
                      )}
                      <Badge variant="outline">{item.category}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {item.supplier || "Sem fornecedor informado"}
                      {item.invoiceNumber
                        ? ` · NF/Cupom ${item.invoiceNumber}`
                        : ""}
                      {item.bankDocument
                        ? ` · Doc. banco ${item.bankDocument}`
                        : ""}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      <span>
                        Total <b>{money(item.totalValue)}</b>
                      </span>
                      <span>
                        1ª fase <b>{money(item.phase1Value)}</b>{" "}
                        {item.phase1Paid ? "✓" : ""}
                      </span>
                      <span>
                        2ª fase <b>{money(item.phase2Value)}</b>{" "}
                        {item.phase2Paid ? "✓" : ""}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openExpense(item)}
                  >
                    <Pencil />
                    Editar
                  </Button>
                </div>
              </article>
            ))}
            {!filtered.length && (
              <p role="status" className="mandate-surface rounded-2xl border p-8 text-center text-sm text-muted-foreground">
                Nenhuma despesa encontrada.
              </p>
            )}
          </div>
        </div>
      )}
      {tab === "contractors" && (
        <div className="mt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-black">Pessoas contratadas</h2>
              <p className="text-sm text-muted-foreground">Base única conciliada com a planilha de custos e os contratos concluídos.</p>
            </div>
            {isUlissisCampaign && !contractors.length && (
              <Button onClick={seedContractors} disabled={busy}>
                {busy && <LoaderCircle className="animate-spin" />}
                Trazer os 65 nomes conferidos
              </Button>
            )}
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input className="pl-9" value={contractorSearch} onChange={(event) => setContractorSearch(event.target.value)} placeholder="Buscar contratado, CPF/CNPJ ou função" />
            </div>
            <Select value={contractorRole} onValueChange={(value) => setContractorRole(value || "all")}>
              <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as funções</SelectItem>
                <SelectItem value="Cabo Eleitoral">Cabos eleitorais</SelectItem>
                <SelectItem value="Coordenador">Coordenadores</SelectItem>
                <SelectItem value="Prestador PJ">Prestadores PJ</SelectItem>
                <SelectItem value="Locação">Locação</SelectItem>
                <SelectItem value="Combustível">Combustível</SelectItem>
                <SelectItem value="Outro">Outros</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="mt-4 overflow-hidden rounded-2xl border bg-card">
            <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(130px,.65fr)_minmax(120px,.5fr)] gap-3 border-b bg-muted/50 px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <span>Nome</span><span>Função</span><span className="text-right">Contrato</span>
            </div>
            {filteredContractors.map((item) => (
              <article key={item.id} className="grid grid-cols-[minmax(0,1.5fr)_minmax(130px,.65fr)_minmax(120px,.5fr)] gap-3 border-b px-4 py-3 text-sm last:border-0">
                <div className="min-w-0"><p className="truncate font-bold">{item.name}</p><p className="truncate text-xs text-muted-foreground">{item.cpfCnpj || (item.source === "spreadsheet_2026" ? "Nome vindo da planilha de custos" : item.source === "accountant_export" ? "Conferido na planilha do contador" : "Contrato concluído")}</p></div>
                <div><Badge variant="outline">{item.role}</Badge></div>
                <div className="text-right"><p className="font-bold">{money(item.totalValue || 0)}</p><p className="text-xs text-muted-foreground">{item.contractStatus || "Base inicial"}</p></div>
              </article>
            ))}
            {!filteredContractors.length && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum contratado encontrado.</p>}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{filteredContractors.length} de {contractors.length} contratados exibidos. Cabos aparecem primeiro e coordenadores logo depois, como solicitado.</p>
        </div>
      )}
      {tab === "fuel" && (
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-black">Abastecimentos</h2>
              <p className="text-sm text-muted-foreground">
                Nota ou cupom fiscal é obrigatório em todo lançamento.
              </p>
            </div>
            <Button
              onClick={() => {
                setMessage("");
                setFuelOpen(true);
              }}
            >
              <Plus />
              Novo abastecimento
            </Button>
          </div>
          <div className="mt-4 space-y-3">
            {fuelEntries.map((item) => (
              <article
                key={item.id}
                className="flex flex-col gap-2 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center"
              >
                <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Fuel />
                </div>
                <div className="flex-1">
                  <p className="font-black">
                    {item.vehiclePlate} ·{" "}
                    {item.stationName || "Posto não informado"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {item.date} · NF/Cupom {item.invoiceNumber || "não informado"}
                    {item.bankDocument ? ` · Doc. banco ${item.bankDocument}` : ""} · {item.phase}ª fase
                  </p>
                </div>
                <p className="text-lg font-black">{money(item.totalValue)}</p>
              </article>
            ))}
            {!fuelEntries.length && (
              <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
                Nenhum abastecimento lançado.
              </p>
            )}
          </div>
        </div>
      )}
      {tab === "vehicles" && (
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-black">Veículos vinculados</h2>
              <p className="text-sm text-muted-foreground">
                Somente veículos cadastrados devem aparecer no abastecimento.
              </p>
            </div>
            <Button
              onClick={() => {
                setMessage("");
                setVehicleDraft({ ...blankVehicleDraft });
                setVehicleOpen(true);
              }}
            >
              <Plus />
              Novo veículo
            </Button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {vehicles.map((item) => (
              <article key={item.id} className="rounded-2xl border bg-card p-5">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Car />
                  </span>
                  <div>
                    <h3 className="font-black">
                      {item.plate} · {item.model}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {item.link} · {item.owner}
                    </p>
                  </div>
                </div>
                {item.driver && (
                  <p className="mt-3 text-sm">
                    Responsável: <b>{item.driver}</b>
                  </p>
                )}
                {item.rentalValue ? (
                  <p className="mt-1 text-sm">
                    Locação: <b>{money(item.rentalValue)}</b>
                  </p>
                ) : null}
              </article>
            ))}
            {!vehicles.length && (
              <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground md:col-span-2">
                Nenhum veículo cadastrado.
              </p>
            )}
          </div>
        </div>
      )}

      <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Editar despesa" : draft.status === "planned" ? "Cadastrar previsão" : "Nova despesa"}
            </DialogTitle>
            <DialogDescription>
              {draft.status === "planned"
                ? "Esta previsão registra uma estimativa no planejamento. Salvar não registra pagamento nem envia uma remessa ao banco."
                : "Os saldos e limites são recalculados assim que você salvar."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Descrição *" wide>
              <Input
                aria-label="Descrição da previsão ou despesa"
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </Field>
            <Field label="Categoria">
              <Select
                value={draft.category}
                onValueChange={(v) =>
                  setDraft({ ...draft, category: v || "Outros" })
                }
              >
                <SelectTrigger aria-label="Categoria da despesa">
                  <SelectValue>{draft.category}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {categories.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Origem da previsão">
              <Select
                value={draft.forecastFunding}
                onValueChange={(v) =>
                  setDraft({
                    ...draft,
                    forecastFunding: (v || "campaign") as NonNullable<CampaignExpense["forecastFunding"]>,
                  })
                }
              >
                <SelectTrigger aria-label="Origem da previsão">
                  <SelectValue>{draft.forecastFunding === "outside_campaign" ? "Previsão fora da campanha" : "Previsão da campanha"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="campaign">Previsão da campanha</SelectItem>
                  <SelectItem value="outside_campaign">Previsão fora da campanha</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Tipo">
              <Select
                value={draft.partyType}
                onValueChange={(v) =>
                  setDraft({ ...draft, partyType: (v || "PF") as "PF" | "PJ" })
                }
              >
                <SelectTrigger aria-label="Tipo de fornecedor">
                  <SelectValue>{draft.partyType === "PJ" ? "Pessoa jurídica" : "Pessoa física"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PF">Pessoa física</SelectItem>
                  <SelectItem value="PJ">Pessoa jurídica</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Fornecedor/beneficiário">
              <Input
                aria-label="Fornecedor ou beneficiário"
                value={draft.supplier}
                onChange={(e) =>
                  setDraft({ ...draft, supplier: e.target.value })
                }
              />
            </Field>
            <Field label="CPF/CNPJ">
              <Input
                aria-label="CPF ou CNPJ"
                value={draft.cpfCnpj}
                onChange={(e) =>
                  setDraft({ ...draft, cpfCnpj: e.target.value })
                }
              />
            </Field>
            {(draft.status !== "planned" || editing) && <><Field label="Tipo de chave Pix">
              <select className="w-full rounded-md border bg-background p-2" value={draft.pixKeyType} onChange={(e) => setDraft({ ...draft, pixKeyType: e.target.value, pixKey: "" })}>
                <option value="">Sem chave cadastrada</option>
                <option value="cpfCnpj">CPF/CNPJ</option>
                <option value="email">E-mail</option>
                <option value="phone">Telefone</option>
                <option value="random">Chave aleatória</option>
              </select>
            </Field>
            <Field label="Chave Pix do beneficiário">
              <Input value={draft.pixKey} disabled={!draft.pixKeyType} maxLength={77} autoComplete="off" onChange={(e) => setDraft({ ...draft, pixKey: e.target.value })} />
              <p className="mt-1 text-xs text-muted-foreground">Confira a titularidade antes do envio ao BB. Cadastrar a chave não envia o pagamento.</p>
            </Field></>}
            <Field label="Quantidade">
              <Input
                aria-label="Quantidade"
                type="number"
                min="0"
                step="1"
                value={draft.quantity}
                onChange={(e) =>
                  setDraft({ ...draft, quantity: e.target.value })
                }
              />
            </Field>
            <Field label="Valor unitário (R$)">
              <MoneyInput
                aria-label="Valor unitário em reais"
                type="number"
                min="0"
                step="0.01"
                value={draft.unitValue}
                onChange={(e) =>
                  setDraft({ ...draft, unitValue: e.target.value })
                }
              />
            </Field>
            <Field label="Valor na 1ª fase (R$)">
              <MoneyInput
                aria-label="Valor na primeira fase em reais"
                aria-invalid={draftPhaseMismatch}
                aria-describedby={draftPhaseMismatch ? "forecast-phase-mismatch" : undefined}
                type="number"
                min="0"
                step="0.01"
                value={draft.phase1Value}
                onChange={(e) =>
                  setDraft({ ...draft, phase1Value: e.target.value })
                }
              />
            </Field>
            <Field label="Valor na 2ª fase (R$)">
              <MoneyInput
                aria-label="Valor na segunda fase em reais"
                aria-invalid={draftPhaseMismatch}
                aria-describedby={draftPhaseMismatch ? "forecast-phase-mismatch" : undefined}
                type="number"
                min="0"
                step="0.01"
                value={draft.phase2Value}
                onChange={(e) =>
                  setDraft({ ...draft, phase2Value: e.target.value })
                }
              />
            </Field>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const total =
                    (numberValue(draft.quantity) || 1) *
                    numberValue(draft.unitValue);
                  setDraft({
                    ...draft,
                    phase1Value: String(total),
                    phase2Value: "0",
                  });
                }}
              >
                Tudo na 1ª fase
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const total =
                    (numberValue(draft.quantity) || 1) *
                    numberValue(draft.unitValue);
                  setDraft({
                    ...draft,
                    phase1Value: "0",
                    phase2Value: String(total),
                  });
                }}
              >
                Tudo na 2ª fase
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const total =
                    (numberValue(draft.quantity) || 1) *
                    numberValue(draft.unitValue);
                  setDraft({
                    ...draft,
                    phase1Value: String(total / 2),
                    phase2Value: String(total / 2),
                  });
                }}
              >
                Dividir 50/50
              </Button>
            </div>
            <div className="mandate-forecast-check rounded-xl border p-3 text-sm sm:col-span-2" data-mismatch={draftPhaseMismatch}>
              <p>Quantidade × valor unitário: <strong>{draftExpectedTotal > 0 ? money(draftExpectedTotal) : "Não informado"}</strong> · Soma das fases: <strong>{money(draftPhaseTotal)}</strong></p>
              {draftPhaseMismatch && <p id="forecast-phase-mismatch" role="alert" className="mt-1 font-semibold">A soma das fases precisa ser igual ao valor calculado.</p>}
            </div>
            <Field label="Parte de locação de veículo">
              <MoneyInput
                type="number"
                min="0"
                step="0.01"
                value={draft.vehicleRentalValue}
                onChange={(e) =>
                  setDraft({ ...draft, vehicleRentalValue: e.target.value })
                }
              />
            </Field>
            <Field label="Nº de pessoas para o limite">
              <Input
                type="number"
                min="0"
                step="1"
                value={draft.contractedPeopleCount}
                onChange={(e) =>
                  setDraft({ ...draft, contractedPeopleCount: e.target.value })
                }
              />
            </Field>
            <Field label="Status">
              <Select
                value={draft.status}
                onValueChange={(v) =>
                  setDraft({
                    ...draft,
                    status: (v || "committed") as CampaignExpense["status"],
                  })
                }
              >
                <SelectTrigger aria-label="Status da despesa">
                  <SelectValue>{statusLabel(draft.status)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="planned">Previsto</SelectItem>
                  <SelectItem value="committed">Comprometido</SelectItem>
                  <SelectItem value="paid">Pago</SelectItem>
                  <SelectItem value="canceled">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Vencimento">
              <DateFields
                value={draft.dueDate}
                onChange={(dueDate) => setDraft({ ...draft, dueDate })}
              />
            </Field>
            {(draft.status !== "planned" || editing) && <><Field label="Data do pagamento">
              <DateFields
                value={draft.paymentDate}
                onChange={(paymentDate) =>
                  setDraft({ ...draft, paymentDate })
                }
              />
            </Field>
            <Field label="Forma de pagamento">
              <Input
                value={draft.paymentMethod}
                onChange={(e) =>
                  setDraft({ ...draft, paymentMethod: e.target.value })
                }
              />
            </Field>
            <Field label="NF/Cupom fiscal">
              <Input
                value={draft.invoiceNumber}
                onChange={(e) =>
                  setDraft({ ...draft, invoiceNumber: e.target.value })
                }
              />
            </Field>
            <Field label="Link do comprovante" wide>
              <Input
                type="url"
                value={draft.receiptUrl}
                onChange={(e) =>
                  setDraft({ ...draft, receiptUrl: e.target.value })
                }
                placeholder="Link do Drive ou arquivo digitalizado"
              />
            </Field>
            <div className="flex flex-wrap gap-5 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.phase1Paid}
                  onChange={(e) =>
                    setDraft({ ...draft, phase1Paid: e.target.checked })
                  }
                />
                1ª fase paga
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.phase2Paid}
                  onChange={(e) =>
                    setDraft({ ...draft, phase2Paid: e.target.checked })
                  }
                />
                2ª fase paga
              </label>
            </div></>}
            <Field label="Observações" wide>
              <Textarea
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              />
            </Field>
          </div>
          {message && <p className="text-sm text-destructive">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setExpenseOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={saveExpense} disabled={busy}>
              {busy && <LoaderCircle className="animate-spin" />}{draft.status === "planned" ? "Salvar previsão" : "Salvar despesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recursos e limites</DialogTitle>
            <DialogDescription>
              Valores usados em todas as conferências automáticas.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Recursos da 1ª fase">
              <MoneyInput
                type="number"
                value={settingsDraft.phase1Budget}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    phase1Budget: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Recursos da 2ª fase">
              <MoneyInput
                type="number"
                value={settingsDraft.phase2Budget}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    phase2Budget: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Limite de pessoas">
              <Input
                type="number"
                value={settingsDraft.personnelLimit}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    personnelLimit: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Limite locação (%)">
              <Input
                type="number"
                value={settingsDraft.vehicleRentalPercentLimit}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    vehicleRentalPercentLimit: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Limite de combustível">
              <MoneyInput
                type="number"
                value={settingsDraft.fuelLimit}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    fuelLimit: e.target.value,
                  })
                }
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSettingsOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={saveSettings} disabled={busy}>
              Salvar limites
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={fuelOpen} onOpenChange={setFuelOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo abastecimento</DialogTitle>
            <DialogDescription>
              Este valor entra automaticamente no total de despesas e no limite
              de combustível.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Data *">
              <DateFields
                value={fuelDraft.date}
                onChange={(date) => setFuelDraft({ ...fuelDraft, date })}
              />
            </Field>
            <Field label="Placa *">
              {vehicles.length ? (
                <Select
                  value={fuelDraft.vehiclePlate}
                  onValueChange={(v) => {
                    const selected = vehicles.find((item) => item.plate === v);
                    setFuelDraft({
                      ...fuelDraft,
                      vehiclePlate: v || "",
                      vehicleLink: selected?.link || "Cedido",
                      driver: selected?.driver || fuelDraft.driver,
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o veículo" />
                  </SelectTrigger>
                  <SelectContent>
                    {vehicles
                      .filter((item) => item.active)
                      .map((item) => (
                        <SelectItem key={item.id} value={item.plate}>
                          {item.plate} · {item.model}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={fuelDraft.vehiclePlate}
                  onChange={(e) =>
                    setFuelDraft({ ...fuelDraft, vehiclePlate: e.target.value })
                  }
                />
              )}
            </Field>
            <Field label="Vínculo">
              <Select
                value={fuelDraft.vehicleLink}
                onValueChange={(v) =>
                  setFuelDraft({ ...fuelDraft, vehicleLink: v || "Cedido" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cedido">Cedido</SelectItem>
                  <SelectItem value="Locado">Locado</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Contrato vinculado">
              <Input
                value={fuelDraft.contractLinked}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, contractLinked: e.target.value })
                }
              />
            </Field>
            <Field label="Motorista/responsável">
              <Input
                value={fuelDraft.driver}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, driver: e.target.value })
                }
              />
            </Field>
            <Field label="Posto">
              <Input
                value={fuelDraft.stationName}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, stationName: e.target.value })
                }
              />
            </Field>
            <Field label="CNPJ do posto">
              <Input
                value={fuelDraft.stationCnpj}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, stationCnpj: e.target.value })
                }
              />
            </Field>
            <Field label="NF/Cupom fiscal *">
              <Input
                value={fuelDraft.invoiceNumber}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, invoiceNumber: e.target.value })
                }
              />
            </Field>
            <Field label="Litros">
              <Input
                type="number"
                step="0.001"
                value={fuelDraft.liters}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, liters: e.target.value })
                }
              />
            </Field>
            <Field label="Valor por litro">
              <MoneyInput
                type="number"
                step="0.001"
                value={fuelDraft.valuePerLiter}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, valuePerLiter: e.target.value })
                }
              />
            </Field>
            <Field label="Valor total">
              <MoneyInput
                type="number"
                step="0.01"
                value={fuelDraft.totalValue}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, totalValue: e.target.value })
                }
                placeholder="Calculado por litros × valor, se vazio"
              />
            </Field>
            <Field label="Fase">
              <Select
                value={fuelDraft.phase}
                onValueChange={(v) =>
                  setFuelDraft({ ...fuelDraft, phase: v || "1" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1ª fase</SelectItem>
                  <SelectItem value="2">2ª fase</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Forma de pagamento">
              <Input
                value={fuelDraft.paymentMethod}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, paymentMethod: e.target.value })
                }
              />
            </Field>
            <Field label="Link do comprovante">
              <Input
                value={fuelDraft.receiptUrl}
                onChange={(e) =>
                  setFuelDraft({ ...fuelDraft, receiptUrl: e.target.value })
                }
              />
            </Field>
          </div>
          {message && <p className="text-sm text-destructive">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFuelOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={saveFuel} disabled={busy}>
              Salvar abastecimento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={vehicleOpen} onOpenChange={setVehicleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo veículo</DialogTitle>
            <DialogDescription>
              Cadastre o veículo antes dos próximos abastecimentos.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Placa *">
              <Input
                value={vehicleDraft.plate}
                onChange={(e) =>
                  setVehicleDraft({ ...vehicleDraft, plate: e.target.value })
                }
              />
            </Field>
            <Field label="Modelo/marca *">
              <Input
                value={vehicleDraft.model}
                onChange={(e) =>
                  setVehicleDraft({ ...vehicleDraft, model: e.target.value })
                }
              />
            </Field>
            <Field label="Proprietário *">
              <Input
                value={vehicleDraft.owner}
                onChange={(e) =>
                  setVehicleDraft({ ...vehicleDraft, owner: e.target.value })
                }
              />
            </Field>
            <Field label="Vínculo">
              <Select
                value={vehicleDraft.link}
                onValueChange={(v) =>
                  setVehicleDraft({ ...vehicleDraft, link: v || "Cedido" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cedido">Cedido</SelectItem>
                  <SelectItem value="Locado">Locado</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Nº do contrato">
              <Input
                value={vehicleDraft.contractNumber}
                onChange={(e) =>
                  setVehicleDraft({
                    ...vehicleDraft,
                    contractNumber: e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Motorista/responsável">
              <Input
                value={vehicleDraft.driver}
                onChange={(e) =>
                  setVehicleDraft({ ...vehicleDraft, driver: e.target.value })
                }
              />
            </Field>
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
              <Field label="Início do vínculo">
                <Input
                  className="mandate-vehicle-date"
                  aria-label="Início do vínculo do veículo"
                  type="date"
                  value={vehicleDraft.startDate}
                  aria-invalid={vehicleDateInvalid}
                  onChange={(event) => setVehicleDraft({ ...vehicleDraft, startDate: event.target.value })}
                />
              </Field>
              <Field label="Fim do vínculo">
                <Input
                  className="mandate-vehicle-date"
                  aria-label="Fim do vínculo do veículo"
                  type="date"
                  min={vehicleDraft.startDate || undefined}
                  value={vehicleDraft.endDate}
                  aria-invalid={vehicleDateInvalid}
                  onChange={(event) => setVehicleDraft({ ...vehicleDraft, endDate: event.target.value })}
                />
              </Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">Datas opcionais. Se informar as duas, o fim deve ser igual ou posterior ao início.</p>
              {vehicleDateInvalid && <p role="alert" className="text-sm text-destructive sm:col-span-2">Informe datas válidas e um fim igual ou posterior ao início.</p>}
            </div>
            <Field label="Valor de locação">
              <MoneyInput
                type="number"
                step="0.01"
                value={vehicleDraft.rentalValue}
                onChange={(e) =>
                  setVehicleDraft({
                    ...vehicleDraft,
                    rentalValue: e.target.value,
                  })
                }
              />
            </Field>
          </div>
          {message && <p className="text-sm text-destructive">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setVehicleOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={saveVehicle} disabled={busy}>
              Salvar veículo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <Label className="mb-2">{label}</Label>
      {children}
    </div>
  );
}

const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function DateFields({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");

  useEffect(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    setYear(match?.[1] ?? "");
    setMonth(match?.[2] ?? "");
    setDay(match?.[3] ?? "");
  }, [value]);

  const selectedYear = Number(year || new Date().getFullYear());
  const selectedMonth = Number(month || 1);
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const firstYear = new Date().getFullYear() - 1;
  const years = Array.from({ length: 8 }, (_, index) => firstYear + index);

  const commit = (nextYear: string, nextMonth: string, nextDay: string) => {
    if (!nextYear || !nextMonth || !nextDay) {
      onChange("");
      return;
    }

    const maximumDay = new Date(
      Number(nextYear),
      Number(nextMonth),
      0,
    ).getDate();
    if (Number(nextDay) > maximumDay) return;

    onChange(`${nextYear}-${nextMonth}-${nextDay}`);
  };

  const selectClassName =
    "h-10 min-w-0 rounded-lg border border-input bg-background px-2 text-sm";

  return (
    <div className="grid grid-cols-[0.8fr_1.25fr_1fr] gap-2">
      <select
        aria-label="Dia"
        className={selectClassName}
        value={day}
        onChange={(event) => {
          const nextDay = event.target.value;
          setDay(nextDay);
          commit(year, month, nextDay);
        }}
      >
        <option value="">Dia</option>
        {Array.from({ length: daysInMonth }, (_, index) => {
          const option = String(index + 1).padStart(2, "0");
          return (
            <option key={option} value={option}>
              {option}
            </option>
          );
        })}
      </select>
      <select
        aria-label="Mês"
        className={selectClassName}
        value={month}
        onChange={(event) => {
          const nextMonth = event.target.value;
          const maximumDay = new Date(
            Number(year || new Date().getFullYear()),
            Number(nextMonth || 1),
            0,
          ).getDate();
          const nextDay = Number(day) > maximumDay ? "" : day;
          setMonth(nextMonth);
          setDay(nextDay);
          commit(year, nextMonth, nextDay);
        }}
      >
        <option value="">Mês</option>
        {MONTHS.map((label, index) => {
          const option = String(index + 1).padStart(2, "0");
          return (
            <option key={option} value={option}>
              {label}
            </option>
          );
        })}
      </select>
      <select
        aria-label="Ano"
        className={selectClassName}
        value={year}
        onChange={(event) => {
          const nextYear = event.target.value;
          const maximumDay = new Date(
            Number(nextYear || new Date().getFullYear()),
            Number(month || 1),
            0,
          ).getDate();
          const nextDay = Number(day) > maximumDay ? "" : day;
          setYear(nextYear);
          setDay(nextDay);
          commit(nextYear, month, nextDay);
        }}
      >
        <option value="">Ano</option>
        {years.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}
