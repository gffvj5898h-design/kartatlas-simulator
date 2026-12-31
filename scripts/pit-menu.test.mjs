import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const h=read('public/index.html','utf8');
test('race choices are two closed native disclosures retaining the actual links and mode controls',()=>{
 for(const [id,value,group] of [['trackPick','trackPickValue','trackChooser'],['raceModePick','raceModeValue','id="mode"'],['garageTrackPick','garageTrackValue','garageVenue'],['liveryPick','skinName','id="skins"'],['garageViewPick',null,'id="reviewKart"']]){
  const block=h.slice(h.indexOf('id="'+id+'"'),h.indexOf('</details>',h.indexOf('id="'+id+'"')));
  assert.ok(block.includes(group),id);assert.ok(block.includes('<summary>'),id);
  if(value)assert.ok(block.includes('id="'+value+'"'),id);
  assert.match(block,new RegExp('^id="'+id+'">'));
 }
 for(const id of ['trackKirov','trackKazan','trackShikana','trackParis','mode','skins','prevCar','nextCar','reviewKart','togglePilot','driverFocus','feetFocus','inspectOpen','start','skinName','raceModeValue'])assert.equal((h.match(new RegExp(' id="'+id+'"','g'))||[]).length,1,id);
 assert.match(h,/trackPickValue'\)\.textContent=trackMenuLink\.firstChild\.textContent\.trim\(\)/);
 assert.match(h,/garageTrackValue'\)\.textContent=garageMenuLink\.textContent\.trim\(\)/);
});
test('all four modes retain original race effects, update collapsed label, restore disclosure focus',()=>{
 const make=(text='')=>({textContent:text,hidden:false,attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},focus(){this.focused=true}});
 const mode=['Гонка','На время','Контактная','Уикенд'].map(make),summary=make(),dir=[make(),make()],fold={open:true,querySelector(){return summary}};
 const els={mode:{children:mode},dir:{children:dir},raceModeValue:make(),raceModePick:fold,contactConfig:make(),botConfig:make()};
 const context={document:{activeElement:null},$:id=>els[id],dir:1,race:true,contactMode:false,selectWeekend:v=>context.weekend=v,syncTimedPracticeMenu(){},menu(){context.called=(context.called||0)+1}};
 const start=h.indexOf("for(let id of ['dir','mode'])"),end=h.indexOf("$('weekendNew').onclick",start);
 vm.runInNewContext(h.slice(start,end),context);
 for(let i=0;i<4;i++){fold.open=true;context.document.activeElement=mode[i];mode[i].onclick({isTrusted:false});assert.equal(els.raceModeValue.textContent,mode[i].textContent);assert.equal(context.race,i!==1);assert.equal(context.contactMode,i>=2);assert.equal(context.weekend,i===3);assert.equal(fold.open,false);assert.equal(summary.focused,true);}
 fold.open=false;mode[1].onclick();assert.equal(els.raceModeValue.textContent,'На время');assert.equal(context.called,5);
});
test('selection and inspection handlers are preserved; closed rows not focusable and launch remains accessible',()=>{
 assert.match(h,/selectedKart=i;try\{localStorage\.setItem\(garageSaveKey,skin\.number\|\|skin\.id\)\}catch\{\} if\(isKazan\)choosePower\(skin\.hp\);updateGarage\(\)/);
 assert.match(h,/liveryPick'\)\.open=false/);
 assert.match(h,/closest\('details:not\(\[open\]\)'\)/);
 assert.match(h,/\.configRow:not\(\[open\]\)>:not\(summary\)\{display:none!important\}/);
 assert.match(h,/\$\('inspectOpen'\)\.onclick=\(\)=>inspection\(true\)/);
 assert.match(read('public/sw.js','utf8'),/pit-menu184/);
});
