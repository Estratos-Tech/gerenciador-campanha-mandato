import type { CampaignGroup, CampaignSource, Person, UserProfile } from '@/lib/campaign-types';

export const campaignProfile: UserProfile = { id: 'fixture', tenantId: 'b2-fixture', name: 'Equipe fictícia', email: 'fixture@example.invalid', role: 'admin', active: true };
export const campaignSources: CampaignSource[] = [
  { id: 'source-a', name: 'Liderança fictícia com nome extenso para revisão', slug: 'fixture-a', type: 'leader', active: true },
  { id: 'source-b', name: 'Campanha fictícia', slug: 'fixture-b', type: 'instagram', active: true },
];
export const campaignPeople: Person[] = Array.from({ length: 8 }, (_, index) => ({
  id: `person-${index}`, displayId: `FIX-${index}`, name: `Pessoa fictícia ${index + 1}`, phone: '', status: 'active',
  participation: index % 2 ? 'voter' : 'supporter', sourceId: index < 6 ? 'source-a' : 'source-b',
  sourceName: index < 6 ? campaignSources[0].name : campaignSources[1].name, sourceType: index < 6 ? 'leader' : 'instagram',
  rootLeaderId: index < 6 ? 'source-a' : undefined, parentId: index > 1 && index < 6 ? 'person-0' : undefined,
  ancestorIds: index > 1 && index < 6 ? ['person-0'] : [], depth: index > 1 && index < 6 ? 2 : 1,
}));
export const campaignGroups: CampaignGroup[] = [{ id: 'group-fixture', name: 'Grupo fictício', audience: 'supporter', sourceId: 'source-a', sourceName: campaignSources[0].name, capacity: 200, memberCount: 0, clickCount: 0, sequence: 1, status: 'awaiting_link' }];
