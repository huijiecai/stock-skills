import q, sys
from collections import defaultdict

def daily(cutoff):
    sql=f"""SELECT code, trade_date, close, pre_close, amount, high, low, open
            FROM astock.kline_daily WHERE type='stock' AND trade_date='{cutoff}' FORMAT TSV"""
    rows=[l.split('\t') for l in q.q(sql).strip().split('\n')]
    out={}
    for r in rows:
        out[r[0]]=dict(c=float(r[2]),pc=float(r[3]),amt=float(r[4]),h=float(r[5]),l=float(r[6]),o=float(r[7]))
    return out

names={}
for l in q.q("SELECT code,name FROM astock.securities WHERE type='stock' FORMAT TSV").strip().split('\n'):
    a=l.split('\t')
    if len(a)>=2: names[a[0]]=a[1]

def lp(code,name):
    if 'ST' in name: return 0.05
    if code[:3] in ('300','301','688'): return 0.20
    if code[:2] in ('43','83','87','92','82','88'): return 0.30
    return 0.10

def minpaths(codes, date):
    inlist="','".join(codes)
    sql=f"""SELECT code, dt, close, high, low, volume, amount FROM astock.kline_minute
    WHERE type='stock' AND freq='1m' AND code IN ('{inlist}') AND dt>='{date} 09:25:00' AND dt<='{date} 15:00:00'
    ORDER BY code, dt FORMAT TSV"""
    rows=[l.split('\t') for l in q.q(sql).strip().split('\n')]
    d=defaultdict(list)
    for r in rows:
        d[r[0]].append((r[1][11:16], float(r[2]), float(r[3]), float(r[4]), float(r[5]), float(r[6])))
    return d

def analyze(date, codes):
    dl=daily(date); mp=minpaths(codes,date)
    res=[]
    for code in codes:
        if code not in dl: continue
        nm=names.get(code,code); b=dl[code]
        lim=round(b['pc']*(1+lp(code,nm)),2)
        bars=mp.get(code,[])
        if not bars: continue
        seal=[]; 
        for t,c,h,l,v,a in bars:
            if abs(c-lim)<0.011: seal.append(t)
        first=seal[0] if seal else None
        # count open board after first seal: minutes where close<lim after first
        reopen=0; was=True
        if first:
            idx=[i for i,(t,c,h,l,v,a) in enumerate(bars) if abs(c-lim)<0.011]
            i0=idx[0]
            # segment
            seg=bars[i0:]
            below=[t for t,c,h,l,v,a in seg if abs(c-lim)>=0.011]
            reopen=len(below)
        # amount in first 30min
        amt30=sum(a for t,c,h,l,v,a in bars if t<='10:00')
        res.append(dict(code=code,name=nm,lim=lim,seal=first,reopen=reopen,pct=b['c']/b['pc']-1,
                        amt=b['amt'],amt30=amt30,o=b['o'],pc=b['pc'],c=b['c']))
    res.sort(key=lambda x:(x['seal'] or '99:99'))
    return res

if __name__=='__main__':
    date=sys.argv[1]; codes=sys.argv[2].split(',')
    for r in analyze(date,codes):
        print(f"{r['name']}({r['code']}) pct{r['pct']*100:.1f}% 首封{r['seal']} 开板{r['reopen']}分 amt{r['amt']/1e8:.1f}亿 amt30m{r['amt30']/1e8:.2f}亿")
