import { control, fixtureRows, invoke as existingInvoke } from "./amendment-report-dialog-mocks";
let version = 0;
let settings = {
  sourceMode: "public",
  siopLoginStored: false,
  siopTokenStored: false,
  version: "siop-fixture-0",
};
export async function invoke(request: any) {
  if (request.amendmentsAction === "unifiedDetails") {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const response = await existingInvoke(request);
    const year = request.filter.year,
      amendment = request.amendment;
    const base = fixtureRows(year)[0].financial!;
    const proposal = {
      id: "proposta-vigente-ficticia",
      source: "parcerias",
      amendment,
      year,
      proposalId: "731926",
      objectStage: "proposal",
      beneficiary: "Entidade fictícia",
      beneficiaryDocument: "00000000000001",
      status: "Aprovada",
      date: "2026-11-23",
      amount: 900000,
      amendmentAttributedAmount: null,
      payment: false,
      detail: "Valor global fictício; não atribuído à emenda.",
    };
    return {
      data: {
        ...response.data,
        rows: [
          ...response.data.rows,
          proposal,
          {
            ...proposal,
            id: "distribuicao-vigente-ficticia",
            status: "Distribuição de recurso à proposta",
            amount: 430000,
            amendmentAttributedAmount: 430000,
          },
        ],
        financial: {
          ...base,
          amendment,
          metrics: {
            ...base.metrics,
            proposals: {
              amount: 430000,
              coverage: "confirmed",
              formula: "Parcela fictícia atribuída; o total global não é somado.",
              included: [],
              excluded: [],
            },
          },
        },
      },
    };
  }
  if (request.amendmentsAction === "unifiedSearch") {
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  if (!["state", "save", "sync"].includes(request.amendmentsAction)) return existingInvoke(request);
  control.calls.push(structuredClone(request));
  if (request.amendmentsAction === "save") {
    if (request.version !== settings.version) throw new Error("Revisão fictícia alterada.");
    const values = request.values;
    settings = {
      ...settings,
      sourceMode: values.sourceMode,
      siopLoginStored: values.clear_siopLogin
        ? false
        : values.siopPassword
          ? true
          : settings.siopLoginStored,
      siopTokenStored: values.siopToken ? true : settings.siopTokenStored,
      version: "siop-fixture-" + ++version,
    };
  }
  return {
    data: {
      settings: { ...settings },
      sources: [],
      notifications: [],
      programNotifications: [],
      programsUf: "RO",
      programMonitor: null,
    },
  };
}
