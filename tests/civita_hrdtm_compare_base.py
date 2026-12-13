"""Compare the native HR-DTM window to shipped DBGT base rasters, never edit terrain.
Not a vertical datum reconciliation or comparison to the refined runtime mesh.
Sources: Panza et al. DOI 10.5281/zenodo.24009736; Regione Lazio DBGT 2014, both CC BY 4.0.
"""
import argparse
import collections
import json
import math
import statistics
import struct
from pathlib import Path

# Local tangent projection as in build_civita_dbt.py; fixed ROI affine fit using
# pyproj 3.7.2 EPSG:6875 -> 4326, always_xy. Three anchors; 1443 held-out grid
# locations across the padded ROI: max error 0.087784 m, RMS 0.031523 m.
E0,N0=7009296.705,4714263.455
def local(e,n):
    de,dn=e-E0,n-N0
    return (-16.34582184650189+1.0014977650187733*de+0.0013437307225373444*dn,
            22.180239669160287+0.0013797095103982783*de-1.0014996485833347*dn)


class BaseGrid:
    def __init__(self, data, meta, scale, offset, ref):
        self.x0,self.z0,self.x1,self.z1=meta["extent"]
        self.step=meta["step"]; self.cols=meta["cols"]; self.rows=meta["rows"]
        if len(data)!=self.cols*self.rows*2 or scale<=0 or self.step<=0:
            raise ValueError("DBGT dimensions/encoding mismatch")
        if not (math.isclose(self.x1-self.x0,(self.cols-1)*self.step) and
                math.isclose(self.z1-self.z0,(self.rows-1)*self.step)):
            raise ValueError("DBGT extent mismatch")
        self.values=struct.unpack("<"+str(self.cols*self.rows)+"H",data)
        self.scale,self.offset,self.ref=scale,offset,ref

    def sample(self,x,z):
        if not self.x0<=x<=self.x1 or not self.z0<=z<=self.z1:return None
        u,v=(x-self.x0)/self.step,(z-self.z0)/self.step
        i,j=min(math.floor(u),self.cols-2),min(math.floor(v),self.rows-2)
        a,b=u-i,v-j
        y=lambda c,r:self.values[r*self.cols+c]/self.scale+self.offset+self.ref
        return (1-b)*((1-a)*y(i,j)+a*y(i+1,j))+b*((1-a)*y(i,j+1)+a*y(i+1,j+1))


def summarize(rows):
    d=sorted(rows)
    return {"count":len(d),"medianDeltaM":statistics.median(d),
            "medianAbsoluteDeltaM":statistics.median(map(abs,d)),
            "rmseM":math.sqrt(statistics.mean(x*x for x in d)),
            "p05DeltaM":d[int((len(d)-1)*.05)],"p95DeltaM":d[int((len(d)-1)*.95)]}


def compare(native, grids):
    if native["sourceDoi"]!="10.5281/zenodo.24009736" or native["metadata"]["epsg"] not in (6875,7794) or native["metadata"]["spacingM"]!=5:
        raise ValueError("unexpected native source or CRS")
    c0,r0,c1,r1=native["window"]; w,h=c1-c0,r1-r0
    vals=native["rowMajorElevationsM"]; e0,n0=native["gridOriginPixelCenter"]
    if len(vals)!=w*h or not 1<=w*h<=100000:
        raise ValueError("native window shape mismatch")
    # Affine transform only validated within this padded fixed ROI.
    if not (7008594<=e0<=7009999 and 4713647<=n0-(h-1)*5<=4714879 and
            e0+(w-1)*5<=7009999 and n0<=4714880):
        raise ValueError("outside fixed ROI")
    groups=collections.defaultdict(list); unmatched=0; missing=0
    for r in range(h):
        for c in range(w):
            i=r*w+c; a=vals[i]
            if a is None or not math.isfinite(a):missing+=1;continue
            x,z=local(e0+c*5,n0-r*5)
            baseline=None
            for label,grid in grids:
                baseline=grid.sample(x,z)
                if baseline is not None:break
            if baseline is None:unmatched+=1;continue
            delta=a-baseline
            sector=("north" if z<0 else "south")+"-"+("west" if x<0 else "east")
            groups["all"].append(delta);groups[label].append(delta);groups[sector].append(delta)
            # Classify by the native central-difference grade, not wall geometry.
            if 0<c<w-1 and 0<r<h-1:
                nb=[vals[i-1],vals[i+1],vals[i-w],vals[i+w]]
                if all(q is not None and math.isfinite(q) for q in nb):
                    grade=math.hypot((nb[1]-nb[0])/10,(nb[3]-nb[2])/10)
                    groups["grade>=0.5" if grade>=.5 else "grade<0.5"].append(delta)
    if not groups["all"]:raise ValueError("no comparison coverage")
    return {"sourceDoi":native["sourceDoi"],"baseline":"DBGT base U16 grids (not runtime refined mesh)",
            "deltaSign":"HR-DTM minus DBGT","nativeMissing":missing,"outsideBase":unmatched,
            "groups":{k:summarize(v) for k,v in sorted(groups.items()) if v},
            "horizontalFitHoldoutMaxM":.087784,"verticalDatumVerified":False,"geometryApproved":False}


def fixture():
    m={"extent":[0,0,10,10],"step":10,"cols":2,"rows":2}
    g=BaseGrid(struct.pack("<4H",100,200,300,400),m,100,-1,442)
    assert g.sample(0,0)==442 and g.sample(10,10)==445 and g.sample(5,5)==443.5
    assert g.sample(-1,5) is None
    assert summarize([-2,0,2])["medianDeltaM"]==0
    print("HRDTM-DBGT-BASE-FIXTURE-OK")


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--native");p.add_argument("--data",default="web/data")
    args=p.parse_args();fixture()
    if args.native:
        data=Path(args.data);meta=json.loads((data/"civita-dbt.json").read_text())
        dem=meta["dem"];encoding=dem["encoding"];grids=[]
        for label in ("inner","outer"):
            cfg=dem[label]
            grids.append((label,BaseGrid((data/cfg["file"]).read_bytes(),cfg,encoding["scale"],encoding["offset"],meta["reference_elevation_m"])))
        print("HRDTM-DBGT-BASE-RESIDUAL",json.dumps(compare(json.loads(Path(args.native).read_text()),grids),allow_nan=False))
