/* Manager Calendar Events sync for CrewSched.
   Reads and writes the Firebase Realtime Database branch:
     managers-calendar-events/{YYYY-MM-DD}/{eventId}: {
       title: string,
       plan: string,
       notes: string,
       createdAt: number,
       updatedAt: number
     }
   Also mirrors to localStorage so edits remain visible when offline.
   Exposes window.ManagerCalendarEvents, consumed by app.js. */
(function () {
  'use strict';

  var ROOT_KEY = 'managers-calendar-events';
  var LOCAL_KEY = 'crew-scheduler-manager-events-v1';
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_MS = 86400000;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isIso(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
  function parseKey(k) {
    if (!isIso(k)) return null;
    var p = String(k).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function daysBetween(fromKey, toKey) {
    var a = parseKey(fromKey), b = parseKey(toKey);
    if (!a || !b) return 0;
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS);
  }
  function formatShort(k) {
    var d = parseKey(k);
    if (!d) return String(k || '');
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function formatLong(k) {
    var d = parseKey(k);
    if (!d) return String(k || '');
    try { return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
    catch (e) { return String(k || ''); }
  }

  var byDate = {}; // { 'YYYY-MM-DD': { id: { id, date, title, plan, notes, createdAt, updatedAt } } }
  var loaded = false;
  var ref = null;
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function makeId() {
    return 'ev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (dateKey) {
      if (!isIso(dateKey)) return;
      var bucket = raw[dateKey];
      if (!bucket || typeof bucket !== 'object') return;
      var cleanBucket = {};
      Object.keys(bucket).forEach(function (id) {
        var item = bucket[id];
        if (!item || typeof item !== 'object') return;
        var title = String(item.title || '').trim();
        if (!title) return;
        cleanBucket[id] = {
          id: id,
          date: dateKey,
          title: title,
          plan: String(item.plan || '').trim(),
          notes: String(item.notes || '').trim(),
          createdAt: Number(item.createdAt) || 0,
          updatedAt: Number(item.updatedAt) || 0
        };
      });
      if (Object.keys(cleanBucket).length) out[dateKey] = cleanBucket;
    });
    return out;
  }

  function saveLocal() {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(byDate)); } catch (e) {}
  }

  function loadLocal() {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      byDate = normalizeMap(parsed);
    } catch (e) {}
  }

  function apply(raw) {
    byDate = normalizeMap(raw);
    saveLocal();
    loaded = true;
    notify();
  }

  function sortEvents(list) {
    return list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) - (b.createdAt || 0);
      return a.title.localeCompare(b.title);
    });
  }

  function listOn(dateKey) {
    if (!isIso(dateKey) || !byDate[dateKey]) return [];
    var bucket = byDate[dateKey];
    var list = Object.keys(bucket).map(function (id) { return Object.assign({}, bucket[id]); });
    return sortEvents(list);
  }

  function countOn(dateKey) {
    if (!isIso(dateKey) || !byDate[dateKey]) return 0;
    return Object.keys(byDate[dateKey]).length;
  }

  function upcomingDates(refDate) {
    var today = isIso(refDate) ? refDate : todayKey();
    var out = {};
    Object.keys(byDate).forEach(function (d) {
      if (d >= today) {
        var n = Object.keys(byDate[d]).length;
        if (n > 0) out[d] = n;
      }
    });
    return out;
  }

  function allDates() {
    var out = {};
    Object.keys(byDate).forEach(function (d) {
      var n = Object.keys(byDate[d]).length;
      if (n > 0) out[d] = n;
    });
    return out;
  }

  function listAll(opts) {
    opts = opts || {};
    var scope = opts.scope || 'upcoming'; // 'upcoming' | 'date' | 'all'
    var dateKey = opts.dateKey || '';
    var query = String(opts.query || '').trim().toLowerCase();
    var today = todayKey();
    var items = [];

    Object.keys(byDate).forEach(function (d) {
      if (scope === 'upcoming' && d < today) return;
      if (scope === 'date' && d !== dateKey) return;
      var bucket = byDate[d];
      Object.keys(bucket).forEach(function (id) {
        var ev = bucket[id];
        if (query) {
          var hay = (ev.title + ' ' + ev.plan + ' ' + ev.notes + ' ' + ev.date + ' ' + formatLong(ev.date)).toLowerCase();
          if (hay.indexOf(query) === -1) return;
        }
        items.push(Object.assign({}, ev));
      });
    });

    if (scope === 'all') {
      // Upcoming chronological first, then past most-recent-first
      var upcoming = items.filter(function (x) { return x.date >= today; });
      var past = items.filter(function (x) { return x.date < today; });
      sortEvents(upcoming);
      past.sort(function (a, b) {
        if (a.date !== b.date) return a.date > b.date ? -1 : 1;
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
      return upcoming.concat(past);
    }

    return sortEvents(items);
  }

  function upcomingCount() {
    var today = todayKey();
    var total = 0;
    Object.keys(byDate).forEach(function (d) {
      if (d >= today) total += Object.keys(byDate[d]).length;
    });
    return total;
  }

  function saveEvent(input) {
    if (!input || !isIso(input.date)) return Promise.reject(new Error('Please select a valid date.'));
    var title = String(input.title || '').trim();
    if (!title) return Promise.reject(new Error('Please enter an event name.'));
    var plan = String(input.plan || '').trim();
    var notes = String(input.notes || '').trim();
    var dateKey = input.date;
    var prevDate = isIso(input.prevDate) ? input.prevDate : '';
    var id = String(input.id || '').trim() || makeId();
    var existing = (prevDate && byDate[prevDate] && byDate[prevDate][id]) || (byDate[dateKey] && byDate[dateKey][id]) || null;
    var now = Date.now();
    var payload = {
      title: title,
      plan: plan,
      notes: notes,
      createdAt: (existing && existing.createdAt) ? existing.createdAt : now,
      updatedAt: now
    };

    if (prevDate && prevDate !== dateKey && byDate[prevDate]) {
      delete byDate[prevDate][id];
      if (!Object.keys(byDate[prevDate]).length) delete byDate[prevDate];
    }
    if (!byDate[dateKey]) byDate[dateKey] = {};
    byDate[dateKey][id] = Object.assign({ id: id, date: dateKey }, payload);
    saveLocal();
    notify();

    if (!ref) return Promise.resolve({ ok: true, id: id, date: dateKey });
    var patch = {};
    patch[dateKey + '/' + id] = payload;
    if (prevDate && prevDate !== dateKey) patch[prevDate + '/' + id] = null;
    return ref.update(patch).then(function () { return { ok: true, id: id, date: dateKey }; });
  }

  function deleteEvent(dateKey, id) {
    if (!isIso(dateKey) || !id) return Promise.reject(new Error('Invalid event reference.'));
    if (byDate[dateKey]) {
      delete byDate[dateKey][id];
      if (!Object.keys(byDate[dateKey]).length) delete byDate[dateKey];
    }
    saveLocal();
    notify();

    if (!ref) return Promise.resolve({ ok: true });
    return ref.child(dateKey).child(id).remove().then(function () { return { ok: true }; });
  }

  function start(firebase) {
    if (ref || !firebase) return;
    try {
      ref = firebase.database().ref(ROOT_KEY);
    } catch (e) {
      console.warn('Manager calendar events unavailable', e);
      loaded = true;
      notify();
      return;
    }
    ref.on('value', function (snap) {
      apply(snap.val() || {});
    }, function (err) {
      console.warn('Manager calendar events unavailable:', err && err.message);
      loaded = true;
      notify();
    });
  }

  loadLocal();

  window.ManagerCalendarEvents = {
    ROOT_KEY: ROOT_KEY,
    start: start,
    isLoaded: function () { return loaded; },
    todayKey: todayKey,
    isIso: isIso,
    parseKey: parseKey,
    daysBetween: daysBetween,
    formatShort: formatShort,
    formatLong: formatLong,
    listOn: listOn,
    countOn: countOn,
    upcomingDates: upcomingDates,
    allDates: allDates,
    listAll: listAll,
    upcomingCount: upcomingCount,
    saveEvent: saveEvent,
    deleteEvent: deleteEvent,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
