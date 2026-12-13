const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
test('reader has no old shelf and closes straight to the 3D room', () => {
  const html = fs.readFileSync(path.join(root, 'web/read.html'), 'utf8');
  const controller = fs.readFileSync(path.join(root, 'web/reader-shell.js'), 'utf8');
  assert.match(html, /reader-shell\.js/);
  assert.doesNotMatch(html, /id="covers"|library-aisle|library-preview|\/web\/read\.js/);
  assert.match(controller, /setCloseTransition\(async \(\) => \{ returnToLibrary\(\); \}\)/);
  assert.match(controller, /appHref\('read\/'\)/);
});

const vm = require('node:vm');
async function exerciseShell(href) {
  const code = fs.readFileSync(path.join(root,'web/reader-shell.js'),'utf8').replace(/^import .*;\r?\n/gm,'');
  const url = new URL(href), redirects=[], books=[], error={hidden:true}, back={href:''};
  const prefix = url.hostname.endsWith('github.io') ? '/the-writer-live/' : '/';
  let close;
  const ctx={URL, location:{href,hash:url.hash,replace:v=>redirects.push(v)}, document:{body:{},getElementById:id=>id==='reader-error'?error:back},
    window:{addEventListener(){}},appHref:p=>prefix+p,installPersianPresentation(){},
    setCloseTransition:f=>{close=f;},openBook:async id=>{books.push(id);}};
  vm.runInNewContext(code,ctx);
  await Promise.resolve();
  return {redirects,books,error,back,close};
}
test('unstaged /read/ does not navigate to itself, including index.html and Pages prefix', async () => {
  for(const href of ['http://localhost/read/','http://localhost/read/index.html','https://example.github.io/the-writer-live/read/#%ZZ']){
    const s=await exerciseShell(href);
    assert.deepEqual(s.redirects,[]);assert.equal(s.error.hidden,false);assert.ok(!s.back.href.endsWith('/read/'));
    await s.close();assert.deepEqual(s.redirects,[]);
  }
});
test('separate reader redirects without ID and opens valid deep link',async()=>{
  const blank=await exerciseShell('http://localhost/reader/');
  assert.deepEqual(blank.redirects,['http://localhost/read/']);
  const book=await exerciseShell('http://localhost/reader/#book%201');
  assert.deepEqual(book.books,['book 1']);assert.deepEqual(book.redirects,[]);assert.equal(book.error.hidden,true);
  await book.close();assert.deepEqual(book.redirects,['http://localhost/read/']);
});
