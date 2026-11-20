import environments from './firebase-environments.json';

/** Resolve deployment identity from the selected Firebase project, never production defaults. */
export function runtimeProjectId(env: NodeJS.ProcessEnv = process.env): string | undefined {
  let configProject: unknown;
  if (env.FIREBASE_CONFIG?.trim().startsWith('{')) {
    configProject = JSON.parse(env.FIREBASE_CONFIG).projectId;
  }
  const values = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT, configProject]
    .filter((value): value is string => typeof value === 'string' && !!value);
  if (values.some(value => value !== values[0]) || values.some(value => !/^[a-z][a-z0-9-]+$/.test(value))) {
    throw new Error('Conflicting or invalid Firebase runtime project.');
  }
  return values[0];
}

export function runtimeServiceAccount(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const project = runtimeProjectId(env);
  const explicit = env.FUNCTIONS_RUNTIME_SERVICE_ACCOUNT;
  if (explicit) {
    if (!project || !new RegExp(`^[a-z0-9-]+@${project}\\.iam\\.gserviceaccount\\.com$`).test(explicit)) {
      throw new Error('Runtime service account must belong to the selected Firebase project.');
    }
    return explicit;
  }
  // Without project context, defer to Firebase's selected-project runtime default.
  return project ? `firebase-adminsdk-fbsvc@${project}.iam.gserviceaccount.com` : undefined;
}

export function applicationOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const project = runtimeProjectId(env);
  if (!project) throw new Error('Firebase runtime project is required to generate application URLs.');
  const target = Object.values(environments).find(value => value.projectId === project);
  if (!target) throw new Error('Hosting sites are not registered for the selected Firebase project.');
  const origin = env.APPLICATION_ORIGIN || `https://${project}.web.app`;
  const url = new URL(origin);
  const sites = target.hostingSites;
  const allowed = sites.flatMap(site => [`${site}.web.app`, `${site}.firebaseapp.com`]);
  if (url.protocol !== 'https:' || !allowed.includes(url.hostname) || url.port || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Application origin must belong to the selected Firebase project.');
  }
  return url.origin;
}
