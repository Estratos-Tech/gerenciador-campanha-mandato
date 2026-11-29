import './biblioteca-2.css';

export function AmendmentsConsultationHeader({name,year}:{name:string;year:number|null}){
  return <header className="b2 amendments-consultation-header b2-consultation-header">
    <svg className="amendments-neural-art" viewBox="0 0 520 240" fill="none" aria-hidden="true">
      <path d="M12 170L112 42L232 122L340 33L499 116M12 170L151 205L232 122L360 210L499 116M112 42L340 33M151 205L360 210M112 42L360 210"/>
      {[ [12,170],[112,42],[232,122],[340,33],[499,116],[151,205],[360,210] ].map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r={i===2?6:3.5}/>)}
    </svg>
    <div className="relative"><p className="eyebrow">Inteligência pública · Emendas</p><h1>Inteligência em emendas</h1><p className="amendments-consultation-description">Um panorama para acompanhar recursos, explorar emendas, consultar beneficiários e agir sobre os alertas.</p><div className="amendments-context-chips"><span>{name}</span><span>{year?`Exercício ${year}`:'Carregando exercícios…'}</span></div></div>
  </header>;
}
