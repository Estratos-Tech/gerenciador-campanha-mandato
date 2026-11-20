import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

// The supported publisher uses the live Actions OIDC source and WIF exclusively;
// local Firebase login tokens or a service-account key cannot be fallback auth.
export function assertPublisherIdentity(env,{read=path=>JSON.parse(readFileSync(path,'utf8')),accounts=()=>createRequire(import.meta.url)('firebase-tools/lib/auth').getAllAccounts()}={}) {
  if(env.GITHUB_ACTIONS!=='true'||env.FIREBASE_TOKEN||!env.GOOGLE_APPLICATION_CREDENTIALS||env.GOOGLE_APPLICATION_CREDENTIALS!==env.GOOGLE_GHA_CREDS_PATH||!env.ACTIONS_ID_TOKEN_REQUEST_URL||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw Error('Publication requires Actions OIDC credentials, without Firebase login token fallback.');
  let adc,expected,actual,cached;
  try {
    adc=read(env.GOOGLE_APPLICATION_CREDENTIALS);
    expected=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);actual=new URL(adc.credential_source?.url??'invalid:');cached=accounts();
  }catch{throw Error('Publisher credential metadata could not be verified.');}
  const source=adc.credential_source;
  const provider=env.GCP_WORKLOAD_IDENTITY_PROVIDER,account=env.GCP_DEPLOY_SERVICE_ACCOUNT;
  if(expected.protocol!=='https:'||!expected.hostname.endsWith('.actions.githubusercontent.com')||expected.port||expected.username||expected.password||actual.origin!==expected.origin||actual.pathname!==expected.pathname||source?.headers?.Authorization!==`Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`||actual.searchParams.get('audience')!==`https://iam.googleapis.com/${provider}`||adc.type!=='external_account'||adc.audience!==`//iam.googleapis.com/${provider}`||adc.token_url!=='https://sts.googleapis.com/v1/token'||decodeURIComponent(adc.service_account_impersonation_url??'')!==`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${account}:generateAccessToken`||source.format?.type!=='json'||source.format?.subject_token_field_name!=='value')throw Error('Publisher credential source/provider/account does not match the approved Actions identity.');
  if(cached.length)throw Error('Publisher must not have cached Firebase user accounts.');
}
