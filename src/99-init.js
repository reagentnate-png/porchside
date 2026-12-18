/* ---------- init: runs last, after every module has loaded ---------- */
window.addEventListener('hashchange', () => { if (document.body.classList.contains('authmode')) return; closeDrawer(); detailOpen = null; render(); });
boot();
window.porchside = { get state() { return S; }, save: () => save() }; /* for tests and support */
