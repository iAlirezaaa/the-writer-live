import { openBook, setCloseTransition } from './book.js?v=reader-shell-20261113';
import { appHref } from './snapshot.js';
import { installPersianPresentation } from './persian-display.js';

const library = appHref('read/');
const error = document.getElementById('reader-error');
document.getElementById('reader-back').href = library;
installPersianPresentation(document.body);
// An unstaged /read/index.html can be the old reader shell. Never reload
// the same document forever when the canonical WebGL room was not staged.
function returnToLibrary() {
  const target = new URL(library, location.href);
  const current = new URL(location.href);
  const canonicalPath = url => url.pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  if (target.origin === current.origin && canonicalPath(target) === canonicalPath(current)) {
    error.hidden = false;
    document.getElementById('reader-back').href = appHref('');
    return;
  }
  location.replace(target.href);
}
setCloseTransition(async () => { returnToLibrary(); });

async function start() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ''; }
  if (!id) { returnToLibrary(); return; }
  try { await openBook(id); }
  catch { error.hidden = false; }
}
window.addEventListener('hashchange', start);
window.addEventListener('writer:reading-error', () => { error.hidden = false; });
start();
