/* Kneeboard PWA. No build step, no dependencies. */
(() => {
  'use strict';

  const STORE_KEY = 'kneeboard.v1';
  const PACKS_KEY = 'kneeboard.packs.v1';
  const main = document.getElementById('main');
  const announcer = document.getElementById('announcer');

  /* ---------- State ---------- */
  const defaults = { aircraftId: null, theme: 'dark', text: 'm', wake: false, progress: {} };
  let state = load(STORE_KEY, defaults);
  state = Object.assign({}, defaults, state);
  let importedPacks = load(PACKS_KEY, {});
  let builtInPacks = {};
  let builtInOrder = [];

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? structuredClone(fallback); }
    catch { return structuredClone(fallback); }
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  function savePacks() {
    try { localStorage.setItem(PACKS_KEY, JSON.stringify(importedPacks)); return true; }
    catch { return false; }
  }

  const allPacks = () => Object.assign({}, builtInPacks, importedPacks);
  const currentPack = () => allPacks()[state.aircraftId] || null;

  function progressFor(acId, phaseId) {
    state.progress[acId] ??= {};
    state.progress[acId][phaseId] ??= [];
    return state.progress[acId][phaseId];
  }

  const checkable = (phase) => phase.items.map((it, i) => ('c' in it ? i : -1)).filter((i) => i >= 0);

  function phaseStats(pack, phase) {
    const ids = checkable(phase);
    const done = progressFor(pack.id, phase.id).filter((i) => ids.includes(i)).length;
    return { done, total: ids.length, complete: ids.length > 0 && done === ids.length };
  }

  /* ---------- Version ---------- */
  const V = self.KB_VERSION || { version: '0.0.0', date: '', build: 'unknown', changes: [] };
  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(`${iso}T12:00:00`);
    return isNaN(d) ? iso : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
  };

  async function checkForUpdate() {
    if (!navigator.onLine) return toast('You are offline. Connect to check for updates.');
    try {
      const res = await fetch(`version.js?check=${Date.now()}`, { cache: 'no-store' });
      const text = await res.text();
      const latest = (text.match(/version:\s*'([^']+)'/) || [])[1];
      if (latest && latest !== V.version) {
        const reg = await navigator.serviceWorker?.getRegistration();
        reg && reg.update();
        toast(`Version ${latest} is available.`, 'Update now', () => location.reload());
      } else {
        toast(`You're on the latest version (${V.version}).`);
      }
    } catch { toast("Couldn't check for updates. Try again later."); }
  }

  /* ---------- Utilities ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

  function announce(msg) {
    announcer.textContent = '';
    requestAnimationFrame(() => { announcer.textContent = msg; });
  }

  let toastTimer;
  function toast(text, actionLabel, onAction) {
    const el = document.getElementById('toast');
    const btn = document.getElementById('toastAction');
    document.getElementById('toastText').textContent = text;
    el.hidden = false;
    btn.hidden = !actionLabel;
    btn.textContent = actionLabel || '';
    btn.onclick = () => { hide(); onAction && onAction(); };
    clearTimeout(toastTimer);
    const hide = () => { el.hidden = true; };
    toastTimer = setTimeout(hide, actionLabel ? 10000 : 4000);
  }

  /* ---------- Theme, text size, wake lock ---------- */
  const themeColors = { dark: '#0a0e13', night: '#000000', day: '#eef2f6' };
  function applyPrefs() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.text = state.text;
    document.querySelector('meta[name="theme-color"]').content = themeColors[state.theme];
  }

  let wakeLock = null;
  async function applyWake() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (state.wake && document.visibilityState === 'visible' && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!state.wake && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch { /* denied, e.g. battery saver */ }
  }
  document.addEventListener('visibilitychange', applyWake);

  /* ---------- Pack validation ---------- */
  function validatePack(p) {
    const errs = [];
    if (!p || typeof p !== 'object' || Array.isArray(p)) return ['The file is not an aircraft pack (expected a JSON object).'];
    if (!p.id || typeof p.id !== 'string') errs.push('Missing "id" (a short unique name, for example "tbm930").');
    else if (!/^[a-z0-9-]+$/.test(p.id)) errs.push('"id" can only use lowercase letters, numbers and hyphens.');
    if (!p.name) errs.push('Missing "name", for example "Daher TBM 930".');
    if (!Array.isArray(p.phases) || p.phases.length === 0) errs.push('Missing "phases": add at least one phase with items.');
    else {
      const seen = new Set();
      p.phases.forEach((ph) => { if (ph && ph.id) { if (seen.has(ph.id)) errs.push(`Two phases share the id "${ph.id}". Each phase needs its own id.`); seen.add(ph.id); } });
    }
    if (Array.isArray(p.phases)) p.phases.forEach((ph, n) => {
      const where = `Phase ${n + 1}${ph && ph.title ? ` ("${ph.title}")` : ''}`;
      if (!ph || !ph.id) errs.push(`${where} needs an "id".`);
      if (!ph || !ph.title) errs.push(`${where} needs a "title".`);
      if (!ph || !Array.isArray(ph.items)) errs.push(`${where} needs an "items" list.`);
      else ph.items.forEach((it, k) => {
        if (!it || typeof it !== 'object' || Array.isArray(it)) { errs.push(`${where}, item ${k + 1} is not an object.`); return; }
        if ('c' in it && !('r' in it)) errs.push(`${where}, item ${k + 1}: "${it.c}" has no response ("r").`);
      });
    });
    if (p.reference && !Array.isArray(p.reference)) errs.push('"reference" must be a list of sections.');
    else (p.reference || []).forEach((sec, n) => {
      if (!sec || !Array.isArray(sec.rows) || sec.rows.some((r) => !Array.isArray(r) || r.length < 2)) errs.push(`Reference section ${n + 1} needs "rows" as a list of [label, value] pairs.`);
    });
    if (p.notes && !Array.isArray(p.notes)) errs.push('"notes" must be a list of sections.');
    else (p.notes || []).forEach((sec, n) => { if (!sec || !Array.isArray(sec.items)) errs.push(`Notes section ${n + 1} needs an "items" list.`); });
    return errs;
  }

  /* ---------- Router ---------- */
  function route() {
    const parts = (location.hash.replace(/^#\/?/, '') || 'checklist').split('/');
    const view = parts[0];
    const arg = parts[1] ? decodeURIComponent(parts[1]) : undefined;
    const pack = currentPack();
    if (!pack && view !== 'aircraft' && view !== 'settings') return go('#/aircraft');

    document.querySelectorAll('.tabbar__item').forEach((a) => {
      if (a.dataset.tab === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    const views = { checklist: arg ? () => renderPhase(pack, arg) : () => renderOverview(pack), reference: () => renderReference(pack), tips: () => renderTips(pack), aircraft: renderAircraft, settings: renderSettings };
    document.documentElement.style.removeProperty('--sticky-top');
    (views[view] || views.checklist)();
    updateAppbar();
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function focusView(selector = 'h1') {
    const target = main.querySelector(selector) || main;
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  function updateAppbar() {
    const pack = currentPack();
    document.getElementById('aircraftName').textContent = pack ? pack.name : 'Choose an aircraft';
    document.getElementById('aircraftVariant').textContent = pack ? (pack.variant || '') : '';
    document.title = pack ? `${pack.name} – Kneeboard` : 'Kneeboard';
  }

  /* ---------- Views ---------- */
  function renderOverview(pack) {
    const groups = [];
    pack.phases.forEach((ph) => {
      const g = ph.group || 'Checklists';
      let grp = groups.find((x) => x.name === g);
      if (!grp) groups.push(grp = { name: g, phases: [] });
      grp.phases.push(ph);
    });
    let done = 0, total = 0;
    pack.phases.forEach((ph) => { const s = phaseStats(pack, ph); done += s.done; total += s.total; });
    const nextPhase = pack.phases.find((ph) => !phaseStats(pack, ph).complete);
    const pct = total ? Math.round((done / total) * 100) : 0;

    main.innerHTML = `
      <div class="view">
        <div class="view__head">
          <h1 class="view__title">Checklists</h1>
          ${pack.summary ? `<p class="view__lede">${esc(pack.summary)}</p>` : ''}
        </div>
        <div class="flight-progress">
          <div style="flex:1">
            <div class="flight-progress__label" id="flightLabel">This flight</div>
            <div class="flight-progress__value"><span>${done} of ${total} items</span><span class="flight-progress__pct">${pct}%</span></div>
            <div class="meter" role="progressbar" aria-labelledby="flightLabel" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-valuetext="${done} of ${total} items checked"><span style="width:${pct}%"></span></div>
          </div>
        </div>
        <div class="button-row">
          ${nextPhase ? `<a class="btn btn--primary" href="#/checklist/${esc(nextPhase.id)}">${done ? 'Continue' : 'Start'}: ${esc(nextPhase.title)} ${icon('chevron-right')}</a>` : ''}
          <button type="button" class="btn" id="newFlight" ${done ? '' : 'disabled'}>${icon('reset')} New flight</button>
        </div>
        ${groups.map((g) => `
          <h2 class="section-title">${esc(g.name)}</h2>
          <ul class="phase-list">
            ${g.phases.map((ph) => {
              const s = phaseStats(pack, ph);
              const st = s.complete ? 'done' : (ph === nextPhase ? 'active' : (s.done ? 'partial' : 'todo'));
              const label = s.complete ? `<span class="badge badge--done">${icon('check', 'icon--sm')}Done</span>` : st === 'active' ? '<span class="badge badge--active">Next</span>' : '';
              return `<li><a class="phase-link" href="#/checklist/${esc(ph.id)}" data-state="${st}">
                <span class="phase-link__title">${esc(ph.title)}</span>
                <span class="phase-link__meta">${s.done}/${s.total}</span>
                <span class="phase-link__state">${label}${icon('chevron-right')}</span>
              </a></li>`;
            }).join('')}
          </ul>`).join('')}
        ${pack.disclaimer ? `<p class="disclaimer">${esc(pack.disclaimer)}</p>` : ''}
      </div>`;

    const nf = document.getElementById('newFlight');
    nf && nf.addEventListener('click', () => {
      const snapshot = structuredClone(state.progress[pack.id] || {});
      state.progress[pack.id] = {};
      save();
      renderOverview(pack);
      focusView();
      toast('All checklists cleared for a new flight.', 'Undo', () => {
        state.progress[pack.id] = snapshot; save(); renderOverview(pack); focusView();
        announce('Progress restored.');
      });
    });
    focusView();
  }

  function itemHTML(it, i, checked, inChecklist) {
    if ('warn' in it) {
      return `<li class="callout callout--caution">${icon('alert', 'callout__icon')}<div class="callout__text"><strong>Caution</strong>${esc(it.warn)}</div></li>`;
    }
    if (!('c' in it)) {
      const isSim = 'sim' in it;
      return `<li class="callout ${isSim ? 'callout--sim' : ''}">${icon(isSim ? 'monitor' : 'info', 'callout__icon')}<div class="callout__text">${isSim ? '<strong>Sim note</strong>' : ''}${esc(it.sim || it.n)}</div></li>`;
    }
    const id = `it-${i}`;
    const desc = [it.n ? `${id}-n` : '', it.sim ? `${id}-s` : ''].filter(Boolean).join(' ');
    return `<li class="item${inChecklist ? ' item--checklist' : ''}" data-index="${i}">
      <label class="item__label" for="${id}">
        <input class="item__check" type="checkbox" id="${id}" data-index="${i}" ${checked ? 'checked' : ''} ${desc ? `aria-describedby="${desc}"` : ''}>
        <span class="item__body">
          <span class="item__line">
            <span class="item__challenge">${esc(it.c)}</span>
            <span class="item__leader" aria-hidden="true"></span>
            <span class="item__response"><span class="sr-only">: </span>${esc(it.r)}</span>
          </span>
          ${it.n ? `<span class="item__note" id="${id}-n">${esc(it.n)}</span>` : ''}
          ${it.sim ? `<span class="item__sim" id="${id}-s"><span class="tag">Sim</span><span>${esc(it.sim)}</span></span>` : ''}
        </span>
      </label>
    </li>`;
  }

  function renderPhase(pack, phaseId) {
    const idx = pack.phases.findIndex((p) => p.id === phaseId);
    if (idx < 0) return go('#/checklist');
    const phase = pack.phases[idx];
    const prev = pack.phases[idx - 1];
    const next = pack.phases[idx + 1];
    const done = progressFor(pack.id, phase.id);

    const groups = [];
    let cur = { h: null, checklist: false, items: [] };
    groups.push(cur);
    phase.items.forEach((it, i) => {
      if ('h' in it) { cur = { h: it.h, checklist: !!it.checklist, items: [] }; groups.push(cur); }
      else cur.items.push([it, i]);
    });
    const itemsHTML = groups.filter((g) => g.h || g.items.length).map((g) => `
      <section class="items-group${g.checklist ? ' items-group--checklist' : ''}">
        ${g.h ? `<h2 class="items__heading${g.checklist ? ' items__heading--checklist' : ''}">${esc(g.h)}</h2>` : ''}
        <ul class="items">${g.items.map(([it, i]) => itemHTML(it, i, done.includes(i), g.checklist)).join('')}</ul>
      </section>`).join('');

    main.innerHTML = `
      <div class="view view--phase">
        <div class="phase-head">
          <div class="phase-head__row">
            <a class="icon-button icon-button--outlined" ${prev ? `href="#/checklist/${esc(prev.id)}" aria-label="Previous phase: ${esc(prev.title)}"` : 'aria-disabled="true" aria-label="No previous phase" style="opacity:.35;pointer-events:none"'}>${icon('chevron-left')}</a>
            <div class="phase-head__titles">
              <h1 class="phase-head__title">${esc(phase.title)}</h1>
              <div class="phase-head__count" id="phaseCount"></div>
            </div>
            <a class="icon-button icon-button--outlined" ${next ? `href="#/checklist/${esc(next.id)}" aria-label="Next phase: ${esc(next.title)}"` : 'aria-disabled="true" aria-label="No next phase" style="opacity:.35;pointer-events:none"'}>${icon('chevron-right')}</a>
          </div>
          <div class="meter" aria-hidden="true"><span id="phaseMeter"></span></div>
        </div>
        <a class="back-link" href="#/checklist">${icon('chevron-left', 'icon--sm')}All phases</a>
        <div id="items">${itemsHTML}</div>
        <div id="phaseFooter"></div>
      </div>`;

    const list = document.getElementById('items');
    list.addEventListener('change', (e) => {
      const cb = e.target.closest('.item__check');
      if (!cb) return;
      setChecked(pack, phase, +cb.dataset.index, cb.checked, false);
    });
    refreshPhase(pack, phase, next, idx);
    const head = main.querySelector('.phase-head');
    document.documentElement.style.setProperty('--sticky-top', `${document.querySelector('.appbar').offsetHeight + head.offsetHeight}px`);
    focusView('h1');
    window.scrollTo(0, 0);
  }

  function setChecked(pack, phase, i, on, fromButton) {
    const arr = progressFor(pack.id, phase.id);
    const pos = arr.indexOf(i);
    if (on && pos < 0) arr.push(i);
    if (!on && pos >= 0) arr.splice(pos, 1);
    save();
    const cb = document.getElementById(`it-${i}`);
    if (cb) cb.checked = on;
    const idx = pack.phases.indexOf(phase);
    refreshPhase(pack, phase, pack.phases[idx + 1], idx);
    const s = phaseStats(pack, phase);
    const it = phase.items[i];
    if (fromButton) announce(`${it.c}, ${it.r}. Checked. ${s.done} of ${s.total}.${s.complete ? ' Phase complete.' : ''}`);
    else if (s.complete) announce(`${phase.title} complete.`);
  }

  function refreshPhase(pack, phase, next, idx) {
    const s = phaseStats(pack, phase);
    const done = progressFor(pack.id, phase.id);
    document.getElementById('phaseCount').innerHTML = `<span>Phase ${idx + 1} of ${pack.phases.length}</span><span>${s.done}/${s.total} checked</span>`;
    document.getElementById('phaseMeter').style.width = `${s.total ? (s.done / s.total) * 100 : 0}%`;

    const ids = checkable(phase);
    const nextItem = ids.find((i) => !done.includes(i));
    document.querySelectorAll('.item[aria-current]').forEach((el) => el.removeAttribute('aria-current'));
    if (nextItem !== undefined) {
      const el = document.querySelector(`.item[data-index="${nextItem}"]`);
      el && el.setAttribute('aria-current', 'step');
    }

    const footer = document.getElementById('phaseFooter');
    if (s.complete) {
      footer.innerHTML = `
        <div class="phase-complete">${icon('check')}<span>${esc(phase.title)} complete</span></div>
        <div class="button-row">
          ${next ? `<a class="btn btn--primary btn--block" href="#/checklist/${esc(next.id)}">Next: ${esc(next.title)} ${icon('chevron-right')}</a>` : `<a class="btn btn--primary btn--block" href="#/checklist">Flight complete. Back to all phases</a>`}
          <button type="button" class="btn btn--block" data-act="reset">${icon('reset')} Reset this phase</button>
        </div>`;
    } else {
      const it = phase.items[nextItem];
      footer.innerHTML = `
        <div class="actionbar">
          <button type="button" class="btn" data-act="reset" ${s.done ? '' : 'disabled'} aria-label="Reset this phase">${icon('reset')}</button>
          <button type="button" class="btn btn--done" data-act="next" aria-describedby="nextItemDesc">${icon('check')} Check next</button>
          <span class="sr-only" id="nextItemDesc">${esc(it.c)}: ${esc(it.r)}</span>
        </div>`;
    }
    footer.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.act === 'next') {
        setChecked(pack, phase, nextItem, true, true);
        const after = document.querySelector('.item[aria-current="step"]');
        if (after) after.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        const nb = footer.querySelector('[data-act="next"]') || footer.querySelector('.btn--primary');
        nb && nb.focus();
      } else {
        const snapshot = [...done];
        state.progress[pack.id][phase.id] = [];
        save();
        renderPhase(pack, phase.id);
        toast(`${phase.title} reset.`, 'Undo', () => {
          state.progress[pack.id][phase.id] = snapshot; save(); renderPhase(pack, phase.id);
        });
      }
    }));
  }

  function renderReference(pack) {
    const secs = pack.reference || [];
    main.innerHTML = `
      <div class="view">
        <div class="view__head">
          <h1 class="view__title">Reference</h1>
          <p class="view__lede">Limits, speeds and planning figures for the ${esc(pack.name)}.</p>
        </div>
        ${secs.length ? secs.map((s, i) => `
          <section class="ref-section" aria-labelledby="ref-${i}">
            <h2 class="ref-title" id="ref-${i}">${esc(s.title)}</h2>
            <table class="ref-table" aria-labelledby="ref-${i}">
              <tbody>${(s.rows || []).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody>
            </table>
            ${s.note ? `<p class="ref-note">${esc(s.note)}</p>` : ''}
          </section>`).join('') : '<p class="empty">This aircraft pack has no reference data yet.</p>'}
        ${pack.disclaimer ? `<p class="disclaimer">${esc(pack.disclaimer)}</p>` : ''}
      </div>`;
    focusView();
  }

  function renderTips(pack) {
    const secs = pack.notes || [];
    main.innerHTML = `
      <div class="view">
        <div class="view__head">
          <h1 class="view__title">Sim tips</h1>
          <p class="view__lede">How this aircraft behaves in the sim, and where it differs from the real thing.</p>
        </div>
        ${secs.length ? secs.map((s) => `
          <h2 class="tips-title">${esc(s.title)}</h2>
          <ul class="tips">${(s.items || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`).join('') : '<p class="empty">No sim tips for this aircraft yet.</p>'}
        <p class="disclaimer">Pack v${esc(pack.version || '1.0.0')}${pack.updated ? `, updated ${esc(fmtDate(pack.updated))}` : ''}. App v${esc(V.version)}.</p>
      </div>`;
    focusView();
  }

  function renderAircraft() {
    const packs = allPacks();
    const ids = [...builtInOrder, ...Object.keys(importedPacks).filter((k) => !builtInOrder.includes(k))];
    main.innerHTML = `
      <div class="view">
        <div class="view__head">
          <h1 class="view__title">Aircraft</h1>
          <p class="view__lede">Choose the aircraft you're flying. Progress is saved separately for each one.</p>
        </div>
        <fieldset>
          <legend class="sr-only">Aircraft</legend>
          <ul class="choice-list">
            ${ids.map((id) => {
              const p = packs[id];
              const imported = !!importedPacks[id] && !builtInPacks[id];
              return `<li class="choice-row">
                <label class="choice">
                  <input type="radio" name="aircraft" value="${esc(id)}" ${state.aircraftId === id ? 'checked' : ''}>
                  <span class="choice__text">
                    <span class="choice__title">${esc(p.name)}</span>
                    <span class="choice__sub">${esc(p.variant || '')}</span>
                    <span class="choice__meta">${imported ? 'Added by you' : 'Built in'}, pack v${esc(p.version || '1.0.0')}${p.updated ? `, ${esc(fmtDate(p.updated))}` : ''}</span>
                  </span>
                </label>
                ${imported ? `<button type="button" class="icon-button icon-button--outlined" data-remove="${esc(id)}" aria-label="Remove ${esc(p.name)}">${icon('trash')}</button>` : ''}
              </li>`;
            }).join('')}
          </ul>
        </fieldset>

        <details class="panel" id="addPanel">
          <summary>${icon('upload')}Add an aircraft</summary>
          <div class="panel__body">
            <p class="hint">Load an aircraft pack (a .json file). Ask Hendrix to research and build one, or start from the template.</p>
            <div class="field">
              <label for="packFile">Pack file</label>
              <input type="file" id="packFile" accept=".json,application/json" aria-describedby="importError">
            </div>
            <div class="field">
              <label for="packText">Or paste pack JSON</label>
              <textarea id="packText" spellcheck="false" autocapitalize="off" aria-describedby="importError"></textarea>
            </div>
            <div id="importError" aria-live="assertive"></div>
            <div class="button-row">
              <button type="button" class="btn btn--primary" id="importBtn">${icon('upload')} Add aircraft</button>
              <a class="btn" href="aircraft/TEMPLATE.json" download="aircraft-template.json">${icon('download')} Template</a>
            </div>
          </div>
        </details>
      </div>`;

    main.querySelectorAll('input[name="aircraft"]').forEach((r) => r.addEventListener('change', () => {
      state.aircraftId = r.value; save(); updateAppbar();
      toast(`${packs[r.value].name} selected.`, 'Open checklists', () => go('#/checklist'));
    }));
    main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.remove;
      const removed = importedPacks[id];
      delete importedPacks[id]; savePacks();
      if (state.aircraftId === id) { state.aircraftId = builtInOrder[0] || null; save(); }
      renderAircraft();
      toast(`${removed.name} removed.`, 'Undo', () => { importedPacks[id] = removed; savePacks(); renderAircraft(); });
    }));

    const errBox = document.getElementById('importError');
    const showErrors = (errs) => {
      errBox.innerHTML = `<div class="error">${icon('alert', 'icon--sm')}<div><strong>That pack can't be added yet.</strong><ul>${errs.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div></div>`;
    };
    document.getElementById('importBtn').addEventListener('click', async () => {
      errBox.innerHTML = '';
      const file = document.getElementById('packFile').files[0];
      const raw = file ? await file.text() : document.getElementById('packText').value.trim();
      if (!raw) return showErrors(['Choose a pack file or paste the pack JSON first.']);
      let pack;
      try { pack = JSON.parse(raw); } catch (e) { return showErrors([`The JSON couldn't be read: ${e.message}`]); }
      const errs = validatePack(pack);
      if (errs.length) return showErrors(errs);
      if (builtInPacks[pack.id]) return showErrors([`"${pack.id}" is a built-in aircraft. Change the pack's "id" to add it as a separate aircraft.`]);
      const replacing = !!importedPacks[pack.id];
      const previous = importedPacks[pack.id];
      importedPacks[pack.id] = pack;
      if (!savePacks()) {
        if (previous) importedPacks[pack.id] = previous; else delete importedPacks[pack.id];
        return showErrors(['The phone ran out of storage space for aircraft packs. Remove an aircraft you no longer use, then try again.']);
      }
      state.aircraftId = pack.id; save();
      renderAircraft();
      updateAppbar();
      toast(`${pack.name} ${replacing ? 'updated' : 'added'}.`, 'Open checklists', () => go('#/checklist'));
    });
    focusView();
  }

  function renderSettings() {
    const pack = currentPack();
    const seg = (name, legend, opts, val) => `
      <fieldset>
        <legend>${legend}</legend>
        <div class="segmented">
          ${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${val === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div>
      </fieldset>`;
    const wakeSupported = 'wakeLock' in navigator;
    main.innerHTML = `
      <div class="view">
        <div class="view__head"><h1 class="view__title">Settings</h1></div>
        ${seg('theme', 'Display', [['dark', 'Dark'], ['night', 'Night'], ['day', 'Day']], state.theme)}
        <p class="hint" style="margin-top:-16px;margin-bottom:24px">Night uses red only, to protect your eyes in a dark room.</p>
        ${seg('text', 'Text size', [['m', 'Standard'], ['l', 'Large'], ['xl', 'Extra large']], state.text)}
        <div class="switch-row">
          <label class="switch-row__text" for="wakeToggle">
            <strong>Keep screen on</strong>
            <span class="hint" style="display:block;margin:0">${wakeSupported ? 'Stops the phone sleeping while the app is open.' : 'Not supported in this browser.'}</span>
          </label>
          <input type="checkbox" role="switch" class="switch" id="wakeToggle" ${state.wake ? 'checked' : ''} ${wakeSupported ? '' : 'disabled'}>
        </div>
        <h2 class="section-title">About</h2>
        <table class="ref-table" aria-label="App version">
          <tbody>
            <tr><th scope="row">Version</th><td>${esc(V.version)}</td></tr>
            <tr><th scope="row">Released</th><td>${esc(fmtDate(V.date))}</td></tr>
            <tr><th scope="row">Build</th><td translate="no">${esc(V.build)}</td></tr>
            <tr><th scope="row">Aircraft pack</th><td>${pack ? `${esc(pack.name)} v${esc(pack.version || '1.0.0')}` : 'None selected'}</td></tr>
          </tbody>
        </table>
        <div class="button-row"><button type="button" class="btn" id="checkUpdate">${icon('reset')} Check for updates</button></div>
        <p class="hint" style="margin-top:12px">Kneeboard works offline once installed. Progress and added aircraft are stored on this phone only.</p>
        <details class="panel">
          <summary>${icon('list')}What's new</summary>
          <div class="panel__body">
            ${(V.changes || []).map((c) => `
              <h3 class="changelog__title">Version ${esc(c.version)} <span class="changelog__date">${esc(fmtDate(c.date))}</span></h3>
              <ul class="changelog">${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`).join('')}
          </div>
        </details>
      </div>`;
    main.querySelectorAll('input[name="theme"]').forEach((r) => r.addEventListener('change', () => { state.theme = r.value; save(); applyPrefs(); }));
    main.querySelectorAll('input[name="text"]').forEach((r) => r.addEventListener('change', () => { state.text = r.value; save(); applyPrefs(); }));
    document.getElementById('wakeToggle').addEventListener('change', (e) => { state.wake = e.target.checked; save(); applyWake(); });
    document.getElementById('checkUpdate').addEventListener('click', checkForUpdate);
    focusView();
  }

  /* Keep the focused control clear of sticky and fixed bars (WCAG 2.4.11). */
  main.addEventListener('focusin', (e) => {
    const target = e.target.closest('.item, .choice') || e.target;
    if (target) target.scrollIntoView({ block: 'nearest' });
  });

  /* ---------- Boot ---------- */
  document.getElementById('aircraftButton').addEventListener('click', () => go('#/aircraft'));
  document.getElementById('settingsButton').addEventListener('click', () => go('#/settings'));
  let booted = false;
  window.addEventListener('hashchange', () => { if (booted) route(); });

  async function boot() {
    applyPrefs();
    try {
      const index = await (await fetch('aircraft/index.json')).json();
      const packs = await Promise.all(index.packs.map((f) => fetch(`aircraft/${f}`).then((r) => r.json())));
      packs.forEach((p) => { builtInPacks[p.id] = p; builtInOrder.push(p.id); });
    } catch (e) {
      console.error('Could not load built-in aircraft', e);
    }
    if (!state.aircraftId || !allPacks()[state.aircraftId]) {
      state.aircraftId = builtInOrder[0] || Object.keys(importedPacks)[0] || null;
      save();
    }
    booted = true;
    route();
    applyWake();
  }
  boot();

  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) toast('A new version is ready.', 'Reload', () => location.reload());
    });
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
