import {createSecureContext} from 'node:tls';
import {createPrivateKey, X509Certificate} from 'node:crypto';
import * as forge from 'node-forge';
import {HttpsError} from 'firebase-functions/v2/https';

// Convert legacy PKCS#12 encryption in memory only; TLS validation stays enabled.
export function compatiblePfx(encoded: string, password?: string): string {
  const bytes = Buffer.from(encoded, 'base64');
  try {createSecureContext({pfx:bytes,passphrase:password});return encoded;}
  catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!/unsupported|legacy/i.test(message)) {
      if (/mac verify|password|decrypt/i.test(message)) throw new HttpsError('invalid-argument','Não foi possível abrir o certificado A1: a senha não foi aceita ou o arquivo está danificado. Confira a senha do arquivo PFX.');
      throw new HttpsError('invalid-argument','Não foi possível abrir o certificado A1. Envie um arquivo PFX/P12 válido, contendo a chave privada e sua senha de exportação.');
    }
  }
  try {
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(bytes.toString('binary')), password || '');
    const bags = p12.safeContents.flatMap(s=>s.safeBags);
    const keys = bags.filter(b=>b.key).map(b=>b.key!);
    const certificates = bags.filter(b=>b.cert).map(b=>b.cert!);
    if(keys.length!==1 || !certificates.length) throw new Error('missing identity');
    const key = createPrivateKey(forge.pki.privateKeyToPem(keys[0]));
    const leaf = certificates.find(c=>new X509Certificate(forge.pki.certificateToPem(c)).checkPrivateKey(key));
    if(!leaf) throw new Error('missing matching certificate');
    const chain = [leaf,...certificates.filter(c=>c!==leaf)];
    const converted = forge.pkcs12.toPkcs12Asn1(keys[0],chain,password || '',{algorithm:'aes256',count:100000,useMac:true});
    const normalized = Buffer.from(forge.asn1.toDer(converted).getBytes(),'binary');
    createSecureContext({pfx:normalized,passphrase:password});
    return normalized.toString('base64');
  } catch(error) {
    const msg=error instanceof Error?error.message:'';
    if(/password|mac could not be verified|decrypt/i.test(msg)) throw new HttpsError('invalid-argument','Não foi possível abrir o certificado A1: a senha não foi aceita ou o arquivo está danificado. Confira a senha do arquivo PFX.');
    throw new HttpsError('invalid-argument','Não foi possível converter o certificado A1 para um formato compatível. Reexporte como PFX/P12 incluindo a chave privada e usando AES, ou solicite suporte com o arquivo original.');
  }
}
