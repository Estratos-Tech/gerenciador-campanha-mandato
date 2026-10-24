"""Create public election profiles from official TSE archives, without personal identifiers.
Download consulta_cand_YEAR.zip (1994..2024) and votacao_candidato_uf_1990.zip
from https://cdn.tse.jus.br/estatistica/sead/odsele/ into the directory argument.
Run: python3 scripts/build-mandate-history.py /path/to/archives
Only ordinary-election final elected records are published. Codes change over time:
selection uses the explicit official description, never a universal numeric code.
"""
import csv, io, json, pathlib, sys, zipfile, unicodedata, hashlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
OFFICES={'1':'Presidente','2':'Vice-presidente','3':'Governador','4':'Vice-governador','5':'Senador','6':'Deputado federal','7':'Deputado estadual','8':'Deputado distrital','11':'Prefeito','12':'Vice-prefeito','13':'Vereador'}
UFS='ac al am ap ba ce df es go ma mg ms mt pa pb pe pi pr rj rn ro rr rs sc se sp to br'.split()
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',s.strip().upper()) if not unicodedata.combining(c))
def elected(s):return norm(s) in {'ELEITO','ELEITO POR QP','ELEITO POR MEDIA','MEDIA','ELEITO POR QUOCIENTE PARTIDARIO'}
def clean(s):return '' if not s or s.startswith('#') else s.strip()
def build(folder):
 import urllib.request
 config_url="https://resultados.tse.jus.br/oficial/ele2024/619/config/mun-e000619-cm.json"
 with urllib.request.urlopen(config_url,timeout=30) as response:config=json.load(response)
 municipalities={str(m["cdi"]):{"tse":m["cd"],"uf":state["cd"],"name":m["nm"]} for state in config["abr"] for m in state.get("mu",[]) if m.get("cdi")}
 out=ROOT/'public/data/mandate-history';out.mkdir(parents=True,exist_ok=True)
 (out/'municipalities.json').write_text(json.dumps(municipalities,ensure_ascii=False,separators=(',',':')))
 manifest={'source':'https://dadosabertos.tse.jus.br/','years':{},'missingYears':{'1992':'O catálogo consultado do TSE não disponibiliza a base nacional de candidatos de 1992.'}}
 for year in [1990,*range(1994,2025,2)]:
  name=f'votacao_candidato_uf_{year}' if year==1990 else f'consulta_cand_{year}'
  z=zipfile.ZipFile(folder/(name+'.zip'));byuf={u:{} for u in UFS};totals={u:0 for u in UFS};generated=''
  source=f'https://cdn.tse.jus.br/estatistica/sead/odsele/{"votacao_candidato_uf" if year==1990 else "consulta_cand"}/{name}.zip'
  for entry in z.namelist():
   if not entry.lower().endswith(('.csv','.txt')) or entry.upper().endswith('_BRASIL.CSV'):continue
   reader=io.TextIOWrapper(z.open(entry),encoding='latin1')
   if year==1990:
    # Positional schema checked against Leia-me.pdf in this exact official archive.
    def legacy(reader):
     for a in csv.reader(reader,delimiter=';'):
      if len(a)!=26:raise ValueError('Unexpected 1990 schema')
      yield dict(SG_UF=a[5],SG_UE=a[6],CD_CARGO=a[7],SQ_CANDIDATO=a[9],NM_CANDIDATO=a[10],NM_URNA_CANDIDATO=a[11],DS_SIT_TOT_TURNO=a[18],SG_PARTIDO=a[20],NR_TURNO=a[3],NM_TIPO_ELEICAO='ORDINARIA',DT_GERACAO=a[0],HH_GERACAO=a[1])
    rows=legacy(reader)
   else:rows=csv.DictReader(reader,delimiter=';')
   for r in rows:
    if 'ORDINARIA' not in norm(r.get('NM_TIPO_ELEICAO','')) or 'EXTRA' in norm(r.get('NM_TIPO_ELEICAO','')):continue
    office=r['CD_CARGO'];uf=r['SG_UF'].lower()
    if office not in OFFICES or uf not in byuf:continue
    generated=r['DT_GERACAO']+' '+r['HH_GERACAO'];totals[uf]+=1
    # Presidents belong to the national view, not to every state electorate.
    if office in ['1','2']:uf='br'
    ident=r['SQ_CANDIDATO'];ue=r['SG_UE'];full=clean(r.get('NM_CANDIDATO',''))
    if not ident.isdigit():ident='legacy-'+hashlib.sha256(f'{year}:{uf}:{ue}:{office}:{full}'.encode()).hexdigest()[:18]
    key=f'{ue}:{office}:{ident}';turn=int(r['NR_TURNO']);old=byuf[uf].get(key)
    if old and old['_turn']>turn:continue
    byuf[uf][key]={'id':ident,'uf':uf,'name':clean(r.get('NM_URNA_CANDIDATO','')) or full,'party':clean(r['SG_PARTIDO']),'office':OFFICES[office],'year':year,'photoYear':year,'photoTerritory':ue,'municipalityTse':ue.zfill(5) if office in ['11','12','13'] else None,'municipalityName':clean(r.get('NM_UE','')) if office in ['11','12','13'] else None,'status':f'Eleito em {year}', '_turn':turn,'_elected':elected(r['DS_SIT_TOT_TURNO'])}
  counts={};yearout=out/str(year);yearout.mkdir(exist_ok=True)
  for uf,records in byuf.items():
   rows=[{k:v for k,v in r.items() if not k.startswith('_')} for r in records.values() if r['_elected']]
   counts[uf]=len(rows)
   warnings=[]
   if year<=2002:warnings.append('Acervo histórico do TSE: há lacunas de cobertura; ausência de registro não significa ausência de representante.')
   if year<2004:warnings.append('O catálogo de fotos consultado começa em 2004; não há foto eleitoral nesta base para este ano.')
   payload={'year':year,'source':source,'generatedAt':generated,'rows':rows,'warnings':warnings,'recordsExamined':totals[uf]}
   (yearout/(uf+'.json')).write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
  manifest['years'][str(year)]={'counts':counts,'source':source,'generatedAt':generated}
  print(year,sum(counts.values()),'eleitos',flush=True)
 (out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':')))
if __name__=='__main__':build(pathlib.Path(sys.argv[1]))
