// Annotation app: Supabase auth + database, no build step.
// Pages (hash routes): #/ item list · #/item/<id> annotate · #/codebook
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { marked } from 'https://cdn.jsdelivr.net/npm/marked@12/lib/marked.esm.js';
import { CONFIG } from './config.js?v=20261208000836';
import { SPEC } from './fields.js?v=20261208000836';

const sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// ---------- small helpers ----------
const $ = (sel, el = document) => el.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const human = (code) => String(code).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);
let toastTimer;
function toast(msg, ms = 2500) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
async function fetchAll(build) {
  const out = []; const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await build().range(from, from + page - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < page) return out;
  }
}
const FIELD = Object.fromEntries(SPEC.fields.map((f) => [f.key, f]));
const EV_KEYS = Object.keys(SPEC.evidence);
const GATE_KEEP = new Set(['own_use', 'stance', 'crisis', 'confidence', 'other_note']);

// ---------- state ----------
const S = {
  user: null,
  items: null,          // list rows
  anns: null,           // all annotation status rows
  order: JSON.parse(sessionStorage.getItem('order') || '[]'),
  cur: null,            // {item, data, status, llm, dirty, saving, pending, errors, extOpen}
};

// ---------- auth ----------
async function init() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey) {
    $('#app').replaceChildren(h('p', { class: 'pad' }, 'Not configured: config.js has no Supabase URL/key. Run webapp/gen_web.py.'));
    return;
  }
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user || null;
  sb.auth.onAuthStateChange((_ev, session) => {
    const was = S.user?.id; S.user = session?.user || null;
    if (was !== S.user?.id) { S.items = null; S.anns = null; route(); }
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', (e) => { if (S.cur?.dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', onKey);
  route();
}

function renderNav() {
  const nav = $('#nav');
  if (!S.user) { nav.replaceChildren(); return; }
  nav.replaceChildren(
    h('a', { href: '#/' }, 'Parts'),
    h('a', { href: '#/codebook' }, 'Codebook'),
    h('span', { class: 'who' }, S.user.email),
    h('button', { class: 'linkbtn', onclick: changePassword }, 'Change password'),
    h('button', { class: 'linkbtn', onclick: async () => { if (await leaveItem()) { await sb.auth.signOut(); location.hash = '#/'; } } }, 'Sign out'),
  );
}

function renderLogin() {
  const err = h('div', { class: 'err' });
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'margin-top:16px;width:100%' }, 'Sign in');
  const form = h('form', {
    class: 'login',
    onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
      btn.disabled = false;
      if (error) err.textContent = error.message;
    },
  },
  h('h1', {}, 'Sign in'),
  h('p', { class: 'muted' }, 'Accounts are created by the project admin.'),
  h('label', {}, 'Email'), email, h('label', {}, 'Password'), pw, btn, err);
  $('#app').replaceChildren(form);
  email.focus();
}

async function changePassword() {
  const p1 = prompt('New password (at least 8 characters):');
  if (!p1) return;
  if (p1.length < 8) return toast('Password too short.');
  if (prompt('Type it again:') !== p1) return toast('Passwords did not match.');
  const { error } = await sb.auth.updateUser({ password: p1 });
  toast(error ? `Not changed: ${error.message}` : 'Password changed.');
}

// ---------- routing ----------
async function route() {
  renderNav();
  if (!S.user) { S.cur = null; return renderLogin(); }
  const hash = location.hash || '#/';
  const m = hash.match(/^#\/item\/([\w-]+)/);
  if (!m && S.cur && !(await leaveItem())) return;
  try {
    if (m) return await openItem(decodeURIComponent(m[1]));
    if (hash.startsWith('#/codebook')) return await renderCodebook();
    const pm = hash.match(/^#\/part\/(\d+)/);
    if (pm) return await renderPart(Number(pm[1]));
    return await renderHome();
  } catch (e) {
    console.error(e);
    $('#app').replaceChildren(h('p', { class: 'pad' }, `Error: ${e.message || e}`));
  }
}

async function leaveItem() {
  if (!S.cur) return true;
  if (S.cur.dirty) await saveNow();
  if (S.cur.dirty && !confirm('Your last changes have not been saved yet. Leave anyway?')) return false;
  S.cur = null; hideSelPop();
  return true;
}

// ---------- home (parts) ----------
async function loadList(force = false) {
  if (!S.items || force) {
    S.items = await fetchAll(() => sb.from('items')
      .select('item_id,part,cohort,n_posts,llm_tier,crisis_flag,llm_own_use:llm->annotation->>own_use').order('item_id'));
  }
  S.anns = await fetchAll(() => sb.from('annotations').select('item_id,annotator,annotator_email,status,updated_at'));
}

function annsByItem() {
  const m = new Map();
  for (const a of S.anns) { if (!m.has(a.item_id)) m.set(a.item_id, []); m.get(a.item_id).push(a); }
  return m;
}

const nameOf = (email) => (email || '?').split('@')[0];
const pctOf = (n, d) => `${Math.round((100 * n) / Math.max(d, 1))}%`;
const ago = (t) => {
  const s = (Date.now() - Date.parse(t)) / 1000;
  if (!(s >= 0)) return '';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

// Per-part summary: totals, items done by anyone, and who has started it.
function partSummary() {
  const by = annsByItem();
  const parts = new Map();
  for (const it of S.items) {
    if (!parts.has(it.part)) parts.set(it.part, { part: it.part, items: [], doneAny: 0, people: new Map() });
    const p = parts.get(it.part);
    p.items.push(it);
    const rows = by.get(it.item_id) || [];
    if (rows.some((a) => a.status === 'done')) p.doneAny += 1;
    for (const a of rows) {
      if (!p.people.has(a.annotator)) p.people.set(a.annotator, { id: a.annotator, email: a.annotator_email, done: 0, prog: 0, skipped: 0, last: '' });
      const q = p.people.get(a.annotator);
      if (a.status === 'done') q.done += 1; else if (a.status === 'skipped') q.skipped += 1; else q.prog += 1;
      if ((a.updated_at || '') > q.last) q.last = a.updated_at || '';
    }
  }
  return [...parts.values()].sort((a, b) => a.part - b.part);
}

function setOrder(ids) { S.order = ids; sessionStorage.setItem('order', JSON.stringify(ids)); }
function partIds(part) { return (S.items || []).filter((i) => i.part === part).map((i) => i.item_id); }

// First item in the part that I haven't finished (done/skipped), else the first item.
function nextForMe(p) {
  const mine = new Map(S.anns.filter((a) => a.annotator === S.user.id).map((a) => [a.item_id, a.status]));
  const ids = p.items.map((i) => i.item_id);
  return ids.find((id) => mine.get(id) === 'in_progress') || ids.find((id) => !mine.has(id)) || ids.find((id) => mine.get(id) !== 'done') || ids[0];
}

function startPart(p) { setOrder(p.items.map((i) => i.item_id)); location.hash = `#/item/${nextForMe(p)}`; }

function peopleLine(p) {
  const ppl = [...p.people.values()].sort((a, b) => (b.last > a.last ? 1 : -1));
  if (!ppl.length) return h('div', { class: 'people none' }, 'Not started yet');
  return h('div', { class: 'people' },
    h('span', { class: 'muted' }, 'Working on it: '),
    ...ppl.map((q) => h('span', {
      class: `who-chip${q.id === S.user.id ? ' me' : ''}`,
      title: `${q.email} · last saved ${ago(q.last)}`,
    }, q.id === S.user.id ? 'you' : nameOf(q.email),
    h('small', {}, ` ${q.done} done${q.prog ? `, ${q.prog} in progress` : ''}${q.skipped ? `, ${q.skipped} skipped` : ''}`))));
}

async function renderHome() {
  $('#app').replaceChildren(h('p', { class: 'muted pad' }, 'Loading…'));
  await loadList();
  const parts = partSummary();
  const total = S.items.length;
  const by = annsByItem();
  const anyDone = S.items.filter((i) => (by.get(i.item_id) || []).some((a) => a.status === 'done')).length;
  const myDone = S.anns.filter((a) => a.annotator === S.user.id && a.status === 'done').length;
  const inProg = S.items.filter((i) => { const r = by.get(i.item_id) || []; return r.length && !r.some((a) => a.status === 'done'); }).length;
  const people = new Set(S.anns.map((a) => a.annotator)).size;
  const started = parts.filter((p) => p.people.size).length;
  const totalAnns = S.anns.filter((a) => a.status === 'done').length;

  const stat = (big, label, bar) => h('div', { class: 'stat' }, h('b', {}, big), h('span', { class: 'muted' }, label),
    bar != null ? h('div', { class: 'bar' }, h('span', { style: `width:${bar}` })) : null);

  const cards = parts.map((p) => {
    const mine = p.people.get(S.user.id);
    const n = p.items.length;
    const complete = p.doneAny === n;
    return h('div', { class: `pcard${complete ? ' complete' : ''}${p.people.size ? ' started' : ''}`, 'data-part': p.part },
      h('div', { class: 'phead' },
        h('a', { href: `#/part/${p.part}`, class: 'pname' }, `Part ${p.part}`),
        h('span', { class: 'pcount' }, `${p.doneAny} / ${n} done`)),
      h('div', { class: 'bar wide' }, h('span', { style: `width:${pctOf(p.doneAny, n)}` })),
      peopleLine(p),
      h('div', { class: 'pfoot' },
        h('span', { class: 'muted' }, mine ? `You: ${mine.done} / ${n} done` : `${n} items`),
        h('a', { href: `#/part/${p.part}`, class: 'muted' }, 'View items'),
        h('button', { class: `btn small${mine ? ' primary' : ''}`, onclick: () => startPart(p) },
          mine ? (mine.done >= n ? 'Review' : 'Continue') : 'Start')),
    );
  });

  $('#app').replaceChildren(h('div', { class: 'listwrap' },
    h('div', { class: 'homehead' },
      h('h1', {}, 'Annotation parts'),
      h('button', { class: 'btn small', onclick: () => renderHome() }, 'Refresh')),
    h('div', { class: 'stats' },
      stat(`${anyDone} / ${total}`, 'items done by at least one person', pctOf(anyDone, total)),
      stat(`${myDone}`, 'items done by you'),
      stat(`${inProg}`, 'items started, not yet done'),
      stat(`${started} / ${parts.length}`, 'parts started'),
      stat(`${people}`, `annotator${people === 1 ? '' : 's'} active · ${totalAnns} annotations done`),
    ),
    h('p', { class: 'muted hint' }, 'Pick a part to work on. If someone is already working on a part, the card says who, so you can choose another one.'),
    h('div', { class: 'pgrid' }, ...cards)));
}

async function renderPart(part) {
  $('#app').replaceChildren(h('p', { class: 'muted pad' }, 'Loading…'));
  await loadList();
  const p = partSummary().find((x) => x.part === part);
  if (!p) { $('#app').replaceChildren(h('p', { class: 'pad' }, `No part ${part}.`)); return; }
  setOrder(p.items.map((i) => i.item_id));
  const by = annsByItem();
  const n = p.items.length;
  const mine = p.people.get(S.user.id);
  const rows = p.items.map((i) => {
    const rs = by.get(i.item_id) || [];
    const my = rs.find((a) => a.annotator === S.user.id);
    const others = rs.filter((a) => a.annotator !== S.user.id);
    return h('tr', {},
      h('td', {}, h('a', { href: `#/item/${i.item_id}` }, i.item_id)),
      h('td', {}, i.n_posts),
      h('td', {}, i.llm_own_use || '', i.crisis_flag ? h('span', { class: 'chip crisis', title: 'May contain suicidal content' }, 'care') : null),
      h('td', {}, others.length ? others.map((a) => h('span', { class: `chip ${a.status}`, title: `${a.annotator_email}: ${human(a.status)}` }, nameOf(a.annotator_email))) : h('span', { class: 'muted' }, '—')),
      h('td', {}, my ? h('span', { class: `chip ${my.status}` }, human(my.status)) : h('span', { class: 'muted' }, 'not started')),
    );
  });
  $('#app').replaceChildren(h('div', { class: 'listwrap' },
    h('div', { class: 'homehead' },
      h('a', { href: '#/' }, '← All parts'),
      h('h1', {}, `Part ${part}`),
      h('span', { class: 'muted' }, `${p.doneAny} / ${n} done by at least one person${mine ? ` · you: ${mine.done} done` : ''}`),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn primary', onclick: () => startPart(p) }, mine ? 'Continue' : 'Start this part')),
    peopleLine(p),
    h('table', { class: 'items' },
      h('thead', {}, h('tr', {}, ['Item', 'Posts', 'AI: own use', 'Others', 'You'].map((t) => h('th', {}, t)))),
      h('tbody', {}, ...rows))));
}

// ---------- codebook ----------
async function renderCodebook() {
  const md = await (await fetch('codebook.md?v=20261208000836', { cache: 'no-cache' })).text();
  const div = h('div', { class: 'codebook' });
  div.innerHTML = marked.parse(md); // our own file, not user content
  $('#app').replaceChildren(div);
}

// ---------- item ----------
function initialData(item) {
  const a = clone(item.llm.annotation);
  for (const k of EV_KEYS) a[k] = (a[k] || []).map((e) => ({ ...e, source: 'ai' }));
  if (item.cohort === 'new2025' && item.v1_immigrant) a.is_immigrant_to_canada = item.v1_immigrant;
  a.confidence = null;   // the annotator's own confidence
  a.other_note = '';     // the annotator's own note; the AI note is shown separately
  return a;
}

function llmValue(key) {
  const it = S.cur.item;
  if (key === 'is_immigrant_to_canada' && it.cohort === 'new2025' && it.v1_immigrant) return it.v1_immigrant;
  if (key === 'confidence' || key === 'other_note') return undefined;
  return it.llm.annotation[key];
}

const draftKey = (id) => `draft:${S.user.id}:${id}`;

async function openItem(id) {
  if (S.cur && S.cur.item.item_id !== id && !(await leaveItem())) return;
  if (S.cur?.item.item_id === id) return renderItem();
  $('#app').replaceChildren(h('p', { class: 'muted pad' }, `Loading ${id}…`));
  const [{ data: item, error: e1 }, { data: mineRow, error: e2 }] = await Promise.all([
    sb.from('items').select('*').eq('item_id', id).maybeSingle(),
    sb.from('annotations').select('data,status,updated_at').eq('item_id', id).eq('annotator', S.user.id).maybeSingle(),
  ]);
  if (e1 || e2) throw (e1 || e2);
  if (!item) { $('#app').replaceChildren(h('p', { class: 'pad' }, `No item ${id}.`)); return; }
  S.cur = { item, data: mineRow?.data || initialData(item), status: mineRow?.status || null,
    dirty: false, saving: false, inflight: null, errors: [], extOpen: false, saveState: mineRow ? 'saved' : 'new' };
  const draft = JSON.parse(localStorage.getItem(draftKey(id)) || 'null');
  if (draft && (!mineRow || draft.t > Date.parse(mineRow.updated_at))) {
    S.cur.data = draft.data; S.cur.dirty = true;
    toast('Restored your unsaved changes for this item.');
    scheduleSave(200);
  }
  renderItem();
}

function setData(mut, { rerenderPosts = false, rerender = true } = {}) {
  mut(S.cur.data);
  S.cur.dirty = true;
  localStorage.setItem(draftKey(S.cur.item.item_id), JSON.stringify({ data: S.cur.data, t: Date.now() }));
  scheduleSave();
  if (rerender) renderForm();
  if (rerenderPosts) renderPosts();
  updateSaveState();
}

let saveTimer;
function scheduleSave(ms = 700) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, ms); }

// Saves are serialised per item: a new save waits for the one in flight, so the last write always wins.
async function saveNow(status) {
  const c = S.cur; if (!c) return true;
  clearTimeout(saveTimer);
  while (c.inflight) await c.inflight;
  if (!c.dirty && !status) return true;
  c.inflight = (async () => {
    c.saving = true; updateSaveState();
    const newStatus = status || (c.status === 'done' || c.status === 'skipped' ? c.status : 'in_progress');
    const snapshot = JSON.stringify(c.data);
    const { error } = await sb.from('annotations').upsert({
      item_id: c.item.item_id, annotator: S.user.id, data: c.data, status: newStatus, codebook_version: SPEC.codebook_version,
    }, { onConflict: 'item_id,annotator' });
    c.saving = false;
    if (error) {
      c.saveState = 'error'; c.saveError = error.message; updateSaveState();
      setTimeout(() => { if (S.cur === c && c.dirty) saveNow(); }, 5000);
      return false;
    }
    c.status = newStatus;
    if (JSON.stringify(c.data) === snapshot) { c.dirty = false; localStorage.removeItem(draftKey(c.item.item_id)); }
    c.saveState = 'saved'; updateSaveState();
    const row = S.anns?.find((a) => a.item_id === c.item.item_id && a.annotator === S.user.id);
    if (row) row.status = newStatus;
    else S.anns?.push({ item_id: c.item.item_id, annotator: S.user.id, annotator_email: S.user.email, status: newStatus });
    return true;
  })();
  try { return await c.inflight; } finally { c.inflight = null; }
}

function updateSaveState() {
  const el = $('#savestate'); const c = S.cur; if (!el || !c) return;
  el.className = 'savestate';
  if (c.saving) el.textContent = 'Saving…';
  else if (c.saveState === 'error') { el.textContent = 'Not saved, retrying…'; el.classList.add('error'); el.title = c.saveError || ''; }
  else if (c.dirty) el.textContent = 'Unsaved changes';
  else if (c.saveState === 'saved') { el.textContent = `Saved${c.status ? ` · ${human(c.status)}` : ''}`; el.classList.add('saved'); }
  else el.textContent = 'Not started';
}

function validate(d) {
  const errs = [];
  if (!d.own_use) errs.push('own_use');
  if (!d.stance) errs.push('stance');
  if (d.own_use && d.own_use !== 'no') {
    for (const f of SPEC.fields) {
      if (f.part !== 'core' || f.human_only || GATE_KEEP.has(f.key)) continue;
      if (f.cohort && f.cohort !== S.cur.item.cohort) continue;
      if (f.type === 'multi' && !(d[f.key] || []).length) errs.push(f.key);
      if (f.type === 'single' && !d[f.key]) errs.push(f.key);
    }
  }
  return errs;
}

async function finish(status) {
  const c = S.cur;
  if (status === 'done') {
    c.errors = validate(c.data);
    if (c.errors.length) { renderForm(); toast(`Please fill: ${c.errors.map((k) => FIELD[k].label).join(', ')}`, 4000); return; }
  }
  c.dirty = true;
  const ok = await saveNow(status);
  if (ok === false) return toast('Could not save. Check your connection; it will keep retrying.');
  toast(status === 'done' ? 'Marked done.' : 'Skipped.');
  go(+1);
}

async function go(step) {
  const it = S.cur?.item;
  if (!it) return;
  if (!S.items) { try { await loadList(); } catch { /* fall back to this item only */ } }
  if (!S.order.includes(it.item_id)) setOrder(partIds(it.part).length ? partIds(it.part) : [it.item_id]);
  const i = S.order.indexOf(it.item_id);
  const next = S.order[i + step];
  if (i >= 0 && next) location.hash = `#/item/${next}`;
  else { toast(step > 0 ? `End of part ${it.part}.` : 'Start of the part.'); if (step > 0) location.hash = `#/part/${it.part}`; }
}

function onKey(e) {
  if (!S.cur) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); finish('done'); }
  if (e.key === 'Escape') hideSelPop();
}

function renderItem() {
  const it = S.cur.item;
  if (!S.order.includes(it.item_id) && partIds(it.part).length) setOrder(partIds(it.part));
  const ids = S.order;
  const pos = ids.indexOf(it.item_id);
  const crisis = it.crisis_flag;
  const bar = h('div', { class: 'itembar' },
    h('a', { href: `#/part/${it.part}` }, `← Part ${it.part}`),
    h('span', { class: 'title' }, it.item_id),
    h('span', { class: 'muted' }, `Part ${it.part} · ${it.cohort} · ${it.n_posts} post${it.n_posts === 1 ? '' : 's'}${pos >= 0 ? ` · ${pos + 1} of ${ids.length}` : ''}`),
    h('span', { class: 'spacer' }),
    h('span', { id: 'savestate', class: 'savestate' }),
    h('button', { class: 'btn', onclick: () => go(-1) }, '‹ Prev'),
    h('button', { class: 'btn', onclick: () => go(+1) }, 'Next ›'),
    h('button', { class: 'btn', onclick: () => finish('skipped'), title: 'Come back to it later' }, 'Skip'),
    h('button', { class: 'btn primary', onclick: () => finish('done'), title: 'Ctrl/Cmd + Enter' }, 'Done & next'),
  );
  const banner = crisis ? h('div', { class: 'banner' },
    'This item may describe suicidal thoughts or self-harm. Take a break whenever you need to. ',
    'If you are struggling yourself, in Canada you can call or text 9-8-8 any time.') : null;
  const cols = h('div', { class: `cols${crisis ? ' withbanner' : ''}` },
    h('section', { class: 'pane', id: 'posts' }), h('section', { class: 'pane', id: 'form' }));
  $('#app').replaceChildren(bar, banner || '', cols);
  $('#posts').addEventListener('mouseup', onSelect);
  $('#posts').addEventListener('scroll', hideSelPop);
  renderPosts(); renderForm(); updateSaveState();
}

// ---------- posts + evidence highlighting ----------
function fullText(p) { return p.title ? `${p.title}\n${p.text}` : p.text; }

function renderPosts() {
  const it = S.cur.item; const d = S.cur.data;
  const focal = d.focal_post_no ?? it.focal_post_no;
  const pane = $('#posts'); const keep = pane.scrollTop;
  const expanded = S.cur.expanded || (S.cur.expanded = new Set([focal]));
  pane.replaceChildren(
    h('div', { class: 'legend' },
      ...EV_KEYS.map((k) => h('span', {}, h('i', { style: `background:var(--ev-${k})` }), SPEC.evidence[k])),
      h('span', {}, 'Select text in a post to add evidence.')),
    ...it.posts.map((p) => {
      const txt = fullText(p);
      const ranges = [];
      for (const k of EV_KEYS) for (const [idx, e] of (d[k] || []).entries()) {
        if (e.post_no === p.post_no && e.start != null && e.end > e.start) ranges.push({ s: e.start, e: e.end, k, idx });
      }
      const body = h('div', { class: 'body', dataset: { post: p.post_no } }, segments(txt, ranges, p.title ? p.title.length : 0));
      const long = txt.length > 1800 && !ranges.length && !expanded.has(p.post_no);
      if (long) body.classList.add('collapsed');
      return h('article', { class: `post${p.post_no === focal ? ' focal' : ''}`, id: `post-${p.post_no}` },
        h('header', {}, h('span', { class: 'n' }, `[${p.post_no}]`), p.date || '', '·', p.type, '·', `r/${p.subreddit || '?'}`,
          p.post_no === focal ? h('span', { class: 'chip' }, 'focal') : null),
        body,
        long ? h('button', { class: 'btn small more', onclick: () => { expanded.add(p.post_no); renderPosts(); } }, `Show full post (${txt.length.toLocaleString()} characters)`) : null);
    }));
  pane.scrollTop = keep;
}

function segments(txt, ranges, titleLen) {
  const cuts = new Set([0, txt.length, titleLen]);
  for (const r of ranges) { cuts.add(Math.max(0, Math.min(txt.length, r.s))); cuts.add(Math.max(0, Math.min(txt.length, r.e))); }
  const pts = [...cuts].filter((x) => x >= 0 && x <= txt.length).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]; const b = pts[i + 1]; if (b <= a) continue;
    const piece = txt.slice(a, b);
    const cover = ranges.filter((r) => r.s <= a && r.e >= b);
    let node = document.createTextNode(piece);
    if (cover.length) {
      const sp = h('span', { class: `hl hl-${cover[0].k}${cover.length > 1 ? ' multi' : ''}`,
        title: cover.map((r) => SPEC.evidence[r.k]).join(' + '), dataset: { ev: `${cover[0].k}:${cover[0].idx}` } });
      sp.append(node); node = sp;
    }
    if (a < titleLen) { const t = h('span', { class: 'ttl' }); t.append(node); node = t; }
    out.push(node);
  }
  return out;
}

function offsetIn(container, node, off) {
  const r = document.createRange(); r.selectNodeContents(container); r.setEnd(node, off);
  return r.toString().length;
}

function onSelect() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return hideSelPop();
  const range = sel.getRangeAt(0);
  const bodyA = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.body');
  const bodyB = (range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement)?.closest('.body');
  if (!bodyA || bodyA !== bodyB) return hideSelPop();
  let s = offsetIn(bodyA, range.startContainer, range.startOffset);
  let e = offsetIn(bodyA, range.endContainer, range.endOffset);
  const postNo = Number(bodyA.dataset.post);
  const p = S.cur.item.posts.find((x) => x.post_no === postNo);
  const txt = fullText(p);
  while (s < e && /\s/.test(txt[s])) s++;
  while (e > s && /\s/.test(txt[e - 1])) e--;
  if (e - s < 2) return hideSelPop();
  const quote = txt.slice(s, e);
  const gated = S.cur.data.own_use === 'no';
  const keys = EV_KEYS.filter((k) => !gated || k === 'own_use_evidence');
  hideSelPop();
  const rect = range.getBoundingClientRect();
  const pop = h('div', { id: 'selpop', style: `left:${Math.max(8, rect.left + window.scrollX)}px;top:${rect.bottom + window.scrollY + 6}px` },
    h('span', {}, 'Add as evidence:'),
    ...keys.map((k) => h('button', {
      style: `background:var(--ev-${k})`,
      onmousedown: (ev) => ev.preventDefault(),
      onclick: () => {
        setData((d) => { d[k] = [...(d[k] || []), { post_no: postNo, quote, start: s, end: e, source: 'human' }]; }, { rerenderPosts: true });
        window.getSelection().removeAllRanges(); hideSelPop();
      },
    }, SPEC.evidence[k])));
  document.body.append(pop);
}
function hideSelPop() { $('#selpop')?.remove(); }

function flashEvidence(k, idx, postNo) {
  const el = document.querySelector(`[data-ev="${k}:${idx}"]`) || document.getElementById(`post-${postNo}`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

// ---------- form ----------
function renderForm() {
  const c = S.cur; const d = c.data; const ai = c.item.llm.annotation;
  const pane = $('#form'); if (!pane) return;
  const keep = pane.scrollTop;
  const gated = d.own_use === 'no';
  const visible = (f) => {
    if (f.cohort && f.cohort !== c.item.cohort) return false;
    if (gated && f.part === 'core' && !GATE_KEEP.has(f.key)) return false;
    if (f.show_if && d[f.show_if[0]] !== f.show_if[1]) return false;
    return true;
  };
  const core = SPEC.fields.filter((f) => f.part === 'core' && visible(f));
  const ext = SPEC.fields.filter((f) => f.part === 'extended');
  const aiBox = h('div', { class: 'ai' },
    h('div', { class: 'lbl' }, `AI pre-fill · ${c.item.llm.model || ''} · confidence ${ai.confidence || '?'}`),
    h('div', {}, ai.context_summary || ''),
    ai.other_note ? h('div', { class: 'muted', style: 'margin-top:4px' }, `AI note: ${ai.other_note}`) : null);
  const legend = h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'aidot' }), 'AI suggestion'),
    h('span', {}, 'Pre-ticked answers are the AI\'s. Confirm or change each one.'));
  const details = h('details', { class: 'ext', ontoggle: (e) => { c.extOpen = e.target.open; } },
    h('summary', {}, 'Extended fields (pre-filled by AI; fix only if clearly wrong)'),
    ...ext.map(renderField));
  if (c.extOpen) details.open = true;
  pane.replaceChildren(aiBox, legend, ...core.map(renderField), gated ? null : details);
  pane.scrollTop = keep;
}

function renderField(f) {
  const d = S.cur.data; const aiVal = llmValue(f.key); const val = d[f.key];
  const changed = aiVal !== undefined && f.type !== 'text' && !same(val ?? null, aiVal ?? null);
  const invalid = S.cur.errors.includes(f.key);
  const head = h('div', { class: 'fh' },
    h('span', { class: 'fl' }, f.label, f.required ? ' *' : ''),
    changed ? h('span', { class: 'changed', title: `AI: ${JSON.stringify(aiVal)}` }, 'changed from AI') : null,
    f.help ? h('span', { class: 'help' }, f.help) : null);
  let body;
  const set = (v, opts) => setData((dd) => { dd[f.key] = v; S.cur.errors = S.cur.errors.filter((k) => k !== f.key); }, opts);
  if (f.type === 'single') {
    body = h('div', { class: 'opts' }, f.options.map((o) => h('button', {
      class: `opt${val === o.code ? ' on' : ''}${aiVal === o.code ? ' ai' : ''}`, title: o.desc || '',
      onclick: () => set(val === o.code && !f.required ? null : o.code, { rerenderPosts: f.key === 'own_use' }),
    }, human(o.code))));
  } else if (f.type === 'multi') {
    const cur = val || [];
    body = h('div', { class: 'opts' }, f.options.map((o) => h('button', {
      class: `opt${cur.includes(o.code) ? ' on' : ''}${(aiVal || []).includes(o.code) ? ' ai' : ''}`, title: o.desc || '',
      onclick: () => {
        let next = cur.includes(o.code) ? cur.filter((x) => x !== o.code) : [...cur, o.code];
        if (o.code === 'none_stated' && next.includes('none_stated')) next = ['none_stated'];
        else if (next.length > 1) next = next.filter((x) => x !== 'none_stated');
        set(next);
      },
    }, human(o.code))));
  } else if (f.type === 'bool') {
    body = h('div', { class: 'opts' }, [[true, 'Yes'], [false, 'No']].map(([v, t]) => h('button', {
      class: `opt${val === v ? ' on' : ''}${aiVal === v ? ' ai' : ''}`, onclick: () => set(v),
    }, t)));
  } else if (f.type === 'text') {
    body = h('textarea', { oninput: (e) => set(e.target.value, { rerender: false }) });
    body.value = val || '';
  } else if (f.type === 'tags') {
    const cur = val || [];
    const input = h('input', { type: 'text', placeholder: 'Add a tool, press Enter',
      onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); set([...cur, e.target.value.trim()]); } } });
    body = h('div', { class: 'tags' },
      cur.map((t, i) => h('span', { class: 'tag' }, t, h('button', { title: 'Remove', onclick: () => set(cur.filter((_, j) => j !== i)) }, '×'))), input);
  }
  const evBlock = f.evidence ? renderEvidence(f.evidence) : null;
  return h('div', { class: `field${invalid ? ' invalid' : ''}`, id: `f-${f.key}` }, head, body, evBlock);
}

function renderEvidence(k) {
  const list = S.cur.data[k] || [];
  return h('div', { class: 'evlist' },
    list.length ? list.map((e, i) => h('div', { class: `ev${e.start == null ? ' missing' : ''}`, style: `background:var(--ev-${k})` },
      h('span', { class: 'q', title: e.start == null ? 'Quote not found in the post text' : 'Show in post', onclick: () => flashEvidence(k, i, e.post_no) },
        `[${e.post_no}] “${e.quote}”`, e.source === 'human' ? '' : ' (AI)'),
      h('button', { class: 'x', title: 'Remove', onclick: () => setData((d) => { d[k] = d[k].filter((_, j) => j !== i); }, { rerenderPosts: true }) }, '×')))
      : h('span', { class: 'evhint' }, 'No evidence yet. Select text in a post to add some.'));
}

init();
