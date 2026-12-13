"""Bounded native HR-DTM v1.3 COG read; evidence only, no geometry approval.
Publisher: https://doi.org/10.5281/zenodo.24009736 (CC BY 4.0).
Only the fixed Civita ROI. Fail closed on full-body HTTP, unsupported TIFF or CRS.
"""
import argparse
import ctypes
import ctypes.util
from pathlib import Path
import io
import json
import math
import re
import struct
import urllib.request
import zlib

URL = "https://zenodo.org/records/24009736/files/HRDM5m_20261030_cog.tif?download=1"
ROI = (7008599.66, 4713652.46, 7009993.75, 4714874.45)
LIMIT = 32 * 1024 * 1024
MAX_CALLS = 100


class Range:
    def __init__(self, opener=urllib.request.urlopen):
        self.opener = opener
        self.used = self.calls = 0
        self.total = None

    def read(self, offset, n):
        if offset < 0 or n < 1 or self.used + n > LIMIT or self.calls >= MAX_CALLS:
            raise ValueError("range budget exceeded")
        if self.total is not None and offset + n > self.total:
            raise ValueError("outside file")
        req = urllib.request.Request(URL, headers={
            "Range": f"bytes={offset}-{offset+n-1}", "Accept-Encoding": "identity"})
        self.calls += 1
        with self.opener(req, timeout=30) as r:
            m = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", r.headers.get("Content-Range", ""))
            if r.status != 206 or not m:
                raise ValueError("publisher did not return exact HTTP 206; full body refused")
            start, end, total = map(int, m.groups())
            if (start, end) != (offset, offset+n-1) or total <= end or (
                    self.total is not None and total != self.total):
                raise ValueError("inconsistent Content-Range")
            if r.headers.get("Content-Encoding", "identity") != "identity":
                raise ValueError("encoded range refused")
            if r.headers.get("Content-Length") not in (None, str(n)):
                raise ValueError("unexpected range length")
            self.total = total
            data = r.read(n+1)
            self.used += len(data)
            if len(data) != n:
                raise ValueError("short/overlong range")
            return data


def decompress_zstd(raw, size):
    name=ctypes.util.find_library("zstd")
    if not name:
        raise ValueError("libzstd unavailable")
    lib=ctypes.CDLL(name)
    lib.ZSTD_decompress.argtypes=[ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t]
    lib.ZSTD_decompress.restype=ctypes.c_size_t
    lib.ZSTD_isError.argtypes=[ctypes.c_size_t];lib.ZSTD_isError.restype=ctypes.c_uint
    dst=ctypes.create_string_buffer(size)
    src=ctypes.create_string_buffer(raw)
    n=lib.ZSTD_decompress(dst,size,src,len(raw))
    if lib.ZSTD_isError(n) or n!=size:
        raise ValueError("invalid ZSTD tile or decompressed length")
    return dst.raw


def undo_float_predictor(raw, tw, th, end):
    out=bytearray(len(raw))
    for row in range(th):
        base=row*tw*4; line=bytearray(raw[base:base+tw*4])
        for q in range(1,len(line)):
            line[q]=(line[q]+line[q-1])&255
        for plane in range(4):
            byte=3-plane if end=="<" else plane
            out[base+byte:base+tw*4:4]=line[plane*tw:(plane+1)*tw]
    return out


class Tiff:
    TYPES = {1: ("B", 1), 2: ("c", 1), 3: ("H", 2), 4: ("I", 4),
             11: ("f", 4), 12: ("d", 8), 16: ("Q", 8)}
    def __init__(self, source):
        self.source = source
        h = source.read(0, 16)
        self.end = {"II": "<", "MM": ">"}.get(h[:2].decode("ascii"))
        if not self.end:
            raise ValueError("bad TIFF byte order")
        magic = self.unpack("H", h[2:4])[0]
        if magic == 43:
            if self.unpack("HH", h[4:8]) != (8, 0):
                raise ValueError("unsupported BigTIFF offset size")
            self.big, off = True, self.unpack("Q", h[8:16])[0]
        elif magic == 42:
            self.big, off = False, self.unpack("I", h[4:8])[0]
        else:
            raise ValueError("not TIFF")
        countfmt, countsize, entsize = ("Q", 8, 20) if self.big else ("H", 2, 12)
        n = self.unpack(countfmt, source.read(off, countsize))[0]
        if not 1 <= n <= 256:
            raise ValueError("IFD entry budget")
        raw = source.read(off+countsize, n*entsize)
        self.tags = {}
        for i in range(n):
            e = raw[i*entsize:(i+1)*entsize]
            tag, kind, count = self.unpack("HHQ" if self.big else "HHI", e[:12 if self.big else 8])
            if tag in self.tags:
                raise ValueError("duplicate TIFF tag")
            self.tags[tag] = (kind, count, e[12 if self.big else 8:])

    def unpack(self, fmt, data):
        return struct.unpack(self.end+fmt, data)

    def get(self, tag, start=0, n=None):
        kind, count, slot = self.tags[tag]
        fmt, size = self.TYPES[kind]
        n = count-start if n is None else n
        if not 0 <= start < count or not 1 <= n <= 1024 or start+n > count:
            raise ValueError("TIFF tag read budget")
        if count*size <= len(slot):
            raw = slot[start*size:(start+n)*size]
        else:
            off = self.unpack("Q" if self.big else "I", slot)[0]
            raw = self.source.read(off+start*size, n*size)
        return self.unpack(str(n)+fmt, raw)

    def scalar(self, tag, default=None):
        return self.get(tag)[0] if tag in self.tags else default

    def metadata(self):
        w, h = self.scalar(256), self.scalar(257)
        sx, sy, _ = self.get(33550)
        i,j,k,x,y,z = self.get(33922)
        keys = self.get(34735)
        if len(keys) < 4 or len(keys) != 4+4*keys[3]:
            raise ValueError("bad GeoKey directory")
        direct = {keys[a]:keys[a+3] for a in range(4,len(keys),4)
                  if keys[a+1]==0 and keys[a+2]==1}
        crs = direct.get(3072)
        if crs not in (6875, 7794) or direct.get(1025) != 1:
            raise ValueError(f"unverified projected CRS/raster type {crs}/{direct.get(1025)}")
        if (sx,sy) != (5,5) or (i,j,k)!=(0,0,0) or not all(map(math.isfinite,(x,y))):
            raise ValueError("unexpected native transform")
        if not (1 <= w <= 300000 and 1 <= h <= 300000):
            raise ValueError("unexpected dimensions")
        nodata = None
        if 42113 in self.tags:
            nodata = float(b"".join(self.get(42113)).rstrip(b"\0"))
            if not math.isfinite(nodata): nodata = None
        return {"width":w,"height":h,"origin":[x,y],"spacingM":5,"epsg":crs,
                "verticalGeoKey":direct.get(4096),"nodata":nodata,
                "compression":self.scalar(259,1),"predictor":self.scalar(317,1),
                "tileWidth":self.scalar(322),"tileHeight":self.scalar(323)}

    def samples(self, m, roi=ROI, output=None):
        if self.scalar(258)!=32 or self.scalar(339)!=3 or self.scalar(277,1)!=1:
            raise ValueError("unsupported sample format; expected single Float32 band")
        tw,th=m["tileWidth"],m["tileHeight"]
        if not tw or not th or tw*th*4 > 8*1024*1024:
            raise ValueError("unsupported tile size")
        w,h=m["width"],m["height"]; x,y=m["origin"]
        a,b,c,d=roi
        col0,col1=math.floor((a-x)/5),math.ceil((c-x)/5)
        row0,row1=math.floor((y-d)/5),math.ceil((y-b)/5)
        if not (0<=col0<col1<=w and 0<=row0<row1<=h and
                (col1-col0)*(row1-row0)<=100000):
            raise ValueError("ROI outside native image or pixel budget")
        ntx=math.ceil(w/tw); nty=math.ceil(h/th)
        if any(self.tags[t][1]!=ntx*nty for t in (324,325)):
            raise ValueError("unexpected tile table length")
        values=[]; missing=0
        grid=[None]*((col1-col0)*(row1-row0))
        for ty in range(row0//th,(row1-1)//th+1):
            for tx in range(col0//tw,(col1-1)//tw+1):
                ix=ty*ntx+tx
                off=self.get(324,ix,1)[0]; n=self.get(325,ix,1)[0]
                if not off or not n:
                    raise ValueError("sparse tile unsupported; no fabricated heights")
                raw=self.source.read(off,n)
                if m["compression"] in (8,32946):
                    dec=zlib.decompressobj()
                    raw=dec.decompress(raw,tw*th*4+1)
                    if not dec.eof or dec.unused_data or dec.unconsumed_tail:
                        raise ValueError("invalid or excessive deflate tile")
                elif m["compression"]==50000:
                    raw=decompress_zstd(raw,tw*th*4)
                elif m["compression"]!=1:
                    raise ValueError("unsupported compression")
                if len(raw)!=tw*th*4:
                    raise ValueError("invalid decompressed tile size")
                if m["predictor"]==3:
                    raw=undo_float_predictor(raw,tw,th,self.end)
                elif m["predictor"]!=1:
                    raise ValueError("unsupported predictor")
                for r in range(max(row0,ty*th),min(row1,(ty+1)*th)):
                    for c in range(max(col0,tx*tw),min(col1,(tx+1)*tw)):
                        v=struct.unpack_from(self.end+"f",raw,4*((r-ty*th)*tw+c-tx*tw))[0]
                        if not math.isfinite(v) or v==m["nodata"]:
                            missing+=1
                        else:
                            values.append(v)
                            grid[(r-row0)*(col1-col0)+c-col0]=v
        if not values:
            raise ValueError("native ROI contains no valid elevations")
        values.sort()
        if output is not None:
            payload={"sourceDoi":"10.5281/zenodo.24009736","license":"CC BY 4.0",
                     "metadata":m,"window":[col0,row0,col1,row1],
                     "gridOriginPixelCenter":[x+(col0+.5)*5,y-(row0+.5)*5],
                     "rowMajorElevationsM":grid,"geometryApproved":False,
                     "verticalDatumVerified":False}
            with Path(output).open("x",encoding="utf-8") as dst:
                json.dump(payload,dst,allow_nan=False,separators=(",",":"))
        return {"window":[col0,row0,col1,row1],"validPixels":len(values),
                "nodataPixels":missing,"minM":values[0],"medianM":values[len(values)//2],
                "maxM":values[-1],"nativePixelCount":(col1-col0)*(row1-row0),
                "geometryApproved":False,"verticalDatumVerified":False}


def self_test():
    class Response(io.BytesIO):
        status=206
        headers={"Content-Range":"bytes 0-3/16","Content-Length":"4"}
    assert Range(lambda *a,**k:Response(b"abcd")).read(0,4)==b"abcd"
    class Full(Response):
        status=200
        def read(self,*a): raise AssertionError("must not read full body")
    for fixture in (lambda *a,**k:Full(b"abcd"),lambda *a,**k:Response(b"abc")):
        try: Range(fixture).read(0,4)
        except ValueError: pass
        else: raise AssertionError("invalid range accepted")
    # A classic, tiled, little-endian float TIFF. Build independent inline/out-of-line tags.
    tags={256:(4,[2]),257:(4,[2]),258:(3,[32]),259:(3,[1]),277:(3,[1]),
          317:(3,[1]),322:(4,[2]),323:(4,[2]),324:(4,[0]),325:(4,[16]),
          339:(3,[3]),33550:(12,[5,5,0]),33922:(12,[0,0,0,0,10,0]),
          34735:(3,[1,1,0,2,1025,0,1,1,3072,0,1,6875])}
    base=8+2+12*len(tags)+4; extra=bytearray(); entries=[]
    for tag,(kind,vals) in sorted(tags.items()):
        fmt=Tiff.TYPES[kind][0]; raw=struct.pack("<"+str(len(vals))+fmt,*vals)
        if tag==324:
            entries.append((tag,kind,len(vals),None)); continue
        if len(raw)>4:
            slot=struct.pack("<I",base+len(extra));extra.extend(raw)
        else: slot=raw.ljust(4,b"\0")
        entries.append((tag,kind,len(vals),slot))
    tail=base+len(extra)
    data=b"II"+struct.pack("<HIH",42,8,len(tags))+b"".join(
        struct.pack("<HHI",t,k,n)+(s if s is not None else struct.pack("<I",tail))
        for t,k,n,s in entries)+b"\0"*4+extra+struct.pack("<4f",10,20,30,40)
    class Memory:
        def read(self,o,n):
            v=data[o:o+n];assert len(v)==n;return v
    t=Tiff(Memory()); m=t.metadata(); s=t.samples(m,(0,0,10,10))
    assert s["validPixels"]==4 and s["minM"]==10 and s["maxM"]==40
    assert not s["geometryApproved"]
    # Independent GDAL-generated 16x16 ZSTD + predictor=3 tile, little-endian.
    raw=bytes.fromhex("28b52ffd00604d0b0036103a346045940e6bb65962141eaf4000ea99e29140e16c91330ab9020403e8418b009070293b10aaf65860e42f30e10ee45ddab0894c012a002f002d00cf82c9f5ffd2acdbe6eeeee696b8f07862fc44bd98e1b9fbf289d18121ebbb79552f317e0284421587089806476a4d6a4d724c93639a1e0f84e70d281c4d64004351a897792ff3bee73dafaa652dbc169ed86c2cab63591d495166c3ff94c0ec0a4b00103176c0905de52a8c458deb12f82064810683d19ad418fe08840fc2072baaaaa82a13cdbd6ed7edba5db7efe685cc13b8430212c4dceef721b2d85485a4b8ae4232ca884f74f5ab0a0a3ea881588a300b628f2c07a082138c243711340c4441c45942dab91d4c581a1ea1313be4748002a77cd8f121f8dfc92d2407f5d208f4879092674e493ea8a44756350909c68785c732b8a6c703a825cae046ffc68bb261310d9b165f7f4801069a8a7ea5fa83fa40bf3c784598e80d0fa7ae334fc18366a42297d020f912")
    decoded=undo_float_predictor(decompress_zstd(raw,1024),16,16,"<")
    for idx,actual in enumerate(struct.unpack("<256f",decoded)):
        assert abs(actual-(idx/3-20))<.00001,(idx,actual)
    try: decompress_zstd(raw,16)
    except ValueError: pass
    else: raise AssertionError("oversized decompression accepted")
    print("HRDTM-RANGE-TIFF-FIXTURE-OK; GDAL ZSTD FLOAT TILE 256/256")


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--remote",action="store_true");p.add_argument("--output");args=p.parse_args()
    self_test()
    if args.remote:
        r=Range()
        try:
            t=Tiff(r);m=t.metadata()
            print("HRDTM-COG-METADATA",json.dumps(m),flush=True)
            s=t.samples(m,output=args.output)
            print("HRDTM-NATIVE-WINDOW",json.dumps(s),flush=True)
        finally:
            print("HRDTM-RANGE-TRANSPORT",json.dumps({"requests":r.calls,"bytes":r.used,"publisherFileSize":r.total}),flush=True)
