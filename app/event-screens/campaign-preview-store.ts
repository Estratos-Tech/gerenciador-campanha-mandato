export type CampaignKind = 'survey' | 'feedback';
export type CampaignChannel = 'whatsapp' | 'email';

/** Preview-only metadata. The C08 campaign fields remain the first seven properties. */
export type PreviewCampaign = {
  id: string;
  kind: CampaignKind;
  title: string;
  question: string | null;
  eventId: string | null;
  state: 'prepared';
  publicUrl: string;
  sendCount: 0;
  responseCount: number;
  emailConsentCount: number;
  whatsappConsentCount: number;
  interestAreas: string[];
  eventFilter: string;
  recipientMode: 'all' | 'individual';
  recipientIds: string[];
  recipientCount: number;
  channels: CampaignChannel[];
  createdAt: string;
};

export type LocalPublicProfile = {
  version: 1;
  token: string;
  scope: 'preview-local-profile-only';
  name: string;
  email: string;
  phone: string;
};

const campaignsKey = 'mp-preview-campaigns-v1';
export const localProfileKey = 'mp-preview-registration-token-v1';

export function readPreviewCampaigns(): PreviewCampaign[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(campaignsKey) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PreviewCampaign =>
      !!item && typeof item === 'object' &&
      typeof item.id === 'string' &&
      (item.kind === 'survey' || item.kind === 'feedback') &&
      typeof item.title === 'string' &&
      (item.eventId === null || typeof item.eventId === 'string') &&
      item.state === 'prepared' && item.sendCount === 0 &&
      Number.isSafeInteger(item.responseCount) && item.responseCount >= 0 &&
      typeof item.publicUrl === 'string'
    ).map(item => ({
      ...item,
      emailConsentCount: Number.isSafeInteger(item.emailConsentCount) ? item.emailConsentCount : 0,
      whatsappConsentCount: Number.isSafeInteger(item.whatsappConsentCount) ? item.whatsappConsentCount : 0,
    }));
  } catch {
    return [];
  }
}

export function writePreviewCampaigns(campaigns: PreviewCampaign[]) {
  try {
    localStorage.setItem(campaignsKey, JSON.stringify(campaigns));
    return true;
  } catch {
    return false;
  }
}

export function addPreviewCampaign(campaign: PreviewCampaign) {
  return writePreviewCampaigns([campaign, ...readPreviewCampaigns()]);
}

export function recordPreviewResponse(campaignId: string, consents: { email: boolean; whatsapp: boolean }) {
  const campaigns = readPreviewCampaigns();
  const index = campaigns.findIndex(campaign => campaign.id === campaignId);
  if (index < 0) return false;
  const updated = [...campaigns];
  updated[index] = {
    ...updated[index],
    responseCount: updated[index].responseCount + 1,
    emailConsentCount: updated[index].emailConsentCount + Number(consents.email),
    whatsappConsentCount: updated[index].whatsappConsentCount + Number(consents.whatsapp),
  };
  return writePreviewCampaigns(updated);
}

export function readLocalPublicProfile(): LocalPublicProfile | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(localProfileKey) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const item = value as Partial<LocalPublicProfile>;
    return item.version === 1 && item.scope === 'preview-local-profile-only' &&
      typeof item.token === 'string' && typeof item.name === 'string' &&
      typeof item.email === 'string' && typeof item.phone === 'string'
      ? item as LocalPublicProfile
      : null;
  } catch {
    return null;
  }
}

export function saveLocalPublicProfile(profile: Omit<LocalPublicProfile, 'version' | 'token' | 'scope'>) {
  const value: LocalPublicProfile = {
    version: 1,
    token: crypto.randomUUID(),
    scope: 'preview-local-profile-only',
    ...profile,
  };
  try {
    localStorage.setItem(localProfileKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
