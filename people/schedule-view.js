/* Real-time Read-Only Daily Schedule view for CrewApp.
   Listens to Firebase `crew-scheduler-schedules-v1` (same schema as src/schedule-store.js)
   so crew members can view the active schedule range and completed daily schedules in real time.
   Strictly read-only: no inputs, no editing, no writes. */
(function () {
  'use strict';

  var ROOT_KEY = 'crew-scheduler-schedules-v1';
  var CACHE_KEY = 'crewapp-schedule-cache-v1';
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  var DAY_MS = 86400000;
  var TA_RANGE_RE = /^\s*(?:(?:OPEN|MID|CLOSE)\s+)?(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN|N)?\s*[-\u2013]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN|N)?\s*$/i;

  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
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
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS);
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
    try { return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }
    catch (e) { return String(k || ''); }
  }
  function getDayName(k) {
    var d = parseKey(k);
    return d ? WEEKDAYS[d.getDay()] : '—';
  }

  /* ===== Hours & POSCOD helpers (read-only display parity with src/app.js) ===== */
  function parseTaTime(h, m, suffix, fallbackSuffix) {
    var hr = parseInt(h, 10);
    var mn = m ? parseInt(m, 10) : 0;
    var s = (suffix || fallbackSuffix || '').toUpperCase();
    if (isNaN(hr) || isNaN(mn) || hr < 0 || hr > 24 || mn < 0 || mn > 59) return null;
    if (s === 'NN' || s === 'N') {
      if (hr !== 12) return null;
      return 12 * 60 + mn;
    }
    if (s === 'AM') {
      if (hr === 12) hr = 0;
      return hr * 60 + mn;
    }
    if (s === 'PM') {
      if (hr < 12) hr += 12;
      return hr * 60 + mn;
    }
    return hr * 60 + mn;
  }
  function parseHours(ta) {
    var m = TA_RANGE_RE.exec(String(ta || ''));
    if (!m) return null;
    var start = parseTaTime(m[1], m[2], m[3], m[6]);
    var end = parseTaTime(m[4], m[5], m[6], m[3]);
    if (start == null || end == null) return null;
    if (!m[3] && !m[6] && end <= start && end <= 12 * 60) end += 12 * 60;
    if (end <= start) end += 24 * 60;
    var diff = (end - start) / 60;
    return (diff > 0 && diff <= 24) ? diff : null;
  }
  function fmtHours(n) {
    if (n == null || isNaN(n)) return '';
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  }
  function posCodeFor(row) {
    if (row && row.osco) return String(row.osco);
    if (!row || row.type !== 'crew' || !row.person) return '';
    var group = String(row.person).split('|')[0];
    if (group === 'CC') return 'CC';
    if (group === 'GEL' || group === 'CREW') return 'CRE';
    return '';
  }
  function isOvertimeHours(hrs) {
    var n = parseFloat(hrs);
    return !isNaN(n) && n >= 9;
  }

  /* ===== State & Firebase normalization ===== */
  var state = { activeId: '', ranges: {} };
  var loaded = false;
  var activeDate = '';
  var dayPage = 0;
  var wired = false;

  function normalizeDay(k, d) {
    if (!isIso(k) || !d || typeof d !== 'object') return null;
    var rows = Array.isArray(d.rows) ? JSON.parse(JSON.stringify(d.rows)) : [];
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
        cmClose: String(hdr.cmClose || '')
      },
      rows: rows
    };
  }
  function normalizeRangeEntry(node) {
    if (!node || typeof node !== 'object') return null;
    var fromKey = isIso(node.from) ? node.from : (isIso(node.start) ? node.start : '');
    var toKey = isIso(node.to) ? node.to : (isIso(node.end) ? node.end : '');
    if (!fromKey || !toKey || fromKey > toKey) return null;
    var entry = { from: fromKey, to: toKey, updatedAt: Number(node.updatedAt) || 0, days: {} };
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
  function apply(raw, fromCache) {
    var obj = (raw && typeof raw === 'object') ? raw : {};
    var nextRanges = {};
    var nextActiveId = typeof obj.activeId === 'string' ? obj.activeId : '';
    if (obj.range && typeof obj.range === 'object') {
      if (isIso(obj.range.start) && isIso(obj.range.end)) {
        var legacyId = String(obj.range.start).replace(/-/g, '') + '-' + String(obj.range.end).replace(/-/g, '');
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
        ids.sort(function (a, b) { return (nextRanges[b].updatedAt || 0) - (nextRanges[a].updatedAt || 0); });
        nextActiveId = ids[0];
      } else {
        nextActiveId = '';
      }
    }
    state.ranges = nextRanges;
    state.activeId = nextActiveId;
    if (!fromCache) {
      loaded = true;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ activeId: state.activeId, range: state.ranges })); } catch (e) {}
    }
    reconcileActiveDate();
    render();
    if (!fromCache) document.dispatchEvent(new CustomEvent('crewapp:data-loaded'));
  }
  function loadCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') apply(parsed, true);
    } catch (e) {}
  }

  function getRange() {
    if (!state.activeId || !state.ranges[state.activeId]) return null;
    var r = state.ranges[state.activeId];
    var days = enumerateRange(r.from, r.to);
    if (!days.length) return null;
    return { id: state.activeId, from: r.from, to: r.to, days: days, map: r.days || {} };
  }
  function dayRecord(dateKey) {
    var r = getRange();
    if (!r || !dateKey) return null;
    var rec = r.map[dateKey];
    return (rec && rec.completed !== false) ? rec : null;
  }
  function reconcileActiveDate() {
    var r = getRange();
    if (!r) { activeDate = ''; dayPage = 0; return; }
    if (activeDate && r.days.indexOf(activeDate) !== -1 && dayRecord(activeDate)) return;
    var today = keyOf(new Date());
    if (r.days.indexOf(today) !== -1 && dayRecord(today)) { activeDate = today; return; }
    for (var i = r.days.length - 1; i >= 0; i--) {
      if (dayRecord(r.days[i])) { activeDate = r.days[i]; return; }
    }
    activeDate = r.days[0] || '';
  }

  /* ===== Range bar & responsive day pager (mirrored from src/app.js) ===== */
  function rangeLabelText(range, narrow) {
    if (!range) return 'No active schedule';
    var base = range.from === range.to
      ? formatShort(range.from)
      : (formatShort(range.from) + ' – ' + formatShort(range.to));
    if (narrow) return base;
    return base + ' · ' + range.days.length + (range.days.length === 1 ? ' day' : ' days');
  }
  function computeRangeBarLayout(totalDays) {
    var bar = $('schedRangeBar');
    var pager = $('schedDayPager');
    var narrow = (window.innerWidth || 1200) <= 600;
    var pillW = narrow ? 68 : 80;
    var gap = narrow ? 4 : 6;
    var step = pillW + gap;
    if (!bar) return { size: Math.min(7, totalDays || 4), compact: false };
    var barRect = bar.getBoundingClientRect();
    if (!barRect.width) return { size: Math.min(7, totalDays || 4), compact: false };
    var cs = getComputedStyle(bar);
    var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    var barInnerW = Math.max(220, barRect.width - padX);
    var navW = totalDays > 2 ? (narrow ? 90 : 102) : 0;
    var avail = Math.max(0, barInnerW - 4);
    var fit = Math.min(7, Math.max(2, Math.floor((avail - navW + gap) / step)));
    if (pager) { /* keeps pager reference clear */ }
    return { size: fit, compact: false };
  }
  function renderRangeBar(keepPage) {
    var range = getRange();
    var rangeLbl = $('schedRangeLabel');
    var strip = $('schedDayStrip');
    var btnPrev = $('btnSchedDayPrev');
    var btnNext = $('btnSchedDayNext');
    var pageInfo = $('schedDayPageInfo');
    if (!strip || !rangeLbl) return;
    var narrow = (window.innerWidth || 1200) <= 600;
    if (!range) {
      dayPage = 0;
      rangeLbl.textContent = loaded ? 'No active schedule' : 'Loading...';
      strip.classList.add('is-empty');
      strip.style.removeProperty('--day-cols');
      strip.innerHTML = '<span class="text-[12px] text-ink-3 whitespace-nowrap">' +
        (loaded ? 'No active schedule range published yet.' : 'Loading schedule...') + '</span>';
      if (btnPrev) btnPrev.hidden = true;
      if (btnNext) btnNext.hidden = true;
      if (pageInfo) pageInfo.hidden = true;
      return;
    }
    strip.classList.remove('is-empty');
    rangeLbl.textContent = rangeLabelText(range, narrow);
    var n = range.days.length;
    var layout = computeRangeBarLayout(n);
    var size = layout.size;
    var totalPages = Math.max(1, Math.ceil(n / size));
    if (!keepPage && activeDate) {
      var idx = range.days.indexOf(activeDate);
      if (idx !== -1) dayPage = Math.floor(idx / size);
    }
    if (dayPage < 0) dayPage = 0;
    if (dayPage >= totalPages) dayPage = totalPages - 1;
    var slice = range.days.slice(dayPage * size, (dayPage + 1) * size);
    strip.style.setProperty('--day-cols', String(totalPages > 1 ? size : n));

    var frag = document.createDocumentFragment();
    slice.forEach(function (dk) {
      var rec = dayRecord(dk);
      var posted = !!rec;
      var active = dk === activeDate;
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.day = dk;
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      if (!posted) {
        b.setAttribute('aria-disabled', 'true');
        b.disabled = true;
      }
      b.className = 'day-pill' + (posted ? ' is-done' : ' is-locked') + (active ? ' is-active' : '');
      var icon = posted
        ? '<span class="day-pill-ic" aria-hidden="true"><i data-lucide="check"></i></span>'
        : '<span class="day-pill-ic" aria-hidden="true"><i data-lucide="lock"></i></span>';
      b.innerHTML = icon + '<span>' + esc(formatShort(dk)) + '</span>';
      b.title = posted
        ? (formatLong(dk) + ' — click to view schedule')
        : (formatLong(dk) + ' — schedule not posted yet');
      frag.appendChild(b);
    });
    strip.innerHTML = '';
    strip.appendChild(frag);
    var paged = totalPages > 1;
    if (btnPrev) { btnPrev.hidden = !paged; btnPrev.disabled = dayPage <= 0; }
    if (btnNext) { btnNext.hidden = !paged; btnNext.disabled = dayPage >= totalPages - 1; }
    if (pageInfo) {
      pageInfo.hidden = !paged;
      pageInfo.textContent = (dayPage + 1) + '/' + totalPages;
    }
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons($('schedRangeBar'));
  }

  /* ===== Read-only Schedule Table ===== */
  function metaRowsHtml(rec) {
    var h = (rec && rec.header) || {};
    var dateText = rec && rec.date ? formatLong(rec.date) : '—';
    var dayText = rec && rec.date ? getDayName(rec.date) : '—';
    function valCell(v) {
      var s = String(v || '').trim();
      return s ? esc(s) : '<span class="directory-muted">—</span>';
    }
    return '' +
      '<tr class="row-info">' +
        '<td class="cell meta-label">DATE:</td>' +
        '<td class="cell meta-ro-val">' + esc(dateText) + '</td>' +
        '<td class="cell meta-label">DAY:</td>' +
        '<td colspan="3" class="cell meta-day">' + esc(dayText) + '</td>' +
      '</tr>' +
      '<tr class="row-info">' +
        '<td class="cell meta-label">MIC OPEN</td>' +
        '<td class="cell meta-ro-val val">' + valCell(h.micOpen) + '</td>' +
        '<td class="cell meta-label">MIC CLOSE</td>' +
        '<td colspan="3" class="cell meta-ro-val val">' + valCell(h.micClose) + '</td>' +
      '</tr>' +
      '<tr class="row-info">' +
        '<td class="cell meta-label">CM OPEN</td>' +
        '<td class="cell meta-ro-val val">' + valCell(h.cmOpen) + '</td>' +
        '<td class="cell meta-label">CM CLOSE</td>' +
        '<td colspan="3" class="cell meta-ro-val val">' + valCell(h.cmClose) + '</td>' +
      '</tr>';
  }

  function computeRowsWithTotals(rawRows) {
    var rows = Array.isArray(rawRows) ? rawRows.map(function (r) { return Object.assign({}, r); }) : [];
    var curSection = -1;
    var sums = {};
    rows.forEach(function (r, idx) {
      if (!r) return;
      if (r.type === 'section') {
        curSection = idx;
        sums[idx] = 0;
      } else if (r.type === 'crew') {
        var h = parseHours(r.ta);
        if (h != null) r.hrs = fmtHours(h);
        var n = parseFloat(r.hrs);
        if (!isNaN(n) && curSection !== -1) sums[curSection] += n;
      }
    });
    Object.keys(sums).forEach(function (idx) {
      if (rows[idx]) rows[idx].hrs = sums[idx] > 0 ? fmtHours(sums[idx]) : '';
    });
    return rows;
  }

  function scheduleSkeletonHtml() {
    var widths = ['60%', '80%', '70%', '85%', '65%', '75%', '55%', '80%'];
    return '<div class="sched-skel-rows" aria-hidden="true">' +
      widths.map(function (w) {
        return '<span class="sk-bar" style="width:' + w + '"></span>';
      }).join('') +
      '</div>';
  }

  function renderTable() {
    var tbody = $('schedTableBody');
    var table = $('schedTable');
    var empty = $('schedEmpty');
    if (!tbody || !table || !empty) return;

    var range = getRange();
    var rec = activeDate ? dayRecord(activeDate) : null;

    if (!range) {
      table.hidden = true;
      tbody.innerHTML = '';
      empty.hidden = false;
      empty.classList.toggle('is-loading', !loaded);
      empty.innerHTML = loaded
        ? '<strong>No active schedule range</strong><span>Check back once the manager sets and saves a schedule.</span>'
        : scheduleSkeletonHtml();
      return;
    }
    empty.classList.remove('is-loading');
    if (!rec) {
      table.hidden = true;
      tbody.innerHTML = '';
      empty.hidden = false;
      empty.innerHTML = '<strong>Schedule not posted yet</strong><span>No completed schedule has been published for ' + esc(formatLong(activeDate)) + ' yet.</span>';
      return;
    }

    empty.hidden = true;
    table.hidden = false;
    var rows = computeRowsWithTotals(rec.rows);
    var html = metaRowsHtml(rec);

    rows.forEach(function (r) {
      if (!r) return;
      if (r.type === 'colheader') {
        html += '<tr class="row-colheader">' +
          '<td role="columnheader" class="cell">Name of Crew</td>' +
          '<td role="columnheader" class="cell">Position</td>' +
          '<td role="columnheader" class="cell">TA</td>' +
          '<td role="columnheader" class="cell">POSCOD</td>' +
          '<td role="columnheader" class="cell">Hrs.</td>' +
          '<td role="columnheader" class="cell">Meal</td>' +
        '</tr>';
      } else if (r.type === 'section') {
        html += '<tr class="row-section">' +
          '<td class="cell section-start" colspan="4"><span class="ro-cell ro-section-title">' + esc(r.name) + '</span></td>' +
          '<td class="cell section-hours"><span class="ro-cell ro-num">' + esc(r.hrs) + '</span></td>' +
          '<td class="cell"></td>' +
        '</tr>';
      } else if (r.type === 'crew') {
        var hasContent = !!(String(r.name || '').trim() || String(r.role || '').trim() || String(r.ta || '').trim());
        if (!hasContent) return;
        html += crewRowHtml(r);
      }
    });

    tbody.innerHTML = html;
  }

  function crewRowHtml(r) {
    var pos = posCodeFor(r);
    var isCC = !!(r.isCC || (r.person && String(r.person).indexOf('CC|') === 0) || pos === 'CC' || /^CC\s/i.test(String(r.name || '').trim()));
    var ot = isOvertimeHours(r.hrs);
    return '<tr class="row-crew">' +
      '<td class="cell crew-name' + (isCC ? ' is-cc' : '') + '"><span class="ro-cell ro-center">' + esc(r.name) + '</span></td>' +
      '<td class="cell crew-role"><span class="ro-cell">' + esc(r.role) + '</span></td>' +
      '<td class="cell crew-ta"><span class="ro-cell ro-center">' + esc(r.ta) + '</span></td>' +
      '<td class="cell crew-osco' + (pos === 'CC' ? ' is-cc' : '') + '"><span class="ro-cell ro-center">' + esc(pos) + '</span></td>' +
      '<td class="cell crew-hrs' + (ot ? ' is-overtime' : '') + '"><span class="ro-cell ro-num">' + esc(r.hrs) + '</span></td>' +
      '<td class="cell crew-meal"><span class="ro-cell ro-center">' + esc(r.meal) + '</span></td>' +
    '</tr>';
  }

  function render() {
    renderRangeBar(true);
    renderTable();
  }

  function wire(crew) {
    if (wired) return;
    wired = true;
    loadCache();
    render();

    var tab = $('viewTabSchedule');
    if (tab) {
      tab.addEventListener('click', function () {
        if (window.CrewApp && window.CrewApp.requestOff && window.CrewApp.requestOff.showView) {
          window.CrewApp.requestOff.showView('schedule');
        }
      });
    }

    var strip = $('schedDayStrip');
    if (strip) {
      strip.addEventListener('click', function (e) {
        var pill = e.target.closest('.day-pill');
        if (!pill || !pill.dataset.day || pill.disabled) return;
        activeDate = pill.dataset.day;
        renderRangeBar(false);
        renderTable();
      });
    }
    var btnPrev = $('btnSchedDayPrev');
    var btnNext = $('btnSchedDayNext');
    if (btnPrev) btnPrev.addEventListener('click', function () { if (dayPage > 0) { dayPage--; renderRangeBar(true); } });
    if (btnNext) btnNext.addEventListener('click', function () { dayPage++; renderRangeBar(true); });

    var raf = 0;
    function scheduleReflow() {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var v = $('viewSchedule');
        if (v && !v.hidden) renderRangeBar(true);
      });
    }
    window.addEventListener('resize', scheduleReflow);
    if (window.ResizeObserver && $('schedRangeBar')) {
      try { new window.ResizeObserver(scheduleReflow).observe($('schedRangeBar')); } catch (e) {}
    }

    if (crew && crew.firebase && crew.firebase.db) {
      crew.firebase.db.ref(ROOT_KEY).on('value', function (snap) {
        apply(snap.val() || {}, false);
      }, function (err) {
        console.warn('Schedule live data unavailable:', err && err.message);
        loaded = true;
        render();
        document.dispatchEvent(new CustomEvent('crewapp:data-loaded'));
      });
    } else {
      loaded = true;
      render();
      document.dispatchEvent(new CustomEvent('crewapp:data-loaded'));
    }
  }

  window.CrewApp = window.CrewApp || {};
  window.CrewApp.scheduleView = {
    onShow: function () {
      reconcileActiveDate();
      render();
      requestAnimationFrame(function () { renderRangeBar(false); });
    },
    isLoaded: function () { return loaded; },
    getRange: getRange,
    getActiveDate: function () { return activeDate; }
  };
  if (window.CrewApp.firebase) wire(window.CrewApp);
  else document.addEventListener('crewapp:ready', function () { wire(window.CrewApp); }, { once: true });
})();
