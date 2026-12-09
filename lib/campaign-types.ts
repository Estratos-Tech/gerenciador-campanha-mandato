import type { Timestamp } from 'firebase/firestore';
export type Role = 'admin' | 'leader';
export const ULISSIS_TENANT_ID = 'ulissis-lima-2026';
export type PlatformRole = 'platform_admin' | 'tenant_admin' | 'member';
export type SystemMode = 'campaign' | 'mandate';
export type TenantStatus = 'active' | 'paused' | 'onboarding' | 'cancelled';
export type ClientPersonType = 'PF' | 'PJ';

export interface TenantBranding {
  displayName: string;
  shortName?: string;
  electionLabel?: string;
  candidateNumber?: string;
  primaryColor?: string;
  accentColor?: string;
  publicTheme?: 'ulissis' | 'generic';
  candidatePhotoUrl?: string;
  backgroundImageUrl?: string;
  campaignLogoUrl?: string;
}

export interface ParliamentarianIdentity {
  source: 'camara' | 'senado' | 'tse';
  id: string; name: string; uf: string; officeCode: string; party: string;
  photoUrl: string; officialUrl: string; status: string;
  electionYear?: number; candidateNumber?: string; budgetAuthorCode?: string;
}

export interface Tenant {
  parliamentarian?: ParliamentarianIdentity;
  systemMode?: SystemMode;
  id: string;
  clientName: string;
  personType: ClientPersonType;
  cpfCnpj?: string;
  email?: string;
  phone?: string;
  status: TenantStatus;
  revision?: number;
  serviceValue: number;
  paymentMethod?: string;
  paymentNotes?: string;
  ownerUserId?: string;
  tseCandidateSequence?: string;
  tseCandidateNumber?: string;
  tseOfficeCode?: string;
  tseElectionCode?: string;
  tseUf?: string;
  branding: TenantBranding;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
export type Participation = 'supporter' | 'voter';
export type SourceType =
  | 'leader'
  | 'administrator'
  | 'instagram'
  | 'landing_page'
  | 'presential'
  | 'whatsapp'
  | 'event'
  | 'other';
export type ChurchType = 'parish' | 'chapel';
export type CollaborationType = 'paid' | 'volunteer' | 'unconfirmed';
export interface ChurchLocation {
  churchCommunityId?: string;
  churchType?: ChurchType;
  churchName?: string;
  churchAddress?: string;
  churchRegion?: string;
  churchParentParishName?: string;
  latitude?: number;
  longitude?: number;
}
export interface UserProfile extends ChurchLocation {
  id: string;
  name: string;
  email: string;
  cpf?: string;
  phone?: string;
  role: Role;
  leaderId?: string;
  sourceId?: string;
  createdBy?: string;
  active: boolean;
  accessScope?: 'full' | 'territory_agenda';
  tenantId?: string;
  platformRole?: PlatformRole;
}
export interface CampaignSource extends ChurchLocation {
  id: string;
  name: string;
  slug: string;
  type: SourceType;
  active: boolean;
  leaderId?: string;
  rootLeaderId?: string;
  ownerUserId?: string;
  administratorOwnerId?: string;
  cpf?: string;
  cpfCnpj?: string;
  phone?: string;
  email?: string;
  collaborationType?: CollaborationType;
  residentialAddress?: string;
  createdBy?: string;
  createdAt?: Timestamp;
}
export interface Person extends ChurchLocation {
  id: string;
  displayId: string;
  name: string;
  cpf?: string;
  cpfCnpj?: string;
  phone: string;
  collaborationType?: CollaborationType;
  residentialAddress?: string;
  neighborhood?: string;
  participation: Participation;
  referralSlug?: string;
  sourceId: string;
  sourceName: string;
  sourceType: SourceType;
  referrerPersonId?: string;
  parentId?: string;
  rootLeaderId?: string;
  ancestorIds: string[];
  depth: number;
  groupId?: string;
  groupClickedAt?: Timestamp;
  createdAt?: Timestamp;
  status: 'active' | 'inactive';
}
export interface CampaignGroup {
  id: string;
  name: string;
  audience: Participation;
  sourceId: string;
  sourceName: string;
  rootLeaderId?: string;
  capacity: number;
  memberCount: number;
  clickCount: number;
  sequence: number;
  status: 'standby' | 'awaiting_link' | 'active' | 'full';
  joinUrl?: string;
  createdAt?: Timestamp;
}
export interface Engagement {
  id: string;
  personId: string;
  groupId: string;
  rootLeaderId?: string;
  messageStatus: 'not_sent' | 'sent' | 'received' | 'read';
  pollStatus: 'not_sent' | 'sent' | 'answered';
  notes?: string;
}
export interface CampaignEvent {
  id: string;
  title: string;
  startsAt: Timestamp;
  endsAt?: Timestamp;
  address: string;
  churchType?: ChurchType;
  churchName?: string;
  notes?: string;
  status: 'scheduled' | 'completed' | 'canceled';
  createdAt?: Timestamp;
  createdByName?: string;
  createdByPhone?: string;
  createdVia?: string;
  calendarType?: 'ulissis' | 'team_coverage';
  allDay?: boolean;
  needsFilmmaker?: boolean;
  needsCoverageTeam?: boolean;
  churchCommunityId?: string;
  churchAddress?: string;
  churchRegion?: string;
  latitude?: number;
  longitude?: number;
  mobilizationAssignments?: Array<{
    personId: string;
    personType: 'leader' | 'supporter';
    name: string;
    phone?: string;
    function: 'music' | 'instrument' | 'video' | 'general';
  }>;
}
export interface CommunityNote {
  id: string;
  communityId: string;
  note: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
  updatedByName?: string;
}

export type ExpenseStatus = 'planned' | 'committed' | 'paid' | 'canceled';
export type ExpensePhase = '1' | '2' | 'both';
export type ForecastFunding = 'campaign' | 'outside_campaign';

export interface CampaignExpense {
  pixKeyType?: string;
  pixKey?: string;
  id: string;
  description: string;
  category: string;
  partyType?: 'PF' | 'PJ';
  supplier?: string;
  cpfCnpj?: string;
  quantity: number;
  unitValue: number;
  totalValue: number;
  vehicleRentalValue: number;
  phase1Value: number;
  phase2Value: number;
  phase1Paid?: boolean;
  phase2Paid?: boolean;
  forecastFunding?: ForecastFunding;
  contractedPeopleCount: number;
  status: ExpenseStatus;
  dueDate?: string;
  paymentDate?: string;
  paymentMethod?: string;
  invoiceNumber?: string;
  bankDocument?: string;
  receiptUrl?: string;
  notes?: string;
  source?:
    | 'manual'
    | 'spreadsheet_2026'
    | 'accountant_export'
    | 'contract_platform';
  contractId?: string;
  contractorId?: string;
  accountingIdentifier?: string;
  isBudgetEnvelope?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  createdBy?: string;
  createdByName?: string;
}

export type FinanceContractorRole =
  | 'Cabo Eleitoral'
  | 'Coordenador'
  | 'Prestador PJ'
  | 'Locação'
  | 'Combustível'
  | 'Outro';

export interface FinanceContractor {
  id: string;
  active?: boolean;
  normalizedName: string;
  name: string;
  partyType: 'PF' | 'PJ';
  cpfCnpj?: string;
  role: FinanceContractorRole;
  contractId?: string;
  contractType?: string;
  contractStatus?: string;
  firstDue?: string;
  firstValue?: number;
  firstPaid?: boolean;
  secondDue?: string;
  secondValue?: number;
  secondPaid?: boolean;
  totalValue?: number;
  expenseId?: string;
  source: 'spreadsheet_2026' | 'accountant_export' | 'contract_platform';
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FinanceDuplicateReview {
  id: string;
  status: 'pending' | 'approved_duplicate' | 'rejected_duplicate';
  incomingName: string;
  incomingCpfCnpj?: string;
  incomingContractId: string;
  incomingContract: Record<string, unknown>;
  possibleContractorId: string;
  possibleName: string;
  similarity: number;
  createdAt?: Timestamp;
  reviewedAt?: Timestamp;
  reviewedBy?: string;
}

export interface FuelEntry {
  id: string;
  date: string;
  vehiclePlate: string;
  vehicleLink: 'Cedido' | 'Locado';
  contractLinked: string;
  driver?: string;
  stationName?: string;
  stationCnpj?: string;
  invoiceNumber: string;
  bankDocument?: string;
  liters?: number;
  valuePerLiter?: number;
  totalValue: number;
  paymentMethod?: string;
  phase: '1' | '2';
  receiptUrl?: string;
  notes?: string;
  accountingIdentifier?: string;
  createdAt?: Timestamp;
  createdBy?: string;
  createdByName?: string;
}

export interface CampaignVehicle {
  id: string;
  plate: string;
  model: string;
  owner: string;
  link: 'Cedido' | 'Locado';
  contractNumber?: string;
  startDate?: string;
  endDate?: string;
  driver?: string;
  rentalValue?: number;
  notes?: string;
  active: boolean;
  createdAt?: Timestamp;
}

export interface FinanceSettings {
  categories?: string[];
  id: string;
  phase1Budget: number;
  phase2Budget: number;
  personnelLimit: number;
  vehicleRentalPercentLimit: number;
  fuelLimit: number;
  updatedAt?: Timestamp;
  updatedBy?: string;
}
