// Booking forms show only what is still open: a calendar for room stays and events, and time buttons for tables.
// The database refuses double bookings by itself (migration 0039); this file makes that visible before sending.
// If availability cannot be loaded, the normal date and time boxes stay as they are.
(() => {
  const env = window.__ENV;
  if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) return;

  const rpc = async (name, body) => {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    if (!res.ok) throw new Error('availability unavailable');
    return res.json();
  };

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => new Date(`${s}T00:00:00`);
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  // today at the hotel (Philippine time), whatever the visitor's phone is set to
  const manila = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Manila' });
  const today = () => manila().slice(0, 10);
  const pretty = (s) => parse(s).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  const time12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  /* Month calendar. dayState(date) -> { off: bool, label?: string, mark?: 'start' | 'end' | 'mid' } */
  function calendar(host, dayState, onPick) {
    let month = today().slice(0, 7);
    const draw = () => {
      const [y, m] = month.split('-').map(Number);
      const first = new Date(y, m - 1, 1);
      const days = new Date(y, m, 0).getDate();
      const t = today();
      const head = el('div', 'cal-head');
      const nav = (step, text, label) => {
        const b = el('button', 'cal-nav', text); b.type = 'button'; b.setAttribute('aria-label', label);
        b.addEventListener('click', () => { const d = new Date(y, m - 1 + step, 1); month = iso(d).slice(0, 7); draw(); });
        return b;
      };
      const prev = nav(-1, '‹', 'Previous month');
      const next = nav(1, '›', 'Next month');
      prev.disabled = month <= t.slice(0, 7);
      next.disabled = month >= addDays(t, 365).slice(0, 7);
      head.append(prev, el('strong', '', first.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })), next);
      const grid = el('div', 'cal-grid');
      ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].forEach((d) => grid.append(el('span', 'cal-dow', d)));
      for (let i = 0; i < first.getDay(); i++) grid.append(el('span'));
      for (let n = 1; n <= days; n++) {
        const ds = `${month}-${pad(n)}`;
        const st = ds < t ? { off: true } : dayState(ds);
        const b = el('button', `cal-day${st.off ? ' off' : ''}${st.full ? ' full' : ''}${st.mark ? ` ${st.mark}` : ''}`, String(n));
        b.type = 'button';
        b.disabled = Boolean(st.off);
        b.setAttribute('aria-label', `${pretty(ds)}${st.full ? ', fully booked' : st.off ? ', not available' : ''}`);
        if (st.mark) b.setAttribute('aria-pressed', 'true');
        b.addEventListener('click', () => { onPick(ds); draw(); });
        grid.append(b);
      }
      host.replaceChildren(head, grid);
    };
    draw();
    return { draw, show: (ds) => { if (ds) month = ds.slice(0, 7); draw(); } };
  }

  // keep the original input (so the form still sends its value) but take it off the screen
  function tuck(input) {
    const value = input.value;
    input.type = 'hidden';
    input.required = false;
    input.value = value;
    const box = input.closest('.field') || input.closest('label');
    if (box) box.style.display = 'none';
  }
  const block = (title) => {
    const wrap = el('div', 'slot-pick');
    const status = el('p', 'slot-status'); status.setAttribute('aria-live', 'polite');
    const body = el('div');
    wrap.append(el('div', 'slot-title', title), body, status);
    return { wrap, body, status };
  };

  let cache = null;
  const loadAll = (fresh) => { if (!cache || fresh) cache = rpc('get_availability'); return cache; };

  /* ---------------- room stays ---------------- */
  async function setupRooms(form) {
    let data = await loadAll();
    const inEl = form.querySelector('input[name="check_in"]');
    const outEl = form.querySelector('input[name="check_out"]');
    const sel = form.querySelector('select[name="room_preference"]');
    const ANY = 'Any available room';
    const rooms = () => data.rooms.filter((r) => !r.closed);
    const fillRooms = () => {
      const keep = sel.value;
      sel.replaceChildren(...[ANY, ...rooms().map((r) => r.name)].map((n) => { const o = el('option', '', n); o.value = n; return o; }));
      sel.value = [...sel.options].some((o) => o.value === keep) ? keep : ANY;
    };
    fillRooms();
    const pool = () => (sel.value === ANY ? rooms() : rooms().filter((r) => r.name === sel.value));
    const nightFree = (ds) => pool().some((r) => !r.full.includes(ds));
    // one room has to be free for every night of the stay
    const stayFree = (a, b) => pool().some((r) => { for (let d = a; d < b; d = addDays(d, 1)) if (r.full.includes(d)) return false; return true; });

    const ui = block('Choose your dates (booked dates are crossed out)');
    const anchor = sel.closest('.field');
    anchor.after(ui.wrap);
    // the room is chosen first, because the open dates depend on it
    const grid = inEl.closest('.grid-3');
    grid.before(anchor);
    anchor.after(ui.wrap);
    tuck(inEl); tuck(outEl);

    const state = () => {
      const a = inEl.value, b = outEl.value;
      if (!a) ui.status.textContent = 'Tap your check-in date.';
      else if (!b) ui.status.textContent = `Check-in ${pretty(a)}. Now tap your check-out date.`;
      else { const n = Math.round((parse(b) - parse(a)) / 86400000); ui.status.textContent = `${pretty(a)} to ${pretty(b)} · ${n} night${n > 1 ? 's' : ''}`; }
    };
    const cal = calendar(ui.body, (ds) => {
      const a = inEl.value, b = outEl.value;
      const full = !nightFree(ds);
      const mark = ds === a ? 'start' : ds === b ? 'end' : a && b && ds > a && ds < b ? 'mid' : '';
      // while choosing check-out, a booked night can still be the day you leave
      if (a && !b && ds > a && stayFree(a, ds)) return { off: false, mark };
      return { off: full, full, mark };
    }, (ds) => {
      if (!inEl.value || outEl.value || ds <= inEl.value || !stayFree(inEl.value, ds)) { inEl.value = nightFree(ds) ? ds : ''; outEl.value = ''; }
      else outEl.value = ds;
      state();
    });
    // dates carried over from the home page, or no longer open after a change
    const recheck = () => {
      const a = inEl.value, b = outEl.value;
      if (a && (a < today() || !nightFree(a) || (b && (b <= a || !stayFree(a, b))))) { inEl.value = ''; outEl.value = ''; }
      state(); cal.show(inEl.value);
    };
    sel.addEventListener('change', recheck);
    recheck();
    form.__slotCheck = () => (inEl.value && outEl.value ? '' : 'Please choose your check-in and check-out dates on the calendar.');
    form.__refreshSlots = async () => { data = await loadAll(true); fillRooms(); recheck(); };
  }

  /* ---------------- table reservations ---------------- */
  async function setupTable(form) {
    const dateEl = form.querySelector('input[name="date"]');
    const timeEl = form.querySelector('input[name="time"]');
    await rpc('get_table_slots', { p_date: today() });          // throws if availability is not set up
    const ui = block('Choose a date and an open time');
    const calBox = el('div'), slots = el('div', 'slot-times');
    ui.body.append(calBox, slots);
    dateEl.closest('.grid-3').before(ui.wrap);
    tuck(dateEl); tuck(timeEl);

    let ticket = 0;
    const loadTimes = async () => {
      const mine = ++ticket;
      const ds = dateEl.value;
      if (!ds) { slots.replaceChildren(); ui.status.textContent = 'Tap a date to see the open times.'; return; }
      ui.status.textContent = 'Checking open times…';
      let list;
      try { list = await rpc('get_table_slots', { p_date: ds }); } catch { if (mine === ticket) ui.status.textContent = 'Could not load the times. Please try again or call 0915 875 4860.'; return; }
      if (mine !== ticket) return;
      const nowTime = ds === today() ? manila().slice(11, 16) : '';
      const open = list.filter((s) => s.open && s.time > nowTime);
      if (!open.some((s) => s.time === timeEl.value)) timeEl.value = '';
      slots.replaceChildren(...list.filter((s) => s.time > nowTime).map((s) => {
        const b = el('button', 'slot-time', s.open ? time12(s.time) : `${time12(s.time)} · Full`);
        b.type = 'button'; b.disabled = !s.open;
        b.setAttribute('aria-pressed', String(s.time === timeEl.value));
        b.addEventListener('click', () => {
          timeEl.value = s.time;
          slots.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          ui.status.textContent = `${pretty(ds)} at ${time12(s.time)}`;
        });
        return b;
      }));
      ui.status.textContent = !open.length ? `No open times left on ${pretty(ds)}. Please pick another date.`
        : timeEl.value ? `${pretty(ds)} at ${time12(timeEl.value)}` : 'Now tap a time.';
    };
    calendar(calBox, (ds) => ({ off: false, mark: ds === dateEl.value ? 'start' : '' }), (ds) => { dateEl.value = ds; loadTimes(); });
    loadTimes();
    form.__slotCheck = () => (dateEl.value && timeEl.value ? '' : 'Please choose a date and one of the open times.');
    form.__refreshSlots = () => { loadTimes(); };
  }

  /* ---------------- events ---------------- */
  async function setupEvent(form) {
    let data = await loadAll();
    const dateEl = form.querySelector('input[name="date"]');
    const venue = form.querySelector('select[name="venue"]');
    const ui = block('Event date (booked dates are crossed out)');
    venue.closest('label').after(ui.wrap);
    tuck(dateEl);
    const full = (ds) => (data.events?.[venue.value] || []).includes(ds);
    const state = () => { ui.status.textContent = dateEl.value ? `${venue.value} on ${pretty(dateEl.value)}` : 'Tap an open date.'; };
    const cal = calendar(ui.body, (ds) => ({ off: full(ds), full: full(ds), mark: ds === dateEl.value ? 'start' : '' }), (ds) => { dateEl.value = ds; state(); });
    const recheck = () => { if (dateEl.value && full(dateEl.value)) dateEl.value = ''; state(); cal.show(dateEl.value); };
    venue.addEventListener('change', recheck);
    form.addEventListener('reset', () => setTimeout(() => { dateEl.value = ''; recheck(); }, 0));
    document.querySelectorAll('[data-open-event]').forEach((b) => b.addEventListener('click', () => form.__refreshSlots()));
    form.__refreshSlots = async () => { try { data = await loadAll(true); } catch { /* keep what we have */ } recheck(); };
    recheck();
  }

  const quiet = (p) => p.catch((err) => console.warn('Availability not shown:', err.message));
  const start = () => {
    document.querySelectorAll('form[data-inquiry-form]').forEach((form) => {
      if (form.querySelector('input[name="check_in"]')) quiet(setupRooms(form));
      else if (form.querySelector('input[name="time"]')) quiet(setupTable(form));
    });
    const ev = document.getElementById('event-form');
    if (ev) quiet(setupEvent(ev));
  };
  start();
})();
