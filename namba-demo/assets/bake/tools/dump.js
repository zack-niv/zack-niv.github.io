// node dump.js [site in sites.json] [work dir] (env BASE = the game's address): triangles, colours and lights of the running game around one site -> <work dir>/scene.json (+ scene.bin)
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const name=process.argv[2]||'walk',DIR=process.argv[3]||'.',SITE=JSON.parse(fs.readFileSync(path.join(__dirname,'sites.json')))[name];
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await (await b.newContext({viewport:{width:480,height:270}})).newPage();p.on('pageerror',e=>console.log('PE',String(e).slice(0,300)));
await p.goto((process.env.BASE||'http://localhost:8123/namba-demo/')+'?test&noaudio&nocrowd&quality=high&nodiet&novis&'+SITE.start+'&look='+SITE.look,{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__namba&&__namba.post&&__namba.post.frame>4,null,{timeout:100000});
const fd=fs.openSync(path.join(DIR,'scene.bin'),'w');let at=0;await p.exposeFunction('nbPut',b64=>{const u=Buffer.from(b64,'base64');fs.writeSync(fd,u);const o=at;at+=u.length;return o});
const r=await p.evaluate(async({SITE,name})=>{window.requestAnimationFrame=()=>0;   // no more frames while exporting
 const T=__namba.THREE,B={x0:SITE.dump[0],z0:SITE.dump[1],x1:SITE.dump[2],z1:SITE.dump[3]};const LV=SITE.level;
 // every prop in the box, in its middle version, however far from the camera
 const PR=(await import(new URL('js/render/props.js?v='+[...document.querySelectorAll('script[src]')].map(e=>(e.src.match(/v=(\w+)/)||[])[1]).find(Boolean),location.href).href)).props;
 if(name!=='walk'){__namba.shops.buildSite(new RegExp(SITE.shops)); if(SITE.halls)__namba.props.buildNear(LV,(B.x0+B.x1)/2,(B.z0+B.z1)/2,400)} if(PR.ready)PR.exportAll();
 const f32=async a=>{const u=new Uint8Array(new Float32Array(a).buffer);let t='';for(let i=0;i<u.length;i+=32766)t+=btoa(String.fromCharCode.apply(null,u.subarray(i,i+32766)));return nbPut(t)};
 const mats={},out=[];const va=new T.Vector3(),vb=new T.Vector3(),vc=new T.Vector3();
 let chunks={};
 __namba.scene.updateMatrixWorld(true);const all=[];__namba.scene.traverse(o=>all.push(o));
 for(const o of all)await(async()=>{if(!o.isMesh||o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.position)return;let q=o,ok=true;while(q){if(q.visible===false&&!q.userData.chunk)ok=false;q=q.parent}if(!ok)return;
  const g=o.geometry,P=g.attributes.position,I=g.index,C=g.attributes.color,UV=g.attributes.uv;const M=[].concat(o.material);if(M.length>1)return;const m=M[0];if(!P.array||!P.array.length)return;
  const n=I?I.count:P.count;const inst=o.isInstancedMesh?o.count:1;const im=new T.Matrix4(),w=new T.Matrix4();const tri=[],col=[],uv=[];
  if(n*inst>6e6)return;
  for(let k=0;k<inst;k++){w.copy(o.matrixWorld);if(o.isInstancedMesh){o.getMatrixAt(k,im);w.multiply(im);}
   for(let i=0;i<n;i+=3){const a=I?I.getX(i):i,b=I?I.getX(i+1):i+1,c=I?I.getX(i+2):i+2;va.fromBufferAttribute(P,a).applyMatrix4(w);vb.fromBufferAttribute(P,b).applyMatrix4(w);vc.fromBufferAttribute(P,c).applyMatrix4(w);
    const mx=Math.max(va.x,vb.x,vc.x),mn=Math.min(va.x,vb.x,vc.x),zx=Math.max(va.z,vb.z,vc.z),zn=Math.min(va.z,vb.z,vc.z),yx=Math.max(va.y,vb.y,vc.y),yn=Math.min(va.y,vb.y,vc.y);
    if(mx<B.x0||mn>B.x1||zx<B.z0||zn>B.z1)continue; if(yx<__namba.player.body.y-(SITE.under||0.6)||yn>__namba.player.body.y+SITE.top)continue;
    tri.push(va.x,va.y,va.z,vb.x,vb.y,vb.z,vc.x,vc.y,vc.z);let r=1,gg=1,bb=1;if(C&&m.vertexColors){r=(C.getX(a)+C.getX(b)+C.getX(c))/3;gg=(C.getY(a)+C.getY(b)+C.getY(c))/3;bb=(C.getZ(a)+C.getZ(b)+C.getZ(c))/3}col.push(r,gg,bb);
    if(UV)uv.push((UV.getX(a)+UV.getX(b)+UV.getX(c))/3,(UV.getY(a)+UV.getY(b)+UV.getY(c))/3);else uv.push(0,0);}}
  if(!tri.length)return;out.push({name:m.name||'?',mesh:o.name,type:m.type,parent:o.parent&&o.parent.name,color:m.color?m.color.toArray():[1,1,1],emissive:m.emissive?m.emissive.toArray():null,transparent:m.transparent,opacity:m.opacity,rough:m.roughness,inst:!!o.isInstancedMesh,ds:m.side===2,mapKey:m.map?([...__namba.materials.sets].find(([k,s])=>s.map===m.map||s.map.source===m.map.source)||[])[0]:undefined,hasMap:!!m.map,n:tri.length/9,tri:await f32(tri),col:await f32(col)});})();
 const L=__namba.lighting.lights.filter(l=>l.level===LV&&l.x>B.x0-8&&l.x<B.x1+8&&l.z>B.z0-6&&l.z<B.z1+6);
 // mean albedo of the texture families
 const fam={};for(const [k,s] of __namba.materials.sets){const d=s.map.source.data.data;let r=0,g=0,b=0,n=0;for(let i=0;i<d.length;i+=4*37){r+=(d[i]/255)**2.2;g+=(d[i+1]/255)**2.2;b+=(d[i+2]/255)**2.2;n++}fam[k]=[r/n,g/n,b/n];}
 const lv=__namba.lighting;const grid=[];for(let x=Math.floor(SITE.box[0]);x<SITE.box[2];x++)for(let z=SITE.box[1];z<SITE.box[3];z++){const s=lv.sample(LV,x+.5,z+.5);grid.push([x+.5,z+.5,s.ok?1:0,s.r,s.g,s.b,s.side])}
 const LG=__namba.lighting,SK=LG.slices?LG.slices.U.nbSky.value:null,sun=LG.sun&&LG._sunDir?{dir:LG._sunDir.toArray(),E:[LG.sun.color.r,LG.sun.color.g,LG.sun.color.b].map(v=>v*LG._sunE),sky:SK?SK.toArray():null}:null;      // daylight, for sites under the open sky
 return {out,L,fam,grid,sun,y:__namba.player.body.y,shops:(__namba.layout.shopSlots||[]).filter(s=>s.level===LV&&new RegExp(SITE.shops).test(s.id)).map(s=>({id:s.id,rect:s.rect,front:s.front,ceil:s.ceil,b:__namba.shops.record(s.id)&&__namba.shops.record(s.id).b}))}},{SITE,name});fs.closeSync(fd);
r.site=SITE;r.name=name;fs.writeFileSync(path.join(DIR,'scene.json'),JSON.stringify(r));const t={};for(const o of r.out){const k=o.name+'|'+o.type.replace('Mesh','').replace('Material','')+(o.transparent?'|T'+o.opacity:'')+(o.inst?'|I':'');t[k]=(t[k]||0)+o.n}
console.log('floor y',r.y,'lights',r.L.length,'fams',Object.keys(r.fam).length);console.log(Object.entries(t).sort((a,b)=>b[1]-a[1]).map(x=>x.join(' ')).join('\n'));const kk={};r.L.forEach(l=>kk[l.kind+(l.fallback?'F':'')]=(kk[l.kind+(l.fallback?'F':'')]||0)+1);console.log(kk);
await b.close()})()
