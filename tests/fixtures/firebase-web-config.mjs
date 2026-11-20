import {firebaseEnvironments} from '../../lib/firebase-environments.mjs';
// Test/build configuration only. Never exported to a development runtime or deploy.
export function fixtureWebConfig(environment='homologacao') {
  const {projectId,projectNumber}=firebaseEnvironments[environment];
  return {apiKey:'compile-only-fixture',projectId,authDomain:`${projectId}.firebaseapp.com`,storageBucket:`${projectId}.firebasestorage.app`,messagingSenderId:projectNumber,appId:`1:${projectNumber}:web:fixture`};
}

export function mockAuthMetadata(config) {
  return async input => {
    const url=new URL(String(input));
    if(url.origin==='https://identitytoolkit.googleapis.com' && url.pathname==='/v1/projects' && url.searchParams.get('key')===config.apiKey) {
      return Response.json({projectId:config.messagingSenderId});
    }
    throw new Error('Unexpected network request in the UI fixture.');
  };
}
