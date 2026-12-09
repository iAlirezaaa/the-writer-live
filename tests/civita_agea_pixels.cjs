'use strict';
// Source-specific guard for natural-colour AGEA exports; never certifies geographic coverage.
const {inflateSync}=require('node:zlib');
function assessAgeaPng(bytes,width,height){
 if(!Buffer.isBuffer(bytes)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>1000000)throw Error('unsupported PNG dimensions');
 if(bytes.length<45||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==height)throw Error('invalid PNG header');
 const type=bytes[25],bpp=type===6?4:type===2?3:0;
 if(bytes[24]!==8||!bpp||bytes[26]||bytes[27]||bytes[28])throw Error('unsupported PNG encoding');
 let pos=8,end=false;const idat=[];
 while(pos+12<=bytes.length){
  const n=bytes.readUInt32BE(pos),tag=bytes.toString('ascii',pos+4,pos+8),next=pos+12+n;
  if(next>bytes.length)throw Error('truncated PNG chunk');
  if(tag==='tRNS')throw Error('unsupported PNG transparency');
  if(tag==='IDAT')idat.push(bytes.subarray(pos+8,pos+8+n));
  if(tag==='IEND'){if(n!==0||next!==bytes.length)throw Error('invalid PNG end');end=true;break;}
  pos=next;
 }
 if(!end||!idat.length)throw Error('missing PNG data');
 const stride=width*bpp,expected=(stride+1)*height,raw=inflateSync(Buffer.concat(idat),{maxOutputLength:expected});
 if(raw.length!==expected)throw Error('unexpected decoded PNG length');
 let prev=Buffer.alloc(stride),row=Buffer.alloc(stride),opaque=0,chromatic=0,visible=0;
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){
  const offset=y*(stride+1),filter=raw[offset];if(filter>4)throw Error('invalid PNG filter');
  for(let i=0;i<stride;i++){const a=i>=bpp?row[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0;row[i]=(raw[offset+1+i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;}
  for(let i=0;i<stride;i+=bpp){const alpha=bpp===4?row[i+3]:255;if(alpha===255)opaque++;if(alpha>=250){visible++;if(Math.max(row[i],row[i+1],row[i+2])-Math.min(row[i],row[i+1],row[i+2])>=8)chromatic++;}}
  [row,prev]=[prev,row];
 }
 const pixels=width*height,opaqueFraction=opaque/pixels,chromaticFraction=visible?chromatic/visible:0;
 // Conservative acceptance for this RGB source; grayscale may be legitimate elsewhere, but not evidence here.
 const reason=opaqueFraction<.95?'insufficient-opaque-coverage':chromaticFraction<.05?'insufficient-natural-colour':'manual-review-required';
 return {pixels,opaque,visible,chromatic,opaqueFraction,chromaticFraction,reason,eligibleForReview:reason==='manual-review-required'};
}
module.exports={assessAgeaPng};
