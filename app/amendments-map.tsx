import {useEffect,useMemo,useState} from 'react';
import type {Unified} from './amendments-types';
import {buildAmendmentMap,parentAmendmentTerritory,summarizeMunicipalityIndications,summarizeMunicipalityExecution,summarizeStateFinancials,type AmendmentTerritorySelection} from './amendments-map-model';
import {reportMoney} from './amendment-report-projection';
const municipalityIndicators=[
 {key:'committed',label:'Empenhado',purpose:'Compromissos orçamentários atribuíveis ao município.',calculation:'Parcelas SIOP únicas por beneficiário e classificação; FNAS como fonte alternativa.'},
 {key:'paid',label:'Pago / repasse publicado',purpose:'Pagamentos ou repasses publicados atribuíveis ao município; não confirma crédito em conta.',calculation:'Operações oficiais únicas; documentos globais e fontes alternativas não são somados sem conciliação.'},
 {key:'withoutCommitment',label:'Sem empenho',purpose:'Indicações com saldo ainda não empenhado na mesma parcela.',calculation:'Soma de max(indicado − empenhado, 0) por beneficiário/classificação, somente com operandos confirmados e compatíveis.'},
] as const;
/** Financial territory details use only the authorized snapshot. No map/cartography is loaded. */
export function AmendmentsTerritoryDetails({rows,loading,selection,onSelectionChange}:{rows:readonly Unified[];loading:boolean;selection:AmendmentTerritorySelection;onSelectionChange:(selection:AmendmentTerritorySelection)=>void}){
 const model=useMemo(()=>buildAmendmentMap(rows),[rows]);
 const {uf:selected,municipality:selectedMunicipality}=selection;
 const [municipalityDetailsOpen,setMunicipalityDetailsOpen]=useState(!!selectedMunicipality);
 useEffect(()=>{setMunicipalityDetailsOpen(!!selectedMunicipality);},[selected,selectedMunicipality]);
 const selectedState=model.states.find(state=>state.uf===selected)||null;
 const municipality=selectedState?.municipalities.find(item=>item.name===selectedMunicipality)||null;
 const selectedStateTotals=selectedState&&selected&&!selectedMunicipality?summarizeStateFinancials(selectedState.uf,selectedState.amendments,rows):null;
 const selectedMunicipalIndication=municipality&&selectedState?summarizeMunicipalityIndications(selectedState.uf,municipality.name,municipality.amendments,rows):null;
 const selectedExecution=municipality&&selectedState?summarizeMunicipalityExecution(selectedState.uf,municipality.name,municipality.amendments,rows):null;
 const choices=useMemo(()=>new Map(model.states.flatMap(state=>[[JSON.stringify([state.uf,'']),{uf:state.uf,municipality:''}] as const,...state.municipalities.map(city=>[JSON.stringify([state.uf,city.name]),{uf:state.uf,municipality:city.name}] as const)])),[model]);
 const focusKey=JSON.stringify([selected,selectedMunicipality]);
 return <section className="amendments-territory-details" aria-labelledby="territory-details-title">
 <header className="panel-head"><div><h2 id="territory-details-title">Detalhamento territorial</h2><p>Os filtros no topo definem a listagem e o PDF. Escolha o território em foco para consultar seus valores, sem somar a seleção múltipla.</p></div></header>
 <div className="territory-focus-controls"><label>Território em foco<select aria-label="Território em foco" value={focusKey} disabled={loading} onChange={event=>onSelectionChange(choices.get(event.target.value)||{uf:'',municipality:''})}><option value={JSON.stringify(['',''])}>País · escolha um estado ou município</option>{selected&&!choices.has(focusKey)&&<option value={focusKey}>{selectedMunicipality?`${selectedMunicipality} · `:''}{selected} · indisponível neste recorte</option>}{model.states.map(state=><optgroup label={state.uf} key={state.uf}><option value={JSON.stringify([state.uf,''])}>{state.uf} · detalhamento estadual</option>{state.municipalities.map(city=><option key={city.name} value={JSON.stringify([state.uf,city.name])}>{city.name} · {state.uf}</option>)}</optgroup>)}</select></label><button type="button" className="ghost-button" disabled={!selected} title={selectedMunicipality?`Voltar para ${selected}`:selected?'Voltar ao país':'Você está no país'} onClick={()=>onSelectionChange(parentAmendmentTerritory(selection))}>Voltar</button>{selected&&<button type="button" className="ghost-button" onClick={()=>onSelectionChange({uf:'',municipality:''})}>Ver Brasil</button>}</div>
 {loading?<p role="status">Carregando detalhamento territorial…</p>:<>
 {!selected&&<p className="reference-note">Selecione um estado ou município nos filtros ou no campo de foco para abrir o detalhamento.</p>}
 {selected&&!selectedState&&<p className="reference-note">Território em foco sem registros disponíveis neste recorte; ausência de informação não equivale a zero.</p>}
          {selectedStateTotals&&<details className="municipality-budget state-budget" open><summary><span>Detalhamento estadual · {selectedStateTotals.uf}</span><small>{selectedStateTotals.amendments} emendas · {selectedStateTotals.municipalities??'Não informado'} municípios identificados</small></summary><div className="municipality-budget-content"><h3>Parcelas municipais identificadas no estado</h3><p className="municipality-budget-note">Estado em foco. A listagem e o PDF seguem os filtros selecionados; estes valores não somam a seleção múltipla.</p><p className="municipality-budget-note">Subtotal conhecido, com cobertura parcial. Não representa a dotação integral das emendas nem o total exclusivo de toda a UF. Registros estruturados somente com UF identificados: {selectedStateTotals.ufOnlyRecords??'Não informado'}. Essas parcelas permanecem fora da atribuição municipal.</p><div className="municipality-indicator-totals">{([['indications','Dotação'],['committed','Empenhado'],['paid','Pago / repasse publicado'],['withoutCommitment','Sem empenho']] as const).map(([key,label])=><details className="municipality-indicator" key={key}><summary><span>{label}</span>{key==='indications'&&<small>Valor indicado</small>}<strong>{reportMoney(selectedStateTotals.metrics[key].amount)}</strong><i>Entenda o indicador</i></summary><div className="municipality-indicator-help"><p><b>Escopo:</b> parcelas municipais conhecidas na UF; cobertura parcial. Não confirma crédito em conta.</p><p><b>Cálculo:</b> {selectedStateTotals.metrics[key].formula}</p><p>O backend deduplica as parcelas antes de devolver o resumo. Registros somente estaduais e vínculos conflitantes não são atribuídos. Sem empenho não é calculado quando faltam operandos comparáveis.</p></div></details>)}</div></div></details>}
          {selected && municipality && (
            <details
              className="municipality-budget"
              aria-labelledby="municipality-budget-title"
              open={municipalityDetailsOpen}
              onToggle={(event) =>
                setMunicipalityDetailsOpen(event.currentTarget.open)
              }
            >
              <summary>
                <span>Detalhamento municipal</span>
                <strong>
                  {municipality.name} · {selectedState?.uf}
                </strong>
                <small>
                  {municipality.amendments.length} emenda
                  {municipality.amendments.length === 1 ? "" : "s"}
                </small>
              </summary>
              <div className="municipality-budget-content">
                <header>
                  <div>
                    <p className="eyebrow">
                      Detalhamento municipal · {selectedState?.uf}
                    </p>
                    <h3 id="municipality-budget-title">{municipality.name}</h3>
                    <p>
                      Detalhes do município em foco; a listagem e o PDF seguem os filtros selecionados. Não é um total da seleção múltipla.
                    </p>
                  </div>
                  <span className="coverage">
                    {municipality.amendments.length} emenda
                    {municipality.amendments.length === 1 ? "" : "s"}
                  </span>
                </header>
                <h4>Execução atribuível ao município</h4>
                <p className="municipality-budget-note">
                  Somente parcelas com vínculo territorial seguro. Valores não informados não equivalem a zero. Propostas e demais saldos das emendas permanecem na ficha de cada emenda.
                </p>
                <div
                  className="municipality-indicator-totals"
                  aria-label="Indicadores financeiros do detalhamento municipal"
                >
                <details className="municipality-indicator">
                  <summary><span>Dotação</span><small>Valor indicado</small><strong>{reportMoney(selectedMunicipalIndication?.amount??null)}</strong><i>Entenda o indicador</i></summary>
                  <div className="municipality-indicator-help"><p><b>Cobertura:</b> {selectedMunicipalIndication?.coverage==='confirmed'?'Confirmada':selectedMunicipalIndication?.amount!=null?'Valor conhecido · cobertura parcial':'Indicação não informada'}</p><p><b>Para que serve:</b> mostra somente indicações atribuíveis a este município e UF, por registro publicado ou CNPJ completo com vínculo territorial unívoco na mesma emenda.</p><p><b>Cálculo:</b> o backend aplica a projeção canônica por beneficiário e classificação, excluindo fontes repetidas. Propostas, programações e repasses não são somados como indicação.</p><p>{selectedMunicipalIndication?.known||0}/{selectedMunicipalIndication?.total||0} emendas vinculadas têm parcela localizada. {selectedMunicipalIndication?.unlocatedIndications||0} indicações sem localização segura permanecem fora do total. Ausência de informação não equivale a zero.</p></div>
                </details>
                  {municipalityIndicators.map(
                    ({ key, label, purpose, calculation }) => {
                      const isMunicipal=key==='committed'||key==='paid'||key==='withoutCommitment';
                      const total = selectedExecution?.[key];
                      return (
                        <details key={key} className="municipality-indicator">
                          <summary>
                            <span>{label}</span>
                            <strong
                              title={`${label}: ${reportMoney(total?.amount ?? null)}`}
                            >
                              {reportMoney(total?.amount ?? null)}
                            </strong>
                            <i>Entenda o indicador</i>
                          </summary>
                          <div className="municipality-indicator-help">
                            <p><b>Cobertura:</b> {total?.coverage==='confirmed'?'Confirmada':total?.amount!=null?'Valor conhecido · cobertura parcial':'Valor não informado; cobertura indisponível'}</p>
                            <p>
                              <b>Para que serve:</b> {purpose}
                            </p>
                            <p>
                              <b>Cálculo:</b> {isMunicipal?key==='committed'?'Parcelas SIOP por beneficiário e classificação; FNAS alternativo sem somar novamente.':key==='paid'?'Repasses/OB atribuíveis ao município; documento global sem parcela exclusiva é excluído. Não confirma crédito em conta.':'Máximo entre indicado e empenhado da mesma parcela SIOP, com operandos compatíveis e confirmados. Cobertura incompleta permanece explícita.':calculation}
                            </p>
                          </div>
                        </details>
                      );
                    },
                  )}
                </div>

              </div>
            </details>
          )}

 </>}
 </section>;
}

/** Compatibility export for existing consumers; renders details without geographic visualization. */
export const AmendmentsMap=AmendmentsTerritoryDetails;
