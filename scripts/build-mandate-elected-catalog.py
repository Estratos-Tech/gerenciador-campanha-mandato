"""Build a minimal public roster from the official TSE 2022 candidate archive.
Usage: python3 scripts/build-mandate-elected-catalog.py /path/consulta_cand_2022.zip
Only elected state-office public profile fields are published; personal IDs are discarded.
"""
import csv,io,json,zipfile,sys,pathlib
source='https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/consulta_cand_2022.zip'
z=zipfile.ZipFile(sys.argv[1]);rows={};generated=''
for name in z.namelist():
 if not name.endswith('.csv') or name.endswith('_BRASIL.csv'):continue
 for r in csv.DictReader(io.StringIO(z.read(name).decode('latin1')),delimiter=';'):
  if r['CD_CARGO'] not in ['3','4','7','8'] or r['CD_SIT_TOT_TURNO'] not in ['1','2','3']:continue
  generated=r['DT_GERACAO']+' '+r['HH_GERACAO']
  rows[r['SQ_CANDIDATO']]={'id':r['SQ_CANDIDATO'],'uf':r['SG_UF'].lower(),'name':r['NM_URNA_CANDIDATO'],'party':r['SG_PARTIDO'],'office':{'3':'Governador','4':'Vice-governador','7':'Deputado estadual','8':'Deputado distrital'}[r['CD_CARGO']],'status':'Eleito em 2022 · mandato 2023–2026','url':source,'photoUrl':''}
out={'source':source,'generatedAt':generated,'rows':list(rows.values())}
pathlib.Path('functions/src/data/mandate-elected-2022.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print(len(rows),'perfis públicos, sem CPF ou contato pessoal')
