"""Build first-round DF candidate geography from official TSE ZIP files."""
import csv, io, json, sys, zipfile, datetime
from collections import defaultdict
votes_zip, locations_zip, regions_path, output = sys.argv[1:]
features = json.load(open(regions_path))['features']
def ring_contains(x,y,ring):
    inside=False
    for (x1,y1),(x2,y2) in zip(ring, ring[1:]+ring[:1]):
        if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1: inside=not inside
    return inside
polygons=[]
for feature in features:
    geom=feature['geometry']; parts=[geom['coordinates']] if geom['type']=='Polygon' else geom['coordinates']
    for part in parts:
        xs=[p[0] for p in part[0]];ys=[p[1] for p in part[0]]
        polygons.append((min(xs),max(xs),min(ys),max(ys),part,feature['properties']['ra_nome']))
def region(lon,lat):
    for a,b,c,d,p,n in polygons:
        if a<=lon<=b and c<=lat<=d and ring_contains(lon,lat,p[0]) and not any(ring_contains(lon,lat,h) for h in p[1:]):return n
    return None
locations={};coord_cache={}
with zipfile.ZipFile(locations_zip) as z:
    name=next(n for n in z.namelist() if n.endswith('_DF.csv'))
    for r in csv.DictReader(io.TextIOWrapper(z.open(name),encoding='cp1252'),delimiter=';'):
        if r['NR_TURNO']!='1':continue
        key=(r['NR_ZONA'],r['NR_SECAO'])
        try:coord=(float(r['NR_LONGITUDE'].replace(',','.')),float(r['NR_LATITUDE'].replace(',','.')))
        except ValueError:continue
        if coord not in coord_cache:coord_cache[coord]=region(*coord)
        locations[key]=coord_cache[coord]
totals={};generated=''
with zipfile.ZipFile(votes_zip) as z:
    name=next(n for n in z.namelist() if n.endswith('_DF.csv'))
    for r in csv.DictReader(io.TextIOWrapper(z.open(name),encoding='cp1252'),delimiter=';'):
        if r['NR_TURNO']!='1' or r['SG_UF']!='DF' or r['NR_VOTAVEL'] in ['95','96']:continue
        # Party-only votes are not candidate votes.
        if r['SQ_CANDIDATO'].startswith('-'):continue
        key=r['CD_CARGO']+'-'+r['NR_VOTAVEL'];v=int(r['QT_VOTOS'])
        item=totals.setdefault(key,{'candidateName':r['NM_VOTAVEL'],'totalVotes':0,'unmappedVotes':0,'regions':defaultdict(int)})
        item['totalVotes']+=v;ra=locations.get((r['NR_ZONA'],r['NR_SECAO']))
        if ra:item['regions'][ra]+=v
        else:item['unmappedVotes']+=v
        generated=r['DT_GERACAO']+' '+r['HH_GERACAO']
for item in totals.values():item['regions']=[{'ra':k,'votes':v} for k,v in sorted(item['regions'].items(),key=lambda p:-p[1])]
payload={'source':'TSE — votação por seção e locais de votação; cruzamento geográfico com RAs do DF','turn':1,'generatedAt':generated,'builtAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'candidates':totals}
with open(output,'w') as f:json.dump(payload,f,ensure_ascii=False,separators=(',',':'))
print('Candidates',len(totals),'unmapped',sum(x['unmappedVotes'] for x in totals.values()))
