import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
test('Kirov geometry-projected shadows use existing atlas, independent occupied and empty modes',()=>{
 const png=read('public/kirov-kart-ao.png');
 assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),1024);
 assert.match(html,/vec2\(tile\*128\.\+2\.5,898\.5\)/);
 assert.match(html,/float tile=mode>1\.5\?4\.:0\./);
 assert.match(html,/if\(mode<\.5\|\|max\(abs\(k\.x\),abs\(k\.y\)\)>=2\.8\)return 0\./);
 assert.match(html,/if\(!gl\.soft&&!isMultilevel\)gl\.uniform1f\(U\.floorShadowMode,\(maximumQuality\|\|kirovGarageActive&&\(ultra\|\|inspectKart\)\)&&kartAOReady&&!classic\?\(menu&&!withPilot\?2:1\):0\)/);
 assert.match(html,/closestKartStrips\(x,z,y\)/);
 assert.match(html,/kartStripReflection\(barA0,barB0,barRGB0,rv,rough\)/);
 assert.match(html,/float ledIndex=clamp\(floor\(\(q\.x\+\.478\)\/\.118\+\.5\),0\.,7\.\)/);
});
