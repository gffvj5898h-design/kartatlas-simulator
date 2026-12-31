import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const start=html.indexOf("const by=id=>document.getElementById(id),tabs=[...document.querySelectorAll('[data-menu-tab]')]");
const code=html.slice(html.lastIndexOf('(()=>',start),html.indexOf('</script>',start));
const names=['race','garage','online','profile','settings'];
function simulate(search=''){
 const elements=new Map(), listeners={};
 const make=id=>({id,dataset:{},hidden:false,attrs:{},textContent:'',disabled:false,querySelectorAll:()=>[],setAttribute(k,v){this.attrs[k]=v},focus(){this.focused=true}});
 const by=id=>{if(!elements.has(id))elements.set(id,make(id));return elements.get(id)};
 const tabs=names.map(name=>{const b=by(name==='settings'?name:'tab-'+name);b.dataset.menuTab=name;return b});
 const window={addEventListener:(name,fn)=>listeners[name]=fn,EkartDriver:{profile:()=>null}};
 const context={window,document:{getElementById:by,querySelectorAll:sel=>sel==='[data-menu-tab]'?tabs:[]},location:{search},requestAnimationFrame:fn=>fn(),URLSearchParams,MutationObserver:class{observe(){}}};
 by('apexKartName').textContent='RSX · взрослый';vm.runInNewContext(code,context);return {tabs,by,listeners};
}
test('five accessible menu tabs and each major existing control remains unique',()=>{
 for(const name of names){assert.ok(html.includes(`data-menu-tab="${name}"`));assert.ok(html.includes(`id="menu-${name}" role="tabpanel"`));}
 for(const id of ['start','testDrive','dir','power','mode','garageFold','skins','onlinePanel','onlineCreate','onlineJoin','settings','setup','steeringModes','trackLight','musicVolume','ekTLast','installBtn'])assert.equal((html.match(new RegExp(` id="${id}"`,'g'))||[]).length,1,id);
});
test('only one panel visible, navigation keeps mounted controls and keyboard focus accessible',()=>{
 const {tabs,by,listeners}=simulate();assert.equal(by('menu').dataset.section,'race');assert.equal(by('raceKartLabel').textContent,'RSX · взрослый');
 for(const [i,name] of names.entries()){tabs[i].onclick();assert.equal(by('menu').dataset.section,name);assert.deepEqual(names.filter(n=>!by('menu-'+n).hidden),[name]);assert.equal(tabs[i].tabIndex,0);}
 tabs[4].onkeydown({key:'ArrowRight',preventDefault(){}});assert.equal(by('menu').dataset.section,'race');assert.ok(tabs[0].focused);
 by('raceKart').onclick();assert.equal(by('menu').dataset.section,'garage');assert.equal(by('garageFold').open,true);
 listeners['ekart:profile']({detail:{signedIn:true,nickname:'Roman'}});assert.equal(by('menuProfileName').textContent,'Roman');assert.equal(by('menuProfileForm').hidden,true);
});
test('garage deep links and online invitation show correct panel after welcome',()=>{
 assert.equal(simulate('?track=kazan&garage=1').by('menu').dataset.section,'garage');
 const invite=simulate('?track=kirov&room=ABCD');assert.equal(invite.by('menu').dataset.section,'online');assert.equal(invite.by('onlinePanel').open,true);
});
test('landscape launch uses the existing unique start button within the race panel only',()=>{
 assert.match(html,/@media \(orientation:landscape\) and \(max-height:620px\) and \(min-width:540px\)\{[\s\S]*?#menu\[data-section=race\]:not\(\.gear-mode\) #panel #start\{[\s\S]*?position:fixed;[\s\S]*?bottom:max\(14px,env\(safe-area-inset-bottom\)\)/);
 const panel=html.slice(html.indexOf('id="menu-race"'),html.indexOf('id="menu-garage"'));assert.equal((panel.match(/id="start"/g)||[]).length,1);
 assert.match(html,/\$\('restart'\)\.onclick=\$\('start'\)\.onclick=start/);
});
