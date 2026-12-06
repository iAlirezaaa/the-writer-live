/* Source geometry viewer; no invented geometry or third-party tiles. */
export function buildAtlas(data,walks){
 const finitePoint=q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1]);
 if(!Array.isArray(data?.volumes)||!Array.isArray(data?.places)||!Array.isArray(walks?.routes)||!finitePoint(walks?.osm_offset))throw Error('invalid survey or walk dataset');
 const volumes=data.volumes.filter(v=>typeof v.id==='string'&&Array.isArray(v.ring)&&v.ring.length>=3&&v.ring.every(finitePoint)&&Number.isFinite(v.height_m)).map(v=>({id:v.id,ring:v.ring.map(q=>q.slice(0,2)),height:v.height_m,area:v.area_m2,base:v.base_y,eave:v.eave_y}));
 if(volumes.length!==data.volumes.length||new Set(volumes.map(v=>v.id)).size!==volumes.length)throw Error('invalid or duplicate source volume');
 const [dx,dz]=walks.osm_offset;
 const places=data.places.filter(v=>typeof v.id==='string'&&typeof v.name==='string'&&Number.isFinite(v.x)&&Number.isFinite(v.z)).map(v=>({id:v.id,name:v.name,kind:v.kind,x:v.x+dx,z:v.z+dz}));
 const unique=new Map();
 for(const r of walks.routes){if(!Array.isArray(r.points)||!r.points.every(finitePoint))throw Error('invalid walk route');for(let i=1;i<r.points.length;i++){const a=r.points[i-1].slice(0,2),b=r.points[i].slice(0,2);if(a[0]===b[0]&&a[1]===b[1])continue;const key=[a.join(','),b.join(',')].sort().join('|');if(!unique.has(key))unique.set(key,[a,b]);}}
 // Preserve source rows and line topology; never close an open wall as a garden polygon.
 const walls=[];
 for(const key of ['boundary_walls','retaining_walls']){
  for(const [index,line] of (data[key]||[]).entries()){
   if(!Array.isArray(line)||line.length<2||!line.every(finitePoint))throw Error('invalid surveyed wall');
   walls.push({id:key+':'+index,kind:key,points:line.map(q=>q.slice(0,2))});
  }
 }
 const measuredTrees=(data.trees_measured||[]).map((q,index)=>{
  if(!finitePoint(q))throw Error('invalid measured tree');
  return {id:'trees_measured:'+index,x:q[0],z:q[1]};
 });
 const pts=volumes.flatMap(v=>v.ring).concat(places.map(v=>[v.x,v.z]),[...unique.values()].flat(),walls.flatMap(v=>v.points),measuredTrees.map(v=>[v.x,v.z]));
 const minX=Math.min(...pts.map(q=>q[0])),maxX=Math.max(...pts.map(q=>q[0])),minZ=Math.min(...pts.map(q=>q[1])),maxZ=Math.max(...pts.map(q=>q[1]));
 return {volumes,places,walls,measuredTrees,segments:[...unique.values()],routeCount:walks.routes.length,bounds:[minX-20,minZ-20,maxX-minX+40,maxZ-minZ+40]};
}

const NS='http://www.w3.org/2000/svg';
function svg(tag,attrs={}){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;}
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
export async function mountAtlas(){
 const map=document.getElementById('atlas-map'), status=document.getElementById('atlas-status'), detail=document.getElementById('atlas-detail'), list=document.getElementById('atlas-results'), search=document.getElementById('atlas-search');
 try{
  const load=async name=>{const r=await fetch(new URL('./data/'+name,import.meta.url));if(!r.ok)throw Error(name+': HTTP '+r.status);return r.json();};
  const [d,w]=await Promise.all([load('civita-dbt.json'),load('civita-walks.json')]),a=buildAtlas(d,w);
  const routes=svg('g',{class:'routes'}), buildings=svg('g',{class:'buildings'}), markers=svg('g',{class:'markers'}), nodes=new Map();
  const walls=svg('g',{class:'survey-walls','aria-label':'خطوط دیوار برداشت‌شده'}),trees=svg('g',{class:'survey-trees','aria-label':'موقعیت درختان برداشت‌شده'});
  map.append(routes,buildings,walls,trees,markers);
  for(const w of a.walls){
   const n=svg('polyline',{points:w.points.map(q=>q.join(',')).join(' '),fill:'none',stroke:w.kind==='boundary_walls'?'#f3c985':'#9bcbe5','stroke-width':1.1,'vector-effect':'non-scaling-stroke','data-source-id':w.id});
   n.append(svg('title'));n.firstChild.textContent=w.id;
   n.addEventListener('click',()=>detail.replaceChildren(el('h3',w.id),el('p','خط برداشت‌شده DBGT 2014؛ شناسه ردیف محلی است. مرز باغ یا مالکیت از این خط استنتاج نشده است.')));
   walls.append(n);
  }
  for(const t of a.measuredTrees){
   const n=svg('circle',{cx:t.x,cy:t.z,r:1.25,fill:'#b0e18d',stroke:'#25432c','stroke-width':.35,'data-source-id':t.id});
   n.append(svg('title'));n.firstChild.textContent=t.id;
   n.addEventListener('click',()=>detail.replaceChildren(el('h3',t.id),el('p','موقعیت برداشت‌شده؛ گونه، گستردگی تاج و ارتفاع واقعی تأیید نشده‌اند. X='+t.x+' · Z='+t.z)));
   trees.append(n);
  }
  const sourceControls=el('div',null,'bar');
  function layerToggle(group,label,checked){
   const l=el('label'), input=el('input');input.type='checkbox';input.checked=checked;input.style.width='auto';
   const sync=()=>group.style.display=input.checked?'':'none';input.addEventListener('change',sync);sync();
   l.append(input,document.createTextNode(' '+label));sourceControls.append(l);
  }
  layerToggle(walls,'دیوار مرزی (طلایی) و حائل (آبی)',true);
  layerToggle(trees,'موقعیت درختان برداشت‌شده (سبز)',true);
  sourceControls.append(el('small','فقط دادهٔ برداشت‌شده؛ نقاط پراکندهٔ الگوریتمی، مرز باغ و گونهٔ حدسی نمایش داده نمی‌شوند.'));
  map.parentElement.insertBefore(sourceControls,map);
  const line=a.segments.map(([x,y])=>'M'+x.join(' ')+'L'+y.join(' ')).join(' ');
  routes.append(svg('path',{d:line}));
  const show=(kind,v,center=false)=>{
   nodes.forEach(n=>n.classList.remove('selected'));nodes.get(kind+v.id)?.classList.add('selected');
   detail.replaceChildren(el('h3',kind==='v'?v.id:v.name),el('p',kind==='v'?'ارتفاع برداشت‌شده: '+v.height+' متر؛ مساحت ثبت‌شده: '+v.area+' متر مربع. شکل سقف، بازشوها و متریال هنوز تفسیری‌اند.':'شناسهٔ OSM: '+v.id+' · '+v.kind+'؛ موقعیت با offset شبکه هم‌تراز شده و ورودی واقعی یا ساعات فعالیت تأیید نشده‌اند.'));
   if(kind==='p'){const m=v.id.match(/^(node|way|relation)\/(\d+)$/);if(m){const l=el('a','مشاهدهٔ منبع OSM');l.href='https://www.openstreetmap.org/'+m[1]+'/'+m[2];l.target='_blank';l.rel='noopener noreferrer';detail.append(l);}}
   if(center){const x=kind==='p'?v.x:v.ring.reduce((s,q)=>s+q[0],0)/v.ring.length,z=kind==='p'?v.z:v.ring.reduce((s,q)=>s+q[1],0)/v.ring.length;setView([x-45,z-35,90,70]);}
  };
  for(const v of a.volumes){const n=svg('polygon',{points:v.ring.map(q=>q.join(',')).join(' '),'data-source-id':v.id});n.append(svg('title'));n.firstChild.textContent=v.id;n.addEventListener('click',()=>show('v',v));nodes.set('v'+v.id,n);buildings.append(n);}
  for(const v of a.places){const n=svg('circle',{cx:v.x,cy:v.z,r:2.5,'data-source-id':v.id});n.append(svg('title'));n.firstChild.textContent=v.name;n.addEventListener('click',()=>show('p',v));nodes.set('p'+v.id,n);markers.append(n);}
  let view;function setView(v){view=v;map.setAttribute('viewBox',v.join(' '));}
  const areas={core:[-126,-112,306,197],west:[-150,-12,135,100],center:[-48,-48,120,105],north:[-60,-115,155,112],east:[70,-115,120,125],all:a.bounds};
  document.querySelectorAll('[data-area]').forEach(b=>b.addEventListener('click',()=>setView(areas[b.dataset.area])));
  document.getElementById('atlas-zoom-in').addEventListener('click',()=>zoom(.75));document.getElementById('atlas-zoom-out').addEventListener('click',()=>zoom(1.33));
  function zoom(f){const [x,z,w,h]=view, nw=Math.max(18,Math.min(a.bounds[2]*2,w*f)),nh=h*nw/w;setView([x+(w-nw)/2,z+(h-nh)/2,nw,nh]);}
  let drag=null;map.addEventListener('pointerdown',e=>{if(e.target.closest('[data-source-id]'))return;drag={x:e.clientX,y:e.clientY,view:[...view]};map.setPointerCapture(e.pointerId);});
  map.addEventListener('pointermove',e=>{if(!drag)return;const r=map.getBoundingClientRect(),s=Math.min(r.width/drag.view[2],r.height/drag.view[3]);setView([drag.view[0]-(e.clientX-drag.x)/s,drag.view[1]-(e.clientY-drag.y)/s,...drag.view.slice(2)]);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(name,()=>drag=null);
  document.getElementById('atlas-routes').addEventListener('change',e=>routes.style.display=e.target.checked?'':'none');
  document.getElementById('atlas-places').addEventListener('change',e=>markers.style.display=e.target.checked?'':'none');
  const renderList=()=>{const q=search.value.trim().toLowerCase();const matches=[...a.places.map(v=>['p',v]),...(q?a.volumes.map(v=>['v',v]):[])].filter(([k,v])=>[v.id,v.name,v.kind].some(s=>typeof s==='string'&&s.toLowerCase().includes(q)));
   list.replaceChildren(...matches.slice(0,80).map(([k,v])=>{const b=el('button',k==='v'?v.id:v.name+' · '+v.kind);b.type='button';b.addEventListener('click',()=>show(k,v,true));return b;}));if(!matches.length)list.append(el('p','موردی پیدا نشد.'));
   if(matches.length>80)list.append(el('p','برای نتایج دقیق‌تر شناسه یا نام را کامل‌تر وارد کنید.'));
  };
  search.addEventListener('input',renderList);renderList();setView(areas.core);
  status.textContent=a.volumes.length+' حجم برداشت‌شده در شهر و پیرامون · '+a.places.length+' نقطهٔ نام‌دار OSM · '+a.routeCount+' مسیر محاسبه‌شده · '+a.walls.length+' خط دیوار · '+a.measuredTrees.length+' موقعیت درخت برداشت‌شده (نه مرز باغ یا مسیر جدید)';
 }catch(error){status.textContent='دادهٔ نقشه در دسترس نیست؛ هیچ هندسهٔ جایگزین ساختگی نمایش داده نمی‌شود. '+error.message;}
}
if(typeof document!=='undefined')mountAtlas();
