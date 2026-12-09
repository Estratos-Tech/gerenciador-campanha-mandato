"""Extract published fields from a saved report; never import narratives or alerts."""
import argparse, hashlib, json, re
from pathlib import Path
from bs4 import BeautifulSoup

def text(node):
    return node.get_text(' ', strip=True) if node else ''
def main_text(node):
    return ' '.join(str(child).strip() for child in node.contents if isinstance(child,str)).strip()
def money_values(value):
    return [float(v.replace('.','').replace(',','.')) for v in re.findall(r'R\$\s*([\d.]+,\d{2})',value)]
def last_money(value):
    values=money_values(value)
    return values[-1] if values else None
def date(value):
    m=re.search(r'(?<!\d)(\d{2})/(\d{2})/(2026)(?!\d)',value)
    return f'{m[3]}-{m[2]}-{m[1]}' if m else ''

def extract(path):
    raw=path.read_bytes(); soup=BeautifulSoup(raw,'html.parser'); amendments=[]
    snapshot=date(text(soup.select_one('.quando')))
    for card in soup.select('article.cartao'):
        metas=[text(n) for n in card.select('.l3')]
        code=re.search(r'Emenda\s+(\d{12})',' '.join(metas))[1]
        org=text(card.select_one('.orgao')); org_code,org_name=org.split(' ',1)
        action_node=card.select_one('.l2'); action_code=text(action_node.select_one('.mono')).removeprefix('Ação ')
        action_title=main_text(action_node).lstrip(' ·')
        program=re.search(r'Código do programa:\s*(\d+)',' '.join(metas))
        unit=next((v.removeprefix('Unidade: ').split(' · ')[0] for v in metas if v.startswith('Unidade: ')), '')
        deadline=text(card.select_one('.prazo')); m=re.search(r'(\d{2})/(\d{2})',deadline)
        metrics={text(v.select_one('.rot')):last_money(text(v.select_one('.num'))) for v in card.select('.val')}
        rows=[];allocations=[];active_group=None
        for ordinal,tr in enumerate(card.select('tbody tr'),1):
            cells=tr.find_all('td',recursive=False)
            if len(cells)!=8:
                group_doc=re.search(r'\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}',text(tr))
                group_amount=last_money(text(tr))
                if group_doc and group_amount is not None:
                    active_group={'id':f'group-{code}-{ordinal}', 'beneficiaryDocument':re.sub(r'\D','',group_doc[0]),'beneficiary':text(tr.find('strong')),'amount':group_amount,'sourceRow':ordinal}
                    allocations.append(active_group)
                continue # group captions are not operations

            first,party,document,status,indicated,registered,committed,bank=cells
            number=re.search(r'(?:\d{8}-(?:\d-)?\d{6}|\d+/2026|\d{5,})',text(first))
            number=number[0] if number else ''
            party_name=main_text(party)
            if not party_name:party_name=text(party.find('span')) or text(party)
            doc=re.sub(r'\D','',text(document));doc=doc if len(doc)==14 else ''
            primary=text(status.find('b')) or text(status.find('span',class_=lambda value:value!='tri')) or main_text(status) or text(status)
            primary=primary.lstrip('⚠🚨 ')
            sub=' · '.join(text(n) for n in party.select('.sub'))
            if 'Aplicação direta' in text(first):kind='direct_application';source='siop'
            elif 'Fundo Nacional de Assistência Social' in unit:kind='fund_transfer' if text(bank).startswith('Sim') else 'fund_programming';source='fnas'
            elif re.search(r'Indicad|Indicaç',primary) and 'sem proposta' in primary:kind='indication';source='siop'
            elif action_code=='0EC2':kind='action_plan';source='transferegov'
            else:kind='proposal';source='investsus-fns' if 'Fundo Nacional de Saúde' in unit and '/2026' not in number else 'parcerias'
            d=date(sub);date_kind='status_transition' if 'situação desde' in sub else None
            opinion=date(text(status))
            if not d and opinion:d=opinion;date_kind='opinion'
            if not date_kind:d='' # Preserve other dates in detail without calling them opinions.
            # A month-only publication remains month-only, without creating a day.
            published_month=re.search(r'situação de (\d{2}/2026)',text(bank))
            committed_amount=last_money(text(committed))
            if committed_amount is None and 'Não empenhado' in text(committed):committed_amount=0
            paid=last_money(text(bank))
            if paid is None and text(bank)=='Não':paid=0
            row={'id':f'html-{code}-{ordinal:03}', 'source':source,'amendment':code,'year':2026,'beneficiary':party_name,'status':primary,'date':d,'amount':last_money(text(registered)), 'detail':sub,'payment':False,'operationKind':kind,'sourceRow':ordinal,'indicatedAmount':last_money(text(indicated)),'bankOrderPublished':text(bank).startswith('Sim')}
            if active_group and doc!=active_group['beneficiaryDocument']:active_group=None
            if active_group:row['indicationGroupId']=active_group['id']
            elif row['indicatedAmount'] is not None:
                allocations.append({'id':f'allocation-{code}-{ordinal}','beneficiary':party_name,'beneficiaryDocument':doc,'amount':row['indicatedAmount'],'sourceRow':ordinal})
            if source=='investsus-fns' and sub:row['proposalType']=sub.split(' · ')[0]
            if doc:row['beneficiaryDocument']=doc
            if date_kind:row['dateKind']=date_kind
            if published_month:row['paymentPublishedMonth']=published_month[1]
            if ' · ' in party_name and 'beneficiário ainda não identificado' not in party_name:
                row['municipality']=party_name.split(' · ')[-1].strip()
            if source=='investsus-fns' or re.search(r'RONDONIA|RONDÔNIA|\bRO\b',party_name):row['uf']='RO'
            if number:row['proposalId']=number;row['proposalNumber']=number
            ne=re.search(r'2026NE\d+',sub)
            if ne:row['publishedCommitmentNumber']=ne[0]
            instrument=re.search(r'(?:Convênio|Termo de fomento)\s+([A-Z0-9]+)',text(first))
            if instrument:row['instrumentId']=instrument[1]
            ordinance=re.search(r'Portaria\s+(\d+)',sub)
            if ordinance:row['ordinanceNumber']=ordinance[1]
            if kind=='proposal':row.update(objectStage='proposal',amendmentAttributedAmount=row['amount'],proposalPublishedCommitted=committed_amount,proposalPublishedPaid=paid,committed=committed_amount,paid=paid,beneficiaryRole='proposal_recipient')
            elif kind=='action_plan':row.update(objectStage='proposal',amendmentAttributedAmount=row['amount'],proposalPublishedCommitted=committed_amount,proposalPublishedPaid=paid,committed=committed_amount,paid=paid,beneficiaryRole='plan_beneficiary')
            elif kind=='direct_application':row.update(applicationMode='90',beneficiaryRole='direct_executor',committed=committed_amount,paid=paid,beneficiaryAmount=row['indicatedAmount'])
            elif kind.startswith('fund_'):row.update(beneficiaryRole='fund_recipient' if kind=='fund_transfer' else 'programmed_entity',committed=committed_amount,paid=paid)
            else:row.update(objectStage='indication',beneficiaryRole='indication',beneficiaryAmount=row['indicatedAmount'])
            rows.append(row)
        amendments.append({'code':code,'year':2026,'rp':'RP6','organCode':org_code,'organName':org_name,'unitName':unit,'actionCode':action_code,'actionName':action_title,'programCode':program[1] if program else None,'programEndDate':f'2026-{m[2]}-{m[1]}' if m else None,'indicationVisibility':'unavailable' if metrics.get('Sem indicação') is None else 'published','observedTotals':{'budget':metrics.get('Dotação atual'),'committed':metrics.get('Empenhado'),'paid':metrics.get('Pago')},'allocations':allocations,'records':rows})
    return {'version':1,'provenance':{'fileName':path.name,'sha256':hashlib.sha256(raw).hexdigest(),'snapshotDate':snapshot,'kind':'saved-html-report','notice':'Fixture derivada de relatório estático fornecido pelo usuário; não é consulta atual às fontes oficiais. Narrativas, resumos prontos, recomendações e métricas derivadas não foram importados.'},'amendments':amendments}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',type=Path);p.add_argument('output',type=Path);args=p.parse_args()
    data=extract(args.input);args.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    print(f"{len(data['amendments'])} emendas, {sum(len(a['records']) for a in data['amendments'])} registros; sem narrativas.")
