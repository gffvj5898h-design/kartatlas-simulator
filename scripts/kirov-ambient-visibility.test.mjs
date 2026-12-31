import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
test('Kirov maximum mode has directional baked visibility with independent empty/occupied atlas pages',()=>{
 const png=read('public/kirov-kart-ao.png');
 assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),1024);
 assert.match(html,/kartAOTex=sampler\(7,'kartAOVolume'/);
 assert.match(html,/float page=vehicleAO>1\.5\?2\.:0\./);
 assert.match(html,/dot\(plus,p\*p\)\+dot\(minus,m\*m\)/);
 assert.match(html,/kartAO:\(!skin\.family&&!skin\.shikana\|\|isRsxSkin\(skin\)\)\?\(empty\?2:1\):0/);
 assert.match(html,/detailedPaint\?\(m\.kartAO\|\|0\):0/);
 assert.match(html,/if\(maximumQuality\|\|ultra&&!isKazan&&!isMultilevel\)loadKartAO\(\)/);
 assert.match(html,/kartAOReady=true;cv.dataset.kartAO/);
 assert.match(html,/kartMicroMaterial\(uv,tile\)/);
 assert.match(html,/clearcoat\*\.23\*cD/);
 assert.match(read('public/sw.js','utf8'),/kirov-kart-ao\.png/);
 assert.match(read('scripts/bake-kirov-ao.py','utf8'),/range\(64\)/);
});
