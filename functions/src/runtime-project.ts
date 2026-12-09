const HOMOLOGACAO = 'campanha-ulissis-lima-hml';
const PRODUCAO = 'campanha-ulissis-lima';

export function runtimeProjectId(env: NodeJS.ProcessEnv = process.env): string {
  let firebaseProject: string | undefined;
  if (env.FIREBASE_CONFIG?.trim().startsWith('{')) {
    firebaseProject = JSON.parse(env.FIREBASE_CONFIG).projectId;
  }
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT, firebaseProject, env.FIREBASE_PROJECT_ID].filter(Boolean);
  if (projects.some(project => project !== projects[0])) throw new Error('Projetos Firebase divergentes na configuração das Functions.');
  const project = projects[0] || HOMOLOGACAO;
  if (project !== HOMOLOGACAO && project !== PRODUCAO) throw new Error('Projeto Firebase desconhecido para as Functions.');
  return project;
}

export const runtimeServiceAccount = () =>
  `firebase-adminsdk-fbsvc@${runtimeProjectId()}.iam.gserviceaccount.com`;

export const appOrigin = () => `https://${runtimeProjectId()}.web.app`;
