'use strict';
const assert=require('node:assert/strict');
const {assessAgeaPng}=require('./civita_agea_pixels.cjs');
// Original synthetic 12x10 fixtures; no source photograph or private asset.
function selfTest(){
 const cases=[
 ['RGBA colour','iVBORw0KGgoAAAANSUhEUgAAAAwAAAAKCAYAAACALL/6AAAAGElEQVR4nGM0SnH7z0ACYCJF8aiGwaMBAJyhAe8+ItauAAAAAElFTkSuQmCC',true],
 ['RGBA transparent','iVBORw0KGgoAAAANSUhEUgAAAAwAAAAKCAYAAACALL/6AAAAF0lEQVR4nGM0SnFjIAUwkaR6VMOg0QAAuGkA8N7zVCAAAAAASUVORK5CYII=',false],
 ['RGB grayscale','iVBORw0KGgoAAAANSUhEUgAAAAwAAAAKCAIAAAAPTiitAAAAFklEQVR4nGMMCAhgIASYCKoYVUS0IgBo9QEEKNWUAwAAAABJRU5ErkJggg==',false],
 ['RGB colour','iVBORw0KGgoAAAANSUhEUgAAAAwAAAAKCAIAAAAPTiitAAAAFklEQVR4nGM0SnFjIASYCKoYVUS0IgBMIQDwgTqD5gAAAABJRU5ErkJggg==',true]];
 for(const [label,b64,expected] of cases){const r=assessAgeaPng(Buffer.from(b64,'base64'),12,10);assert.equal(r.eligibleForReview,expected,label);assert.equal(r.pixels,120);}
 const b=Buffer.from(cases[0][1],'base64');
 assert.throws(()=>assessAgeaPng(b.subarray(0,-9),12,10));
 assert.throws(()=>assessAgeaPng(b,13,10));
 return 'AGEA pixel guard: six fixture cases passed';
}
module.exports={selfTest};
if(require.main===module)console.log(selfTest());
