import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const ctx=(venue='kirov')=>{const e=vm.createContext({isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:venue==='paris'});vm.runInContext(cut('const garage=[','const digits='),e);return e;};
test('Kirov keeps exactly the nine requested selectable cars while historical slot IDs remain stable',()=>{
 const e=ctx();
 const names=vm.runInContext('kirovDisplayOrder.map(i=>garage[i].id)',e);
 assert.deepEqual(Array.from(names),['petronas','rosso','bull','mclaren','aston','alpine','williams','dam','bani']);
 assert.deepEqual(Array.from(vm.runInContext('garage.map((_,i)=>garagePlayableIndex(i))',e)),[true,true,true,false,false,false,false,false,false,false,false,true,true,true,true,true,true]);
 assert.equal(vm.runInContext('garage[15].id',e),'dam');
 for(const venue of ['kazan','shikana','paris'])assert.ok(vm.runInContext('!kirovGarageActive&&garage.every((_,i)=>garagePlayableIndex(i))',ctx(venue)));
});
test('all AI choices cycle only through approved liveries, never duplicate the driver until full cycle',()=>{
 const e=ctx();
 const result=vm.runInContext('kirovDisplayOrder.map(p=>Array.from({length:8},(_,i)=>kirovRivalModel(kirovDisplayOrder,p,i)))',e);
 const allowed=new Set(vm.runInContext('kirovDisplayOrder',e));
 for(const [j,row] of result.entries()){assert.equal(new Set(row).size,8);assert.ok(row.every(i=>allowed.has(i)&&i!==Array.from(allowed)[j]));}
 assert.match(html,/if\(typeof kirovGarageActive!=='undefined'&&kirovGarageActive\)return kirovRivalModel/);
 assert.equal((html.match(/kirovGarageActive\?kirovRivalModel\(kirovDisplayOrder,selectedKart,0\)/g)||[]).length,2);
});
test('legacy saved selection migrates to Formula car; actual buttons expose 9, not retired cars',()=>{
 const e=ctx(),buttons=[],store={'ekart-garage-number':'11'};
 Object.assign(e,{localStorage:{getItem:k=>store[k],setItem:(k,v)=>{store[k]=v}},document:{createElement:()=>({style:{},setAttribute(){}})},$:(k)=>({append:b=>buttons.push(b)}),updateGarage(){},choosePower(){}});
 vm.runInContext("let selectedKart=0;const garageSaveKey='ekart-garage-number';"+cut('try{const saved=localStorage.getItem(garageSaveKey)','if(shikanaGarageActive)for(const i of shikanaDisplayOrder)'),e);
 assert.equal(buttons.length,9);assert.equal(store['ekart-garage-number'],'petronas');
 assert.equal(vm.runInContext('selectedKart',e),0);
 buttons.at(-1).onclick();assert.equal(store['ekart-garage-number'],'bani');
 assert.equal(vm.runInContext('selectedKart',e),16);
 assert.match(html,/if\(shikanaGarageActive\|\|kirovGarageActive\).*kirovDisplayOrder/);
});
