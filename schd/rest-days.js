/* Rest Day sync for Tracking.

   The crew's LAST REST DAY is stored directly on each person's record in
   crew-scheduler-availability-v1 so it stays attached to the crew master record
   and never disappears on Tracking when TA or roster data updates:

     crew-scheduler-availability-v1/{GROUP|NICKNAME|LASTNAME}/lastRestDay = 'YYYY-MM-DD'

   (For backward compatibility, any legacy value in crew-scheduler-rest-day-v1 is
   still read as a fallback when lastRestDay is absent on availability.)

   Only the date is written. The duty count is never stored — it is derived, because a
   stored counter would go stale as soon as everybody's rest day moved.

   Duty count = whole days after the last rest day up to today (starting the day after
   the rest day).
   Last rest 11/27, today 11/30  ->  28, 29, 30  ->  3 duty days.

   Exposes window.CrewRestDay, consumed by app.js and schedule-store.js. */
(function () {
  'use strict';

  var AVAIL_ROOT = 'crew-scheduler-availability-v1';
  var LEGACY_ROOT = 'crew-scheduler-rest-day-v1';
  var DAY_MS = 86400000;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function keyOf(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function isIso(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }
  /* Date keys are parsed by hand: new Date('2026-11-25') is UTC midnight, which lands
     on the previous day in Manila, and would shift every count by one. */
  function parseKey(k) {
    if (!isIso(k)) return null;
    var p = String(k).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function daysBetween(fromKey, toKey) {
    var a = parseKey(fromKey), b = parseKey(toKey);
    if (!a || !b) return 0;
    var aUTC = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var bUTC = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((bUTC - aUTC) / DAY_MS);
  }

  var availRest = {};   // { 'GROUP|NICK|LAST': 'YYYY-MM-DD' } from crew-scheduler-availability-v1
  var availKeys = {};   // { 'GROUP|NICK|LAST': exactChildKey }
  var legacyRest = {};  // { 'GROUP|NICK|LAST': 'YYYY-MM-DD' } from legacy branch
  var legacyKeys = {};  // { 'GROUP|NICK|LAST': exactLegacyKey }
  var byKey = {};       // merged effective map (availability wins over legacy)
  var loaded = false;
  var availRef = null;
  var legacyRef = null;
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function rebuild() {
    var next = {};
    Object.keys(legacyRest).forEach(function (k) {
      next[k] = legacyRest[k];
    });
    Object.keys(availRest).forEach(function (k) {
      next[k] = availRest[k];
    });
    byKey = next;
    loaded = true;
    notify();
  }

  function applyAvailability(raw) {
    var nextRest = {};
    var nextKeys = {};
    Object.keys(raw || {}).forEach(function (k) {
      var p = raw[k];
      if (!p || typeof p !== 'object') return;
      var upper = k.toUpperCase();
      nextKeys[upper] = k;
      if (p.group && typeof p.nickname === 'string') {
        var canonical = (String(p.group) + '|' + String(p.nickname || '') + '|' + String(p.lastName || '')).toUpperCase();
        if (!nextKeys[canonical]) nextKeys[canonical] = k;
        var restVal = isIso(p.lastRestDay) ? p.lastRestDay : (isIso(p.lastRest) ? p.lastRest : '');
        if (restVal) {
          nextRest[upper] = restVal;
          nextRest[canonical] = restVal;
        }
      } else {
        var v = isIso(p.lastRestDay) ? p.lastRestDay : (isIso(p.lastRest) ? p.lastRest : '');
        if (v) nextRest[upper] = v;
      }
    });
    availRest = nextRest;
    availKeys = nextKeys;
    rebuild();
  }

  function applyLegacy(raw) {
    var nextRest = {};
    var nextKeys = {};
    Object.keys(raw || {}).forEach(function (k) {
      var v = raw[k];
      if (isIso(v)) {
        var upper = k.toUpperCase();
        nextRest[upper] = v;
        nextKeys[upper] = k;
      }
    });
    legacyRest = nextRest;
    legacyKeys = nextKeys;
    rebuild();
  }

  /* Last rest day for a person: case-insensitive match so casing differences between
     the roster and the database never hide a date. */
  function lastRest(personKey) {
    var k = String(personKey || '').toUpperCase();
    return byKey[k] || '';
  }

  /* Whole days after the last rest day up to today: the number of consecutive duty days
     the crew member has run (duty starts on the day after the rest day). A rest day
     today or in the future (or no rest day at all) gives 0. */
  function dutyCount(personKey, todayKey) {
    var rest = lastRest(personKey);
    var today = todayKey || keyOf();
    if (!rest) return 0;
    var diff = daysBetween(rest, today);
    return diff <= 0 ? 0 : diff;
  }

  function start(firebase) {
    if (availRef || !firebase) return;
    try {
      var db = firebase.database();
      availRef = db.ref(AVAIL_ROOT);
      legacyRef = db.ref(LEGACY_ROOT);
    } catch (e) { console.warn('Rest day data unavailable', e); return; }

    availRef.on('value', function (snap) {
      applyAvailability(snap.val() || {});
    }, function (err) {
      console.warn('Rest day data unavailable:', err && err.message);
      loaded = true;
      notify();
    });

    legacyRef.on('value', function (snap) {
      applyLegacy(snap.val() || {});
    }, function () {
      // Legacy branch is optional fallback; ignore read errors there.
    });
  }

  /* Writes one person's last rest day onto crew-scheduler-availability-v1/{personKey}/lastRestDay.
     An empty string clears it. Uses .update() so name, order, and TA fields are preserved. */
  function save(personKey, dateKey) {
    if (!availRef) return Promise.reject(new Error('Rest day data unavailable'));
    var upper = String(personKey || '').toUpperCase();
    var key = availKeys[upper] || String(personKey);
    var child = availRef.child(key);
    if (!dateKey) {
      delete availRest[upper];
      delete legacyRest[upper];
      delete byKey[upper];
      notify();
      var clearLegacy = (legacyRef && legacyKeys[upper])
        ? legacyRef.child(legacyKeys[upper]).remove().catch(function () {})
        : Promise.resolve();
      return Promise.all([
        child.update({ lastRestDay: null }),
        clearLegacy
      ]).then(function () { return { ok: true, removed: true }; });
    }
    if (dateKey > keyOf()) return Promise.reject(new Error('A rest day cannot be in the future'));
    availRest[upper] = dateKey;
    availKeys[upper] = key;
    byKey[upper] = dateKey;
    notify();
    return child.update({ lastRestDay: dateKey }).then(function () {
      return { ok: true, date: dateKey };
    });
  }

  /* Batch-updates lastRestDay on crew-scheduler-availability-v1/{personKey}/lastRestDay
     from an explicit user action (e.g. "Update Rest Days" from an active schedule range).
     Uses multi-path .update() so name, order, and TA fields are never overwritten. */
  function saveMany(updatesMap) {
    if (!availRef) return Promise.reject(new Error('Rest day data unavailable'));
    var patch = {};
    var count = 0;
    Object.keys(updatesMap || {}).forEach(function (personKey) {
      var dateKey = updatesMap[personKey];
      if (!isIso(dateKey)) return;
      var upper = String(personKey || '').toUpperCase();
      var key = availKeys[upper] || String(personKey);
      patch[key + '/lastRestDay'] = dateKey;
      availRest[upper] = dateKey;
      availKeys[upper] = key;
      byKey[upper] = dateKey;
      count++;
    });
    if (!count) return Promise.resolve({ ok: true, count: 0 });
    notify();
    return availRef.update(patch).then(function () {
      return { ok: true, count: count };
    });
  }

  window.CrewRestDay = {
    start: start,
    isLoaded: function () { return loaded; },
    todayKey: keyOf,
    /* 'YYYY-MM-DD' of the last rest day, or '' when none is recorded. */
    lastRest: lastRest,
    /* Consecutive duty days up to today, inclusive; 0 when unknown. */
    dutyCount: dutyCount,
    /* Days between two keys (both inclusive counting is the caller's job). */
    daysBetween: daysBetween,
    save: save,
    saveMany: saveMany,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
