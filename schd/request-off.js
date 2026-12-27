/* Request Off sync & manager logbook storage for the scheduler.
   Reads and writes the Firebase branch:
     crew-scheduler-request-off-v1/{YYYY-MM-DD}/{GROUP|NICKNAME|LASTNAME}: true
   Only the person key and the RO date are stored (no reasons or images).
   Exposes read + manager write/remove APIs consumed by app.js. */
(function () {
  'use strict';

  var ROOT_KEY = 'crew-scheduler-request-off-v1';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function isDateKey(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }

  var byDate = {};       // { 'YYYY-MM-DD': { personKey: true } } — active dates only
  var byDateUpper = {};  // same map with upper-cased keys, so casing differences never hide a request
  var loaded = false;
  var listeners = [];
  var ref = null;
  var cleanupTimer = null;

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  /* Expired dates are deleted the same way the Crew Directory does it: a single
     null-per-date multi-path update. Only dates strictly before today. */
  function purgeExpired(source) {
    if (!ref) return;
    var today = todayKey();
    var stale = Object.keys(source || {}).filter(function (d) { return !isDateKey(d) || d < today; });
    if (!stale.length) return;
    var updates = {};
    stale.forEach(function (d) { updates[d] = null; });
    try { ref.update(updates).catch(function (e) { console.warn('Request Off cleanup deferred:', e && e.message); }); }
    catch (e) { console.warn('Request Off cleanup deferred:', e && e.message); }
  }

  function apply(raw) {
    var today = todayKey();
    var out = {}, outUpper = {};
    Object.keys(raw || {}).forEach(function (d) {
      if (!isDateKey(d) || d < today) return;
      var people = raw[d];
      if (!people || typeof people !== 'object') return;
      var keys = {}, upper = {};
      Object.keys(people).forEach(function (k) {
        if (people[k] === true) { keys[k] = true; upper[k.toUpperCase()] = true; }
      });
      if (Object.keys(keys).length) { out[d] = keys; outUpper[d] = upper; }
    });
    byDate = out;
    byDateUpper = outUpper;
    loaded = true;
    notify();
  }

  /* Does this person key have an active request on a given date? Casing differences
     between the standalone directory and the roster must never hide a request. */
  function hitOn(dateKey, personKey) {
    var day = byDate[dateKey];
    if (!day) return false;
    if (day[personKey] === true) return true;
    var upper = byDateUpper[dateKey];
    return !!(upper && upper[String(personKey).toUpperCase()] === true);
  }

  /* Any client that opens the scheduler can clean up, so stale dates do not
     linger when only this app is used. */
  function scheduleMidnightPurge() {
    clearTimeout(cleanupTimer);
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    cleanupTimer = setTimeout(function () {
      if (ref) ref.once('value').then(function (s) { purgeExpired(s.val()); }).catch(function () {});
      scheduleMidnightPurge();
    }, Math.min(Math.max(next - now, 1000), 2147483000));
  }

  function start(firebase) {
    if (ref || !firebase) return;
    try {
      ref = firebase.database().ref(ROOT_KEY);
    } catch (e) { console.warn('Request Off data unavailable', e); return; }
    ref.on('value', function (snap) {
      var raw = snap.val() || {};
      purgeExpired(raw);
      apply(raw);
    }, function (err) {
      console.warn('Request Off data unavailable:', err && err.message);
      loaded = true;
      notify();
    });
    scheduleMidnightPurge();
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && ref) ref.once('value').then(function (s) { purgeExpired(s.val()); }).catch(function () {});
    });
  }

  function datesFor(personKeys) {
    var keys = Array.isArray(personKeys) ? personKeys : [personKeys];
    keys = keys.filter(function (k) { return k !== undefined && k !== null && k !== ''; })
               .map(function (k) { return String(k).toUpperCase(); });
    if (!keys.length) return [];
    var out = [];
    Object.keys(byDate).forEach(function (d) {
      for (var i = 0; i < keys.length; i++) {
        if (hitOn(d, keys[i])) { out.push(d); return; }
      }
    });
    out.sort();
    return out;
  }

  function add(personKey, dateKey) {
    var pk = String(personKey || '').trim();
    var dk = String(dateKey || '').trim();
    if (!pk) return Promise.reject(new Error('Choose a crew member.'));
    if (!isDateKey(dk)) return Promise.reject(new Error('Pick a valid Request Off date.'));
    if (dk < todayKey()) return Promise.reject(new Error('Pick today or an upcoming date.'));

    if (!byDate[dk]) byDate[dk] = {};
    if (!byDateUpper[dk]) byDateUpper[dk] = {};
    byDate[dk][pk] = true;
    byDateUpper[dk][pk.toUpperCase()] = true;
    loaded = true;
    notify();

    if (!ref) return Promise.resolve();
    var updates = {};
    updates[pk] = true;
    return ref.child(dk).update(updates);
  }

  function remove(personKey, dateKey) {
    var pk = String(personKey || '').trim();
    var dk = String(dateKey || '').trim();
    if (!pk || !isDateKey(dk)) return Promise.reject(new Error('Invalid Request Off entry.'));

    var targetUpper = pk.toUpperCase();
    var day = byDate[dk] || {};
    var toDelete = [];
    Object.keys(day).forEach(function (k) {
      if (k === pk || k.toUpperCase() === targetUpper) toDelete.push(k);
    });
    if (toDelete.indexOf(pk) === -1) toDelete.push(pk);

    toDelete.forEach(function (k) { delete day[k]; });
    if (byDateUpper[dk]) delete byDateUpper[dk][targetUpper];
    if (!Object.keys(day).length) {
      delete byDate[dk];
      delete byDateUpper[dk];
    }
    notify();

    if (!ref) return Promise.resolve();
    var updates = {};
    toDelete.forEach(function (k) { updates[k] = null; });
    return ref.child(dk).update(updates);
  }

  window.CrewRequestOff = {
    start: start,
    todayKey: todayKey,
    isDateKey: isDateKey,
    isLoaded: function () { return loaded; },
    /* Boolean only: does this person have an active request on this date? */
    has: function (personKey, dateKey) { return hitOn(dateKey, personKey); },
    /* People with an active request on the date (keys only, never dates). */
    keysOn: function (dateKey) { return Object.keys(byDate[dateKey] || {}); },
    datesFor: datesFor,
    add: add,
    remove: remove,
    /* The earliest requested date for this person, as 'YYYY-MM-DD', or '' when they
       have no active request. Accepts one person key or a list of them (a person can be
       filed under different casings), and returns the earliest date across all of them.
       Expired dates are already dropped in apply(), so this is the earliest upcoming
       request. */
    earliestDate: function (personKeys) {
      var dates = datesFor(personKeys);
      return dates.length ? dates[0] : '';
    },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
