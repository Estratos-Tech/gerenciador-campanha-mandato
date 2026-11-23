import {useEffect,useId,useState} from 'react';
import {Combobox,ComboboxInput,ComboboxContent,ComboboxList,ComboboxItem,ComboboxEmpty} from '@/components/ui/combobox';
import {normalizeReportText,type ReportFacetOption} from './amendment-report-filters';
import {Button} from '@/components/ui/button';

/** Typing searches suggestions; only a choice (or clearing) changes the applied filter. */
export function AmendmentReportAutocomplete({label,value,options,disabled=false,onChange,allLabel,emptyLabel}:{label:string;value:string;options:readonly ReportFacetOption[];disabled?:boolean;onChange:(key:string)=>void;allLabel:string;emptyLabel:string}){
  const id=useId(),items=[{key:'all',label:allLabel},{key:'unidentified',label:emptyLabel},...options];
  const selected=items.find(option=>option.key===value)||{key:value,label:'Seleção indisponível nesta consulta'};
  const [draft,setDraft]=useState<string|undefined>();
  useEffect(()=>setDraft(undefined),[value]);
  const query=normalizeReportText(draft||'');
  const matches=query?items.filter(option=>normalizeReportText(option.label).includes(query)):items;
  return <div className="min-w-0 space-y-1 text-sm">
    <label htmlFor={id} className="font-medium">{label}</label>
    <div className="flex items-start gap-1">
      <Combobox items={items} filteredItems={matches} value={selected} inputValue={draft??selected.label} onInputValueChange={(text,details)=>{if(details.reason==='input-change')setDraft(text);}}
        onOpenChange={open=>{if(!open)setDraft(undefined);}} onValueChange={option=>{if(option){setDraft(undefined);onChange(option.key);}}} disabled={disabled}
        itemToStringLabel={option=>option.label} itemToStringValue={option=>option.key} isItemEqualToValue={(left,right)=>left.key===right.key}>
        <ComboboxInput id={id} disabled={disabled} aria-disabled={disabled} aria-describedby={`${id}-help`} className="w-full min-w-0 flex-1" placeholder={`Pesquisar ${label.toLocaleLowerCase('pt-BR')}…`} onFocus={()=>{if(draft===undefined)setDraft('');}}/>
        <ComboboxContent><ComboboxEmpty>Nenhuma opção publicada corresponde à pesquisa.</ComboboxEmpty><ComboboxList>{(option:ReportFacetOption)=><ComboboxItem key={option.key} value={option}>{option.label}</ComboboxItem>}</ComboboxList></ComboboxContent>
      </Combobox>
      <Button type="button" variant="ghost" size="sm" aria-label={`Limpar ${label}`} disabled={disabled||(value==='all'&&draft===undefined)} onClick={()=>{setDraft(undefined);onChange('all');}}>Limpar</Button>
    </div>
    <p id={`${id}-help`} className="text-xs text-muted-foreground">Digite para pesquisar; use as setas e Enter para selecionar. Escape cancela a digitação; Limpar retorna a “Todos”.</p>
  </div>;
}
