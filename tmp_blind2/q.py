import subprocess, sys
def q(sql):
    r=subprocess.run(["docker","exec","astock-clickhouse","clickhouse-client","-q",sql],capture_output=True,text=True)
    if r.returncode!=0:
        print("ERR",r.stderr[:2000],file=sys.stderr); raise SystemExit(1)
    return r.stdout
