'use client';
import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UploadCloud } from 'lucide-react';
import { strategyErrorMessage } from '@/lib/strategy-error-message.mjs';

type Summary = { certificateFileName?: string; version: string | null; configurationState: 'not_configured' | 'configured'; ready: boolean; stored: Record<string, boolean>; account: Record<string, string> };
const fields = [['appKey', 'App Key'], ['clientId', 'Client ID'], ['clientSecret', 'Client Secret'], ['passphrase', 'Senha do certificado A1']] as const;
const accounts = [['cnpj', 'CNPJ da conta'], ['agency', 'Agência'], ['account', 'Conta'], ['accountDigit', 'Dígito da conta'], ['contract', 'Número do convênio / contrato'], ['paymentType','Produto contratado (126 fornecedores / 128 diversos)']] as const;
const invoke = httpsCallable<Record<string, unknown>, Summary & { message?: string }>(functions, 'manageBbPixSandbox');

const settingsInvoke = httpsCallable<Record<string, unknown>, Summary>(functions, 'manageBbBankSettings');

function EnvironmentSettings({ tenantId, environment }: { tenantId: string; environment: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [account, setAccount] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoadFailed(false); setMessageIsError(false);
    settingsInvoke({ action: 'settingsGet', tenantId, environment }).then(({ data }) => {
      if (active) { setSummary(data); setAccount(data.account); setMessage(''); }
    }).catch(() => { if (active) { setLoadFailed(true); setMessageIsError(true); setMessage('Não foi possível carregar a configuração bancária.'); } });
    return () => { active = false; };
  }, [tenantId, environment, loadAttempt]);
  async function save() {
    setBusy(true); setMessage(''); setMessageIsError(false);
    try {
      const { data } = await settingsInvoke({ action: 'settingsSave', tenantId, environment, version: summary?.version, values, account });
      setSummary(data); setValues({}); setFileKey(k => k + 1);
      setMessage(environment === 'production' ? 'Dados de produção salvos. Teste a conexão e ative o ambiente após completar a conta pagadora.' : 'Configuração salva. Use Testar conexão para validar com o BB.');
    } catch (error) { setMessageIsError(true); setMessage(strategyErrorMessage(error, 'Não foi possível salvar a configuração bancária.')); }
    finally { setBusy(false); }
  }
  async function removeCertificate() {
    setBusy(true); setMessage(''); setMessageIsError(false);
    try {
      const {data} = await settingsInvoke({action:'settingsSave',tenantId,environment,version:summary?.version,removeCertificate:true});
      setSummary(data); setValues({}); setFileKey(k=>k+1); setMessage('Certificado e senha removidos da configuração ativa.');
    } catch(error) {setMessageIsError(true);setMessage(strategyErrorMessage(error, 'Não foi possível excluir o certificado.'));}
    finally {setBusy(false);}
  }
  async function test() {
    setBusy(true); setMessage(''); setMessageIsError(false);
    try { const { data } = await invoke({ action: 'testConnection', tenantId, environment }); setMessage(data.message || 'Conexão confirmada.'); }
    catch (error) { setMessageIsError(true); setMessage(strategyErrorMessage(error, 'Falha ao testar a conexão bancária.')); }
    finally { setBusy(false); }
  }
  return <div className="mt-5 space-y-4">
    <p className="text-sm text-muted-foreground">{environment === 'sandbox' ? 'Ambiente de teste: utiliza os dados fictícios de pagamento do BB.' : 'Produção: cadastre a aplicação e a conta deste cliente. O envio exige ativar este ambiente. A aprovação dos lotes é feita exclusivamente no BB PJ.'}</p>
    <p className="text-sm text-muted-foreground">Os segredos são criptografados no servidor. Campos vazios mantêm o valor salvo. Trocar a configuração não altera a conta vinculada aos lotes anteriores.</p>
    {summary?.configurationState === 'not_configured' && <p role="status" className="text-sm">Configuração ainda não cadastrada. Preencha os dados e salve para iniciar. As operações bancárias permanecem indisponíveis até completar e validar a configuração.</p>}
    {summary && <><fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
      {fields.map(([name, label]) => <label key={name} className="text-sm font-medium">{label}<Input type="password" autoComplete="new-password" value={values[name] || ''} onChange={e => setValues(v => ({ ...v, [name]: e.target.value }))} placeholder={summary?.stored[name] && !(name === 'passphrase' && values.pfxBase64) ? 'Já cadastrado · preencha para substituir' : 'Ainda não cadastrado'} className="mt-1" /></label>)}
      <div className="md:col-span-2 text-sm" role="status">{summary?.stored.pfxBase64 ? <><p>Certificado anexado e salvo no servidor: {summary.certificateFileName || 'Certificado A1'}. Não é necessário anexar novamente.</p><Button type="button" variant="outline" onClick={removeCertificate}>Excluir certificado e senha</Button></> : <p>Nenhum certificado anexado. Envie o A1 deste cliente e informe a senha correspondente.</p>}</div>
      <label data-slot="file-upload" className="flex cursor-pointer flex-col items-center gap-2 p-5 text-center text-sm font-medium"><UploadCloud aria-hidden="true" className="size-6 text-primary"/><span>Certificado A1 (.pfx ou .p12) {summary?.stored.pfxBase64 && '· cadastrado'}</span><span className="text-xs text-muted-foreground">Clique para selecionar um arquivo de até 500 KB</span>{values.certificateFileName && <span className="text-xs">Selecionado: {values.certificateFileName}</span>}<Input key={fileKey} className="sr-only" type="file" accept=".pfx,.p12" onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) { setValues(v => { const next = { ...v }; delete next.pfxBase64; delete next.certificateFileName; delete next.passphrase; return next; }); return; }
        if (file.size > 500000) { setMessageIsError(true); setMessage('O certificado deve ter até 500 KB.'); e.target.value = ''; return; }
        setBusy(true);
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
          setValues(v => ({ ...v, pfxBase64: btoa(binary), certificateFileName: file.name, passphrase: '' })); setMessageIsError(false); setMessage('Certificado selecionado. Informe a senha correspondente e salve.');
        } catch { setMessageIsError(true); setMessage('Não foi possível ler o arquivo.'); }
        finally { setBusy(false); }
      }} /></label>
      {environment === 'production' && accounts.map(([name, label]) => <label key={name} className="text-sm font-medium">{label}<Input className="mt-1" maxLength={50} value={account[name] || ''} onChange={e => setAccount(a => ({ ...a, [name]: e.target.value }))} /></label>)}
    </fieldset>
    <div className="flex flex-wrap gap-3"><Button disabled={busy || !summary} onClick={save}>{busy ? 'Aguarde…' : 'Salvar configuração'}</Button>{<Button variant="outline" disabled={busy || !summary?.ready || Object.values(values).some(Boolean)} onClick={test}>Testar conexão salva</Button>}<Button variant="outline" disabled={busy || !summary?.ready || Object.values(values).some(Boolean)} onClick={async()=>{setBusy(true);setMessage('');setMessageIsError(false);try{const {data}=await invoke({action:'activateEnvironment',tenantId,environment});setMessage(data.message||'Ambiente ativado. Reabra Pagamentos.');}catch(e){setMessageIsError(true);setMessage(strategyErrorMessage(e,'Falha ao ativar o ambiente bancário.'));}finally{setBusy(false);}}}>Usar este ambiente em Pagamentos</Button></div>
    </>}
    {message && <p role={messageIsError ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${messageIsError ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-border bg-muted/40'}`}>{message}</p>}
    {loadFailed && <Button type="button" variant="outline" onClick={() => { setMessage(''); setLoadAttempt(attempt => attempt + 1); }}>Tentar carregar configuração novamente</Button>}
    {!summary && !loadFailed && <p role="status" className="text-sm text-muted-foreground">Carregando configuração…</p>}
  </div>;
}
export function BbBankSettings({ tenantId }: { tenantId: string }) {
  const [environment, setEnvironment] = useState('sandbox');
  return <section className="mandate-surface mt-7 rounded-2xl border bg-card p-5"><h2 className="font-black text-lg">Banco do Brasil · Pagamentos</h2><p className="mt-2 text-sm text-muted-foreground">Configuração exclusiva da campanha selecionada. Teste e produção têm credenciais independentes.</p><label className="mt-4 block text-sm font-medium">Ambiente<select className="mandate-control mt-1 block rounded-md border bg-background p-2" value={environment} onChange={e => setEnvironment(e.target.value)}><option value="sandbox">Sandbox (teste)</option><option value="production">Produção (aprovação no BB PJ)</option></select></label><EnvironmentSettings key={`${tenantId}-${environment}`} tenantId={tenantId} environment={environment} /></section>;
}
