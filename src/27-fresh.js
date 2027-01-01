/* ============================================================
   Before anything is pulled in (Lofty activity, new sellers, RSVPs,
   consults, call notes, checks), get the newest saved copy of the
   account first. A tab left open for hours would otherwise add
   things that another tab or device already added.
   ============================================================ */
const freshFirst = fn => async function (...a) { await cloudFresh(); return fn.apply(this, a); };
pullLofty = freshFirst(pullLofty); pullGoals = freshFirst(pullGoals); pullRsvps = freshFirst(pullRsvps); pullConsults = freshFirst(pullConsults);
inboxPull = freshFirst(inboxPull); cnPull = freshFirst(cnPull); dncPull = freshFirst(dncPull); enrichPull = freshFirst(enrichPull); prRun = freshFirst(prRun);
