import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8'),pilot=readFileSync('public/pilots.js','utf8');
test('unprinted and printed fabric are matte; rubber and optical surfaces keep independent reflection weights',()=>{
 assert.match(html,/shine>=\.103&&shine<=\.122/);
 assert.match(html,/reflectionScale=fabric\?\.23:rubber\?\.36:1/);
 assert.match(html,/step\(\.103,coat\)\*step\(coat,\.122\)\*step\(\.27,localModel.y\)/);
 assert.match(html,/localModel=p/);
 assert.match(html,/fwidth\(weave.x\)/);
 assert.match(html,/mix\(color,vinylPaint,vinylCoverage\)/);
 assert.match(pilot,/kind==='boot'\?\.21:kind==='glove'\?\.17:\.105/);
 assert.match(pilot,/curvedQuad\(visor,a,b,f,g,shade,\.97\)/);
});
