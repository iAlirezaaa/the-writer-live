"""Dependency-free provenance screen for public HR-DTM-5m v1.3.
Zenodo DOI 10.5281/zenodo.24009736 (CC BY 4.0). No elevation raster requested.
Fixed 20 m sample grid, not exact mask area or a native LiDAR/vertical-datum proof.
"""
import argparse
import hashlib
import io
import json
import math
import re
import sqlite3
import struct
import tempfile
import urllib.request
from pathlib import Path

URL = 'https://zenodo.org/records/24009736/files/HRDTM5m_Mask_20mres.gpkg?download=1'
MD5 = '3538391dd319878f2fafcae58c36d961'
LIMIT = 32 * 1024 * 1024
BBOX = (12.105, 42.622, 12.122, 42.633)
# pyproj 3.7.2, EPSG:4326 -> EPSG:6875, always_xy=True; fixed ROI only.
# Four-corner polygon differs by <0.035 m from the densified projected boundary.
ROI = [(7008601.177173225,4713652.465579572),(7009993.748881764,4713654.333600533),
       (7009991.989453062,4714874.441233055),(7008599.662911491,4714872.5731513575)]


def acquire(path, opener=urllib.request.urlopen, expected=MD5, limit=LIMIT):
    if path.exists():
        raise FileExistsError(path)
    digest=hashlib.md5(usedforsecurity=False); total=0
    request=urllib.request.Request(URL,headers={'Accept-Encoding':'identity'})
    try:
        with opener(request,timeout=30) as response, path.open('xb') as dest:
            length=response.headers.get('Content-Length')
            if response.status!=200 or (length is not None and int(length)>limit):
                raise ValueError('Unexpected response or size')
            while True:
                chunk=response.read(min(1024*1024,limit-total+1))
                if not chunk: break
                total+=len(chunk)
                if total>limit: raise ValueError('Byte budget exceeded')
                digest.update(chunk); dest.write(chunk)
            if length is not None and total!=int(length): raise ValueError('Truncated response')
            if digest.hexdigest()!=expected: raise ValueError('Publisher checksum mismatch')
        with path.open('rb') as src:
            if src.read(16)!=b'SQLite format 3\x00': raise ValueError('Not a GeoPackage')
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return total


def contains(ring,x,y):
    inside=False
    for (a,b),(c,d) in zip(ring,ring[1:]+ring[:1]):
        if (b>y)!=(d>y) and x<(c-a)*(y-b)/(d-b)+a: inside=not inside
    return inside


def bounds(ring):
    x,y=zip(*ring); return min(x),min(y),max(x),max(y)


def wkb(blob):
    if len(blob)<8 or blob[:2]!=b'GP' or blob[2]!=0: raise ValueError('Invalid GeoPackage geometry')
    flags=blob[3]; order='<' if flags&1 else '>'
    if flags&32 or struct.unpack_from(order+'i',blob,4)[0]!=6875: raise ValueError('Unsupported geometry or CRS')
    if flags&16: return []
    n={0:0,1:4,2:6,3:6,4:8}.get((flags>>1)&7)
    if n is None: raise ValueError('Invalid envelope')
    pos=8+8*n
    def unpack(fmt,end):
        nonlocal pos
        size=struct.calcsize(end+fmt)
        if pos+size>len(blob): raise ValueError('Truncated WKB')
        v=struct.unpack_from(end+fmt,blob,pos);pos+=size;return v
    def geom(depth=0):
        if depth>1: raise ValueError('Nested multi geometry')
        b=unpack('B','<')[0]
        if b not in (0,1): raise ValueError('Invalid byte order')
        end='<' if b else '>'
        kind=unpack('I',end)[0]; count=unpack('I',end)[0]
        if count>1000000: raise ValueError('Geometry count budget')
        if kind==6 and depth==0:
            return [p for _ in range(count) for p in geom(1)]
        if kind!=3: raise ValueError('Only 2D polygon and multipolygon supported')
        rings=[]
        for _ in range(count):
            m=unpack('I',end)[0]
            if m<4 or m>1000000: raise ValueError('Invalid ring count')
            ring=[unpack('dd',end) for _ in range(m)]
            if ring[0]!=ring[-1] or not all(math.isfinite(v) for p in ring for v in p): raise ValueError('Invalid ring')
            rings.append(ring[:-1])
        return [rings] if rings else []
    out=geom()
    if pos!=len(blob): raise ValueError('Trailing geometry bytes')
    return out


def screen(path):
    x0,y0,x1,y1=bounds(ROI)
    pts=[(x,y) for x in range(math.ceil(x0/20)*20+10,math.ceil(x1),20)
         for y in range(math.ceil(y0/20)*20+10,math.ceil(y1),20) if contains(ROI,x,y)]
    labels=[set() for _ in pts]; features=0
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True) as db:
        db.execute('PRAGMA query_only=ON')
        row=db.execute("SELECT column_name,srs_id FROM gpkg_geometry_columns WHERE table_name='simplified'").fetchone()
        if not row or row[1]!=6875 or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',row[0]): raise ValueError('Unexpected CRS or column')
        meta=db.execute("SELECT organization,organization_coordsys_id FROM gpkg_spatial_ref_sys WHERE srs_id=6875").fetchone()
        if not meta or meta[0].upper()!='EPSG' or meta[1]!=6875: raise ValueError('Unverified EPSG metadata')
        col=row[0];rtree='rtree_simplified_'+col
        has_rtree=db.execute('SELECT 1 FROM sqlite_master WHERE name=?',(rtree,)).fetchone()
        if has_rtree:
            pk=[r[1] for r in db.execute('PRAGMA table_info(simplified)') if r[5]]
            if len(pk)!=1 or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',pk[0]): raise ValueError('Unexpected feature key')
            sql=f'SELECT s.Name,s.Date,s."{col}" FROM simplified s JOIN "{rtree}" r ON s."{pk[0]}"=r.id WHERE r.minx<=? AND r.maxx>=? AND r.miny<=? AND r.maxy>=?'
            rows=db.execute(sql,(x1,x0,y1,y0))
        else:
            rows=db.execute(f'SELECT Name,Date,"{col}" FROM simplified')
        for name,date,blob in rows:
            if blob is None: continue
            features+=1; key=(str(name or 'UNKNOWN'),None if date is None else str(date))
            for polygon in wkb(blob):
                a,b,c,d=bounds(polygon[0])
                if c<x0 or a>x1 or d<y0 or b>y1: continue
                for i,(x,y) in enumerate(pts):
                    if a<=x<=c and b<=y<=d and contains(polygon[0],x,y) and not any(contains(h,x,y) for h in polygon[1:]): labels[i].add(key)
    counts={}
    for group in labels:
        for key in group: counts[key]=counts.get(key,0)+1
    return {'bboxWgs84':BBOX,'gridSpacingM':20,'samples':len(pts),'featuresRead':features,
            'sources':[{'name':k[0],'date':k[1],'samples':v} for k,v in sorted(counts.items(),key=lambda kv:(kv[0][0],kv[0][1] or ''))],
            'uncoveredSamples':sum(not g for g in labels),'overlapSamples':sum(len(g)>1 for g in labels),
            'nativeLocalLidarVerified':False,'verticalDatumVerified':False,'geometryApproved':False}


def self_test():
    def poly(rings):
        return struct.pack('<BII',1,3,len(rings))+b''.join(struct.pack('<I',len(r))+b''.join(struct.pack('<dd',*p) for p in r) for r in rings)
    def rect(a,b,c,d): return [(a,b),(c,b),(c,d),(a,d),(a,b)]
    def gp(w): return b'GP\x00\x01'+struct.pack('<i',6875)+w
    x0,y0,x1,y1=bounds(ROI);mid=(x0+x1)/2
    a=poly([rect(x0-1,y0-1,mid+20,y1+1),rect(x0+100,y0+100,x0+200,y0+200)])
    b=poly([rect(mid-20,y0-1,x1+1,y1+1)])
    assert len(wkb(gp(struct.pack('<BII',1,6,2)+a+b)))==2
    with tempfile.TemporaryDirectory() as d:
        p=Path(d)/'fixture.gpkg'
        with sqlite3.connect(p) as db:
            db.executescript("CREATE TABLE gpkg_geometry_columns(table_name,column_name,srs_id); INSERT INTO gpkg_geometry_columns VALUES('simplified','geom',6875); CREATE TABLE gpkg_spatial_ref_sys(srs_id,organization,organization_coordsys_id); INSERT INTO gpkg_spatial_ref_sys VALUES(6875,'EPSG',6875); CREATE TABLE simplified(fid INTEGER PRIMARY KEY,Name,Date,geom);")
            db.executemany('INSERT INTO simplified(Name,Date,geom) VALUES(?,?,?)',[('fixture','2018',gp(a)),('TINITALY',None,gp(b))])
        r=screen(p); assert len(r['sources'])==2 and r['overlapSamples']>0 and r['uncoveredSamples']>0 and not r['geometryApproved']
        class Response(io.BytesIO):
            status=200;headers={}
        target=Path(d)/'download.gpkg';blob=p.read_bytes()
        assert acquire(target,lambda *a,**k:Response(blob),hashlib.md5(blob).hexdigest(),len(blob))==len(blob)
        target.unlink()
        for checksum,limit in [('0'*32,len(blob)),(hashlib.md5(blob).hexdigest(),10)]:
            try: acquire(target,lambda *a,**k:Response(blob),checksum,limit)
            except ValueError: assert not target.exists()
            else: raise AssertionError('Invalid source accepted')
    print('HRDTM-STDLIB-PROVENANCE-FIXTURE-OK')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--remote',action='store_true');args=parser.parse_args()
    self_test()
    if args.remote:
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'mask.gpkg';size=acquire(p)
            print('HRDTM-ACTUAL-PROVENANCE '+json.dumps({'doi':'10.5281/zenodo.24009736','publisherMd5':MD5,'bytes':size,**screen(p)},ensure_ascii=False))
