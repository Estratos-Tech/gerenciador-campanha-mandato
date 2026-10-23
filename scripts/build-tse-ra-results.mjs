import fs from 'node:fs';
import readline from 'node:readline';
import { TextDecoder } from 'node:util';

function parseCsvLine(line) {
  const values = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ';' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  values.push(value);
  return values;
}

async function readLatin1Lines(path, onLine) {
  const decoder = new TextDecoder('windows-1252');
  const input = fs.createReadStream(path);
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const bufferLine of lines) {
    await onLine(decoder.decode(Buffer.from(bufferLine, 'latin1')));
  }
}

function pointInsideRing([longitude, latitude], ring) {
  let inside = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const [currentLongitude, currentLatitude] = ring[current];
    const [previousLongitude, previousLatitude] = ring[previous];
    const intersects = currentLatitude > latitude !== previousLatitude > latitude
      && longitude < ((previousLongitude - currentLongitude) * (latitude - currentLatitude))
        / (previousLatitude - currentLatitude) + currentLongitude;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInsideFeature(point, feature) {
  const polygons = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature.geometry.coordinates;
  return polygons.some((polygon) => pointInsideRing(point, polygon[0])
    && !polygon.slice(1).some((hole) => pointInsideRing(point, hole)));
}

function numericCoordinate(value) {
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) && Math.abs(parsed) > 1 ? parsed : null;
}

const [votesPath, locationsPath, regionsPath, outputPath, candidateNumber = '2211', officeCode = '6'] = process.argv.slice(2);
if (!votesPath || !locationsPath || !regionsPath || !outputPath) {
  throw new Error('Uso: node build-tse-ra-results.mjs <votacao.csv> <locais.csv> <regioes.json> <saida.json> [candidato] [cargo]');
}

const features = JSON.parse(fs.readFileSync(regionsPath, 'utf8')).features;
const sectionLocations = new Map();
let locationHeaders;

await readLatin1Lines(locationsPath, (line) => {
  const columns = parseCsvLine(line);
  if (!locationHeaders) {
    locationHeaders = new Map(columns.map((column, index) => [column, index]));
    return;
  }
  const zone = columns[locationHeaders.get('NR_ZONA')];
  const section = columns[locationHeaders.get('NR_SECAO')];
  const latitude = numericCoordinate(columns[locationHeaders.get('NR_LATITUDE')]);
  const longitude = numericCoordinate(columns[locationHeaders.get('NR_LONGITUDE')]);
  if (!latitude || !longitude) return;
  sectionLocations.set(`${zone}-${section}`, {
    latitude,
    longitude,
    pollingPlace: columns[locationHeaders.get('NM_LOCAL_VOTACAO')],
    address: columns[locationHeaders.get('DS_ENDERECO')],
    neighborhood: columns[locationHeaders.get('NM_BAIRRO')],
  });
});

const totals = new Map();
const unmapped = [];
let voteHeaders;
let candidateName = '';
let totalVotes = 0;

await readLatin1Lines(votesPath, (line) => {
  const columns = parseCsvLine(line);
  if (!voteHeaders) {
    voteHeaders = new Map(columns.map((column, index) => [column, index]));
    return;
  }
  if (columns[voteHeaders.get('NR_VOTAVEL')] !== candidateNumber
    || columns[voteHeaders.get('CD_CARGO')] !== officeCode) return;

  const votes = Number(columns[voteHeaders.get('QT_VOTOS')] || 0);
  const zone = columns[voteHeaders.get('NR_ZONA')];
  const section = columns[voteHeaders.get('NR_SECAO')];
  const location = sectionLocations.get(`${zone}-${section}`);
  candidateName ||= columns[voteHeaders.get('NM_VOTAVEL')];
  totalVotes += votes;

  if (!location) {
    unmapped.push({ zone, section, votes, reason: 'local sem coordenada' });
    return;
  }
  const feature = features.find((item) => pointInsideFeature([location.longitude, location.latitude], item));
  if (!feature) {
    unmapped.push({ zone, section, votes, reason: 'coordenada fora do mapa', ...location });
    return;
  }

  const ra = feature.properties.ra_nome;
  totals.set(ra, (totals.get(ra) || 0) + votes);
});

const mappedVotes = [...totals.values()].reduce((sum, votes) => sum + votes, 0);
const payload = {
  generatedAt: new Date().toISOString(),
  source: 'TSE — votação por seção e eleitorado por local de votação (2026)',
  candidateNumber,
  candidateName,
  officeCode,
  totalVotes,
  mappedVotes,
  unmappedVotes: totalVotes - mappedVotes,
  regions: [...totals.entries()]
    .map(([ra, votes]) => ({ ra, votes }))
    .sort((left, right) => right.votes - left.votes || left.ra.localeCompare(right.ra, 'pt-BR')),
  unmapped,
};

fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ candidateName, totalVotes, mappedVotes, unmappedVotes: totalVotes - mappedVotes, regions: payload.regions.length }, null, 2));
