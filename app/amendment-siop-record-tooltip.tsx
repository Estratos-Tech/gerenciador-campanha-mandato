import {formatCnpj} from '@/lib/format-cnpj';
import {Tooltip,TooltipContent,TooltipProvider,TooltipTrigger} from '@/components/ui/tooltip';

const manual='https://orcamento.dados.gov.br/siopdoc/doku.php/api:impositivo';
const programLabels=['Esfera orçamentária','Unidade orçamentária (UO)','Função','Subfunção','Programa','Ação','Localizador'];
const budgetLabels=['IDOC','Identificador de uso (IDUSO)','Fonte de recursos','Natureza da despesa','Resultado primário (RP)'];
export type SiopIdPart={label:string;value:string};

export function parseSiopRecordId(id:string):SiopIdPart[]|null{
  const parts=id.split('-');
  if(parts.length!==4||!/^\d{8}$/.test(parts[0]))return null;
  const program=parts[1].split('.'),budget=parts[2].split('.');
  if(program.length!==7||budget.length!==5||!/^\d{14}$/.test(parts[3]))return null;
  if(!/^\d{2}$/.test(program[0])||!/^\d{5}$/.test(program[1])||!/^\d{2}$/.test(program[2])||!/^\d{3}$/.test(program[3])||!/^\d{4}$/.test(program[4])||!/^[A-Z0-9]{4}$/i.test(program[5])||!/^\d{4}$/.test(program[6]))return null;
  if(!/^\d{4}$/.test(budget[0])||!/^\d$/.test(budget[1])||!/^\d{3,4}$/.test(budget[2])||!/^\d{4}$/.test(budget[3])||!/^\d$/.test(budget[4]))return null;
  return [
    {label:'Emenda no SIOP (sem exercício)',value:parts[0]},
    ...program.map((value,index)=>({label:programLabels[index],value})),
    ...budget.map((value,index)=>({label:budgetLabels[index],value})),
    {label:'CNPJ do beneficiário indicado',value:formatCnpj(parts[3])},
  ];
}

export function SiopRecordIdTooltip({id}:{id:string}){
  const parts=parseSiopRecordId(id);
  if(!parts)return null;
  return <TooltipProvider delay={100}><Tooltip>
    <TooltipTrigger type="button" aria-label={`Entender os campos do registro SIOP ${id}`} className="ml-2 inline-flex rounded border px-2 py-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Entender ID</TooltipTrigger>
    <TooltipContent side="bottom" align="start" className="block max-h-[min(70vh,30rem)] max-w-sm overflow-y-auto p-3 text-left">
      <p className="font-bold">Campos do registro SIOP</p>
      <p className="mt-1 opacity-80">O ID reúne emenda, programação, dotação e CNPJ. Os códigos abaixo identificam classificações; não são valores em reais.</p>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">{parts.map((part,index)=><div key={`${index}:${part.label}`} className="col-span-2 grid grid-cols-subgrid border-t border-current/20 pt-1"><dt>{part.label}</dt><dd className="break-all font-semibold">{part.value}</dd></div>)}</dl>
      <a href={manual} target="_blank" rel="noreferrer" className="mt-2 inline-block underline">Formato oficial no manual do SIOP</a>
    </TooltipContent>
  </Tooltip></TooltipProvider>;
}
