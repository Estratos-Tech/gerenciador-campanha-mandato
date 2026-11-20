// Workflow updates also require review of the external repository approval pin.
export const repository = 'Estratos-Tech/gerenciador-campanha-mandato';
export const workflowPath = '.github/workflows/ci-deploy.yml';
export const workflowFile = 'ci-deploy.yml';
export const workflowSha256 = '4dd6d00b67c6191f7e7a7dc729032b9594918697c0b9d4cdbbb7883a847cf18c';
export const requiredJobs = {
  'Static, build and unit validation': ['Install frontend dependencies', 'Install backend dependencies', 'Validate release configuration', 'Lint', 'Validate documentation', 'Build compile fixture', 'Unit tests'],
  'Firestore emulator integration validation': ['Install frontend dependencies', 'Install backend dependencies', 'Integration tests'],
};
