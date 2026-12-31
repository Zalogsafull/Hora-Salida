/* Hora Salida · Rendición de nafta (chip de 600 L)
   Cargas con foto del ticket (se lee con OCR), contratos de la rentadora (PDF, se leen matrícula y fechas),
   saldo de litros, PDF de rendición (Control de rendimiento + contrato + tickets) y cierre de rendición.
   Todo se guarda en el mismo archivo de Drive que Mis viáticos (carpeta "Hora Salida"). */
(function(){
'use strict';
const H = window.HS; if(!H){ console.error('HS no disponible'); return; }
const LITROS_CHIP = 600, AVISO_LITROS = 100;
const $ = id => document.getElementById(id);

/* ---------------- datos ---------------- */
function N(){ const d=H.R.datos; if(!d.nafta) d.nafta={per:{},car:{},con:{},del:{}}; const n=d.nafta; n.per=n.per||{}; n.car=n.car||{}; n.con=n.con||{}; n.del=n.del||{}; return n; }
const lista = o => Object.values(o||{});
const normMat = m => String(m||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const fmtMat = m => { const x=normMat(m); const r=/^([A-Z]{3})(\d{3,4})$/.exec(x); return r ? r[1]+'-'+r[2] : String(m||'').toUpperCase().trim(); };
const num = (v,d=3) => { const n=Number(v); return isFinite(n) ? n.toLocaleString('es-UY',{maximumFractionDigits:d}) : ''; };
const r3 = v => Math.round((+v||0)*1000)/1000;
function hoyISO(){ return H.isoHoy(); }
function addDias(f,n){ const d=new Date(f+'T12:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }
function periodoAbierto(){ return lista(N().per).filter(p=>!p.cerrado).sort((a,b)=>(b.ini||'').localeCompare(a.ini||''))[0] || null; }
function asegurarPeriodo(fecha){
  let p=periodoAbierto(); if(p) return p;
  p={id:H.uid(), ini:fecha||hoyISO(), saldoIni:LITROS_CHIP, cerrado:false, t:Date.now()};
  N().per[p.id]=p; return p;
}
function ordenCargas(a,b){
  const f=(a.fecha||'').localeCompare(b.fecha||''); if(f) return f;
  if(a.km && b.km && normMat(a.mat)===normMat(b.mat)) return (+a.km)-(+b.km);
  if(a.hora && b.hora && a.hora!==b.hora) return a.hora.localeCompare(b.hora);
  return (a.ord||0)-(b.ord||0) || (a.t||0)-(b.t||0);
}
function cargasDe(pid){ return lista(N().car).filter(c=>c.per===pid).sort(ordenCargas); }
function conSaldo(p){ let s=+p.saldoIni||LITROS_CHIP; return cargasDe(p.id).map(c=>{ s=r3(s-(+c.litros||0)); return {...c, saldo:s}; }); }
function contratoDe(c){
  const m=normMat(c.mat); if(!m) return null;
  return lista(N().con).find(k=>normMat(k.mat)===m && k.desde && c.fecha>=addDias(k.desde,-1) && c.fecha<=addDias(k.hasta||k.desde,1)) || null;
}
function guardar(){ H.cambio(); pintar(); }

/* ---------------- pantalla ---------------- */
let verPeriodo=null; // id de rendición anterior que se está mirando (null = la actual)
function pintar(){
  const on=H.conectado();
  $('nfOff').classList.toggle('hide',on); $('nfOn').classList.toggle('hide',!on);
  if(!on) return;
  const abierta=periodoAbierto();
  const p = verPeriodo ? N().per[verPeriodo] : abierta;
  const filas = p ? conSaldo(p) : [];
  const saldo = filas.length ? filas[filas.length-1].saldo : (p ? +p.saldoIni : LITROS_CHIP);
  if(document.activeElement!==$('nfChofer')) $('nfChofer').value=H.R.datos.nombre||'';
  $('nfTitulo').textContent = verPeriodo ? 'Rendición del '+H.fDMY(p.ini)+' al '+H.fDMY(p.fCierre||'') : 'Rendición actual';
  $('nfVolver').classList.toggle('hide',!verPeriodo);
  $('nfSaldo').textContent = num(saldo)+' L';
  const pct=Math.max(0,Math.min(100, saldo/(+((p||{}).saldoIni)||LITROS_CHIP)*100));
  $('nfBar').style.width=pct+'%'; $('nfBar').className = saldo<AVISO_LITROS ? 'bajo' : '';
  const lit=filas.reduce((s,c)=>s+(+c.litros||0),0), pes=filas.reduce((s,c)=>s+(+c.monto||0),0);
  $('nfPer').textContent = p ? ('Desde '+H.fDMY(p.ini)+' · '+filas.length+' carga(s) · '+num(lit)+' L · $'+num(pes,2)) : 'Todavía no hay cargas.';
  $('nfAviso').classList.toggle('hide', !(!verPeriodo && filas.length && saldo<AVISO_LITROS));
  $('nfNueva').classList.toggle('hide', !!verPeriodo);
  $('nfCerrar').classList.toggle('hide', !!verPeriodo || !filas.length);
  $('nfBorrarPer').classList.toggle('hide', !verPeriodo);
  // cargas
  $('nfLista').innerHTML = filas.length ? filas.slice().reverse().map(c=>{
    const k=contratoDe(c), falta=[]; if(!c.foto) falta.push('ticket'); if(!k) falta.push('contrato'); if(!c.km) falta.push('km'); if(!c.mat) falta.push('matrícula');
    return '<div class="vit nfit'+(falta.length?' rev':'')+'" data-id="'+H.esc(c.id)+'"><div class="t1">'+(falta.length?'<span class="est mal">!</span>':'<span class="est ok">✓</span>')+
      H.esc(H.fDMY(c.fecha))+' · '+H.esc(fmtMat(c.mat)||'—')+' · '+H.esc(c.loc||'')+'</div>'+
      '<div class="t2">'+num(c.litros)+' L · $'+num(c.monto,2)+(c.km?' · '+num(c.km,0)+' km':'')+' · saldo '+num(c.saldo)+' L</div>'+
      (falta.length?'<ul class="probs"><li>Falta: '+falta.join(', ')+'</li></ul>':'')+'</div>';
  }).join('') : '<p class="note" style="margin:0">Sin cargas. Tocá <b>Nueva carga</b> cuando cargues combustible.</p>';
  // contratos usados en esta rendición + sin asignar
  const usados=new Set(filas.map(c=>contratoDe(c)).filter(Boolean).map(k=>k.id));
  const mats=[...new Set(filas.map(c=>normMat(c.mat)).filter(Boolean))];
  const sinCon=mats.filter(m=>filas.some(c=>normMat(c.mat)===m && !contratoDe(c)));
  const cons=lista(N().con).filter(k=>usados.has(k.id) || (!verPeriodo && !lista(N().car).some(c=>contratoDe(c)&&contratoDe(c).id===k.id))).sort((a,b)=>(b.desde||'').localeCompare(a.desde||''));
  $('nfContratos').innerHTML = (cons.map(k=>'<div class="vit nfcon" data-id="'+H.esc(k.id)+'"><div class="t1"><span class="est ok">✓</span>'+H.esc(fmtMat(k.mat)||'Sin matrícula')+(k.nro?' · contrato '+H.esc(k.nro):'')+'</div><div class="t2">'+H.esc(H.fDMY(k.desde))+' al '+H.esc(H.fDMY(k.hasta||''))+' · '+H.esc((k.archivo||{}).nombre||'')+'</div></div>').join('')
    + (sinCon.length?'<p class="hint bad" style="margin:6px 0 0">Falta el contrato de: '+sinCon.map(fmtMat).join(', ')+'</p>':'')) || '<p class="note" style="margin:0">Subí el PDF del contrato de la rentadora. La app lee la matrícula y las fechas y lo une con las cargas.</p>';
  $('nfConBox').classList.toggle('hide', !!verPeriodo);
  // anteriores
  const pas=lista(N().per).filter(x=>x.cerrado).sort((a,b)=>(b.fCierre||b.ini||'').localeCompare(a.fCierre||a.ini||''));
  $('nfPasadas').innerHTML = pas.length ? pas.map(x=>{ const fs=conSaldo(x); return '<div class="vit nfpas" data-id="'+H.esc(x.id)+'"><div class="t1">'+H.esc(H.fDMY(x.ini))+' al '+H.esc(H.fDMY(x.fCierre||''))+'</div><div class="t2">'+fs.length+' carga(s) · '+num(fs.reduce((s,c)=>s+(+c.litros||0),0))+' L</div></div>'; }).join('') : '<p class="note" style="margin:0">Todavía no hay rendiciones cerradas.</p>';
}

/* ---------------- lectura de ticket (OCR) ---------------- */
const aNum = s => { if(s==null) return null; let x=String(s).replace(/\s/g,''); if(/,\d+$/.test(x)) x=x.replace(/\./g,'').replace(',','.'); return isFinite(+x)?+x:null; };
function leerTicket(texto){
  const t=texto.replace(/\r/g,''), out={};
  let m=/(\d{1,2}):(\d{2})\s+(\d{2})[.\-\/ ](\d{2})[.\-\/ ]\s?(20\d{2})/.exec(t) || /(\d{2})[.\-\/](\d{2})[.\-\/](20\d{2})/.exec(t);
  if(m){ if(m.length>=6){ out.hora=m[1].padStart(2,'0')+':'+m[2]; out.fecha=m[5]+'-'+m[4]+'-'+m[3]; } else out.fecha=m[3]+'-'+m[2]+'-'+m[1]; }
  m=/T?ICKET[^0-9\n]*(\d{6,})/i.exec(t); if(m) out.fac=m[1];
  m=/ANTIDAD[^0-9\n]*(\d+\s?[,.]\s?\d+)/i.exec(t); let lit=m?aNum(m[1]):null;
  m=/PRE[^0-9\n]{0,8}UNI[^0-9\n]*(\d+\s?[,.]\s?\d+)/i.exec(t); const pre=m?aNum(m[1]):null;
  m=/MONTO[^0-9\n]*(\d+\s?[,.]\s?\d{2})/i.exec(t); const mon=m?aNum(m[1]):null;
  if(mon!=null) out.monto=mon;
  if(pre>=30 && pre<=200 && mon){ const calc=r3(mon/pre); if(lit==null || Math.abs(lit*pre-mon)>2) lit=calc; }
  if(lit!=null && (lit<=0 || lit>90)) lit=null;
  if(out.monto!=null && (out.monto<=0 || out.monto>20000)) delete out.monto;
  if(lit!=null) out.litros=lit;
  // localidad: la línea antes de "FECHA" (nombre de la estación en la línea anterior)
  const ls=t.split('\n').map(x=>x.trim()).filter(Boolean); const i=ls.findIndex(x=>/^F.?ECHA|FRCHA/i.test(x));
  if(i>0){ let l=ls[i-1].split(/\s+-\s+/)[0].replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñü .]/g,'').replace(/\.$/,'').trim(); if(l.length>=3) out.locTicket=l; }
  return out;
}
function dist(a,b){ a=a.toLowerCase(); b=b.toLowerCase(); const d=Array.from({length:a.length+1},(_,i)=>[i]); for(let j=1;j<=b.length;j++) d[0][j]=j; for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1)); return d[a.length][b.length]; }
const titulo = s => s.toLowerCase().replace(/(^|\s)\S/g, x=>x.toUpperCase());
function mejorLocalidad(txt){
  if(!txt) return '';
  const nombres=[...new Set([...(typeof locs!=='undefined'?locs:[]).map(l=>H.corto(l.localidad)), ...lista(N().car).map(c=>c.loc).filter(Boolean)])];
  const n=H.norm(txt); let best=null, bd=99;
  for(const x of nombres){ const d=dist(H.norm(x),n); if(d<bd){ bd=d; best=x; } }
  return (best && bd<=Math.max(1,Math.floor(n.length/5))) ? best : titulo(txt);
}

/* ---------------- editor de carga ---------------- */
let ed=null;
function chipsMat(){
  const ms=[...new Set(lista(N().car).sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||'')).map(c=>fmtMat(c.mat)).filter(Boolean))].slice(0,4);
  $('cgMats').innerHTML=ms.map(m=>'<button type="button" class="gps" data-m="'+H.esc(m)+'">'+H.esc(m)+'</button>').join('');
}
function abrirCarga(c){
  const nuevo=!c;
  const ultima=lista(N().car).sort((a,b)=>((b.fecha||'')+(b.hora||'')).localeCompare((a.fecha||'')+(a.hora||'')))[0];
  ed=JSON.parse(JSON.stringify(c||{id:H.uid(), fecha:hoyISO(), hora:'', mat: ultima?fmtMat(ultima.mat):'', km:'', litros:'', monto:'', loc:'', fac:'', foto:null}));
  ed._nuevo=nuevo; ed._subida=null; ed._fechaIni=ed.fecha;
  $('cgTitulo').textContent = nuevo?'Nueva carga':'Editar carga';
  for(const k of ['fecha','hora','mat','km','litros','monto','loc','fac']) $('cg_'+k).value = ed[k]==null?'':ed[k];
  $('cgDel').classList.toggle('hide',nuevo); $('cgErr').textContent=''; $('cgOcr').textContent='';
  chipsMat(); pintarFoto(); calcSaldoCarga();
  $('dlgCarga').showModal();
  if(nuevo && !ed.loc) ubicar();
}
function ubicar(){
  if(!navigator.geolocation || typeof locs==='undefined') return;
  navigator.geolocation.getCurrentPosition(pos=>{
    let best=null, bd=1e9; for(const l of locs){ const c=(typeof coordsOf==='function')?coordsOf(l):null; if(!c) continue; const dx=(c[0]-pos.coords.latitude)*111, dy=(c[1]-pos.coords.longitude)*92; const d=Math.hypot(dx,dy); if(d<bd){ bd=d; best=l; } }
    if(best && bd<=30 && !$('cg_loc').value){ $('cg_loc').value=H.corto(best.localidad); }
  }, ()=>{}, {timeout:10000, maximumAge:300000});
}
async function pintarFoto(){
  const box=$('cgFoto'), f=ed._subida||ed.foto;
  $('cgDrop').classList.toggle('hide',!!f); box.classList.toggle('hide',!f);
  if(!f){ box.innerHTML=''; return; }
  box.innerHTML='<div class="adj"><div class="th" id="cgTh">…</div><div class="nm">'+H.esc(f.nombre||'ticket')+'</div><button type="button" class="gps" id="cgRec" style="margin-left:auto">✂ Recortar</button><button type="button" class="x" id="cgFotoX" aria-label="Quitar">×</button></div>';
  $('cgRec').onclick=async()=>{ try{ const b=f._blob || await H.bajar(f.drive); fotoElegida(new File([b],'ticket.jpg',{type:b.type||'image/jpeg'})); }catch(e){ H.toast('No se pudo abrir la foto'); } };
  $('cgFotoX').onclick=()=>{ if(ed._subida){ H.borrarDrive(ed._subida.drive); ed._subida=null; } else { ed._quitarFoto=ed.foto; ed.foto=null; } pintarFoto(); };
  try{ const b=f._blob || await H.bajar(f.drive); const el=$('cgTh'); if(el){ el.style.backgroundImage='url('+URL.createObjectURL(b)+')'; el.textContent=''; } }catch(e){}
}
function leerCarga(){ for(const k of ['fecha','hora','mat','km','litros','monto','loc','fac']) ed[k]=$('cg_'+k).value.trim(); }
function calcSaldoCarga(){
  leerCarga();
  const p=periodoAbierto(); const yo={fecha:ed.fecha, hora:ed.hora, km:+String(ed.km||'').replace(/\D/g,'')||'', mat:ed.mat, ord:1e9, t:Date.now()};
  const prev = p ? conSaldo(p).filter(c=>c.id!==ed.id && ordenCargas(c,yo)<0) : [];
  const ini = p ? +p.saldoIni : LITROS_CHIP, antes = prev.length ? prev[prev.length-1].saldo : ini;
  const l=aNum(ed.litros);
  $('cgSaldo').textContent = l!=null ? 'Saldo después de esta carga: '+num(r3(antes-l))+' L' : 'Saldo antes de esta carga: '+num(antes)+' L';
}
['fecha','hora','litros'].forEach(k=>$('cg_'+k).addEventListener('input',calcSaldoCarga));
$('cgMats').addEventListener('click',e=>{ const b=e.target.closest('[data-m]'); if(b) $('cg_mat').value=b.dataset.m; });
async function fotoElegida(file){
  if(!file) return;
  let cv=null;
  try{ cv = window.Recorte ? await Recorte.abrir(file) : null; if(window.Recorte && !cv) return; }catch(e){ cv=null; }
  $('cgOcr').textContent='Subiendo y leyendo el ticket…';
  try{
    const jpg=await H.aJpeg(cv||file, 2000, 0.85);
    // leer el ticket
    leerCarga();
    try{
      const w=await H.ocrWorker(); const {data}=await w.recognize(jpg); const d=leerTicket(data.text||'');
      // solo completa lo que está vacío; si ya hay un dato distinto, lo avisa pero no lo cambia
      const puestos=[], distintos=[];
      const poner=(k,v,et,fmt)=>{ if(v==null||v==='') return; const el=$('cg_'+k); const act = (k==='fecha' && ed._nuevo && el.value===ed._fechaIni) ? '' : el.value.trim();
        if(!act){ el.value=v; puestos.push(et); }
        else { const a=aNum(act), n=typeof v==='number'?v:null; const igual = n!=null&&a!=null ? Math.abs(a-n)<0.01 : H.norm(act)===H.norm(String(v)); if(!igual) distintos.push(et+' '+(fmt?fmt(v):v)); } };
      poner('fecha',d.fecha,'fecha',H.fDMY); poner('hora',d.hora,'hora');
      poner('litros',d.litros,'litros',v=>num(v)); poner('monto',d.monto,'monto',v=>'$'+num(v,2));
      poner('fac',d.fac,'n° de ticket'); if(d.locTicket) poner('loc',mejorLocalidad(d.locTicket),'localidad');
      $('cgOcr').textContent = (puestos.length ? 'Leído del ticket: '+puestos.join(', ')+'. Revisalo y completá km y matrícula.' : (distintos.length?'':'No se pudieron leer datos nuevos del ticket.'))
        + (distintos.length ? ' Dejé tus datos; el ticket parece decir: '+distintos.join(', ')+' (verificá).' : '');
    }catch(e){ $('cgOcr').textContent='No se pudo leer el ticket: completá los datos a mano.'; }
    calcSaldoCarga();
    // guardar la foto en Drive
    await H.asegurarToken();
    const fecha=$('cg_fecha').value||hoyISO(); const base=fecha.slice(8,10)+'-'+fecha.slice(5,7)+'-'+fecha.slice(0,4);
    const ya=lista(N().car).filter(c=>c.id!==ed.id && c.fecha===fecha && c.foto).length;
    const nombre=base+(ya?'-'+(ya+1):'')+'.jpg';
    const drive=await H.subir(jpg, nombre, 'image/jpeg'); await H.blobPut(drive,jpg);
    if(ed._subida) H.borrarDrive(ed._subida.drive);
    else if(ed.foto){ ed._quitarFoto=ed.foto; ed.foto=null; }
    ed._subida={drive, nombre, mime:'image/jpeg', _blob:jpg};
    pintarFoto();
  }catch(e){ $('cgOcr').textContent='No se pudo subir la foto'+(e&&e.code==='token'?': renová el permiso de Google.':'.'); }
}
$('cgFotoCam').addEventListener('change',e=>{ const f=e.target.files[0]; e.target.value=''; fotoElegida(f); });
$('cgFotoArch').addEventListener('change',e=>{ const f=e.target.files[0]; e.target.value=''; fotoElegida(f); });
$('cgCerrar').addEventListener('click',()=>$('cgCancel').click());
$('cgCancel').addEventListener('click',()=>{ if(ed && ed._subida) H.borrarDrive(ed._subida.drive); $('dlgCarga').close(); });
$('cgForm').addEventListener('submit',e=>{
  e.preventDefault(); leerCarga();
  const l=aNum(ed.litros), m=aNum(ed.monto);
  if(!ed.fecha || l==null || l<=0){ $('cgErr').textContent='Completá al menos la fecha y los litros.'; return; }
  const p = N().car[ed.id] ? N().per[N().car[ed.id].per] || asegurarPeriodo(ed.fecha) : asegurarPeriodo(ed.fecha);
  if(ed._quitarFoto) H.borrarDrive(ed._quitarFoto.drive);
  const foto = ed._subida ? (({_blob,...x})=>x)(ed._subida) : ed.foto;
  N().car[ed.id]={...(N().car[ed.id]||{}), id:ed.id, per:p.id, fecha:ed.fecha, hora:ed.hora, mat:fmtMat(ed.mat), km:ed.km?+String(ed.km).replace(/\D/g,''):'', litros:l, monto:m==null?'':m, loc:ed.loc, fac:ed.fac, foto, t:Date.now()};
  if(ed.fecha<p.ini && !p.cerrado){ p.ini=ed.fecha; p.t=Date.now(); }
  $('dlgCarga').close(); guardar(); H.toast('Carga guardada');
});
$('cgDel').addEventListener('click',()=>{
  const b=$('cgDel'); if(b.dataset.c!=='1'){ b.dataset.c='1'; b.textContent='Tocá de nuevo para eliminar'; setTimeout(()=>{ b.dataset.c=''; b.textContent='Eliminar carga'; },3000); return; }
  const c=N().car[ed.id]; if(c && c.foto) H.borrarDrive(c.foto.drive); if(ed._subida) H.borrarDrive(ed._subida.drive);
  delete N().car[ed.id]; N().del[ed.id]=Date.now(); $('dlgCarga').close(); guardar(); H.toast('Carga eliminada');
});

/* ---------------- contratos ---------------- */
async function leerContrato(file){
  const lib=await H.pdfjs(); const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const pg=await doc.getPage(1); const tc=await pg.getTextContent();
  const toks=tc.items.map(i=>i.str.trim()).filter(Boolean), t=toks.join(' ');
  const out={};
  let m=/Contrato:?\s*(\d{4,})/i.exec(t); if(m) out.nro=m[1]; else { const x=toks.find(s=>/^\d{5,7}$/.test(s)); if(x) out.nro=x; }
  m=/Matr[ií]cula:?\s*([A-Z]{3}\s?-?\s?\d{3,4})\b/i.exec(t); if(m) out.mat=fmtMat(m[1]); else { const x=toks.find(s=>/^[A-Z]{3}\s?-?\s?\d{4}$/.test(s)); if(x) out.mat=fmtMat(x); }
  const fs=[...t.matchAll(/(\d{2})\/(\d{2})\/(20\d{2})\s+\d{1,2}:\d{2}/g)].map(x=>x[3]+'-'+x[2]+'-'+x[1]);
  if(fs[0]) out.desde=fs[0]; if(fs[1]) out.hasta=fs[1];
  if(!out.desde){ const n=[...String(file.name||'').matchAll(/(\d{2})-(\d{2})-(20\d{2})/g)].map(x=>x[3]+'-'+x[2]+'-'+x[1]); if(n[0]){ out.desde=n[0]; out.hasta=n[1]||n[0]; } }
  if(out.hasta && out.desde && out.hasta<out.desde) [out.desde,out.hasta]=[out.hasta,out.desde];
  return out;
}
let edCon=null;
function abrirContrato(k){
  edCon=JSON.parse(JSON.stringify(k));
  $('ctMat').value=fmtMat(k.mat||''); $('ctDesde').value=k.desde||''; $('ctHasta').value=k.hasta||''; $('ctNro').value=k.nro||'';
  $('ctArch').textContent=(k.archivo||{}).nombre||''; $('ctErr').textContent='';
  $('dlgCon').showModal();
}
$('nfConIn').addEventListener('change', async e=>{
  const f=e.target.files[0]; e.target.value=''; if(!f) return;
  if(f.type!=='application/pdf'){ H.toast('El contrato tiene que ser un PDF'); return; }
  H.toast('Leyendo el contrato…');
  let d={}; try{ d=await leerContrato(f); }catch(err){}
  try{
    await H.asegurarToken();
    const nombre = d.desde ? (H.fDMY(d.desde).replace(/\//g,'-')+' al '+H.fDMY(d.hasta||d.desde).replace(/\//g,'-')+'.pdf') : (f.name||'contrato.pdf');
    const drive=await H.subir(f, nombre, 'application/pdf'); await H.blobPut(drive,f);
    const k={id:H.uid(), mat:d.mat||'', desde:d.desde||'', hasta:d.hasta||'', nro:d.nro||'', archivo:{drive, nombre, mime:'application/pdf'}, t:Date.now()};
    N().con[k.id]=k; guardar();
    if(!k.mat || !k.desde){ H.toast('No se pudieron leer todos los datos: completalos'); abrirContrato(k); }
    else { const n=lista(N().car).filter(c=>{ const x=contratoDe(c); return x&&x.id===k.id; }).length; H.toast('Contrato '+fmtMat(k.mat)+' · '+H.fDMY(k.desde)+' al '+H.fDMY(k.hasta)+(n?' · '+n+' carga(s)':'')); }
  }catch(err){ H.toast('No se pudo subir el contrato'+(err&&err.code==='token'?': renová el permiso de Google':'')); }
});
$('ctGuardar').addEventListener('click',()=>{
  const k=N().con[edCon.id]; if(!k) return $('dlgCon').close();
  Object.assign(k,{mat:fmtMat($('ctMat').value), desde:$('ctDesde').value, hasta:$('ctHasta').value||$('ctDesde').value, nro:$('ctNro').value.trim(), t:Date.now()});
  if(!k.mat||!k.desde){ $('ctErr').textContent='Completá matrícula y fecha de salida.'; return; }
  $('dlgCon').close(); guardar();
});
$('ctCancel').addEventListener('click',()=>$('dlgCon').close());
$('ctDel').addEventListener('click',()=>{
  const b=$('ctDel'); if(b.dataset.c!=='1'){ b.dataset.c='1'; b.textContent='Tocá de nuevo para eliminar'; setTimeout(()=>{ b.dataset.c=''; b.textContent='Eliminar contrato'; },3000); return; }
  const k=N().con[edCon.id]; if(k && k.archivo) H.borrarDrive(k.archivo.drive);
  delete N().con[edCon.id]; N().del[edCon.id]=Date.now(); $('dlgCon').close(); guardar();
});
$('ctVer').addEventListener('click', async ()=>{
  const k=N().con[edCon.id]; if(!k||!k.archivo) return;
  try{ const b=await H.bajar(k.archivo.drive); H.verPDF({nombre:k.archivo.nombre, bytes:new Uint8Array(await b.arrayBuffer())}); }catch(e){ H.toast('No se pudo abrir el contrato'); }
});

/* ---------------- PDF de rendición ---------------- */
const fechaCorta = f => f ? (+f.slice(8,10))+'/'+(+f.slice(5,7))+'/'+f.slice(0,4) : '';
const coma = (v,d) => { if(v===''||v==null||!isFinite(+v)) return ''; return (+v).toLocaleString('es-UY',{maximumFractionDigits:d, useGrouping:false}); };
async function pdfRendicion(p){
  const L=await H.pdflib(), {PDFDocument, StandardFonts, rgb}=L;
  const pdf=await PDFDocument.create();
  const F={r:await pdf.embedFont(StandardFonts.Helvetica), b:await pdf.embedFont(StandardFonts.HelveticaBold)};
  const txt=s=>String(s==null?'':s).replace(/[^\x20-\x7E\u00A0-\u00FF]/g,'');
  const filas=conSaldo(p), negro=rgb(0,0,0);
  const anios=[...new Set(filas.map(c=>(c.fecha||'').slice(0,4)).filter(Boolean))].sort();
  const anio = anios.length>1 ? anios[0]+'-'+anios[anios.length-1] : (anios[0]||String(new Date().getFullYear()));
  const nombre=(H.R.datos.nombre||'').toUpperCase();
  /* 1) Control de rendimiento (A4 apaisado) */
  const W=841.89, Hh=595.28, POR=25;
  const xs=[60,114,168,222,275,440,493,663,717];
  for(let ini=0; ini===0 || ini<filas.length; ini+=POR){
    const pg=pdf.addPage([W,Hh]); const Y=y=>Hh-y;
    const t=(s,x,y,sz,f,al)=>{ s=txt(s); const w=(f||F.r).widthOfTextAtSize(s,sz); pg.drawText(s,{x: al==='r'?x-w : al==='c'?x-w/2 : x, y:Y(y), size:sz, font:f||F.r, color:negro}); };
    t('GERENCIA DE TRANSPORTE',370,62,8); t('UNIDAD DE CONTROL E INSPECCIONES',493,76,8); t('CONTROL DE RENDIMIENTO',168,100,8);
    pg.drawRectangle({x:xs[0],y:Y(130),width:xs[8]-xs[0],height:14,borderColor:negro,borderWidth:1.2});
    t('Año  '+anio+'  CHOFER '+nombre,(xs[0]+xs[8])/2,126,8,F.r,'c');
    const cab=['FECHA','VEHICULO','$U','LITROS','LOCALIDAD','N° FACTURA','KILOMETRAJE','SALDO LTS.'];
    const y0=143, rh=12.5;
    pg.drawRectangle({x:xs[0],y:Y(y0+rh),width:xs[8]-xs[0],height:rh,borderColor:negro,borderWidth:1});
    cab.forEach((c,i)=>t(c,xs[i]+2,y0+rh-3.5,7));
    const tabla=filas.slice(ini,ini+POR);
    for(let r=0;r<POR;r++){
      const yy=y0+rh*(r+1);
      pg.drawLine({start:{x:xs[0],y:Y(yy+rh)},end:{x:xs[8],y:Y(yy+rh)},thickness:0.5,color:negro});
      const c=tabla[r]; if(!c) continue;
      const by=yy+rh-3.5;
      t(fechaCorta(c.fecha),xs[1]-2,by,7,F.r,'r'); t(fmtMat(c.mat),xs[1]+2,by,7);
      t(coma(c.monto,2),xs[3]-2,by,7,F.r,'r'); t(coma(c.litros,3),xs[4]-2,by,7,F.r,'r');
      t(c.loc||'',xs[4]+2,by,7); t(c.fac||'',xs[6]-2,by,7,F.r,'r'); t(c.km?String(c.km):'',xs[7]-2,by,7,F.r,'r'); t(coma(c.saldo,3),xs[8]-2,by,7,F.r,'r');
    }
    const yb=y0+rh*(POR+1);
    pg.drawRectangle({x:xs[0],y:Y(yb),width:xs[8]-xs[0],height:yb-y0,borderColor:negro,borderWidth:1});
    for(let i=1;i<8;i++) pg.drawLine({start:{x:xs[i],y:Y(y0)},end:{x:xs[i],y:Y(yb)},thickness:0.6,color:negro});
    t('Form. 453 - 2000 - 11/2004',xs[0],yb+10,7); t('Calculó',475,yb+24,7); t('Controló',525,yb+24,7);
    t('Rendimiento',235,yb+38,7); t('KM/LT',235,yb+52,7);
    if(filas.length<=POR) break;
  }
  /* 2) por alquiler: primera hoja del contrato + tickets (4 por hoja) */
  const grupos=[]; for(const c of filas){ const k=contratoDe(c); const key=k?k.id:'sin:'+normMat(c.mat); let g=grupos.find(x=>x.key===key); if(!g){ g={key,k,cargas:[]}; grupos.push(g); } g.cargas.push(c); }
  for(const g of grupos){
    if(g.k && g.k.archivo){
      try{ const b=await H.bajar(g.k.archivo.drive); const src=await PDFDocument.load(new Uint8Array(await b.arrayBuffer()),{ignoreEncryption:true});
        const [ep]=await pdf.embedPages([src.getPages()[0]]); const pw=595.28, ph=841.89; const k=Math.min(pw/ep.width, ph/ep.height);
        const pg=pdf.addPage([pw,ph]); pg.drawPage(ep,{x:(pw-ep.width*k)/2, y:ph-ep.height*k, width:ep.width*k, height:ep.height*k});
      }catch(e){ console.error(e); }
    }
    const fotos=g.cargas.filter(c=>c.foto);
    for(let i=0;i<fotos.length;i+=4){
      const pg=pdf.addPage([W,Hh]); const M=24, gap=12, cw=(W-2*M-3*gap)/4, chh=Hh-2*M;
      for(let j=0;j<4 && i+j<fotos.length;j++){
        try{ const b=await H.bajar(fotos[i+j].foto.drive); const bytes=new Uint8Array(await b.arrayBuffer());
          const img = (fotos[i+j].foto.mime==='image/png') ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
          const k=Math.min(cw/img.width, chh/img.height); const w=img.width*k, h=img.height*k;
          pg.drawImage(img,{x:M+j*(cw+gap)+(cw-w)/2, y:Hh-M-h, width:w, height:h});
        }catch(e){ console.error(e); }
      }
    }
  }
  return await pdf.save();
}
function nombrePDF(p){
  const ap=((H.R.datos.nombre||'').trim().split(/\s+/).pop()||'');
  const anio=(conSaldo(p)[0]||{fecha:p.ini}).fecha.slice(0,4);
  const n=lista(N().per).filter(x=>(x.ini||'').slice(0,4)===anio && (x.ini||'')<=(p.ini||'')).length||1;
  return 'Rendición_Nafta_'+(ap?ap+'_':'')+anio+'_'+n+'.pdf';
}
$('nfPdf').addEventListener('click', async ()=>{
  const p = verPeriodo ? N().per[verPeriodo] : periodoAbierto();
  const out=$('nfPdfOut');
  if(!p || !cargasDe(p.id).length){ out.innerHTML='<p class="note">No hay cargas para rendir.</p>'; return; }
  out.innerHTML='<p class="note">Generando PDF…</p>';
  try{
    if(cargasDe(p.id).some(c=>c.foto) || lista(N().con).length) await H.asegurarToken().catch(()=>{});
    const bytes=await pdfRendicion(p), nombre=nombrePDF(p);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const falt=conSaldo(p).filter(c=>!c.foto||!contratoDe(c)).length;
    out.innerHTML=(falt?'<p class="hint bad" style="margin:6px 0">Ojo: '+falt+' carga(s) sin ticket o sin contrato.</p>':'')+
      '<div class="note" style="margin:6px 0 4px">'+H.esc(nombre)+'</div><div class="pdfout"><div class="row">'+
      '<button class="btn pri" type="button" id="nfVer">Ver</button><a class="btn ghost" href="'+url+'" download="'+H.esc(nombre)+'">Descargar</a><button class="btn ghost" type="button" id="nfShare">Compartir</button></div></div>';
    $('nfVer').onclick=()=>H.verPDF({nombre, bytes});
    $('nfShare').onclick=async()=>{ const f=new File([bytes],nombre,{type:'application/pdf'}); try{ if(navigator.canShare&&navigator.canShare({files:[f]})) await navigator.share({files:[f],title:nombre}); else H.toast('Usá Descargar'); }catch(e){} };
  }catch(e){ console.error(e); out.innerHTML='<p class="hint bad">No se pudo generar el PDF.</p>'; }
});

/* ---------------- cerrar rendición ---------------- */
$('nfCerrar').addEventListener('click',()=>{
  const b=$('nfCerrar');
  if(b.dataset.c!=='1'){ b.dataset.c='1'; b.textContent='Tocá de nuevo: se cierra y empieza otra con '+LITROS_CHIP+' L'; setTimeout(()=>{ b.dataset.c=''; b.textContent='✓ Marcar rendición hecha y empezar otra'; },4000); return; }
  b.dataset.c=''; b.textContent='✓ Marcar rendición hecha y empezar otra';
  const p=periodoAbierto(); if(!p) return;
  const fs=cargasDe(p.id);
  p.cerrado=true; p.fCierre=hoyISO(); if(fs.length && fs[fs.length-1].fecha>p.fCierre) p.fCierre=fs[fs.length-1].fecha; p.t=Date.now();
  const nuevo={id:H.uid(), ini:hoyISO(), saldoIni:LITROS_CHIP, cerrado:false, t:Date.now()+1}; N().per[nuevo.id]=nuevo;
  $('nfPdfOut').innerHTML=''; guardar(); H.toast('Rendición cerrada. Nueva rendición con '+LITROS_CHIP+' L');
});

/* ---------------- importar desde Excel ---------------- */
let xls=null, xModo='nueva';
function buscarIgual(p,f){ return cargasDe(p.id).find(c=>(f.fac && String(c.fac)===String(f.fac)) || (c.fecha===f.fecha && normMat(c.mat)===normMat(f.mat) && H.norm(c.loc||'')===H.norm(f.loc||''))); }
function filasHoja(ws){
  const a=XLSX.utils.sheet_to_json(ws,{header:1, raw:true, defval:''});
  const h=a.findIndex(r=>String(r[0]).trim().toUpperCase()==='FECHA'); if(h<0) return null;
  const cab=a[h].map(x=>H.norm(String(x)));
  const col=n=>cab.findIndex(c=>c.startsWith(n));
  const ci={f:col('fecha'), v:col('vehiculo'), m:cab.findIndex(c=>c.includes('$u')||c==='$u'), l:col('litros'), loc:col('localidad'), fac:cab.findIndex(c=>c.includes('factura')), km:col('kilometraje'), s:col('saldo')};
  const out=[];
  for(let i=h+1;i<a.length;i++){
    const r=a[i], f=r[ci.f]; if(f===''||f==null) break;
    let iso=null;
    if(typeof f==='number'){ const d=XLSX.SSF.parse_date_code(f); if(d) iso=d.y+'-'+String(d.m).padStart(2,'0')+'-'+String(d.d).padStart(2,'0'); }
    else { const m=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(f)); if(m) iso=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'); }
    if(!iso) break;
    out.push({fecha:iso, mat:fmtMat(r[ci.v]), monto:+r[ci.m]||'', litros:+r[ci.l]||0, loc:String(r[ci.loc]||'').trim(), fac:r[ci.fac]===''?'':String(Math.round(+r[ci.fac])||r[ci.fac]), km:+r[ci.km]||'', saldo:+r[ci.s]||null});
  }
  return out.length ? out : null;
}
$('nfXls').addEventListener('change', async e=>{
  const f=e.target.files[0]; e.target.value=''; if(!f) return;
  try{
    if(!window.XLSX) await H.cargarScript('lib/xlsx.full.min.js');
    const wb=XLSX.read(new Uint8Array(await f.arrayBuffer()),{type:'array'});
    const hojas=wb.SheetNames.map(n=>({n, filas:filasHoja(wb.Sheets[n])})).filter(x=>x.filas);
    if(!hojas.length){ H.toast('No encontré filas con FECHA, VEHICULO, $U, LITROS…'); return; }
    xls=hojas;
    $('xHoja').innerHTML=hojas.map((x,i)=>'<option value="'+i+'"'+(i===hojas.length-1?' selected':'')+'>'+H.esc(x.n)+' · '+x.filas.length+' cargas</option>').join('');
    pintarXls(); $('dlgXls').showModal();
  }catch(err){ console.error(err); H.toast('No se pudo leer el Excel'); }
});
function pintarXls(){
  const h=xls[+$('xHoja').value], fs=h.filas, f0=fs[0];
  const ini = f0.saldo!=null ? r3(f0.saldo+f0.litros) : LITROS_CHIP;
  $('xInfo').innerHTML=fs.length+' cargas del '+H.fDMY(fs[0].fecha)+' al '+H.fDMY(fs[fs.length-1].fecha)+'<br>Saldo inicial '+num(ini)+' L → final '+num(r3(ini-fs.reduce((s,c)=>s+c.litros,0)))+' L';
  const ab=periodoAbierto(), con=ab && cargasDe(ab.id).length;
  const coinc = con ? fs.filter(f=>buscarIgual(ab,f)).length : 0;
  xModo = !con ? 'nueva' : coinc ? 'actualizar' : 'cerrada';
  $('xModo').textContent = xModo==='nueva' ? 'Se importa como tu rendición actual (abierta). Después podés marcarla como hecha.'
    : xModo==='actualizar' ? 'Coinciden '+coinc+' cargas con tu rendición actual: se corrigen sus números con los del Excel y se mantienen las fotos y contratos que ya subiste.'
    : 'Ya tenés una rendición abierta con otras cargas: esta se va a importar como rendición cerrada.';
}
$('xHoja').addEventListener('change',pintarXls);
$('xCancel').addEventListener('click',()=>$('dlgXls').close());
$('xImportar').addEventListener('click',()=>{
  const fs=xls[+$('xHoja').value].filas, f0=fs[0];
  const ini = f0.saldo!=null ? r3(f0.saldo+f0.litros) : LITROS_CHIP;
  const ab=periodoAbierto(), con=ab && cargasDe(ab.id).length;
  if(xModo==='actualizar'){
    let nu=0;
    fs.forEach((f,i)=>{ const c=buscarIgual(ab,f);
      if(c) Object.assign(c,{fecha:f.fecha, mat:f.mat, km:f.km, litros:f.litros, monto:f.monto, loc:f.loc, fac:f.fac, ord:i+1, t:Date.now()});
      else { const id=H.uid()+i; N().car[id]={id, per:ab.id, ord:i+1, fecha:f.fecha, hora:'', mat:f.mat, km:f.km, litros:f.litros, monto:f.monto, loc:f.loc, fac:f.fac, foto:null, t:Date.now()}; nu++; } });
    Object.assign(ab,{ini:fs[0].fecha, saldoIni:ini, t:Date.now()});
    $('dlgXls').close(); verPeriodo=null; guardar(); H.toast('Rendición actualizada desde el Excel'+(nu?' · '+nu+' carga(s) nueva(s)':'')); return;
  }
  let p;
  if(con){ p={id:H.uid(), ini:fs[0].fecha, saldoIni:ini, cerrado:true, fCierre:fs[fs.length-1].fecha, t:Date.now()}; }
  else if(ab){ p=ab; Object.assign(p,{ini:fs[0].fecha, saldoIni:ini, t:Date.now()}); }
  else { p={id:H.uid(), ini:fs[0].fecha, saldoIni:ini, cerrado:false, t:Date.now()}; }
  N().per[p.id]=p;
  fs.forEach((c,i)=>{ const id=H.uid()+i; N().car[id]={id, per:p.id, ord:i+1, fecha:c.fecha, hora:'', mat:c.mat, km:c.km, litros:c.litros, monto:c.monto, loc:c.loc, fac:c.fac, foto:null, t:Date.now()}; });
  $('dlgXls').close(); verPeriodo = p.cerrado ? p.id : null; guardar(); H.toast(fs.length+' cargas importadas');
});

/* ---------------- eventos ---------------- */
$('nfLogin').addEventListener('click',()=>H.iniciarSesion());
$('nfChofer').addEventListener('change',()=>{ H.R.datos.nombre=$('nfChofer').value.trim(); H.R.datos.nombreT=Date.now(); H.cambio(); });
$('nfNueva').addEventListener('click',()=>abrirCarga(null));
$('nfLista').addEventListener('click',e=>{ const it=e.target.closest('.nfit'); if(it) abrirCarga(N().car[it.dataset.id]); });
$('nfContratos').addEventListener('click',e=>{ const it=e.target.closest('.nfcon'); if(it) abrirContrato(N().con[it.dataset.id]); });
$('nfPasadas').addEventListener('click',e=>{ const it=e.target.closest('.nfpas'); if(it){ verPeriodo=it.dataset.id; $('nfPdfOut').innerHTML=''; pintar(); window.scrollTo(0,0); } });
/* eliminar una rendición cerrada: clic derecho / mantener apretado en la lista, o botón al mirarla */
function borrarPeriodo(id){
  const p=N().per[id]; if(!p) return;
  for(const c of cargasDe(id)){ if(c.foto) H.borrarDrive(c.foto.drive); delete N().car[c.id]; N().del[c.id]=Date.now(); }
  delete N().per[id]; N().del[id]=Date.now();
  if(verPeriodo===id){ verPeriodo=null; $('nfPdfOut').innerHTML=''; }
  guardar(); H.toast('Rendición eliminada');
}
const menu=document.createElement('div'); menu.id='nfMenu'; menu.className='ctxmenu hide'; document.body.appendChild(menu);
function cerrarMenu(){ menu.classList.add('hide'); }
function abrirMenu(id,x,y){
  const p=N().per[id]; if(!p) return;
  menu.innerHTML='<div class="cm-t">'+H.esc(H.fDMY(p.ini))+' al '+H.esc(H.fDMY(p.fCierre||''))+'</div><button type="button" data-a="ver">Ver rendición</button><button type="button" class="bad" data-a="del">Eliminar rendición</button>';
  menu.dataset.id=id; menu.dataset.c=''; menuY=scrollY;
  menu.classList.remove('hide');
  const w=menu.offsetWidth, h=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(x, innerWidth-w-8))+'px'; menu.style.top=Math.max(8,Math.min(y, innerHeight-h-8))+'px';
}
menu.addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return; const id=menu.dataset.id;
  if(b.dataset.a==='ver'){ cerrarMenu(); verPeriodo=id; $('nfPdfOut').innerHTML=''; pintar(); window.scrollTo(0,0); return; }
  if(menu.dataset.c!=='1'){ menu.dataset.c='1'; b.textContent='Tocá de nuevo para eliminar'; return; }
  cerrarMenu(); borrarPeriodo(id);
});
document.addEventListener('pointerdown',e=>{ if(!menu.contains(e.target)) cerrarMenu(); },true);
let menuY=0; addEventListener('scroll',()=>{ if(Math.abs(scrollY-menuY)>40) cerrarMenu(); },{passive:true});
$('nfPasadas').addEventListener('contextmenu',e=>{ const it=e.target.closest('.nfpas'); if(!it) return; e.preventDefault(); abrirMenu(it.dataset.id,e.clientX,e.clientY); });
let lp=null, lpHecho=false;
$('nfPasadas').addEventListener('pointerdown',e=>{ const it=e.target.closest('.nfpas'); if(!it||e.pointerType==='mouse') return; lpHecho=false;
  const x=e.clientX,y=e.clientY; lp=setTimeout(()=>{ lpHecho=true; abrirMenu(it.dataset.id,x,y); },550); });
['pointerup','pointercancel','pointermove'].forEach(t=>$('nfPasadas').addEventListener(t,e=>{ if(t==='pointermove' && lp && Math.abs(e.movementX)+Math.abs(e.movementY)<4) return; clearTimeout(lp); lp=null; }));
$('nfPasadas').addEventListener('click',e=>{ if(lpHecho){ e.stopImmediatePropagation(); e.preventDefault(); lpHecho=false; } },true);
$('nfBorrarPer').addEventListener('click',()=>{
  const b=$('nfBorrarPer'); if(b.dataset.c!=='1'){ b.dataset.c='1'; b.textContent='Tocá de nuevo para eliminar esta rendición'; setTimeout(()=>{ b.dataset.c=''; b.textContent='Eliminar esta rendición'; },4000); return; }
  b.dataset.c=''; b.textContent='Eliminar esta rendición'; borrarPeriodo(verPeriodo);
});
$('nfVolver').addEventListener('click',()=>{ verPeriodo=null; $('nfPdfOut').innerHTML=''; pintar(); });
document.addEventListener('tab',e=>{ if(e.detail==='nafta') pintar(); });
document.addEventListener('hs-datos',()=>{ if(!$('tab-nafta').classList.contains('hide')) pintar(); });
pintar();
window.__nafta={leerTicket, pdfRendicion, conSaldo, N};
})();
