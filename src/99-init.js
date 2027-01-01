/* ---------- init: runs last, after every module has loaded ---------- */
window.addEventListener('hashchange', () => { if (document.body.classList.contains('authmode')) return; closeDrawer(); detailOpen = null; render(); if (me) renderAccountBar(); });
boot();
window.porchside = { get state() { return S; }, save: () => save(), handoffState: id => handoffState(byId('contacts', id)), mailPull: () => mailPull(true) }; /* for tests and support */
