import q, snap, json
from collections import defaultdict
mem=defaultdict(set)
for l in q.q("SELECT block_code, stock_code FROM astock.block_constituents FORMAT TSV").strip().split('\n'):
    a=l.split('\t')
    if len(a)>=2: mem[a[0]].add(a[1])
blocks={'低空经济':'880522','飞行汽车':'880697','无人机':'880939','国防军工':'880507','商业航天':'880548','IP经济':'880617','卫星导航':'880546'}
dates,bydate,data=snap.report(None,'2026-10-19')
for d in ['2026-10-12','2026-10-13','2026-10-14','2026-10-15']:
    zt={c for c,nm,b in bydate[d] if b['zt']}
    line=[]
    for nm,bc in blocks.items():
        k=len(zt & mem.get(bc,set()))
        line.append(f'{nm}{k}')
    print(d,'zt',len(zt),' '.join(line))
