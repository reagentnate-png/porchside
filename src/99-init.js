/* ---------- init: runs last, after every module has loaded ---------- */
window.addEventListener('hashchange', () => { closeDrawer(); detailOpen = null; render(); });
load(); render();
