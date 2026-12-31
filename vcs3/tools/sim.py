import subprocess,numpy as np,sys,os
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'spice'))
def run(name,tpl,**k):
  s=open(tpl).read()
  for a,b in k.items(): s=s.replace('{'+a+'}',str(b))
  s=s.replace('wrdata OUT','wrdata '+name); open(name+'.cir','w').write(s)
  r=subprocess.run(['ngspice','-b',name+'.cir'],capture_output=True,text=True)
  if not os.path.exists(name): print(name,r.stdout[-800:],r.stderr[-500:])
  return np.loadtxt(name,skiprows=1)
def many(jobs):
  with ThreadPoolExecutor(4) as e: return list(e.map(lambda j: run(j[0],j[1],**j[2]),jobs))
def fund(t,o,f,n=1): return np.trapezoid((o-o.mean())*np.exp(-2j*np.pi*n*f*t),t)/(t[-1]-t[0])*2
