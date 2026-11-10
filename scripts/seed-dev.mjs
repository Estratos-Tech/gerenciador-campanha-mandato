#!/usr/bin/env node

import { createRequire } from 'node:module';

const PROJECT_ID = 'demo-campanha-local';
const TENANT_ID = 'demo-campanha-2026';
const FIRESTORE_HOST = '127.0.0.1:8080';
const AUTH_HOST = '127.0.0.1:9099';
const SEED_VERSION = 'dev-mock-v1';
const TEST_PASSWORD = 'Demo@123456';

function assertLocalEmulator(host, label) {
  const hostname = host.split(':')[0];
  if (!['127.0.0.1', 'localhost', '::1'].includes(hostname)) {
    throw new Error(`${label} deve apontar para um emulador local; recebido: ${host}`);
  }
}

assertLocalEmulator(FIRESTORE_HOST, 'Firestore');
assertLocalEmulator(AUTH_HOST, 'Auth');

// Estes valores são definidos pelo próprio script para impedir qualquer escrita no Firebase real.
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT_ID });
process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;

const requireFromFunctions = createRequire(
  new URL('../functions/package.json', import.meta.url),
);
const { initializeApp } = requireFromFunctions('firebase-admin/app');
const { getAuth } = requireFromFunctions('firebase-admin/auth');
const { getFirestore, Timestamp } = requireFromFunctions('firebase-admin/firestore');

async function assertEmulatorAvailable(host, label) {
  try {
    await fetch(`http://${host}/`, { signal: AbortSignal.timeout(1500) });
  } catch {
    throw new Error(
      `${label} não está disponível em http://${host}. Execute "npm run dev:backend" em outro terminal.`,
    );
  }
}

await Promise.all([
  assertEmulatorAvailable(FIRESTORE_HOST, 'Firestore Emulator'),
  assertEmulatorAvailable(AUTH_HOST, 'Auth Emulator'),
]);

const app = initializeApp({ projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);
db.settings({ ignoreUndefinedProperties: true });

const now = new Date();
const timestamp = (days = 0, hour = 12) => {
  const value = new Date(now);
  value.setDate(value.getDate() + days);
  value.setHours(hour, 0, 0, 0);
  return Timestamp.fromDate(value);
};
const dateOnly = (days = 0) => timestamp(days).toDate().toISOString().slice(0, 10);
const withSeed = (data) => ({ ...data, seedVersion: SEED_VERSION });
const withTenant = (data) => withSeed({ ...data, tenantId: TENANT_ID });

async function upsertTestUser({ email, displayName, profile }) {
  let record;
  try {
    record = await auth.getUserByEmail(email);
    record = await auth.updateUser(record.uid, {
      displayName,
      password: TEST_PASSWORD,
      disabled: false,
      emailVerified: true,
    });
  } catch (error) {
    if (error?.code !== 'auth/user-not-found') throw error;
    record = await auth.createUser({
      email,
      displayName,
      password: TEST_PASSWORD,
      disabled: false,
      emailVerified: true,
    });
  }

  await db.collection('users').doc(record.uid).set(
    withTenant({
      name: displayName,
      email,
      active: true,
      createdAt: timestamp(-30),
      ...profile,
    }),
  );
  return record;
}

const adminUser = await upsertTestUser({
  email: 'admin@demo.local',
  displayName: 'Marina Gestora (Demo)',
  profile: { role: 'admin', platformRole: 'tenant_admin', accessScope: 'full' },
});
const leaderUser = await upsertTestUser({
  email: 'lider@demo.local',
  displayName: 'Ana Liderança (Demo)',
  profile: {
    role: 'leader',
    platformRole: 'member',
    accessScope: 'full',
    leaderId: 'source-lider-ana',
    churchCommunityId: 'arq-648',
    churchType: 'parish',
    churchName: 'Nossa Senhora da Assunção - Águas Claras',
    churchRegion: 'Águas Claras',
  },
});
await upsertTestUser({
  email: 'territorio@demo.local',
  displayName: 'Rafael Território (Demo)',
  profile: {
    role: 'admin',
    platformRole: 'member',
    accessScope: 'territory_agenda',
  },
});

const documents = [
  ['tenants', TENANT_ID, withSeed({
    clientName: 'Campanha Cidadã de Demonstração',
    personType: 'PF',
    email: 'contato@demo.local',
    phone: '+55 61 90000-0000',
    status: 'active',
    systemMode: 'campaign',
    serviceValue: 0,
    ownerUserId: adminUser.uid,
    tseCandidateNumber: '1234',
    tseOfficeCode: '8',
    tseElectionCode: '999',
    tseUf: 'DF',
    branding: {
      displayName: 'Campanha Cidadã',
      shortName: 'Campanha Demo',
      electionLabel: 'Eleições 2026 — demonstração',
      candidateNumber: '1234',
      primaryColor: '#1359c5',
      accentColor: '#f5b700',
      publicTheme: 'generic',
    },
    createdAt: timestamp(-60),
    updatedAt: timestamp(),
  })],

  ['sources', 'source-lider-ana', withTenant({
    name: 'Ana Liderança (Demo)', slug: 'ana-demo', type: 'leader', active: true,
    rootLeaderId: 'source-lider-ana', ownerUserId: leaderUser.uid,
    phone: '+55 61 90000-0101', collaborationType: 'volunteer',
    churchCommunityId: 'arq-648', churchType: 'parish',
    churchName: 'Nossa Senhora da Assunção - Águas Claras', churchRegion: 'Águas Claras',
    churchAddress: 'Endereço fictício — Águas Claras/DF', latitude: -15.839, longitude: -48.028,
    createdBy: adminUser.uid, createdAt: timestamp(-40),
  })],
  ['sources', 'source-lider-bruno', withTenant({
    name: 'Bruno Mobilizador (Demo)', slug: 'bruno-demo', type: 'leader', active: true,
    rootLeaderId: 'source-lider-bruno', phone: '+55 61 90000-0102',
    collaborationType: 'paid', residentialAddress: 'Endereço fictício — Ceilândia/DF',
    churchCommunityId: 'arq-649', churchType: 'parish', churchName: 'Bom Jesus dos Aflitos',
    churchRegion: 'Areal', latitude: -15.848, longitude: -48.109,
    createdBy: adminUser.uid, createdAt: timestamp(-35),
  })],
  ['sources', 'source-whatsapp', withTenant({
    name: 'Lista de WhatsApp (Demo)', slug: 'whatsapp-demo', type: 'whatsapp', active: true,
    createdBy: adminUser.uid, createdAt: timestamp(-25),
  })],
  ['sources', 'source-evento', withTenant({
    name: 'Encontro comunitário (Demo)', slug: 'encontro-demo', type: 'event', active: true,
    createdBy: adminUser.uid, createdAt: timestamp(-20),
  })],

  ['people', 'person-ana-01', withTenant({
    displayId: 'DEM-0001', name: 'Carla Souza (Demo)', phone: '+55 61 90000-1001',
    neighborhood: 'Águas Claras', participation: 'supporter', collaborationType: 'volunteer',
    sourceId: 'source-lider-ana', sourceName: 'Ana Liderança (Demo)', sourceType: 'leader',
    rootLeaderId: 'source-lider-ana', ancestorIds: [], depth: 0, groupId: 'group-ana-apoio',
    churchCommunityId: 'arq-648', churchType: 'parish',
    churchName: 'Nossa Senhora da Assunção - Águas Claras', churchRegion: 'Águas Claras',
    status: 'active', referralSlug: 'carla-demo', createdAt: timestamp(-22),
  })],
  ['people', 'person-ana-02', withTenant({
    displayId: 'DEM-0002', name: 'Diego Lima (Demo)', phone: '+55 61 90000-1002',
    neighborhood: 'Taguatinga', participation: 'supporter', collaborationType: 'paid',
    sourceId: 'source-lider-ana', sourceName: 'Ana Liderança (Demo)', sourceType: 'leader',
    referrerPersonId: 'person-ana-01', parentId: 'person-ana-01', rootLeaderId: 'source-lider-ana',
    ancestorIds: ['person-ana-01'], depth: 1, groupId: 'group-ana-apoio',
    status: 'active', referralSlug: 'diego-demo', createdAt: timestamp(-18),
  })],
  ['people', 'person-ana-03', withTenant({
    displayId: 'DEM-0003', name: 'Elisa Martins (Demo)', phone: '+55 61 90000-1003',
    neighborhood: 'Águas Claras', participation: 'voter',
    sourceId: 'source-lider-ana', sourceName: 'Ana Liderança (Demo)', sourceType: 'leader',
    referrerPersonId: 'person-ana-01', parentId: 'person-ana-01', rootLeaderId: 'source-lider-ana',
    ancestorIds: ['person-ana-01'], depth: 1, groupId: 'group-ana-eleitores',
    status: 'active', createdAt: timestamp(-16),
  })],
  ['people', 'person-bruno-01', withTenant({
    displayId: 'DEM-0004', name: 'Fernanda Alves (Demo)', phone: '+55 61 90000-1004',
    neighborhood: 'Ceilândia', participation: 'supporter', collaborationType: 'volunteer',
    sourceId: 'source-lider-bruno', sourceName: 'Bruno Mobilizador (Demo)', sourceType: 'leader',
    rootLeaderId: 'source-lider-bruno', ancestorIds: [], depth: 0, groupId: 'group-bruno-apoio',
    churchCommunityId: 'arq-649', churchType: 'parish', churchName: 'Bom Jesus dos Aflitos',
    churchRegion: 'Areal', status: 'active', createdAt: timestamp(-15),
  })],
  ['people', 'person-bruno-02', withTenant({
    displayId: 'DEM-0005', name: 'Gustavo Rocha (Demo)', phone: '+55 61 90000-1005',
    neighborhood: 'Ceilândia', participation: 'voter',
    sourceId: 'source-lider-bruno', sourceName: 'Bruno Mobilizador (Demo)', sourceType: 'leader',
    referrerPersonId: 'person-bruno-01', parentId: 'person-bruno-01', rootLeaderId: 'source-lider-bruno',
    ancestorIds: ['person-bruno-01'], depth: 1, groupId: 'group-bruno-apoio',
    status: 'active', createdAt: timestamp(-12),
  })],
  ['people', 'person-whatsapp-01', withTenant({
    displayId: 'DEM-0006', name: 'Helena Costa (Demo)', phone: '+55 61 90000-1006',
    neighborhood: 'Samambaia', participation: 'supporter', collaborationType: 'unconfirmed',
    sourceId: 'source-whatsapp', sourceName: 'Lista de WhatsApp (Demo)', sourceType: 'whatsapp',
    ancestorIds: [], depth: 0, status: 'active', createdAt: timestamp(-10),
  })],
  ['people', 'person-evento-01', withTenant({
    displayId: 'DEM-0007', name: 'Igor Nunes (Demo)', phone: '+55 61 90000-1007',
    neighborhood: 'Plano Piloto', participation: 'supporter', collaborationType: 'volunteer',
    sourceId: 'source-evento', sourceName: 'Encontro comunitário (Demo)', sourceType: 'event',
    ancestorIds: [], depth: 0, status: 'inactive', createdAt: timestamp(-8),
  })],

  ['groups', 'group-ana-apoio', withTenant({
    name: 'Equipe Águas Claras (Demo)', audience: 'supporter', sourceId: 'source-lider-ana',
    sourceName: 'Ana Liderança (Demo)', rootLeaderId: 'source-lider-ana', capacity: 256,
    memberCount: 2, clickCount: 14, sequence: 1, status: 'active',
    joinUrl: 'https://example.invalid/grupo-demo-ana', createdAt: timestamp(-20),
  })],
  ['groups', 'group-ana-eleitores', withTenant({
    name: 'Eleitores Águas Claras (Demo)', audience: 'voter', sourceId: 'source-lider-ana',
    sourceName: 'Ana Liderança (Demo)', rootLeaderId: 'source-lider-ana', capacity: 256,
    memberCount: 1, clickCount: 5, sequence: 2, status: 'awaiting_link', createdAt: timestamp(-14),
  })],
  ['groups', 'group-bruno-apoio', withTenant({
    name: 'Mobilização Ceilândia (Demo)', audience: 'supporter', sourceId: 'source-lider-bruno',
    sourceName: 'Bruno Mobilizador (Demo)', rootLeaderId: 'source-lider-bruno', capacity: 256,
    memberCount: 2, clickCount: 9, sequence: 1, status: 'active',
    joinUrl: 'https://example.invalid/grupo-demo-bruno', createdAt: timestamp(-13),
  })],

  ['engagements', 'engagement-ana-01', withTenant({
    personId: 'person-ana-01', groupId: 'group-ana-apoio', rootLeaderId: 'source-lider-ana',
    messageStatus: 'read', pollStatus: 'answered', notes: 'Confirmou presença no próximo encontro.',
  })],
  ['engagements', 'engagement-ana-02', withTenant({
    personId: 'person-ana-02', groupId: 'group-ana-apoio', rootLeaderId: 'source-lider-ana',
    messageStatus: 'received', pollStatus: 'sent', notes: 'Aguardando resposta da enquete.',
  })],
  ['engagements', 'engagement-bruno-01', withTenant({
    personId: 'person-bruno-01', groupId: 'group-bruno-apoio', rootLeaderId: 'source-lider-bruno',
    messageStatus: 'sent', pollStatus: 'not_sent',
  })],

  ['events', 'event-reuniao-equipe', withTenant({
    title: 'Reunião semanal da equipe (Demo)', startsAt: timestamp(1, 19), endsAt: timestamp(1, 20),
    address: 'Escritório de demonstração — Brasília/DF', notes: 'Alinhar agenda territorial e responsáveis.',
    status: 'scheduled', createdAt: timestamp(-5), createdByName: 'Marina Gestora (Demo)',
    createdByPhone: '+55 61 90000-0001', createdVia: 'web', calendarType: 'ulissis',
    needsFilmmaker: false, needsCoverageTeam: true,
  })],
  ['events', 'event-visita-comunidade', withTenant({
    title: 'Visita à comunidade (Demo)', startsAt: timestamp(3, 9), endsAt: timestamp(3, 11),
    address: 'Águas Claras/DF — endereço fictício', notes: 'Ouvir lideranças e registrar demandas locais.',
    status: 'scheduled', createdAt: timestamp(-4), createdByName: 'Ana Liderança (Demo)',
    createdVia: 'web', calendarType: 'team_coverage', needsFilmmaker: true, needsCoverageTeam: true,
    churchCommunityId: 'arq-648', churchName: 'Nossa Senhora da Assunção - Águas Claras',
    churchType: 'parish', churchRegion: 'Águas Claras', latitude: -15.839, longitude: -48.028,
    mobilizationAssignments: [{ personId: 'person-ana-01', personType: 'supporter', name: 'Carla Souza (Demo)', phone: '+55 61 90000-1001', function: 'general' }],
  })],
  ['events', 'event-encontro-realizado', withTenant({
    title: 'Encontro com apoiadores (Demo)', startsAt: timestamp(-3, 18), endsAt: timestamp(-3, 20),
    address: 'Ceilândia/DF — endereço fictício', notes: 'Evento concluído com registro de encaminhamentos.',
    status: 'completed', createdAt: timestamp(-10), createdByName: 'Marina Gestora (Demo)',
    createdVia: 'web', calendarType: 'ulissis', needsFilmmaker: false, needsCoverageTeam: false,
  })],

  ['communityNotes', 'note-arq-648', withTenant({
    communityId: 'arq-648', note: 'Prioridade demonstrativa: mobilidade e segurança no entorno.',
    updatedAt: timestamp(-2), updatedBy: adminUser.uid, updatedByName: 'Marina Gestora (Demo)',
  })],
  ['communityNotes', 'note-arq-649', withTenant({
    communityId: 'arq-649', note: 'Solicitar retorno sobre iluminação pública.',
    updatedAt: timestamp(-1), updatedBy: adminUser.uid, updatedByName: 'Marina Gestora (Demo)',
  })],

  ['financeSettings', `${TENANT_ID}--current`, withTenant({
    phase1Budget: 180000, phase2Budget: 120000, personnelLimit: 120000,
    vehicleRentalPercentLimit: 20, fuelLimit: 15000, updatedAt: timestamp(), updatedBy: adminUser.uid,
  })],
  ['campaignExpenses', 'expense-material', withTenant({
    description: 'Material gráfico de demonstração', category: 'Publicidade por materiais impressos',
    partyType: 'PJ', supplier: 'Gráfica Exemplo Ltda. (Demo)', cpfCnpj: '00.000.000/0000-00',
    quantity: 10000, unitValue: 0.85, totalValue: 8500, vehicleRentalValue: 0,
    phase1Value: 8500, phase2Value: 0, phase1Paid: true, phase2Paid: false,
    forecastFunding: 'campaign', contractedPeopleCount: 0, status: 'paid',
    dueDate: dateOnly(-7), paymentDate: dateOnly(-6), paymentMethod: 'PIX',
    invoiceNumber: 'NF-DEMO-001', bankDocument: 'DOC-DEMO-001', source: 'manual',
    notes: 'Registro inteiramente fictício.', createdAt: timestamp(-12), updatedAt: timestamp(-6),
    createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],
  ['campaignExpenses', 'expense-equipe', withTenant({
    description: 'Equipe de mobilização — etapa 1 (Demo)', category: 'Pessoal', partyType: 'PF',
    supplier: 'Prestadores fictícios', quantity: 4, unitValue: 2200, totalValue: 8800,
    vehicleRentalValue: 0, phase1Value: 8800, phase2Value: 0, phase1Paid: false,
    phase2Paid: false, forecastFunding: 'campaign', contractedPeopleCount: 4,
    status: 'committed', dueDate: dateOnly(5), source: 'manual', contractId: 'CTR-DEMO-002',
    notes: 'Pagamento planejado; não representa remessa bancária.', createdAt: timestamp(-8), updatedAt: timestamp(-2),
    createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],
  ['campaignExpenses', 'expense-video', withTenant({
    description: 'Produção de vídeo institucional (Demo)', category: 'Produção audiovisual',
    partyType: 'PJ', supplier: 'Estúdio Exemplo (Demo)', cpfCnpj: '11.111.111/0000-11',
    quantity: 1, unitValue: 6000, totalValue: 6000, vehicleRentalValue: 0,
    phase1Value: 3000, phase2Value: 3000, phase1Paid: false, phase2Paid: false,
    forecastFunding: 'campaign', contractedPeopleCount: 2, status: 'planned', dueDate: dateOnly(12),
    source: 'manual', notes: 'Orçamento fictício ainda não contratado.', createdAt: timestamp(-4), updatedAt: timestamp(-4),
    createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],
  ['campaignExpenses', 'expense-veiculo', withTenant({
    description: 'Locação de veículo (Demo)', category: 'Locação de veículos', partyType: 'PJ',
    supplier: 'Locadora Exemplo (Demo)', cpfCnpj: '22.222.222/0000-22', quantity: 1,
    unitValue: 4200, totalValue: 4200, vehicleRentalValue: 4200, phase1Value: 4200,
    phase2Value: 0, phase1Paid: false, phase2Paid: false, forecastFunding: 'campaign',
    contractedPeopleCount: 0, status: 'committed', dueDate: dateOnly(8), source: 'contract_platform',
    contractId: 'CTR-DEMO-003', createdAt: timestamp(-7), updatedAt: timestamp(-1),
    createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],

  ['campaignVehicles', 'vehicle-demo-01', withTenant({
    plate: 'DEM0A01', model: 'Veículo compacto (Demo)', owner: 'Locadora Exemplo (Demo)',
    link: 'Locado', contractNumber: 'CTR-DEMO-003', startDate: dateOnly(-10), endDate: dateOnly(40),
    driver: 'Motorista de demonstração', rentalValue: 4200, active: true, createdAt: timestamp(-10),
  })],
  ['campaignVehicles', 'vehicle-demo-02', withTenant({
    plate: 'DEM0A02', model: 'Utilitário cedido (Demo)', owner: 'Apoiador fictício',
    link: 'Cedido', driver: 'Condutor de demonstração', rentalValue: 0, active: true,
    notes: 'Sem valor de locação.', createdAt: timestamp(-9),
  })],
  ['fuelEntries', 'fuel-demo-01', withTenant({
    date: dateOnly(-4), vehiclePlate: 'DEM0A01', vehicleLink: 'Locado',
    contractLinked: 'CTR-DEMO-003', driver: 'Motorista de demonstração',
    stationName: 'Posto Exemplo (Demo)', stationCnpj: '33.333.333/0000-33',
    invoiceNumber: 'CUPOM-DEMO-001', liters: 42.5, valuePerLiter: 6.2, totalValue: 263.5,
    paymentMethod: 'Cartão', phase: '1', notes: 'Abastecimento fictício.',
    createdAt: timestamp(-4), createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],
  ['fuelEntries', 'fuel-demo-02', withTenant({
    date: dateOnly(-1), vehiclePlate: 'DEM0A02', vehicleLink: 'Cedido',
    contractLinked: 'Outro', driver: 'Condutor de demonstração', stationName: 'Posto Modelo (Demo)',
    invoiceNumber: 'CUPOM-DEMO-002', liters: 30, valuePerLiter: 6.15, totalValue: 184.5,
    paymentMethod: 'PIX', phase: '1', createdAt: timestamp(-1),
    createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
  })],
  ['financeContractors', 'contractor-demo-01', withTenant({
    active: true, normalizedName: 'bruno mobilizador demo', name: 'Bruno Mobilizador (Demo)',
    partyType: 'PF', cpfCnpj: '000.000.000-00', role: 'Coordenador', contractId: 'CTR-DEMO-001',
    contractType: 'Prestação de serviço', contractStatus: 'Ativo', firstDue: dateOnly(5),
    firstValue: 2200, firstPaid: false, secondDue: dateOnly(35), secondValue: 2200,
    secondPaid: false, totalValue: 4400, source: 'contract_platform',
    notes: 'CPF e contrato fictícios.', createdAt: timestamp(-14), updatedAt: timestamp(-2),
  })],
  ['financeContractors', 'contractor-demo-02', withTenant({
    active: true, normalizedName: 'estudio exemplo demo', name: 'Estúdio Exemplo (Demo)',
    partyType: 'PJ', cpfCnpj: '11.111.111/0000-11', role: 'Prestador PJ',
    contractId: 'CTR-DEMO-004', contractType: 'Produção audiovisual', contractStatus: 'Em análise',
    firstDue: dateOnly(12), firstValue: 3000, firstPaid: false, secondDue: dateOnly(40),
    secondValue: 3000, secondPaid: false, totalValue: 6000, expenseId: 'expense-video',
    source: 'contract_platform', createdAt: timestamp(-5), updatedAt: timestamp(-1),
  })],
  ['financeDuplicateReviews', 'duplicate-demo-01', withTenant({
    status: 'pending', incomingName: 'Estudio Exemplo LTDA (Demo)',
    incomingCpfCnpj: '11.111.111/0000-11', incomingContractId: 'CTR-DEMO-004-B',
    incomingContract: { totalValue: 6000, role: 'Prestador PJ' },
    possibleContractorId: 'contractor-demo-02', possibleName: 'Estúdio Exemplo (Demo)',
    similarity: 0.94, createdAt: timestamp(-1),
  })],

  ['communication_campaigns', 'communication-demo-01', withTenant({
    type: 'supporter_profile_completion', templateName: 'demo_perfil',
    messagePreview: 'Olá, {{nome}}! Complete seu cadastro de demonstração.',
    audience: 'active_supporters_missing_church', totalRecipients: 2, status: 'completed_with_errors',
    accepted: 1, failed: 1, createdBy: adminUser.uid, createdByName: 'Marina Gestora (Demo)',
    createdAt: timestamp(-2), completedAt: timestamp(-2),
  })],
  ['assistant_notifications', 'notification-demo-01', withTenant({
    type: 'supporter_profile_completion', campaignId: 'communication-demo-01',
    personId: 'person-ana-02', personName: 'Diego Lima (Demo)', phone: '+55 61 90000-1002',
    templateName: 'demo_perfil', messagePreview: 'Mensagem fictícia de atualização cadastral.',
    status: 'read', messageId: 'wamid.demo.001', initialMissingChurch: true,
    attemptedAt: timestamp(-2), acceptedAt: timestamp(-2), deliveredAt: timestamp(-2),
    readAt: timestamp(-1), linkOpenedAt: timestamp(-1), createdAt: timestamp(-2),
  })],
  ['assistant_notifications', 'notification-demo-02', withTenant({
    type: 'supporter_profile_completion', campaignId: 'communication-demo-01',
    personId: 'person-whatsapp-01', personName: 'Helena Costa (Demo)', phone: '+55 61 90000-1006',
    templateName: 'demo_perfil', messagePreview: 'Mensagem fictícia de atualização cadastral.',
    status: 'failed', error: 'Falha simulada para demonstrar o acompanhamento.',
    initialMissingChurch: true, attemptedAt: timestamp(-2), createdAt: timestamp(-2),
  })],

  ['music_venues', 'venue-demo-01', withTenant({
    name: 'Nossa Senhora da Assunção - Águas Claras', type: 'parish', city: 'Brasília',
    instagramUsername: 'paroquia_demo', instagramUrl: 'https://example.invalid/paroquia-demo',
    officialSourceUrl: 'https://example.invalid/fonte-oficial-demo',
    verificationStatus: 'verified_from_archdiocese', performanceStatus: 'not_performed',
    address: 'Endereço fictício — Águas Claras/DF',
  })],
  ['music_venues', 'venue-demo-02', withTenant({
    name: 'Capela Santa Clara (Demo)', type: 'chapel', city: 'Brasília',
    officialSourceUrl: 'https://example.invalid/fonte-capela-demo',
    verificationStatus: 'verified_via_parent_parish', performanceStatus: 'performed',
    address: 'Endereço fictício — Areal/DF',
  })],
  ['music_event_candidates', 'music-event-demo-01', withTenant({
    title: 'Encontro musical comunitário (Demo)', venueName: 'Nossa Senhora da Assunção - Águas Claras',
    venueType: 'parish', city: 'Brasília', startsAt: timestamp(7, 20),
    address: 'Endereço fictício — Águas Claras/DF', eventType: 'show',
    summary: 'Evento fictício para demonstrar o monitoramento.',
    sourceUrl: 'https://example.invalid/evento-demo', confidence: 0.91, status: 'pending',
    performanceStatus: 'not_performed',
  })],
  ['music_monitor_runs', 'music-run-demo-01', withTenant({
    startedAt: timestamp(-1, 8), finishedAt: timestamp(-1, 8), status: 'completed',
    venuesChecked: 2, candidatesFound: 1, errors: 0,
  })],
  ['sunday_mass_schedules', 'sunday-arq-648', withTenant({
    communityId: 'arq-648', communityName: 'Nossa Senhora da Assunção - Águas Claras',
    communityType: 'parish', region: 'Águas Claras', address: 'Endereço fictício — Águas Claras/DF',
    sundayTimes: ['08:00', '10:00', '19:00'], sourceType: 'manual',
    sourceUrl: 'https://example.invalid/horarios-demo', status: 'verified', latitude: -15.839, longitude: -48.028,
  })],
  ['sunday_mobilizations', 'mobilization-arq-648', withTenant({
    communityId: 'arq-648', assignments: [
      { personId: 'person-ana-01', personType: 'supporter', name: 'Carla Souza (Demo)', phone: '+55 61 90000-1001', collaborationType: 'volunteer', team: 'ulissis' },
      { personId: 'source-lider-ana', personType: 'leader', name: 'Ana Liderança (Demo)', phone: '+55 61 90000-0101', collaborationType: 'volunteer', team: 'ulissis' },
    ],
  })],
  ['weekday_mass_schedules', 'weekday-arq-648', withTenant({
    communityId: 'arq-648', communityName: 'Nossa Senhora da Assunção - Águas Claras',
    communityType: 'parish', region: 'Águas Claras', address: 'Endereço fictício — Águas Claras/DF',
    weekdayMasses: { monday: ['19:00'], tuesday: ['19:00'], wednesday: ['19:00'], thursday: ['19:00'], friday: ['19:00'], saturday: ['08:00'] },
    sourceType: 'manual', sourceUrl: 'https://example.invalid/horarios-semana-demo', status: 'verified', confidence: 1,
  })],

  ['tseRaResults2026', 'demo-8-1234-aguas-claras', withSeed({
    candidateNumber: '1234', officeCode: '8', ra: 'Águas Claras', votes: 1842,
    source: 'Dados fictícios para desenvolvimento',
  })],
  ['tseRaResults2026', 'demo-8-1234-ceilandia', withSeed({
    candidateNumber: '1234', officeCode: '8', ra: 'Ceilândia', votes: 2764,
    source: 'Dados fictícios para desenvolvimento',
  })],
  ['tseRaResults2026', 'demo-8-1234-taguatinga', withSeed({
    candidateNumber: '1234', officeCode: '8', ra: 'Taguatinga', votes: 2139,
    source: 'Dados fictícios para desenvolvimento',
  })],

  ['auditLogs', 'audit-demo-01', withTenant({
    action: 'dev_seed_applied', actorId: adminUser.uid, actorName: 'Script de desenvolvimento',
    entityType: 'tenant', entityId: TENANT_ID, createdAt: timestamp(),
    summary: 'Dados fictícios idempotentes carregados no emulador local.',
  })],
];

const writer = db.bulkWriter();
for (const [collectionName, id, data] of documents) {
  writer.set(db.collection(collectionName).doc(id), data);
}
await writer.close();

const counts = documents.reduce((result, [collectionName]) => {
  result[collectionName] = (result[collectionName] || 0) + 1;
  return result;
}, {});

console.log('\nDados fictícios carregados somente nos emuladores locais.');
console.log(`Projeto: ${PROJECT_ID}`);
console.log(`Tenant: ${TENANT_ID}`);
console.log(`Documentos: ${documents.length + 3} (incluindo 3 perfis de usuário)`);
console.log(`Coleções: ${Object.keys(counts).length + 1}`);
console.log('\nLogins de teste (senha comum: Demo@123456):');
console.log('  Administrador: admin@demo.local');
console.log('  Liderança:     lider@demo.local');
console.log('  Território:    territorio@demo.local');
console.log('\nAbra http://127.0.0.1:5173/ para testar o sistema.');
