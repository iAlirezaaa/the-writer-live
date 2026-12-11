'use strict';
// Read-only derived AGEA/MindEarth source probe, not an owner reference or scene dependency.
const fs=require('node:fs/promises'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),a=require('node:assert/strict');
const ROOT='https://data.source.coop/mindearth/italy-aerial/italy-aerial.zarr',BOXES=Object.freeze({north:Object.freeze([12.1119,42.6270,12.1155,42.6285]),east:Object.freeze([12.1153,42.6275,12.1172,42.6292])}),N=1024,S=16,I=4100,B=4*N*N;
const eq=(x,y)=>JSON.stringify(x)===JSON.stringify(y),check=(ok,msg)=>{if(!ok)throw Error(msg);};
function crc(buf,poly){let c=0xffffffff;for(const b of buf){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?poly:0);}return(c^0xffffffff)>>>0;}
function regionBox(region){check(Object.hasOwn(BOXES,region),'unknown reference window');return BOXES[region];}
function plan(t,shape,region='north'){
 const BOX=regionBox(region);
 check(Array.isArray(t)&&t.length===6&&t.every(Number.isFinite)&&Math.abs(t[0]-.597)<.002&&t[1]===0&&t[3]===0&&Math.abs(t[4]+t[0])<1e-8,'unsupported affine');
 check(shape?.length===3&&shape[0]===4&&shape.every(Number.isSafeInteger),'invalid shape');
 const proj=(lon,lat)=>[6378137*lon*Math.PI/180,6378137*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];
 const u=proj(BOX[0],BOX[1]),v=proj(BOX[2],BOX[3]),x0=Math.floor((u[0]-t[2])/t[0]),x1=Math.ceil((v[0]-t[2])/t[0]),y0=Math.floor((v[1]-t[5])/t[4]),y1=Math.ceil((u[1]-t[5])/t[4]),width=x1-x0,height=y1-y0;
 check(x0>=0&&y0>=0&&x1<=shape[2]&&y1<=shape[1]&&width>0&&height>0&&width*height<=500000,'window outside bound');
 const chunks=[];for(let y=Math.floor(y0/N);y<=Math.floor((y1-1)/N);y++)for(let x=Math.floor(x0/N);x<=Math.floor((x1-1)/N);x++)chunks.push({y,x});
 check(chunks.length<=4,'chunk limit');return{x0,x1,y0,y1,width,height,chunks,extent:[t[2]+x0*t[0],t[5]+y1*t[4],t[2]+x1*t[0],t[5]+y0*t[4]]};
}
function codec(m){
 check(m.zarr_format===3&&m.data_type==='uint8'&&eq(m.dimension_names,['band','y','x'])&&m.fill_value===0,'unexpected array metadata');
 check(eq(m.chunk_grid?.configuration?.chunk_shape,[4,16384,16384]),'unexpected shard');
 const k=m.chunk_key_encoding,c=m.codecs?.[0]?.configuration;
 check(k?.name==='default'&&['/','.'].includes(k.configuration?.separator??'/'),'unsupported key');
 check(m.codecs?.length===1&&m.codecs[0].name==='sharding_indexed'&&eq(c?.chunk_shape,[4,N,N])&&(c.index_location??'end')==='end','unsupported sharding');
 check(eq(c.index_codecs?.map(x=>x.name),['bytes','crc32c'])&&c.index_codecs[0].configuration?.endian==='little','unsupported index');
 check(eq(c.codecs?.map(x=>x.name),['bytes','zstd']),'unsupported chunk codecs');return k.configuration?.separator??'/';
}
function entry(idx,y,x,total){
 check(idx.length===I&&crc(idx.subarray(0,-4),0x82f63b78)===idx.readUInt32LE(I-4),'invalid index CRC32C');
 const i=((y%S)*S+x%S)*16,o=idx.readBigUInt64LE(i),n=idx.readBigUInt64LE(i+8),missing=0xffffffffffffffffn;
 if(o===missing&&n===missing)return null;
 check(Number.isSafeInteger(total)&&o<=BigInt(Number.MAX_SAFE_INTEGER)&&n>0n&&n<=8388608n&&o+n<=BigInt(total-I),'unsafe shard range');return[Number(o),Number(n)];
}
async function req(url,range,max,signal){
 const r=await fetch(url,{signal,redirect:'error',headers:range?{Range:range}:{}});
 if((range&&r.status!==206)||!r.ok){await r.body?.cancel();throw Error('HTTP/range '+r.status);}
 const cr=range?r.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/):null;
 if(range){check(cr&&cr.slice(1).map(Number).every(Number.isSafeInteger),'invalid Content-Range');const [s,e,t]=cr.slice(1).map(Number);check(e>=s&&e<t&&e-s+1<=max,'range limit');check(range.startsWith('bytes=-')?e===t-1&&e-s+1===Number(range.slice(7)):range==='bytes='+s+'-'+e,'range mismatch');}
 if(Number(r.headers.get('content-length')||0)>max){await r.body?.cancel();throw Error('body too large');}
 const parts=[];let size=0;for await(const b of r.body){size+=b.length;check(size<=max,'body cap');parts.push(Buffer.from(b));}
 if(range)check(size===Number(cr[2])-Number(cr[1])+1,'truncated range');return{bytes:Buffer.concat(parts),total:cr?Number(cr[3]):null,etag:r.headers.get('etag')};
}
function copy(p,c,raw,out){check(raw.length===B,'wrong chunk length');for(let y=Math.max(p.y0,c.y*N);y<Math.min(p.y1,(c.y+1)*N);y++)for(let x=Math.max(p.x0,c.x*N);x<Math.min(p.x1,(c.x+1)*N);x++){const i=(y%N)*N+x%N,j=((y-p.y0)*p.width+x-p.x0)*4;for(let b=0;b<4;b++)out[j+b]=raw[b*N*N+i];}}
function assess(buf){let opaque=0,chromatic=0;for(let i=0;i<buf.length;i+=4)if(buf[i+3]===255){opaque++;if(Math.max(...buf.subarray(i,i+3))-Math.min(...buf.subarray(i,i+3))>=8)chromatic++;}const pixels=buf.length/4;return{pixels,opaque,chromatic,eligible:opaque/pixels>=.95&&chromatic/pixels>=.05};}
// A crop-wide opacity/chroma pass cannot prove the small mapped garden is present.
// This tests source pixel coverage of the original WGS84 OSM outline, not DBGT registration or vegetation.
function gardenPixelCoverage(p,buf,source){
 const f=source?.feature,r=f?.coordinates;
 check(source?.source?.license==='ODbL-1.0'&&source.source.crs==='EPSG:4326'&&f?.source_type==='way'&&f.source_id==='692742596'&&Number.isSafeInteger(f.version)&&f.version>0&&f.tags?.leisure==='garden'&&/^[a-f0-9]{64}$/.test(source.source.raw_sha256||'')&&Array.isArray(r)&&r.length>=4&&r.length<=100&&r.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))&&eq(r[0],r.at(-1)),'invalid mapped garden');
 const nodes=new Map((source.nodes||[]).map(n=>[n.id,n]));
 check(Array.isArray(f.node_refs)&&f.node_refs.length===r.length&&f.node_refs[0]===f.node_refs.at(-1)&&new Set(f.node_refs.slice(0,-1)).size===r.length-1&&r.every((q,i)=>{const n=nodes.get(f.node_refs[i]);return n&&Number.isSafeInteger(n.version)&&n.version>0&&n.lon===q[0]&&n.lat===q[1];}),'mapped garden node provenance mismatch');
 check(Number.isSafeInteger(p.width)&&Number.isSafeInteger(p.height)&&p.width>0&&p.height>0&&p.width*p.height<=500000&&buf.length===p.width*p.height*4,'wrong image buffer');
 const [left,bottom,right,top]=p.extent,dx=(right-left)/p.width,dy=(top-bottom)/p.height;
 const ring=r.map(([lon,lat])=>[(6378137*lon*Math.PI/180-left)/dx,(top-6378137*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360)))/dy]);
 const within=ring.every(q=>q[0]>=0&&q[0]<=p.width&&q[1]>=0&&q[1]<=p.height);
 let pixels=0,opaque=0,chromatic=0;
 if(within){
 const minX=Math.max(0,Math.floor(Math.min(...ring.map(q=>q[0])))),maxX=Math.min(p.width,Math.ceil(Math.max(...ring.map(q=>q[0]))));
 const minY=Math.max(0,Math.floor(Math.min(...ring.map(q=>q[1])))),maxY=Math.min(p.height,Math.ceil(Math.max(...ring.map(q=>q[1]))));
 for(let y=minY;y<maxY;y++)for(let x=minX;x<maxX;x++){
  let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y+.5)!==(b[1]>y+.5)&&x+.5<(b[0]-a[0])*(y+.5-a[1])/(b[1]-a[1])+a[0])inside=!inside;}
  if(inside){pixels++;const j=(y*p.width+x)*4;if(buf[j+3]===255){opaque++;if(Math.max(buf[j],buf[j+1],buf[j+2])-Math.min(buf[j],buf[j+1],buf[j+2])>=8)chromatic++;}}
 }
 }
 return{sourceId:'way/'+f.source_id,sourceVersion:f.version,within,pixels,opaque,chromatic,eligible:within&&pixels>=50&&opaque/pixels>=.95&&chromatic/pixels>=.05,interpretation:'raw OSM outline opacity and colour screening only; no species or registration claim'};
}
function png(p,buf){const part=(name,data)=>{const tag=Buffer.from(name),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(data.length);c.writeUInt32BE(crc(Buffer.concat([tag,data]),0xedb88320));return Buffer.concat([l,tag,data,c]);};const h=Buffer.alloc(13);h.writeUInt32BE(p.width);h.writeUInt32BE(p.height,4);h[8]=8;h[9]=6;const scan=Buffer.alloc((p.width*4+1)*p.height);for(let y=0;y<p.height;y++)buf.copy(scan,y*(p.width*4+1)+1,y*p.width*4,(y+1)*p.width*4);return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),part('IHDR',h),part('IDAT',z.deflateSync(scan)),part('IEND',Buffer.alloc(0))]);}
function selfTest(){a.equal(crc(Buffer.from('123456789'),0x82f63b78),0xe3069283);const idx=Buffer.alloc(I,255);idx.writeBigUInt64LE(12n,0);idx.writeBigUInt64LE(50n,8);idx.writeUInt32LE(crc(idx.subarray(0,-4),0x82f63b78),I-4);a.deepEqual(entry(idx,0,0,10000),[12,50]);a.equal(entry(idx,0,1,10000),null);a.throws(()=>entry(idx,0,0,I+40));const bad=Buffer.from(idx);bad[0]^=1;a.throws(()=>entry(bad,0,0,10000));const p=plan([.597,0,0,0,-.597,6000000],[4,2899968,3000000]);a.ok(p.width>600&&p.height>300&&p.chunks.length<=4);a.throws(()=>plan([.597,0,0,0,-.597,6000000],[4,10,10]));const raw=Buffer.alloc(B);raw[0]=20;raw[N*N]=110;raw[N*N*2]=30;raw[N*N*3]=255;const t={x0:0,x1:1,y0:0,y1:1,width:1,height:1},out=Buffer.alloc(4);copy(t,{x:0,y:0},z.zstdDecompressSync(z.zstdCompressSync(raw),{maxOutputLength:B}),out);a.deepEqual([...out],[20,110,30,255]);a.equal(assess(out).eligible,true);a.equal(assess(Buffer.from([100,100,100,255])).eligible,false);a.equal(assess(Buffer.alloc(4)).eligible,false);a.equal(png(t,out).readUInt32BE(16),1);const east=plan([.597,0,0,0,-.597,6000000],[4,2899968,3000000],'east');a.ok(east.width>300&&east.height>400&&east.width*east.height<=500000&&east.chunks.length<=4);a.throws(()=>plan([.597,0,0,0,-.597,6000000],[4,2899968,3000000],'other'));a.ok(BOXES.east[0]<12.1156879&&BOXES.east[2]>12.1158510&&BOXES.east[1]<42.6284517&&BOXES.east[3]>42.6285878);const actual=JSON.parse(require('node:fs').readFileSync(path.join(__dirname,'../web/data/civita-gardens.json'),'utf8')),affine=[.597164283559817,0,732113.8597653955,0,-.597164283559817,5959030.723179791],shape=[4,2899968,3000000],np=plan(affine,shape),ep=plan(affine,shape,'east'),filled=Buffer.alloc(ep.width*ep.height*4,255);for(let i=0;i<filled.length;i+=4){filled[i]=35;filled[i+1]=100;filled[i+2]=50;}const full=gardenPixelCoverage(ep,filled,actual);a.equal(gardenPixelCoverage(np,Buffer.alloc(np.width*np.height*4,255),actual).eligible,false);a.ok(full.eligible&&full.pixels===full.opaque&&full.pixels>50);a.equal(gardenPixelCoverage(ep,Buffer.alloc(filled.length),actual).eligible,false);a.throws(()=>gardenPixelCoverage(ep,filled,{}));const grey=Buffer.alloc(filled.length,255);a.equal(gardenPixelCoverage(ep,grey,actual).eligible,false);const corrupt=structuredClone(actual);corrupt.nodes[0].lon+=.000001;a.throws(()=>gardenPixelCoverage(ep,filled,corrupt));a.throws(()=>gardenPixelCoverage(ep,filled,{...actual,feature:{...actual.feature,version:0}}));return '22 assertions: CRC, range bounds, missing chunk, affine, zstd, RGBA, pixel gate, PNG, region allowlist, local garden colour and node provenance fixtures';}
async function captureMindEarth(dir,region='north'){
 const BOX=regionBox(region);
 const report={schema:1,fixtureCheck:selfTest(),source:ROOT,license:'CC BY 4.0',attribution:'Contains orthophotos © AGEA – Agenzia per le Erogazioni in Agricoltura, voli 2022–2024, CC BY 4.0, modified by MindEarth.',box:BOX,crs:'EPSG:3857',acquisitionDay:null,status:'unavailable',requestedAt:new Date().toISOString()};
 const file=path.join(dir,'mindearth-'+region+'-candidate.png'),temp=file+'.tmp';await fs.rm(file,{force:true});await fs.rm(temp,{force:true});
 try{const signal=AbortSignal.timeout(45000),read=async s=>JSON.parse((await req(ROOT+s,null,512000,signal)).bytes.toString('utf8'));
 const g=await read('/0/zarr.json'),m=await read('/0/rgba/zarr.json'),sep=codec(m),t=g.attributes?.transform??(await read('/zarr.json')).attributes?.transform,p=plan(t,m.shape,region);
 report.window=p;report.transform=t;report.chunks=[];const out=Buffer.alloc(p.width*p.height*4),cache=new Map();
 for(const c of p.chunks){const url=ROOT+'/0/rgba/c'+sep+[0,Math.floor(c.y/S),Math.floor(c.x/S)].join(sep);let shard=cache.get(url);if(!shard){shard=await req(url,'bytes=-'+I,I,signal);cache.set(url,shard);}const e=entry(shard.bytes,c.y,c.x,shard.total);if(!e){report.chunks.push({...c,missing:true});continue;}const[o,n]=e,r=await req(url,'bytes='+o+'-'+(o+n-1),n,signal);check(r.total===shard.total&&(!shard.etag||r.etag===shard.etag),'shard changed');copy(p,c,z.zstdDecompressSync(r.bytes,{maxOutputLength:B}),out);report.chunks.push({...c,compressedBytes:n,sha256:crypto.createHash('sha256').update(r.bytes).digest('hex')});}
 report.pixelAssessment=assess(out);if(region==='east')report.gardenCoverage=gardenPixelCoverage(p,out,JSON.parse(await fs.readFile(path.join(__dirname,'../web/data/civita-gardens.json'),'utf8')));if(!report.pixelAssessment.eligible)report.status='rejected-pixels';else if(report.gardenCoverage&&!report.gardenCoverage.eligible)report.status='rejected-garden-coverage';else{const bytes=png(p,out);await fs.writeFile(temp,bytes,{flag:'wx'});await fs.rename(temp,file);report.candidateSha256=crypto.createHash('sha256').update(bytes).digest('hex');report.status='pixel-screened-candidate';}
 report.warning='Derived mixed-year display imagery; not native 20 cm. Manual coverage, acquisition date and two anchors plus holdout required. No planting authorization.';
 }catch(e){report.status='unavailable';report.error=String(e.message||e).slice(0,300);await fs.rm(temp,{force:true});await fs.rm(file,{force:true});}
 await fs.writeFile(path.join(dir,'mindearth-'+region+'-reference.json'),JSON.stringify(report,null,2));return report;
}
module.exports={selfTest,captureMindEarth,plan,gardenPixelCoverage};
if(require.main===module){if(process.argv.includes('--self-test'))console.log(selfTest());else{const dir=process.argv[2]||'.',region=process.argv[3]||'north';regionBox(region);fs.mkdir(dir,{recursive:true}).then(()=>captureMindEarth(dir,region)).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});}}
