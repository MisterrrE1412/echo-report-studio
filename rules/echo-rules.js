/* echo-rules.js — pure rule engine for Echo Report Studio (no DOM access).
 * Covers: input consistency checks, aortic stenosis grading with AVA–gradient discordance,
 * mitral stenosis grading with pressure half-time exclusion, chamber area labels, mixed valve note.
 * References: EACVI/ASE 2017 aortic stenosis; EAE/ASE 2009 valve stenosis; ACC/AHA 2020 valvular heart disease;
 * ASE 2015 chamber quantification; ESC/EACTS 2025 (CT calcium thresholds).
 * This file is inlined into index.html between the markers "ECHO-RULES:BEGIN" / "ECHO-RULES:END";
 * tests/inline-sync.test.js checks that both copies are identical.
 */
/* ECHO-RULES:BEGIN */
(function(root){
 'use strict';
 const ok=x=>typeof x==='number'&&Number.isFinite(x);
 const pos=x=>ok(x)&&x>0;
 const f=(x,d=1)=>String(Number(Number(x).toFixed(d)));
 const RANK={None:0,Sclerosis:0,Mild:1,Moderate:2,Severe:3};
 const SEV_RANK={'':0,Trace:0,Trivial:0,Mild:1,'Mild to moderate':1.5,Moderate:2,'Moderate to severe':2.5,Severe:3};

 /* ---------------- 1. Consistency checks ---------------- */
 /* d: {asPresent, asSeverity, vmax (m/s), peak (mmHg), mean, lvotVti, avVti, lvotVmax (m/s), dvi, ef, svi} */
 const W=(id,level,field,en,ms,fields)=>({id,level,field,fields:fields||(field?[field]:[]),msg:en,ms});
 function checkAS(d){
  const w=[];
  if(!d.asPresent)return w;
  if(pos(d.vmax)&&pos(d.peak)){
   const exp=4*d.vmax*d.vmax;const diff=Math.abs(d.peak-exp)/exp;
   if(diff>0.20)w.push(W('as-peak-vmax','block','avstenvmax',
    'AV peak gradient '+f(d.peak,0)+' mmHg does not match 4 × Vmax² ('+f(exp,0)+' mmHg from Vmax '+f(d.vmax,2)+' m/s; '+f(diff*100,0)+'% difference). Check that Vmax is the AV (CW) velocity, not the LVOT velocity.',
    'Peak gradient AV '+f(d.peak,0)+' mmHg tidak sepadan dengan 4 × Vmax² ('+f(exp,0)+' mmHg daripada Vmax '+f(d.vmax,2)+' m/s; beza '+f(diff*100,0)+'%). Pastikan Vmax ialah velocity AV (CW), bukan velocity LVOT.',['avstenvmax','avstenpeak']));
  }
  if(pos(d.lvotVti)&&pos(d.avVti)&&d.lvotVti>=d.avVti)w.push(W('as-lvot-vti','block','calcLvotVti','LVOT VTI ('+f(d.lvotVti,1)+' cm) must be lower than AV VTI ('+f(d.avVti,1)+' cm).','LVOT VTI ('+f(d.lvotVti,1)+' cm) mesti lebih rendah daripada AV VTI ('+f(d.avVti,1)+' cm).',['calcLvotVti','calcAvVti']));
  if(pos(d.lvotVmax)&&pos(d.vmax)&&d.lvotVmax>=d.vmax)w.push(W('as-lvot-v','block','avstenvmax','LVOT velocity ('+f(d.lvotVmax,2)+' m/s) must be lower than AV velocity ('+f(d.vmax,2)+' m/s).','Velocity LVOT ('+f(d.lvotVmax,2)+' m/s) mesti lebih rendah daripada velocity AV ('+f(d.vmax,2)+' m/s).'));
  if(pos(d.dvi)&&d.dvi>=1)w.push(W('as-dvi','block','avstendvi','DVI '+f(d.dvi,2)+' is ≥1: LVOT and AV velocities/VTIs are probably swapped.','DVI '+f(d.dvi,2)+' ≥1: velocity/VTI LVOT dan AV mungkin tertukar.'));
  if(pos(d.vmax)&&d.vmax<2.0&&['Mild','Moderate','Severe'].includes(d.asSeverity))w.push(W('as-low-vmax','block','avstenvmax','AV Vmax '+f(d.vmax,2)+' m/s is below 2.0 m/s but a stenosis grade ('+d.asSeverity.toLowerCase()+') is selected.','AV Vmax '+f(d.vmax,2)+' m/s di bawah 2.0 m/s tetapi gred stenosis ('+d.asSeverity.toLowerCase()+') dipilih.'));
  const miss=[],ids=[];if(!ok(d.ef)){miss.push('LVEF');ids.push('ef');}if(!pos(d.svi)){miss.push('SVi');ids.push('avstensvi');}if(!pos(d.lvotVti)){miss.push('LVOT VTI');ids.push('calcLvotVti');}if(!pos(d.avVti)){miss.push('AV VTI');ids.push('calcAvVti');}
  if(miss.length)w.push(W('as-missing','block',ids[0]==='avstensvi'?'calcLvotVti':ids[0],'Aortic stenosis: required field'+(miss.length>1?'s':'')+' missing — '+miss.join(', ')+'.','Aortic stenosis: medan wajib belum diisi — '+miss.join(', ')+'.',ids));
  return w;
 }

 /* ---------------- 1b. General plausibility and consistency checks (A1–A5) ---------------- */
 /* Plausible adult ranges in the app's base units. Values outside are almost always a unit or typing error. */
 const RANGES={
  height:['Height','cm',100,230],weight:['Weight','kg',25,300],hr:['Heart rate','bpm',25,220],sbp:['Systolic BP','mmHg',50,280],dbp:['Diastolic BP','mmHg',20,160],
  ef:['LVEF','%',5,90],efLow:['LVEF (lower)','%',5,90],efHigh:['LVEF (upper)','%',5,90],lvEdv:['LV EDV','mL',20,600],lvEsv:['LV ESV','mL',5,500],
  ivsd:['IVSd','cm',0.4,3.5],lvidd:['LVIDd','cm',2,9],lvpwd:['LVPWd','cm',0.4,3.5],maxwall:['Maximum wall thickness','mm',5,50],
  tapse:['TAPSE','cm',0.4,4],sprime:['RV S′','cm/s',3,25],fac:['RV FAC','%',5,75],rvBasal:['RV basal diameter','cm',1.5,7],rvMid:['RV mid diameter','cm',1,6.5],
  ivc:['IVC diameter','cm',0.3,4],laArea:['LA area','cm²',5,70],raArea:['RA area','cm²',5,60],lavol:['LA volume','mL',10,400],laviDirect:['LAVI','mL/m²',8,200],
  e:['Mitral E','cm/s',15,250],a:['Mitral A','cm/s',10,200],sept:['Septal e′','cm/s',1.5,25],lat:['Lateral e′','cm/s',1.5,30],dt:['Deceleration time','ms',50,500],
  tr:['TR Vmax','cm/s',100,650],trGradient:['TR gradient','mmHg',3,170],rap:['RAP','mmHg',0,30],paspDirect:['PASP','mmHg',10,150],
  avstenvmax:['AV Vmax','m/s',0.5,7],avstenpeak:['AV peak gradient','mmHg',2,200],avstenmean:['AV mean gradient','mmHg',1,130],avstenarea:['AVA','cm²',0.2,5],avstendvi:['DVI','',0.05,1.2],avstensvi:['SVi','mL/m²',8,120],
  calcLvotD:['LVOT diameter','cm',1.2,3.2],calcLvotVti:['LVOT VTI','cm',5,45],calcAvVti:['AV VTI','cm',8,200],
  mvstenmean:['MV mean gradient','mmHg',0.5,40],mvstenarea:['MVA','cm²',0.3,6],mvstenpht:['MV pressure half-time','ms',30,500],
  mvregvc:['MR vena contracta','cm',0.05,1.5],avregvc:['AR vena contracta','cm',0.05,1.5],tvregvc:['TR vena contracta','cm',0.05,2.5],
  mvregeroa:['MR EROA','cm²',0.01,1.5],avregeroa:['AR EROA','cm²',0.01,1],tvregeroa:['TR EROA','cm²',0.01,3],
  mvregrvol:['MR regurgitant volume','mL',1,250],avregrvol:['AR regurgitant volume','mL',1,250],tvregrvol:['TR regurgitant volume','mL',1,250],
  avregpht:['AR pressure half-time','ms',50,1500],calcMrPisaR:['MR PISA radius','cm',0.1,1.6],calcMrVa:['MR aliasing velocity','cm/s',10,90],calcMrVmax:['MR peak velocity','m/s',2,8],calcMrVti:['MR VTI','cm',30,300],
  calcTrPisaR:['TR PISA radius','cm',0.1,2],calcTrVa:['TR aliasing velocity','cm/s',10,90],calcTrVti:['TR VTI','cm',10,200],calcArPisaR:['AR PISA radius','cm',0.1,1.5],calcArVa:['AR aliasing velocity','cm/s',10,90],calcArVmax:['AR peak velocity','m/s',2,7],calcArVti:['AR VTI','cm',50,400],
  lvotrest:['LVOT velocity','m/s',0.3,7],pvstenvmax:['PV Vmax','m/s',0.4,7],gaRoot:['Aortic root','cm',1.5,7],gaAscending:['Ascending aorta','cm',1.5,7]
 };
 const BM_LABEL={Height:'Tinggi',Weight:'Berat','Heart rate':'Kadar jantung','Systolic BP':'BP sistolik','Diastolic BP':'BP diastolik'};
 function checkRanges(d){
  const w=[];
  for(const [id,[label,unit,lo,hi]]of Object.entries(RANGES)){
   const x=d[id];if(!ok(x)||x===0)continue;if(x>=lo&&x<=hi)continue;
   let guess=null;for(const k of [100,10,0.1,0.01]){const y=x*k;if(y>=lo&&y<=hi){guess=y;break;}}
   const u=unit?' '+unit:'';const lb=BM_LABEL[label]||label;
   w.push(W('range-'+id,'block',id,
    label+' '+f(x,3)+u+' is outside the plausible range ('+f(lo,2)+'–'+f(hi,2)+u+') — check the unit'+(guess!==null?' (did you mean '+f(guess,3)+u+'?)':'')+'.',
    lb+' '+f(x,3)+u+' di luar julat munasabah ('+f(lo,2)+'–'+f(hi,2)+u+') — semak unit'+(guess!==null?' (maksud '+f(guess,3)+u+'?)':'')+'.'));
  }
  return w;
 }
 const sevIdx=s=>({Trace:0,Trivial:0,Mild:1,'Mild to moderate':1.5,Moderate:2,'Moderate to severe':2.5,Severe:3})[s];
 /* ASE 2017 quantitative cut-offs [mild-below, severe-at-or-above]; PHT is inverted. */
 const REGQ={
  mvreg:{name:['Mitral regurgitation','Mitral regurgitation'],p:{vc:[0.3,0.7],eroa:[0.2,0.4],rvol:[30,60],rf:[30,50]}},
  avreg:{name:['Aortic regurgitation','Aortic regurgitation'],p:{vc:[0.3,0.6],eroa:[0.1,0.3],rvol:[30,60],rf:[30,50],pht:[500,200,true]}},
  tvreg:{name:['Tricuspid regurgitation','Tricuspid regurgitation'],p:{vc:[0.3,0.7],eroa:[0.2,0.4],rvol:[30,45]}}
 };
 const PN={vc:'VC',eroa:'EROA',rvol:'RVol',rf:'RF',pht:'PHT'};
 function quantCategory(pre,d){
  const def=REGQ[pre];const cats=[];
  for(const [k,[a,b,inv]]of Object.entries(def.p)){const x=d[pre+k];if(!pos(x))continue;
   const c=inv?(x>a?'mild':x<b?'severe':'mid'):(x<a?'mild':x>=b?'severe':'mid');cats.push([k,x,c]);}
  return cats;
 }
 function checkConsistency(d){
  const w=[];
  /* A3. mean vs peak gradient */
  for(const [pre,nm] of [['avsten','AV'],['pvsten','PV']]){
   const pk=d[pre+'peak'],mn=d[pre+'mean'];
   if(pos(pk)&&pos(mn)){
    if(mn>=pk)w.push(W(pre+'-mean-peak','block',pre+'mean',nm+' mean gradient ('+f(mn,0)+' mmHg) cannot be equal to or higher than the peak gradient ('+f(pk,0)+' mmHg).','Mean gradient '+nm+' ('+f(mn,0)+' mmHg) tidak boleh sama atau lebih tinggi daripada peak gradient ('+f(pk,0)+' mmHg).',[pre+'mean',pre+'peak']));
    else{const r=mn/pk;if(r<0.35||r>0.8)w.push(W(pre+'-mean-ratio','warn',pre+'mean',nm+' mean/peak gradient ratio '+f(r,2)+' is unusual (expected about 0.5–0.7). Check that both come from the same traced envelope.','Nisbah mean/peak gradient '+nm+' '+f(r,2)+' luar biasa (dijangka lebih kurang 0.5–0.7). Pastikan kedua-duanya dari envelope yang sama.',[pre+'mean',pre+'peak']));}
   }
  }
  if(pos(d.pvstenvmax)&&pos(d.pvstenpeak)){const e=4*d.pvstenvmax**2,df=Math.abs(d.pvstenpeak-e)/e;if(df>0.2)w.push(W('pv-peak-vmax','block','pvstenvmax','PV peak gradient '+f(d.pvstenpeak,0)+' mmHg does not match 4 × Vmax² ('+f(e,0)+' mmHg).','Peak gradient PV '+f(d.pvstenpeak,0)+' mmHg tidak sepadan dengan 4 × Vmax² ('+f(e,0)+' mmHg).',['pvstenvmax','pvstenpeak']));}
  /* A2. LVOT diameter typical adult range */
  if(pos(d.calcLvotD)&&d.calcLvotD>=1.2&&d.calcLvotD<=3.2&&(d.calcLvotD<1.6||d.calcLvotD>2.6))
   w.push(W('lvot-d','warn','calcLvotD','LVOT diameter '+f(d.calcLvotD,2)+' cm is outside the usual adult range (1.6–2.6 cm). It is squared in the AVA/SV calculation — re-measure in zoomed PLAX, mid-systole, inner edge to inner edge.','Diameter LVOT '+f(d.calcLvotD,2)+' cm di luar julat biasa dewasa (1.6–2.6 cm). Nilai ini dikuasaduakan dalam kiraan AVA/SV — ukur semula dalam PLAX zoom, mid-systole, inner edge ke inner edge.'));
  /* A4. regurgitation: RVol = EROA × VTI; EROA = 2πr² × Va / Vmax; grade vs quantitative parameters */
  for(const [pre,vti,r,va,vm] of [['mvreg','calcMrVti','calcMrPisaR','calcMrVa','calcMrVmax'],['avreg','calcArVti','calcArPisaR','calcArVa','calcArVmax'],['tvreg','calcTrVti','calcTrPisaR','calcTrVa',null]]){
   const eroa=d[pre+'eroa'],rvol=d[pre+'rvol'],V=d[vti];const NM=REGQ[pre].name[0];
   if(pos(eroa)&&pos(rvol)&&pos(V)){const e=eroa*V,df=Math.abs(rvol-e)/e;if(df>0.25)w.push(W(pre+'-rvol','warn',pre+'rvol',NM+': regurgitant volume '+f(rvol,0)+' mL does not match EROA × VTI ('+f(eroa,2)+' × '+f(V,0)+' = '+f(e,0)+' mL).',NM+': regurgitant volume '+f(rvol,0)+' mL tidak sepadan dengan EROA × VTI ('+f(eroa,2)+' × '+f(V,0)+' = '+f(e,0)+' mL).',[pre+'rvol',pre+'eroa',vti]));}
   const vmax=vm?d[vm]:(pos(d.tr)?d.tr/100:null);
   if(pos(eroa)&&pos(d[r])&&pos(d[va])&&pos(vmax)){const e=2*Math.PI*d[r]**2*d[va]/(vmax*100),df=Math.abs(eroa-e)/e;if(df>0.25)w.push(W(pre+'-pisa','warn',pre+'eroa',NM+': EROA '+f(eroa,2)+' cm² does not match PISA (2πr² × Va / Vmax = '+f(e,2)+' cm²).',NM+': EROA '+f(eroa,2)+' cm² tidak sepadan dengan PISA (2πr² × Va / Vmax = '+f(e,2)+' cm²).',[pre+'eroa',r,va]));}
   if(d[pre+'State']==='present'){
    const sel=d[pre+'Severity'],si=sevIdx(sel);const cats=quantCategory(pre,d);
    if(si!==undefined&&cats.length){
     const allMild=cats.every(c=>c[2]==='mild'),allSev=cats.every(c=>c[2]==='severe');
     const list=cats.map(c=>PN[c[0]]+' '+f(c[1],2)).join(', ');
     if(si>=2.5&&allMild)w.push(W(pre+'-grade','block',pre+'Severity',NM+' graded '+sel.toLowerCase()+' but the quantitative parameters are in the mild range ('+list+').',NM+' digred '+sel.toLowerCase()+' tetapi parameter kuantitatif dalam julat ringan ('+list+').',[pre+'Severity',...cats.map(c=>pre+c[0])]));
     if(si<=1.5&&allSev)w.push(W(pre+'-grade','block',pre+'Severity',NM+' graded '+sel.toLowerCase()+' but the quantitative parameters are in the severe range ('+list+').',NM+' digred '+sel.toLowerCase()+' tetapi parameter kuantitatif dalam julat teruk ('+list+').',[pre+'Severity',...cats.map(c=>pre+c[0])]));
    }
   }
  }
  /* A5. TR gradient, RAP vs IVC, PASP vs TR + RAP, TR entered with "no measurable TR" */
  if(pos(d.tr)&&pos(d.trGradient)){const e=4*(d.tr/100)**2,df=Math.abs(d.trGradient-e)/e;if(df>0.2)w.push(W('tr-grad','block','trGradient','TR gradient '+f(d.trGradient,0)+' mmHg does not match 4 × TR Vmax² ('+f(e,0)+' mmHg from '+f(d.tr/100,2)+' m/s).','TR gradient '+f(d.trGradient,0)+' mmHg tidak sepadan dengan 4 × TR Vmax² ('+f(e,0)+' mmHg daripada '+f(d.tr/100,2)+' m/s).',['trGradient','tr']));}
  if(pos(d.tr)&&d.tr>=100&&d.tr<180)w.push(W('tr-low','warn','tr','TR Vmax '+f(d.tr/100,2)+' m/s is unusually low — check that the CW envelope is complete and aligned (try RV-focused A4C, RV inflow, PSAX, subcostal). An incomplete TR signal underestimates RVSP; if no full envelope, consider reporting PASP as not estimable.','TR Vmax '+f(d.tr/100,2)+' m/s luar biasa rendah — pastikan envelope CW lengkap dan sejajar (cuba A4C fokus RV, RV inflow, PSAX, subcostal). Isyarat TR tidak lengkap akan menganggar RVSP terlalu rendah; jika tiada envelope penuh, pertimbangkan PASP tidak dapat dianggar.',['tr']));
  if((pos(d.tr)||pos(d.trGradient))&&/^No measurable|^Inadequate/.test(d.notr||''))w.push(W('tr-none','block','notr','TR velocity is entered but “'+d.notr+'” is selected.','TR velocity diisi tetapi “'+d.notr+'” dipilih.',['notr','tr']));
  if(ok(d.rap)&&pos(d.ivc)&&(d.collapse==='gt'||d.collapse==='le')&&d.ivcmode!=='Mechanical ventilation / unsuitable'){
   const exp=d.ivc<=2.1&&d.collapse==='gt'?[0,5,3]:d.ivc>2.1&&d.collapse==='le'?[10,20,15]:[5,10,8];
   if(d.rap<exp[0]||d.rap>exp[1])w.push(W('rap-ivc','warn','rap','RAP '+f(d.rap,0)+' mmHg does not match the IVC ('+f(d.ivc,1)+' cm, collapse '+(d.collapse==='gt'?'>50%':'≤50%')+' → about '+exp[2]+' mmHg, range '+exp[0]+'–'+exp[1]+').','RAP '+f(d.rap,0)+' mmHg tidak sepadan dengan IVC ('+f(d.ivc,1)+' cm, collapse '+(d.collapse==='gt'?'>50%':'≤50%')+' → lebih kurang '+exp[2]+' mmHg, julat '+exp[0]+'–'+exp[1]+').',['rap','ivc','collapse']));
  }
  if(pos(d.paspDirect)&&(pos(d.tr)||pos(d.trGradient))&&ok(d.rap)){const g=pos(d.trGradient)?d.trGradient:4*(d.tr/100)**2,e=g+d.rap;if(Math.abs(d.paspDirect-e)>10)w.push(W('pasp','warn','paspDirect','Entered PASP '+f(d.paspDirect,0)+' mmHg differs from TR gradient + RAP ('+f(g,0)+' + '+f(d.rap,0)+' = '+f(e,0)+' mmHg) by more than 10 mmHg.','PASP yang diisi '+f(d.paspDirect,0)+' mmHg berbeza lebih 10 mmHg daripada TR gradient + RAP ('+f(g,0)+' + '+f(d.rap,0)+' = '+f(e,0)+' mmHg).',['paspDirect','tr','rap']));}
  return w;
 }
 /* Manual stenosis grade vs engine grade (≥2 grades apart) */
 function checkStenosisGrade(sel,engine,pre,nmEn,nmMs){
  const a=sevIdx(sel),b=engine===null?0:sevIdx(engine);if(a===undefined||b===undefined)return [];
  if(Math.abs(a-b)<2)return [];
  return [W(pre+'-grade','block',pre+'Severity',nmEn+' graded '+sel.toLowerCase()+' but the measurements give '+(engine?engine.toLowerCase():'no significant stenosis')+'.',nmMs+' digred '+sel.toLowerCase()+' tetapi ukuran memberi '+(engine?engine.toLowerCase():'tiada stenosis signifikan')+'.',[pre+'Severity'])];
 }

 /* ---------------- 2. Aortic stenosis ---------------- */
 /* d: {vmax, mean, peak, areaCont (continuity AVA), areaPlan (planimetry AVA), bsa, lvotVti, avVti, dviEntered, svi, ef,
        sex ('Male'|'Female'), calcified (bool), rheumatic (bool), dse:{ava, mg, dsv, avaProj}, ca (AU)} */
 function gradeAS(d){
  const reasons=[],notes=[],steps=[];let suggestCT=false,suggestDSE=false;
  let vmax=pos(d.vmax)?d.vmax:null;const mean=pos(d.mean)?d.mean:null;
  /* Vmax that does not match the peak gradient (4V²) is not trusted: velocity is derived from the peak gradient instead */
  let vFromPeak=false;
  if(vmax!==null&&pos(d.peak)&&Math.abs(d.peak-4*vmax*vmax)/(4*vmax*vmax)>0.20){const vp=Math.sqrt(d.peak/4);notes.push('Entered Vmax '+f(vmax,2)+' m/s does not match peak gradient '+f(d.peak,0)+' mmHg (expected Vmax '+f(vp,2)+' m/s) — graded by gradients; verify Vmax.');vmax=vp;vFromPeak=true;}
  else if(vmax===null&&pos(d.peak)){vmax=Math.sqrt(d.peak/4);vFromPeak=true;}
  /* primary grade: Vmax + mean gradient (higher of the two) */
  let gV=null,gM=null;
  if(vmax!==null){gV=vmax<2.0?(d.calcified?'Sclerosis':'None'):vmax<3?'Mild':vmax<4?'Moderate':'Severe';reasons.push((vFromPeak?'Velocity from peak gradient ':'Vmax ')+f(vmax,2)+' m/s → '+(gV==='Sclerosis'?'<2.0 m/s (aortic sclerosis range)':gV==='None'?'<2.0 m/s (no stenosis)':gV.toLowerCase()));}
  if(mean!==null){gM=mean<20?'Mild':mean<40?'Moderate':'Severe';reasons.push('Mean gradient '+f(mean,0)+' mmHg → '+gM.toLowerCase());}
  let primary=null;
  if((gV==='Sclerosis'||gV==='None')&&(gM===null||gM==='Mild'))primary=gV; /* velocity <2.0 m/s defines no stenosis */
  else for(const g of [gV,gM])if(g&&(primary===null||RANK[g]>RANK[primary]))primary=g;
  /* DVI */
  const dvi=pos(d.lvotVti)&&pos(d.avVti)?d.lvotVti/d.avVti:pos(d.dviEntered)?d.dviEntered:null;
  if(dvi!==null)reasons.push('DVI '+f(dvi,2)+(pos(d.lvotVti)&&pos(d.avVti)?' (LVOT VTI / AV VTI)':''));
  /* AVA: continuity primary, planimetry secondary */
  const areaCont=pos(d.areaCont)?d.areaCont:null,areaPlan=pos(d.areaPlan)?d.areaPlan:null;
  if(areaCont!==null)reasons.push('AVA (continuity) '+f(areaCont,2)+' cm²'+(pos(d.bsa)?', AVAi '+f(areaCont/d.bsa,2)+' cm²/m²':''));
  if(areaPlan!==null)reasons.push('AVA '+f(areaPlan,2)+' cm² (planimetry, less reliable on TTE)');
  const avai=areaCont!==null&&pos(d.bsa)?areaCont/d.bsa:null;
  if(pos(d.svi))reasons.push('SVi '+f(d.svi,0)+' mL/m²');
  const highGrad=(vmax!==null&&vmax>=4)||(mean!==null&&mean>=40);
  const lowArea=areaCont!==null&&(areaCont<1.0||(avai!==null&&avai<0.6));
  let discordance=null,severity=primary&&RANK[primary]>0?primary:null,category=null,label=null,text='';
  if(primary==='Sclerosis'){label='aortic sclerosis';}
  if(!highGrad&&lowArea){
   if(dvi===null){discordance='no-dvi';notes.push('AVA (continuity) is in the severe range with non-severe gradients, but DVI is not available — check the LVOT diameter and enter LVOT and AV VTI.');}
   else if(dvi>0.5){discordance='dvi-normal';notes.push('Low AVA likely measurement error (check LVOT diameter): DVI '+f(dvi,2)+' >0.50 does not support significant AS.');}
   else if(dvi>0.25){discordance='dvi-intermediate';notes.push('Discordant AVA ('+f(areaCont,2)+' cm²) with non-severe gradients; graded by gradients (DVI '+f(dvi,2)+').');}
   else{
    discordance='dvi-severe';steps.push('AVA '+f(areaCont,2)+' cm² with Vmax <4 m/s and mean <40 mmHg; DVI '+f(dvi,2)+' ≤0.25 → possible severe AS');
    const ef=ok(d.ef)?d.ef:null,svi=pos(d.svi)?d.svi:null;
    if(ef===null){category='lf-unknown';steps.push('LVEF not available — cannot classify low-gradient AS');}
    else if(ef<50){category='classic';steps.push('LVEF '+f(ef,0)+'% <50% → classical low-flow, low-gradient AS');suggestDSE=true;}
    else if(svi!==null&&svi<35){category='paradoxical';steps.push('LVEF '+f(ef,0)+'% ≥50% and SVi '+f(svi,0)+' mL/m² <35 → paradoxical low-flow, low-gradient AS');suggestCT=true;}
    else if(svi!==null){category='nflg';steps.push('LVEF '+f(ef,0)+'% ≥50% and SVi '+f(svi,0)+' mL/m² ≥35 → normal-flow, low-gradient AS');suggestCT=true;}
    else{category='lf-unknown';steps.push('SVi not available — cannot classify flow');}
    /* resolve with DSE / CT if available */
    let res=null,by='';const dse=d.dse||{};
    if(category==='classic'&&pos(dse.ava)&&pos(dse.mg)){
     if(dse.ava<1&&dse.mg>=40){res='Severe';by='on dobutamine stress echo';}
     else if(dse.ava>=1&&dse.mg<40){res='Moderate';by='on dobutamine stress echo (pseudo-severe)';}
     steps.push('DSE: AVA '+f(dse.ava,2)+' cm², mean gradient '+f(dse.mg,0)+' mmHg'+(res?' → '+(res==='Severe'?'true severe':'pseudo-severe'):' → indeterminate'));
     if(!res&&pos(dse.avaProj)){res=dse.avaProj<1?'Severe':'Moderate';by='by projected AVA';steps.push('AVAproj '+f(dse.avaProj,2)+' cm²');}
     if(!res)suggestCT=true;
    }
    if(!res&&suggestCT&&pos(d.ca)&&(d.sex==='Male'||d.sex==='Female')){const cut=d.sex==='Male'?2000:1200;res=d.ca>=cut?'Severe':'Moderate';by='by CT calcium score';steps.push('CT AV calcium '+f(d.ca,0)+' AU '+(d.ca>=cut?'≥':'<')+' '+cut+' AU ('+(d.sex==='Male'?'men':'women')+')');}
    severity=res;
    const nm={classic:'Classical low-flow, low-gradient',paradoxical:'Paradoxical low-flow, low-gradient',nflg:'Normal-flow, low-gradient'}[category];
    if(nm){label=nm.toLowerCase()+' aortic stenosis';
     text=nm+' aortic stenosis (AVA '+f(areaCont,2)+' cm², mean gradient '+(mean!==null?f(mean,0):'—')+' mmHg, DVI '+f(dvi,2)+(ok(d.ef)?', LVEF '+f(d.ef,0)+'%':'')+(pos(d.svi)?', SVi '+f(d.svi,0)+' mL/m²':'')+')'+(res?' — '+(res==='Severe'?(category==='classic'?'true severe':'severe'):(category==='classic'?'pseudo-severe':'non-severe'))+' aortic stenosis '+by+'.':' — possible severe aortic stenosis; further evaluation required.');}
    else text='Possible severe aortic stenosis (AVA '+f(areaCont,2)+' cm², DVI '+f(dvi,2)+') with low gradients; LVEF/SVi needed to classify.';
    if(!res){if(suggestDSE)notes.push('Suggest low-dose dobutamine stress echocardiography.');if(suggestCT&&category!=='classic')notes.push('Suggest non-contrast CT aortic valve calcium scoring (≥2000 AU men / ≥1200 AU women = severe).');}
   }
  }else if(areaPlan!==null&&areaCont===null&&areaPlan<1.0&&!highGrad){notes.push('AVA by planimetry ('+f(areaPlan,2)+' cm²) is less reliable on TTE and is not used to define discordance.');}
  if(suggestCT&&d.rheumatic)notes.push('Rheumatic aetiology: CT calcium score may underestimate stenosis severity.');
  if(highGrad&&areaCont!==null&&areaCont>1.0)notes.push('High gradient with AVA >1.0 cm²: check LVOT diameter and high-flow states (AR, anaemia, fever).');
  let basis=severity?'gradient':primary==='Sclerosis'?'sclerosis':primary==='None'?'below':(vmax===null&&mean===null)?'insufficient':discordance==='dvi-severe'?'discordant':'below';
  if(discordance==='dvi-severe'&&severity)basis='lflg';
  return {severity,primary,basis,label,dvi,avai,discordance,category,text,steps,notes,reasons,suggestCT:suggestCT&&!severity,suggestDSE:suggestDSE&&!severity};
 }

 /* ---------------- 3. Mitral stenosis ---------------- */
 /* d: {mean, hr, areaPlan (2D/3D planimetry), areaOther (continuity / PISA), pht, etiology ('rheumatic'|'degenerative'|'other'|''),
        guideline ('ASE2009'|'ACCAHA2020'), arPresent, asSeverity, lvh, recentBmv} */
 function gradeMS(d){
  const reasons=[],notes=[],exclude=[];
  const guide=d.guideline==='ACCAHA2020'?'ACCAHA2020':'ASE2009';
  const deg=d.etiology==='degenerative';
  const plan=pos(d.areaPlan)?d.areaPlan:null,other=pos(d.areaOther)?d.areaOther:null;
  const phtMva=pos(d.pht)?220/d.pht:null;
  if(phtMva!==null){
   if(d.arPresent)exclude.push('aortic regurgitation');
   if(['Moderate','Moderate to severe','Severe'].includes(d.asSeverity))exclude.push('≥ moderate aortic stenosis');
   if(d.lvh)exclude.push('LV hypertrophy / abnormal LV compliance');
   if(d.recentBmv)exclude.push('recent balloon mitral valvotomy');
   if(deg)exclude.push('degenerative (MAC) aetiology');
   if(plan!==null&&Math.abs(phtMva-plan)>0.5)exclude.push('discordance with planimetry ('+f(phtMva,2)+' vs '+f(plan,2)+' cm²)');
  }
  const phtUsed=phtMva!==null&&!exclude.length;
  let mva=null,src=null;
  if(plan!==null){mva=plan;src='planimetry';}
  else if(other!==null){mva=other;src='continuity';}
  else if(phtUsed){mva=phtMva;src='PHT';}
  if(phtMva!==null)reasons.push('PHT '+f(d.pht,0)+' ms → MVA (220/PHT) '+f(phtMva,2)+' cm²'+(phtUsed?'':' — not used'));
  const hrTxt=pos(d.hr)?' at HR '+f(d.hr,0)+' bpm':' (HR not recorded)';
  let gA=null,gG=null;
  if(mva!==null){
   if(guide==='ACCAHA2020')gA=mva<=1.5?'Severe':'Mild';
   else gA=mva>1.5?'Mild':mva>=1.0?'Moderate':'Severe';
   reasons.push('MVA '+f(mva,2)+' cm² ('+(src==='planimetry'?'planimetry':src==='continuity'?'continuity / PISA':'pressure half-time')+')'+(deg&&src==='planimetry'?' — limited by annular calcification':'')+' → '+(guide==='ACCAHA2020'?(gA==='Severe'?'severe (ACC/AHA: ≤1.5 cm²)':'progressive (ACC/AHA: >1.5 cm²)'):gA.toLowerCase()));
  }
  if(pos(d.mean)){gG=d.mean<5?'Mild':d.mean<=10?'Moderate':'Severe';reasons.push('Mean gradient '+f(d.mean,1)+' mmHg'+hrTxt+' → '+gG.toLowerCase());}
  if(pos(d.mean)&&!pos(d.hr))notes.push('Record heart rate with the mean gradient.');
  if(pos(d.hr)&&(d.hr<60||d.hr>80)&&gG)notes.push('Heart rate '+f(d.hr,0)+' bpm: gradient cut-offs apply at 60–80 bpm.');
  if(exclude.length)notes.push('MVA by PHT not used due to '+exclude.join(', ')+'.');
  let severity=null,basis='insufficient';
  if(deg){
   if(gG){severity=gG;basis='gradient';notes.push('Degenerative (MAC) mitral stenosis: graded mainly by mean gradient and heart rate; planimetry is limited by annular calcification.');}
   else if(gA){severity=gA;basis='area';}
  }else if(gA){severity=gA;basis='area';if(gG&&Math.abs(RANK[gA]-RANK[gG])===2)notes.push('Area and gradient discordant by two grades; check HR, coexisting MR and measurement method.');}
  else if(gG){severity=gG;basis='gradient';notes.push('Graded from mean gradient only (supportive); add MVA by planimetry.');}
  if(!severity)notes.push('Enter MVA by planimetry or mean gradient with heart rate.');
  return {severity,basis,mva,mvaSource:src,phtMva,phtUsed,phtExcluded:exclude,guideline:guide,reasons,notes,
   phtText:phtMva===null?'':phtUsed?'MVA by pressure half-time '+f(phtMva,2)+' cm²':'MVA by PHT not used due to '+exclude.join(', ')};
 }

 /* ---------------- 4. Chamber area labels ---------------- */
 function chamberLabels(d){
  const out={la:null,laPrompt:false,ra:null,notes:[]};
  if(pos(d.laArea)&&d.laArea>20){out.la='Dilated';if(!pos(d.lavi)){out.laPrompt=true;out.notes.push('LA area (A4C) '+f(d.laArea,1)+' cm² >20 cm²: dilated LA — measure LA volume (biplane) for LAVI.');}}
  if(pos(d.raArea)&&d.raArea>18)out.ra='Dilated';
  return out;
 }

 /* ---------------- 5. Mixed valve disease ---------------- */
 function mixedNote(d){
  return d.asPresent&&d.msPresent?'Mixed aortic and mitral stenosis: gradients may be underestimated due to reduced forward flow; consider TEE if severity uncertain.':'';
 }

 const api={checkAS,checkRanges,checkConsistency,checkStenosisGrade,gradeAS,gradeMS,chamberLabels,mixedNote,SEV_RANK,RANGES};
 root.EchoRules=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
/* ECHO-RULES:END */
