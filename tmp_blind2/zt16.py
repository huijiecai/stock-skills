import snap, seal, q
dates,bydate,data=snap.report(None,'2026-10-16')
d='2026-10-16'
rows=bydate[d]
zt=[(c,nm,b) for c,nm,b in rows if b['zt']]
print('n_zt',len(zt))
codes=[c for c,nm,b in zt]
res=seal.analyze(d,codes)
# map theme
import json
summ={r['date']:r for r in json.load(open('../docs/timeline/data/summary.json'))}
th=summ[d]['themes']
mem={}
for t in th:
    for nm in t[4]:
        mem.setdefault(nm,[]).append(t[0])
by={r['code']:r for r in res}
print('--- sealed, by first seal time')
for r in res:
    nm=r['name']
    print(f"{r['seal']} {nm}({r['code']}) {r['pct']*100:.0f}% amt{r['amt']/1e8:.1f}亿 开{r['reopen']}m  themes={','.join(mem.get(nm,[])[:3])}")
