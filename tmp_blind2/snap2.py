import q
from collections import defaultdict
START='2026-09-01'
names={}
for l in q.q("SELECT code,name FROM astock.securities WHERE type='stock' FORMAT TSV").strip().split('\n'):
    a=l.split('\t')
    if len(a)>=2: names[a[0]]=a[1]
def limit_pct(code,name):
    if 'ST' in name: return 0.05
    if code[:3] in ('300','301','688'): return 0.20
    if code[:2] in ('43','83','87','92','82','88'): return 0.30
    return 0.10
def is_zt(code,name,row):
    if row['pc']<=0: return False
    p=row['c']/row['pc']-1
    return p>=limit_pct(code,name)*0.97 and abs(row['c']-row['h'])<=0.012
def build(cutoff):
    txt=q.q(f"""SELECT code,trade_date,open,high,low,close,pre_close,volume,amount
      FROM astock.kline_daily WHERE type='stock' AND trade_date>='{START}' AND trade_date<='{cutoff}' ORDER BY code,trade_date FORMAT TSV""")
    data=defaultdict(list)
    for l in txt.strip().split('\n'):
        r=l.split('\t')
        try: o,h,lo,c,pc,v,amt=map(float,r[2:9])
        except: continue
        data[r[0]].append(dict(d=r[1],o=o,h=h,l=lo,c=c,pc=pc,v=v,amt=amt))
    out={}
    for code,bars in data.items():
        nm=names.get(code,code); st=0
        for i,b in enumerate(bars):
            b['pct']=b['c']/b['pc']-1 if b['pc']>0 else 0
            if is_zt(code,nm,b):
                st=(st+1) if (i>0 and is_zt(code,nm,bars[i-1])) else 1
                b['zt']=True
            else:
                st=0; b['zt']=False
            b['streak']=st
        out[code]=(nm,bars)
    return out
