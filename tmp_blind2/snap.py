import q, json, csv, io
from collections import defaultdict

START='2026-09-01'

def load(cutoff):
    sql=f"""SELECT code, trade_date, open, high, low, close, pre_close, volume, amount
            FROM astock.kline_daily
            WHERE type='stock' AND trade_date>='{START}' AND trade_date<='{cutoff}'
            ORDER BY code, trade_date FORMAT TSV"""
    txt=q.q(sql)
    rows=[l.split('\t') for l in txt.strip().split('\n')]
    data=defaultdict(list)
    for r in rows:
        code=r[0]; d=r[1]
        try:
            o,h,l,c,pc,v,amt=map(float,r[2:9])
        except: continue
        data[code].append(dict(d=d,o=o,h=h,l=l,c=c,pc=pc,v=v,amt=amt))
    return data

names={}
txt=q.q("SELECT code,name FROM astock.securities WHERE type='stock' FORMAT TSV")
for l in txt.strip().split('\n'):
    a=l.split('\t')
    if len(a)>=2: names[a[0]]=a[1]

def limit_pct(code,name):
    if 'ST' in name: return 0.048
    if code[:3] in ('300','301'): return 0.19
    if code[:3]=='688': return 0.19
    if code[0] in ('4','8','9') and code[:2] in ('43','83','87','92','82','88'): return 0.29
    return 0.095

def is_zt(code,name,row):
    if row['pc']<=0: return False
    pct=row['c']/row['pc']-1
    return pct>=limit_pct(code,name)

def build(cutoff):
    data=load(cutoff)
    out={}
    for code,bars in data.items():
        nm=names.get(code,code)
        # streak
        streak=0
        for i,b in enumerate(bars):
            if is_zt(code,nm,b):
                streak = (streak+1) if (i>0 and is_zt(code,nm,bars[i-1])) else 1
                b['streak']=streak
                b['zt']=True
            else:
                streak=0
                b['streak']=0
                b['zt']=False
            b['pct']=b['c']/b['pc']-1 if b['pc']>0 else 0
        out[code]=(nm,bars)
    return out

def report(cutoff_lookback, upto):
    """print per-date stats for dates <= upto"""
    data=build(upto)
    bydate=defaultdict(list)
    for code,(nm,bars) in data.items():
        for b in bars:
            if b['d']<=upto:
                bydate[b['d']].append((code,nm,b))
    dates=sorted(bydate)
    return dates, bydate, data
