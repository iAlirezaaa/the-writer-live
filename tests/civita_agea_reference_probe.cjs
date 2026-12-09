'use strict';
// MAYOR-307: standalone, bounded AGEA 2023 evidence probe. Never a scene dependency.
// Source: RNDT agea:OI:ORTOIMMAGINI:m005; AGEA CC BY 4.0; Lazio 2023.
// ExportImage capability not yet verified. No raster is committed or used to plant.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {assessAgeaPng}=require('./civita_agea_pixels.cjs');
function plan(){
 const box=[12.1128,42.6271,12.1153,42.6284],R=6378137;
 const xy=(lon,lat)=>[R*lon*Math.PI/180,R*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];
 const a=xy(box[0],box[1]),b=xy(box[2],box[3]),extent=[...a,...b];
 return {box,extent,width:Math.ceil((b[0]-a[0])/.6),height:Math.ceil((b[1]-a[1])/.6)};
}
function validateExtent(meta,p){
 const e=meta?.extent,s=e?.spatialReference;
 if(!e||![3857,102100,102113].includes(s?.latestWkid??s?.wkid))throw Error('missing Web Mercator extent');
 if(meta.width!==p.width||meta.height!==p.height)throw Error('unexpected image dimensions');
 if(![e.xmin,e.ymin,e.xmax,e.ymax].every((x,i)=>Number.isFinite(x)&&Math.abs(x-p.extent[i])<=1.2))throw Error('extent outside 1.2 projected m tolerance');
 if(typeof meta.href!=='string'||!/^https:\/\/geoportale\.agea\.gov\.it\/[^\s\\]*$/.test(meta.href))throw Error('unapproved image URL');
 return meta.href;
}
function pngHeader(bytes,p){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<45||[137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v)||view.getUint32(8)!==13||String.fromCharCode(...bytes.slice(12,16))!=='IHDR'||view.getUint32(16)!==p.width||view.getUint32(20)!==p.height||String.fromCharCode(...bytes.slice(-8,-4))!=='IEND')throw Error('PNG header/dimensions/end marker invalid');
}
async function limited(url,max,signal){
 const r=await fetch(url,{signal,redirect:'error'});
 if(!r.ok)throw Error('HTTP '+r.status);
 const len=Number(r.headers.get('content-length')||0);if(len>max)throw Error('body too large');
 const chunks=[];let size=0;
 for await(const chunk of r.body){size+=chunk.length;if(size>max)throw Error('body limit');chunks.push(Buffer.from(chunk));}
 return Buffer.concat(chunks);
}
async function captureAgea(dir){
 const fixtureCheck=require('./civita_agea_pixels_probe.cjs').selfTest();
 await fs.rm(path.join(dir,'agea-2023-north-candidate.png'),{force:true});
 const p=plan(),report={fixtureCheck,schema:2,source:'AGEA Ortofoto_AgEA_2023 / RNDT m005',license:'CC BY 4.0',attribution:'© AGEA – Agenzia per le Erogazioni in Agricoltura, flight 2023, CC BY 4.0; bounded service-rendered export, not native TIFF',...p,acquisitionDay:null,status:'unavailable',requestedAt:new Date().toISOString()};
 const endpoint=new URL('https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2023/ImageServer/exportImage');
 endpoint.search=new URLSearchParams({bbox:p.extent.join(','),bboxSR:'3857',imageSR:'3857',size:p.width+','+p.height,format:'png32',adjustAspectRatio:'false',f:'json'}).toString();
 report.request=endpoint.toString();
 try{
  const signal=AbortSignal.timeout(20000),meta=JSON.parse((await limited(endpoint,256000,signal)).toString('utf8'));
  if(meta.error)throw Error('ArcGIS export error '+String(meta.error.code||'unknown'));
  const href=validateExtent(meta,p),bytes=await limited(href,8*1024*1024,signal);pngHeader(bytes,p);
  report.returnedExtent=meta.extent;report.sha256=crypto.createHash('sha256').update(bytes).digest('hex');report.bytes=bytes.length;
  report.pixelAssessment=assessAgeaPng(bytes,p.width,p.height);
  if(!report.pixelAssessment.eligibleForReview){report.status='rejected-pixels';report.warning='Decoded response is not usable natural-colour evidence; no raster retained.';}
  else{report.status='pixel-screened-candidate';report.warning='Manual visual coverage, acquisition day, two anchors and holdout still required. Not owner reference or planting evidence.';await fs.writeFile(path.join(dir,'agea-2023-north-candidate.png'),bytes);}
 }catch(e){report.error=String(e.message||e).slice(0,300);}
 await fs.writeFile(path.join(dir,'agea-2023-north-reference.json'),JSON.stringify(report,null,2));
 return report;
}
module.exports={plan,validateExtent,pngHeader,captureAgea};
if(require.main===module){const dir=process.argv[2]||'.';fs.mkdir(dir,{recursive:true}).then(()=>captureAgea(dir)).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});}
