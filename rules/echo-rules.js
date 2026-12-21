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
 function checkAS(d){
  const w=[];
  if(!d.asPresent)return w;
  if(pos(d.vmax)&&pos(d.peak)){
   const exp=4*d.vmax*d.vmax;const diff=Math.abs(d.peak-exp)/exp;
   if(diff>0.20)w.push({id:'as-peak-vmax',level:'block',field:'avstenvmax',
    msg:'AV peak gradient '+f(d.peak,0)+' mmHg does not match 4 × Vmax² ('+f(exp,0)+' mmHg from Vmax '+f(d.vmax,2)+' m/s; '+f(diff*100,0)+'% difference). Check that Vmax is the AV (CW) velocity, not the LVOT velocity.'});
  }
  if(pos(d.lvotVti)&&pos(d.avVti)&&d.lvotVti>=d.avVti)w.push({id:'as-lvot-vti',level:'block',field:'calcLvotVti',msg:'LVOT VTI ('+f(d.lvotVti,1)+' cm) must be lower than AV VTI ('+f(d.avVti,1)+' cm).'});
  if(pos(d.lvotVmax)&&pos(d.vmax)&&d.lvotVmax>=d.vmax)w.push({id:'as-lvot-v',level:'block',field:'avstenvmax',msg:'LVOT velocity ('+f(d.lvotVmax,2)+' m/s) must be lower than AV velocity ('+f(d.vmax,2)+' m/s).'});
  if(pos(d.dvi)&&d.dvi>=1)w.push({id:'as-dvi',level:'block',field:'avstendvi',msg:'DVI '+f(d.dvi,2)+' is ≥1: LVOT and AV velocities/VTIs are probably swapped.'});
  if(pos(d.vmax)&&d.vmax<2.0&&['Mild','Moderate','Severe'].includes(d.asSeverity))w.push({id:'as-low-vmax',level:'block',field:'avstenvmax',msg:'AV Vmax '+f(d.vmax,2)+' m/s is below 2.0 m/s but a stenosis grade ('+d.asSeverity.toLowerCase()+') is selected.'});
  const miss=[];if(!ok(d.ef))miss.push('LVEF');if(!pos(d.svi))miss.push('SVi');if(!pos(d.lvotVti))miss.push('LVOT VTI');if(!pos(d.avVti))miss.push('AV VTI');
  if(miss.length)w.push({id:'as-missing',level:'block',field:miss[0]==='LVEF'?'ef':miss[0]==='SVi'||miss[0]==='LVOT VTI'?'calcLvotVti':'calcAvVti',msg:'Aortic stenosis: required field'+(miss.length>1?'s':'')+' missing — '+miss.join(', ')+'.'});
  return w;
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

 const api={checkAS,gradeAS,gradeMS,chamberLabels,mixedNote,SEV_RANK};
 root.EchoRules=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
/* ECHO-RULES:END */
