// @ts-nocheck
import {requireLegacyMandatoBoundary,requireLegacyMandatoGlobal} from './mandato-authorization';
import { integrationSecretValue, integrationSecretBindings } from './integration-credentials';
import { createHash } from 'node:crypto';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getFunctions as getAdminFunctions } from 'firebase-admin/functions';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { catholicCommunities } from './catholic-communities-data';

const openAiKey = defineSecret('OPENAI_API_KEY');
export const metaToken = defineSecret('META_ACCESS_TOKEN');
const metaInstagramToken = defineSecret('META_INSTAGRAM_ACCESS_TOKEN');
const metaUserId = defineSecret('META_IG_USER_ID');
// createPerson também atende ações do WhatsApp, portanto mantém os dois
// segredos disponíveis. As funções exclusivas do monitor usam apenas o token
// do Instagram para que uma renovação do WhatsApp não interrompa a auditoria.
export const musicMonitorSecrets = [openAiKey, metaToken, metaInstagramToken, metaUserId];
const region = 'southamerica-east1';
const timeZone = 'America/Sao_Paulo';
const runtimeServiceAccount =
  'firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com';

const clean = (value = '') => String(value)
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&#8211;|&ndash;/gi, '–')
  .replace(/&#8212;|&mdash;/gi, '—')
  .replace(/&#(\d+);/g, (_match, number) => String.fromCharCode(Number(number)))
  .replace(/\s+/g, ' ')
  .trim();

const idFor = (...parts: string[]) => createHash('sha256')
  .update(parts.join('|'))
  .digest('hex')
  .slice(0, 40);

const normalizeUsername = (value = '') => value
  .replace(/^@/, '')
  .replace(/\?.*$/, '')
  .replace(/\/$/, '')
  .toLowerCase()
  .trim();

const matchingWords = (value = '') => clean(value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('pt-BR')
  .replace(/\b(?:paroquia|santuario|arquidiocesano|catedral|metropolitana|capela|comunidade|area|pastoral|igreja|da|de|do|das|dos|e)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .split(/\s+/)
  .filter((word) => word.length > 2);

const matchingKey = (value = '') => matchingWords(value).join(' ');

const addressWords = (value = '') => matchingWords(value).filter((word) =>
  !/^(?:brasilia|distrito|federal|setor|quadra|lote|area|especial|conjunto|norte|sul|modulo|sem)$/.test(word)
  && !/^\d+$/.test(word),
);

const currentCatholicEventsSource =
  'https://brasiliacomcriancas.com.br/calendario-de-festas-juninas-em-brasilia-2026/';
const verifiedInstagramOverrides = new Map<string, any>([
  // Capelas com perfil próprio confirmado por nome, localidade e vínculo paroquial.
  ['arq-532-capela-1', { username: 'pnsfatimabsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-564-capela-1', { username: 'capelanossasenhoradelourdesbsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-584-capela-1', { username: 'capelasgiannaberetta', confirmationMethod: 'google_verified_name_location' }],
  ['arq-605-capela-1', { username: 'capela_saovicentedepaulogama', confirmationMethod: 'google_verified_name_location' }],
  ['arq-605-capela-3', { username: 'capelasaojose.pss', confirmationMethod: 'google_verified_name_location' }],
  ['arq-606-capela-1', { username: 'saoluisgonzaga.cem', confirmationMethod: 'google_verified_name_location' }],
  ['arq-607-capela-1', { username: 'capelasaofrancisco', confirmationMethod: 'google_verified_name_location' }],
  ['arq-619-capela-1', { username: 'capelasantoantonio.sobradinho', confirmationMethod: 'google_verified_name_location' }],
  ['arq-626-capela-1', { username: 'capela.mae.da.divina.graca', confirmationMethod: 'google_verified_name_location' }],
  ['arq-627-capela-1', { username: 'igreja_nsc_samambaia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-637-capela-4', { username: 'saojosepslo', confirmationMethod: 'google_verified_name_location' }],
  ['arq-638-capela-1', { username: 'capelarainhadapaz22', confirmationMethod: 'google_verified_name_location' }],
  ['arq-643-capela-1', { username: 'saogeraldo7', confirmationMethod: 'google_verified_name_location' }],
  ['arq-646-capela-1', { username: 'capelasantosanjoss', confirmationMethod: 'google_verified_name_location' }],
  ['arq-664-capela-1', { username: 'nossasenhoradefatimarf2', confirmationMethod: 'google_verified_name_location' }],
  ['arq-664-capela-3', { username: 'aparecidacaub2', confirmationMethod: 'google_verified_name_location' }],
  ['arq-664-capela-4', { username: 'capelasaofrancisco.rf2', confirmationMethod: 'google_verified_name_location' }],
  ['arq-664-capela-7', { username: 'capelasaojoserf2', confirmationMethod: 'google_verified_name_location' }],
  ['arq-673-capela-1', { username: 'capela.stmj', confirmationMethod: 'google_verified_name_location' }],
  ['arq-674-capela-1', { username: 'capela_stoagostinho', confirmationMethod: 'google_verified_name_location' }],
  ['arq-675-capela-2', { username: 'capelaimaculada_pnsa', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4450-capela-1', { username: 'scj.rkcapela', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4450-capela-2', { username: 'cnsf.rc', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4455-capela-1', { username: 'slmurialdo', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4461-capela-1', { username: 'acapelansaparecida', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4461-capela-2', { username: 'capela_n.srosamistica', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4461-capela-3', { username: 'capelaicmaria', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4461-capela-4', { username: 'capelasaosebastiaoplanaltinadf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-7860-capela-2', { username: 'comunidadesantacruz1', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1826-capela-1', { username: 'c.nsdaestrada.ofmconv', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1826-capela-3', { username: 'csaobenedito', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1826-capela-5', { username: 'c.imaculadaconceica.ofmconv', confirmationMethod: 'google_verified_name_location' }],
  ['arq-614', { username: 'nsrf_sobradinho' }],
  ['arq-543', { username: 'pnsnazarelagosul' }],
  ['arq-656', { username: 'paroquiasaojose.vp' }],
  ['arq-604', { username: 'paroquiasantissimatrindadegama' }],
  ['arq-573', { username: 'paroquiasaosebastiaodf' }],
  ['arq-579', { username: 'pnsc_taguatinga' }],
  ['arq-597', { username: 'perpetuosocorro.cap' }],
  ['arq-571', { username: 'sagrada.familia_tag' }],
  ['arq-629', { username: 'pnsadf' }],
  ['arq-576', { username: 'saojudasbrasilia' }],
  ['arq-572', { username: 'psvp.tagua' }],
  ['arq-647', { username: 'psjpii_' }],
  ['arq-1623', { username: 'paroquiamangueiral' }],
  ['arq-669', { username: 'paroquiadaprovidencia' }],
  ['arq-616', { username: 'pnsafercal' }],
  ['arq-4438', { username: 'psasgalvao' }],
  ['arq-488', { username: 'santoantonioasasul' }],
  ['arq-553', { username: 'paroquiadoverbodivino' }],
  ['arq-640', { username: 'rosario_lagosul26' }],
  ['arq-658', { username: 'pnsdasvitorias' }],
  ['arq-607', { username: 'paroquianossasenhora.carmo' }],
  ['arq-610', { username: 'paroquia_nsa_aparecida' }],
  ['arq-4450', { username: 'nsca.paroquia' }],
  ['arq-540', { username: 'paroquiabomjesusbsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-539', { username: 'catedralbrasilia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1833', { username: 'pnsfatimabsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-555', { username: 'maedadivinamisericordiabsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1793', { username: 'auxiliadoracomel', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4528', { username: 'senhoradapaz', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4535', { username: 'pnsdoresdf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4455', { username: 'nsradefatima_pascom', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1462', { username: 'paroquiapainosso', confirmationMethod: 'google_verified_name_location' }],
  ['arq-3403', { username: 'paroquiaassuncaoaguasclaras', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1812', { username: 'psaorafael', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4518', { username: 'rainhadapazoctogonal', confirmationMethod: 'google_verified_name_location' }],
  ['arq-501', { username: 'paroquiasantacruzesantaedwiges', confirmationMethod: 'google_verified_name_location' }],
  ['arq-1067', { username: 'santateresinhacruzeiro', confirmationMethod: 'google_verified_name_location' }],
  ['arq-532', { username: 'pnsfatimabsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-537', { username: 'santissimobsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4544', { username: 'paroquiasaobentodf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-529', { username: 'paroquiasaocamilodf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4539', { username: 'psjosam', confirmationMethod: 'google_verified_name_location' }],
  ['arq-558', { username: 'paroquiasjocandanga', confirmationMethod: 'google_verified_name_location' }],
  ['arq-535', { username: 'psaopio', confirmationMethod: 'google_verified_name_location' }],
  ['arq-4531', { username: 'pssebastiao_eng', confirmationMethod: 'google_verified_name_location' }],
  ['arq-560', { username: 'pnsed', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-565', { username: 'paroquiasaojose.lc', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-569', { username: 'santateresinhataguatinga', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-589', { username: 'sagrado.coracao', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-590', { username: 'paroquiasaopedropsul', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-591', { username: 'psmsl.ofm', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-593', { username: 'psaofranciscodeassis', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-609', { username: 'paroquiaimaculadagama', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-618', { username: 'paroquia.bjm', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-620', { username: 'psjemdf', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-624', { username: 'santaluzia13', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-630', { username: 'pmariadenazare', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-649', { username: 'paroquiabja', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-659', { username: 'pnse_vp', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-666', { username: 'paroq.sagradafamiliadenazare', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-670', { username: 'psrc_df', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-672', { username: 'paroquiasaovicentedepaulo_', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-676', { username: 'paroquiadivinodf', sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/', confirmationMethod: 'exact_name_and_address' }],
  ['arq-561', { username: 'pspa_arqbrasilia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-562', { username: 'santissimanaweb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-563', { username: 'paroquiamaria', confirmationMethod: 'google_verified_name_location' }],
  ['arq-564', { username: 'divinorog', confirmationMethod: 'google_verified_name_location' }],
  ['arq-570', { username: 'perpetuosocorrodf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-577', { username: 'alosaojose', confirmationMethod: 'google_verified_name_location' }],
  ['arq-578', { username: 'saojoaobatistataguatinga', confirmationMethod: 'google_verified_name_location' }],
  ['arq-580', { username: 'pnslourdes_df', confirmationMethod: 'google_verified_name_location' }],
  ['arq-587', { username: 'p.senhorbomjesus', confirmationMethod: 'google_verified_name_location' }],
  ['arq-588', { username: 'santissimacei', confirmationMethod: 'google_verified_name_location' }],
  ['arq-594', { username: 'psfranciscocsul', confirmationMethod: 'google_verified_name_location' }],
  ['arq-595', { username: 'paroquiadaressurreicao', confirmationMethod: 'google_verified_name_location' }],
  ['arq-598', { username: 'paroquialourdes', confirmationMethod: 'google_verified_name_location' }],
  ['arq-599', { username: 'nsenhoradapaz', confirmationMethod: 'google_verified_name_location' }],
  ['arq-600', { username: 'nsnatividade', confirmationMethod: 'google_verified_name_location' }],
  ['arq-601', { username: 'pnsg.oficial', confirmationMethod: 'google_verified_name_location' }],
  ['arq-602', { username: 'paroquiaassuncaoceilandia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-603', { username: 'paroquia_cristorei', confirmationMethod: 'google_verified_name_location' }],
  ['arq-605', { username: 'saosebastiaogama', confirmationMethod: 'google_verified_name_location' }],
  ['arq-606', { username: 'matrizsjbgama', confirmationMethod: 'google_verified_name_location' }],
  ['arq-608', { username: 'pnsfatimagamadf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-611', { username: 'auxiliadoradoscristaos', confirmationMethod: 'google_verified_name_location' }],
  ['arq-612', { username: 'paroquiansgracasgcoloradodf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-615', { username: 'comunica.imaculada', confirmationMethod: 'google_verified_name_location' }],
  ['arq-617', { username: 'paroquiadivinoespiritosantonc', confirmationMethod: 'google_verified_name_location' }],
  ['arq-622', { username: 'pnsaparecida.sob2', confirmationMethod: 'google_verified_name_location' }],
  ['arq-623', { username: 'psiloyola', confirmationMethod: 'google_verified_name_location' }],
  ['arq-625', { username: 'psaojose', confirmationMethod: 'google_verified_name_location' }],
  ['arq-626', { username: 'psje.sam', confirmationMethod: 'google_verified_name_location' }],
  ['arq-627', { username: 'pnsfatimasamambaia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-631', { username: 'paroquiajesusdenazarebsb', confirmationMethod: 'google_verified_name_location' }],
  ['arq-633', { username: 'santuariomeninojesus', confirmationMethod: 'google_verified_name_location' }],
  ['arq-634', { username: 'pssbrazx', confirmationMethod: 'google_verified_name_location' }],
  ['arq-636', { username: 'psjbrazlandia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-637', { username: 'paroquiaslo', confirmationMethod: 'google_verified_name_location' }],
  ['arq-638', { username: 'paroquiascsf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-639', { username: 'sagradoscoracoesjesusemaria', confirmationMethod: 'google_verified_name_location' }],
  ['arq-643', { username: 'paroquia.maeaparecida', confirmationMethod: 'google_verified_name_location' }],
  ['arq-646', { username: 'paroquiacristoredentorssdf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-648', { username: 'paroquiaassuncaoaguasclaras', confirmationMethod: 'google_verified_name_location' }],
  ['arq-652', { username: 'pnsauxiliadora.brasilia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-653', { username: 'saomiguelrf1', confirmationMethod: 'google_verified_name_location' }],
  ['arq-654', { username: 'paroquiasaodomingossavio', confirmationMethod: 'google_verified_name_location' }],
  ['arq-655', { username: 'saofranciscovp', confirmationMethod: 'google_verified_name_location' }],
  ['arq-660', { username: 'psmarecanto', confirmationMethod: 'google_verified_name_location' }],
  ['arq-663', { username: 'psfdeassis', confirmationMethod: 'google_verified_name_location' }],
  ['arq-665', { username: 'paroquiasantamaededeus', confirmationMethod: 'google_verified_name_location' }],
  ['arq-673', { username: 'paroquia_ssebastiaodf', confirmationMethod: 'google_verified_name_location' }],
  ['arq-674', { username: 'pns.nazare', confirmationMethod: 'google_verified_name_location' }],
  ['arq-675', { username: 'pascom_pnsa', confirmationMethod: 'google_verified_name_location' }],
  ['arq-7867', { username: 'guadadacei', confirmationMethod: 'google_verified_name_location' }],
  ['arq-581', { username: 'pnsfatima', confirmationMethod: 'google_verified_name_location' }],
  ['arq-582', { username: 'icm.paroquia', confirmationMethod: 'google_verified_name_location' }],
  ['arq-621', { username: 'pnsmaedosmigrantes', confirmationMethod: 'google_verified_name_location' }],
].map(([id, data]) => [id, {
  ...data,
  sourceUrl: data.sourceUrl || (data.confirmationMethod === 'google_verified_name_location'
    ? `https://www.instagram.com/${data.username}/`
    : currentCatholicEventsSource),
  profileName: null,
  profileBiography: null,
  confirmationMethod: data.confirmationMethod || 'current_event_publication',
}]));

function locationMatchScore(community: any, row: any) {
  const sourceAddress = String(row?.endereco || '');
  const sourceKey = matchingKey(sourceAddress);
  const regionKey = matchingKey(community.region || '');
  const regionMatch = regionKey && sourceKey.includes(regionKey);
  const postalCodes = (value: string) => [...value.matchAll(/\b(\d{5})[-.]?(\d{3})\b/g)]
    .map((match) => `${match[1]}${match[2]}`);
  const sourcePostals = new Set(postalCodes(sourceAddress));
  const postalMatch = postalCodes(String(community.address || '')).some((code) => sourcePostals.has(code));
  const communityAddressWords = new Set(addressWords(`${community.address || ''}`));
  const overlap = addressWords(sourceAddress).filter((word) => communityAddressWords.has(word)).length;
  if (postalMatch) return 100 + overlap;
  if (regionMatch) return 50 + overlap;
  if (overlap >= 2) return overlap;
  return 0;
}

async function inspectInstagramProfile(username: string) {
  const fields = `business_discovery.username(${username}){id,username,name,biography,website}`;
  const url = new URL(`https://graph.facebook.com/v25.0/${(await integrationSecretValue(metaUserId))}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', (await integrationSecretValue(metaInstagramToken)));
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as any;
  if (!response.ok || !payload?.business_discovery) return null;
  return payload.business_discovery;
}

async function discoverAdditionalInstagrams() {
  const sourceUrl = 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/';
  const html = await fetchText(sourceUrl);
  const rows = [...html.matchAll(/<script type="application\/json" class="hm-json">([\s\S]*?)<\/script>/gi)]
    .flatMap((match) => {
      try {
        const row = JSON.parse(match[1]);
        return row?.instagram ? [{ ...row, instagram: normalizeUsername(row.instagram) }] : [];
      } catch { return []; }
    });
  const profileCache = new Map<string, any>();
  const discovered = new Map<string, any>();
  for (const community of catholicCommunities) {
    // O diretório secundário não distingue com segurança uma capela de sua
    // paróquia quando os nomes se repetem. Capelas só entram por confirmação
    // explícita acima; caso contrário usam o perfil verificado da responsável.
    if (community.type !== 'parish') continue;
    const sameName = rows.filter((row) => matchingKey(row.nome) === matchingKey(community.name));
    if (!sameName.length) continue;
    const ranked = sameName.map((row) => ({ row, score: locationMatchScore(community, row) }))
      .sort((a, b) => b.score - a.score);
    if (!ranked[0].score || ranked[0].score === ranked[1]?.score) continue;
    const candidate = ranked[0].row;
    const username = candidate.instagram;
    if (!profileCache.has(username)) {
      try {
        profileCache.set(username, await inspectInstagramProfile(username));
      } catch {
        profileCache.set(username, null);
      }
    }
    const profile = profileCache.get(username);
    if (profile) {
      const venueWords = [...new Set(matchingWords(community.name))];
      const profileWords = new Set(matchingWords(`${profile.name || ''} ${profile.biography || ''} ${profile.website || ''}`));
      const matchingCount = venueWords.filter((word) => profileWords.has(word)).length;
      const requiredMatches = Math.min(2, venueWords.length);
      if (matchingCount < requiredMatches) continue;
    }
    discovered.set(community.id, {
      username,
      sourceUrl,
      profileName: profile?.name || null,
      profileBiography: profile?.biography || null,
      confirmationMethod: profile ? 'public_profile' : 'exact_name_and_address',
    });
  }
  return discovered;
}

async function ensureAdmin(request: any) {
  if (!request.auth?.uid)
    throw new HttpsError('unauthenticated', 'Entre no sistema para continuar.');
  const profile = await getFirestore().collection('users').doc(request.auth.uid).get();
  await requireLegacyMandatoBoundary(getFirestore(),request.auth.uid,typeof request.data?.tenantId==='string'?request.data.tenantId:undefined);
  await requireLegacyMandatoGlobal(getFirestore());
  if (!profile.exists || profile.data()?.active !== true || profile.data()?.role !== 'admin')
    throw new HttpsError('permission-denied', 'Somente administradores podem gerenciar a auditoria musical.');
}

async function ensureMasterAdmin(request: any) {
  await ensureAdmin(request);
  const email = String(request.auth?.token?.email || '').trim().toLowerCase();
  if (email !== 'gabrielols381@gmail.com')
    throw new HttpsError('permission-denied', 'Somente o administrador master pode acessar e executar a auditoria musical.');
}

async function fetchText(url: string) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'UlissisMusicAgenda/1.0' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Fonte oficial respondeu ${response.status}: ${url}`);
  return response.text();
}

async function importOfficialDirectoryLegacy() {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const runRef = db.collection('music_monitor_runs').doc();
  await runRef.set({
    kind: 'instagram_sources',
    mode: 'directory',
    status: 'running',
    startedAt: FieldValue.serverTimestamp(),
  });
  const links: string[] = [];
  for (let page = 1; page <= 3; page += 1) {
    const url = new URL('https://arqbrasilia.com.br/wp-json/wp/v2/search');
    url.searchParams.set('per_page', '100');
    url.searchParams.set('page', String(page));
    url.searchParams.set('type', 'post');
    url.searchParams.set('subtype', 'gd_place');
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      if (response.status === 400 && page > 1) break;
      throw new Error(`Diretório oficial respondeu ${response.status}`);
    }
    const rows = await response.json() as any[];
    links.push(...rows.map((row) => row.url).filter((value) =>
      /^https:\/\/arqbrasilia\.com\.br\/todas_paroquias\//i.test(value),
    ));
    if (rows.length < 100) break;
  }

  const uniqueLinks = [...new Set(links)];
  let verified = 0;
  let withoutInstagram = 0;
  let chapels = 0;
  let errors = 0;
  const seenVenueIds = new Set<string>();
  for (let index = 0; index < uniqueLinks.length; index += 25) {
    await Promise.all(uniqueLinks.slice(index, index + 25).map(async (sourceUrl) => {
      try {
        const detail = await fetchText(sourceUrl);
        const heading = detail.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
          ?? detail.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
          ?? 'Paróquia';
        const name = clean(heading).replace(/\s+[–|-]\s+Arquidiocese.*$/i, '');
        const text = clean(detail);
        const instagramMatch = detail.match(
          /geodir-field-instagram[\s\S]{0,900}?(?:href=["'][^"']*)?(?:https?:\/\/)?(?:www\.)?(?:instagram|instragram)\.com\/([A-Za-z0-9._]+)/i,
        );
        const username = normalizeUsername(instagramMatch?.[1] ?? '');
        const city = clean(detail.match(
          /(?:Brasília\s*-\s*DF|Ceilândia|Taguatinga|Planaltina|Sobradinho|Gama|Guará|Samambaia|Recanto das Emas|Santa Maria|São Sebastião|Paranoá|Núcleo Bandeirante|Riacho Fundo|Águas Claras|Vicente Pires)/i,
        )?.[0] ?? 'Distrito Federal');
        const venueId = idFor('parish', sourceUrl);
        seenVenueIds.add(venueId);
        const venueRef = db.collection('music_venues').doc(venueId);
        const venueExists = (await venueRef.get()).exists;
        await venueRef.set({
          name,
          type: 'parish',
          city,
          officialSourceUrl: sourceUrl,
          instagramUsername: username || null,
          instagramUrl: username ? `https://www.instagram.com/${username}/` : null,
          verificationStatus: username ? 'verified_from_archdiocese' : 'missing',
          verificationEvidenceUrl: sourceUrl,
          verificationNote: username
            ? 'Instagram publicado no cadastro oficial da Arquidiocese de Brasília.'
            : 'Nenhum Instagram foi publicado no cadastro oficial da Arquidiocese de Brasília.',
          verificationCheckedAt: FieldValue.serverTimestamp(),
          ...(!venueExists ? { performanceStatus: 'unknown' } : {}),
          active: true,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        if (username) verified += 1;
        else withoutInstagram += 1;

        const chapelField = detail.match(
          /geodir-field-nome_e_endereo_das_capelas[^>]*>([\s\S]*?)<\/div>/i,
        )?.[1] ?? '';
        const chapelText = clean(chapelField).replace(/^Capelas?:\s*/i, '');
        const chapelNames = chapelText
          .split(/\s*[/|•;]\s*/)
          .map((item) => item.replace(/^Capela\s+/i, '').trim())
          .filter((item) => item.length > 3 && item.length < 100);
        for (const chapelName of [...new Set(chapelNames)]) {
          const chapelId = idFor('chapel', venueId, chapelName);
          seenVenueIds.add(chapelId);
          const chapelRef = db.collection('music_venues').doc(chapelId);
          const chapelExists = (await chapelRef.get()).exists;
          await chapelRef.set({
            name: `Capela ${chapelName}`,
            type: 'chapel',
            city,
            parentParishId: venueId,
            officialSourceUrl: sourceUrl,
            instagramUsername: username || null,
            instagramUrl: username ? `https://www.instagram.com/${username}/` : null,
            verificationStatus: username ? 'verified_via_parent_parish' : 'missing',
            verificationEvidenceUrl: sourceUrl,
            verificationNote: username
              ? 'Usa o perfil oficial da paróquia responsável, conforme o cadastro da Arquidiocese de Brasília.'
              : 'A paróquia responsável não possui Instagram publicado no cadastro oficial.',
            verificationCheckedAt: FieldValue.serverTimestamp(),
            ...(!chapelExists ? { performanceStatus: 'unknown' } : {}),
            active: true,
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
          chapels += 1;
        }
      } catch (error) {
        errors += 1;
        await db.collection('music_monitor_errors').add({
          stage: 'directory',
          sourceUrl,
          message: error instanceof Error ? error.message : String(error),
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    }));
  }
  const existing = await db.collection('music_venues').get();
  let stale = 0;
  for (let index = 0; index < existing.docs.length; index += 400) {
    const batch = db.batch();
    for (const doc of existing.docs.slice(index, index + 400)) {
      if (!seenVenueIds.has(doc.id)) {
        stale += 1;
        batch.set(doc.ref, { active: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    }
    await batch.commit();
  }
  const result = {
    parishes: uniqueLinks.length,
    chapels,
    totalVenues: uniqueLinks.length + chapels,
    verifiedParishes: verified,
    parishesWithoutInstagram: withoutInstagram,
    errors,
    stale,
  };
  await runRef.set({
    status: errors ? 'completed_with_errors' : 'completed',
    completedAt: FieldValue.serverTimestamp(),
    result,
  }, { merge: true });
  return result;
}

async function importOfficialDirectory() {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const runRef = db.collection('music_monitor_runs').doc();
  await runRef.set({
    kind: 'instagram_sources',
    mode: 'directory',
    status: 'running',
    startedAt: FieldValue.serverTimestamp(),
  });

  const directoryRows: any[] = [];
  for (let page = 1; page <= 3; page += 1) {
    const url = new URL('https://arqbrasilia.com.br/wp-json/wp/v2/search');
    url.searchParams.set('per_page', '100');
    url.searchParams.set('page', String(page));
    url.searchParams.set('type', 'post');
    url.searchParams.set('subtype', 'gd_place');
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      if (response.status === 400 && page > 1) break;
      throw new Error(`Diretório oficial respondeu ${response.status}`);
    }
    const rows = await response.json() as any[];
    directoryRows.push(...rows.filter((row) =>
      /^https:\/\/arqbrasilia\.com\.br\/todas_paroquias\//i.test(row.url),
    ));
    if (rows.length < 100) break;
  }

  const officialById = new Map<string, any>();
  let errors = 0;
  for (let index = 0; index < directoryRows.length; index += 20) {
    await Promise.all(directoryRows.slice(index, index + 20).map(async (row) => {
      try {
        const detail = await fetchText(row.url);
        const instagramMatch = detail.match(
          /geodir-field-instagram[\s\S]{0,900}?(?:href=["'][^"']*)?(?:https?:\/\/)?(?:www\.)?(?:instagram|instragram)\.com\/([A-Za-z0-9._]+)/i,
        );
        officialById.set(`arq-${row.id}`, {
          sourceUrl: row.url,
          username: normalizeUsername(instagramMatch?.[1] ?? ''),
        });
      } catch (error) {
        errors += 1;
        await db.collection('music_monitor_errors').add({
          stage: 'directory',
          sourceUrl: row.url,
          message: error instanceof Error ? error.message : String(error),
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    }));
  }

  let additionalByCommunityId = new Map<string, any>();
  try {
    additionalByCommunityId = await discoverAdditionalInstagrams();
  } catch (error) {
    errors += 1;
    await db.collection('music_monitor_errors').add({
      stage: 'secondary_directory',
      sourceUrl: 'https://www.liriocatolico.com.br/horario_missa/cidade/brasilia-df/',
      message: error instanceof Error ? error.message : String(error),
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  const [peopleSnapshot, sourcesSnapshot, usersSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
    db.collection('users').get(),
  ]);
  const coveredCommunityIds = new Set<string>();
  const addCovered = (data: any) => {
    const communityId = String(data?.churchCommunityId || '');
    if (communityId) coveredCommunityIds.add(communityId);
  };
  peopleSnapshot.docs.forEach((doc) => {
    const data = doc.data();
    if (data.status === 'active' && data.participation === 'supporter') addCovered(data);
  });
  sourcesSnapshot.docs.forEach((doc) => {
    const data = doc.data();
    if (data.active === true && data.type === 'leader') addCovered(data);
  });
  usersSnapshot.docs.forEach((doc) => {
    const data = doc.data();
    if (data.active === true && data.role === 'leader') addCovered(data);
  });

  const activeIds = new Set<string>();
  let verifiedParishes = 0;
  let verifiedChapelsViaParent = 0;
  let missingParishes = 0;
  let missingChapels = 0;
  for (let index = 0; index < catholicCommunities.length; index += 400) {
    const batch = db.batch();
    for (const community of catholicCommunities.slice(index, index + 400)) {
      if (community.type === 'pastoral_area') continue;
      activeIds.add(community.id);
      const parentId = community.type === 'chapel'
        ? community.id.match(/^(arq-\d+)-capela-/)?.[1] || ''
        : community.id;
      const official = officialById.get(parentId);
      const directAdditional = verifiedInstagramOverrides.get(community.id)
        || additionalByCommunityId.get(community.id);
      const parentAdditional = community.type === 'chapel'
        ? (verifiedInstagramOverrides.get(parentId)
          || additionalByCommunityId.get(parentId))
        : null;
      const additional = directAdditional || parentAdditional;
      const username = additional?.username || official?.username || '';
      const directSecondaryProfile = Boolean(directAdditional?.username);
      const inheritedSecondaryProfile = Boolean(
        community.type === 'chapel'
        && !directAdditional?.username
        && parentAdditional?.username,
      );
      const isParish = community.type === 'parish';
      const hasMusicTeam = coveredCommunityIds.has(community.id);
      if (username && isParish) verifiedParishes += 1;
      else if (username) verifiedChapelsViaParent += 1;
      else if (isParish) missingParishes += 1;
      else missingChapels += 1;
      batch.set(db.collection('music_venues').doc(community.id), {
        name: community.name,
        type: community.type,
        city: community.region || 'Distrito Federal',
        address: community.address || null,
        parentParishId: community.type === 'chapel' ? parentId : null,
        parentParishName: community.parentParishName || null,
        officialSourceUrl: official?.sourceUrl || null,
        instagramUsername: username || null,
        instagramUrl: username ? `https://www.instagram.com/${username}/` : null,
        verificationStatus: username
          ? (directSecondaryProfile
            ? 'verified_external_directory'
            : (isParish ? 'verified_from_archdiocese' : 'verified_via_parent_parish'))
          : 'missing',
        verificationEvidenceUrl: additional?.sourceUrl || official?.sourceUrl || null,
        verificationNote: username
          ? (directSecondaryProfile
            ? (additional?.confirmationMethod === 'public_profile'
              ? `Perfil conferido pelo nome da comunidade e pela identificação pública do Instagram${additional?.profileName ? ` (${additional.profileName})` : ''}.`
              : (additional?.confirmationMethod === 'current_event_publication'
                ? 'Instagram publicado junto ao nome e ao endereço desta comunidade em programação católica atual do Distrito Federal.'
                : (additional?.confirmationMethod === 'google_verified_name_location'
                  ? 'Perfil confirmado por pesquisa pública, com nome da comunidade e localidade ou endereço conferidos.'
                  : 'Instagram publicado por diretório católico público, com nome exato da comunidade e endereço conferidos.')))
            : (inheritedSecondaryProfile
              ? 'Perfil oficial verificado da paróquia responsável por esta capela.'
              : (isParish
              ? 'Instagram publicado no cadastro oficial da Arquidiocese de Brasília.'
              : 'Perfil da paróquia responsável, publicado no cadastro oficial da Arquidiocese de Brasília.')))
          : 'Nenhum Instagram foi confirmado no cadastro oficial da paróquia responsável.',
        verificationCheckedAt: FieldValue.serverTimestamp(),
        performanceStatus: hasMusicTeam ? 'performed' : 'not_performed',
        performanceStatusSource: 'campaign_map',
        performanceStatusUpdatedAt: FieldValue.serverTimestamp(),
        active: true,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    await batch.commit();
  }

  const existing = await db.collection('music_venues').get();
  let stale = 0;
  for (let index = 0; index < existing.docs.length; index += 400) {
    const batch = db.batch();
    for (const doc of existing.docs.slice(index, index + 400)) {
      if (!activeIds.has(doc.id)) {
        stale += 1;
        batch.set(doc.ref, { active: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    }
    await batch.commit();
  }

  const result = {
    parishes: catholicCommunities.filter((item) => item.type === 'parish').length,
    chapels: catholicCommunities.filter((item) => item.type === 'chapel').length,
    totalVenues: activeIds.size,
    verifiedParishes,
    verifiedChapelsViaParent,
    verifiedBySecondaryDirectory: new Set([
      ...additionalByCommunityId.keys(),
      ...verifiedInstagramOverrides.keys(),
    ]).size,
    parishesWithoutInstagram: missingParishes,
    chapelsWithoutInstagram: missingChapels,
    performedLocations: coveredCommunityIds.size,
    notPerformedLocations: activeIds.size - coveredCommunityIds.size,
    errors,
    stale,
  };
  await runRef.set({
    status: errors ? 'completed_with_errors' : 'completed',
    completedAt: FieldValue.serverTimestamp(),
    result,
  }, { merge: true });
  return result;
}

async function deleteQueryInBatches(query: any) {
  const db = getFirestore();
  let deleted = 0;
  while (true) {
    const snapshot = await query.limit(400).get();
    if (snapshot.empty) break;
    const batch = db.batch();
    snapshot.docs.forEach((doc: any) => batch.delete(doc.ref));
    await batch.commit();
    deleted += snapshot.size;
  }
  return deleted;
}

async function resetImportedMusicEvents() {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const candidates = await db.collection('music_event_candidates').get();
  const agendaRefs = candidates.docs
    .map((doc) => String(doc.data().agendaEventId || `music-${doc.id}`))
    .filter(Boolean);
  let agendaEvents = 0;
  for (let index = 0; index < agendaRefs.length; index += 400) {
    const batch = db.batch();
    agendaRefs.slice(index, index + 400).forEach((id) => {
      batch.delete(db.collection('events').doc(id));
      agendaEvents += 1;
    });
    await batch.commit();
  }
  const candidateCount = await deleteQueryInBatches(db.collection('music_event_candidates'));
  const postCount = await deleteQueryInBatches(db.collection('music_source_posts'));
  await db.collection('music_monitor_config').doc('main').set({
    postsEnabled: false,
    sourceAuditRequired: true,
    resetAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { candidates: candidateCount, sourcePosts: postCount, agendaEvents };
}

async function listInstagramMedia(username: string, limit = 5) {
  const safeLimit = Math.max(1, Math.min(25, Number(limit) || 5));
  const fields = `business_discovery.username(${username}){id,username,media.limit(${safeLimit}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}}}`;
  const url = new URL(`https://graph.facebook.com/v25.0/${(await integrationSecretValue(metaUserId))}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', (await integrationSecretValue(metaInstagramToken)));
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as any;
  if (!response.ok)
    throw new Error(payload?.error?.message ?? `Instagram respondeu ${response.status}`);
  return payload?.business_discovery?.media?.data ?? [];
}

async function validateMetaConnection() {
  const url = new URL(`https://graph.facebook.com/v25.0/${(await integrationSecretValue(metaUserId))}`);
  url.searchParams.set('fields', 'id,username');
  url.searchParams.set('access_token', (await integrationSecretValue(metaInstagramToken)));
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as any;
  if (!response.ok)
    throw new Error(payload?.error?.message ?? `Instagram respondeu ${response.status}`);
  return payload;
}

async function validateBusinessDiscoveryConnection(username: string) {
  const fields = `business_discovery.username(${username}){id,username}`;
  const url = new URL(`https://graph.facebook.com/v25.0/${(await integrationSecretValue(metaUserId))}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', (await integrationSecretValue(metaInstagramToken)));
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as any;
  if (!response.ok || !payload?.business_discovery)
    throw new Error(payload?.error?.message ?? 'A Meta não liberou a consulta de perfis do Instagram.');
  return payload.business_discovery;
}

async function interpretPost({ venue, venueOptions, media, now }: any) {
  const content: any[] = [{
    type: 'input_text',
    text: `Hoje é ${now.toISOString()} (fuso America/Sao_Paulo). Esta publicação foi feita em ${media.timestamp || 'data não informada'}. Analise esta publicação inteira, inclusive as imagens do carrossel fornecidas. Perfil oficial: @${venue.instagramUsername}. Locais oficiais associados ao perfil: ${venueOptions.map((item: any) => item.name).join('; ')}. Extraia TODOS os eventos inequívocos anunciados nesta publicação, futuros ou já realizados: missas, festas, encontros, apresentações, retiros ou outros eventos católicos. Ignore horários regulares sem uma data identificável. Se o ano não estiver escrito, use o ano coerente com a data da publicação e o anúncio, sem transformar um evento passado em futuro. Em venue_name use exatamente um dos locais fornecidos quando for possível identificar; caso contrário use ${venue.name}. Retorne events=[] quando não houver evento com data e horário suficientemente claros. Legenda:\n${media.caption ?? ''}`,
  }];
  const imageFor = (item: any) => item?.media_type === 'VIDEO'
    ? item?.thumbnail_url
    : item?.media_url || item?.thumbnail_url;
  const imageUrls = [
    imageFor(media),
    ...((media.children?.data || []).map(imageFor)),
  ].filter(Boolean).slice(0, 5);
  for (const imageUrl of imageUrls)
    content.push({ type: 'input_image', image_url: imageUrl, detail: 'low' });
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${(await integrationSecretValue(openAiKey))}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5-mini',
      input: [{ role: 'user', content }],
      text: { format: {
        type: 'json_schema',
        name: 'parish_event',
        strict: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            events: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  title: { type: 'string' },
                  venue_name: { type: 'string' },
                  event_type: { type: 'string' },
                  starts_at: { type: 'string' },
                  ends_at: { type: ['string', 'null'] },
                  address: { type: ['string', 'null'] },
                  summary: { type: 'string' },
                  confidence: { type: 'integer', minimum: 0, maximum: 100 },
                },
                required: ['title', 'venue_name', 'event_type', 'starts_at', 'ends_at', 'address', 'summary', 'confidence'],
              },
            },
          },
          required: ['events'],
        },
      } },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const payload = await response.json() as any;
  if (!response.ok)
    throw new Error(payload?.error?.message ?? `IA respondeu ${response.status}`);
  const outputText = payload.output_text
    ?? payload.output?.flatMap((item: any) => item.content ?? [])
      .find((item: any) => item.type === 'output_text')?.text;
  if (!outputText) throw new Error('A IA não retornou o texto estruturado esperado.');
  return JSON.parse(outputText);
}

async function syncCompletedPerformances() {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const snapshot = await db.collection('events').where('source', '==', 'music_event_monitor').get();
  const venueIds = [...new Set(snapshot.docs
    .map((item) => item.data())
    .filter((event) => event.status === 'completed' && event.venueId)
    .map((event) => event.venueId))];
  if (!venueIds.length) return;
  const batch = db.batch();
  for (const venueId of venueIds) {
    batch.set(db.collection('music_venues').doc(String(venueId)), {
      performanceStatus: 'performed',
      lastPerformanceSyncAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await batch.commit();
}

type AuditResult = {
  locations: number;
  profiles: number;
  posts: number;
  postsPerProfile: number;
  eventsDetected: number;
  candidates: number;
  skipped: number;
  errors: number;
};

// Um perfil por tarefa mantém a execução curta e, com o limite da fila abaixo,
// evita rajadas que acionam o bloqueio de requisições do aplicativo na Meta.
const auditBatchSize = 1;

function isMetaRateLimit(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /application request limit|rate limit|too many requests|cota de requisi/i.test(message);
}

async function loadAuditGroups(selectedUsernames?: string[]) {
  const db = getFirestore();
  const venuesSnapshot = await db.collection('music_venues').where('active', '==', true).get();
  const venues = venuesSnapshot.docs
    .map((item) => ({ id: item.id, ...item.data() }))
    .filter((venue: any) => venue.instagramUsername && String(venue.verificationStatus).startsWith('verified'));
  const groups = new Map<string, any>();
  for (const venue of venues as any[]) {
    const group = groups.get(venue.instagramUsername) ?? { representative: venue, venues: [] };
    group.venues.push(venue);
    if (group.representative.type === 'chapel' && venue.type === 'parish')
      group.representative = venue;
    groups.set(venue.instagramUsername, group);
  }
  const selected = selectedUsernames?.length ? new Set(selectedUsernames) : null;
  const checkedAtMillis = (group: any) => {
    const checkedAt = group.representative?.lastCheckedAt;
    if (typeof checkedAt?.toMillis === 'function') return checkedAt.toMillis();
    const parsed = Date.parse(String(checkedAt || ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const groupList = [...groups.values()]
    .filter((group: any) => !selected || selected.has(group.representative.instagramUsername))
    .sort((left, right) => checkedAtMillis(left) - checkedAtMillis(right));
  return { venues, groupList };
}

async function processAuditBatch(runRef: any, groups: any[]): Promise<AuditResult> {
  const db = getFirestore();
  const now = new Date();

  let profiles = 0;
  let posts = 0;
  let eventsDetected = 0;
  let candidates = 0;
  let skipped = 0;
  let errors = 0;
  const processGroup = async (group: any) => {
    const venue = group.representative;
    let profileErrors = 0;
    try {
      const profileRef = db.collection('music_monitor_profiles')
        .doc(idFor('instagram', String(venue.instagramUsername).toLocaleLowerCase('pt-BR')));
      const profileSnapshot = await profileRef.get();
      const lastAnalyzedPostId = String(
        profileSnapshot.data()?.lastSeenInstagramPostId
        || (venue.lastCheckStatus === 'ok' ? venue.lastSeenInstagramPostId : '')
        || '',
      );
      const media = (await listInstagramMedia(venue.instagramUsername)).slice(0, 5);
      profiles += 1;
      for (const post of media) {
        // A lista da Meta vem da publicação mais nova para a mais antiga.
        // Ao alcançar o marcador, todo o restante já foi auditado.
        if (lastAnalyzedPostId && String(post.id) === lastAnalyzedPostId) {
          skipped += 1;
          break;
        }
        try {
          const publishedAt = new Date(post.timestamp);
          const postRef = db.collection('music_source_posts').doc(idFor('instagram', post.id));
          if ((await postRef.get()).exists) {
            skipped += 1;
            continue;
          }
          posts += 1;
          const parsed = await interpretPost({ venue, venueOptions: group.venues, media: post, now });
          await postRef.set({
            platform: 'instagram',
            platformPostId: post.id,
            venueId: venue.id,
            username: venue.instagramUsername,
            permalink: post.permalink,
            caption: post.caption ?? '',
            publishedAt: Timestamp.fromDate(publishedAt),
            analysis: parsed,
            firstSeenAt: FieldValue.serverTimestamp(),
            runId: runRef.id,
          });

          for (const event of Array.isArray(parsed.events) ? parsed.events : []) {
            eventsDetected += 1;
            // Leituras abaixo de 70% ficam registradas apenas para auditoria técnica
            // e não viram cards de evento para decisão.
            if (Number(event.confidence || 0) < 70) continue;
            const startsAt = new Date(event.starts_at);
            if (!Number.isFinite(startsAt.valueOf())) continue;
            const rawEndsAt = event.ends_at ? new Date(event.ends_at) : null;
            const endsAt = rawEndsAt && Number.isFinite(rawEndsAt.valueOf()) ? rawEndsAt : null;
            const normalizedVenueName = clean(event.venue_name || '').toLocaleLowerCase('pt-BR');
            const selectedVenue = group.venues.find((option: any) =>
              option.name.toLocaleLowerCase('pt-BR') === normalizedVenueName,
            ) ?? group.venues.find((option: any) =>
              normalizedVenueName.includes(option.name.toLocaleLowerCase('pt-BR')),
            ) ?? venue;
            const candidateId = idFor(post.id, startsAt.toISOString(), event.title || 'event');
            await db.collection('music_event_candidates').doc(candidateId).set({
              title: event.title || 'Evento católico',
              venueId: selectedVenue.id,
              venueName: selectedVenue.name,
              venueType: selectedVenue.type,
              city: selectedVenue.city || 'Distrito Federal',
              startsAt: Timestamp.fromDate(startsAt),
              endsAt: endsAt ? Timestamp.fromDate(endsAt) : null,
              address: event.address || null,
              eventType: event.event_type || 'Evento católico',
              summary: event.summary || '',
              sourceUrl: post.permalink,
              sourcePostId: post.id,
              instagramUsername: venue.instagramUsername,
              confidence: event.confidence,
              status: 'pending',
              performanceStatus: selectedVenue.performanceStatus || 'unknown',
              firstSeenAt: FieldValue.serverTimestamp(),
              runId: runRef.id,
            }, { merge: true });
            candidates += 1;
          }
        } catch (error) {
          errors += 1;
          profileErrors += 1;
          await db.collection('music_monitor_errors').add({
            runId: runRef.id,
            venueId: venue.id,
            instagramUsername: venue.instagramUsername,
            platformPostId: post.id || null,
            sourceUrl: post.permalink || null,
            message: error instanceof Error ? error.message : String(error),
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      }
      const newestPost = media[0] ?? null;
      const newestPostDate = newestPost?.timestamp ? new Date(newestPost.timestamp) : null;
      // O marcador só avança quando todos os posts novos terminam sem erro.
      // Assim, uma publicação que falhou volta a ser tentada na próxima auditoria.
      const checkpointUpdate = !profileErrors && newestPost ? {
        lastSeenInstagramPostId: newestPost.id,
        lastSeenInstagramPostAt: newestPostDate && Number.isFinite(newestPostDate.valueOf())
          ? Timestamp.fromDate(newestPostDate)
          : null,
      } : {};
      const auditUpdate = {
        lastCheckedAt: FieldValue.serverTimestamp(),
        lastCheckStatus: profileErrors ? 'partial_error' : 'ok',
        lastCheckError: FieldValue.delete(),
        lastPostsAnalyzed: media.length,
        ...checkpointUpdate,
      };
      await Promise.all([
        profileRef.set({
          instagramUsername: venue.instagramUsername,
          ...auditUpdate,
        }, { merge: true }),
        ...group.venues.map((item: any) =>
          db.collection('music_venues').doc(item.id).set(auditUpdate, { merge: true })),
      ]);
    } catch (error) {
      // Limite temporário da Meta não deve contar como perfil auditado com erro:
      // a tarefa volta para a fila e tenta novamente após o recuo configurado.
      if (isMetaRateLimit(error)) throw error;
      errors += 1;
      const message = error instanceof Error ? error.message : String(error);
      await db.collection('music_venues').doc(venue.id).set({
        lastCheckedAt: FieldValue.serverTimestamp(),
        lastCheckStatus: 'error',
        lastCheckError: message,
      }, { merge: true });
      await db.collection('music_monitor_errors').add({
        runId: runRef.id,
        venueId: venue.id,
        instagramUsername: venue.instagramUsername,
        stage: 'profile',
        message,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
  };
  for (const group of groups) await processGroup(group);
  return {
    locations: groups.reduce((total, group) => total + group.venues.length, 0),
    profiles,
    posts,
    postsPerProfile: 5,
    eventsDetected,
    candidates,
    skipped,
    errors,
  };
}

async function finishAuditBatch(runId: string, batchIndex: number, partial: AuditResult, batchError?: string) {
  const db = getFirestore();
  const runRef = db.collection('music_monitor_runs').doc(runId);
  const batchRef = runRef.collection('batches').doc(String(batchIndex));
  await db.runTransaction(async (transaction) => {
    const [runSnapshot, batchSnapshot] = await Promise.all([
      transaction.get(runRef),
      transaction.get(batchRef),
    ]);
    if (!runSnapshot.exists || batchSnapshot.exists) return;
    const run = runSnapshot.data() || {};
    if (run.status === 'cancelled') return;
    const previous = run.result || {};
    const result = {
      locations: Number(previous.locations || 0) + partial.locations,
      profiles: Number(previous.profiles || 0) + partial.profiles,
      posts: Number(previous.posts || 0) + partial.posts,
      postsPerProfile: 5,
      eventsDetected: Number(previous.eventsDetected || 0) + partial.eventsDetected,
      candidates: Number(previous.candidates || 0) + partial.candidates,
      skipped: Number(previous.skipped || 0) + partial.skipped,
      errors: Number(previous.errors || 0) + partial.errors,
    };
    const completedBatches = Number(run.completedBatches || 0) + 1;
    const failedBatches = Number(run.failedBatches || 0) + (batchError ? 1 : 0);
    const finished = completedBatches >= Number(run.totalBatches || 0);
    transaction.set(batchRef, {
      batchIndex,
      status: batchError ? 'failed' : partial.errors ? 'completed_with_errors' : 'completed',
      error: batchError || null,
      result: partial,
      completedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(runRef, {
      completedBatches,
      failedBatches,
      result,
      status: finished
        ? (result.errors || failedBatches ? 'completed_with_errors' : 'completed')
        : 'running',
      ...(finished ? { completedAt: FieldValue.serverTimestamp() } : {}),
    }, { merge: true });
  });
}

async function startBatchedAudit(mode: 'initial' | 'incremental') {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const runRef = db.collection('music_monitor_runs').doc();
  await runRef.set({
    kind: 'music_posts',
    mode,
    postsPerProfile: 5,
    status: 'preparing',
    startedAt: FieldValue.serverTimestamp(),
    completedBatches: 0,
    failedBatches: 0,
    result: { locations: 0, profiles: 0, posts: 0, postsPerProfile: 5, eventsDetected: 0, candidates: 0, skipped: 0, errors: 0 },
  });
  try {
    await syncCompletedPerformances();
    const { groupList } = await loadAuditGroups();
    const baseInstagramAccount = await validateMetaConnection();
    if (!baseInstagramAccount?.username)
      throw new Error('A conta-base do Instagram não informou um nome de usuário válido.');
    // Valida a permissão de Business Discovery com a própria conta-base.
    // Um perfil externo removido, renomeado ou privado não deve impedir que
    // toda a auditoria comece; esse perfil será registrado como erro no lote.
    await validateBusinessDiscoveryConnection(baseInstagramAccount.username);
    const batches = Array.from({ length: Math.ceil(groupList.length / auditBatchSize) }, (_, index) =>
      groupList.slice(index * auditBatchSize, (index + 1) * auditBatchSize)
        .map((group: any) => group.representative.instagramUsername));
    if (!batches.length) {
      await runRef.set({
        status: 'completed',
        totalBatches: 0,
        completedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return { queued: false, runId: runRef.id, totalBatches: 0, profiles: 0 };
    }
    await runRef.set({ status: 'running', totalBatches: batches.length, totalProfiles: groupList.length }, { merge: true });
    // A fila v2 isola as auditorias atuais das tentativas antigas que ainda
    // podem estar aguardando repetição na fila original.
    const queue = getAdminFunctions().taskQueue(`locations/${region}/functions/processMusicAuditBatchV2`);
    for (let index = 0; index < batches.length; index += 1) {
      await queue.enqueue({ runId: runRef.id, mode, batchIndex: index, usernames: batches[index] }, {
        dispatchDeadlineSeconds: 540,
        scheduleDelaySeconds: index * 2,
      });
    }
    return { queued: true, runId: runRef.id, totalBatches: batches.length, profiles: groupList.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await runRef.set({
      status: 'failed',
      completedAt: FieldValue.serverTimestamp(),
      error: message,
    }, { merge: true });
    throw error;
  }
}

async function decideCandidate(id: string, decision: 'accepted' | 'rejected') {
  const db = getFirestore();
  const candidateRef = db.collection('music_event_candidates').doc(id);
  if (decision === 'rejected') {
    if (!(await candidateRef.get()).exists)
      throw new HttpsError('not-found', 'Evento não encontrado.');
    await candidateRef.delete();
    return { status: 'rejected', discarded: true };
  }
  const eventRef = db.collection('events').doc(`music-${id}`);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(candidateRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Evento não encontrado.');
    const item = snapshot.data()!;
    const venueSnapshot = item.venueId
      ? await transaction.get(db.collection('music_venues').doc(String(item.venueId)))
      : null;
    const venue = venueSnapshot?.data() ?? {};
    transaction.set(eventRef, {
      title: item.title,
      startsAt: item.startsAt,
      endsAt: item.endsAt ?? item.startsAt,
      address: venue.customAddress || venue.address || item.address || `${item.venueName}, ${item.city}`,
      churchType: item.venueType === 'chapel' ? 'Capela' : 'Paróquia',
      churchName: item.venueName,
      venueId: item.venueId,
      notes: `Cobertura musical de Ulissis. Equipe necessária: instrumentos e vídeo. Fonte: ${item.sourceUrl}\n${item.summary || ''}`,
      calendarType: 'team_coverage',
      eventType: 'music_parish',
      ulissisParticipates: true,
      status: 'scheduled',
      requiresCoverage: true,
      instrumentTeamRequired: true,
      videoTeamRequired: true,
      filmmakerRequired: true,
      coverageTeamRequired: true,
      coverageProfiles: ['instrumentos', 'video'],
      mobilizationAssignments: Array.isArray(item.mobilizationAssignments)
        ? item.mobilizationAssignments
        : [],
      mobilizationUpdatedAt: item.mobilizationUpdatedAt || FieldValue.serverTimestamp(),
      source: 'music_event_monitor',
      sourceCandidateId: id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    transaction.set(candidateRef, {
      status: 'accepted',
      acceptedAt: FieldValue.serverTimestamp(),
      agendaEventId: eventRef.id,
    }, { merge: true });
  });
  return { status: 'accepted', agendaEventId: eventRef.id };
}

function extractSundayTimes(value = '') {
  const text = clean(value);
  const match = text.match(/Domingo(?:s)?\s*:?\s*((?:\d{1,2}(?:h|:)(?:\d{2})?)(?:\s*(?:-|–|—|,|;|e|\/|\|)\s*\d{1,2}(?:h|:)(?:\d{2})?){0,15})/i);
  if (!match) return [];
  return [...new Set((match[1].match(/\d{1,2}(?:h|:)(?:\d{2})?/gi) || [])
    .map((time) => time.toLowerCase().replace(':', 'h').replace(/h$/, 'h00'))
    .filter((time) => Number(time.split('h')[0]) < 24))];
}

async function refreshSundayMasses() {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const venuesSnapshot = await db.collection('music_venues').where('active', '==', true).get();
  // Publica primeiro o catálogo inteiro para a tela nunca ficar vazia enquanto
  // as fontes externas são consultadas.
  for (let index = 0; index < venuesSnapshot.docs.length; index += 400) {
    const batch = db.batch();
    venuesSnapshot.docs.slice(index, index + 400).forEach((item) => {
      const venue = item.data();
      batch.set(db.collection('sunday_mass_schedules').doc(item.id), {
        communityId: item.id,
        communityName: String(venue.name || ''),
        communityType: venue.type === 'chapel' ? 'chapel' : 'parish',
        region: String(venue.city || 'Distrito Federal'),
        address: String(venue.customAddress || venue.address || ''),
        parentParishName: String(venue.parentParishName || ''),
        sourceUrl: String(venue.officialSourceUrl || ''),
        instagramUsername: venue.instagramUsername || null,
        status: 'pending',
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }
  const postsSnapshot = await db.collection('music_source_posts').orderBy('publishedAt', 'desc').limit(2500).get();
  const postsByVenue = new Map<string, any[]>();
  postsSnapshot.docs.forEach((item) => {
    const post = item.data();
    const venueId = String(post.venueId || '');
    if (!venueId) return;
    postsByVenue.set(venueId, [...(postsByVenue.get(venueId) || []), post]);
  });
  const pages = new Map<string, Promise<string>>();
  const loadPage = (url: string) => {
    if (!pages.has(url)) pages.set(url, fetchText(url).catch(() => ''));
    return pages.get(url)!;
  };
  const records = await Promise.all(venuesSnapshot.docs.map(async (item) => {
    const venue = item.data();
    const instagramPost = (postsByVenue.get(item.id) || []).find((post) => extractSundayTimes(post.caption || '').length);
    let sundayTimes = instagramPost ? extractSundayTimes(instagramPost.caption || '') : [];
    let sourceType = instagramPost ? 'instagram' : 'archdiocese';
    let sourceUrl = instagramPost?.permalink || venue.officialSourceUrl || '';
    let needsReview = false;
    if (!sundayTimes.length && venue.officialSourceUrl) {
      const html = await loadPage(String(venue.officialSourceUrl));
      sundayTimes = extractSundayTimes(html);
      // A página da paróquia pode mencionar capelas sem separar os horários.
      // Nunca atribuímos automaticamente o horário geral da matriz à capela.
      if (venue.type === 'chapel' && venue.parentParishId) {
        sundayTimes = [];
        needsReview = true;
      }
    }
    return {
      id: item.id,
      data: {
        communityId: item.id,
        communityName: String(venue.name || ''),
        communityType: venue.type === 'chapel' ? 'chapel' : 'parish',
        region: String(venue.city || 'Distrito Federal'),
        address: String(venue.customAddress || venue.address || ''),
        parentParishName: String(venue.parentParishName || ''),
        sundayTimes,
        sourceType,
        sourceUrl,
        instagramUsername: venue.instagramUsername || null,
        status: sundayTimes.length ? 'verified' : 'pending',
        needsReview,
        checkedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
    };
  }));
  for (let index = 0; index < records.length; index += 400) {
    const batch = db.batch();
    records.slice(index, index + 400).forEach((record) => {
      batch.set(db.collection('sunday_mass_schedules').doc(record.id), record.data, { merge: true });
    });
    await batch.commit();
  }
  return {
    total: records.length,
    verified: records.filter((record) => record.data.sundayTimes.length).length,
    pending: records.filter((record) => !record.data.sundayTimes.length).length,
  };
}

async function saveSundayMassSchedule(request: any) {
  const communityId = String(request.data?.communityId || '').trim().slice(0, 120);
  const times = Array.isArray(request.data?.sundayTimes)
    ? [...new Set(request.data.sundayTimes.map((value: unknown) => String(value || '').trim()).filter(Boolean))].slice(0, 20)
    : [];
  if (!communityId) throw new HttpsError('invalid-argument', 'Informe a paróquia ou capela.');
  await getFirestore().collection('sunday_mass_schedules').doc(communityId).set({
    sundayTimes: times,
    status: times.length ? 'verified' : 'pending',
    sourceType: 'manual',
    sourceUrl: String(request.data?.sourceUrl || '').trim().slice(0, 600),
    needsReview: false,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { ok: true, count: times.length };
}

const weekdayKeys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function sanitizeWeekdayMasses(value: any) {
  return Object.fromEntries(weekdayKeys.map((day) => [day,
    Array.isArray(value?.[day])
      ? [...new Set<string>(value[day].map((item: unknown) => String(item || '').trim()).filter(Boolean))].slice(0, 20)
      : [],
  ]));
}

function weekdayMassCount(value: any) {
  return weekdayKeys.reduce((total, day) => total + (Array.isArray(value?.[day]) ? value[day].length : 0), 0);
}

async function saveWeekdayMassSchedule(request: any) {
  const communityId = String(request.data?.communityId || '').trim().slice(0, 120);
  if (!communityId) throw new HttpsError('invalid-argument', 'Informe a paróquia ou capela.');
  const weekdayMasses = sanitizeWeekdayMasses(request.data?.weekdayMasses);
  const count = weekdayMassCount(weekdayMasses);
  await getFirestore().collection('weekday_mass_schedules').doc(communityId).set({
    weekdayMasses,
    status: count ? 'verified' : 'pending',
    sourceType: 'manual',
    sourceUrl: String(request.data?.sourceUrl || '').trim().slice(0, 600),
    needsReview: false,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { ok: true, count };
}

async function saveSundayMobilization(request: any) {
  const communityId = String(request.data?.communityId || '').trim().slice(0, 120);
  if (!communityId) throw new HttpsError('invalid-argument', 'Informe a paróquia ou capela.');
  const validTeams = new Set(['ulissis', 'tatu', 'joao_cardoso']);
  const assignments = Array.isArray(request.data?.assignments) ? request.data.assignments.slice(0, 300).map((item: any) => ({
    personId: String(item?.personId || '').trim().slice(0, 120),
    personType: ['leader', 'supporter', 'external'].includes(item?.personType) ? item.personType : 'supporter',
    name: String(item?.name || '').trim().slice(0, 180),
    phone: String(item?.phone || '').replace(/\D/g, '').slice(0, 13) || null,
    collaborationType: item?.collaborationType === 'paid' ? 'paid' : 'volunteer',
    team: validTeams.has(item?.team) ? item.team : 'ulissis',
  })).filter((item: any) => item.name && (item.personId || item.phone)) : [];
  await getFirestore().collection('sunday_mobilizations').doc(communityId).set({
    communityId,
    communityName: String(request.data?.communityName || '').trim().slice(0, 220),
    assignments,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { ok: true, count: assignments.length };
}

async function interpretSundayScheduleGroup(venues: any[]) {
  const representative = venues.find((item) => item.type === 'parish') || venues[0];
  const instagramUsername = String(representative?.instagramUsername || '').trim();
  let media: any[] = [];
  let instagramError = '';
  if (instagramUsername) {
    try { media = await listInstagramMedia(instagramUsername, 12); }
    catch (error) { instagramError = error instanceof Error ? error.message : String(error); }
  }
  const officialSourceUrl = String(representative?.officialSourceUrl || '').trim();
  const officialHtml = officialSourceUrl ? await fetchText(officialSourceUrl).catch(() => '') : '';
  const officialText = clean(officialHtml).slice(0, 60000);
  const venueList = venues.map((item) => ({
    community_id: item.id,
    name: item.name,
    type: item.type === 'chapel' ? 'capela' : 'paróquia',
    parent_parish: item.parentParishName || '',
    address: item.customAddress || item.address || '',
  }));
  const content: any[] = [{
    type: 'input_text',
    text: `Pesquise os horários REGULARES de missas de domingo de cada comunidade católica listada abaixo. Prioridade obrigatória: (1) publicações do Instagram oficial; (2) somente quando o Instagram não trouxer a informação, página oficial da Arquidiocese de Brasília. Não use horário de festa, novena ou evento excepcional como grade regular. Não copie o horário da matriz para uma capela, salvo se a fonte citar explicitamente o nome da capela. Retorne lista vazia quando não houver comprovação inequívoca. Normalize horários como 07h00, 12h30, 19h00.\n\nCOMUNIDADES:\n${JSON.stringify(venueList)}\n\nINSTAGRAM: ${instagramUsername ? `@${instagramUsername}` : 'não localizado'}${instagramError ? ` (consulta indisponível: ${instagramError})` : ''}\nPUBLICAÇÕES RECENTES (da mais nova para a mais antiga):\n${media.map((post) => `[${post.permalink || ''}] ${post.caption || ''}`).join('\n---\n').slice(0, 35000)}\n\nPÁGINA OFICIAL DA ARQUIDIOCESE: ${officialSourceUrl || 'não localizada'}\n${officialText}`,
  }];
  const imageFor = (item: any) => item?.media_type === 'VIDEO' ? item?.thumbnail_url : item?.media_url || item?.thumbnail_url;
  for (const post of media.slice(0, 5)) {
    const imageUrl = imageFor(post);
    if (imageUrl) content.push({ type: 'input_image', image_url: imageUrl, detail: 'low' });
  }
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { authorization: `Bearer ${(await integrationSecretValue(openAiKey))}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5-mini',
      input: [{ role: 'user', content }],
      text: { format: {
        type: 'json_schema', name: 'sunday_mass_schedules', strict: true,
        schema: {
          type: 'object', additionalProperties: false,
          properties: { schedules: { type: 'array', items: {
            type: 'object', additionalProperties: false,
            properties: {
              community_id: { type: 'string' }, sunday_times: { type: 'array', items: { type: 'string' } },
              found_in: { type: 'string', enum: ['instagram', 'archdiocese', 'not_found'] },
              source_url: { type: 'string' }, confidence: { type: 'integer', minimum: 0, maximum: 100 },
            },
            required: ['community_id', 'sunday_times', 'found_in', 'source_url', 'confidence'],
          } } },
          required: ['schedules'],
        },
      } },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const payload = await response.json() as any;
  if (!response.ok) throw new Error(payload?.error?.message || `IA respondeu ${response.status}`);
  const outputText = payload.output_text ?? payload.output?.flatMap((item: any) => item.content ?? []).find((item: any) => item.type === 'output_text')?.text;
  if (!outputText) throw new Error('A pesquisa de horários não retornou dados estruturados.');
  return JSON.parse(outputText)?.schedules || [];
}

async function interpretWeekdayScheduleGroup(venues: any[]) {
  const representative = venues.find((item) => item.type === 'parish') || venues[0];
  const instagramUsername = String(representative?.instagramUsername || '').trim();
  let media: any[] = [];
  let instagramError = '';
  if (instagramUsername) {
    try { media = await listInstagramMedia(instagramUsername, 25); }
    catch (error) { instagramError = error instanceof Error ? error.message : String(error); }
  }
  const officialSourceUrl = String(representative?.officialSourceUrl || '').trim();
  const officialHtml = officialSourceUrl ? await fetchText(officialSourceUrl).catch(() => '') : '';
  const officialText = clean(officialHtml).slice(0, 70000);
  const venueList = venues.map((item) => ({
    community_id: item.id,
    name: item.name,
    type: item.type === 'chapel' ? 'capela' : 'paróquia',
    parent_parish: item.parentParishName || '',
    address: item.customAddress || item.address || '',
  }));
  const content: any[] = [{
    type: 'input_text',
    text: `Pesquise os horários REGULARES de missas de SEGUNDA-FEIRA A SÁBADO de cada comunidade católica listada abaixo. Não inclua domingo. Prioridade obrigatória: (1) publicações do Instagram oficial; (2) somente quando o Instagram não trouxer a informação, página oficial da Arquidiocese de Brasília. Não use horário de festa, novena, solenidade ou evento excepcional como grade regular. Não copie o horário da matriz para uma capela, salvo se a fonte citar explicitamente o nome da capela. Quando a fonte informar um intervalo, por exemplo \"segunda a sexta\", aplique o horário a cada dia do intervalo. Retorne lista vazia para os dias sem comprovação inequívoca. Normalize horários como 07h00, 12h30, 19h00. O sábado deve conter apenas os horários celebrados no sábado; não inclua horários dominicais.\n\nCOMUNIDADES:\n${JSON.stringify(venueList)}\n\nINSTAGRAM: ${instagramUsername ? `@${instagramUsername}` : 'não localizado'}${instagramError ? ` (consulta indisponível: ${instagramError})` : ''}\nPUBLICAÇÕES RECENTES (da mais nova para a mais antiga):\n${media.map((post) => `[${post.permalink || ''}] ${post.caption || ''}`).join('\n---\n').slice(0, 45000)}\n\nPÁGINA OFICIAL DA ARQUIDIOCESE: ${officialSourceUrl || 'não localizada'}\n${officialText}`,
  }];
  const imageFor = (item: any) => item?.media_type === 'VIDEO' ? item?.thumbnail_url : item?.media_url || item?.thumbnail_url;
  for (const post of media.slice(0, 8)) {
    const imageUrl = imageFor(post);
    if (imageUrl) content.push({ type: 'input_image', image_url: imageUrl, detail: 'low' });
  }
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { authorization: `Bearer ${(await integrationSecretValue(openAiKey))}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5-mini',
      input: [{ role: 'user', content }],
      text: { format: {
        type: 'json_schema', name: 'weekday_mass_schedules', strict: true,
        schema: {
          type: 'object', additionalProperties: false,
          properties: { schedules: { type: 'array', items: {
            type: 'object', additionalProperties: false,
            properties: {
              community_id: { type: 'string' },
              weekday_masses: { type: 'array', items: {
                type: 'object', additionalProperties: false,
                properties: {
                  day: { type: 'string', enum: [...weekdayKeys] },
                  times: { type: 'array', items: { type: 'string' } },
                },
                required: ['day', 'times'],
              } },
              found_in: { type: 'string', enum: ['instagram', 'archdiocese', 'not_found'] },
              source_url: { type: 'string' }, confidence: { type: 'integer', minimum: 0, maximum: 100 },
            },
            required: ['community_id', 'weekday_masses', 'found_in', 'source_url', 'confidence'],
          } } },
          required: ['schedules'],
        },
      } },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const payload = await response.json() as any;
  if (!response.ok) throw new Error(payload?.error?.message || `IA respondeu ${response.status}`);
  const outputText = payload.output_text ?? payload.output?.flatMap((item: any) => item.content ?? []).find((item: any) => item.type === 'output_text')?.text;
  if (!outputText) throw new Error('A pesquisa de horários durante a semana não retornou dados estruturados.');
  return JSON.parse(outputText)?.schedules || [];
}

function sundayAuditGroups(venues: any[]) {
  const groups = new Map<string, any[]>();
  venues.forEach((venue) => {
    const key = String(venue.instagramUsername || venue.officialSourceUrl || venue.id).toLocaleLowerCase('pt-BR');
    groups.set(key, [...(groups.get(key) || []), venue]);
  });
  return [...groups.values()];
}

async function ensureManualCatholicCommunities(db: FirebaseFirestore.Firestore) {
  const manualCommunities = catholicCommunities.filter((community) => !community.id.startsWith('arq-'));
  if (!manualCommunities.length) return;
  const batch = db.batch();
  for (const community of manualCommunities) {
    batch.set(db.collection('music_venues').doc(community.id), {
      name: community.name,
      type: community.type,
      city: community.region || 'Distrito Federal',
      address: community.address || null,
      parentParishName: community.parentParishName || null,
      active: true,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await batch.commit();
}

async function startSundayMassAudit(source = 'manual') {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  await ensureManualCatholicCommunities(db);
  const venuesSnapshot = await db.collection('music_venues').where('active', '==', true).get();
  const venues = venuesSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const groups = sundayAuditGroups(venues);
  const batches = Array.from({ length: Math.ceil(groups.length / 2) }, (_, index) =>
    groups.slice(index * 2, index * 2 + 2).map((group) => group.map((venue) => venue.id)));
  const runRef = db.collection('sunday_mass_runs').doc();
  await runRef.set({
    status: batches.length ? 'running' : 'completed', source, totalLocations: venues.length,
    totalBatches: batches.length, completedBatches: 0, failedBatches: 0,
    verified: 0, pending: venues.length, startedAt: FieldValue.serverTimestamp(),
  });
  if (!batches.length) return { queued: false, runId: runRef.id, totalBatches: 0, locations: venues.length };
  const queue = getAdminFunctions().taskQueue(`locations/${region}/functions/processSundayMassAuditBatch`);
  for (let index = 0; index < batches.length; index += 1) {
    await queue.enqueue({ runId: runRef.id, batchIndex: index, groups: batches[index] }, {
      dispatchDeadlineSeconds: 540,
      scheduleDelaySeconds: index * 3,
    });
  }
  return { queued: true, runId: runRef.id, totalBatches: batches.length, locations: venues.length };
}

async function processSundayMassAuditBatchRequest(request: any) {
  await requireLegacyMandatoGlobal(getFirestore());
  const runId = String(request.data?.runId || '').trim();
  const batchIndex = Number(request.data?.batchIndex);
  const groups = Array.isArray(request.data?.groups) ? request.data.groups : [];
  if (!runId || !Number.isInteger(batchIndex) || !groups.length) throw new Error('Lote de missas dominicais inválido.');
  const db = getFirestore();
  const runRef = db.collection('sunday_mass_runs').doc(runId);
  const batchRef = runRef.collection('batches').doc(String(batchIndex));
  if ((await batchRef.get()).exists) return;
  let verified = 0;
  let pending = 0;
  const errors: string[] = [];
  for (const ids of groups) {
    const venueSnapshots = await db.getAll(...ids.map((id: string) => db.collection('music_venues').doc(String(id))));
    const venues = venueSnapshots.filter((item) => item.exists).map((item) => ({ id: item.id, ...item.data() }));
    if (!venues.length) continue;
    let results: any[] = [];
    try { results = await interpretSundayScheduleGroup(venues); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    const byId = new Map(results.map((item) => [String(item.community_id || ''), item]));
    const write = db.batch();
    for (const venue of venues as any[]) {
      const result: any = byId.get(venue.id);
      let times = Array.isArray(result?.sunday_times)
        ? [...new Set<string>(result.sunday_times.map((value: unknown) => String(value || '').trim()).filter(Boolean))].slice(0, 20)
        : [];
      if (!times.length && venue.type !== 'chapel') times = extractSundayTimes(await fetchText(String(venue.officialSourceUrl || '')).catch(() => ''));
      const found = times.length > 0;
      if (found) verified += 1; else pending += 1;
      write.set(db.collection('sunday_mass_schedules').doc(venue.id), {
        communityId: venue.id, communityName: String(venue.name || ''),
        communityType: venue.type === 'chapel' ? 'chapel' : 'parish', region: String(venue.city || 'Distrito Federal'),
        address: String(venue.customAddress || venue.address || ''), parentParishName: String(venue.parentParishName || ''),
        instagramUsername: venue.instagramUsername || null, sundayTimes: times,
        sourceType: found ? (result?.found_in === 'instagram' ? 'instagram' : 'archdiocese') : 'not_found',
        sourceUrl: found ? String(result?.source_url || venue.officialSourceUrl || '') : String(venue.officialSourceUrl || ''),
        confidence: Number(result?.confidence || (found ? 70 : 0)), status: found ? 'verified' : 'pending',
        needsReview: !found, checkedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), runId,
      }, { merge: true });
    }
    await write.commit();
  }
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(runRef);
    if (!snapshot.exists) return;
    const data = snapshot.data() || {};
    const completedBatches = Number(data.completedBatches || 0) + 1;
    const totalBatches = Number(data.totalBatches || 0);
    const meaningfulFailure = errors.length > 0 && pending > 0;
    transaction.set(batchRef, { verified, pending, errors, completedAt: FieldValue.serverTimestamp() });
    transaction.set(runRef, {
      completedBatches, verified: Number(data.verified || 0) + verified,
      pending: Math.max(0, Number(data.pending || 0) - verified),
      failedBatches: Number(data.failedBatches || 0) + (meaningfulFailure ? 1 : 0),
      status: completedBatches >= totalBatches ? (meaningfulFailure || Number(data.failedBatches || 0) ? 'completed_with_errors' : 'completed') : 'running',
      ...(completedBatches >= totalBatches ? { completedAt: FieldValue.serverTimestamp() } : {}),
    }, { merge: true });
  });
}

async function startWeekdayMassAudit(source = 'manual') {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  await ensureManualCatholicCommunities(db);
  const venuesSnapshot = await db.collection('music_venues').where('active', '==', true).get();
  const venues = venuesSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const groups = sundayAuditGroups(venues);
  const batches = Array.from({ length: Math.ceil(groups.length / 2) }, (_, index) =>
    groups.slice(index * 2, index * 2 + 2).map((group) => group.map((venue) => venue.id)));
  const runRef = db.collection('weekday_mass_runs').doc();
  await runRef.set({
    status: batches.length ? 'running' : 'completed', source, totalLocations: venues.length,
    totalBatches: batches.length, completedBatches: 0, failedBatches: 0,
    verified: 0, pending: venues.length, startedAt: FieldValue.serverTimestamp(),
  });
  if (!batches.length) return { queued: false, runId: runRef.id, totalBatches: 0, locations: venues.length };
  const queue = getAdminFunctions().taskQueue(`locations/${region}/functions/processWeekdayMassAuditBatch`);
  for (let index = 0; index < batches.length; index += 1) {
    await queue.enqueue({ runId: runRef.id, batchIndex: index, groups: batches[index] }, {
      dispatchDeadlineSeconds: 540,
      scheduleDelaySeconds: index * 3,
    });
  }
  return { queued: true, runId: runRef.id, totalBatches: batches.length, locations: venues.length };
}

async function processWeekdayMassAuditBatchRequest(request: any) {
  await requireLegacyMandatoGlobal(getFirestore());
  const runId = String(request.data?.runId || '').trim();
  const batchIndex = Number(request.data?.batchIndex);
  const groups = Array.isArray(request.data?.groups) ? request.data.groups : [];
  if (!runId || !Number.isInteger(batchIndex) || !groups.length) throw new Error('Lote de missas durante a semana inválido.');
  const db = getFirestore();
  const runRef = db.collection('weekday_mass_runs').doc(runId);
  const batchRef = runRef.collection('batches').doc(String(batchIndex));
  if ((await batchRef.get()).exists) return;
  let verified = 0;
  let pending = 0;
  const errors: string[] = [];
  for (const ids of groups) {
    const venueSnapshots = await db.getAll(...ids.map((id: string) => db.collection('music_venues').doc(String(id))));
    const venues = venueSnapshots.filter((item) => item.exists).map((item) => ({ id: item.id, ...item.data() }));
    if (!venues.length) continue;
    let results: any[] = [];
    try { results = await interpretWeekdayScheduleGroup(venues); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    const byId = new Map(results.map((item) => [String(item.community_id || ''), item]));
    const write = db.batch();
    for (const venue of venues as any[]) {
      const result: any = byId.get(venue.id);
      const massEntries = Array.isArray(result?.weekday_masses) ? result.weekday_masses : [];
      const weekdayMasses = sanitizeWeekdayMasses(Object.fromEntries(massEntries.map((entry: any) => [String(entry?.day || ''), entry?.times || []])));
      const found = weekdayMassCount(weekdayMasses) > 0;
      if (found) verified += 1; else pending += 1;
      write.set(db.collection('weekday_mass_schedules').doc(venue.id), {
        communityId: venue.id, communityName: String(venue.name || ''),
        communityType: venue.type === 'chapel' ? 'chapel' : 'parish', region: String(venue.city || 'Distrito Federal'),
        address: String(venue.customAddress || venue.address || ''), parentParishName: String(venue.parentParishName || ''),
        instagramUsername: venue.instagramUsername || null, weekdayMasses,
        sourceType: found ? (result?.found_in === 'instagram' ? 'instagram' : 'archdiocese') : 'not_found',
        sourceUrl: found ? String(result?.source_url || venue.officialSourceUrl || '') : String(venue.officialSourceUrl || ''),
        confidence: Number(result?.confidence || (found ? 70 : 0)), status: found ? 'verified' : 'pending',
        needsReview: !found, checkedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), runId,
      }, { merge: true });
    }
    await write.commit();
  }
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(runRef);
    if (!snapshot.exists) return;
    const data = snapshot.data() || {};
    const completedBatches = Number(data.completedBatches || 0) + 1;
    const totalBatches = Number(data.totalBatches || 0);
    const meaningfulFailure = errors.length > 0 && pending > 0;
    transaction.set(batchRef, { verified, pending, errors, completedAt: FieldValue.serverTimestamp() });
    transaction.set(runRef, {
      completedBatches, verified: Number(data.verified || 0) + verified,
      pending: Math.max(0, Number(data.pending || 0) - verified),
      failedBatches: Number(data.failedBatches || 0) + (meaningfulFailure ? 1 : 0),
      status: completedBatches >= totalBatches ? (meaningfulFailure || Number(data.failedBatches || 0) ? 'completed_with_errors' : 'completed') : 'running',
      ...(completedBatches >= totalBatches ? { completedAt: FieldValue.serverTimestamp() } : {}),
    }, { merge: true });
  });
}

export async function handleMusicEvents(request: any) {
  await ensureAdmin(request);
  const action = String(request.data?.action || '');
  if (['audit', 'auditPostsInitial', 'importDirectory', 'resetImportedEvents'].includes(action))
    await ensureMasterAdmin(request);
  if (action === 'decide') {
    const id = String(request.data?.id || '');
    const decision = request.data?.decision;
    if (!id || !['accepted', 'rejected'].includes(decision))
      throw new HttpsError('invalid-argument', 'Informe o evento e a decisão.');
    return decideCandidate(id, decision);
  }
  if (action === 'audit') {
    return { directory: await importOfficialDirectory(), posts: 'disabled' };
  }
  if (action === 'auditPostsInitial') return startBatchedAudit('initial');
  if (action === 'importDirectory') return importOfficialDirectory();
  if (action === 'resetImportedEvents') return resetImportedMusicEvents();
  if (action === 'refreshSundayMasses') return startSundayMassAudit('manual');
  if (action === 'saveSundayMassSchedule') return saveSundayMassSchedule(request);
  if (action === 'saveSundayMobilization') return saveSundayMobilization(request);
  if (action === 'refreshWeekdayMasses') return startWeekdayMassAudit('manual');
  if (action === 'saveWeekdayMassSchedule') return saveWeekdayMassSchedule(request);
  if (action === 'setPerformanceStatus') {
    const venueId = String(request.data?.venueId || '');
    const performanceStatus = String(request.data?.performanceStatus || '');
    if (!venueId || !['performed', 'not_performed', 'unknown'].includes(performanceStatus))
      throw new HttpsError('invalid-argument', 'Informe o local e o histórico artístico.');
    await getFirestore().collection('music_venues').doc(venueId).set({
      performanceStatus,
      performanceStatusUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { ok: true };
  }
  if (action === 'updateVenueAddress') {
    const venueId = String(request.data?.venueId || '').trim();
    const customAddress = String(request.data?.address || '').trim().replace(/\s+/g, ' ').slice(0, 400);
    if (!venueId || customAddress.length < 8)
      throw new HttpsError('invalid-argument', 'Informe o local e um endereço completo.');
    const venueRef = getFirestore().collection('music_venues').doc(venueId);
    if (!(await venueRef.get()).exists)
      throw new HttpsError('not-found', 'Paróquia ou capela não encontrada.');
    await venueRef.set({
      customAddress,
      latitude: FieldValue.delete(),
      longitude: FieldValue.delete(),
      addressUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { ok: true };
  }
  if (action === 'saveMobilization') {
    const id = String(request.data?.id || '').trim();
    if (!id) throw new HttpsError('invalid-argument', 'Informe o evento.');
    const assignments = Array.isArray(request.data?.assignments)
      ? request.data.assignments.slice(0, 100).map((item: any) => ({
          personId: String(item?.personId || '').trim().slice(0, 120),
          personType: item?.personType === 'leader' ? 'leader' : 'supporter',
          name: String(item?.name || '').trim().slice(0, 180),
          phone: String(item?.phone || '').replace(/\D/g, '').slice(0, 13) || null,
          function: ['music', 'instrument', 'video', 'general'].includes(item?.function)
            ? item.function
            : 'general',
        })).filter((item: any) => item.personId && item.name)
      : [];
    const candidateRef = getFirestore().collection('music_event_candidates').doc(id);
    if (!(await candidateRef.get()).exists)
      throw new HttpsError('not-found', 'Evento não encontrado.');
    await candidateRef.set({
      mobilizationAssignments: assignments,
      mobilizationUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { ok: true, count: assignments.length };
  }
  throw new HttpsError('invalid-argument', 'Ação não reconhecida.');
}

export const manageMusicEvents = onCall({
  region,
  cors: true,
  serviceAccount: runtimeServiceAccount,
  secrets: integrationSecretBindings([openAiKey, metaInstagramToken, metaUserId]),
  timeoutSeconds: 540,
  memory: '1GiB',
}, handleMusicEvents);

export const processSundayMassAuditBatch = onTaskDispatched({
  region,
  serviceAccount: runtimeServiceAccount,
  secrets: integrationSecretBindings([openAiKey, metaInstagramToken, metaUserId]),
  timeoutSeconds: 540,
  memory: '1GiB',
  maxInstances: 3,
  concurrency: 1,
  rateLimits: { maxConcurrentDispatches: 3, maxDispatchesPerSecond: 0.5 },
  retryConfig: { maxAttempts: 4, minBackoffSeconds: 60, maxBackoffSeconds: 900, maxDoublings: 3 },
}, processSundayMassAuditBatchRequest);

export const processWeekdayMassAuditBatch = onTaskDispatched({
  region,
  serviceAccount: runtimeServiceAccount,
  invoker: [runtimeServiceAccount],
  secrets: integrationSecretBindings([openAiKey, metaInstagramToken, metaUserId]),
  timeoutSeconds: 540,
  memory: '1GiB',
  maxInstances: 3,
  concurrency: 1,
  rateLimits: { maxConcurrentDispatches: 3, maxDispatchesPerSecond: 0.5 },
  retryConfig: { maxAttempts: 4, minBackoffSeconds: 60, maxBackoffSeconds: 900, maxDoublings: 3 },
}, processWeekdayMassAuditBatchRequest);

const musicAuditBatchOptions = {
  region,
  serviceAccount: runtimeServiceAccount,
  secrets: integrationSecretBindings([openAiKey, metaInstagramToken, metaUserId]),
  timeoutSeconds: 540,
  memory: '1GiB',
  maxInstances: 1,
  concurrency: 1,
  rateLimits: { maxConcurrentDispatches: 1, maxDispatchesPerSecond: 0.05 },
  retryConfig: { maxAttempts: 8, minBackoffSeconds: 300, maxBackoffSeconds: 3600, maxDoublings: 4 },
} as const;

async function processMusicAuditBatchRequest(request: any) {
  await requireLegacyMandatoGlobal(getFirestore());
  const runId = String(request.data?.runId || '').trim();
  const batchIndex = Number(request.data?.batchIndex);
  const usernames = Array.isArray(request.data?.usernames)
    ? request.data.usernames.map((value: unknown) => String(value || '').trim()).filter(Boolean).slice(0, auditBatchSize)
    : [];
  if (!runId || !Number.isInteger(batchIndex) || batchIndex < 0 || !usernames.length)
    throw new Error('Lote de auditoria inválido.');
  const db = getFirestore();
  const runRef = db.collection('music_monitor_runs').doc(runId);
  const runSnapshot = await runRef.get();
  if (!runSnapshot.exists || runSnapshot.data()?.status === 'cancelled') return;
  if ((await runRef.collection('batches').doc(String(batchIndex)).get()).exists) return;
  try {
    const { groupList } = await loadAuditGroups(usernames);
    const partial = await processAuditBatch(runRef, groupList);
    await finishAuditBatch(runId, batchIndex, partial);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (request.retryCount < 7) throw error;
    const failedResult: AuditResult = {
      locations: 0,
      profiles: 0,
      posts: 0,
      postsPerProfile: 5,
      eventsDetected: 0,
      candidates: 0,
      skipped: 0,
      errors: 1,
    };
    await Promise.all([
      finishAuditBatch(runId, batchIndex, failedResult, message),
      db.collection('music_monitor_errors').add({
        runId,
        batchIndex,
        stage: 'batch',
        message,
        createdAt: FieldValue.serverTimestamp(),
      }),
    ]);
  }
}

// Mantida para consumir com segurança qualquer tarefa que já estivesse na fila antiga.
export const processMusicAuditBatch = onTaskDispatched(musicAuditBatchOptions, processMusicAuditBatchRequest);

// Fila limpa usada pelas novas auditorias.
export const processMusicAuditBatchV2 = onTaskDispatched(musicAuditBatchOptions, processMusicAuditBatchRequest);

export const auditMusicEvents = onSchedule({
  schedule: '0 7,16 * * *',
  timeZone,
  region,
  serviceAccount: runtimeServiceAccount,
  secrets: integrationSecretBindings([openAiKey, metaInstagramToken, metaUserId]),
  timeoutSeconds: 540,
  memory: '1GiB',
  retryCount: 1,
}, async () => {
  await requireLegacyMandatoGlobal(getFirestore());
  const db = getFirestore();
  const scheduledRunRef = db.collection('music_monitor_runs').doc();
  await scheduledRunRef.set({
    kind: 'scheduled_music_audit',
    mode: 'incremental',
    status: 'running',
    startedAt: FieldValue.serverTimestamp(),
  });
  try {
    const directory = await importOfficialDirectory();
    const posts = await startBatchedAudit('incremental');
    await scheduledRunRef.set({
      status: directory.errors ? 'completed_with_errors' : 'completed',
      completedAt: FieldValue.serverTimestamp(),
      result: { directory, posts },
    }, { merge: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await Promise.all([
      scheduledRunRef.set({
        status: 'failed',
        completedAt: FieldValue.serverTimestamp(),
        error: message,
      }, { merge: true }),
      db.collection('music_monitor_errors').add({
        runId: scheduledRunRef.id,
        stage: 'scheduled_audit',
        message,
        createdAt: FieldValue.serverTimestamp(),
      }),
    ]);
    throw error;
  }
});
