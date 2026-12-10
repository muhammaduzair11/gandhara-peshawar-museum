// Plan your visit: live timed-entry tickets on Supabase.
// Auth: every visitor gets an anonymous session. Database: slots + tickets under Row Level Security, booked through
// a locked RPC (no overbooking). Realtime: places left update live for everyone; Presence counts who is here now.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

const $ = (s, r = document) => r.querySelector(s);
const root = $('#plan');
const KH = ['', '𐩀', '𐩁', '𐩂', '𐩃', '𐩃𐩀', '𐩃𐩁', '𐩃𐩂', '𐩃𐩃', '𐩃𐩃𐩀'];
const kh = n => { let s = ''; const t = Math.floor(n / 10) % 10, o = n % 10; if (t === 1) s += '𐩄'; else if (t === 2) s += '𐩅'; else if (t > 2) s += '𐩅'.repeat(t >> 1) + (t & 1 ? '𐩄' : ''); return s + KH[o]; };
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short' });
const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' });
const dayKey = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(d);

if (root && SUPABASE_URL && SUPABASE_KEY) start().catch(e => { console.warn(e); say('Booking is offline right now.'); });
else if (root) say('Booking is not connected yet.');

function say(t) { const m = $('.pv-msg', root); if (m) m.textContent = t; }

async function start() {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { const { error } = await sb.auth.signInAnonymously(); if (error) throw error; }
  const { data: { user } } = await sb.auth.getUser();

  const slots = new Map();
  let curDay = null, pick = null, qty = 2;
  const { data, error } = await sb.from('visit_slots').select('id, starts_at, capacity, booked').gte('starts_at', new Date().toISOString()).order('starts_at').limit(200);
  if (error) throw error;
  for (const s of data) slots.set(s.id, s);
  const days = [...new Set(data.map(s => dayKey(new Date(s.starts_at))))];
  curDay = days[0];

  const dEl = $('.pv-days', root), sEl = $('.pv-slots', root), qEl = $('.pv-qty b', root), bEl = $('.pv-book', root), tEl = $('.pv-tickets', root);
  const drawDays = () => { dEl.innerHTML = ''; for (const k of days) { const s = data.find(x => dayKey(new Date(x.starts_at)) === k); const b = document.createElement('button'); b.type = 'button'; b.textContent = day.format(new Date(s.starts_at)); b.classList.toggle('on', k === curDay); b.onclick = () => { curDay = k; pick = null; drawDays(); drawSlots(); }; dEl.append(b); } };
  const drawSlots = () => {
    sEl.innerHTML = '';
    for (const s of slots.values()) {
      if (dayKey(new Date(s.starts_at)) !== curDay) continue;
      const left = s.capacity - s.booked, b = document.createElement('button');
      b.type = 'button'; b.dataset.id = s.id; b.disabled = left <= 0;
      b.innerHTML = `<span>${hour.format(new Date(s.starts_at))}</span><small>${left > 0 ? left + ' left' : 'Full'}</small>`;
      b.classList.toggle('on', s.id === pick);
      b.onclick = () => { pick = s.id; drawSlots(); };
      sEl.append(b);
    }
    bEl.disabled = !pick;
  };
  $('.pv-minus', root).onclick = () => { qty = Math.max(1, qty - 1); qEl.textContent = qty; };
  $('.pv-plus', root).onclick = () => { qty = Math.min(8, qty + 1); qEl.textContent = qty; };
  qEl.textContent = qty;

  const showTicket = t => {
    const s = slots.get(t.slot_id), el = document.createElement('div');
    el.className = 'pv-ticket';
    el.innerHTML = `<p class="pv-t-k">${kh(t.id % 100 || 1)}</p><p class="pv-t-when">${s ? day.format(new Date(s.starts_at)) + ', ' + hour.format(new Date(s.starts_at)) : ''}</p><p class="pv-t-n">Admit ${t.qty}</p><p class="pv-t-code">${t.code}</p><p class="pv-t-fine">Peshawar Museum · ticket ${t.id} · sample, not valid for entry</p>`;
    tEl.prepend(el);
  };
  const mine = await sb.from('tickets').select('id, slot_id, qty, code').order('id');
  if (!mine.error) for (const t of mine.data) showTicket(t);

  bEl.onclick = async () => {
    if (!pick) return;
    bEl.disabled = true; say('Booking…');
    const { data: t, error: e } = await sb.rpc('book_visit', { p_slot: pick, p_qty: qty });
    if (e) { say(/SLOT_FULL/.test(e.message) ? 'That time is full. Pick another.' : 'Could not book: ' + e.message); bEl.disabled = false; return; }
    say('Booked. Your ticket is below.'); showTicket(t); bEl.disabled = false;
  };

  drawDays(); drawSlots(); say('');

  // Realtime: everyone's places-left counters move as soon as anyone books
  sb.channel('slots').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'visit_slots' }, ({ new: s }) => {
    if (!slots.has(s.id)) return;
    slots.set(s.id, { ...slots.get(s.id), ...s });
    drawSlots();
    const b = sEl.querySelector(`[data-id="${s.id}"]`); if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }
  }).subscribe();

  // Realtime presence: how many people are walking through Gandhara right now
  const here = $('.pv-here', root);
  const ch = sb.channel('gandhara', { config: { presence: { key: user.id } } });
  ch.on('presence', { event: 'sync' }, () => {
    const n = Object.keys(ch.presenceState()).length;
    here.innerHTML = `<i></i>${n === 1 ? 'You are the only visitor here now' : n + ' visitors are walking through Gandhara now'}`;
  }).subscribe(async st => { if (st === 'SUBSCRIBED') await ch.track({}); });
}
