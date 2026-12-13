"""Comparison-only provenance of the public HR-DTM-5m v1.3 dataset.
Panza et al., Zenodo 10.5281/zenodo.24009736, CC BY 4.0 (2026-11-06).
No elevation raster, source polygons, or geometry is written to the project.
"""
import argparse
import hashlib
import json
import tempfile
import urllib.request
from pathlib import Path

import fiona
from pyproj import Transformer
from shapely.geometry import Polygon, box, mapping, shape
from shapely.ops import unary_union

URL = 'https://zenodo.org/records/24009736/files/HRDTM5m_Mask_20mres.gpkg?download=1'
MD5 = '3538391dd319878f2fafcae58c36d961'
LIMIT = 32 * 1024 * 1024
BBOX = (12.105, 42.622, 12.122, 42.633)


def acquire(path, opener=urllib.request.urlopen, expected=MD5, limit=LIMIT):
    """Fail closed on an incomplete, wrong, or oversized source response."""
    if path.exists():
        raise FileExistsError(path)
    digest = hashlib.md5(usedforsecurity=False)
    request = urllib.request.Request(URL, headers={'Accept-Encoding': 'identity'})
    try:
        with opener(request, timeout=30) as response, path.open('xb') as dest:
            length = response.headers.get('Content-Length')
            if response.status != 200 or (length is not None and int(length) > limit):
                raise ValueError('Unexpected source response or size')
            total = 0
            while True:
                chunk = response.read(min(1024 * 1024, limit - total + 1))
                if not chunk:
                    break
                total += len(chunk)
                if total > limit:
                    raise ValueError('Source exceeds bounded byte budget')
                digest.update(chunk)
                dest.write(chunk)
            if length is not None and total != int(length):
                raise ValueError('Truncated source')
            if digest.hexdigest() != expected:
                raise ValueError('Publisher checksum mismatch')
        with path.open('rb') as source:
            if source.read(16) != b'SQLite format 3\x00':
                raise ValueError('Not a SQLite/GeoPackage file')
    except Exception:
        # Caller always supplies a fresh path in a dedicated temporary directory.
        path.unlink(missing_ok=True)
        raise
    return total


def projected_roi():
    x0, y0, x1, y1 = BBOX
    t = Transformer.from_crs(4326, 6875, always_xy=True)
    corners = [(x0,y0),(x1,y0),(x1,y1),(x0,y1),(x0,y0)]
    ring = []
    for (a,b),(c,d) in zip(corners,corners[1:]):
        for i in range(32):
            f = i/32
            ring.append(t.transform(a+(c-a)*f,b+(d-b)*f))
    return Polygon(ring)


def inspect(path):
    roi = projected_roi()
    groups = {}
    with fiona.open(path, layer='simplified') as src:
        if src.crs.to_epsg() != 6875 or not {'Name','Date'} <= set(src.schema['properties']):
            raise ValueError('Unexpected source CRS or schema')
        for f in src.filter(bbox=roi.bounds):
            if not f.geometry:
                continue
            geom = shape(f.geometry)
            if not geom.is_valid:
                raise ValueError('Invalid source polygon')
            overlap = geom.intersection(roi)
            if overlap.area <= 0:
                continue
            name = f.properties['Name'] or 'UNKNOWN'
            date = f.properties['Date']
            groups.setdefault((str(name), None if date is None else str(date)), []).append(overlap)
    unions = {key: unary_union(geoms) for key, geoms in groups.items()}
    covered = unary_union(list(unions.values())).area if unions else 0
    rows = [{'name': k[0], 'date': k[1], 'areaM2': round(v.area, 1),
             'fraction': round(v.area/roi.area, 6)} for k,v in sorted(unions.items(), key=lambda kv: (kv[0][0],kv[0][1] or ''))]
    return {'bboxWgs84': BBOX, 'roiAreaM2': round(roi.area,1), 'sources': rows,
            'uncoveredM2': round(max(0,roi.area-covered),1),
            'overlappingM2': round(max(0,sum(g.area for g in unions.values())-covered),1),
            'maskBoundaryResolutionM': 20, 'verticalDatumVerified': False,
            'nativeLocalLidarVerified': False, 'geometryApproved': False}


def self_test():
    import io
    class Response(io.BytesIO):
        status = 200
        headers = {}
    blob = b'SQLite format 3\x00' + b'test'
    with tempfile.TemporaryDirectory() as d:
        p = Path(d)/'source.gpkg'
        assert acquire(p, lambda *a, **k: Response(blob), hashlib.md5(blob).hexdigest(), 64) == len(blob)
        p.unlink()
        for data, checksum, cap in [(blob,'0'*32,64),(blob,hashlib.md5(blob).hexdigest(),8),(b'not sqlite',hashlib.md5(b'not sqlite').hexdigest(),64)]:
            try:
                acquire(p, lambda *a, **k: Response(data), checksum, cap)
            except ValueError:
                assert not p.exists()
            else:
                raise AssertionError('Invalid download accepted')
        roi = projected_roi(); x0,y0,x1,y1 = roi.bounds
        schema={'geometry':'Polygon','properties':{'Name':'str','Date':'str'}}
        with fiona.open(p,'w',driver='GPKG',layer='simplified',crs='EPSG:6875',schema=schema) as s:
            s.write({'geometry':mapping(box(x0-1,y0-1,(x0+x1)/2+10,y1+1)),'properties':{'Name':'fixture lidar','Date':'2018'}})
            s.write({'geometry':mapping(box((x0+x1)/2-10,y0-1,x1+1,y1+1)),'properties':{'Name':'TINITALY','Date':None}})
        r=inspect(p)
        assert len(r['sources'])==2 and r['uncoveredM2']==0 and r['overlappingM2']>0
        assert not r['geometryApproved'] and not r['nativeLocalLidarVerified']
    print('HRDTM-PROVENANCE-FIXTURE-OK')


if __name__ == '__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--remote',action='store_true')
    args=ap.parse_args()
    self_test()
    if args.remote:
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'mask.gpkg'
            size=acquire(p)
            print('HRDTM-ACTUAL-PROVENANCE '+json.dumps({'doi':'10.5281/zenodo.24009736','publisherMd5':MD5,'bytes':size,**inspect(p)},ensure_ascii=False))
