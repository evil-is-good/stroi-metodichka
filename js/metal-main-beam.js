/**
 * js/metal-ibeam.js
 * ============================================================
 * Калькулятор напряжений в двутавровом сечении
 * (изгиб шарнирно-опёртой балки равномерной нагрузкой)
 * ------------------------------------------------------------
 * Механика ведётся в мм / Н / МПа.
 * Зависимости (необязательные, есть встроенные запасные варианты):
 *   js/steels.js  — STEELS, getSteelProps
 *   KaTeX         — renderMathInElement
 * ============================================================
 */
(function(){
'use strict';

let started=false;
function boot(){ if(started) return; started=true; init(); }
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
else boot();

function init(){
  if(!document.getElementById('cvHeat')) return;
  const $=s=>document.querySelector(s);
  const reduced=true;//matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DPR=Math.min(window.devicePixelRatio||1,2);

  /* ---- палитра листа ---- */
  const C={ink:'#1b232e',ink2:'#5b6572',line:'#c8c2b2',paper:'#f2f0e9',paper2:'#eae7dd',
    card:'#faf8f2',acc:'#e04a17',blue:'#2c5d9e',green:'#2f7d4f',amber:'#b45309',danger:'#b3261e'};

  /* ---- стали: Ry для t ≤ 20 / 20–40 мм (СП 16.13330, табл. В.3) ---- */
  const STEEL_DATA={
    C235:{name:'С235',Ry:[230,220]}, C245:{name:'С245',Ry:[240,230]},
    C255:{name:'С255',Ry:[250,240]}, C345:{name:'С345',Ry:[335,325]},
    C345K:{name:'С345К',Ry:[335,325]}, C355:{name:'С355',Ry:[345,335]},
    C390:{name:'С390',Ry:[380,370]}, C440:{name:'С440',Ry:[430,420]},
    C550:{name:'С550',Ry:[540,530]}, C590:{name:'С590',Ry:[580,570]},
    C690:{name:'С690',Ry:[680,670]}
  };
  const siteSteels=(window.STEELS&&typeof window.STEELS==='object')?window.STEELS:null;
  const siteProps=(typeof window.getSteelProps==='function')?window.getSteelProps:null;

  const DEFAULTS={h:300,b:150,s:8,t:12,L:6,q:20,steel:'C345',E:206,sw:false,xFrac:.5,comp:'sigma',dims:true};
  const state=Object.assign({},DEFAULTS,{probeY:-137.5,probeX:0});

  /* ---- форматирование ---- */
  const fmt=(v,d=2)=>{
    if(!isFinite(v))return '—';
    if(v===0)return '0';
    const a=Math.abs(v);
    return (a>=1e4||a<1e-2)?v.toExponential(Math.max(0,d-1)):v.toFixed(d);
  };
  const sgn=(v,d=1)=>(v>0?'+':'')+fmt(v,d);
  const trim=v=>String(Math.round(v*1e4)/1e4);
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

  /* ---- единицы: базовые мм / м / кН·м⁻¹ ---- */
  const toMm=(v,u)=>u==='см'?v*10:v;
  const fromMm=(v,u)=>u==='см'?v/10:v;
  const toM=(v,u)=>u==='см'?v/100:u==='мм'?v/1000:v;
  const fromM=(v,u)=>u==='см'?v*100:u==='мм'?v*1000:v;
  const toKNm=(v,u)=>u==='кг/м'?v*9.80665/1000:v;
  const fromKNm=(v,u)=>u==='кг/м'?v*1000/9.80665:v;
  const mFromNmm=(v,u)=>u==='Н·м'?v/1e3:u==='Н·мм'?v:v/1e6;
  const forceFromN=(v,u)=>u==='Н'?v:v/1e3;
  const stressFromMPa=(v,u)=>u==='кПа'?v*1000:u==='Н/см²'?v*100:v;

  /* ---- описание полей: число + единицы + ползунок ---- */
  const FLD=[
    {n:'inH',u:'uH',k:'h',sym:'h',to:toMm,from:fromMm,base:'мм',min:80,max:2000,step:1,
     slider:'slH',sstep:1,sc:['slHMin','slHMax'],fld:'fldH',leg:'legH'},
    {n:'inB',u:'uB',k:'b',sym:'b',to:toMm,from:fromMm,base:'мм',min:40,max:1000,step:1,
     slider:'slB',sstep:1,sc:['slBMin','slBMax'],fld:'fldB',leg:'legB'},
    {n:'inS',u:'uS',k:'s',sym:'s',to:toMm,from:fromMm,base:'мм',min:2,max:40,step:.5,
     slider:'slS',sstep:.1,sc:['slSMin','slSMax'],fld:'fldS',leg:'legS'},
    {n:'inT',u:'uT',k:'t',sym:'t',to:toMm,from:fromMm,base:'мм',min:3,max:60,step:.5,
     slider:'slT',sstep:.1,sc:['slTMin','slTMax'],fld:'fldT',leg:'legT'},
    {n:'inL',u:'uL',k:'L',sym:'l',to:toM,from:fromM,base:'м',min:.5,max:24,step:.1,
     slider:'slL',sstep:.05,sc:['slLMin','slLMax'],fld:'fldL'},
    {n:'inQ',u:'uQ',k:'q',sym:'q',to:toKNm,from:fromKNm,base:'кН/м',min:0,max:1000,step:.5,
     slider:'slQ',sstep:.25,sc:['slQMin','slQMax'],fld:'fldQ'}
  ];

  /* ---- цветовые шкалы в палитре листа ---- */
  function mkMap(stops){return t=>{t=clamp(t,0,1);
    for(let i=1;i<stops.length;i++){if(t<=stops[i][0]){const a=stops[i-1],b=stops[i],f=(t-a[0])/(b[0]-a[0]||1);
      return[a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f,a[3]+(b[3]-a[3])*f];}}
    const s=stops[stops.length-1];return[s[1],s[2],s[3]];};}
  const MAPS={
    sigma:mkMap([[0,22,48,86],[.25,44,93,158],[.5,242,240,233],[.75,224,74,23],[1,179,38,30]]),
    tau:  mkMap([[0,250,248,242],[.5,212,140,40],[1,124,45,8]]),
    eq:   mkMap([[0,44,93,158],[.33,47,125,79],[.66,212,140,40],[1,179,38,30]]),
    s1:   mkMap([[0,250,248,242],[.5,224,74,23],[1,179,38,30]]),
    s3:   mkMap([[0,250,248,242],[.5,44,93,158],[1,22,48,86]])
  };
  const COMPS={
    sigma:{sym:'σ',  name:'Нормальные напряжения σ',        map:MAPS.sigma,signed:true, key:'sigma',get:s=>s.sg},
    tau:  {sym:'τ',  name:'Касательные напряжения |τ|',     map:MAPS.tau,  signed:false,key:'tau',  get:s=>Math.abs(s.t)},
    eq:   {sym:'σэкв',name:'Эквивалентные напряжения (Мизес)',map:MAPS.eq,  signed:false,key:'eq',   get:s=>s.eq},
    s1:   {sym:'σ₁', name:'Главное напряжение σ₁',           map:MAPS.s1,   signed:false,key:'s1',   get:s=>s.s1},
    s3:   {sym:'σ₃', name:'Главное напряжение σ₃',           map:MAPS.s3,   signed:true, key:'s3',   get:s=>s.s3,neg:true}
  };
  const rgb=c=>'rgb('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+')';

  /* ---- механика ---- */
  function compute(st){
    const h=st.h,b=st.b,s=st.s,t=st.t,hw=h-2*t;
    const A=2*b*t+hw*s;
    const I=(b*h*h*h-(b-s)*hw*hw*hw)/12;
    const W=I/(h/2);
    const Smax=b*t*(h-t)/2+s*hw*hw/8;
    const g=A*7.7009e-5;
    const qEff=st.q+(st.sw?g:0);
    const Lmm=st.L*1000,qN=qEff;
    const Mmax=qN*Lmm*Lmm/8,Qmax=qN*Lmm/2;
    const x=st.xFrac*Lmm;
    const Mx=qN*x*(Lmm-x)/2,Qx=qN*(Lmm/2-x);
    const S=y=>Math.abs(y)<=hw/2? b*t*(h-t)/2+s*(hw*hw/4-y*y)/2 : b*(h*h/4-y*y)/2;
    const wid=y=>Math.abs(y)<=hw/2?s:b;
    const at=(y,M,Q)=>{const sg=-M*y/I,tt=Q*S(y)/(I*wid(y)),r=Math.sqrt(sg*sg/4+tt*tt);
      return{sg:sg,t:tt,eq:Math.sqrt(sg*sg+3*tt*tt),s1:sg/2+r,s3:sg/2-r};};
    const sigmaMax=Mmax/W,tauMax=Qmax*Smax/(I*s);
    let eqMax=0,s1Max=0,s3Max=0,yEq=h/2;
    for(let i=0;i<=400;i++){const y=-h/2+h*i/400,v=at(y,Mmax,Qmax);
      if(v.eq>eqMax){eqMax=v.eq;yEq=Math.abs(y);} if(v.s1>s1Max)s1Max=v.s1; if(-v.s3>s3Max)s3Max=-v.s3;}
    return{h:h,b:b,s:s,t:t,hw:hw,A:A,I:I,W:W,Smax:Smax,g:g,qEff:qEff,Lmm:Lmm,Mmax:Mmax,Qmax:Qmax,
      x:x,Mx:Mx,Qx:Qx,sigmaMax:sigmaMax,tauMax:tauMax,eqMax:eqMax,s1Max:s1Max,s3Max:s3Max,yEq:yEq,S:S,wid:wid,at:at,
      scales:{sigma:Math.max(sigmaMax,1e-6),tau:Math.max(tauMax,1e-6),eq:Math.max(eqMax,1e-6),
        s1:Math.max(s1Max,1e-6),s3:Math.max(s3Max,1e-6)}};
  }
  let MODEL=compute(state);

  function steelName(g){
    if(siteSteels&&siteSteels[g]&&siteSteels[g].name)return siteSteels[g].name;
    return STEEL_DATA[g].name;
  }
  function getRy(){
    const g=state.steel;
    if(siteProps){
      try{
        const p=siteProps(g,state.t);
        if(p){const v=state.t<=20?(p.Ry1||p.Ry2):(p.Ry2||p.Ry1); if(v)return v;}
      }catch(e){/* запасной справочник ниже */}
    }
    const d=STEEL_DATA[g];
    return state.t<=20?d.Ry[0]:d.Ry[1];
  }

  /* ---- DOM ---- */
  const els={};
  ['steel','elasticModulus','steelNote','sw','gNote','valNote','sketch','skH','skB','skS','skT','skNote',
   'rM','rMUnit','rQ','rQUnit','rSig','rSigUnit','rTau','rTauUnit','rEq','rEqUnit',
   'resEq','rMx','rQx','rI','rW','rS','rA','rMass','condBox','condTitle','condText','utilFill','condNote',
   'xSlider','xVal','btnMid','btnSup','btnDims','btnPng','btnReport','btnReset',
   'pYk','pZone','pSig','pTau','pEq','pS1','pS3'].forEach(id=>els[id]=document.getElementById(id));
  FLD.forEach(f=>{
    els[f.n]=document.getElementById(f.n);
    els[f.u]=document.getElementById(f.u);
    els[f.slider]=document.getElementById(f.slider);
    els[f.sc[0]]=document.getElementById(f.sc[0]);
    els[f.sc[1]]=document.getElementById(f.sc[1]);
    els[f.fld]=document.getElementById(f.fld);
    if(f.leg)els[f.leg]=document.getElementById(f.leg);
  });
  const canv={beam:$('#cvBeam'),heat:$('#cvHeat'),probe:$('#cvProbe'),sig:$('#cvSig'),tau:$('#cvTau'),bar:$('#cvBar')};
  const ctxs={};for(const k in canv)ctxs[k]=canv[k].getContext('2d');

  /* ---- размеры canvas (меряем сам canvas: рамки на обёртках) ---- */
  function fit(c){
    const r=c.getBoundingClientRect();
    const w=Math.max(10,Math.round(r.width)),h=Math.max(10,Math.round(r.height));
    if(c._w===w&&c._h===h)return false;
    c._w=w;c._h=h;c.width=Math.round(w*DPR);c.height=Math.round(h*DPR);
    c.getContext('2d').setTransform(DPR,0,0,DPR,0,0);return true;
  }
  let LAYOUT=null;
  function computeLayout(){
    const w=canv.heat._w,h=canv.heat._h;if(!w||!h)return null;
    const small=w<430;
    const mL=state.dims?(small?36:52):(small?14:20),mR=mL;
    const mT=state.dims?(small?30:38):18,mB=state.dims?(small?28:36):16;
    const sc=Math.min((w-mL-mR)/state.b,(h-mT-mB)/state.h);
    const sw=state.b*sc,sh=state.h*sc;
    return{sc:sc,sw:sw,sh:sh,cx:w/2,top:mT+(h-mT-mB-sh)/2,w:w,h:h,small:small};
  }
  function shapePath(ctx,L){
    const h=state.h,b=state.b,s=state.s,t=state.t,cx=L.cx,top=L.top,sc=L.sc;
    const X=x=>cx+x*sc,Y=y=>top+(h/2-y)*sc;
    ctx.beginPath();
    ctx.moveTo(X(-b/2),Y(h/2));ctx.lineTo(X(b/2),Y(h/2));ctx.lineTo(X(b/2),Y(h/2-t));ctx.lineTo(X(s/2),Y(h/2-t));
    ctx.lineTo(X(s/2),Y(-h/2+t));ctx.lineTo(X(b/2),Y(-h/2+t));ctx.lineTo(X(b/2),Y(-h/2));ctx.lineTo(X(-b/2),Y(-h/2));
    ctx.lineTo(X(-b/2),Y(-h/2+t));ctx.lineTo(X(-s/2),Y(-h/2+t));ctx.lineTo(X(-s/2),Y(h/2-t));ctx.lineTo(X(-b/2),Y(h/2-t));
    ctx.closePath();
  }
  const compT=(v,comp,scale)=>comp.signed?(comp.neg?(-v/scale+1)/2:(v+scale)/(2*scale)):v/scale;
  function arrow(ctx,x,y,dx,dy,sz){
    sz=sz||5;
    ctx.beginPath();ctx.moveTo(x,y);
    ctx.lineTo(x-dx*sz*1.4-dy*sz*.55,y-dy*sz*1.4+dx*sz*.55);
    ctx.lineTo(x-dx*sz*1.4+dy*sz*.55,y-dy*sz*1.4-dx*sz*.55);
    ctx.closePath();ctx.fill();
  }
  function rr(ctx,x,y,w,h,r){
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  }

  /* ---- живой чертёж сечения (SVG) ---- */
  function renderSketch(){
    const h=state.h,b=state.b,s=state.s,t=state.t;
    const W=300,H=190,mL=58,mR=78,mT=34,mB=34;
    const aw=W-mL-mR,ah=H-mT-mB;
    const sc=Math.min(aw/b,ah/h);
    const cx=mL+aw/2,cy=mT+ah/2;
    const X=x=>cx+x*sc,Y=y=>cy-y*sc;
    const n=v=>Math.round(v*10)/10;
    const poly=pts=>pts.map((p,i)=>(i?'L':'M')+n(p[0])+' '+n(p[1])).join('')+'Z';
    const ah2=(x,y,dx,dy)=>{const S=4.4;
      return 'M'+n(x)+' '+n(y)+'L'+n(x-dx*S*1.5-dy*S*.6)+' '+n(y-dy*S*1.5+dx*S*.6)+
             'L'+n(x-dx*S*1.5+dy*S*.6)+' '+n(y-dy*S*1.5-dx*S*.6)+'Z';};
    const txt=(x,y,str,col,anchor,rot)=>'<text x="'+n(x)+'" y="'+n(y)+'" fill="'+col+
      '" font-family="IBM Plex Mono,Consolas,monospace" font-size="10" text-anchor="'+(anchor||'middle')+'"'+
      (rot?' transform="rotate(-90 '+n(x)+' '+n(y)+')"':'')+'>'+str+'</text>';
    const shape=poly([[X(-b/2),Y(h/2)],[X(b/2),Y(h/2)],[X(b/2),Y(h/2-t)],[X(s/2),Y(h/2-t)],
      [X(s/2),Y(-h/2+t)],[X(b/2),Y(-h/2+t)],[X(b/2),Y(-h/2)],[X(-b/2),Y(-h/2)],
      [X(-b/2),Y(-h/2+t)],[X(-s/2),Y(-h/2+t)],[X(-s/2),Y(h/2-t)],[X(-b/2),Y(h/2-t)]]);
    const yb=Y(h/2)-15,x1=X(-b/2),x2=X(b/2);
    const xh=X(-b/2)-18,yt=Y(h/2),ybt=Y(-h/2);
    const xt=X(b/2)+14,ty2=Y(h/2-t);
    const ys=Y(-h/2)+16,sx1=X(-s/2),sx2=X(s/2);
    els.sketch.innerHTML=
      '<path d="'+shape+'" fill="'+C.paper2+'" stroke="'+C.ink+'" stroke-width="1.5"/>'+
      '<path d="M'+n(cx)+' '+n(yt-11)+'V'+n(ybt+11)+'" stroke="'+C.ink2+'" stroke-width="0.9" stroke-dasharray="7 3 1.5 3" opacity=".8"/>'+
      '<path d="M'+n(x1-7)+' '+n(cy)+'H'+n(x2+7)+'" stroke="'+C.ink2+'" stroke-width="0.9" stroke-dasharray="5 3" opacity=".8"/>'+
      '<path d="M'+n(x1)+' '+n(yb)+'H'+n(x2)+'M'+n(x1)+' '+n(yb-4)+'v8M'+n(x2)+' '+n(yb-4)+'v8" stroke="'+C.ink+'" stroke-width="1.1" fill="none"/>'+
      '<path d="'+ah2(x1,yb,-1,0)+ah2(x2,yb,1,0)+'" fill="'+C.ink+'"/>'+
      txt(cx,yb-6,'b = '+trim(b),C.ink)+
      '<path d="M'+n(xh)+' '+n(yt)+'V'+n(ybt)+'" stroke="'+C.blue+'" stroke-width="1.1"/>'+
      '<path d="'+ah2(xh,yt,0,-1)+ah2(xh,ybt,0,1)+'" fill="'+C.blue+'"/>'+
      txt(xh-7,cy+3,'h = '+trim(h),C.blue,'middle',true)+
      '<path d="M'+n(xt)+' '+n(yt)+'V'+n(ty2)+'M'+n(xt-3)+' '+n(yt)+'h6M'+n(xt-3)+' '+n(ty2)+'h6" stroke="'+C.amber+'" stroke-width="1.1" fill="none"/>'+
      txt(xt+7,(yt+ty2)/2+3,'t = '+trim(t),C.amber,'start')+
      '<path d="M'+n(sx1)+' '+n(ys)+'H'+n(sx2)+'M'+n(sx1)+' '+n(ys-3)+'v6M'+n(sx2)+' '+n(ys-3)+'v6" stroke="'+C.acc+'" stroke-width="1.1" fill="none"/>'+
      txt(cx,ys+12,'s = '+trim(s),C.acc);
    els.skH.textContent=trim(h);els.skB.textContent=trim(b);
    els.skS.textContent=trim(s);els.skT.textContent=trim(t);
    els.skNote.innerHTML='Высота стенки h<sub>w</sub> = h − 2t = '+trim(h-2*t)+' мм · h/b = '+fmt(h/b,2);
  }

  /* ---- поле напряжений ---- */
  function drawHeat(){
    const L=LAYOUT;if(!L)return;
    const ctx=ctxs.heat,w=L.w,h=L.h,cx=L.cx,top=L.top,sc=L.sc,sw=L.sw,sh=L.sh;
    ctx.clearRect(0,0,w,h);
    const comp=COMPS[state.comp],scale=MODEL.scales[comp.key];
    const rows=Math.max(2,Math.ceil(sh));
    ctx.save();shapePath(ctx,L);ctx.clip();
    for(let py=0;py<rows;py++){
      const y=clamp(state.h/2-py/sc,-state.h/2,state.h/2);
      const v=comp.get(MODEL.at(y,MODEL.Mx,MODEL.Qx));
      ctx.fillStyle=rgb(comp.map(compT(v,comp,scale)));
      ctx.fillRect(cx-sw/2,top+py,sw,1.1);
    }
    const sheen=ctx.createLinearGradient(0,top,0,top+sh);
    sheen.addColorStop(0,'rgba(255,255,255,.3)');sheen.addColorStop(.4,'rgba(255,255,255,0)');sheen.addColorStop(1,'rgba(27,35,46,.06)');
    ctx.fillStyle=sheen;ctx.fillRect(cx-sw/2,top,sw,sh);
    ctx.restore();
    shapePath(ctx,L);ctx.strokeStyle=C.ink;ctx.lineWidth=1.5;ctx.stroke();
    const y0=top+sh/2;
    ctx.save();ctx.setLineDash([5,4]);ctx.strokeStyle=C.ink2;ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(cx-sw/2-6,y0);ctx.lineTo(cx+sw/2+6,y0);ctx.stroke();ctx.restore();
    ctx.fillStyle=C.ink2;ctx.font='9px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='left';
    ctx.fillText('н.о.',cx+sw/2+8,y0+3);
    if(state.dims)drawDims(ctx,L);
  }
  function drawDims(ctx,L){
    const cx=L.cx,top=L.top,sc=L.sc,sw=L.sw,sh=L.sh,fs=L.small?8.5:10;
    ctx.lineWidth=1;ctx.font=fs+'px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='center';
    ctx.strokeStyle=C.ink2;ctx.fillStyle=C.ink2;
    const yb=top-(L.small?12:16);
    ctx.beginPath();ctx.moveTo(cx-sw/2,yb);ctx.lineTo(cx+sw/2,yb);ctx.stroke();
    arrow(ctx,cx-sw/2,yb,-1,0);arrow(ctx,cx+sw/2,yb,1,0);
    ctx.beginPath();ctx.moveTo(cx-sw/2,yb-4);ctx.lineTo(cx-sw/2,yb+4);ctx.moveTo(cx+sw/2,yb-4);ctx.lineTo(cx+sw/2,yb+4);ctx.stroke();
    ctx.fillText('b = '+trim(state.b),cx,yb-5);
    const xh=cx-sw/2-(L.small?12:18);
    ctx.beginPath();ctx.moveTo(xh,top);ctx.lineTo(xh,top+sh);ctx.stroke();
    arrow(ctx,xh,top,0,-1);arrow(ctx,xh,top+sh,0,1);
    ctx.save();ctx.translate(xh-5,top+sh/2);ctx.rotate(-Math.PI/2);ctx.fillText('h = '+trim(state.h),0,0);ctx.restore();
    const xt=cx+sw/2+(L.small?8:12),tH=state.t*sc;
    ctx.strokeStyle=C.amber;ctx.fillStyle=C.amber;
    ctx.beginPath();ctx.moveTo(xt,top);ctx.lineTo(xt,top+tH);ctx.moveTo(xt-3,top);ctx.lineTo(xt+3,top);
    ctx.moveTo(xt-3,top+tH);ctx.lineTo(xt+3,top+tH);ctx.stroke();
    ctx.textAlign='left';ctx.fillText('t='+trim(state.t),xt+5,top+tH/2+3);
    const ys=top+sh+(L.small?12:16),sW=state.s*sc;
    ctx.strokeStyle=C.acc;ctx.fillStyle=C.acc;
    ctx.beginPath();ctx.moveTo(cx-sW/2,ys);ctx.lineTo(cx+sW/2,ys);
    ctx.moveTo(cx-sW/2,ys-3);ctx.lineTo(cx-sW/2,ys+3);ctx.moveTo(cx+sW/2,ys-3);ctx.lineTo(cx+sW/2,ys+3);ctx.stroke();
    ctx.textAlign='center';ctx.fillText('s='+trim(state.s),cx,ys+11);
  }

  /* ---- эпюры σ(y), τ(y) ---- */
  function epureLayout(c){
    if(LAYOUT&&Math.abs(c._h-LAYOUT.h)<2)return{top:LAYOUT.top,sc:LAYOUT.sc,sh:LAYOUT.sh};
    const sh=Math.max(20,c._h-44);return{top:26,sc:sh/state.h,sh:sh};
  }
  function drawSig(){
    const c=canv.sig;if(!c._w)return;
    const ctx=ctxs.sig,w=c._w,L=epureLayout(c);
    ctx.clearRect(0,0,w,c._h);
    const zero=w/2,k=(w/2-9)/MODEL.scales.sigma;
    ctx.fillStyle=C.ink2;ctx.font='600 10px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='center';
    ctx.fillText('σ · МПа',w/2,14);
    ctx.save();ctx.setLineDash([3,3]);ctx.strokeStyle=C.line;
    ctx.beginPath();ctx.moveTo(zero,L.top);ctx.lineTo(zero,L.top+L.sh);ctx.stroke();ctx.restore();
    const rows=Math.max(2,Math.ceil(L.sh));
    const gr=ctx.createLinearGradient(0,0,w,0);
    gr.addColorStop(0,'rgba(44,93,158,.28)');gr.addColorStop(.5,'rgba(200,194,178,.12)');gr.addColorStop(1,'rgba(224,74,23,.28)');
    ctx.beginPath();ctx.moveTo(zero,L.top);
    for(let i=0;i<=rows;i++){const y=clamp(state.h/2-i/L.sc,-state.h/2,state.h/2);
      ctx.lineTo(zero+MODEL.at(y,MODEL.Mx,0).sg*k,L.top+i);}
    ctx.lineTo(zero,L.top+L.sh);ctx.closePath();ctx.fillStyle=gr;ctx.fill();
    ctx.strokeStyle=C.ink;ctx.lineWidth=1.6;ctx.beginPath();
    for(let i=0;i<=rows;i++){const y=clamp(state.h/2-i/L.sc,-state.h/2,state.h/2);
      const px=zero+MODEL.at(y,MODEL.Mx,0).sg*k;i?ctx.lineTo(px,L.top+i):ctx.moveTo(px,L.top+i);}
    ctx.stroke();
    const sTop=-MODEL.Mx*(state.h/2)/MODEL.I;
    ctx.font='9px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='left';
    ctx.fillStyle=C.blue;ctx.fillText(sgn(sTop,0),3,L.top+9);
    ctx.fillStyle=C.danger;ctx.fillText(sgn(-sTop,0),3,L.top+L.sh-3);
  }
  function drawTau(){
    const c=canv.tau;if(!c._w)return;
    const ctx=ctxs.tau,w=c._w,L=epureLayout(c);
    ctx.clearRect(0,0,w,c._h);
    const zero=8,k=(w-16)/MODEL.scales.tau;
    ctx.fillStyle=C.ink2;ctx.font='600 10px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='center';
    ctx.fillText('τ · МПа',w/2,14);
    ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(zero,L.top);ctx.lineTo(zero,L.top+L.sh);ctx.stroke();
    const rows=Math.max(2,Math.ceil(L.sh));
    const pt=i=>{const y=clamp(state.h/2-i/L.sc,-state.h/2,state.h/2);
      return[zero+Math.abs(MODEL.at(y,0,MODEL.Qx).t)*k,L.top+i];};
    const gr=ctx.createLinearGradient(0,0,w,0);
    gr.addColorStop(0,'rgba(212,140,40,.18)');gr.addColorStop(1,'rgba(124,45,8,.3)');
    ctx.beginPath();ctx.moveTo(zero,L.top);
    for(let i=0;i<=rows;i++){const p=pt(i);ctx.lineTo(p[0],p[1]);}
    ctx.lineTo(zero,L.top+L.sh);ctx.closePath();ctx.fillStyle=gr;ctx.fill();
    ctx.strokeStyle=C.amber;ctx.lineWidth=1.8;ctx.beginPath();
    for(let i=0;i<=rows;i++){const p=pt(i);i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]);}
    ctx.stroke();
    const tj=Math.abs(MODEL.at(state.hw/2,0,MODEL.Qx).t);
    ctx.font='9px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='right';ctx.fillStyle=C.amber;
    ctx.fillText(fmt(Math.abs(MODEL.Qx)*MODEL.Smax/(MODEL.I*state.s),1),w-3,L.top+L.sh/2-5);
    ctx.fillStyle=C.ink2;
    ctx.fillText(fmt(tj,1),w-3,L.top+(state.h/2-state.hw/2)*L.sc-4);
  }
  function drawBar(){
    const c=canv.bar;if(!LAYOUT||!c._w)return;
    const ctx=ctxs.bar,w=c._w;
    ctx.clearRect(0,0,w,c._h);
    const comp=COMPS[state.comp],scale=MODEL.scales[comp.key];
    ctx.fillStyle=C.ink;ctx.font='600 11px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='left';
    ctx.fillText(comp.sym,6,14);
    const x=6,bw=15;
    const gr=ctx.createLinearGradient(0,LAYOUT.top,0,LAYOUT.top+LAYOUT.sh);
    for(let i=0;i<=10;i++)gr.addColorStop(i/10,rgb(comp.map(1-i/10)));
    ctx.fillStyle=gr;ctx.fillRect(x,LAYOUT.top,bw,LAYOUT.sh);
    ctx.strokeStyle=C.ink;ctx.lineWidth=1;ctx.strokeRect(x+.5,LAYOUT.top+.5,bw-1,LAYOUT.sh-1);
    const vals=comp.signed?(comp.neg?[-scale,-scale/2,0,scale/2,scale]:[scale,scale/2,0,-scale/2,-scale])
      :[scale,.75*scale,.5*scale,.25*scale,0];
    ctx.font='8.5px "IBM Plex Mono",Consolas,monospace';ctx.fillStyle=C.ink2;
    vals.forEach((v,i)=>{const y=LAYOUT.top+LAYOUT.sh*i/4;
      ctx.strokeStyle=C.ink2;ctx.beginPath();ctx.moveTo(x+bw,y);ctx.lineTo(x+bw+3,y);ctx.stroke();
      ctx.fillText(comp.signed?sgn(v,0):fmt(v,0),x+bw+5,y+3);});
  }

  /* ---- точка сечения ---- */
  const probeStress=()=>MODEL.at(state.probeY,MODEL.Mx,MODEL.Qx);
  function drawOverlay(){
    const L=LAYOUT;if(!L)return;
    const ctx=ctxs.probe,w=L.w,h=L.h,cx=L.cx,top=L.top,sc=L.sc,sh=L.sh;
    ctx.clearRect(0,0,w,h);
    const y=state.probeY,py=top+(state.h/2-y)*sc,half=MODEL.wid(y)/2*sc;
    const px=cx+clamp(state.probeX,-MODEL.wid(y)/2,MODEL.wid(y)/2)*sc;
    ctx.strokeStyle=C.acc;ctx.lineWidth=1;ctx.globalAlpha=.85;
    ctx.beginPath();ctx.moveTo(cx-half-5,py);ctx.lineTo(cx+half+5,py);ctx.stroke();
    ctx.globalAlpha=.35;ctx.beginPath();ctx.moveTo(px,top);ctx.lineTo(px,top+sh);ctx.stroke();ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(px,py,4,0,7);ctx.fillStyle=C.card;ctx.fill();
    ctx.strokeStyle=C.acc;ctx.lineWidth=2;ctx.stroke();
    const s=probeStress();
    const lines=['y = '+fmt(y,0)+' мм','σ '+sgn(s.sg,1)+' · τ '+fmt(Math.abs(s.t),1),'σэкв '+fmt(s.eq,1)+' МПа'];
    ctx.font='10px "IBM Plex Mono",Consolas,monospace';
    const bw2=Math.max.apply(null,lines.map(t=>ctx.measureText(t).width))+18,bh=48;
    let bx=px+12,by=py-bh-8;
    if(bx+bw2>w-4)bx=px-bw2-12;
    if(by<4)by=py+10;
    bx=clamp(bx,4,Math.max(4,w-bw2-4));by=clamp(by,4,Math.max(4,h-bh-4));
    ctx.save();ctx.shadowColor='rgba(27,35,46,.24)';ctx.shadowBlur=12;ctx.shadowOffsetY=4;
    rr(ctx,bx,by,bw2,bh,4);ctx.fillStyle=C.ink;ctx.fill();ctx.restore();
    ctx.fillStyle=C.acc;ctx.fillRect(bx,by,3,bh);
    ctx.textAlign='left';
    ctx.fillStyle=C.paper;ctx.fillText(lines[0],bx+10,by+15);
    ctx.fillStyle='#cfd8e6';ctx.fillText(lines[1],bx+10,by+28);
    ctx.fillStyle='#f0b48f';ctx.fillText(lines[2],bx+10,by+41);
  }
  function updateProbeCard(){
    const s=probeStress(),y=state.probeY,ay=Math.abs(y);
    const zone=ay>state.hw/2?(y>0?'Верхняя полка':'Нижняя полка'):'Стенка';
    const sign=s.sg>.05?' · растяжение':s.sg<-.05?' · сжатие':'';
    els.pYk.textContent='Точка · y = '+fmt(y,0)+' мм';
    els.pZone.textContent=zone+sign;
    els.pSig.textContent=sgn(s.sg,1);els.pSig.style.color=s.sg>=0?C.danger:C.blue;
    els.pTau.textContent=fmt(Math.abs(s.t),1);els.pTau.style.color=C.amber;
    els.pEq.textContent=fmt(s.eq,1);els.pEq.style.color='';
    els.pS1.textContent=sgn(s.s1,1);els.pS1.style.color=C.danger;
    els.pS3.textContent=sgn(s.s3,1);els.pS3.style.color=C.blue;
  }
  canv.probe.addEventListener('pointermove',e=>{
    const L=LAYOUT;if(!L)return;
    const r=canv.probe.getBoundingClientRect();
    const y=state.h/2-(e.clientY-r.top-L.top)/L.sc,xmm=(e.clientX-r.left-L.cx)/L.sc;
    if(Math.abs(y)<=state.h/2&&Math.abs(xmm)<=MODEL.wid(y)/2){
      state.probeY=clamp(y,-state.h/2+.5,state.h/2-.5);state.probeX=xmm;
      drawOverlay();updateProbeCard();
    }
  });
  canv.probe.addEventListener('pointerdown',e=>{try{canv.probe.setPointerCapture(e.pointerId);}catch(_){}});

  /* ---- схема балки и эпюры M, Q ---- */
  const PAD=46;
  function support(ctx,x,y,roller){
    ctx.strokeStyle=C.ink;ctx.fillStyle=C.ink;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-9,y+15);ctx.lineTo(x+9,y+15);ctx.closePath();ctx.stroke();
    ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill();
    if(roller){
      const r=2.6,cy=y+15+r,gy=cy+r;
      [-5,5].forEach(dx=>{
        ctx.beginPath();ctx.arc(x+dx,cy,r,0,7);ctx.fillStyle=C.card;ctx.fill();
        ctx.strokeStyle=C.ink;ctx.stroke();
      });
      ctx.beginPath();ctx.moveTo(x-11,gy);ctx.lineTo(x+11,gy);ctx.stroke();
      for(let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(x+i*5,gy);ctx.lineTo(x+i*5-4,gy+4);ctx.stroke();}
    }else{
      for(let i=-1;i<=2;i++){ctx.beginPath();ctx.moveTo(x+i*5-1,y+15);ctx.lineTo(x+i*5-6,y+21);ctx.stroke();}
    }
  }
  function drawBeam(t){
    const c=canv.beam,ctx=ctxs.beam,w=c._w,h=c._h;if(!w)return;
    ctx.clearRect(0,0,w,h);
    const iw=w-2*PAD;if(iw<60)return;
    const M=MODEL,beamY=64,mBase=118,mDepth=50,qBase=216,qAmp=24;
    ctx.strokeStyle='rgba(224,74,23,.55)';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(PAD,18);ctx.lineTo(w-PAD,18);ctx.stroke();
    const off=reduced?4:(t*.014)%12,n=Math.max(6,Math.floor(iw/26));
    ctx.strokeStyle=C.acc;ctx.fillStyle=C.acc;ctx.lineWidth=1.3;
    for(let i=0;i<=n;i++){
      const x=PAD+iw*i/n,a=off<2?off/2:off>10?(12-off)/2:1;
      ctx.globalAlpha=.35+.6*a;
      ctx.beginPath();ctx.moveTo(x,21+off);ctx.lineTo(x,45+off);ctx.stroke();
      arrow(ctx,x,49+off,0,1,4.5);
    }
    ctx.globalAlpha=1;
    ctx.font='600 10.5px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='center';ctx.fillStyle=C.acc;
    ctx.fillText('q'+(state.sw?'+g':'')+' = '+fmt(M.qEff,1)+' кН/м',w/2,12);
    ctx.fillStyle=C.paper2;ctx.fillRect(PAD-6,beamY-4,iw+12,8);
    ctx.strokeStyle=C.ink;ctx.lineWidth=1.5;ctx.strokeRect(PAD-6,beamY-4,iw+12,8);
    support(ctx,PAD,beamY+4,false);support(ctx,w-PAD,beamY+4,true);
    ctx.strokeStyle=C.ink2;ctx.fillStyle=C.ink2;ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(PAD,98);ctx.lineTo(w-PAD,98);ctx.stroke();
    arrow(ctx,PAD,98,-1,0);arrow(ctx,w-PAD,98,1,0);
    ctx.font='10px "IBM Plex Mono",Consolas,monospace';
    ctx.fillText('l = '+fmt(state.L,1)+' м',w/2,94);
    ctx.textAlign='left';ctx.fillStyle=C.ink2;ctx.font='600 9px "IBM Plex Mono",Consolas,monospace';
    ctx.fillText('M · кН·м',PAD,112);
    ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(PAD,mBase);ctx.lineTo(w-PAD,mBase);ctx.stroke();
    ctx.beginPath();ctx.moveTo(PAD,mBase);
    for(let i=0;i<=60;i++){const f=i/60;ctx.lineTo(PAD+iw*f,mBase+4*f*(1-f)*mDepth);}
    ctx.lineTo(w-PAD,mBase);ctx.closePath();ctx.fillStyle='rgba(44,93,158,.16)';ctx.fill();
    ctx.strokeStyle=C.blue;ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<=60;i++){const f=i/60,x=PAD+iw*f,y=mBase+4*f*(1-f)*mDepth;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}
    ctx.stroke();
    ctx.fillStyle=C.blue;ctx.font='600 10px "IBM Plex Mono",Consolas,monospace';ctx.textAlign='center';
    ctx.fillText(fmt(M.Mmax/1e6,1),w/2,mBase+mDepth+13);
    ctx.textAlign='left';ctx.fillStyle=C.ink2;ctx.font='600 9px "IBM Plex Mono",Consolas,monospace';
    ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(PAD,qBase);ctx.lineTo(w-PAD,qBase);ctx.stroke();
    ctx.beginPath();ctx.moveTo(PAD,qBase-qAmp);ctx.lineTo(w-PAD,qBase+qAmp);ctx.lineTo(w-PAD,qBase);ctx.lineTo(PAD,qBase);ctx.closePath();
    ctx.fillStyle='rgba(47,125,79,.14)';ctx.fill();
    ctx.strokeStyle=C.green;ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(PAD,qBase-qAmp);ctx.lineTo(w-PAD,qBase+qAmp);ctx.stroke();
    ctx.fillStyle=C.green;ctx.font='600 9.5px "IBM Plex Mono",Consolas,monospace';
    ctx.textAlign='left';ctx.fillText('+'+fmt(M.Qmax/1e3,1),PAD+2,qBase-qAmp-4);
    ctx.textAlign='right';ctx.fillText('−'+fmt(M.Qmax/1e3,1),w-PAD-2,qBase+qAmp+11);
    ctx.textAlign='left';ctx.fillStyle=C.ink2;ctx.font='600 9px "IBM Plex Mono",Consolas,monospace';
    ctx.fillText('Q · кН',PAD,qBase+qAmp+4);
    const mx=PAD+iw*state.xFrac;
    ctx.save();ctx.setLineDash([4,4]);ctx.strokeStyle=C.acc;ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(mx,20);ctx.lineTo(mx,250);ctx.stroke();ctx.restore();
    if(!reduced){ctx.strokeStyle='rgba(224,74,23,.35)';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(mx,beamY,9+2.5*Math.sin(t/300),0,7);ctx.stroke();}
    ctx.beginPath();ctx.arc(mx,beamY,5,0,7);ctx.fillStyle=C.card;ctx.fill();
    ctx.strokeStyle=C.acc;ctx.lineWidth=2;ctx.stroke();
  }
  let beamDrag=false;
  function beamSet(e){
    const r=canv.beam.getBoundingClientRect();
    state.xFrac=clamp((e.clientX-r.left-PAD)/Math.max(1,r.width-2*PAD),0,1);
    els.xSlider.value=Math.round(state.xFrac*1000);scheduleUpdate();
  }
  canv.beam.addEventListener('pointerdown',e=>{beamDrag=true;try{canv.beam.setPointerCapture(e.pointerId);}catch(_){}beamSet(e);});
  canv.beam.addEventListener('pointermove',e=>{if(beamDrag)beamSet(e);});
  canv.beam.addEventListener('pointerup',()=>beamDrag=false);
  canv.beam.addEventListener('pointercancel',()=>beamDrag=false);

  /* ---- поля: границы, запись, чтение, проверка ---- */
  function effMax(f){
    let mx=f.max;
    if(f.k==='t'&&isFinite(state.h))mx=Math.min(mx,(state.h-20)/2);
    if(f.k==='s'&&isFinite(state.b))mx=Math.min(mx,state.b-10);
    if(!isFinite(mx))mx=f.max;
    mx=Math.round(Math.floor(mx/f.sstep+1e-9)*f.sstep*1e4)/1e4;
    return clamp(mx,f.min,f.max);
  }
  function syncAttrs(f){
    const u=els[f.u].value,k=f.from(1,u),el=els[f.n],mx=effMax(f);
    el.min=trim(f.min*k);el.max=trim(mx*k);
    el.step=String(Math.max(1e-4,Number((f.step*k).toPrecision(2))));
    const sl=els[f.slider];
    sl.min=f.min;sl.max=mx;sl.step=f.sstep;
    els[f.sc[0]].textContent=trim(f.min*k)+' '+u;
    els[f.sc[1]].textContent=trim(mx*k)+' '+u;
  }
  function writeInputs(){
    FLD.forEach(f=>{
      const el=els[f.n];
      if(document.activeElement===el)return;
      el.value=trim(f.from(state[f.k],els[f.u].value));
    });
  }
  function writeSliders(){
    FLD.forEach(f=>{
      const sl=els[f.slider],v=state[f.k],u=els[f.u].value,mx=effMax(f);
      sl.max=trim(mx);
      els[f.n].max=trim(f.from(mx,u));
      els[f.sc[1]].textContent=trim(f.from(mx,u))+' '+u;
      if(!isFinite(v))return;
      const cv=clamp(v,f.min,mx);
      sl.value=cv;
      const p=clamp((cv-f.min)/Math.max(1e-9,mx-f.min)*100,0,100);
      sl.style.background='linear-gradient(90deg,var(--acc) 0 '+p+'%,var(--paper2) '+p+'% 100%)';
      sl.setAttribute('aria-valuetext',trim(v)+' '+f.base);
      sl.setAttribute('aria-valuemax',trim(mx));
    });
    const p=state.xFrac*100;
    els.xSlider.style.background='linear-gradient(90deg,var(--acc) 0 '+p+'%,var(--paper2) '+p+'% 100%)';
    els.xSlider.setAttribute('aria-valuetext',fmt(state.xFrac*state.L,2)+' м');
  }
  function readInputs(){
    FLD.forEach(f=>{state[f.k]=f.to(parseFloat(els[f.n].value),els[f.u].value);});
  }
  function crossClamp(){
    let msg='';
    if(isFinite(state.h)&&isFinite(state.t)){
      const tMax=(state.h-20)/2;
      if(state.t>tMax){state.t=Math.max(3,Math.floor(tMax*2)/2);
        els.inT.value=trim(fromMm(state.t,els.uT.value));
        msg+='Толщина полки t уменьшена под высоту h. ';}
    }
    if(isFinite(state.b)&&isFinite(state.s)){
      const sMax=state.b-10;
      if(state.s>sMax){state.s=Math.max(2,Math.floor(sMax*2)/2);
        els.inS.value=trim(fromMm(state.s,els.uS.value));
        msg+='Толщина стенки s уменьшена под ширину b. ';}
    }
    return msg;
  }
  function validate(){
    const errs=[];
    FLD.forEach(f=>{
      const v=state[f.k],el=els[f.n];
      const ok=isFinite(v)&&v>=f.min&&v<=f.max;
      el.setAttribute('aria-invalid',ok?'false':'true');
      if(!ok)errs.push(f.sym+': '+trim(f.min)+'…'+trim(f.max)+' '+f.base);
    });
    if(isFinite(state.h)&&isFinite(state.t)&&2*state.t>state.h-20)errs.push('геометрия: 2·t ≤ h − 20 мм');
    if(isFinite(state.b)&&isFinite(state.s)&&state.s>state.b-10)errs.push('геометрия: s ≤ b − 10 мм');
    return errs;
  }

  /* ---- обновление ---- */
  function redrawStatic(){LAYOUT=computeLayout();drawHeat();drawSig();drawTau();drawBar();drawOverlay();}
  function updateSteelNote(){
    const Ry=getRy();
    els.steelNote.innerHTML='E = '+fmt(state.E,3)+' ГПа, ν = 0.3 (сталь '+steelName(state.steel)+
      ', R<sub>y</sub> = '+Ry+' МПа) · СП 16.13330.2017, табл. В.3';
  }
  function updateAll(){
    readInputs();
    const clampMsg=crossClamp();
    const errs=validate();
    writeSliders();
    if(errs.length){
      els.valNote.className='note bad';
      els.valNote.textContent='Проверьте данные: '+errs.join('; ')+(clampMsg?' '+clampMsg:'');
      return;
    }
    writeInputs();
    els.valNote.className=clampMsg?'note warn':'note';
    els.valNote.textContent=clampMsg||'';
    MODEL=compute(state);
    const Ry=getRy(),Rs=.58*Ry;
    const util=MODEL.eqMax/Ry,utilT=MODEL.tauMax/Rs;
    els.rM.textContent=fmt(mFromNmm(MODEL.Mmax,els.rMUnit.value),2);
    els.rQ.textContent=fmt(forceFromN(MODEL.Qmax,els.rQUnit.value),2);
    els.rSig.textContent=fmt(stressFromMPa(MODEL.sigmaMax,els.rSigUnit.value),2);
    els.rTau.textContent=fmt(stressFromMPa(MODEL.tauMax,els.rTauUnit.value),2);
    els.rEq.textContent=fmt(stressFromMPa(MODEL.eqMax,els.rEqUnit.value),2);
    els.rMx.textContent=fmt(MODEL.Mx/1e6,2)+' кН·м';
    els.rQx.textContent=fmt(MODEL.Qx/1e3,2)+' кН';
    els.rI.textContent=fmt(MODEL.I/1e4,0)+' см⁴';
    els.rW.textContent=fmt(MODEL.W/1e3,1)+' см³';
    els.rS.textContent=fmt(MODEL.Smax/1e3,1)+' см³';
    els.rA.textContent=fmt(MODEL.A/100,2)+' см²';
    els.rMass.textContent=fmt(MODEL.A*.00785,1)+' кг/м';
    const bad=util>=1||utilT>=1,warn=!bad&&(util>=.9||utilT>=.9);
    els.resEq.className='res'+(util>=1?' danger':'');
    els.rEq.className='v'+(util>=1?' exceed':'');
    els.condBox.className='cond '+(bad?'cond-bad':warn?'cond-warn':'cond-ok');
    els.condTitle.textContent=bad?'Перенапряжение — увеличьте сечение':warn?'Работа близка к пределу текучести':'Прочность обеспечена';
    els.condText.innerHTML='σ<sub>экв,max</sub> = '+fmt(MODEL.eqMax,1)+' МПа '+
      (util>=1?'&gt;':'≤')+' R<sub>y</sub> = '+Ry+' МПа · использование '+fmt(util*100,0); //+'%'+
      //(MODEL.eqMax>0?' · опасная точка y = ±'+fmt(MODEL.yEq,0)+' мм':'');
    els.utilFill.style.width=clamp(util*100,0,100)+'%';
    els.condNote.innerHTML='τ<sub>max</sub> = '+fmt(MODEL.tauMax,1)+' МПа '+
      (utilT>=1?'&gt;':'≤')+' R<sub>s</sub> = 0.58·R<sub>y</sub> = '+fmt(Rs,0)+' МПа · использование '+fmt(utilT*100,0)+'%';
    els.gNote.textContent=state.sw?'+ собственный вес g = '+fmt(MODEL.g,2)+' кН/м добавлен к нагрузке'
      :'γ = 7850 кг/м³ · собственный вес выключен';
    els.xVal.textContent='x = '+fmt(state.xFrac*state.L,2)+' м';
    els.btnMid.classList.toggle('active',Math.abs(state.xFrac-.5)<.005);
    els.btnSup.classList.toggle('active',state.xFrac<.005||state.xFrac>.995);
    updateSteelNote();
    state.probeY=clamp(state.probeY,-state.h/2+1,state.h/2-1);
    state.probeX=clamp(state.probeX,-MODEL.wid(state.probeY)/2+1,MODEL.wid(state.probeY)/2-1);
    renderSketch();redrawStatic();updateProbeCard();
  }
  let dirty=false;
  function scheduleUpdate(){dirty=true;}

  /* ---- события полей и ползунков ---- */
  const tuneTimers={};
  FLD.forEach(f=>{
    const sl=els[f.slider],fld=els[f.fld],leg=f.leg?els[f.leg]:null;
    els[f.n].addEventListener('input',()=>{
      scheduleUpdate();
    });
    els[f.u].addEventListener('change',()=>{syncAttrs(f);writeInputs();scheduleUpdate();});
    const tune=()=>{
      fld.classList.add('tuning');
      if(leg)leg.classList.add('flash');
      clearTimeout(tuneTimers[f.k]);
      tuneTimers[f.k]=setTimeout(()=>{fld.classList.remove('tuning');if(leg)leg.classList.remove('flash');},500);
    };
    sl.addEventListener('input',()=>{
      const v=parseFloat(sl.value);
      if(!isFinite(v))return;
      state[f.k]=v;
      els[f.n].value=trim(f.from(v,els[f.u].value));
      tune();scheduleUpdate();
    });
    sl.addEventListener('pointerdown',tune);
    sl.addEventListener('keydown',tune);
    sl.addEventListener('blur',()=>{fld.classList.remove('tuning');if(leg)leg.classList.remove('flash');});
  });
  [els.rMUnit,els.rQUnit,els.rSigUnit,els.rTauUnit,els.rEqUnit].forEach(el=>el.addEventListener('change',scheduleUpdate));
  els.steel.addEventListener('change',()=>{state.steel=els.steel.value;scheduleUpdate();});
  els.elasticModulus.addEventListener('input',()=>{
    const value=parseFloat(els.elasticModulus.value);
    state.E=isFinite(value)&&value>0?Math.min(value,1000):DEFAULTS.E;
    scheduleUpdate();
  });
  els.sw.addEventListener('change',()=>{state.sw=els.sw.checked;scheduleUpdate();});
  els.xSlider.addEventListener('input',()=>{state.xFrac=els.xSlider.value/1000;scheduleUpdate();});
  els.btnMid.addEventListener('click',()=>{state.xFrac=.5;els.xSlider.value=500;scheduleUpdate();});
  els.btnSup.addEventListener('click',()=>{state.xFrac=0;els.xSlider.value=0;scheduleUpdate();});
  document.querySelectorAll('#compTabs .tab-btn').forEach(b=>b.addEventListener('click',()=>{
    if(state.comp===b.dataset.comp)return;
    state.comp=b.dataset.comp;
    document.querySelectorAll('#compTabs .tab-btn').forEach(x=>x.classList.toggle('active',x===b));
    canv.heat.classList.add('swap');
    setTimeout(()=>{redrawStatic();canv.heat.classList.remove('swap');},reduced?0:110);
  }));
  els.btnDims.addEventListener('click',()=>{state.dims=!state.dims;
    els.btnDims.classList.toggle('active',state.dims);els.btnDims.setAttribute('aria-pressed',state.dims);redrawStatic();});
  els.btnReset.addEventListener('click',()=>{
    Object.assign(state,DEFAULTS);state.probeY=-(state.h/2-state.t)+.5;state.probeX=0;
    els.uH.value=els.uB.value=els.uS.value=els.uT.value='мм';els.uL.value='м';els.uQ.value='кН/м';
    els.rMUnit.value='кН·м';els.rQUnit.value='кН';
    els.rSigUnit.value=els.rTauUnit.value=els.rEqUnit.value='МПа';
    FLD.forEach(syncAttrs);writeInputs();
    els.steel.value='C345';els.sw.checked=false;els.xSlider.value=500;
    els.elasticModulus.value=DEFAULTS.E;
    document.querySelectorAll('#compTabs .tab-btn').forEach(x=>x.classList.toggle('active',x.dataset.comp==='sigma'));
    els.btnDims.classList.add('active');
    els.btnDims.setAttribute('aria-pressed','true');
    FLD.forEach(f=>{els[f.fld].classList.remove('tuning');if(f.leg)els[f.leg].classList.remove('flash');});
    scheduleUpdate();
  });

  /* ---- экспорт ---- */
  function download(blob,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  els.btnReport.addEventListener('click',()=>{
    const M=MODEL,Ry=getRy(),s=probeStress();
    const lines=[
      'РАСЧЁТ НАПРЯЖЕНИЙ В СЕЧЕНИИ ДВУТАВРА — СтройМетодичка','='.repeat(56),
      'Дата: '+new Date().toLocaleString('ru-RU'),
      'Схема: шарнирно-опёртая балка, равномерная нагрузка','',
      'ИСХОДНЫЕ ДАННЫЕ',
      '  h = '+trim(state.h)+' мм · b = '+trim(state.b)+' мм · s = '+trim(state.s)+' мм · t = '+trim(state.t)+' мм',
      '  hw = '+trim(state.h-2*state.t)+' мм · l = '+fmt(state.L,2)+' м · q = '+fmt(state.q,1)+' кН/м'+
        (state.sw?' + собств. вес '+fmt(M.g,2)+' кН/м':''),
      '  Сталь '+steelName(state.steel)+' · E = '+fmt(state.E,3)+' ГПа · Ry = '+Ry+' МПа (СП 16.13330.2017, табл. В.3)','',
      'ГЕОМЕТРИЧЕСКИЕ ХАРАКТЕРИСТИКИ',
      '  A = '+fmt(M.A/100,2)+' см² · масса '+fmt(M.A*.00785,1)+' кг/м',
      '  Ix = '+fmt(M.I/1e4,0)+' см⁴ · Wx = '+fmt(M.W/1e3,1)+' см³ · Sx = '+fmt(M.Smax/1e3,1)+' см³','',
      'УСИЛИЯ',
      '  Mmax = q·l²/8 = '+fmt(M.Mmax/1e6,2)+' кН·м (середина пролёта)',
      '  Qmax = q·l/2 = '+fmt(M.Qmax/1e3,2)+' кН (опоры)',
      '  В сечении x = '+fmt(state.xFrac*state.L,2)+' м: M = '+fmt(M.Mx/1e6,2)+' кН·м, Q = '+fmt(M.Qx/1e3,2)+' кН','',
      'НАПРЯЖЕНИЯ (огибающая max M, max Q)',
      '  σmax = '+fmt(M.sigmaMax,1)+' МПа · τmax = '+fmt(M.tauMax,1)+' МПа',
      '  σэкв,max = '+fmt(M.eqMax,1)+' МПа (y = ±'+fmt(M.yEq,0)+' мм)',
      '  σ1,max = '+fmt(M.s1Max,1)+' МПа · σ3,min = −'+fmt(M.s3Max,1)+' МПа','',
      'ТОЧКА СЕЧЕНИЯ (курсор)',
      '  y = '+fmt(state.probeY,0)+' мм: σ = '+sgn(s.sg,1)+' · τ = '+fmt(Math.abs(s.t),1)+' · σэкв = '+fmt(s.eq,1)+' МПа','',
      'ПРОВЕРКА ПРОЧНОСТИ',
      '  σэкв,max / Ry = '+fmt(M.eqMax/Ry*100,1)+'% '+(M.eqMax<=Ry?'— выполнено':'— НЕ выполнено'),
      '  τmax / Rs = '+fmt(M.tauMax/(.58*Ry)*100,1)+'% '+(M.tauMax<=.58*Ry?'— выполнено':'— НЕ выполнено'),
      '  Вывод: '+els.condTitle.textContent,'',
      'Формулы: σ = M·y/Ix; τ = Q·Sx(y)/(Ix·b(y)); σэкв = √(σ²+3τ²);',
      '         σ1,3 = σ/2 ± √((σ/2)²+τ²). Упругая стадия, γc = 1.'
    ];
    download(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}),'raschet-dvutavr.txt');
  });
  els.btnPng.addEventListener('click',()=>{
    const W=1180,H=860,oc=document.createElement('canvas');oc.width=W;oc.height=H;
    const ctx=oc.getContext('2d');
    ctx.fillStyle=C.paper;ctx.fillRect(0,0,W,H);
    ctx.strokeStyle=C.ink;ctx.lineWidth=1.5;ctx.strokeRect(12.5,12.5,W-25,H-25);
    ctx.fillStyle=C.ink;ctx.font='700 24px Oswald,"Arial Narrow",sans-serif';ctx.textAlign='left';
    ctx.fillText('ДВУТАВР — ПОЛЕ НАПРЯЖЕНИЙ В СЕЧЕНИИ',40,52);
    ctx.fillStyle=C.acc;ctx.fillRect(40,64,64,4);
    const comp=COMPS[state.comp];
    ctx.fillStyle=C.ink2;ctx.font='500 13px "IBM Plex Sans","Segoe UI",sans-serif';
    ctx.fillText(comp.name+' · x = '+fmt(state.xFrac*state.L,2)+' м · M = '+fmt(MODEL.Mx/1e6,1)+' кН·м · Q = '+fmt(MODEL.Qx/1e3,1)+' кН',40,90);
    const hw2=660,hh=Math.min(660,hw2*canv.heat._h/Math.max(1,canv.heat._w));
    ctx.drawImage(canv.heat,40,110,hw2,hh);
    ctx.drawImage(canv.bar,710,110,90,hh);
    const M=MODEL,Ry=getRy();
    const info=[['Сечение',trim(state.h)+'×'+trim(state.b)+' · s='+trim(state.s)+' · t='+trim(state.t)+' мм'],
      ['Пролёт / нагрузка',fmt(state.L,1)+' м / '+fmt(M.qEff,1)+' кН/м'],
      ['Mmax · Qmax',fmt(M.Mmax/1e6,1)+' кН·м · '+fmt(M.Qmax/1e3,1)+' кН'],
      ['Ix · Wx',fmt(M.I/1e4,0)+' см⁴ · '+fmt(M.W/1e3,0)+' см³'],
      ['σmax',fmt(M.sigmaMax,1)+' МПа'],['τmax',fmt(M.tauMax,1)+' МПа'],
      ['σэкв,max',fmt(M.eqMax,1)+' МПа'],['Использование Ry',fmt(M.eqMax/Ry*100,0)+'%']];
    let y=140;ctx.font='600 13px "IBM Plex Mono",Consolas,monospace';
    info.forEach(pair=>{ctx.fillStyle=C.ink2;ctx.fillText(pair[0],830,y);ctx.fillStyle=C.ink;ctx.fillText(pair[1],830,y+19);y+=52;});
    ctx.fillStyle=M.eqMax<=Ry?C.green:C.danger;ctx.font='700 14px "IBM Plex Sans",sans-serif';
    ctx.fillText(M.eqMax<=Ry?'Прочность обеспечена':'Перенапряжение',830,y+6);
    ctx.fillStyle=C.ink2;ctx.font='500 12px "IBM Plex Mono",Consolas,monospace';
    ctx.fillText('σ = M·y/Ix · τ = Q·Sx/(Ix·b) · σэкв = √(σ²+3τ²) · СП 16.13330.2017',40,H-34);
    oc.toBlob(b=>{if(b)download(b,'dvutavr-pole-napryazheniy.png');});
  });

  /* ---- resize ---- */
  const ro=new ResizeObserver(()=>{
    const changed=fit(canv.heat)|fit(canv.probe);
    fit(canv.sig);fit(canv.tau);fit(canv.bar);fit(canv.beam);
    if(changed||!LAYOUT)redrawStatic();else{drawSig();drawTau();drawBar();drawOverlay();}
  });
  ['#wrapHeat','#wrapSig','#wrapTau','#wrapBar','#wrapBeam'].forEach(s=>{const n=$(s);if(n)ro.observe(n);});

  /* ---- формулы: KaTeX для всего документа, с запасным plain-текстом ---- */
  function renderFormulas(){
    if(document.body.dataset.mathRendered)return;
    if(window.renderMathInElement){
      try{
        window.renderMathInElement(document.body,{delimiters:[
          {left:'$$',right:'$$',display:true},
          {left:'\\[',right:'\\]',display:true},
          {left:'$',right:'$',display:false},
          {left:'\\(',right:'\\)',display:false}
        ],throwOnError:false});
        document.body.dataset.mathRendered='1';
      }catch(e){plainFormulas();}
    }
  }
  function plainFormulas(){
    if(document.body.dataset.mathRendered)return;
    document.querySelectorAll('[data-plain]').forEach(el=>{el.textContent=el.dataset.plain;});
    document.body.dataset.mathRendered='1';
  }
  window.addEventListener('load',()=>{renderFormulas();setTimeout(()=>{if(!document.body.dataset.mathRendered)plainFormulas();},1200);});
  setTimeout(()=>{renderFormulas();if(!document.body.dataset.mathRendered&&!window.renderMathInElement)plainFormulas();},1800);

  /* ---- единый цикл: коалесцируем пересчёт, рисуем схему ---- */
  function loop(t){
    if(dirty){dirty=false;updateAll();}
    drawBeam(t);
    requestAnimationFrame(loop);
  }

  /* ---- старт ---- */
  state.probeY=-(state.h/2-state.t)+.5;
  FLD.forEach(syncAttrs);
  fit(canv.heat);fit(canv.probe);fit(canv.sig);fit(canv.tau);fit(canv.bar);fit(canv.beam);
  updateAll();renderFormulas();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{redrawStatic();});
  requestAnimationFrame(loop);
}
})();
