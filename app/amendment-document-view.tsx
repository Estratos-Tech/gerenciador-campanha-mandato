'use client';
import {useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
type Execution={year:number;document:string;commitment:string;paymentDocument:string;beneficiary:string;beneficiaryDocument:string;budgetUnit:string;phase:string;date:string;amount:number|null;species:string;checkedAt:string;intermediary?:boolean;finalBeneficiaries?:{id:string;name:string;document:string;amount:number|null;municipality:string;uf:string}[];finalBeneficiariesStatus?:string;finalBeneficiariesMessage?:string};
export function AmendmentDocumentView({tenantId,amendment,document,collective=false,documentPage}:{tenantId:string;amendment:string;document:string;collective?:boolean;documentPage?:number}){
  const [data,setData]=useState<Execution|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function load(){
    setBusy(true);setError('');
    try{const r=await httpsCallable<unknown,Execution>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:collective?'collectiveExecutionDocument':'executionDocument',filter:{year:Number(amendment.slice(0,4)),...(documentPage?{page:documentPage}:{})},amendment,document});setData(r.data);}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar o documento.');}finally{setBusy(false);}
  }
  return <div className="mt-2">
    {!data&&<Button variant="outline" size="sm" disabled={busy} onClick={load}>{busy?'Consultando documento…':'Ver beneficiário, unidade e valor'}</Button>}
    {error&&<p role="alert" className="mt-2 text-destructive">{error}</p>}
    {data&&<div className="rounded-xl bg-muted/40 p-3 space-y-2">
      <dl className="grid gap-2 sm:grid-cols-2">{[
        ['Exercício da emenda',String(data.year)],['Unidade orçamentária',data.budgetUnit],
        [data.intermediary?'Intermediário do pagamento':'Beneficiário / favorecido',data.beneficiary],['CPF/CNPJ publicado',data.beneficiaryDocument],
        [data.commitment?'Nº empenho':data.paymentDocument?'Nº pagamento (OB)':'Nº documento',data.document],
        ['Fase / espécie',[data.phase,data.species].filter(Boolean).join(' · ')],
        ['Valor deste documento',data.amount===null?'Não informado':data.amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})],['Data do documento',data.date]
      ].map(([label,value])=><div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value||'Não informado pela fonte'}</dd></div>)}</dl>
      {data.intermediary&&<div className="space-y-2"><h5 className="font-semibold">Favorecidos finais publicados</h5>{data.finalBeneficiariesStatus==='partial'&&<p role="alert" className="text-amber-700">Consulta incompleta: {data.finalBeneficiariesMessage}</p>}{!data.finalBeneficiaries?.length&&<p>Nenhum favorecido final retornado nesta consulta; não atribua o valor do intermediário a um município.</p>}{data.finalBeneficiaries?.map(b=><p key={b.id}>{b.name} · {b.document} · {b.municipality}/{b.uf} · <strong>{b.amount===null?'Valor não informado':b.amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></p>)}</div>}
      <p className="text-xs text-muted-foreground">Portal da Transparência · consultado em {new Date(data.checkedAt).toLocaleString('pt-BR')}. Empenhos, liquidações, pagamentos e anulações são etapas e movimentos distintos; não some seus valores. O favorecido de uma compra pode ser o fornecedor, diferente do beneficiário da emenda.</p>
    </div>}
  </div>;
}
