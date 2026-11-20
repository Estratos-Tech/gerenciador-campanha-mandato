// Workflow updates also require review of the external repository approval pin.
export const repository = 'Estratos-Tech/gerenciador-campanha-mandato';
export const workflowPath = '.github/workflows/ci-deploy.yml';
export const workflowFile = 'ci-deploy.yml';
export const workflowSha256 = '8ad2a8eb45ff084195c518ad9f45dba80f91b14f9853c821b630f3dd1f36b8ff';
export const requiredJobs = {
  'Static, build and unit validation': ['Install frontend dependencies', 'Install backend dependencies', 'Validate release configuration', 'Lint', 'Validate documentation', 'Build compile fixture', 'Unit tests'],
  'Firestore emulator integration validation': ['Install frontend dependencies', 'Install backend dependencies', 'Integration tests'],
};
