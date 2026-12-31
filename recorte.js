/* Hora Salida · Recorte de documentos (tickets)
   Detecta el papel en la foto, deja ajustar las 4 esquinas y endereza la perspectiva
   sin deformar (el tamaño de salida sale de las medidas reales de los lados).
   window.Recorte.abrir(fileOBlob) → Promise<canvas | null>  (null = cancelado) */
(function(){
'use strict';

async function cargarImagen(blob){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((ok,mal)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=()=>mal(new Error('No se pudo leer la imagen')); i.src=url; });
    const MAX=2600, k=Math.min(1,MAX/Math.max(img.naturalWidth,img.naturalHeight));
    const cv=document.createElement('canvas'); cv.width=Math.round(img.naturalWidth*k); cv.height=Math.round(img.naturalHeight*k);
    const c=cv.getContext('2d'); c.fillStyle='#fff'; c.fillRect(0,0,cv.width,cv.height); c.drawImage(img,0,0,cv.width,cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- detección del papel ---------- */
function detectar(src){
  const S=320, k=S/Math.max(src.width,src.height), w=Math.max(8,Math.round(src.width*k)), h=Math.max(8,Math.round(src.height*k));
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h; const c=cv.getContext('2d'); c.drawImage(src,0,0,w,h);
  const d=c.getImageData(0,0,w,h).data, n=w*h, g=new Float32Array(n);
  // "blancura": claro y poco saturado (el papel), así no confunde una mesa clara de color
  for(let i=0;i<n;i++){ const r=d[i*4], gg=d[i*4+1], b=d[i*4+2]; const mx=Math.max(r,gg,b), mn=Math.min(r,gg,b); g[i]=(r*.299+gg*.587+b*.114) - 0.6*(mx-mn); }
  // suavizado 3x3
  const s=new Float32Array(n);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let t=0,m=0; for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){ const X=x+dx,Y=y+dy; if(X>=0&&Y>=0&&X<w&&Y<h){ t+=g[Y*w+X]; m++; } } s[y*w+x]=t/m; }
  // umbral de Otsu
  const hist=new Array(256).fill(0); for(let i=0;i<n;i++) hist[Math.max(0,Math.min(255,s[i]|0))]++;
  let sum=0; for(let i=0;i<256;i++) sum+=i*hist[i];
  let sB=0,wB=0,best=0,th=128; for(let t=0;t<256;t++){ wB+=hist[t]; if(!wB) continue; const wF=n-wB; if(!wF) break; sB+=t*hist[t]; const mB=sB/wB, mF=(sum-sB)/wF, v=wB*wF*(mB-mF)*(mB-mF); if(v>best){ best=v; th=t; } }
  const mask=new Uint8Array(n); for(let i=0;i<n;i++) mask[i]=s[i]>th?1:0;
  // cierre morfológico para unir el papel a través del texto
  const dil=(m,r)=>{ const o=new Uint8Array(n); for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let v=0; for(let dy=-r;dy<=r&&!v;dy++) for(let dx=-r;dx<=r;dx++){ const X=x+dx,Y=y+dy; if(X>=0&&Y>=0&&X<w&&Y<h&&m[Y*w+X]){ v=1; break; } } o[y*w+x]=v; } return o; };
  const ero=(m,r)=>{ const o=new Uint8Array(n); for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let v=1; for(let dy=-r;dy<=r&&v;dy++) for(let dx=-r;dx<=r;dx++){ const X=x+dx,Y=y+dy; if(X<0||Y<0||X>=w||Y>=h||!m[Y*w+X]){ v=0; break; } } o[y*w+x]=v; } return o; };
  const m2=ero(dil(mask,2),2);
  // componente conexa más grande
  const lab=new Int32Array(n), q=new Int32Array(n); let bestId=0,bestA=0,id=0;
  for(let i=0;i<n;i++){ if(!m2[i]||lab[i]) continue; id++; let a=0,qh=0,qt=0; q[qt++]=i; lab[i]=id;
    while(qh<qt){ const p=q[qh++]; a++; const x=p%w, y=(p/w)|0;
      if(x>0&&m2[p-1]&&!lab[p-1]){ lab[p-1]=id; q[qt++]=p-1; } if(x<w-1&&m2[p+1]&&!lab[p+1]){ lab[p+1]=id; q[qt++]=p+1; }
      if(y>0&&m2[p-w]&&!lab[p-w]){ lab[p-w]=id; q[qt++]=p-w; } if(y<h-1&&m2[p+w]&&!lab[p+w]){ lab[p+w]=id; q[qt++]=p+w; } }
    if(a>bestA){ bestA=a; bestId=id; } }
  const todo=()=>[[0,0],[src.width,0],[src.width,src.height],[0,src.height]];
  if(!bestId || bestA<n*0.06) return {pts:todo(), ok:false};
  // borde de la componente → casco convexo → cuadrilátero que mejor lo aproxima
  const P=[]; for(let y=0;y<h;y++){ let a=-1,b=-1; for(let x=0;x<w;x++) if(lab[y*w+x]===bestId){ if(a<0) a=x; b=x; } if(a>=0){ P.push([a,y]); if(b!==a) P.push([b+1,y]); } }
  const hull=casco(P);
  let quad=cuadrilatero(hull);
  if(!quad) return {pts:todo(), ok:false};
  // si ocupa casi toda la foto y toca los bordes, la foto ya está recortada
  const area=Math.abs(areaPol(quad));
  if(area>n*0.93) return {pts:todo(), ok:false};
  // se agranda un poco para no comerse los bordes del papel
  const cx=quad.reduce((t,p)=>t+p[0],0)/4, cy=quad.reduce((t,p)=>t+p[1],0)/4;
  quad=quad.map(([x,y])=>[Math.max(0,Math.min(w,cx+(x-cx)*1.025)), Math.max(0,Math.min(h,cy+(y-cy)*1.025))]);
  return {pts:ordenar(quad.map(([x,y])=>[x/k, y/k])), ok:true};
}
function casco(P){
  P=P.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]); if(P.length<3) return P;
  const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];
  for(const p of P){ while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0) lo.pop(); lo.push(p); }
  for(let i=P.length-1;i>=0;i--){ const p=P[i]; while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
function areaPol(p){ let a=0; for(let i=0;i<p.length;i++){ const [x1,y1]=p[i],[x2,y2]=p[(i+1)%p.length]; a+=x1*y2-x2*y1; } return a/2; }
// reduce el casco quitando el vértice que menos área pierde hasta quedar en 4
function cuadrilatero(h){
  if(h.length<4) return null;
  h=h.slice();
  while(h.length>4){
    let mi=0, ma=Infinity;
    for(let i=0;i<h.length;i++){ const a=h[(i-1+h.length)%h.length], b=h[i], c=h[(i+1)%h.length]; const t=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])); if(t<ma){ ma=t; mi=i; } }
    h.splice(mi,1);
  }
  return h;
}
// orden: arriba-izq, arriba-der, abajo-der, abajo-izq
function ordenar(p){
  const cx=p.reduce((s,a)=>s+a[0],0)/4, cy=p.reduce((s,a)=>s+a[1],0)/4;
  p=p.slice().sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx)); // desde la izquierda, sentido horario en pantalla
  let i0=0, mn=Infinity; p.forEach((a,i)=>{ const v=a[0]+a[1]; if(v<mn){ mn=v; i0=i; } });
  return [0,1,2,3].map(j=>p[(i0+j)%4]);
}

/* ---------- enderezado (homografía) ---------- */
function resolver(A,b){ const n=b.length; for(let i=0;i<n;i++){ let m=i; for(let r=i+1;r<n;r++) if(Math.abs(A[r][i])>Math.abs(A[m][i])) m=r; [A[i],A[m]]=[A[m],A[i]]; [b[i],b[m]]=[b[m],b[i]];
    for(let r=i+1;r<n;r++){ const f=A[r][i]/A[i][i]; for(let c=i;c<n;c++) A[r][c]-=f*A[i][c]; b[r]-=f*b[i]; } }
  const x=new Array(n); for(let i=n-1;i>=0;i--){ let t=b[i]; for(let c=i+1;c<n;c++) t-=A[i][c]*x[c]; x[i]=t/A[i][i]; } return x; }
function homografia(de,a){ // de: puntos destino (rectángulo), a: puntos en la foto
  const A=[],b=[]; for(let i=0;i<4;i++){ const [x,y]=de[i],[u,v]=a[i]; A.push([x,y,1,0,0,0,-u*x,-u*y]); b.push(u); A.push([0,0,0,x,y,1,-v*x,-v*y]); b.push(v); }
  const h=resolver(A,b); return [...h,1];
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function enderezar(src,p){
  let W=(dist(p[0],p[1])+dist(p[3],p[2]))/2, H=(dist(p[0],p[3])+dist(p[1],p[2]))/2;
  const MAX=2000, k=Math.min(1,MAX/Math.max(W,H)); W=Math.max(10,Math.round(W*k)); H=Math.max(10,Math.round(H*k));
  const Hm=homografia([[0,0],[W,0],[W,H],[0,H]],p);
  const sd=src.getContext('2d').getImageData(0,0,src.width,src.height), S=sd.data, sw=src.width, sh=src.height;
  const out=document.createElement('canvas'); out.width=W; out.height=H; const oc=out.getContext('2d'); const od=oc.createImageData(W,H), O=od.data;
  for(let y=0;y<H;y++){ for(let x=0;x<W;x++){
    const X=x+.5, Y=y+.5, z=Hm[6]*X+Hm[7]*Y+1, u=(Hm[0]*X+Hm[1]*Y+Hm[2])/z-.5, v=(Hm[3]*X+Hm[4]*Y+Hm[5])/z-.5;
    const o=(y*W+x)*4;
    if(u<0||v<0||u>sw-1||v>sh-1){ O[o]=O[o+1]=O[o+2]=255; O[o+3]=255; continue; }
    const x0=u|0, y0=v|0, x1=Math.min(x0+1,sw-1), y1=Math.min(y0+1,sh-1), fx=u-x0, fy=v-y0;
    const i00=(y0*sw+x0)*4, i10=(y0*sw+x1)*4, i01=(y1*sw+x0)*4, i11=(y1*sw+x1)*4;
    for(let c=0;c<3;c++) O[o+c]=(S[i00+c]*(1-fx)+S[i10+c]*fx)*(1-fy)+(S[i01+c]*(1-fx)+S[i11+c]*fx)*fy;
    O[o+3]=255;
  } }
  oc.putImageData(od,0,0); return out;
}

/* ---------- diálogo para ajustar esquinas ---------- */
let dlg=null;
function crearDialogo(){
  dlg=document.createElement('dialog'); dlg.id='dlgRec'; dlg.className='full rec';
  dlg.innerHTML='<div class="dlghead"><h3>Recortar ticket</h3><button type="button" class="cerrar" data-a="no" aria-label="Cancelar">×</button></div>'+
    '<p class="note" id="recNota" style="margin:0 0 8px">Arrastrá las esquinas hasta las puntas del ticket.</p>'+
    '<div class="recbox"><canvas id="recCv"></canvas></div>'+
    '<div class="btns" style="margin-top:10px"><button class="btn pri" type="button" data-a="si">Recortar y enderezar</button>'+
    '<div class="g2"><button class="btn ghost" type="button" data-a="todo">Usar foto entera</button><button class="btn ghost" type="button" data-a="no">Cancelar</button></div></div>';
  document.body.appendChild(dlg);
}
function abrir(blob){
  return new Promise(async (fin, mal)=>{
    let src; try{ src=await cargarImagen(blob); }catch(e){ mal(e); return; }
    if(!dlg) crearDialogo();
    const det=detectar(src); let pts=det.pts.map(a=>a.slice());
    dlg.querySelector('#recNota').textContent = det.ok ? 'Detecté el ticket. Si alguna esquina no quedó en la punta, arrastrala.' : 'No pude detectar el ticket: arrastrá las 4 esquinas hasta sus puntas.';
    if(!det.ok){ const mx=src.width*.08, my=src.height*.08; pts=[[mx,my],[src.width-mx,my],[src.width-mx,src.height-my],[mx,src.height-my]]; }
    const cv=dlg.querySelector('#recCv'), box=dlg.querySelector('.recbox');
    dlg.showModal();
    let esc=1, act=-1, ofs=[0,0];
    const prev=document.createElement('canvas');
    function medir(){
      const bw=box.clientWidth||320, bh=Math.max(240, (window.innerHeight||700)-210);
      esc=Math.min(bw/src.width, bh/src.height);
      const dpr=window.devicePixelRatio||1;
      cv.style.width=Math.round(src.width*esc)+'px'; cv.style.height=Math.round(src.height*esc)+'px';
      cv.width=Math.round(src.width*esc*dpr); cv.height=Math.round(src.height*esc*dpr);
      prev.width=cv.width; prev.height=cv.height; prev.getContext('2d').drawImage(src,0,0,prev.width,prev.height);
      dibujar();
    }
    function dibujar(){
      const c=cv.getContext('2d'), k=cv.width/src.width, dpr=window.devicePixelRatio||1;
      c.drawImage(prev,0,0);
      c.save(); c.fillStyle='rgba(0,0,0,.5)'; c.beginPath(); c.rect(0,0,cv.width,cv.height);
      c.moveTo(pts[0][0]*k,pts[0][1]*k); for(const i of [3,2,1]) c.lineTo(pts[i][0]*k,pts[i][1]*k); c.closePath(); c.fill('evenodd');
      c.strokeStyle='#7fc3f2'; c.lineWidth=2.5*dpr; c.beginPath(); pts.forEach((p,i)=>i?c.lineTo(p[0]*k,p[1]*k):c.moveTo(p[0]*k,p[1]*k)); c.closePath(); c.stroke();
      pts.forEach((p,i)=>{ c.beginPath(); c.arc(p[0]*k,p[1]*k,(i===act?15:12)*dpr,0,7); c.fillStyle=i===act?'rgba(127,195,242,.55)':'rgba(127,195,242,.3)'; c.fill(); c.lineWidth=2.5*dpr; c.strokeStyle='#fff'; c.stroke(); });
      c.restore();
    }
    const aImg=e=>{ const r=cv.getBoundingClientRect(); return [(e.clientX-r.left)/esc, (e.clientY-r.top)/esc]; };
    const down=e=>{ const q=aImg(e); let mi=-1, md=Infinity; pts.forEach((p,i)=>{ const d=dist(p,q)*esc; if(d<md){ md=d; mi=i; } });
      if(md>44) return; act=mi; ofs=[pts[mi][0]-q[0], pts[mi][1]-q[1]]; cv.setPointerCapture(e.pointerId); e.preventDefault(); dibujar(); };
    const move=e=>{ if(act<0) return; const q=aImg(e); pts[act]=[Math.max(0,Math.min(src.width,q[0]+ofs[0])), Math.max(0,Math.min(src.height,q[1]+ofs[1]))]; dibujar(); e.preventDefault(); };
    const up=()=>{ if(act<0) return; act=-1; dibujar(); };
    cv.addEventListener('pointerdown',down); cv.addEventListener('pointermove',move); cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
    addEventListener('resize',medir);
    const terminar=v=>{ cv.removeEventListener('pointerdown',down); cv.removeEventListener('pointermove',move); cv.removeEventListener('pointerup',up); cv.removeEventListener('pointercancel',up);
      removeEventListener('resize',medir); dlg.removeEventListener('click',clic); dlg.removeEventListener('cancel',canc); dlg.close(); fin(v); };
    const clic=e=>{ const b=e.target.closest('[data-a]'); if(!b) return; const a=b.dataset.a;
      if(a==='no') terminar(null);
      else if(a==='todo') terminar(src);
      else { b.disabled=true; b.textContent='Enderezando…'; setTimeout(()=>{ let out; try{ out=enderezar(src,ordenar(pts)); }catch(err){ out=src; } b.disabled=false; b.textContent='Recortar y enderezar'; terminar(out); },30); } };
    const canc=e=>{ e.preventDefault(); terminar(null); };
    dlg.addEventListener('click',clic); dlg.addEventListener('cancel',canc);
    requestAnimationFrame(medir);
  });
}
window.Recorte={abrir, detectar, enderezar, cargarImagen};
})();
