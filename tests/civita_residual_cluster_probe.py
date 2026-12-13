import json, math, zipfile, statistics as st
from collections import defaultdict, deque
from pathlib import Path
import argparse

def analyze(d):
    if d['geometryApproved'] or d['verticalDatumVerified']:
        raise ValueError('Expected comparison-only artifact with unresolved datum')
    rows=d['rows']; blocksize=50; threshold=2.0; mincount=60; min_fraction=.75
    if not isinstance(rows,list) or not rows or d.get('blockSizeM')!=blocksize:
        raise ValueError('Expected nonempty 50m comparison grid')
    bias=d['diagnosticOnly']['medianTrainM']
    if not math.isfinite(bias): raise ValueError('Invalid diagnostic bias')
    groups=defaultdict(list); seen_points=set()
    for r in rows:
        x,z,v=(r[k] for k in ('x','z','surfaceResidualM'))
        if not all(math.isfinite(n) for n in (x,z,v)):
            raise ValueError('Invalid point')
        if (x,z) in seen_points: raise ValueError('Duplicate native point')
        seen_points.add((x,z))
        groups[math.floor(x/blocksize),math.floor(z/blocksize)].append(v-bias)
    eligible={}
    for key,values in groups.items():
        med=st.median(values); sign=1 if med>0 else -1
        fraction=sum(sign*v>=threshold for v in values)/len(values)
        if len(values)>=mincount and abs(med)>=threshold and fraction>=min_fraction:
            eligible[key]={'count':len(values),'medianM':med,'fractionBeyondThreshold':fraction,'sign':sign}
    seen=set(); clusters=[]
    for seed in sorted(eligible):
        if seed in seen:continue
        q=deque([seed]);seen.add(seed);cells=[];sign=eligible[seed]['sign']
        while q:
            k=q.popleft();cells.append(k)
            for dx,dz in ((-1,0),(1,0),(0,-1),(0,1)):
                n=(k[0]+dx,k[1]+dz)
                if n not in seen and n in eligible and eligible[n]['sign']==sign:
                    seen.add(n);q.append(n)
        vals=[v for k in cells for v in groups[k]]
        clusters.append({'sign':sign,'blocks':sorted(cells),'nBlocks':len(cells),'nSamples':len(vals),'medianM':st.median(vals),'fractionBeyondThreshold':sum(sign*v>=threshold for v in vals)/len(vals),'envelopeM2':len(cells)*blocksize**2,'boundsLocalM':[min(x for x,z in cells)*blocksize,min(z for x,z in cells)*blocksize,(max(x for x,z in cells)+1)*blocksize,(max(z for x,z in cells)+1)*blocksize]})
    clusters.sort(key=lambda c:(-c['nBlocks'],-abs(c['medianM']),c['boundsLocalM']))
    return {'diagnosticOnly':True,'geometryApproved':False,'verticalDatumVerified':False,'biasRemovedForScreenM':bias,'blockSizeM':blocksize,'minSamplesPerBlock':mincount,'thresholdM':threshold,'minFractionBeyondThreshold':min_fraction,'totalBlocks':len(groups),'eligibleBlocks':len(eligible),'clusters':clusters}

def self_test():
    # Two adjacent positive blocks, one disconnected negative block, and a
    # block with too few samples must remain distinct.
    rows=[]
    for bx,bz,value,n in [(0,0,4,100),(1,0,3,100),(2,0,-4,100),(0,1,4,20),(3,1,-4,100)]:
        rows.extend({'x':bx*50+5*(i%10)+1,'z':bz*50+5*(i//10)+1,'surfaceResidualM':value} for i in range(n))
    d={'geometryApproved':False,'verticalDatumVerified':False,'blockSizeM':50,'diagnosticOnly':{'medianTrainM':0},'rows':rows}
    out=analyze(d)
    assert out['eligibleBlocks']==4 and [c['nBlocks'] for c in out['clusters']]==[2,1,1]
    assert out['clusters'][0]['nSamples']==200 and not out['geometryApproved']
    for changed in ({**d,'verticalDatumVerified':True},{**d,'rows':rows+[rows[0]]}):
        try: analyze(changed)
        except ValueError: pass
        else: raise AssertionError('Unsafe input accepted')
    print('CIVITA-RESIDUAL-CLUSTER-SELFTEST-OK')

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('input',nargs='?');p.add_argument('output',nargs='?');p.add_argument('--self-test',action='store_true');args=p.parse_args()
    if args.self_test:self_test()
    if not args.input and args.self_test:raise SystemExit(0)
    if not args.input or not args.output:p.error('input and output are required')
    if args.input.endswith('.zip'):
        with zipfile.ZipFile(args.input) as z:
            d=json.loads(z.read('civita-rendered-residual.json'))
    else:d=json.loads(Path(args.input).read_text())
    result=analyze(d);Path(args.output).write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='clusters'}));print(json.dumps(result['clusters'][:12],indent=2))
