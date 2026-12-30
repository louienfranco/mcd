/* Schedule Range & Sequential Daily Persistence for CrewSched.

   Stores schedule ranges and completed daily schedules in Firebase under:

     crew-scheduler-schedules-v1/
       activeId: '<rangeId>'
       range/
         {rangeId}/
           from: 'YYYY-MM-DD'
           to: 'YYYY-MM-DD'
           updatedAt: <ms>
           {YYYY-MM-DD}: {
             date: 'YYYY-MM-DD',
             completed: true,
             completedAt: <ms>,
             header: { date, micOpen, micClose, cmOpen, cmClose },
             rows: [ ... ],
             plotted: { 'GROUP|NICKNAME|LASTNAME': true, ... }
           }

   Sequential rule:
     Within an active range [from .. to], Day 1 must be saved & completed before
     Day 2 unlocks, Day 2 before Day 3, and so on. Completed days remain clickable
     so the manager can review or edit any completed schedule later.

   Real-time rest day & 7th-day streak calculation:
     - Scans completed days across all saved ranges so consecutive duty streaks
       and rest days flow seamlessly from one range to the next.
     - When a completed day D has NO plot for a crew member, D is a rest day.
     - Working consecutive completed days builds the consecutive duty streak
       (Day 1, Day 2, ...). Resting on a subsequent completed day resets the
       crew member's last rest day to that rest date and resets streak to 0.
     - Whichever rest date is newer (completed schedule vs manual CrewRestDay)
       wins when computing live Tracking and projected duty day.

   Exposes window.CrewScheduleStore, consumed by app.js. */
(function () {
  'use strict';

  var ROOT_KEY = 'crew-scheduler-schedules-v1';
  var CACHE_KEY = 'crew-scheduler-schedules-cache-v1';
  var DAY_MS = 86400000;
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isIso(k) { return /^\d{4}-\d{2}-\d{2}$/.test(String(k || '')); }
  function parseKey(k) {
    if (!isIso(k)) return null;
    var p = String(k).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function keyOf(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(k, n) {
    var d = parseKey(k);
    if (!d) return '';
    return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + Number(n || 0)));
  }
  function daysBetween(fromKey, toKey) {
    var a = parseKey(fromKey), b = parseKey(toKey);
    if (!a || !b) return 0;
    var aUTC = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var bUTC = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((bUTC - aUTC) / DAY_MS);
  }
  function enumerateRange(startKey, endKey) {
    if (!isIso(startKey) || !isIso(endKey) || startKey > endKey) return [];
    var n = daysBetween(startKey, endKey);
    if (n < 0 || n > 365) return [];
    var out = [];
    for (var i = 0; i <= n; i++) out.push(addDays(startKey, i));
    return out;
  }
  function formatShort(k) {
    var d = parseKey(k);
    if (!d) return String(k || '');
    return MONTHS_SHORT[d.getMonth()] + ' ' + d.getDate();
  }
  function formatLong(k) {
    var d = parseKey(k);
    if (!d) return String(k || '');
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  function safeFbKey(k) {
    return String(k || '').trim().toUpperCase().replace(/[.#$\[\]\/]/g, '_');
  }
  function normKey(k) {
    return String(k || '').trim().toUpperCase();
  }
  function normalizeHourlyGc(raw) {
    var out = [];
    for (var i = 0; i < 24; i++) {
      var v = raw && raw[i];
      if (v === undefined || v === null || String(v).trim() === '') out.push('');
      else {
        var n = Number(v);
        out.push(isFinite(n) && n >= 0 ? String(Math.round(n * 100) / 100) : '');
      }
    }
    return out;
  }
  function normalizeTargetNs(v) {
    if (v === undefined || v === null || String(v).trim() === '') return '';
    var n = Number(v);
    return isFinite(n) && n >= 0 ? String(Math.round(n * 100) / 100) : '';
  }
  function makeRangeId(fromKey, toKey) {
    var f = String(fromKey || '').replace(/-/g, '');
    var t = String(toKey || '').replace(/-/g, '');
    var rand = Math.random().toString(36).slice(2, 6);
    return f + '-' + t + '-' + rand;
  }

  var state = { activeId: '', ranges: {}, days: {} };
  var loaded = false;
  var ref = null;
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  function loadCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') apply(parsed, true);
    } catch (e) {}
  }
  function writeCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        activeId: state.activeId,
        range: state.ranges
      }));
    } catch (e) {}
  }

  function normalizeDay(k, d) {
    if (!isIso(k) || !d || typeof d !== 'object') return null;
    var plotted = {};
    if (d.plotted && typeof d.plotted === 'object') {
      Object.keys(d.plotted).forEach(function (pk) {
        if (d.plotted[pk]) plotted[normKey(pk)] = true;
      });
    }
    var rows = Array.isArray(d.rows) ? JSON.parse(JSON.stringify(d.rows)) : [];
    rows.forEach(function (r) {
      if (r && r.type === 'crew' && r.person) plotted[normKey(r.person)] = true;
    });
    var hdr = (d.header && typeof d.header === 'object') ? d.header : {};
    return {
      date: k,
      completed: d.completed !== false,
      completedAt: Number(d.completedAt) || 0,
      header: {
        date: k,
        micOpen: String(hdr.micOpen || ''),
        micClose: String(hdr.micClose || ''),
        cmOpen: String(hdr.cmOpen || ''),
        cmClose: String(hdr.cmClose || ''),
        targetNs: normalizeTargetNs(hdr.targetNs),
        hourlyGc: normalizeHourlyGc(hdr.hourlyGc)
      },
      rows: rows,
      plotted: plotted
    };
  }

  function normalizeSameCrewGroups(raw, allowedDays) {
    if (!raw) return [];
    var arr = Array.isArray(raw) ? raw : Object.keys(raw).sort().map(function (k) { return raw[k]; });
    var allowedSet = null;
    if (Array.isArray(allowedDays)) {
      allowedSet = {};
      allowedDays.forEach(function (dk) { allowedSet[dk] = true; });
    }
    var used = {};
    var out = [];
    arr.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var combined = [];
      if (isIso(g.base)) combined.push(g.base);
      var list = Array.isArray(g.dates) ? g.dates
        : (Array.isArray(g.days) ? g.days
          : (g.dates && typeof g.dates === 'object' ? Object.keys(g.dates).map(function (k) { return g.dates[k]; }) : []));
      list.forEach(function (dk) { if (isIso(dk)) combined.push(dk); });
      var unique = [];
      var seen = {};
      combined.forEach(function (dk) {
        if (seen[dk] || used[dk]) return;
        if (allowedSet && !allowedSet[dk]) return;
        seen[dk] = true;
        unique.push(dk);
      });
      if (unique.length < 2) return;
      unique.sort();
      unique.forEach(function (dk) { used[dk] = true; });
      out.push({ base: unique[0], dates: unique.slice(1) });
    });
    return out;
  }

  var MAX_UNDO_PER_DAY = 10;

  function normalizeUndoStack(dateKey, raw) {
    if (!isIso(dateKey) || !raw) return [];
    var arr = Array.isArray(raw)
      ? raw
      : (typeof raw === 'object'
        ? Object.keys(raw).sort(function (a, b) { return Number(a) - Number(b); }).map(function (k) { return raw[k]; })
        : []);
    var out = [];
    arr.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var savedAt = Number(item.savedAt) || 0;
      if (item.empty) {
        out.push({ empty: true, savedAt: savedAt });
      } else if (item.record) {
        var norm = normalizeDay(dateKey, item.record);
        if (norm) out.push({ empty: false, record: norm, savedAt: savedAt });
      }
    });
    if (out.length > MAX_UNDO_PER_DAY) out = out.slice(out.length - MAX_UNDO_PER_DAY);
    return out;
  }

  function normalizeUndoMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (dk) {
      if (!isIso(dk)) return;
      var stack = normalizeUndoStack(dk, raw[dk]);
      if (stack.length) out[dk] = stack;
    });
    return out;
  }

  function recordToFb(dateKey, rec) {
    if (!rec || typeof rec !== 'object') return null;
    var plottedFb = {};
    if (rec.plotted && typeof rec.plotted === 'object') {
      Object.keys(rec.plotted).forEach(function (pk) {
        if (rec.plotted[pk]) plottedFb[safeFbKey(pk)] = true;
      });
    }
    var hdr = (rec.header && typeof rec.header === 'object') ? rec.header : {};
    return {
      date: dateKey,
      completed: rec.completed !== false,
      completedAt: Number(rec.completedAt) || 0,
      header: {
        date: dateKey,
        micOpen: String(hdr.micOpen || ''),
        micClose: String(hdr.micClose || ''),
        cmOpen: String(hdr.cmOpen || ''),
        cmClose: String(hdr.cmClose || ''),
        targetNs: normalizeTargetNs(hdr.targetNs),
        hourlyGc: normalizeHourlyGc(hdr.hourlyGc)
      },
      rows: Array.isArray(rec.rows) ? JSON.parse(JSON.stringify(rec.rows)) : [],
      plotted: plottedFb
    };
  }

  function undoStackToFb(dateKey, stack) {
    if (!Array.isArray(stack) || !stack.length) return null;
    return stack.map(function (item) {
      if (item.empty) return { empty: true, savedAt: Number(item.savedAt) || 0 };
      return {
        empty: false,
        savedAt: Number(item.savedAt) || 0,
        record: recordToFb(dateKey, item.record)
      };
    });
  }

  function normalizeRangeEntry(node) {
    if (!node || typeof node !== 'object') return null;
    var fromKey = isIso(node.from) ? node.from : (isIso(node.start) ? node.start : '');
    var toKey = isIso(node.to) ? node.to : (isIso(node.end) ? node.end : '');
    if (!fromKey || !toKey || fromKey > toKey) return null;
    var rangeDays = enumerateRange(fromKey, toKey);
    var entry = {
      from: fromKey,
      to: toKey,
      updatedAt: Number(node.updatedAt) || 0,
      days: {},
      undo: normalizeUndoMap(node.undo),
      sameCrewGroups: normalizeSameCrewGroups(node.sameCrewGroups, rangeDays)
    };
    // Date keys live directly under range/{id}/{YYYY-MM-DD}; also read nested days/{YYYY-MM-DD} if present.
    Object.keys(node).forEach(function (k) {
      if (isIso(k)) {
        var norm = normalizeDay(k, node[k]);
        if (norm) entry.days[k] = norm;
      }
    });
    if (node.days && typeof node.days === 'object') {
      Object.keys(node.days).forEach(function (k) {
        var norm = normalizeDay(k, node.days[k]);
        if (norm) entry.days[k] = norm;
      });
    }
    return entry;
  }

  function rebuildDaysIndex() {
    var merged = {};
    var ids = Object.keys(state.ranges);
    // Oldest updatedAt first so newer ranges overwrite if dates ever overlap, then activeId last.
    ids.sort(function (a, b) {
      return (state.ranges[a].updatedAt || 0) - (state.ranges[b].updatedAt || 0);
    });
    ids.forEach(function (id) {
      if (id === state.activeId) return;
      var dMap = state.ranges[id].days || {};
      Object.keys(dMap).forEach(function (dk) { merged[dk] = dMap[dk]; });
    });
    if (state.activeId && state.ranges[state.activeId]) {
      var actMap = state.ranges[state.activeId].days || {};
      Object.keys(actMap).forEach(function (dk) { merged[dk] = actMap[dk]; });
    }
    state.days = merged;
  }

  function apply(raw, fromCache) {
    var obj = (raw && typeof raw === 'object') ? raw : {};
    var nextRanges = {};
    var nextActiveId = typeof obj.activeId === 'string' ? obj.activeId : '';

    // New organized schema: range/{id}/{ from, to, updatedAt, YYYY-MM-DD... }
    if (obj.range && typeof obj.range === 'object') {
      // Check if obj.range is a single legacy { start, end } object vs { id: { from, to, ... } } map.
      if (isIso(obj.range.start) && isIso(obj.range.end)) {
        var legacyId = makeRangeId(obj.range.start, obj.range.end);
        var legacyEntry = normalizeRangeEntry(obj.range);
        if (legacyEntry) {
          if (obj.days && typeof obj.days === 'object') {
            Object.keys(obj.days).forEach(function (dk) {
              var norm = normalizeDay(dk, obj.days[dk]);
              if (norm) legacyEntry.days[dk] = norm;
            });
          }
          nextRanges[legacyId] = legacyEntry;
          nextActiveId = legacyId;
        }
      } else {
        Object.keys(obj.range).forEach(function (id) {
          var entry = normalizeRangeEntry(obj.range[id]);
          if (entry) nextRanges[id] = entry;
        });
      }
    }

    var hasExplicitEmpty = Object.prototype.hasOwnProperty.call(obj, 'activeId') && obj.activeId === '';
    if (hasExplicitEmpty) {
      nextActiveId = '';
    } else if (!nextActiveId || !nextRanges[nextActiveId]) {
      var ids = Object.keys(nextRanges);
      if (ids.length) {
        ids.sort(function (a, b) {
          return (nextRanges[b].updatedAt || 0) - (nextRanges[a].updatedAt || 0);
        });
        nextActiveId = ids[0];
      } else {
        nextActiveId = '';
      }
    }

    state.ranges = nextRanges;
    state.activeId = nextActiveId;
    rebuildDaysIndex();

    if (!fromCache) {
      loaded = true;
      writeCache();
    }
    notify();
  }

  loadCache();

  function start(firebase) {
    if (ref || !firebase) return;
    try {
      ref = firebase.database().ref(ROOT_KEY);
    } catch (e) { console.warn('Schedule store unavailable', e); return; }
    ref.on('value', function (snap) {
      apply(snap.val() || {}, false);
    }, function (err) {
      console.warn('Schedule store unavailable:', err && err.message);
      loaded = true;
      notify();
    });
  }

  function getRange() {
    if (!state.activeId || !state.ranges[state.activeId]) return null;
    var r = state.ranges[state.activeId];
    var days = enumerateRange(r.from, r.to);
    if (!days.length) return null;
    return { id: state.activeId, start: r.from, end: r.to, from: r.from, to: r.to, days: days };
  }

  function findMatchingOrOverlappingRangeId(fromKey, toKey) {
    // 1. Exact match across existing ranges.
    var ids = Object.keys(state.ranges);
    for (var i = 0; i < ids.length; i++) {
      var r = state.ranges[ids[i]];
      if (r.from === fromKey && r.to === toKey) return ids[i];
    }
    // 2. If active range overlaps [fromKey..toKey], update that active range id in place so its days stay grouped.
    if (state.activeId && state.ranges[state.activeId]) {
      var cur = state.ranges[state.activeId];
      if (!(toKey < cur.from || fromKey > cur.to)) return state.activeId;
    }
    return '';
  }

  function setRange(startKey, endKey) {
    if (!isIso(startKey) || !isIso(endKey)) return Promise.reject(new Error('Invalid schedule dates'));
    if (startKey > endKey) return Promise.reject(new Error('End date must be on or after start date'));
    var days = enumerateRange(startKey, endKey);
    if (!days.length) return Promise.reject(new Error('Range must be at least 1 day (max 366 days)'));

    var targetId = findMatchingOrOverlappingRangeId(startKey, endKey) || makeRangeId(startKey, endKey);
    var existing = state.ranges[targetId];
    var now = Date.now();
    var nextSameGroups = normalizeSameCrewGroups(existing && existing.sameCrewGroups, days);
    state.ranges[targetId] = {
      from: startKey,
      to: endKey,
      updatedAt: now,
      days: existing ? existing.days : {},
      undo: (existing && existing.undo) ? existing.undo : {},
      sameCrewGroups: nextSameGroups
    };
    state.activeId = targetId;
    rebuildDaysIndex();
    writeCache();
    notify();

    if (!ref) return Promise.resolve(getRange());
    var updates = {};
    updates['activeId'] = targetId;
    updates['range/' + targetId + '/from'] = startKey;
    updates['range/' + targetId + '/to'] = endKey;
    updates['range/' + targetId + '/updatedAt'] = now;
    if (existing && existing.sameCrewGroups && existing.sameCrewGroups.length) {
      updates['range/' + targetId + '/sameCrewGroups'] = nextSameGroups.length ? nextSameGroups : null;
    }
    return ref.update(updates).then(function () { return getRange(); });
  }

  function getSameCrewGroups() {
    var r = getRange();
    if (!r) return [];
    var entry = state.ranges[r.id];
    var list = (entry && entry.sameCrewGroups) ? entry.sameCrewGroups : [];
    return list.map(function (g) {
      return { base: g.base, dates: g.dates.slice() };
    });
  }

  function sameCrewGroupFor(dateKey) {
    if (!isIso(dateKey)) return null;
    var groups = getSameCrewGroups();
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (g.base === dateKey || g.dates.indexOf(dateKey) !== -1) {
        return { base: g.base, dates: g.dates.slice(), isBase: g.base === dateKey };
      }
    }
    return null;
  }

  function sameCrewBaseFor(dateKey) {
    var grp = sameCrewGroupFor(dateKey);
    return (grp && !grp.isBase) ? grp.base : '';
  }

  function setSameCrewGroups(groups) {
    var r = getRange();
    if (!r) return Promise.reject(new Error('Set a schedule range first.'));
    var now = Date.now();
    var targetId = r.id;
    if (!state.ranges[targetId]) {
      state.ranges[targetId] = { from: r.from, to: r.to, updatedAt: now, days: {}, sameCrewGroups: [] };
    }
    var normalized = normalizeSameCrewGroups(groups, r.days);
    state.ranges[targetId].sameCrewGroups = normalized;
    state.ranges[targetId].updatedAt = now;
    writeCache();
    notify();

    if (!ref) return Promise.resolve(getSameCrewGroups());
    var updates = {};
    updates['activeId'] = targetId;
    updates['range/' + targetId + '/from'] = r.from;
    updates['range/' + targetId + '/to'] = r.to;
    updates['range/' + targetId + '/updatedAt'] = now;
    updates['range/' + targetId + '/sameCrewGroups'] = normalized.length ? normalized : null;
    return ref.update(updates).then(function () { return getSameCrewGroups(); });
  }

  function dayRecord(dateKey) {
    var active = state.activeId && state.ranges[state.activeId];
    if (active && active.days && active.days[dateKey]) return active.days[dateKey];
    return state.days[dateKey] || null;
  }

  function isCompleted(dateKey) {
    var rec = dayRecord(dateKey);
    return !!(rec && rec.completed);
  }

  function firstUncompleted() {
    var r = getRange();
    if (!r) return null;
    for (var i = 0; i < r.days.length; i++) {
      if (!isCompleted(r.days[i])) return r.days[i];
    }
    return null;
  }

  function isUnlocked(dateKey) {
    var r = getRange();
    if (!r) return false;
    var idx = r.days.indexOf(dateKey);
    if (idx === -1) return false;
    var first = firstUncompleted();
    if (!first) return true;
    return idx <= r.days.indexOf(first);
  }

  function blockingDateFor(dateKey) {
    var r = getRange();
    if (!r || r.days.indexOf(dateKey) === -1) return null;
    if (isUnlocked(dateKey)) return null;
    return firstUncompleted();
  }

  /* Clean rows for Firebase (avoid undefined values). */
  function cleanRows(rows) {
    return (Array.isArray(rows) ? rows : []).map(function (r) {
      var out = {};
      Object.keys(r || {}).forEach(function (k) {
        if (r[k] !== undefined) out[k] = r[k];
      });
      return out;
    });
  }

  function buildDayRecords(dateKey, payload, now) {
    var rows = cleanRows(payload && payload.rows);
    var plotted = {};
    var plottedFb = {};
    var hasPlotted = false;
    rows.forEach(function (row) {
      if (row && row.type === 'crew') {
        if (row.person || String(row.name || '').trim()) hasPlotted = true;
        if (row.person) {
          var nk = normKey(row.person);
          plotted[nk] = true;
          plottedFb[safeFbKey(nk)] = true;
        }
      }
    });
    if (!hasPlotted) {
      return { cleared: true, date: dateKey };
    }
    var hdr = (payload && payload.header) || {};
    var cleanHeader = {
      date: dateKey,
      micOpen: String(hdr.micOpen || ''),
      micClose: String(hdr.micClose || ''),
      cmOpen: String(hdr.cmOpen || ''),
      cmClose: String(hdr.cmClose || ''),
      targetNs: normalizeTargetNs(hdr.targetNs),
      hourlyGc: normalizeHourlyGc(hdr.hourlyGc)
    };
    return {
      cleared: false,
      local: {
        date: dateKey,
        completed: true,
        completedAt: now,
        header: cleanHeader,
        rows: rows,
        plotted: plotted
      },
      fb: {
        date: dateKey,
        completed: true,
        completedAt: now,
        header: cleanHeader,
        rows: rows,
        plotted: plottedFb
      }
    };
  }

  function pushUndoSnapshot(targetId, dateKey, prevRec, now, isCleared) {
    if (!prevRec && isCleared) return null;
    var rangeEntry = state.ranges[targetId];
    if (!rangeEntry) return null;
    if (!rangeEntry.undo) rangeEntry.undo = {};
    var stack = Array.isArray(rangeEntry.undo[dateKey]) ? rangeEntry.undo[dateKey].slice() : [];
    stack.push(prevRec
      ? { empty: false, record: JSON.parse(JSON.stringify(prevRec)), savedAt: now }
      : { empty: true, savedAt: now });
    if (stack.length > MAX_UNDO_PER_DAY) stack = stack.slice(stack.length - MAX_UNDO_PER_DAY);
    rangeEntry.undo[dateKey] = stack;
    return stack;
  }

  function saveDay(dateKey, payload) {
    if (!isIso(dateKey)) return Promise.reject(new Error('Invalid schedule date'));
    var r = getRange();
    if (!r) return Promise.reject(new Error('Set a schedule range first.'));
    if (r.days.indexOf(dateKey) !== -1 && !isUnlocked(dateKey)) {
      var blocker = blockingDateFor(dateKey);
      return Promise.reject(new Error('Complete ' + formatShort(blocker) + ' before saving ' + formatShort(dateKey)));
    }
    var now = Date.now();
    var built = buildDayRecords(dateKey, payload, now);
    if (built.error) return Promise.reject(new Error(built.error));

    var targetId = r.id;
    if (!state.ranges[targetId]) {
      state.ranges[targetId] = { from: r.from, to: r.to, updatedAt: now, days: {}, undo: {} };
    }
    if (!state.ranges[targetId].days) state.ranges[targetId].days = {};
    var prevRec = state.ranges[targetId].days[dateKey] || null;
    var nextUndoStack = pushUndoSnapshot(targetId, dateKey, prevRec, now, !!built.cleared);

    var resultRec;
    if (built.cleared) {
      delete state.ranges[targetId].days[dateKey];
      resultRec = { date: dateKey, completed: false, cleared: true };
    } else {
      state.ranges[targetId].days[dateKey] = built.local;
      resultRec = built.local;
    }
    state.ranges[targetId].updatedAt = now;
    rebuildDaysIndex();
    writeCache();
    notify();

    if (!ref) return Promise.resolve(resultRec);
    var updates = {};
    updates['activeId'] = targetId;
    updates['range/' + targetId + '/from'] = r.from;
    updates['range/' + targetId + '/to'] = r.to;
    updates['range/' + targetId + '/updatedAt'] = now;
    updates['range/' + targetId + '/' + dateKey] = built.cleared ? null : built.fb;
    if (nextUndoStack) {
      updates['range/' + targetId + '/undo/' + dateKey] = undoStackToFb(dateKey, nextUndoStack);
    }
    return ref.update(updates).then(function () { return resultRec; });
  }

  function saveManyDays(items) {
    var r = getRange();
    if (!r) return Promise.reject(new Error('Set a schedule range first.'));
    var list = Array.isArray(items) ? items.slice() : [];
    if (!list.length) return Promise.resolve([]);
    list.sort(function (a, b) {
      return a.dateKey < b.dateKey ? -1 : (a.dateKey > b.dateKey ? 1 : 0);
    });

    var now = Date.now();
    var willComplete = {};
    r.days.forEach(function (dk) {
      if (isCompleted(dk)) willComplete[dk] = true;
    });

    var builtList = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var dk = item && item.dateKey;
      if (!isIso(dk)) return Promise.reject(new Error('Invalid schedule date'));
      var built = buildDayRecords(dk, item, now);
      if (built.error) return Promise.reject(new Error(built.error));
      if (built.cleared) {
        willComplete[dk] = false;
      } else {
        if (r.days.indexOf(dk) !== -1) {
          var firstMissing = null;
          for (var j = 0; j < r.days.length; j++) {
            if (r.days[j] === dk) break;
            if (!willComplete[r.days[j]]) { firstMissing = r.days[j]; break; }
          }
          if (firstMissing) {
            return Promise.reject(new Error('Complete ' + formatShort(firstMissing) + ' before saving ' + formatShort(dk)));
          }
        }
        willComplete[dk] = true;
      }
      builtList.push({ dateKey: dk, built: built });
    }

    var targetId = r.id;
    if (!state.ranges[targetId]) {
      state.ranges[targetId] = { from: r.from, to: r.to, updatedAt: now, days: {}, undo: {} };
    }
    if (!state.ranges[targetId].days) state.ranges[targetId].days = {};
    var updates = {};
    updates['activeId'] = targetId;
    updates['range/' + targetId + '/from'] = r.from;
    updates['range/' + targetId + '/to'] = r.to;
    updates['range/' + targetId + '/updatedAt'] = now;

    var savedRecords = [];
    builtList.forEach(function (entry) {
      var prevRec = state.ranges[targetId].days[entry.dateKey] || null;
      var nextUndoStack = pushUndoSnapshot(targetId, entry.dateKey, prevRec, now, !!entry.built.cleared);
      if (nextUndoStack) {
        updates['range/' + targetId + '/undo/' + entry.dateKey] = undoStackToFb(entry.dateKey, nextUndoStack);
      }
      if (entry.built.cleared) {
        delete state.ranges[targetId].days[entry.dateKey];
        updates['range/' + targetId + '/' + entry.dateKey] = null;
        savedRecords.push({ date: entry.dateKey, completed: false, cleared: true });
      } else {
        state.ranges[targetId].days[entry.dateKey] = entry.built.local;
        updates['range/' + targetId + '/' + entry.dateKey] = entry.built.fb;
        savedRecords.push(entry.built.local);
      }
    });
    state.ranges[targetId].updatedAt = now;
    rebuildDaysIndex();
    writeCache();
    notify();

    if (!ref) return Promise.resolve(savedRecords);
    return ref.update(updates).then(function () { return savedRecords; });
  }

  function canUndoDay(dateKey) {
    if (!isIso(dateKey) || !state.activeId || !state.ranges[state.activeId]) return false;
    var undoMap = state.ranges[state.activeId].undo;
    var stack = undoMap && undoMap[dateKey];
    return Array.isArray(stack) && stack.length > 0;
  }

  function undoDay(dateKey) {
    if (!isIso(dateKey)) return Promise.reject(new Error('Invalid schedule date'));
    var r = getRange();
    if (!r) return Promise.reject(new Error('Set a schedule range first.'));
    var entry = state.ranges[r.id];
    var stack = (entry && entry.undo && Array.isArray(entry.undo[dateKey])) ? entry.undo[dateKey].slice() : [];
    if (!stack.length) return Promise.reject(new Error('No saved database history to undo for ' + formatShort(dateKey)));

    var snap = stack.pop();
    var now = Date.now();
    if (!entry.days) entry.days = {};
    if (stack.length) entry.undo[dateKey] = stack;
    else delete entry.undo[dateKey];

    var result;
    var fbDay = null;
    if (snap.empty || !snap.record) {
      delete entry.days[dateKey];
      result = { date: dateKey, restored: false, cleared: true, record: null };
    } else {
      var restored = normalizeDay(dateKey, snap.record);
      if (!restored) {
        delete entry.days[dateKey];
        result = { date: dateKey, restored: false, cleared: true, record: null };
      } else {
        entry.days[dateKey] = restored;
        fbDay = recordToFb(dateKey, restored);
        result = { date: dateKey, restored: true, cleared: false, record: JSON.parse(JSON.stringify(restored)) };
      }
    }
    entry.updatedAt = now;
    rebuildDaysIndex();
    writeCache();
    notify();

    if (!ref) return Promise.resolve(result);
    var updates = {};
    updates['activeId'] = r.id;
    updates['range/' + r.id + '/updatedAt'] = now;
    updates['range/' + r.id + '/' + dateKey] = fbDay;
    updates['range/' + r.id + '/undo/' + dateKey] = stack.length ? undoStackToFb(dateKey, stack) : null;
    return ref.update(updates).then(function () { return result; });
  }

  function latestCompletedDate() {
    var keys = Object.keys(state.days).filter(function (k) { return state.days[k] && state.days[k].completed; });
    if (!keys.length) return '';
    keys.sort();
    return keys[keys.length - 1];
  }

  function isPlottedOn(personKey, dateKey) {
    var rec = state.days[dateKey];
    if (!rec || !rec.completed || !rec.plotted) return false;
    var nk = normKey(personKey);
    return !!(rec.plotted[nk] || rec.plotted[safeFbKey(nk)]);
  }

  /* Consecutive completed days worked immediately BEFORE `dateKey` (walking back from dateKey - 1).
     Whichever rest date is newest wins:
     - Stops at any completed schedule day where the person was NOT plotted, OR at `manualRest`
       if it matches a completed date (manual override).
     - Before completed schedule history starts, falls back to manual CrewRestDay if older. */
  function priorStreakBefore(personKey, dateKey) {
    if (!isIso(dateKey)) return { streak: 0, lastRest: '' };
    var streak = 0;
    var lastRest = '';
    var d = addDays(dateKey, -1);
    var guard = 0;
    var manualRest = window.CrewRestDay ? window.CrewRestDay.lastRest(personKey) : '';
    while (guard < 400 && state.days[d] && state.days[d].completed) {
      if (manualRest && d === manualRest) {
        lastRest = d;
        return { streak: streak, lastRest: lastRest };
      }
      if (isPlottedOn(personKey, d)) {
        streak++;
        d = addDays(d, -1);
        guard++;
      } else {
        lastRest = d;
        return { streak: streak, lastRest: lastRest };
      }
    }
    // Reached before the start of contiguous completed schedules.
    if (manualRest && manualRest <= d) {
      lastRest = manualRest;
      var gap = daysBetween(manualRest, d);
      if (gap > 0) streak += gap;
    }
    return { streak: streak, lastRest: lastRest };
  }

  /* Projected consecutive duty count if `personKey` is plotted on `dateKey`. */
  function projectedDuty(personKey, dateKey) {
    if (!isIso(dateKey)) return { priorStreak: 0, dutyDay: 0, lastRest: '', isSeventhPlus: false };
    var prior = priorStreakBefore(personKey, dateKey);
    var dutyDay = prior.streak + 1;
    return {
      priorStreak: prior.streak,
      dutyDay: dutyDay,
      lastRest: prior.lastRest,
      isSeventhPlus: dutyDay >= 7
    };
  }

  /* Live Tracking status for `personKey`:
     Uses crew-scheduler-availability-v1/{personKey}/lastRestDay (via CrewRestDay)
     strictly as the basis so editing/completing schedule days never silently
     overwrites or replaces the crew member's stored rest day. */
  function trackingStatus(personKey) {
    var manualRest = window.CrewRestDay ? window.CrewRestDay.lastRest(personKey) : '';
    var today = keyOf();
    return {
      source: 'manual',
      dutyCount: window.CrewRestDay ? window.CrewRestDay.dutyCount(personKey, today) : 0,
      lastRest: manualRest,
      asOf: today
    };
  }

  /* Latest completed day in the active range where `personKey` was NOT plotted. */
  function latestRangeRestFor(personKey) {
    var range = getRange();
    if (!range || !range.days || !range.days.length) return '';
    for (var i = range.days.length - 1; i >= 0; i--) {
      var d = range.days[i];
      if (!isCompleted(d)) continue;
      if (!isPlottedOn(personKey, d)) return d;
    }
    return '';
  }

  /* Computes the explicit rest-day replacements for all crew in `rosterKeys` based
     on completed days in the active range. Crew plotted on every completed day in
     the range are omitted so their previous lastRestDay stays intact. */
  function rangeRestSnapshot(rosterKeys) {
    var range = getRange();
    if (!range || !range.days || !range.days.length) {
      return { range: null, completedCount: 0, totalDays: 0, updates: {}, updateCount: 0 };
    }
    var completed = range.days.filter(function (d) { return isCompleted(d); });
    var updates = {};
    var updateCount = 0;
    if (completed.length) {
      (rosterKeys || []).forEach(function (pkey) {
        var restDay = '';
        for (var i = completed.length - 1; i >= 0; i--) {
          if (!isPlottedOn(pkey, completed[i])) {
            restDay = completed[i];
            break;
          }
        }
        if (!restDay) return;
        var current = window.CrewRestDay ? window.CrewRestDay.lastRest(pkey) : '';
        if (current && current > range.end && restDay < current) return;
        updates[pkey] = restDay;
        updateCount++;
      });
    }
    return {
      range: range,
      completedCount: completed.length,
      totalDays: range.days.length,
      updates: updates,
      updateCount: updateCount
    };
  }

  /* Clears the active range selection so the schedule maker starts fresh on the next
     range while keeping saved ranges archived under crew-scheduler-schedules-v1/range. */
  function clearActiveRange() {
    state.activeId = '';
    rebuildDaysIndex();
    writeCache();
    notify();
    if (!ref) return Promise.resolve();
    return ref.update({ activeId: '' });
  }

  window.CrewScheduleStore = {
    start: start,
    isLoaded: function () { return loaded; },
    parseKey: parseKey,
    keyOf: keyOf,
    addDays: addDays,
    daysBetween: daysBetween,
    enumerateRange: enumerateRange,
    formatShort: formatShort,
    formatLong: formatLong,
    getRange: getRange,
    setRange: setRange,
    getSameCrewGroups: getSameCrewGroups,
    setSameCrewGroups: setSameCrewGroups,
    sameCrewBaseFor: sameCrewBaseFor,
    sameCrewGroupFor: sameCrewGroupFor,
    clearActiveRange: clearActiveRange,
    dayRecord: dayRecord,
    isCompleted: isCompleted,
    firstUncompleted: firstUncompleted,
    isUnlocked: isUnlocked,
    blockingDateFor: blockingDateFor,
    saveDay: saveDay,
    saveManyDays: saveManyDays,
    canUndoDay: canUndoDay,
    undoDay: undoDay,
    latestCompletedDate: latestCompletedDate,
    isPlottedOn: isPlottedOn,
    priorStreakBefore: priorStreakBefore,
    projectedDuty: projectedDuty,
    trackingStatus: trackingStatus,
    latestRangeRestFor: latestRangeRestFor,
    rangeRestSnapshot: rangeRestSnapshot,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
