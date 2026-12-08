export type LegislativeHouse = 'camara' | 'senado';
export type LegislativeEvidence = { sourceUrl: string; capturedAt: string; contentSha256: string };
export type LegislativeProposition = LegislativeEvidence & {
  id: string; house: LegislativeHouse; title: string; summary: string; url: string;
  authors: string[]; status?: string; organ?: string; presentedOn?: string; lastMovement?: string;
};
export type LegislativeMovement = {
  id: string; officialId: string; kind: 'legislative' | 'transfer'; date?: string; receivedAt?: string;
  description: string; organ?: string; situation?: string; sourceUrl: string;
};
export type LegislativeSearchResult = LegislativeEvidence & {
  house: LegislativeHouse; rows: LegislativeProposition[]; page: number; nextPage?: number;
  status: 'ok' | 'partial'; warnings: string[];
};
export type LegislativeTrackingResult = {
  proposition: LegislativeProposition; movements: LegislativeMovement[];
  evidence: LegislativeEvidence[]; checkedAt: string; status: 'ok' | 'partial'; warnings: string[];
};
