import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deployedGateEnv, deploymentGates } from './prepare-function-gates.mjs';

const project = 'campanha-ulissis-lima-hml';
const flags = Object.fromEntries(deploymentGates.map(gate => [gate, 'false']));
flags.MANDATO_PLATFORM_ENABLED = 'true';
flags.MANDATO_TEAM_V2_ENABLED = 'true';
const entry = (id, environmentVariables = flags) => ({
  id, project, region: 'southamerica-east1', state: 'ACTIVE', environmentVariables,
});

test('preserva os valores implantados sem ativar gates desligados', () => {
  const lines = deployedGateEnv([entry('mandatoPlatformBilling'), entry('mandatoTeam')]);
  assert.deepEqual(Object.fromEntries(lines.trim().split('\n').map(line => line.split('='))), flags);
});

test('bloqueia deploy quando um gate está ausente, inválido ou diverge entre Functions', () => {
  const reference = entry('mandatoPlatformBilling');
  for (const value of [undefined, 'TRUE', 'false\nOTHER=true']) {
    const changed = { ...flags, MANDATO_TEAM_V2_ENABLED: value };
    assert.throws(() => deployedGateEnv([reference, entry('mandatoTeam', changed)]), /MANDATO_TEAM_V2_ENABLED/);
  }
  assert.throws(() => deployedGateEnv([reference, entry('mandatoTeam', { ...flags, MANDATO_TEAM_V2_ENABLED: 'false' })]), /MANDATO_TEAM_V2_ENABLED/);
});

test('bloqueia projeto divergente, lista vazia e ausência da Function de referência', () => {
  assert.throws(() => deployedGateEnv([entry('mandatoPlatformBilling')], 'campanha-ulissis-lima'));
  assert.throws(() => deployedGateEnv([]));
  assert.throws(() => deployedGateEnv([entry('mandatoTeam')]));
});
