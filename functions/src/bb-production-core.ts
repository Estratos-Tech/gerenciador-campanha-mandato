import {BbError,object,scalarText,buildPixPayload,type JsonObject,type SandboxPayment} from './bb-pix-core';
import {payableExpense} from './payment-expenses';
export function productionPayer(value:unknown){
 const a=object(value);const numeric=(key:string,max:number)=>{const s=scalarText(a[key]);if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<=0||Number(s)>max)throw new BbError('failed-precondition',`Configure ${key} da conta de produção.`);return Number(s);};
 if(!/^\d{14}$/.test(scalarText(a.cnpj).replace(/\D/g,'')))throw new BbError('failed-precondition','Configure o CNPJ da conta pagadora.');
 const digit=scalarText(a.accountDigit).toUpperCase();if(!/^[0-9X]$/.test(digit))throw new BbError('failed-precondition','Configure o dígito da conta de produção.');
 const type=Number(a.paymentType);if(![126,128].includes(type))throw new BbError('failed-precondition','Informe o produto contratado: 126 (fornecedores) ou 128 (diversos).');
 return {...(scalarText(a.contract).trim()?{numeroContrato:numeric('contract',999999999)}:{}),agenciaDebito:numeric('agency',9999),contaCorrenteDebito:numeric('account',999999999999),digitoVerificadorContaCorrente:digit,tipoPagamento:type};
}
export function productionKey(type:unknown,value:unknown){
 const keyType=scalarText(type);let key=scalarText(value).trim();
 if(keyType==='phone'){key=key.replace(/[\s()+-]/g,'');if(key.startsWith('55')&&key.length>=12)key=key.slice(2);if(!/^[1-9]\d{9,10}$/.test(key))throw new BbError('invalid-argument','Chave Pix de telefone inválida.');}
 else if(keyType==='cpfCnpj'){key=key.replace(/\D/g,'');if(!/^(\d{11}|\d{14})$/.test(key)||/^(\d)\1+$/.test(key))throw new BbError('invalid-argument','Chave Pix CPF/CNPJ inválida.');}
 else if(keyType==='email'){if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)||key.length>77)throw new BbError('invalid-argument','Chave Pix de e-mail inválida.');}
 else if(keyType==='random'){if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))throw new BbError('invalid-argument','Chave Pix aleatória inválida.');}
 else throw new BbError('invalid-argument','Cadastre o tipo e a chave Pix do favorecido no Financeiro.');
 return {keyType:keyType as SandboxPayment['keyType'],key};
}
export function productionExpense(id:string,data:JsonObject,tenant:string){const expense=payableExpense(id,data,tenant);if(!expense)return null;return {...expense,...productionKey(data.pixKeyType,data.pixKey)};}
export function productionPayload(number:number,date:string,payments:SandboxPayment[],payer:ReturnType<typeof productionPayer>){
 if(!payments.length||payments.length>250)throw new BbError('invalid-argument','Selecione de 1 a 250 despesas.');
 const seen=new Set<string>();for(const p of payments){productionKey(p.keyType,p.key);if(!Number.isSafeInteger(p.amountCents)||p.amountCents<=0||p.amountCents>99999999999)throw new BbError('invalid-argument','Valor inválido.');const k=p.keyType+':'+p.key;if(seen.has(k))throw new BbError('invalid-argument','Chave Pix repetida: revise as despesas do favorecido antes de enviar.');seen.add(k);}
 const {numeroContrato: _sandboxContract, ...result}=buildPixPayload(number,date,payments);return {...result,...payer,listaTransferencias:result.listaTransferencias.map(p=>({...p,descricaoPagamento:'Pagamento de despesa'}))};
}
