export type RosterImportRecord = {
  source: string;
  sheet: string;
  row: number;
  role: 'leader' | 'supporter';
  name: string;
  phone: string;
  cpf?: string;
  strictIdentity?: boolean;
  leaderName: string;
  churchName: string;
  region: string;
  vicariate: string;
  collaborationType: 'paid' | 'volunteer';
  notes: string;
};

// Dados pessoais de importações não são distribuídos com o código.
export const rosterImportRecords: RosterImportRecord[] = [];
export const completeRosterImportRecords: RosterImportRecord[] = [];
export const rosterImportReview: {sheet: string; row: number; name: string; reason: string}[] = [];
