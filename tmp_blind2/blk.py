import q
codes={'低空经济':'880522','飞行汽车':'880697','无人机':'880939','IP经济':'880617','国防军工':'880507','商业航天':'880548','卫星导航':'880546'}
for nm,c in codes.items():
    sql=f"""SELECT dt, close, volume FROM astock.kline_minute
    WHERE type='block' AND code='{c}' AND freq='5m' AND dt>='2026-10-15 09:30:00' AND dt<='2026-10-16 15:00:00'
    ORDER BY dt FORMAT TSV"""
    txt=q.q(sql)
    rows=[l.split('\t') for l in txt.strip().split('\n') if l]
    if not rows: 
        print(nm,'NO DATA'); continue
    # baseline: prev day close -> first bar open
    print('###',nm,c,'bars',len(rows))
    pts=[r for r in rows]
    for d in ('2026-10-15','2026-10-16'):
        sub=[r for r in pts if r[0].startswith(d)]
        if not sub: continue
        base=float(sub[0][1])
        line=[]
        prev=base
        for r in sub:
            t=r[0][11:16]
            if t in ('09:35','10:00','10:30','11:00','11:30','13:30','14:00','14:30','15:00'):
                line.append(f"{t}:{float(r[1]):.1f}")
        print(' ',d,' '.join(line))
        # daily chg using last close vs first open
        print('   first',sub[0][1],'last',sub[-1][1],'chg%',round((float(sub[-1][1])/float(sub[0][1])-1)*100,2))
