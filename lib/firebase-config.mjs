const productionProject = 'campanha-ulissis-lima';
const productionConfig = {
  apiKey: 'AIzaSyAm6thIcL_AvfpGuvZu8_2U8oF7jo6iIjY',
  authDomain: `${productionProject}.firebaseapp.com`,
  projectId: productionProject,
  storageBucket: `${productionProject}.firebasestorage.app`,
  messagingSenderId: '682289196715',
  appId: '1:682289196715:web:36f8d6f6f5baabafa011ee',
};
const emulatorConfig = {
  apiKey: 'fake-api-key-for-local-emulators',
  authDomain: 'demo-campanha-local.firebaseapp.com',
  projectId: 'demo-campanha-local',
  storageBucket: 'demo-campanha-local.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:local-emulator',
};

/**
 * Resolve Vite's frontend environment without importing Firebase or browser APIs.
 * @param {{ DEV?: boolean, VITE_USE_EMULATORS?: string, VITE_DEPLOY_ENVIRONMENT?: string, VITE_FIREBASE_CONFIG?: string }} env
 * @param {string} hostname
 */
export function resolveFirebaseConfig(env, hostname = '') {
  const deployment = env.VITE_DEPLOY_ENVIRONMENT;
  if (deployment !== undefined && deployment !== 'homologacao' && deployment !== 'producao') {
    throw new Error('VITE_DEPLOY_ENVIRONMENT must be homologacao or producao when set.');
  }

  const raw = env.VITE_FIREBASE_CONFIG;
  if (deployment && (typeof raw !== 'string' || !raw.trim())) {
    throw new Error('VITE_FIREBASE_CONFIG JSON is required for deployment.');
  }

  let config = { ...productionConfig };
  if (raw !== undefined) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('VITE_FIREBASE_CONFIG must be valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('VITE_FIREBASE_CONFIG must be a JSON object.');
    }
    for (const key of ['apiKey', 'authDomain', 'projectId', 'appId']) {
      if (typeof parsed[key] !== 'string' || !parsed[key].trim()) {
        throw new Error(`VITE_FIREBASE_CONFIG.${key} must be a nonempty string.`);
      }
    }
    for (const key of ['storageBucket', 'messagingSenderId']) {
      if (key in parsed && (typeof parsed[key] !== 'string' || !parsed[key].trim())) {
        throw new Error(`VITE_FIREBASE_CONFIG.${key} must be a nonempty string when provided.`);
      }
    }
    // Only pass recognized fields through to Firebase; never merge production defaults.
    config = Object.fromEntries(
      ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId']
        .filter(key => key in parsed)
        .map(key => [key, parsed[key].trim()]),
    );
  }

  const productionHosts = [
    `${productionProject}.firebaseapp.com`,
    `${productionProject}.web.app`,
    `${productionProject}.firebasestorage.app`,
    `${productionProject}.appspot.com`,
  ];
  const pointsToProduction = (value = '') => {
    const host = value.toLowerCase().replace(/^(?:https?:\/\/|gs:\/\/)/, '').split(/[/:?#]/)[0].replace(/\.$/, '');
    return productionHosts.some(productionHost => host === productionHost || host.endsWith(`.${productionHost}`));
  };
  if (deployment === 'homologacao' && (
    config.projectId === productionProject ||
    pointsToProduction(config.authDomain) || pointsToProduction(config.storageBucket)
  )) {
    throw new Error('homologacao must not target the production Firebase project, authDomain or storageBucket.');
  }
  if (deployment === 'producao' && config.projectId !== productionProject) {
    throw new Error(`producao must target Firebase project ${productionProject}.`);
  }

  const localFrontend = ['127.0.0.1', 'localhost', '::1'].includes(hostname);
  const useEmulators = !deployment && env.VITE_USE_EMULATORS !== 'false' && (env.DEV === true || localFrontend);
  return { firebaseConfig: useEmulators ? { ...emulatorConfig } : config, useEmulators };
}
