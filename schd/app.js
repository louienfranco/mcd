
  // Start the app only when storage is ready AND the page has finished loading (storage can fail instantly in a sandbox,
  // before the rest of the page exists).
  Promise.all([CrewKV.ready, new Promise(function (resolve) {
    if (document.readyState !== 'loading') resolve();
    else document.addEventListener('DOMContentLoaded', resolve);
  })]).then(function () {
  (function () {
    'use strict';

    /* ===== constants & state ===== */
    var APP_VERSION = window.APP_VERSION || 'v1.0.2';
    var STORAGE_KEY = 'crew-scheduler-neutral-v6';
    var HEADER_KEY = 'crew-scheduler-header-v5';
    var BAHI_REMOVAL_KEY = 'crew-scheduler-pos1-bahi-removed-v1';
    var INITIATOR_REMOVAL_KEY = 'crew-scheduler-initiator-removed-v1';
    var BUSOUT_KEY = 'crew-scheduler-busout-v1';
    var DRIVETHRU_KEY = 'crew-scheduler-drivethru-v1';
    var FOOTDEL_KEY = 'crew-scheduler-footdel-gel-v1';
    var currentModalType = 'crew';
    var capturedDataURL = null;
    var pendingDeleteRow = null;
    var pendingDirectoryKey = null;   // directory person awaiting delete confirmation
    var pendingEventDelete = null;    // { date, id, title } awaiting delete confirmation
    var deleteTrigger = null;

    var $ = function (id) { return document.getElementById(id); };
    var verEl = $('appVersion');
    if (verEl) { verEl.textContent = APP_VERSION; verEl.title = 'App version ' + APP_VERSION; }
    var els = {
      tbody: $('tableBody'),
      search: $('searchInput'),
      sidebar: $('sidebar'),
      sidebarOverlay: $('sidebarOverlay'),
      main: document.querySelector('main'),
      hamburger: $('hamburger'),
      statCrew: $('statCrew'),
      statHours: $('statHours'),
      statSections: $('statSections'),
      badge: $('tableBadge'),
      card: $('tableCard'),
      directoryCard: $('directoryCard'),
      schedulerCard: $('schedulerCard'),
      navScheduler: $('navScheduler'),
      trackingCard: $('trackingCard'),
      trackingSearch: $('trackingSearch'),
      trackingCount: $('trackingCount'),
      trackingEmpty: $('trackingEmpty'),
      trackingGroups: [{ role: 'CC', body: $('trackingCC') }, { role: 'GEL', body: $('trackingGEL') }, { role: 'CREW', body: $('trackingCREW') }],
      navTracking: $('navTracking'),
      eventsCard: $('eventsCard'),
      navEvents: $('navEvents'),
      eventsSearch: $('eventsSearch'),
      eventsCount: $('eventsCount'),
      directorySearch: $('directorySearch'),
      directoryTable: $('directoryTable'),
      directoryCount: $('directoryCount'),
      directoryEmpty: $('directoryEmpty'),
      directoryCC: $('directoryCC'),
      directoryCrew: $('directoryCrew'),
      directoryGEL: $('directoryGEL'),
      navSchedule: $('navSchedule'),
      navScheduleTargets: $('navScheduleTargets'),
      navDirectory: $('navDirectory'),
      pageTitle: $('pageTitle'),
      pageSubtitle: $('pageSubtitle'),
      scheduleSearchLabel: $('scheduleSearchLabel'),
      modalOverlay: $('modalOverlay'),
      modalBody: $('modalBody'),
      modalTitle: $('modalTitle'),
      modalSave: $('btnModalSave'),
      deleteOverlay: $('deleteOverlay'),
      deleteTitle: $('deleteTitle'),
      deleteMessage: $('deleteMessage'),
      deleteNote: $('deleteNote'),
      crewFields: $('crewFields'),
      inputSection: $('inputSection'),
      inputName: $('inputName'),
      inputIsCC: $('inputIsCC'),
      inputRole: $('inputRole'),
      inputTA: $('inputTA'),
      inputOSCO: $('inputOSCO'),
      inputHours: $('inputHours'),
      inputMeal: $('inputMeal'),
      availOverlay: $('availOverlay'),
      taOverlay: $('taOverlay'),
      taIn: $('taIn'),
      taLabel: $('taLabel'),
      taOut: $('taOut'),
      taFor: $('taFor'),
      taPreview: $('taPreview'),
      taError: $('taError'),
      btnTaSave: $('btnTaSave'),
      previewOverlay: $('previewOverlay'),
      previewLoading: $('previewLoading'),
      previewImg: $('previewImg'),
      previewInfo: $('previewInfo')
    };

    var LOADING_HTML = '<div class="spinner h-8 w-8 animate-spin rounded-full border-[3px] border-line border-t-brand"></div><span>Generating image...</span>';

    /* Follow the visible viewport when a mobile keyboard or zoom changes it. */
    var viewportFrame = 0;
    function fitOverlayToVisibleViewport(overlay) {
      var visible = window.visualViewport;
      if (!visible || visible.width < 1 || visible.height < 1) return;
      // Let CSS respond immediately to ordinary window resizes; explicit
      // bounds are needed only when the visual viewport differs (e.g. keyboard).
      if (Math.abs(visible.width - window.innerWidth) < 0.5 &&
          Math.abs(visible.height - window.innerHeight) < 0.5 &&
          Math.abs(visible.offsetTop) < 0.5 && Math.abs(visible.offsetLeft) < 0.5) {
        ['top', 'left', 'width', 'height', 'right', 'bottom'].forEach(function (name) {
          overlay.style.removeProperty(name);
        });
        return;
      }
      overlay.style.top = visible.offsetTop + 'px';
      overlay.style.left = visible.offsetLeft + 'px';
      overlay.style.width = visible.width + 'px';
      overlay.style.height = visible.height + 'px';
      overlay.style.right = 'auto';
      overlay.style.bottom = 'auto';
    }
    function queueOverlayViewportFit() {
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(function () {
        if (els.modalOverlay.classList.contains('open')) fitOverlayToVisibleViewport(els.modalOverlay);
        if (els.deleteOverlay.classList.contains('open')) fitOverlayToVisibleViewport(els.deleteOverlay);
        if (els.previewOverlay.classList.contains('open')) fitOverlayToVisibleViewport(els.previewOverlay);
        if (els.availOverlay.classList.contains('open')) fitOverlayToVisibleViewport(els.availOverlay);
        // When the keyboard opens or closes, keep the field being typed in visible inside its scrolling list.
        var active = document.activeElement;
        if (active && active.closest && active.closest('#modalOverlay.open') && active.tagName === 'INPUT') {
          active.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    /* ===== header (schedule info) ===== */
    var ACTIVE_DAY_KEY = 'crew-scheduler-active-date-v1';
    var DAY_DRAFT_PREFIX = 'crew-scheduler-day-draft-v1:';
    var activeScheduleDate = '';
    var dirtyDays = Object.create(null);
    function emptyHourlyGc() {
      return new Array(24).fill('');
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
    function normalizeHeaderData(hdr, dateOverride) {
      var src = (hdr && typeof hdr === 'object' && !Array.isArray(hdr)) ? hdr : {};
      return {
        date: dateOverride !== undefined ? String(dateOverride || '') : String(src.date || ''),
        micOpen: String(src.micOpen || ''),
        micClose: String(src.micClose || ''),
        cmOpen: String(src.cmOpen || ''),
        cmClose: String(src.cmClose || ''),
        targetNs: normalizeTargetNs(src.targetNs),
        hourlyGc: normalizeHourlyGc(src.hourlyGc)
      };
    }

    var defaultHeader = { date: '', micOpen: '', micClose: '', cmOpen: '', cmClose: '', targetNs: '', hourlyGc: emptyHourlyGc() };
    var headerData = loadHeader();

    function loadHeader() {
      try {
        var s = CrewKV.getItem(HEADER_KEY);
        if (!s) return normalizeHeaderData(defaultHeader);
        var p = JSON.parse(s);
        return (p && typeof p === 'object' && !Array.isArray(p)) ? normalizeHeaderData(p) : normalizeHeaderData(defaultHeader);
      } catch (e) { return normalizeHeaderData(defaultHeader); }
    }

    function writeHeader() {
      try { CrewKV.setItem(HEADER_KEY, JSON.stringify(headerData)); } catch (e) {}
    }

    function saveDayDraft() {
      if (!activeScheduleDate) return;
      try {
        CrewKV.setItem(DAY_DRAFT_PREFIX + activeScheduleDate, JSON.stringify({ header: headerData, rows: data }));
      } catch (e) {}
    }
    function clearDayDraft(dateKey) {
      if (!dateKey) return;
      delete dirtyDays[dateKey];
      try { CrewKV.removeItem(DAY_DRAFT_PREFIX + dateKey); } catch (e) {}
    }
    function loadDayDraft(dateKey) {
      if (!dateKey) return null;
      try {
        var s = CrewKV.getItem(DAY_DRAFT_PREFIX + dateKey);
        if (!s) return null;
        var p = JSON.parse(s);
        return (p && Array.isArray(p.rows)) ? p : null;
      } catch (e) { return null; }
    }

    // Saved straight away (IndexedDB writes are small and quick), so a fast reload keeps the edit.
    function saveHeader() {
      writeHeader();
      if (activeScheduleDate) {
        dirtyDays[activeScheduleDate] = true;
        saveDayDraft();
        if (typeof updateSaveStateLabel === 'function') updateSaveStateLabel();
      }
    }

    function getDayName(dateVal) {
      if (!dateVal) return '—';
      var d = new Date(dateVal + 'T00:00:00');
      var days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
      return days[d.getDay()] || '—';
    }

    /* ===== data ===== */
    var defaultData = [
      { type: 'colheader' },
      { type: 'section', name: 'PRODUCTION', hrs: 30 },
      { type: 'crew', name: '', isCC: false, role: 'PREP1/EXPERT/DRIVER', ta: '5AM-11AM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'BG/BATCH EGG', ta: '5AM-11AM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'PREP1/SAUCE', ta: '11AM-5PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'BG', ta: '11AM-5PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'PREP1/EXPERT', ta: '5PM-11PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'BG', ta: '5PM-11PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'section', name: 'SERVICE', hrs: 23 },
      { type: 'crew', name: '', isCC: false, role: 'POS 1 / PRESENTER', ta: '5AM-11AM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'POS 1 / PRESENTER', ta: '11AM-5PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'POS 1 / PRESENTER', ta: '5PM-11PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'EXPI / MDS', ta: '10AM-3PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'EXPI / MDS', ta: '3PM-8PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'section', name: 'LOBBY', hrs: 12 },
      { type: 'crew', name: '', isCC: false, role: 'LOBBY/BUSOUT', ta: '10AM-4PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'LOBBY/PULLOUT', ta: '4PM-10PM', osco: '', hrs: 6, meal: 'B' },
      { type: 'section', name: 'DRIVE THRU', hrs: 22 },
      { type: 'crew', name: '', isCC: false, role: 'DOT/DTC', ta: '7AM-12NN', osco: '', hrs: 5, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'DT PRESENTER/BEVCELL', ta: '8AM-2PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'DOT/DTC', ta: '12NN-5PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'DT PRESENTER/BEVCELL', ta: '3PM-9PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'crew', name: '', isCC: false, role: 'DOT/DTC', ta: '5PM-10PM', osco: '', hrs: 5, meal: 'B' },
      { type: 'section', name: 'MARKETING', hrs: 0 },
      { type: 'crew', name: '', isCC: false, role: 'GEL', ta: '10AM-3PM', osco: '', hrs: 0, meal: 'B' },
      { type: 'section', name: 'MAINTENANCE', hrs: 0 },
      { type: 'crew', name: '', isCC: false, role: 'MAINTENANCE/DELIVERY', ta: '5PM-11PM', osco: '', hrs: 0, meal: 'B' }
    ];

    var data = loadData();

    // Remove old default positions once from existing schedules, too.
    // Keep all other saved rows and allow users to add those roles again later.
    function removeOldPositionOnce(rows, migrationKey, role, originalTA) {
      try {
        if (CrewKV.getItem(migrationKey)) return rows;
        var matchesRole = function (row) {
          return row && row.type === 'crew' && String(row.role || '').trim().toUpperCase() === role;
        };
        var index = rows.findIndex(function (row) {
          return matchesRole(row) && String(row.ta || '').trim().toUpperCase() === originalTA;
        });
        if (index < 0) index = rows.findIndex(matchesRole);
        if (index >= 0) {
          var updated = rows.slice();
          updated.splice(index, 1);
          CrewKV.setItem(STORAGE_KEY, JSON.stringify(updated));
          rows = updated;
        }
        CrewKV.setItem(migrationKey, '1');
      } catch (e) {}
      return rows;
    }

    // One-time rename for saved schedules: LOBBY/BUSCUT 10AM-5PM becomes LOBBY/BUSOUT 10AM-4PM (rows edited by hand are left alone).
    function renameBuscutOnce(rows) {
      try {
        if (CrewKV.getItem(BUSOUT_KEY)) return rows;
        var updated = rows.map(function (row) {
          if (row && row.type === 'crew' && String(row.role || '').trim().toUpperCase() === 'LOBBY/BUSCUT' && String(row.ta || '').trim().toUpperCase() === '10AM-5PM') {
            return Object.assign({}, row, { role: 'LOBBY/BUSOUT', ta: '10AM-4PM' });
          }
          return row;
        });
        if (updated.some(function (row, i) { return row !== rows[i]; })) {
          CrewKV.setItem(STORAGE_KEY, JSON.stringify(updated));
          rows = updated;
        }
        CrewKV.setItem(BUSOUT_KEY, '1');
      } catch (e) {}
      return rows;
    }

    // One-time rename for saved schedules: the section "DT Projected Hours" becomes "DRIVE THRU".
    // One-time: the MARKETING role FOOTDEL is now GEL in saved schedules too
    function renameFootdelOnce(rows) {
      try {
        if (CrewKV.getItem(FOOTDEL_KEY)) return rows;
        var updated = rows.map(function (row) {
          if (row && row.type === 'crew' && String(row.role || '').trim().toUpperCase() === 'FOOTDEL') {
            return Object.assign({}, row, { role: 'GEL' });
          }
          return row;
        });
        if (updated.some(function (row, i) { return row !== rows[i]; })) {
          CrewKV.setItem(STORAGE_KEY, JSON.stringify(updated));
          rows = updated;
        }
        CrewKV.setItem(FOOTDEL_KEY, '1');
      } catch (e) {}
      return rows;
    }
    function renameDriveThruOnce(rows) {
      try {
        if (CrewKV.getItem(DRIVETHRU_KEY)) return rows;
        var updated = rows.map(function (row) {
          if (row && row.type === 'section' && String(row.name || '').trim().toUpperCase() === 'DT PROJECTED HOURS') {
            return Object.assign({}, row, { name: 'DRIVE THRU' });
          }
          return row;
        });
        if (updated.some(function (row, i) { return row !== rows[i]; })) {
          CrewKV.setItem(STORAGE_KEY, JSON.stringify(updated));
          rows = updated;
        }
        CrewKV.setItem(DRIVETHRU_KEY, '1');
      } catch (e) {}
      return rows;
    }

    function loadData() {
      var rows;
      try {
        var s = CrewKV.getItem(STORAGE_KEY);
        var p = s ? JSON.parse(s) : null;
        rows = Array.isArray(p) ? p : JSON.parse(JSON.stringify(defaultData));
      } catch (e) { rows = JSON.parse(JSON.stringify(defaultData)); }
      rows = renameBuscutOnce(rows);
      rows = renameDriveThruOnce(rows);
      rows = renameFootdelOnce(rows);
      rows = removeOldPositionOnce(rows, BAHI_REMOVAL_KEY, 'POS 1 BAHI', '6AM-2PM');
      return removeOldPositionOnce(rows, INITIATOR_REMOVAL_KEY, 'INITIATOR', '5PM-10PM');
    }

    function writeData() {
      try { CrewKV.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
    }

    function saveData() {
      writeData();
      if (activeScheduleDate) {
        dirtyDays[activeScheduleDate] = true;
        saveDayDraft();
        if (typeof updateSaveStateLabel === 'function') updateSaveStateLabel();
      }
    }

    function flushSaves() {
      writeData();
      writeHeader();
      CrewKV.flush();
    }

    /* ===== helpers ===== */
    /* ===== table helpers shared by every view =====
       rafThrottle: coalesces bursts (scroll, resize, typing) into one frame.
       debounce:     one render per pause while typing a search.
       rosterHaystack: the searchable text for a roster row, built once per row. */
    function rafThrottle(fn) {
      var frame = 0;
      return function () {
        if (frame) return;
        frame = requestAnimationFrame(function () { frame = 0; fn(); });
      };
    }
    function debounce(fn, wait) {
      var timer = 0;
      return function () {
        clearTimeout(timer);
        timer = setTimeout(fn, wait || 120);
      };
    }
    function rosterHaystack(row, role) {
      if (!row.__hay) row.__hay = (row[0] + ' ' + (row[1] || '') + ' ' + (row[2] || '') + ' ' + role).toLowerCase();
      return row.__hay;
    }

    function esc(v) {
      if (v === null || v === undefined) return '';
      return String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    /* ===== November crew directory, with requested updates ===== */
    // Names are read from the shared database (see the Firebase section below); nothing is built in.
    var directoryGroups = [
      { role: "CC", body: els.directoryCC, rows: [] },
      { role: "GEL", body: els.directoryGEL, rows: [] },
      { role: "CREW", body: els.directoryCrew, rows: [] }
    ];
    function directoryTotalCount() {
      return directoryGroups.reduce(function (n, group) { return n + group.rows.length; }, 0);
    }
    var ADDED_PEOPLE_KEY = 'crew-scheduler-directory-people-v1';
    function loadAddedPeople() {
      try {
        var list = JSON.parse(CrewKV.getItem(ADDED_PEOPLE_KEY) || '[]');
        return Array.isArray(list) ? list : [];
      } catch (e) { return []; }
    }
    function saveAddedPeople(list) {
      try { CrewKV.setItem(ADDED_PEOPLE_KEY, JSON.stringify(list)); } catch (e) {}
    }
    loadAddedPeople().forEach(function (p) {
      directoryGroups.forEach(function (g) {
        if (g.role !== p.group) return;
        var dup = g.rows.some(function (r) { return r[0] === p.nickname && r[2] === p.last; });
        if (!dup) g.rows.push([p.nickname, p.first || '', p.last]);
      });
    });
    var REMOVED_PEOPLE_KEY = 'crew-scheduler-directory-removed-v1';
    function loadRemovedPeople() {
      try {
        var list = JSON.parse(CrewKV.getItem(REMOVED_PEOPLE_KEY) || '[]');
        return Array.isArray(list) ? list : [];
      } catch (e) { return []; }
    }
    function saveRemovedPeople(list) {
      try { CrewKV.setItem(REMOVED_PEOPLE_KEY, JSON.stringify(list)); } catch (e) {}
    }
    (function dropRemovedPeople() {
      var removed = loadRemovedPeople();
      if (!removed.length) return;
      directoryGroups.forEach(function (g) {
        g.rows = g.rows.filter(function (r) { return removed.indexOf(g.role + '|' + r[0] + '|' + r[2]) === -1; });
      });
    })();
    var directoryReady = false;
    var refitColumns = rafThrottle(function () {
      fitDirectoryColumns();
      if (!els.trackingCard.classList.contains('hidden')) fitTrackingColumns();
    });
    window.addEventListener('resize', refitColumns);

    /* The three name columns use the same fixed widths as the TA of Crew table, so a
       name sits at the same x on both pages. Nothing is measured any more: the widths
       are a constant, which is what makes the two tables agree exactly and keeps the
       columns from ever growing. */
    var IDENTITY_COLS = [116, 155, 155];   // nickname / first name / last name (px)
    var directoryColKey = null;
    function fitDirectoryColumns() {
      var table = $('directoryTable');
      if (!table) return;
      var key = IDENTITY_COLS.join(',');
      if (key === directoryColKey) return;
      directoryColKey = key;
      var cg = table.querySelector('colgroup');
      if (!cg) { cg = document.createElement('colgroup'); table.insertBefore(cg, table.firstChild); }
      // Same logic as the TA of Crew table: the three columns are pinned at these widths
      // as their minimum, and the table fills the card, so the extra width is shared
      // between them instead of being left as white space on the right.
      cg.innerHTML = IDENTITY_COLS.map(function (w) { return '<col style="width:' + w + 'px">'; }).join('');
      table.style.minWidth = IDENTITY_COLS.reduce(function (a, b) { return a + b; }, 0) + 'px';
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitDirectoryColumns);

    /* Group banner alignment, shared by all three roster tables.
       The banner line lives inside a <th> that spans the table, so it inherits the
       table's width — which is the scrolled content width, not the visible one. TA of
       Crew already sized the line from its scroll viewport instead; these two use the
       exact same formula so the "N people" count lands on the same pixel in every view,
       however wide the table content is. */
    function fitGroupLinesFor(scopeSelector) {
      var card = document.querySelector(scopeSelector);
      if (!card) return;
      var sc = card.querySelector('.directory-scroll') || card.querySelector('.wrap');
      if (!sc || !sc.clientWidth) return;
      var width = Math.max(0, sc.clientWidth - 20) + 'px';
      card.querySelectorAll('.directory-group-line').forEach(function (el) {
        if (el.style.width !== width) el.style.width = width;
      });
    }
    var fitDirectoryGroupLines = rafThrottle(function () { fitGroupLinesFor('#directoryCard'); });
    var fitTrackingGroupLines = rafThrottle(function () { fitGroupLinesFor('#trackingCard'); });
    window.addEventListener('resize', function () { fitDirectoryGroupLines(); fitTrackingGroupLines(); });

    function renderDirectory() {
      fitDirectoryColumns();
      var q = els.directorySearch.value.trim().toLowerCase();
      var terms = q ? q.split(/\s+/) : [];
      var count = 0;
      directoryGroups.forEach(function (group) {
        var matches = group.rows.filter(function (row) {
          var hay = rosterHaystack(row, group.role);
          return terms.every(function (term) { return hay.indexOf(term) !== -1; });
        });
        count += matches.length;
        group.body.hidden = matches.length === 0;
        if (!matches.length) {
          group.body.innerHTML = '';
          return;
        }
        var label = matches.length + (matches.length === 1 ? ' person' : ' people');
        var html = '<tr class="directory-group"><th scope="rowgroup" colspan="3"><div class="directory-group-line flex items-center justify-between gap-3 px-2"><span>' +
          esc(group.role) + '</span><span class="directory-group-count whitespace-nowrap text-[11px] font-medium">' + label + '</span></div></th></tr>';
        matches.forEach(function (row) {
          var hasTA = availHas(availKey(row, group));
          var key = availKey(row, group);
          html += '<tr class="directory-person is-clickable" tabindex="0" aria-haspopup="dialog" data-key="' + esc(key) + '"><td class="directory-name-cell relative pr-8">' +
            '<span class="ta-dot' + (hasTA ? ' has' : '') + '" role="img" aria-label="' + (hasTA ? 'TA saved' : 'No TA saved') + '"></span>' +
            esc(row[0]) +
            '<button class="btn-person-del absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-ink-3 hover:bg-red-50 hover:text-danger" type="button" data-key="' + esc(key) + '" aria-label="Delete ' + esc(row[0] + ' ' + row[2]) + ' from the directory" title="Delete person"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>' +
            '</td><td>' +
            (row[1] ? esc(row[1]) : '<span class="directory-muted text-ink-3" title="First name not listed in the source PDF">—</span>') +
            '</td><td>' + esc(row[2]) + '</td></tr>';
        });
        group.body.innerHTML = html;
      });
      els.directoryEmpty.hidden = count !== 0;
      var directoryTotal = directoryTotalCount();
      els.directoryCount.textContent = q ? count + ' of ' + directoryTotal + ' names' : directoryTotal + ' names';
      fitDirectoryGroupLines();
    }

    /* ===== Tracking (live roster, live duty count) =====
       Crew identities and role groups come from the same in-memory roster the
       Crew Directory and TA of Crew render (directoryGroups, filled by fbApply
       from the database listener), so adds, edits and removals show up here at
       once. Duty Count is derived from each person's last rest day (its own database
       branch, see rest-days.js) and RO is the earliest live Request Off date; clicking
       a row sets the last rest day. Nothing here reads or writes the schedule or the
       availability records. */
    var TRACKING_COLS = 3;   // nickname / duty count / RO
    var trackingReady = false;
    /* Earliest Request Off for a roster row, read from the same live branch the
       schedule uses (crew-scheduler-request-off-v1, via window.CrewRequestOff).
       Read only: nothing is written to the database from this view. */
    /* Duty count = consecutive duty days from completed daily schedules (or manual rest-day branch).
       0 means "no rest day / duty streak recorded yet". */
    function trackingStatusFor(personKey) {
      if (window.CrewScheduleStore) return window.CrewScheduleStore.trackingStatus(personKey);
      var rest = window.CrewRestDay ? window.CrewRestDay.lastRest(personKey) : '';
      var duties = window.CrewRestDay ? window.CrewRestDay.dutyCount(personKey) : 0;
      return { source: 'manual', dutyCount: duties, lastRest: rest, asOf: '' };
    }
    function trackingDutyCount(personKey) {
      return trackingStatusFor(personKey).dutyCount;
    }
    function dutiesTitle(personKey, duties) {
      var st = trackingStatusFor(personKey);
      if (!st.lastRest) return 'No last rest day recorded. Click to set one.';
      if (!duties) return 'Last rest ' + shortDate(st.lastRest) + ' · 0 duty days since. Click to change.';
      return 'Last rest ' + shortDate(st.lastRest) + ' · ' + duties + ' duty day' + (duties === 1 ? '' : 's') + ' since. Click to change.';
    }

    function trackingEarliestRO(row, role) {
      var api = window.CrewRequestOff;
      if (!api || typeof api.earliestDate !== 'function') return '';
      return api.earliestDate([role + '|' + row[0] + '|' + row[2]]) || '';
    }
    function shortDate(key) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
      if (!m) return String(key || '');
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return m[2] + '/' + m[3] + '/' + m[1];
    }
    function roDateTitle(key) {
      return 'Earliest Request Off: ' + shortDate(key);
    }
    function renderTracking() {
      if (!els.trackingGroups.length || !els.trackingGroups[0].body) return;
      var q = els.trackingSearch.value.trim().toLowerCase();
      var terms = q ? q.split(/\s+/) : [];
      var count = 0, seen = 0;
      els.trackingGroups.forEach(function (slot) {
        // Rows and role groups come straight from the live roster the directory renders.
        var group = directoryGroups.filter(function (g) { return g.role === slot.role; })[0] || { role: slot.role, rows: [] };
        var matches = group.rows.filter(function (row) {
          var hay = rosterHaystack(row, slot.role);
          return terms.every(function (term) { return hay.indexOf(term) !== -1; });
        });
        count += matches.length;
        slot.body.hidden = matches.length === 0;
        if (!matches.length) { slot.body.innerHTML = ''; return; }
        var label = matches.length + (matches.length === 1 ? ' person' : ' people');
        var html = '<tr class="directory-group"><th scope="rowgroup" colspan="' + TRACKING_COLS + '"><div class="directory-group-line flex items-center justify-between gap-3 px-2"><span>' +
          esc(slot.role) + '</span><span class="directory-group-count whitespace-nowrap text-[11px] font-medium">' + label + '</span></div></th></tr>';
        matches.forEach(function (row) {
          var pkey = slot.role + '|' + row[0] + '|' + row[2];
          var st = trackingStatusFor(pkey);
          var duties = st.dutyCount;
          seen++;
          var roDate = trackingEarliestRO(row, slot.role);
          html += '<tr tabindex="0" role="button" aria-haspopup="dialog" class="directory-person tracking-clickable' + (duties >= 7 ? ' tracking-over7' : '') + '" data-key="' + esc(pkey) + '" title="Click to set the last rest day">' +
            '<td class="directory-name-cell relative" title="' + esc(row[0] + ' ' + row[2]) + '">' +
              '<span class="ta-dot has" role="img" aria-label="Tracking active"></span>' + esc(row[0]) + '</td>' +
            '<td class="tracking-num" title="' + esc(dutiesTitle(pkey, duties)) + '">' + (st.lastRest ? duties : '<span class="directory-muted text-ink-3">Not Set</span>') + '</td>' +
            '<td class="tracking-ro tracking-person-cell-ro" data-ro-manage="1" tabindex="0" role="button" aria-haspopup="dialog" title="Click to set or remove Request Off dates">' + (roDate
              ? '<span class="tracking-ro-date" title="' + esc(roDateTitle(roDate)) + '">' + esc(shortDate(roDate)) + '</span>'
              : '<span class="directory-muted text-ink-3" title="Click to add a Request Off date">— Set RO</span>') + '</td>' +
          '</tr>';
        });
        slot.body.innerHTML = html;
      });
      els.trackingEmpty.hidden = count !== 0;
      var total = directoryTotalCount();
      els.trackingCount.textContent = q ? count + ' of ' + total + ' names' : total + ' names';
      fitTrackingColumns();
      fitTrackingGroupLines();
    }

    /* ===== Last rest day (Tracking) =====
       Clicking a Tracking row opens this dialog. The date the user saves is the crew
       member's LAST REST DAY; it is written to its own database branch
       (crew-scheduler-rest-day-v1) so it survives reloads and can be read by any
       screen. Duty count is never stored: it is derived from that date, so nothing
       goes stale when the rest day moves. */
    var restKey = null;          // person key being edited
    var restTrigger = null;      // row to focus again on close

    function restPersonLabel() {
      var parts = String(restKey || '').split('|');
      return (parts[1] || '') + (parts[2] ? ' ' + parts[2] : '');
    }

    /* The dialog's live preview: the same arithmetic the table uses. */
    function updateRestPreview() {
      var value = $('restDate').value;
      var today = window.CrewRestDay ? window.CrewRestDay.todayKey() : '';
      var duty = 0, note = '';
      if (value) {
        var diff = window.CrewRestDay ? window.CrewRestDay.daysBetween(value, today) : 0;
        if (diff <= 0) {
          duty = 0;
          note = diff < 0
            ? 'That date is in the future — the count starts on the day after the rest day.'
            : 'Rest day is today — the count starts tomorrow (0 duty days so far).';
        } else {
          duty = diff;
          note = 'Counting duty days after ' + shortDate(value) + ' through ' + shortDate(today) + '.';
        }
      } else {
        note = 'Pick the last day this person was off duty.';
      }
      $('restDuty').textContent = value ? (duty + ' duty day' + (duty === 1 ? '' : 's')) : 'Not Set';
      $('restDutyNote').textContent = note;
      // The 7-day rule: warn, never block — the same warning-only behaviour the
      // schedule uses for every other limit.
      var warn = duty >= 7;
      $('restWarn').hidden = !warn;
      $('restWarnText').textContent = warn
        ? (duty === 7 ? 'This is a 7th consecutive duty day. Give this crew member a rest day.'
                      : duty + ' consecutive duty days. Give this crew member a rest day.')
        : '';
      $('restHint').textContent = value ? ('Saved as ' + value + '.') : '';
      return duty;
    }

    /* Open the Last rest day dialog; unrecorded crew start with a blank date instead of today. */
    function openRestDay(key, trigger) {
      if (!key) return;
      restKey = key;
      restTrigger = trigger || null;
      var recorded = window.CrewRestDay ? window.CrewRestDay.lastRest(key) : '';
      $('restFor').textContent = restPersonLabel();
      var today = window.CrewRestDay ? window.CrewRestDay.todayKey() : '';
      var field = $('restDate');
      field.max = today;                    // a rest day cannot be in the future
      field.min = '';                       // any past date is fine
      field.value = recorded || '';
      UI.refreshDate(field);                // keep the custom calendar/label in step
      $('btnRestClear').hidden = !recorded;
      updateRestPreview();
      if (window.CrewScheduleStore && typeof window.CrewScheduleStore.latestRangeRestFor === 'function') {
        var rangeRest = window.CrewScheduleStore.latestRangeRestFor(key);
        if (rangeRest && rangeRest !== recorded) {
          $('restHint').textContent = (recorded ? 'Saved as ' + recorded + '. ' : '') +
            'Active range has an unplotted completed day on ' + shortDate(rangeRest) + ' (click Update RD and Reset to apply).';
        }
      }
      els.restOverlay = els.restOverlay || $('restOverlay');
      els.restOverlay.classList.add('open');
      fitOverlayToVisibleViewport(els.restOverlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!els.restOverlay.classList.contains('open')) return;
        var f = $('restDate');
        (f.__uiBtn && f.__uiBtn.isConnected ? f.__uiBtn : f).focus();
      });
    }

    function closeRestDay(restoreFocus) {
      var overlay = $('restOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      overlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var trigger = restTrigger;
      restKey = null;
      restTrigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus();
    }

    function saveRestDay() {
      if (!restKey) return;
      var value = $('restDate').value;
      if (!value) { var rf = $('restDate'); (rf.__uiBtn || rf).focus(); return; }
      var key = restKey;
      var label = restPersonLabel();
      var record = window.CrewRestDay;
      if (!record) { UI.toast('Rest day data is unavailable. Check the internet connection.'); return; }
      $('btnRestSave').disabled = true;
      record.save(key, value).then(function () {
        $('btnRestSave').disabled = false;
        closeRestDay(true);
        renderTracking();
        UI.toast('Last rest day saved for ' + label + '.');
      }).catch(function (err) {
        $('btnRestSave').disabled = false;
        console.error(err);
        UI.toast(err && err.message === 'A rest day cannot be in the future'
          ? 'Pick today or an earlier date.'
          : 'Not saved. Check the internet connection and save again.');
      });
    }

    function clearRestDay() {
      if (!restKey) return;
      var key = restKey;
      var label = restPersonLabel();
      var record = window.CrewRestDay;
      if (!record) return;
      record.save(key, '').then(function () {
        closeRestDay(true);
        renderTracking();
        UI.toast('Last rest day cleared for ' + label + '.');
      }).catch(function (err) {
        console.error(err);
        UI.toast('Not saved. Check the internet connection and try again.');
      });
    }

    /* Tracking columns are fitted the same way as the directory: measure the widest
       entry once with a canvas and write fixed pixel <col> widths. Measuring live DOM
       cells (scrollWidth) fed the table's own minWidth back into the next measurement,
       so every resize made the columns a little wider — that feedback loop is gone. */
    // group / duty count / ro — floors that keep their headings whole; RO / Absence is the
    // widest label, so it gets a wider floor. The identity columns are fixed above.
    var TRACKING_MIN = [96, 104];   // duty count / earliest-RO date floors
    /* Tracking shows the nickname only (no first/last name), but that column keeps the
       same 116px floor the Directory and TA of Crew use, so a name still starts at the
       same x as on every other page. */
    var TRACKING_IDENTITY = [IDENTITY_COLS[0]];
    var trackingColKey = null;
    function fitTrackingColumns() {
      var table = $('trackingTable');
      if (!table) return;
      // The identity columns are the TA of Crew widths; the three functional columns keep
      // a floor so their headings never truncate, and share whatever is left of the card.
      var key = TRACKING_IDENTITY.join(',') + '|' + TRACKING_MIN.join(',');
      if (key === trackingColKey) return;
      trackingColKey = key;
      var cg = table.querySelector('colgroup');
      if (!cg) { cg = document.createElement('colgroup'); table.insertBefore(cg, table.firstChild); }
      // Same logic as the TA of Crew table: the six columns are pinned at these widths as
      // their minimum, and the table fills the card, so the extra width is shared between
      // them instead of being left as white space on the right.
      cg.innerHTML = TRACKING_IDENTITY.concat(TRACKING_MIN).map(function (w) { return '<col style="width:' + w + 'px">'; }).join('');
      table.style.minWidth = TRACKING_IDENTITY.concat(TRACKING_MIN).reduce(function (a, b) { return a + b; }, 0) + 'px';
      table.style.width = '100%';
      table.style.maxWidth = 'none';
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTrackingColumns);

    var scheduleSubView = 'grid';
    function setScheduleSubView(sub) {
      scheduleSubView = sub === 'targets' ? 'targets' : 'grid';
      var isTargets = scheduleSubView === 'targets';
      var gridPane = $('scheduleGridPane');
      var targetsPane = $('scheduleTargetsPane');
      var tabGrid = $('tabScheduleGrid');
      var tabTargets = $('tabScheduleTargets');
      if (gridPane) gridPane.hidden = isTargets;
      if (targetsPane) targetsPane.hidden = !isTargets;
      if (tabGrid) {
        tabGrid.classList.toggle('is-active', !isTargets);
        tabGrid.setAttribute('aria-selected', isTargets ? 'false' : 'true');
      }
      if (tabTargets) {
        tabTargets.classList.toggle('is-active', isTargets);
        tabTargets.setAttribute('aria-selected', isTargets ? 'true' : 'false');
      }
      if (els.navSchedule) {
        var onSchedule = !els.card.classList.contains('hidden') && !isTargets;
        els.navSchedule.classList.toggle('active', onSchedule);
        if (onSchedule) els.navSchedule.setAttribute('aria-current', 'page');
        else els.navSchedule.removeAttribute('aria-current');
      }
      if (els.navScheduleTargets) {
        var onTargets = !els.card.classList.contains('hidden') && isTargets;
        els.navScheduleTargets.classList.toggle('active', onTargets);
        if (onTargets) els.navScheduleTargets.setAttribute('aria-current', 'page');
        else els.navScheduleTargets.removeAttribute('aria-current');
      }
      if (isTargets && typeof updateScheduleTargetsUI === 'function') updateScheduleTargetsUI();
    }

    function showView(view) {
      var directory = view === 'directory';
      var scheduler = view === 'scheduler';
      var tracking = view === 'tracking';
      var events = view === 'events';
      var targets = view === 'targets';
      els.card.classList.toggle('hidden', directory || scheduler || tracking || events);
      els.directoryCard.classList.toggle('hidden', !directory);
      els.schedulerCard.classList.toggle('hidden', !scheduler);
      els.trackingCard.classList.toggle('hidden', !tracking);
      if (els.eventsCard) els.eventsCard.classList.toggle('hidden', !events);
      els.scheduleSearchLabel.classList.toggle('hidden', directory || scheduler || tracking || events);
      els.navSchedule.classList.toggle('active', view === 'schedule');
      if (els.navScheduleTargets) els.navScheduleTargets.classList.toggle('active', targets);
      els.navDirectory.classList.toggle('active', directory);
      els.navScheduler.classList.toggle('active', scheduler);
      els.navTracking.classList.toggle('active', tracking);
      if (els.navEvents) els.navEvents.classList.toggle('active', events);
      els.navSchedule.removeAttribute('aria-current');
      if (els.navScheduleTargets) els.navScheduleTargets.removeAttribute('aria-current');
      els.navDirectory.removeAttribute('aria-current');
      els.navScheduler.removeAttribute('aria-current');
      els.navTracking.removeAttribute('aria-current');
      if (els.navEvents) els.navEvents.removeAttribute('aria-current');
      if (events) {
        if (els.navEvents) els.navEvents.setAttribute('aria-current', 'page');
        els.pageTitle.textContent = 'Events Calendar';
        els.pageSubtitle.hidden = true;
        renderEventsView();
      } else if (tracking) {
        els.navTracking.setAttribute('aria-current', 'page');
        els.pageTitle.textContent = 'Tracking';
        els.pageSubtitle.hidden = true;
        renderTracking();
        trackingReady = true;
      } else if (directory) {
        els.navDirectory.setAttribute('aria-current', 'page');
        els.pageTitle.textContent = 'Crew Directory';
        els.pageSubtitle.hidden = true;
        if (!directoryReady) { renderDirectory(); directoryReady = true; }
      } else if (scheduler) {
        els.navScheduler.setAttribute('aria-current', 'page');
        els.pageTitle.textContent = 'TA of Crew';
        els.pageSubtitle.hidden = true;
      } else {
        setScheduleSubView(targets ? 'targets' : 'grid');
        els.pageTitle.textContent = targets ? 'Daily Schedule · Targets & GC' : 'Daily Crew Schedule';
        if (typeof renderScheduleRangeBar === 'function') renderScheduleRangeBar(true);
      }
      closeSidebar();
    }

    /* ===== render (single innerHTML write per pass) ===== */
    function metaRowsHtml() {
      var h = headerData;
      return '' +
        '<tr class="row-info">' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">DATE:</td>' +
          '<td class="cell meta-input-wrap border border-line bg-white align-middle leading-[1.35] p-0 text-left"><input type="date" class="meta-input ui-date block min-h-[26px] w-full border-0 bg-transparent px-1 py-0.5 text-left font-semibold" aria-label="Schedule date" data-hk="date" data-range-date="1" value="' + esc(h.date) + '" /></td>' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">DAY:</td>' +
          '<td colspan="3" class="cell meta-day border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] pl-1 text-left font-bold">' + esc(getDayName(h.date)) + '</td>' +
        '</tr>' +
        '<tr class="row-info">' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">MIC OPEN</td>' +
          '<td class="cell meta-input-wrap border border-line bg-white align-middle leading-[1.35] p-0 text-left"><input type="text" class="meta-input val block min-h-[26px] w-full border-0 bg-transparent px-1 py-0.5 text-left font-semibold" aria-label="MIC open" data-hk="micOpen" placeholder="—" spellcheck="false" value="' + esc(h.micOpen) + '" /></td>' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">MIC CLOSE</td>' +
          '<td colspan="3" class="cell meta-input-wrap border border-line bg-white align-middle leading-[1.35] p-0 text-left"><input type="text" class="meta-input val block min-h-[26px] w-full border-0 bg-transparent px-1 py-0.5 text-left font-semibold" aria-label="MIC close" data-hk="micClose" placeholder="—" spellcheck="false" value="' + esc(h.micClose) + '" /></td>' +
        '</tr>' +
        '<tr class="row-info">' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">CM OPEN</td>' +
          '<td class="cell meta-input-wrap border border-line bg-white align-middle leading-[1.35] p-0 text-left"><input type="text" class="meta-input val block min-h-[26px] w-full border-0 bg-transparent px-1 py-0.5 text-left font-semibold" aria-label="CM open" data-hk="cmOpen" placeholder="—" spellcheck="false" value="' + esc(h.cmOpen) + '" /></td>' +
          '<td class="cell meta-label border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] whitespace-nowrap text-[11px] font-medium text-ink-3 text-left">CM CLOSE</td>' +
          '<td colspan="3" class="cell meta-input-wrap border border-line bg-white align-middle leading-[1.35] p-0 text-left"><input type="text" class="meta-input val block min-h-[26px] w-full border-0 bg-transparent px-1 py-0.5 text-left font-semibold" aria-label="CM close" data-hk="cmClose" placeholder="—" spellcheck="false" value="' + esc(h.cmClose) + '" /></td>' +
        '</tr>';
    }

    var SIX_DOT_SVG = '<svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true" focusable="false"><circle cx="2" cy="2" r="1.3" fill="currentColor"/><circle cx="6" cy="2" r="1.3" fill="currentColor"/><circle cx="2" cy="6" r="1.3" fill="currentColor"/><circle cx="6" cy="6" r="1.3" fill="currentColor"/><circle cx="2" cy="10" r="1.3" fill="currentColor"/><circle cx="6" cy="10" r="1.3" fill="currentColor"/></svg>';
    var TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';

    /* Crew name rule: a person's "Can duty in" choices decide the schedule sections they may be plotted in. */
    // Each choice opens these schedule sections. LOBBY is open to everyone.
    var DUTY_ROUTES = {
      PRODUCTION: ['PRODUCTION'],
      SERVICE: ['SERVICE', 'DT'],
      MARKETING: ['MARKETING'],
      MAINTENANCE: ['MAINTENANCE']
    };
    function sectionDisplayName(sectionArg) {
      if (sectionArg && typeof sectionArg === 'object') return String(sectionArg.name || '');
      return String(sectionArg || '');
    }
    function sectionRuleKey(sectionArg) {
      if (sectionArg && typeof sectionArg === 'object') {
        return sectionArg.sectionType
          ? String(sectionArg.sectionType).trim().toUpperCase()
          : String(sectionArg.name || '').trim().toUpperCase();
      }
      return String(sectionArg || '').trim().toUpperCase();
    }
    function dutySectionKey(sectionName) {
      var n = sectionRuleKey(sectionName);
      if (n === 'DRIVE THRU' || /^DT\b/.test(n)) return 'DT'; // DRIVE THRU is the DT route, the same service as SERVICE
      return n;
    }
    function isAllSection(sectionName) {
      return sectionRuleKey(sectionName) === 'ALL';
    }
    function isLobby(sectionName) {
      return sectionRuleKey(sectionName).indexOf('LOBBY') !== -1;
    }
    function personAllowedIn(key, sectionName) {
      if (isAllSection(sectionName)) return true;
      // CC crew cannot be plotted in LOBBY. GEL and CREW are not restricted by group.
      if (isLobby(sectionName)) return key.split('|')[0] !== 'CC';
      var entry = normalizeEntry(availability[key]);
      if (!entry.sections.length) return true; // no "Can duty in" chosen: not restricted
      var want = dutySectionKey(sectionName);
      return entry.sections.some(function (sec) {
        return (DUTY_ROUTES[sec] || []).indexOf(want) !== -1;
      });
    }
    function dutyText(key) {
      return normalizeEntry(availability[key]).sections.join(', ');
    }
    // Suggestions for a section: people with TA whose "Can duty in" choices allow it. LOBBY lists everyone with TA except CC.
    // People with no "Can duty in" choice are not suggested (except in LOBBY).
    // Rows (other than `except`) where this person is already plotted.
    function plottedRows(key, except) {
      var out = [];
      data.forEach(function (r, j) { if (j !== except && r.type === 'crew' && r.person === key) out.push(j); });
      return out;
    }
    // Empties a crew row (keeps its role, TA and hours).
    function clearCrewRow(r) {
      r.name = ''; r.isCC = false; delete r.person;
      if (r.osco === 'CC' || r.osco === 'CRE') r.osco = ''; // clear an auto-set code
    }
    /* ===== Request Off (manager logbook entries on crew-scheduler-request-off-v1) ===== */
    function roTodayKey() {
      if (window.CrewRequestOff && typeof window.CrewRequestOff.todayKey === 'function') {
        return window.CrewRequestOff.todayKey();
      }
      var d = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    function requestOffOnDate(key, dateOverride) {
      var api = window.CrewRequestOff;
      var date = String(dateOverride !== undefined ? dateOverride : (headerData.date || '')).trim();
      if (!api || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      return api.has(key, date);
    }
    // Directory rows for the panel, de-duplicated by nickname and ordered by group.
    function requestOffPeople(dateOverride) {
      var seen = {};
      var out = [];
      directoryGroups.forEach(function (g) {
        g.rows.forEach(function (r) {
          var key = availKey(r, g);
          if (!requestOffOnDate(key, dateOverride)) return;
          if (seen[r[0]]) return;
          seen[r[0]] = true;
          out.push({ key: key, nick: r[0], first: r[1] || '', last: r[2] || '', group: g.role });
        });
      });
      return out;
    }
    // Header indicator: a count badge on the Request Off button (hidden when no one is out).
    function renderRequestOffIndicator() {
      var btn = document.getElementById('btnRequestOff');
      var badge = document.getElementById('roBadge');
      if (!btn || !badge) return;
      var people = hasScheduleDate() ? requestOffPeople() : [];
      var n = people.length;
      badge.textContent = n > 9 ? '9+' : String(n);
      badge.hidden = n === 0;
      btn.classList.toggle('has-ro', n > 0);
      btn.setAttribute('aria-label', n > 0
        ? 'Not available at this time: ' + n + (n === 1 ? ' crew member has' : ' crew members have') + ' a Request Off on this date'
        : 'Not available at this time: no requests for this date');
      btn.title = n > 0 ? n + ' not available at this time' : 'Logbook Request Off';
      if (roCrew.open) roCrewDraw();
      if (roPerson.open) roPersonDraw();
    }
    /* ===== Request Off crew dialog (manager logbook add/remove) ===== */
    var roCrew = { open: false };
    function roDateText(dateOverride) {
      var v = String(dateOverride !== undefined ? dateOverride : (headerData.date || '')).trim();
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
      if (!m) return 'no date selected';
      return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    }
    function populateRoCrewSelect() {
      var sel = $('roManageCrew');
      if (!sel) return;
      var prev = sel.value;
      var html = '<option value="">Select crew member...</option>';
      directoryGroups.forEach(function (g) {
        if (!g.rows.length) return;
        html += '<optgroup label="' + esc(g.role) + '">';
        g.rows.forEach(function (r) {
          var key = availKey(r, g);
          var label = r[0] + (r[2] ? ' ' + r[2] : '');
          html += '<option value="' + esc(key) + '">' + esc(label) + '</option>';
        });
        html += '</optgroup>';
      });
      sel.innerHTML = html;
      if (prev) sel.value = prev;
    }
    function setRoManageError(msg) {
      var err = $('roManageErr');
      if (!err) return;
      err.textContent = msg || '';
      err.hidden = !msg;
    }
    function roCrewDraw() {
      var list = document.getElementById('roCrewList');
      if (!list) return;
      populateRoCrewSelect();
      var dateInp = $('roManageDate');
      var targetDate = dateInp ? String(dateInp.value || '').trim() : String(headerData.date || '').trim();
      var validDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate);
      document.getElementById('roCrewSub').textContent = validDate
        ? ('RO on ' + roDateText(targetDate))
        : 'Pick a date to log or view Request Off';
      var people = validDate ? requestOffPeople(targetDate) : [];
      list.innerHTML = '';
      if (!people.length) {
        var empty = document.createElement('div');
        empty.className = 'ro-empty';
        var strong = document.createElement('strong');
        strong.textContent = validDate ? 'No Request Off logged' : 'Pick a Request Off date';
        empty.appendChild(strong);
        var note = document.createElement('span');
        note.textContent = validDate
          ? 'Select a crew member above and click Add RO to record from the logbook.'
          : 'Choose an RO date above to view or add crew Request Off entries.';
        empty.appendChild(note);
        list.appendChild(empty);
        return;
      }
      people.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'ro-item';
        row.dataset.roKey = p.key;
        var dot = document.createElement('span');
        dot.className = 'ro-dot';
        dot.setAttribute('aria-hidden', 'true');
        row.appendChild(dot);
        var name = document.createElement('span');
        name.className = 'ro-name';
        name.textContent = p.nick + (p.last ? ' ' + p.last : '');
        row.appendChild(name);
        var grp = document.createElement('span');
        grp.className = 'ro-group';
        grp.textContent = p.group;
        row.appendChild(grp);
        var rem = document.createElement('button');
        rem.type = 'button';
        rem.className = 'ro-remove-btn';
        rem.dataset.roRemove = p.key;
        rem.dataset.roDate = targetDate;
        rem.textContent = 'Remove';
        rem.setAttribute('aria-label', 'Remove Request Off for ' + (p.nick + (p.last ? ' ' + p.last : '')));
        row.appendChild(rem);
        list.appendChild(row);
      });
    }
    function openRoCrew() {
      var ov = document.getElementById('roCrewOverlay');
      if (!ov) return;
      roCrew.open = true;
      setRoManageError('');
      var today = roTodayKey();
      var dateInp = $('roManageDate');
      if (dateInp) {
        dateInp.min = today;
        var activeD = String(headerData.date || '').trim();
        dateInp.value = (/^\d{4}-\d{2}-\d{2}$/.test(activeD) && activeD >= today) ? activeD : today;
        UI.refreshDate(dateInp);
      }
      roCrewDraw();
      ov.classList.add('open');
      fitOverlayToVisibleViewport(ov);
      var roList = document.getElementById('roCrewList');
      if (roList) roList.scrollTop = 0;
      document.getElementById('btnRequestOff').setAttribute('aria-expanded', 'true');
      requestAnimationFrame(function () { document.getElementById('btnRoCrewClose').focus(); });
    }
    function closeRoCrew(restoreFocus) {
      var ov = document.getElementById('roCrewOverlay');
      if (!ov) return;
      roCrew.open = false;
      ov.classList.remove('open');
      document.getElementById('btnRequestOff').setAttribute('aria-expanded', 'false');
      if (restoreFocus) document.getElementById('btnRequestOff').focus();
    }

    /* ===== Per-Person Logbook Request Off dialog (opened from Tracking) ===== */
    var roPerson = { open: false, key: '', trigger: null };
    function roPersonLabelFor(key) {
      var parts = String(key || '').split('|');
      return (parts[1] || '') + (parts[2] ? ' ' + parts[2] : '') + (parts[0] ? ' · ' + parts[0] : '');
    }
    function setRoPersonError(msg) {
      var err = $('roPersonError');
      if (!err) return;
      err.textContent = msg || '';
      err.hidden = !msg;
    }
    function roPersonDraw() {
      var list = $('roPersonDatesList');
      if (!list || !roPerson.key) return;
      $('roPersonSub').textContent = roPersonLabelFor(roPerson.key);
      var api = window.CrewRequestOff;
      var dates = (api && typeof api.datesFor === 'function') ? api.datesFor([roPerson.key]) : [];
      list.innerHTML = '';
      if (!dates.length) {
        var empty = document.createElement('div');
        empty.className = 'ro-empty';
        var st = document.createElement('strong');
        st.textContent = 'No upcoming Request Off';
        empty.appendChild(st);
        var nt = document.createElement('span');
        nt.textContent = 'Pick a date above to log an RO from the physical logbook.';
        empty.appendChild(nt);
        list.appendChild(empty);
        return;
      }
      dates.forEach(function (dk) {
        var item = document.createElement('div');
        item.className = 'ro-date-item';
        var main = document.createElement('div');
        main.className = 'ro-date-main';
        var dot = document.createElement('span');
        dot.className = 'ro-date-dot';
        dot.setAttribute('aria-hidden', 'true');
        main.appendChild(dot);
        var txtWrap = document.createElement('div');
        var t1 = document.createElement('div');
        t1.className = 'ro-date-text';
        t1.textContent = shortDate(dk);
        var t2 = document.createElement('div');
        t2.className = 'ro-date-sub';
        t2.textContent = roDateText(dk);
        txtWrap.appendChild(t1);
        txtWrap.appendChild(t2);
        main.appendChild(txtWrap);
        item.appendChild(main);
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'ro-remove-btn';
        del.dataset.roPersonDel = dk;
        del.textContent = 'Remove';
        del.setAttribute('aria-label', 'Remove Request Off on ' + shortDate(dk));
        item.appendChild(del);
        list.appendChild(item);
      });
    }
    function openRoPerson(key, trigger) {
      var ov = $('roPersonOverlay');
      if (!ov || !key) return;
      roPerson.open = true;
      roPerson.key = key;
      roPerson.trigger = trigger || null;
      setRoPersonError('');
      var today = roTodayKey();
      var dateInp = $('roPersonDate');
      if (dateInp) {
        dateInp.min = today;
        var activeD = String(headerData.date || '').trim();
        dateInp.value = (/^\d{4}-\d{2}-\d{2}$/.test(activeD) && activeD >= today) ? activeD : today;
        UI.refreshDate(dateInp);
      }
      roPersonDraw();
      ov.classList.add('open');
      fitOverlayToVisibleViewport(ov);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!ov.classList.contains('open')) return;
        $('btnRoPersonClose').focus();
      });
    }
    function closeRoPerson(restoreFocus) {
      var ov = $('roPersonOverlay');
      if (!ov || !ov.classList.contains('open')) return;
      roPerson.open = false;
      ov.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var trigger = roPerson.trigger;
      roPerson.key = '';
      roPerson.trigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus();
    }

    /* ===== Manager Events Calendar & Daily Schedule Events Indicator ===== */
    var evUi = {
      viewYear: new Date().getFullYear(),
      viewMonth: new Date().getMonth() + 1, // 1-12
      selectedDate: '',
      filter: 'upcoming', // 'upcoming' | 'date' | 'all'
      dayOpen: false,
      modalOpen: false,
      editId: '',
      editPrevDate: '',
      returnFocusTo: null
    };
    var EV_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var EV_MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

    function scheduleEventsOnDate() {
      var api = window.ManagerCalendarEvents;
      var date = String(headerData.date || '').trim();
      if (!api || !date || !api.isIso(date)) return [];
      return api.listOn(date);
    }

    function renderScheduleEventsIndicator() {
      var btn = document.getElementById('btnScheduleEvents');
      var badge = document.getElementById('evBadge');
      if (!btn || !badge) return;
      var list = hasScheduleDate() ? scheduleEventsOnDate() : [];
      var n = list.length;
      badge.textContent = n > 9 ? '9+' : String(n);
      badge.hidden = n === 0;
      btn.classList.toggle('has-events', n > 0);
      btn.setAttribute('aria-label', n > 0
        ? 'Store events on this date: ' + n + (n === 1 ? ' event planned' : ' events planned')
        : 'Store events on this date: none');
      btn.title = n > 0
        ? n + (n === 1 ? ' store event on this date' : ' store events on this date')
        : 'Store events on this date';
      if (evUi.dayOpen) dayEventsDraw();
    }

    function dayEventsDraw() {
      var list = document.getElementById('dayEventsList');
      var sub = document.getElementById('dayEventsSub');
      if (!list || !sub) return;
      var api = window.ManagerCalendarEvents;
      var date = String(headerData.date || '').trim();
      var valid = !!(api && date && api.isIso(date));
      sub.textContent = valid ? ('Events & Staffing Plan — ' + api.formatLong(date)) : 'Set a schedule date to view or add events';
      var items = valid ? api.listOn(date) : [];
      if (!items.length) {
        list.innerHTML = '<div class="ro-empty"><strong>No events on this date</strong><span>' +
          (valid ? 'Click Add Event below to log an upcoming promo, rush, or staffing adjustment for this date.' : 'Pick a date on the schedule first.') +
          '</span></div>';
        return;
      }
      list.innerHTML = items.map(function (ev) {
        return '<div class="ev-card is-upcoming">' +
          '<div class="ev-card-main">' +
            '<div class="ev-card-top"><span class="ev-card-title">' + esc(ev.title) + '</span></div>' +
            (ev.plan ? '<span class="ev-card-plan">' + esc(ev.plan) + '</span>' : '') +
            (ev.notes ? '<p class="ev-card-notes">' + esc(ev.notes) + '</p>' : '') +
          '</div>' +
          '<div class="ev-card-actions">' +
            '<button type="button" class="ev-act-btn" data-ev-edit="' + esc(ev.id) + '" data-ev-date="' + esc(ev.date) + '" aria-label="Edit event" title="Edit event"><i data-lucide="pencil"></i></button>' +
            '<button type="button" class="ev-act-btn is-del" data-ev-del="' + esc(ev.id) + '" data-ev-date="' + esc(ev.date) + '" aria-label="Delete event" title="Delete event"><i data-lucide="trash-2"></i></button>' +
          '</div>' +
        '</div>';
      }).join('');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(list);
    }

    function openDayEvents() {
      var ov = document.getElementById('dayEventsOverlay');
      if (!ov) return;
      evUi.dayOpen = true;
      dayEventsDraw();
      ov.classList.add('open');
      fitOverlayToVisibleViewport(ov);
      var btn = document.getElementById('btnScheduleEvents');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(function () {
        var c = document.getElementById('btnDayEventsClose');
        if (c) c.focus();
      });
    }

    function closeDayEvents(restoreFocus) {
      var ov = document.getElementById('dayEventsOverlay');
      if (!ov) return;
      evUi.dayOpen = false;
      ov.classList.remove('open');
      var btn = document.getElementById('btnScheduleEvents');
      if (btn) {
        btn.setAttribute('aria-expanded', 'false');
        if (restoreFocus) btn.focus();
      }
    }

    function setEventModalError(msg) {
      var el = document.getElementById('eventError');
      if (!el) return;
      el.textContent = msg || '';
      el.hidden = !msg;
    }

    function openEventModal(opts) {
      opts = opts || {};
      var ov = document.getElementById('eventModalOverlay');
      if (!ov) return;
      var api = window.ManagerCalendarEvents;
      var today = api ? api.todayKey() : '';
      var ev = opts.event || null;
      evUi.editId = ev ? ev.id : '';
      evUi.editPrevDate = ev ? ev.date : '';
      evUi.returnFocusTo = opts.trigger || document.activeElement;
      document.getElementById('eventModalTitle').textContent = ev ? 'Edit Event' : 'Add Event';
      document.getElementById('eventModalSub').textContent = ev
        ? 'Update event details or adjust staffing plan'
        : 'Save a store event or staffing reminder to plan crew';
      var dateInp = document.getElementById('eventDate');
      var targetDate = ev ? ev.date : (opts.date && api && api.isIso(opts.date) ? opts.date : (evUi.selectedDate || today));
      dateInp.value = targetDate;
      dateInp.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('eventTitle').value = ev ? ev.title : '';
      document.getElementById('eventPlan').value = ev ? (ev.plan || '') : '';
      document.getElementById('eventNotes').value = ev ? (ev.notes || '') : '';
      setEventModalError('');
      evUi.modalOpen = true;
      ov.classList.add('open');
      fitOverlayToVisibleViewport(ov);
      requestAnimationFrame(function () {
        document.getElementById('eventTitle').focus();
      });
    }

    function closeEventModal(restoreFocus) {
      var ov = document.getElementById('eventModalOverlay');
      if (!ov) return;
      evUi.modalOpen = false;
      ov.classList.remove('open');
      setEventModalError('');
      var target = evUi.returnFocusTo;
      evUi.returnFocusTo = null;
      if (restoreFocus && target && target.isConnected) target.focus();
    }

    function deleteManagerEvent(dateKey, id, trigger) {
      var api = window.ManagerCalendarEvents;
      if (!api || !dateKey || !id) return;
      var items = api.listOn(dateKey);
      var found = null;
      for (var i = 0; i < items.length; i++) {
        if (items[i].id === id) { found = items[i]; break; }
      }
      if (!found) return;
      pendingEventDelete = { date: dateKey, id: id, title: found.title };
      deleteTrigger = trigger || document.activeElement;
      els.deleteTitle.textContent = 'Delete event?';
      els.deleteMessage.textContent = 'Delete "' + found.title + '" (' + api.formatLong(dateKey) + ')?';
      els.deleteNote.textContent = 'This event will be removed from the manager calendar.';
      els.deleteOverlay.classList.add('open');
      fitOverlayToVisibleViewport(els.deleteOverlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (els.deleteOverlay.classList.contains('open')) $('btnDeleteCancel').focus();
      });
    }

    function relativeDayBadge(dateKey, today) {
      var api = window.ManagerCalendarEvents;
      if (!api || !dateKey) return null;
      var diff = api.daysBetween(today, dateKey);
      if (diff === 0) return { label: 'Today', cls: 'is-today' };
      if (diff === 1) return { label: 'Tomorrow', cls: 'is-tomorrow' };
      if (diff > 1 && diff <= 14) return { label: 'In ' + diff + ' days', cls: 'is-soon' };
      if (diff > 14) return { label: 'Upcoming', cls: 'is-soon' };
      return { label: 'Past', cls: '' };
    }

    function renderEventsCalendar() {
      var grid = document.getElementById('evCalendarGrid');
      var lbl = document.getElementById('evMonthLabel');
      var selText = document.getElementById('evSelectedDateText');
      var selSub = document.getElementById('evSelectedDateSub');
      var api = window.ManagerCalendarEvents;
      if (!grid || !lbl || !api) return;

      var y = evUi.viewYear, m = evUi.viewMonth;
      lbl.textContent = EV_MONTHS[m - 1] + ' ' + y;
      var today = api.todayKey();
      var allMap = api.allDates();
      var firstDay = new Date(y, m - 1, 1).getDay();
      var totalDays = new Date(y, m, 0).getDate();
      function p2(n) { return (n < 10 ? '0' : '') + n; }

      var html = '';
      for (var b = 0; b < firstDay; b++) html += '<span class="ev-cal-pad" aria-hidden="true"></span>';
      for (var d = 1; d <= totalDays; d++) {
        var iso = y + '-' + p2(m) + '-' + p2(d);
        var count = allMap[iso] || 0;
        var isUpcoming = count > 0 && iso >= today;
        var isPastEv = count > 0 && iso < today;
        var isToday = iso === today;
        var isSel = iso === evUi.selectedDate;
        var cls = 'ev-cal-day';
        if (iso < today && !count) cls += ' is-past-day';
        if (isUpcoming) cls += ' has-upcoming';
        else if (isPastEv) cls += ' has-past';
        if (isToday) cls += ' is-today';
        if (isSel) cls += ' is-selected';
        var aria = api.formatLong(iso) + (count ? (' — ' + count + (count === 1 ? ' event' : ' events')) : '');
        html += '<button type="button" class="' + cls + '" data-ev-cal-date="' + iso + '" aria-label="' + esc(aria) + '"' +
          (isSel ? ' aria-current="date"' : '') + '>' +
          '<span class="ev-cal-num">' + d + '</span>' +
          (count > 1 ? '<span class="ev-cal-badge">' + count + '</span>' : (count === 1 ? '<span class="ev-cal-dot" aria-hidden="true"></span>' : '')) +
          '</button>';
      }
      grid.innerHTML = html;

      if (selText && selSub) {
        if (evUi.selectedDate && api.isIso(evUi.selectedDate)) {
          var selCount = api.countOn(evUi.selectedDate);
          selText.textContent = api.formatLong(evUi.selectedDate);
          selSub.textContent = selCount
            ? (selCount + (selCount === 1 ? ' event scheduled' : ' events scheduled'))
            : 'No events on this date yet';
        } else {
          selText.textContent = 'Select a date';
          selSub.textContent = 'Click a date to filter or add an event';
        }
      }
    }

    function renderEventsList() {
      var listEl = document.getElementById('evEventsList');
      var sumEl = document.getElementById('evListSummary');
      var countBadge = els.eventsCount;
      var tabUp = document.getElementById('evFilterUpcoming');
      var tabDate = document.getElementById('evFilterDate');
      var tabAll = document.getElementById('evFilterAll');
      var api = window.ManagerCalendarEvents;
      if (!listEl || !api) return;

      var upTotal = api.upcomingCount();
      if (countBadge) countBadge.textContent = upTotal + (upTotal === 1 ? ' event' : ' events');

      if (tabDate) {
        if (evUi.selectedDate && api.isIso(evUi.selectedDate)) {
          tabDate.hidden = false;
          tabDate.textContent = api.formatShort(evUi.selectedDate);
        } else {
          tabDate.hidden = true;
          if (evUi.filter === 'date') evUi.filter = 'upcoming';
        }
      }
      [
        { el: tabUp, active: evUi.filter === 'upcoming' },
        { el: tabDate, active: evUi.filter === 'date' },
        { el: tabAll, active: evUi.filter === 'all' }
      ].forEach(function (t) {
        if (!t.el) return;
        t.el.classList.toggle('is-active', t.active);
        t.el.setAttribute('aria-selected', t.active ? 'true' : 'false');
      });

      var q = els.eventsSearch ? els.eventsSearch.value : '';
      var items = api.listAll({ scope: evUi.filter, dateKey: evUi.selectedDate, query: q });
      if (sumEl) sumEl.textContent = items.length + (items.length === 1 ? ' event' : ' events');

      if (!items.length) {
        var emptyTitle = q.trim()
          ? 'No matching events'
          : (evUi.filter === 'date' && evUi.selectedDate
              ? 'No events on ' + api.formatLong(evUi.selectedDate)
              : (evUi.filter === 'upcoming' ? 'No upcoming events yet' : 'No saved events yet'));
        var emptySub = q.trim()
          ? 'Try clearing your search or switching filters.'
          : 'Add store promos, holidays, or rush alerts so you can plan extra crew ahead of time.';
        listEl.innerHTML = '<div class="ev-empty"><strong>' + esc(emptyTitle) + '</strong><span>' + esc(emptySub) + '</span></div>';
        return;
      }

      var today = api.todayKey();
      listEl.innerHTML = items.map(function (ev) {
        var d = api.parseKey(ev.date);
        var mon = d ? EV_MONTHS_SHORT[d.getMonth()] : '';
        var dayNum = d ? d.getDate() : '';
        var rel = relativeDayBadge(ev.date, today);
        var isUpcoming = ev.date >= today;
        var isSelDay = ev.date === evUi.selectedDate;
        return '<article class="ev-card' + (isUpcoming ? ' is-upcoming' : '') + (isSelDay ? ' is-selected-day' : '') + '" data-ev-card-date="' + esc(ev.date) + '">' +
          '<div class="ev-date-box" aria-hidden="true"><span class="ev-date-mon">' + esc(mon) + '</span><span class="ev-date-day">' + esc(dayNum) + '</span></div>' +
          '<div class="ev-card-main">' +
            '<div class="ev-card-top">' +
              '<span class="ev-card-title">' + esc(ev.title) + '</span>' +
              (rel ? '<span class="ev-rel-pill ' + rel.cls + '">' + esc(rel.label) + '</span>' : '') +
            '</div>' +
            '<div class="ev-card-date">' + esc(api.formatLong(ev.date)) + '</div>' +
            (ev.plan ? '<span class="ev-card-plan">' + esc(ev.plan) + '</span>' : '') +
            (ev.notes ? '<p class="ev-card-notes">' + esc(ev.notes) + '</p>' : '') +
          '</div>' +
          '<div class="ev-card-actions">' +
            '<button type="button" class="ev-act-btn" data-ev-edit="' + esc(ev.id) + '" data-ev-date="' + esc(ev.date) + '" aria-label="Edit ' + esc(ev.title) + '" title="Edit event"><i data-lucide="pencil"></i></button>' +
            '<button type="button" class="ev-act-btn is-del" data-ev-del="' + esc(ev.id) + '" data-ev-date="' + esc(ev.date) + '" aria-label="Delete ' + esc(ev.title) + '" title="Delete event"><i data-lucide="trash-2"></i></button>' +
          '</div>' +
        '</article>';
      }).join('');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(listEl);
    }

    function renderEventsView() {
      renderEventsCalendar();
      renderEventsList();
    }

    // Why a person cannot be plotted on the day: their shift name, SPECIFY time, REST, or OFF.
    function unavailableReason(key) {
      var day = scheduleDayName();
      var e = normalizeEntry(availability[key]);
      var list = (day && e.days[day]) || [];
      if (!list.length) return 'OFF';
      if (list.indexOf('rest') !== -1) return 'REST';
      if (list.indexOf('specify') !== -1) {
        var t = e.custom[day] && e.custom[day].specify;
        return t ? taHourLabel(t.from) + '–' + taHourLabel(t.to) : 'SPECIFY';
      }
      return list.map(function (x) { return x.toUpperCase(); }).join(' + ');
    }
    function sameCrewNormKey(k) {
      return String(k || '').trim().toUpperCase();
    }
    function sameCrewFbKey(k) {
      return sameCrewNormKey(k).replace(/[.#$\[\]\/]/g, '_');
    }
    function activeSameCrewBase() {
      if (!window.CrewScheduleStore || !hasScheduleDate()) return '';
      return window.CrewScheduleStore.sameCrewBaseFor(headerData.date) || '';
    }
    function sameCrewPlottedMapFor(baseDate) {
      var keys = {};
      var names = {};
      var count = 0;
      if (!baseDate) return { keys: keys, names: names, count: 0 };
      var store = window.CrewScheduleStore;
      var rows = null;
      var rec = null;
      if (baseDate === activeScheduleDate) {
        rows = data;
      } else {
        var draft = loadDayDraft(baseDate);
        if (draft && Array.isArray(draft.rows)) rows = draft.rows;
        else {
          rec = store ? store.dayRecord(baseDate) : null;
          if (rec && Array.isArray(rec.rows)) rows = rec.rows;
        }
      }
      var seenCount = {};
      (Array.isArray(rows) ? rows : []).forEach(function (r) {
        if (!r || r.type !== 'crew') return;
        var p = r.person ? String(r.person) : '';
        var nm = String(r.name || '').trim().toUpperCase();
        if (!p && !nm) return;
        if (p) {
          var nk = sameCrewNormKey(p);
          keys[p] = true;
          keys[nk] = true;
          keys[sameCrewFbKey(p)] = true;
          if (!seenCount[nk]) { seenCount[nk] = true; count++; }
        } else if (nm && !seenCount[nm]) {
          seenCount[nm] = true;
          count++;
        }
        if (nm) names[nm] = true;
      });
      if (rec && rec.plotted) {
        Object.keys(rec.plotted).forEach(function (pk) {
          if (rec.plotted[pk]) {
            var nk = sameCrewNormKey(pk);
            keys[pk] = true;
            keys[nk] = true;
            keys[sameCrewFbKey(pk)] = true;
            if (!seenCount[nk]) { seenCount[nk] = true; count++; }
          }
        });
      }
      return { keys: keys, names: names, count: count };
    }
    function suggestionItems(sectionName, row, i) {
      var allOpen = isAllSection(sectionName);
      var lobby = isLobby(sectionName);
      var wantSec = (!allOpen && !lobby) ? dutySectionKey(sectionName) : '';
      var hasDate = hasScheduleDate();
      var dayName = scheduleDayName();
      var rowTa = row ? taWholeHours(row.ta) : null;
      var rowStart = rowTa ? rowTa.start : 0;
      var rowEnd = rowTa ? (rowTa.end <= rowTa.start ? rowTa.end + 24 : rowTa.end) : 0;
      var sameBase = activeSameCrewBase();
      var sameAllowed = sameBase ? sameCrewPlottedMapFor(sameBase) : null;
      var plottedSet = Object.create(null);
      for (var pj = 0; pj < data.length; pj++) {
        if (pj !== i && data[pj] && data[pj].type === 'crew' && data[pj].person) {
          plottedSet[data[pj].person] = true;
        }
      }
      var store = (window.CrewScheduleStore && hasDate) ? window.CrewScheduleStore : null;
      var curDate = headerData.date;
      var seen = Object.create(null), out = [];
      for (var gi = 0; gi < directoryGroups.length; gi++) {
        var g = directoryGroups[gi];
        var grows = g.rows;
        for (var ri = 0; ri < grows.length; ri++) {
          var r = grows[ri];
          var nick = r[0];
          if (seen[nick]) continue;
          var key = availKey(r, g);
          if (sameAllowed) {
            var nk = sameCrewNormKey(key);
            var fk = sameCrewFbKey(key);
            var nm = String(nick || '').trim().toUpperCase();
            if (!sameAllowed.keys[key] && !sameAllowed.keys[nk] && !sameAllowed.keys[fk] && !sameAllowed.names[nm]) continue;
          }
          var entryNorm = normalizeEntry(availability[key]);
          var secs = entryNorm.sections;
          var hasDays = Object.keys(entryNorm.days).length > 0;
          var inSection = allOpen ? true
            : (lobby ? (g.role !== 'CC')
              : (secs.length > 0 && secs.some(function (sec) { return (DUTY_ROUTES[sec] || []).indexOf(wantSec) !== -1; })));
          var un = false, reason = '', ro = requestOffOnDate(key);
          var wins = null;
          if (ro) {
            un = true;
            reason = 'REQUEST OFF';
          } else if (!inSection) {
            un = true;
            reason = lobby ? 'NOT IN LOBBY' : (secs.length ? 'ONLY ' + secs.map(function (x) { return SECTION_SHORT[x] || x; }).join(', ') : 'NO DUTY SET');
          } else if (!hasDays && !secs.length) {
            un = true;
            reason = 'NO TA';
          } else if (dayName && hasDays) {
            wins = availWindows(key, dayName);
            var fits = (rowTa && wins)
              ? wins.some(function (w) { return w[0] <= rowStart && rowEnd <= w[1]; })
              : null;
            if (fits === false || (fits === null && wins && !wins.length)) {
              un = true;
              var dayList = entryNorm.days[dayName] || [];
              if (!dayList.length) reason = 'OFF';
              else if (dayList.indexOf('rest') !== -1) reason = 'REST';
              else if (dayList.indexOf('specify') !== -1) {
                var specT = entryNorm.custom[dayName] && entryNorm.custom[dayName].specify;
                reason = specT ? taHourLabel(specT.from) + '–' + taHourLabel(specT.to) : 'SPECIFY';
              } else {
                reason = dayList.map(function (x) { return x.toUpperCase(); }).join(' + ');
              }
            }
          }
          seen[nick] = true;
          var proj = store
            ? store.projectedDuty(key, curDate)
            : { priorStreak: 0, dutyDay: 0, lastRest: '', isSeventhPlus: false };
          var stationsText = secs.map(function (x) { return SECTION_SHORT[x] || x; }).join(', ');
          var availTime = (!un && dayName && wins && wins.length)
            ? wins.map(function (w) { return taHourLabel(w[0] % 24) + '–' + taHourLabel(w[1] % 24); }).join(', ')
            : '';
          out.push({
            key: key,
            value: nick, label: nick, labelLower: String(nick || '').toLowerCase(),
            hint: g.role, group: g.role,
            unavailable: un, reason: reason, requestOff: ro,
            assigned: !!plottedSet[key],
            dutyDay: proj.dutyDay, priorStreak: proj.priorStreak,
            lastRest: proj.lastRest, isSeventhPlus: proj.isSeventhPlus,
            stationsText: stationsText,
            availTime: availTime,
            hasDays: hasDays
          });
        }
      }
      return out;
    }
    function crewItemsFor(input) {
      var tr = input.closest('tr');
      var i = tr ? Number(tr.dataset.i) : -1;
      return suggestionItems(sectionRowFor(i), data[i], i);
    }
    // A schedule range and unlocked date are required before any crew can be plotted.
    var NO_DATE_MSG = 'Set a schedule range first. Crew cannot be plotted without a date.';
    var NO_TA_MSG = 'Set a TA time first before adding a crew.';
    function hasScheduleDate() { return !!String(headerData.date || '').trim(); }
    // Weekday of the schedule date, named as the TA days are (e.g. "Wednesday"); null without a date.
    function scheduleDayName() {
      var m = String(headerData.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return null;
      var wd = new Date(+m[1], +m[2] - 1, +m[3]).getDay();
      return AVAIL_DAYS[(wd + 6) % 7];
    }
    // A person's available hours on a weekday: their Open / Mid / Close shifts at the standard times, or their specified time,
    // merged into continuous windows. [] = not available that day; null = no TA recorded at all.
    function availWindows(key, day) {
      var e = normalizeEntry(availability[key]);
      if (!Object.keys(e.days).length) return null;
      var list = e.days[day] || [];
      if (!list.length || list.indexOf('rest') !== -1) return [];
      var spans = [];
      list.forEach(function (sh) {
        var from, to;
        if (sh === 'specify') {
          var c = e.custom && e.custom[day] && e.custom[day].specify;
          if (!c) return;
          from = c.from; to = c.to;
        } else {
          from = AVAIL_DEFAULT_TIMES[sh][0];
          to = AVAIL_DEFAULT_TIMES[sh][1];
        }
        if (to > from) spans.push([from, to]);
        else { spans.push([from, 24]); spans.push([0, to]); } // overnight shift
      });
      spans.sort(function (x, y) { return x[0] - y[0]; });
      var merged = [];
      spans.forEach(function (sp) {
        var last = merged[merged.length - 1];
        if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
        else merged.push(sp.slice());
      });
      return merged;
    }
    // true: the row's TA time fits inside the person's windows that day.
    // false: it does not (or they are off that day). null: unknown (no schedule date, no TA for the person, or no row TA).
    function fitsRow(key, row) {
      var day = scheduleDayName();
      if (!day || !row) return null;
      var wins = availWindows(key, day);
      if (wins === null) return null;
      var t = taWholeHours(row.ta);
      if (!t) return null;
      var start = t.start, end = t.end <= t.start ? t.end + 24 : t.end;
      return wins.some(function (w) { return w[0] <= start && end <= w[1]; });
    }
    // "5AM–11AM, 1PM–5PM" for messages; "off" when not available that day.
    function windowsText(key) {
      var day = scheduleDayName();
      var wins = day ? availWindows(key, day) : null;
      if (!wins || !wins.length) return 'off that day';
      return wins.map(function (w) {
        return taHourLabel(w[0] % 24) + '–' + taHourLabel(w[1] % 24);
      }).join(', ');
    }
    function crewNameHtml(row, sectionName) {
      var needDate = !hasScheduleDate();
      var warn = availabilityLoaded && !!row.person && (fitsRow(row.person, row) === false || !availHas(row.person));
      var input = '<input class="crew-input' + '" data-key="name" type="text" role="combobox" aria-haspopup="dialog" aria-controls="crewPickOverlay" aria-expanded="false" autocomplete="off" spellcheck="false" readonly placeholder="" aria-label="Crew name" value="' + esc(row.name || '') + '"' + (needDate ? ' readonly' : '') + '>';
      return input;   // no warning sign: the name alone is shown
    }
    // Directory people whose nickname matches the typed name (case-insensitive).
    function directoryMatches(text) {
      var t = String(text || '').trim().toUpperCase();
      var out = [];
      directoryGroups.forEach(function (g) {
        g.rows.forEach(function (r) {
          if (String(r[0]).trim().toUpperCase() === t) out.push({ key: availKey(r, g), nick: r[0] });
        });
      });
      return out;
    }
    function sectionRowFor(i) {
      for (var k = i - 1; k >= 0; k--) if (data[k] && data[k].type === 'section') return data[k];
      return null;
    }
    function sectionNameFor(i) {
      var sec = sectionRowFor(i);
      return sec ? (sec.name || '') : '';
    }
    /* ===== Warning-only plotting =====
       Section limits, TA mismatches and filed Requests Off never block a plot.
       They are collected into one "Cancel / Plot anyway" confirmation; the row
       then carries a warning sign while the condition is still true. */
    var plotWarnOpen = false;
    // `withDate` is true for the confirmation dialog only; the row tooltip keeps the
    // date out of the DOM and just says "this date".
    function ordinalDay(n) {
      var v = Number(n) || 0;
      var mod100 = v % 100;
      if (mod100 >= 11 && mod100 <= 13) return v + 'th';
      var mod10 = v % 10;
      if (mod10 === 1) return v + 'st';
      if (mod10 === 2) return v + 'nd';
      if (mod10 === 3) return v + 'rd';
      return v + 'th';
    }
    function plotWarningList(key, nick, row, sec, withDate) {
      var secLabel = sectionDisplayName(sec);
      var day = scheduleDayName();
      var out = [];
      if (requestOffOnDate(key)) {
        out.push({ kind: 'ro', text: nick + ' filed a Request Off for ' + (withDate ? roDateText() : 'this date') + ', so they are not expected in.' });
      }
      if (!personAllowedIn(key, sec)) {
        if (isLobby(sec)) out.push({ kind: 'section', text: nick + ' is CC crew and CC crew are not listed for LOBBY.' });
        else {
          var duty = dutyText(key);
          out.push({ kind: 'section', text: nick + (duty ? ' is listed for ' + duty + ' only' : ' has no "Can duty in" section saved') + ', so ' + (secLabel || 'this section') + ' is outside their section.' });
        }
      }
      if (availabilityLoaded && (fitsRow(key, row) === false || !availHas(key))) {
        out.push({ kind: 'ta', text: windowsText(key) === 'off that day'
          ? nick + ' has no TA on ' + day + '.'
          : nick + ' is available ' + windowsText(key) + ' on ' + day + ', so ' + (row.ta || 'this row') + ' is outside their TA.' });
      }
      if (window.CrewScheduleStore && hasScheduleDate()) {
        var proj = window.CrewScheduleStore.projectedDuty(key, headerData.date);
        if (proj && proj.isSeventhPlus) {
          out.push({
            kind: 'duty7',
            dutyDay: proj.dutyDay,
            text: nick + ' would be on their ' + ordinalDay(proj.dutyDay) + ' consecutive duty day' +
              (withDate && proj.lastRest ? ' (last rest ' + shortDate(proj.lastRest) + ')' : '') +
              ', so a rest day is due.'
          });
        }
      }
      return out;
    }
    // Dialog heading: it names whichever limit the row is breaking.
    function plotWarningTitle(list, row, sec) {
      var secLabel = sectionDisplayName(sec);
      var has = function (k) { return list.some(function (w) { return w.kind === k; }); };
      var d7 = list.filter(function (w) { return w.kind === 'duty7'; })[0];
      if (d7) return ordinalDay(d7.dutyDay) + ' consecutive duty day';
      if (has('section')) return 'Not allowed in ' + (secLabel || 'this section');
      if (has('ta')) return 'Not available for ' + (row.ta || 'this time');
      return 'Request Off — plot anyway?';
    }
    // Asks before plotting when anything is off. Two steps: the specific restriction,
    // then a final "are you sure". Only the second confirmation resolves true.
    function confirmPlotWarnings(key, nick, row, sec) {
      var secLabel = sectionDisplayName(sec);
      var list = plotWarningList(key, nick, row, sec, true);
      if (!list.length) return Promise.resolve(true);
      if (plotWarnOpen) return Promise.resolve(false);
      plotWarnOpen = true;
      var reasons = list.map(function (w) { return w.text; }).join(' ');
      var opener = document.activeElement;
      var done = function (ok) { plotWarnOpen = false; return !!ok; };
      var failed = function () { plotWarnOpen = false; return false; };
      return UI.confirm({
        title: plotWarningTitle(list, row, sec),
        message: reasons + ' Plot anyway? The row will show a warning.',
        okLabel: 'Plot anyway',
        danger: true
      }).then(function (ok) {
        if (!ok) return done(false);
        // Hand focus back to the trigger first, so the second dialog returns it there too.
        if (opener && opener.focus && opener.isConnected) opener.focus();
        return UI.confirm({
          title: 'Are you sure you want to plot ' + nick + '?',
          message: (list.length === 1 ? 'This overrides a restriction: ' : 'This overrides ' + list.length + ' restrictions: ') + reasons +
            ' ' + nick + ' will be plotted on ' + (secLabel || 'this') + ' even so, and the row will keep a warning sign until it is cleared.',
          okLabel: 'Yes, plot anyway',
          danger: true
        }).then(done, failed);
      }, failed);
    }
    // What is still wrong with a plotted row (drives the row warning sign).
    function plottedWarnings(row, sec) {
      if (!row || row.type !== 'crew' || !row.person || !availabilityLoaded) return [];
      return plotWarningList(row.person, String(row.name || '').replace(/^CC\s+/i, ''), row, sec);
    }

    function handleCrewName(el) {
      var tr = el.closest('tr');
      var i = tr ? Number(tr.dataset.i) : -1;
      var row = data[i];
      if (!row || row.type !== 'crew') return;
      var text = el.value.trim();
      if (!text) { row.name = ''; row.isCC = false; delete row.person; saveData(); render(); return; } // clears the row warning too
      if (!hasScheduleDate()) { el.value = row.name || ''; UI.toast(NO_DATE_MSG); return; }
      if (!String(row.ta || '').trim()) { el.value = row.name || ''; UI.toast(NO_TA_MSG); return; }
      var bare = text.replace(/^CC\s+/i, ''); // "CC ALJEAN" still finds ALJEAN
      var matches = directoryMatches(bare);
      var sec = sectionRowFor(i);
      if (!matches.length) { row.name = text; row.isCC = /^CC\s/i.test(text); delete row.person; saveData(); render(); return; }
      // Nothing is refused any more: a section limit, a TA mismatch and a filed Request Off are
      // all warnings. Prefer the person already on the row, then one allowed here with TA, then anyone.
      var pick = matches.filter(function (m) { return m.key === row.person; })[0] ||
        matches.filter(function (m) { return personAllowedIn(m.key, sec) && availHas(m.key); })[0] ||
        matches.filter(function (m) { return personAllowedIn(m.key, sec); })[0] || matches[0];
      var apply = function () {
        plottedRows(pick.key, i).forEach(function (j) { clearCrewRow(data[j]); }); // plot once: the old row is cleared
        var group = pick.key.split('|')[0];
        row.name = (group === 'CC' ? 'CC ' : '') + pick.nick;   // CC people show as "CC NAME" in red
        row.isCC = group === 'CC';
        if (group === 'CC') row.osco = 'CC';                    // POSCOD: CC for CC people
        else if (group === 'CREW' || group === 'GEL') row.osco = 'CRE'; // CREW and GEL both show CRE
        else if (row.osco === 'CC' || row.osco === 'CRE') row.osco = ''; // clear an auto-set code
        row.person = pick.key;
        el.value = row.name;
        saveData();
        render(); // show or clear the warning sign
      };
      confirmPlotWarnings(pick.key, pick.nick, row, sec).then(function (ok) {
        if (ok) apply(); else el.value = row.name || '';
      });
    }

    // ---- Crew picker: a modal list of people for a crew cell (full names, nothing cut off) ----
    var crewPick = { open: false, input: null, row: -1, allItems: [], items: [], active: -1, before: '', sameBase: '' };
    var PICK_GROUP_COLOR = { CC: '#c92a2a', GEL: '#2f9e44', CREW: '#1c7ed6' };
    var PICK_X_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="h-3 w-3 shrink-0" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    function crewPickRowInput(row) {
      return document.querySelector('tr.row-crew[data-i="' + row + '"] input.crew-input');
    }
    function openCrewPick(el, query) {
      if (!hasScheduleDate()) { UI.toast(NO_DATE_MSG); return; }
      if (crewPick.open) return;
      var tr = el.closest('tr');
      var row = tr ? Number(tr.dataset.i) : -1;
      if (row < 0 || !data[row] || data[row].type !== 'crew') return;
      if (!String(data[row].ta || '').trim()) { UI.toast(NO_TA_MSG); return; }
      var secObj = sectionRowFor(row);
      var sec = secObj ? (secObj.name || '') : '';
      var sameBase = activeSameCrewBase();
      var all = suggestionItems(secObj, data[row], row).map(function (it, n) {
        return { it: it, grp: pickReasonGroup(it), n: n };
      }).sort(function (a, b) {
        return a.grp - b.grp || a.n - b.n;
      }).map(function (x) { return x.it; });
      crewPick = { open: true, input: el, row: row, allItems: all, items: [], active: -1, before: el.value, sameBase: sameBase };
      el.setAttribute('aria-expanded', 'true');
      var baseTxt = sameBase && window.CrewScheduleStore ? (' · Same people as ' + window.CrewScheduleStore.formatShort(sameBase)) : '';
      $('crewPickSub').textContent = (sec ? 'Section: ' + sec : 'Choose a person for this row') + baseTxt;
      $('crewPickSearch').value = query || '';
      $('btnCrewPickClear').classList.toggle('hidden', !data[row].name);   // Clear Name only when the row has a name
      crewPickDraw();
      $('crewPickList').scrollTop = 0;
      $('crewPickOverlay').classList.add('open');
      fitOverlayToVisibleViewport($('crewPickOverlay'));
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      // touch screens: do not focus the search box, so the keyboard does not cover the list
      var touchOnly = window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
      if (!touchOnly) $('crewPickSearch').focus();
    }
    // Order and headers for the picker: available first, then each reason on its own block.
    var PICK_GROUP_TITLE = {
      0: 'Available',
      1: 'Not available at this time',
      2: 'On rest that day',
      3: 'Off that day',
      4: 'No TA saved',
      5: 'Not available for this section',
      6: 'Request Off — not available at this time'
    };
    function pickReasonGroup(it) {
      if (it.requestOff) return 6;
      if (!it.unavailable) return 0;
      var r = String(it.reason || '');
      if (/^ONLY |^NO DUTY SET$|^NOT IN LOBBY$/.test(r)) return 5;
      if (r === 'REST') return 2;
      if (r === 'OFF') return 3;
      if (r === 'NO TA') return 4;
      return 1;
    }
    function crewPickDraw() {
      var raw = $('crewPickSearch').value.trim();
      var q = raw.toLowerCase();
      var source = crewPick.allItems || [];
      crewPick.items = q ? source.filter(function (it) { return it.labelLower.indexOf(q) !== -1; }) : source;
      crewPick.active = crewPick.items.length ? 0 : -1;
      var list = $('crewPickList');
      var html = [];
      var lastGroup = -1;
      for (var idx = 0; idx < crewPick.items.length; idx++) {
        var it = crewPick.items[idx];
        var g = pickReasonGroup(it);
        if (g !== lastGroup) {
          lastGroup = g;
          html.push('<div role="presentation" class="px-3 pb-0.5 pt-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">' + PICK_GROUP_TITLE[g] + '</div>');
        }
        var rowCls = 'flex w-full shrink-0 items-center gap-3 rounded-sm px-3 py-2.5 text-left hover:bg-gray-100' +
          (it.requestOff ? ' bg-orange-50 is-request-off' : (it.unavailable ? ' bg-red-50' : ''));
        var dotColor = PICK_GROUP_COLOR[it.group] || '#adb5bd';
        var line = '<button type="button" role="option" data-i="' + idx + '" aria-selected="' + (idx === crewPick.active ? 'true' : 'false') + '" class="' + rowCls + '">' +
          '<span class="h-3 w-3 shrink-0 rounded-full" style="background:' + dotColor + '"></span>' +
          '<span class="min-w-0 flex-1 text-[15px] font-semibold text-gray-900">' + esc(it.label) + '</span>' +
          '<span class="shrink-0 text-[11px] font-bold tracking-wide text-gray-500">' + esc(it.group) + '</span>';
        if (it.dutyDay && it.dutyDay >= 2) {
          var stText = it.isSeventhPlus ? (ordinalDay(it.dutyDay) + ' Day!') : ('Day ' + it.dutyDay);
          var stTitle = it.isSeventhPlus
            ? (ordinalDay(it.dutyDay) + ' consecutive duty day' + (it.lastRest ? ' since ' + shortDate(it.lastRest) : '') + ' — rest recommended.')
            : ('Plotting on this date makes ' + it.dutyDay + ' consecutive duty days' + (it.lastRest ? ' (last rest ' + shortDate(it.lastRest) + ')' : '') + '.');
          line += '<span class="streak-pill' + (it.isSeventhPlus ? ' is-7th' : '') + '" title="' + esc(stTitle) + '">' + esc(stText) + '</span>';
        }
        if (it.unavailable) {
          var xTitle = 'Not available: ' + (it.reason || 'this time') + '. Choosing them plots with a warning.';
          line += '<span class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold ' + (it.requestOff ? 'text-orange-700' : 'text-red-600') + '" title="' + esc(xTitle) + '">' + PICK_X_SVG + '<span>' + esc(it.reason || 'Not available') + '</span></span>';
        }
        if (it.assigned) {
          line += '<span class="shrink-0 rounded-sm bg-amber-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-800" title="Already on the schedule. Choosing this name moves them to this row.">Assigned</span>';
        }
        line += '</button>';
        html.push(line);
      }
      list.innerHTML = html.join('');
      var sameBase = crewPick.sameBase;
      var empty = $('crewPickEmpty');
      if (!crewPick.items.length) {
        if (sameBase && window.CrewScheduleStore) {
          var baseLbl = window.CrewScheduleStore.formatShort(sameBase);
          empty.textContent = raw
            ? ('No match among crew plotted on ' + baseLbl + '.')
            : ('No crew plotted on ' + baseLbl + ' yet. Plot crew on ' + baseLbl + ' first.');
        } else {
          empty.textContent = raw ? 'No match. Use the typed name, or press Enter.' : 'No one is set up for this section yet.';
        }
        empty.classList.remove('hidden');
      } else {
        empty.classList.add('hidden');
      }
      $('btnCrewPickUse').classList.toggle('hidden', !raw || !!sameBase);
      crewPickScrollActive();
    }

    function buildCrewPickExport() {
      var items = suggestionItems('ALL', null, -1).map(function (it, n) {
        if (!it.unavailable && !it.hasDays && !it.requestOff) {
          it = Object.assign({}, it, { unavailable: true, reason: 'NO TA', availTime: '' });
        }
        return { it: it, n: n };
      }).sort(function (a, b) {
        return pickReasonGroup(a.it) - pickReasonGroup(b.it) || a.n - b.n;
      }).map(function (x) { return x.it; });

      var availCount = 0;
      var unavailCount = 0;
      items.forEach(function (it) {
        if (it.unavailable) unavailCount++;
        else availCount++;
      });

      var dateText = hasScheduleDate() ? roDateText() : 'No date selected';
      var wrap = document.createElement('div');
      wrap.className = 'crew-pick-export';
      var twoCol = items.length > 14;
      wrap.style.cssText = 'position:absolute;left:-99999px;top:0;background:#fff;width:' + (twoCol ? '1000px' : '540px') + ';box-sizing:border-box;';

      var head = document.createElement('div');
      head.className = 'crew-pick-export-head';
      head.innerHTML =
        '<div class="crew-pick-export-title">Crew Time Availability — ' + esc(dateText) + '</div>' +
        '<div class="crew-pick-export-sub">Full Day Time Availability · Available (' + availCount + ') · Not Available (' + unavailCount + ')</div>';
      wrap.appendChild(head);

      // Group items in order so we can balance cleanly into 1 or 2 columns without splitting headers from their first item.
      var blocks = [];
      var curBlock = null;
      items.forEach(function (it) {
        var g = pickReasonGroup(it);
        if (!curBlock || curBlock.g !== g) {
          curBlock = { g: g, title: PICK_GROUP_TITLE[g], items: [] };
          blocks.push(curBlock);
        }
        curBlock.items.push(it);
      });

      function buildRowEl(it) {
        var r = document.createElement('div');
        r.className = 'crew-pick-export-row' + (it.requestOff ? ' is-ro' : (it.unavailable ? ' is-unavail' : ''));
        var dot = document.createElement('span');
        dot.className = 'crew-pick-export-dot';
        dot.style.background = PICK_GROUP_COLOR[it.group] || '#adb5bd';
        r.appendChild(dot);

        var name = document.createElement('span');
        name.className = 'crew-pick-export-name';
        name.textContent = it.label;
        r.appendChild(name);

        var meta = document.createElement('span');
        meta.className = 'crew-pick-export-meta';

        var grp = document.createElement('span');
        grp.className = 'crew-pick-export-role';
        grp.textContent = it.group;
        meta.appendChild(grp);

        if (it.stationsText) {
          var stn = document.createElement('span');
          stn.className = 'crew-pick-export-station';
          stn.textContent = it.stationsText;
          meta.appendChild(stn);
        }

        if (it.dutyDay && it.dutyDay >= 2) {
          var st = document.createElement('span');
          st.className = 'crew-pick-export-day' + (it.isSeventhPlus ? ' is-7th' : '');
          st.textContent = it.isSeventhPlus ? (ordinalDay(it.dutyDay) + ' Day!') : ('Day ' + it.dutyDay);
          meta.appendChild(st);
        }
        if (!it.unavailable && it.availTime) {
          var tm = document.createElement('span');
          tm.className = 'crew-pick-export-time';
          tm.textContent = it.availTime;
          meta.appendChild(tm);
        }
        if (it.unavailable) {
          var x = document.createElement('span');
          x.className = 'crew-pick-export-reason' + (it.requestOff ? ' is-ro' : '');
          x.textContent = '× ' + (it.reason || 'Not available');
          meta.appendChild(x);
        }
        if (it.assigned) {
          var a = document.createElement('span');
          a.className = 'crew-pick-export-assigned';
          a.textContent = 'ASSIGNED';
          meta.appendChild(a);
        }
        r.appendChild(meta);
        return r;
      }

      var grid = document.createElement('div');
      grid.className = 'crew-pick-export-grid' + (twoCol ? ' is-two-col' : '');
      if (!twoCol) {
        var col = document.createElement('div');
        col.className = 'crew-pick-export-col';
        blocks.forEach(function (blk) {
          var h = document.createElement('div');
          h.className = 'crew-pick-export-grp';
          h.textContent = blk.title;
          col.appendChild(h);
          blk.items.forEach(function (it) { col.appendChild(buildRowEl(it)); });
        });
        grid.appendChild(col);
      } else {
        // Flatten into stream of header+items, keeping each header attached to at least its first item, split roughly in half.
        var entries = [];
        blocks.forEach(function (blk) {
          blk.items.forEach(function (it, idx) {
            entries.push({ header: idx === 0 ? blk.title : '', item: it });
          });
        });
        var half = Math.ceil(entries.length / 2);
        [entries.slice(0, half), entries.slice(half)].forEach(function (slice, colIdx) {
          var col = document.createElement('div');
          col.className = 'crew-pick-export-col';
          slice.forEach(function (en, rowIdx) {
            if (en.header) {
              var h = document.createElement('div');
              h.className = 'crew-pick-export-grp';
              h.textContent = en.header;
              col.appendChild(h);
            } else if (colIdx === 1 && rowIdx === 0) {
              var gCont = pickReasonGroup(en.item);
              var hCont = document.createElement('div');
              hCont.className = 'crew-pick-export-grp';
              hCont.textContent = PICK_GROUP_TITLE[gCont] + ' (cont.)';
              col.appendChild(hCont);
            }
            col.appendChild(buildRowEl(en.item));
          });
          grid.appendChild(col);
        });
      }
      wrap.appendChild(grid);
      return wrap;
    }

    async function previewCrewPickImage() {
      if (!hasScheduleDate()) { UI.toast(NO_DATE_MSG); return; }
      if ($('btnPreviewXlsx')) $('btnPreviewXlsx').classList.add('hidden');
      var overlay = els.previewOverlay;
      var loading = els.previewLoading;
      var img = els.previewImg;
      var info = els.previewInfo;
      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      loading.innerHTML = LOADING_HTML;
      loading.classList.remove('hidden');
      img.classList.add('hidden');
      img.removeAttribute('src');
      info.textContent = '';
      capturedDataURL = null;

      var wrap = null;
      try {
        var h2c = await loadHtml2canvas();
        wrap = buildCrewPickExport();
        document.body.appendChild(wrap);
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
        var scale = printExportScale(wrap, 3);
        var captured = await h2c(wrap, { scale: scale, backgroundColor: '#ffffff', useCORS: true, logging: false });
        var canvas = squareExportCanvas(captured, Math.round(20 * scale));
        capturedDataURL = canvas.toDataURL('image/png');
        captureFilePrefix = 'crew-availability-';
        img.width = canvas.width;
        img.height = canvas.height;
        img.style.aspectRatio = canvas.width + ' / ' + canvas.height;
        img.src = capturedDataURL;
        img.classList.remove('hidden');
        loading.classList.add('hidden');
        var sizeKB = Math.round(capturedDataURL.length * 3 / 4 / 1024);
        info.textContent = canvas.width + ' × ' + canvas.height + ' px  ·  1:1 PNG  ·  ~' + sizeKB + ' KB';
        requestAnimationFrame(function () {
          var closeBtn = $('btnPreviewClose');
          if (overlay.classList.contains('open') && closeBtn) closeBtn.focus();
        });
      } catch (err) {
        loading.innerHTML = '<span style="color:#e03131;font-weight:600;">Error generating image</span>';
        console.error(err);
      } finally {
        if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    }
    function crewPickScrollActive() {
      var list = $('crewPickList');
      if (!list) return;
      if (crewPick.active <= 0) { list.scrollTop = 0; return; }
      var b = list.querySelector('[aria-selected="true"]');
      if (!b) return;
      var lr = list.getBoundingClientRect();
      var br = b.getBoundingClientRect();
      if (br.top < lr.top) list.scrollTop += br.top - lr.top;
      else if (br.bottom > lr.bottom) list.scrollTop += br.bottom - lr.bottom;
    }
    function crewPickMove(step) {
      if (!crewPick.items.length) return;
      var n = crewPick.items.length;
      crewPick.active = (crewPick.active + step + n) % n;
      $('crewPickList').querySelectorAll('[role="option"]').forEach(function (b, idx) {
        var on = idx === crewPick.active;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      crewPickScrollActive();
    }
    function crewPickClose(restore) {
      if (!crewPick.open) return;
      crewPick.open = false;
      $('crewPickOverlay').classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var cell = crewPickRowInput(crewPick.row);
      if (cell) cell.setAttribute('aria-expanded', 'false');
      if (restore && cell) cell.value = crewPick.before; // cancel leaves the cell as it was
      if (cell) cell.focus();
    }
    // Commits a name to the row through the same path as typing (handles directory matches, warnings and the section rule).
    function crewPickCommit(text) {
      var row = crewPick.row;
      crewPickClose(false);
      var cell = crewPickRowInput(row);
      if (!cell) return;
      cell.value = text;
      cell.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // Clear Name in the picker: empties the name; the row keeps its role, TA and hours.
    function crewPickClear() {
      var row = crewPick.row;
      crewPickClose(false);
      if (!data[row] || data[row].type !== 'crew') return;
      clearCrewRow(data[row]);
      saveData();
      render();
    }
    function crewPickChoose(idx) {
      var it = crewPick.items[idx];
      if (it) crewPickCommit(it.value);   // warnings (section, TA, Request Off) are confirmed on commit
    }

    // POSCOD comes from the person's group in the Crew Directory: CC -> CC; GEL and CREW -> CRE.
    function posCodeFor(row) {
      if (!row || row.type !== 'crew' || !row.person) return '';
      var group = String(row.person).split('|')[0];
      if (group === 'CC') return 'CC';
      if (group === 'GEL' || group === 'CREW') return 'CRE';
      return '';
    }
    function rowHtml(row, i, inMoveBlock, isMoveHeader, sectionName, inDeleteBlock, isDeleteHeader) {
      if (row.type === 'colheader') {
        return '<tr class="row-colheader">' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">Name of Crew</td>' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">Position</td>' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">TA</td>' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">POSCOD</td>' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">Hrs.</td>' +
          '<td role="columnheader" class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]">Meal</td>' +
        '</tr>';
      }

      if (row.type === 'section') {
        return '<tr class="row-section" data-i="' + i + '">' +
          '<td class="cell section-start border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]" colspan="4">' +
            '<button class="btn-row-del btn-section-menu absolute right-1 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-ink-3 hover:bg-red-50 hover:text-danger" type="button" data-act="menu" data-i="' + i + '" aria-label="Header options" aria-haspopup="menu" aria-expanded="' + (secMenuIndex === i ? 'true' : 'false') + '"><i data-lucide="ellipsis-vertical"></i></button>' +
            '<div class="section-head flex w-full items-center justify-between gap-2.5">' +
              (isMoveHeader
                ? '<button class="btn-section-add btn-move-done inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded border font-medium disabled:cursor-not-allowed disabled:opacity-50 border-line bg-white text-ink hover:bg-gray-100 h-7 px-2.5 text-xs" type="button" data-act="movedone" data-i="' + i + '">Done</button>'
                : '') +
              (isDeleteHeader
                ? '<button class="btn-section-add btn-move-done inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded border font-medium disabled:cursor-not-allowed disabled:opacity-50 border-line bg-white text-ink hover:bg-gray-100 h-7 px-2.5 text-xs" type="button" data-act="deletedone" data-i="' + i + '">Done</button>'
                : '') +
              '<span class="ce section-title-edit inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50 min-w-0 flex-1" contenteditable="false" tabindex="0" aria-label="Edit section name; press Enter" data-key="name">' + esc(row.name) + '</span>' +
            '</div></td>' +
          '<td class="cell section-hours border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] text-right"><span class="ce inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50" contenteditable="false" data-key="hrs" title="Calculated from the crew TA times">' + esc(row.hrs) + '</span></td>' +
          '<td class="cell border border-line bg-white px-1 py-0.5 align-middle leading-[1.35]"></td>' +
        '</tr>';
      }

      var cn = row.isCC ? ' is-cc' : '';
      // A plotted person keeps a warning sign while a section limit, TA mismatch or
      // filed Request Off still applies to this row (a date is never shown).
      var rowWarn = plottedWarnings(row, sectionName);
      var hasWarn = rowWarn.length > 0;
      row.osco = posCodeFor(row); // auto from the directory group
      var co = row.osco === 'CC' ? ' is-cc' : '';
      var ot = isOvertimeHours(row.hrs);
      var warnTitle = hasWarn ? rowWarn.map(function (w) { return w.text; }).join(' ') : '';
      return '<tr class="row-crew' + (inMoveBlock ? ' move-item' : '') + (hasWarn ? ' has-warning' : '') + '" data-i="' + i + '">' +
        '<td class="cell crew-name border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] relative text-center font-medium' + cn + (hasWarn ? ' has-warning' : '') + '"' + (hasWarn ? ' title="' + esc(warnTitle) + '"' : '') + '>' +
          (inMoveBlock
            ? '<button class="drag-handle" type="button" data-i="' + i + '" title="Drag to move; or use the arrow keys" aria-label="Move crew row. Drag, or press Up or Down arrow">' + SIX_DOT_SVG + '</button>'
            : '') +
          (inDeleteBlock
            ? '<button class="row-del-btn" type="button" data-act="delrow" data-i="' + i + '" aria-label="Delete ' + esc(row.name || 'this row') + '" title="Delete item">' + TRASH_SVG + '</button>'
            : '') +
          crewNameHtml(row, sectionName) +
          '</td>' +
        '<td class="cell crew-role border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] font-semibold text-danger"><span class="ce inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50" contenteditable="false" tabindex="0" aria-label="Edit crew role; press Enter" data-key="role" title="Double-tap or press Enter to edit">' + esc(row.role) + '</span></td>' +
        '<td class="cell crew-ta border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] text-ink-2 text-center"><span class="ce ta-pick inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50" role="button" tabindex="0" aria-label="Set crew time assignment" aria-haspopup="dialog" title="Click to set time in and out" contenteditable="false" data-key="ta">' + esc(row.ta) + '</span></td>' +
        '<td class="cell crew-osco border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] text-center' + co + '"><span class="ce inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50" contenteditable="false" data-key="osco" title="Set from the crew position in the Crew Directory">' + esc(row.osco) + '</span></td>' +
        '<td class="cell crew-hrs border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] text-right font-semibold' + (ot ? ' is-overtime text-danger' : '') + '"><span class="ce inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50" contenteditable="false" data-key="hrs" title="' + (ot ? 'Overtime (9+ hours) — calculated from the crew TA times' : 'Calculated from the crew TA times') + '">' + esc(row.hrs) + '</span></td>' +
        '<td class="cell crew-meal border border-line bg-white px-1 py-0.5 align-middle leading-[1.35] relative text-center"><span class="ce meal-value inline-block w-full min-h-4 rounded-sm px-1 py-0.5 focus:bg-amber-50 text-center" contenteditable="false" data-key="meal" title="Meal is fixed (B)">' + esc(row.meal) + '</span></td>' +
      '</tr>';
    }

    function render() {
      recomputeHours();
      var q = els.search.value.trim().toLowerCase();
      var html = metaRowsHtml();

      var curSection = -1;
      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        if (row.type === 'section') curSection = i;
        if (q && row.type === 'crew') {
          var hay = [row.name, row.role, row.ta, row.osco, row.meal].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) continue;
        }
        var inMove = row.type === 'crew' && curSection === moveSectionIndex;
        var inDelete = row.type === 'crew' && curSection === deleteSectionIndex;
        html += rowHtml(row, i, inMove, row.type === 'section' && i === moveSectionIndex, curSection >= 0 ? data[curSection] : '', inDelete, row.type === 'section' && i === deleteSectionIndex);
      }

      els.tbody.innerHTML = html;
      UI.enhanceAll(els.tbody);
      fitSchedule();
      updateStats();
      renderRequestOffIndicator();
      renderScheduleEventsIndicator();
      if (typeof updateScheduleTargetsUI === 'function') updateScheduleTargetsUI();
    }

    /* Size every schedule column to its longest entry so text never wraps. */
    var SCHEDULE_COL_BASE = [163.28, 180.67, 163.28, 77.89, 50.89, 50.89];
    var SCHEDULE_COL_KEYS = ['name', 'role', 'ta', 'osco', 'hrs', 'meal'];
    var SCHEDULE_BASE_WIDTH = 688;            // default table width
    var scheduleColWidths = SCHEDULE_COL_BASE.slice();
    var nameMeasureCtx = null;
    // Columns keep their default widths; longer text is cut off with an ellipsis.
    function fitSchedule() {
      var table = els.tbody.closest('table');
      if (!table) return;
      var cols = table.querySelectorAll('col');
      for (var k = 0; k < cols.length && k < SCHEDULE_COL_BASE.length; k++) {
        var px = SCHEDULE_COL_BASE[k].toFixed(2) + 'px';
        if (cols[k].style.width !== px) cols[k].style.width = px;
      }
      document.documentElement.style.setProperty('--schedule-width', SCHEDULE_BASE_WIDTH + 'px');
    }

    /* ===== hours from TA time ranges (e.g. 5AM-11AM = 6, 12NN-5PM = 5, 11PM-6AM = 7) ===== */
    var TA_RANGE_RE = /^\s*(?:(?:OPEN|MID|CLOSE)\s+)?(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN|N)?\s*[-\u2013]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN|N)?\s*$/i;
    function parseTaTime(h, m, suffix, fallbackSuffix) {
      var hour = Number(h), minute = m ? Number(m) : 0;
      if (hour > 12 || hour < 0 || minute > 59) return null;
      var sfx = (suffix || fallbackSuffix || '').toUpperCase();
      if (sfx === 'NN' || sfx === 'N') sfx = 'PM';
      if (sfx === 'AM') hour = hour % 12;             // 12AM = 0
      else if (sfx === 'PM') hour = (hour % 12) + 12; // 12PM = 12
      // no suffix at all: read as 24-hour time
      return hour + minute / 60;
    }
    function taRangeHours(text) {
      var m = TA_RANGE_RE.exec(String(text || ''));
      if (!m) return null;
      var start = parseTaTime(m[1], m[2], m[3], m[6]);
      var end = parseTaTime(m[4], m[5], m[6], m[3]);
      if (start === null || end === null) return null;
      var diff = end - start;
      if (diff < 0) diff += 24;                       // overnight shift, e.g. 11PM-6AM
      return Math.round(diff * 100) / 100;
    }
    function hasAssignedStation(row) {
      if (!row || row.type !== 'crew') return false;
      var hasCrew = !!(String(row.name || '').trim() || String(row.person || '').trim());
      var hasStation = !!String(row.role || '').trim();
      return hasCrew && hasStation;
    }

    /* Crew hours follow their TA range only when both a crew member and a station/position are assigned; each section total is the sum of its crew hours. Returns true if anything changed. */
    function recomputeHours() {
      var changed = false, sectionIdx = -1, sectionSum = 0;
      function closeSection() {
        if (sectionIdx < 0) return;
        var total = Math.round(sectionSum * 100) / 100;
        if (Number(data[sectionIdx].hrs) !== total) { data[sectionIdx].hrs = total; changed = true; }
      }
      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        if (row.type === 'section') {
          closeSection();
          sectionIdx = i; sectionSum = 0;
        } else if (row.type === 'crew') {
          if (!hasAssignedStation(row)) {
            if (Number(row.hrs) !== 0 || row.hrs === '' || row.hrs === undefined || row.hrs === null) {
              row.hrs = 0;
              changed = true;
            }
          } else {
            var h = taRangeHours(row.ta);
            if (h !== null && Number(row.hrs) !== h) { row.hrs = h; changed = true; }
            var v = parseFloat(row.hrs);
            if (!isNaN(v)) sectionSum += v;
          }
        }
      }
      closeSection();
      return changed;
    }
    function isOvertimeHours(hrs) {
      var n = parseFloat(hrs);
      return !isNaN(n) && n >= 9;
    }

    function updateHoursCells() {
      var cells = els.tbody.querySelectorAll('[data-key="hrs"]');
      for (var i = 0; i < cells.length; i++) {
        var tr = cells[i].closest('tr');
        var idx = tr ? Number(tr.dataset.i) : -1;
        if (!data[idx]) continue;
        var text = String(data[idx].hrs === undefined || data[idx].hrs === null ? '' : data[idx].hrs);
        if (cells[i].textContent !== text) cells[i].textContent = text;
        if (data[idx].type === 'crew') {
          var ot = isOvertimeHours(data[idx].hrs);
          var td = cells[i].closest('td.crew-hrs');
          if (td) {
            td.classList.toggle('is-overtime', ot);
            td.classList.toggle('text-danger', ot);
          }
          cells[i].title = ot ? 'Overtime (9+ hours) — calculated from the crew TA times' : 'Calculated from the crew TA times';
        }
      }
    }

    /* ===== TA time picker: choose time in and time out from 12AM to 11PM ===== */
    var taTarget = null;   // { i: row index, cell: element that opened the picker }
    function taHourLabel(h) {
      if (h === 0) return '12AM';
      if (h < 12) return h + 'AM';
      if (h === 12) return '12NN';
      return (h - 12) + 'PM';
    }
    function taFormat(start, end) { return taHourLabel(start) + '-' + taHourLabel(end); }
    function taText(start, end) {
      var label = els.taLabel.value;
      return (label ? label + ' ' : '') + taFormat(start, end);
    }
    function taLabelOf(text) {
      var m = /^\s*(OPEN|MID|CLOSE)\s+/i.exec(String(text || ''));
      return m ? m[1].toUpperCase() : '';
    }
    function taWholeHours(text) {
      var m = TA_RANGE_RE.exec(String(text || ''));
      if (!m) return null;
      var start = parseTaTime(m[1], m[2], m[3], m[6]);
      var end = parseTaTime(m[4], m[5], m[6], m[3]);
      if (start === null || end === null) return null;
      return { start: Math.floor(start), end: Math.floor(end) };
    }
    function taFillList(sel, selected) {
      var html = '';
      for (var h = 0; h < 24; h++) html += '<option value="' + h + '">' + taHourLabel(h) + '</option>';
      sel.innerHTML = html;
      sel.value = String(selected);
    }
    function taUpdatePreview() {
      var a = Number(els.taIn.value), b = Number(els.taOut.value);
      if (a === b) {
        els.taPreview.textContent = '';
        els.taError.textContent = 'Time in and time out cannot be the same.';
        els.btnTaSave.disabled = true;
        return;
      }
      var hours = (b - a + 24) % 24;
      els.taPreview.textContent = taText(a, b) + '  ·  ' + hours + ' hour' + (hours === 1 ? '' : 's');
      els.taError.textContent = '';
      els.btnTaSave.disabled = false;
    }
    function taIsOpen() { return els.taOverlay.classList.contains('open'); }
    function openTaPicker(cell, i) {
      var row = data[i];
      if (!row || row.type !== 'crew') return;
      if (!hasScheduleDate()) { UI.toast(NO_DATE_MSG); return; }
      taTarget = { i: i, cell: cell };
      var parts = taWholeHours(row.ta);
      taFillList(els.taIn, parts ? parts.start : 9);
      taFillList(els.taOut, parts ? parts.end : 17);
      els.taLabel.value = taLabelOf(row.ta);
      els.taFor.textContent = (row.role || 'Crew row') + (row.ta ? '  ·  current: ' + row.ta : '');
      els.taOverlay.classList.add('open');
      UI.centerSelected(els.taIn);
      UI.centerSelected(els.taOut);
      fitOverlayToVisibleViewport(els.taOverlay);
      taUpdatePreview();
      requestAnimationFrame(function () { UI.focusIn(UI.control(els.taIn)); });
    }
    function closeTaPicker(restoreFocus) {
      var cell = taTarget && taTarget.cell;
      els.taOverlay.classList.remove('open');
      taTarget = null;
      if (restoreFocus && cell && cell.isConnected) cell.focus();
    }
    function saveTaPicker() {
      if (!taTarget) return;
      var a = Number(els.taIn.value), b = Number(els.taOut.value);
      if (a === b) return;
      var i = taTarget.i, cell = taTarget.cell;
      var text = taText(a, b);
      if (!data[i]) { closeTaPicker(true); return; }
      data[i].ta = text;
      if (cell && cell.isConnected) cell.textContent = text;
      recomputeHours();
      updateHoursCells();
      fitSchedule();
      updateStats();
      if (typeof updateScheduleTargetsUI === 'function') updateScheduleTargetsUI();
      saveData();
      closeTaPicker(true);
    }
    els.taIn.addEventListener('change', taUpdatePreview);
    els.taOut.addEventListener('change', taUpdatePreview);
    els.taLabel.addEventListener('change', taUpdatePreview);
    els.taIn.addEventListener('dblclick', function () { if (!els.btnTaSave.disabled) saveTaPicker(); });
    els.taOut.addEventListener('dblclick', function () { if (!els.btnTaSave.disabled) saveTaPicker(); });
    els.btnTaSave.addEventListener('click', saveTaPicker);
    $('btnTaCancel').addEventListener('click', function () { closeTaPicker(true); });
    $('btnTaClose').addEventListener('click', function () { closeTaPicker(true); });
    els.taOverlay.addEventListener('click', function (e) { if (e.target === els.taOverlay) closeTaPicker(true); });

    function updateStats() {
      var crews = 0, secs = 0, hrs = 0;
      for (var i = 0; i < data.length; i++) {
        var r = data[i];
        if (r.type === 'crew') {
          crews++;
          var h = parseFloat(r.hrs);
          if (!isNaN(h)) hrs += h;
        } else if (r.type === 'section') {
          secs++;
        }
      }
      els.statCrew.textContent = crews;
      els.statHours.textContent = Math.round(hrs * 100) / 100;
      els.statSections.textContent = secs;
      els.badge.textContent = (Math.round(hrs * 100) / 100) + ' total hours';
    }

    /* ===== row actions ===== */
    /* ===== header (section) menu: Delete Group, Delete Item, Move Item, Add Item ===== */
    var secMenu = null;            // open menu element
    var secMenuIndex = null;       // data index of the header the menu belongs to
    var secMenuTrigger = null;     // the ⋮ button that opened it
    var moveSectionIndex = null;   // header whose items are in move mode (6-dot handles)
    var deleteSectionIndex = null; // header whose items are in delete mode (trash buttons)
    var dragState = null;

    // Data indexes of the crew rows that belong to a header (the consecutive crew rows after it).
    function sectionItemIndexes(si) {
      var out = [];
      if (si < 0 || !data[si] || data[si].type !== 'section') return out;
      for (var k = si + 1; k < data.length && data[k].type === 'crew'; k++) out.push(k);
      return out;
    }

    function closeSectionMenu(restoreFocus) {
      if (!secMenu) return;
      var t = secMenuTrigger;
      if (t) { t.setAttribute('aria-expanded', 'false'); t.removeAttribute('aria-controls'); }
      secMenu.remove();
      secMenu = null;
      secMenuIndex = null;
      secMenuTrigger = null;
      if (restoreFocus && t && t.isConnected) t.focus();
    }

    function toggleSectionMenu(si, trigger) {
      if (secMenu && secMenuTrigger === trigger) { closeSectionMenu(true); return; }
      openSectionMenu(si, trigger, 'main');
    }

    function openSectionMenu(si, trigger) {
      closeSectionMenu(false);
      secMenuIndex = si;
      secMenuTrigger = trigger;
      secMenu = document.createElement('div');
      secMenu.className = 'sec-menu';
      secMenu.id = 'sectionMenu';
      trigger.setAttribute('aria-controls', secMenu.id);
      secMenu.setAttribute('role', 'menu');
      secMenu.setAttribute('aria-label', 'Header options');
      document.body.appendChild(secMenu);
      renderSectionMenu();
      trigger.setAttribute('aria-expanded', 'true');
      positionSectionMenu();
      focusSectionMenuItem(0);
    }

    /* The header menu holds header actions only. Deleting a single row is done with
       the trash button on that row, so there is no long item list to scroll inside a
       menu (which used to close on the first touch-scroll on a phone). */
    function renderSectionMenu() {
      if (!secMenu) return;
      secMenu.innerHTML =
        '<button type="button" role="menuitem" data-m="rename">Rename Header</button>' +
        '<button type="button" role="menuitem" data-m="add">Add Item</button>' +
        '<button type="button" role="menuitem" data-m="move">Move Item</button>' +
        '<button type="button" role="menuitem" data-m="delete">Delete Item</button>' +
        '<button type="button" role="menuitem" data-m="delheader">Delete Group</button>';
      secMenu.dataset.view = 'main';
    }

    function positionSectionMenu() {
      if (!secMenu || !secMenuTrigger) return;
      var r = secMenuTrigger.getBoundingClientRect();
      var mw = secMenu.offsetWidth, mh = secMenu.offsetHeight;
      var left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8));
      var top = r.bottom + 4;
      if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
      secMenu.style.left = left + 'px';
      secMenu.style.top = top + 'px';
    }

    function sectionMenuItems() {
      return secMenu ? Array.prototype.slice.call(secMenu.querySelectorAll('[role="menuitem"]')) : [];
    }

    function focusSectionMenuItem(n) {
      var items = sectionMenuItems();
      if (items.length) items[Math.max(0, Math.min(n, items.length - 1))].focus();
    }

    /* The trash button pinned on the left of every row and header: delete in one tap,
       with the same confirmation as before (it announces what is being removed). */
    function handleRowDeleteClick(btn) {
      deleteRow(Number(btn.dataset.i), btn);
    }

    function handleSectionMenuAction(btn) {
      var act = btn.dataset.m;
      var si = secMenuIndex;
      var trigger = secMenuTrigger;
      closeSectionMenu(false);
      if (act === 'delheader') deleteRow(si, trigger);
      else if (act === 'move') startMove(si);
      else if (act === 'delete') startDelete(si);
      else if (act === 'add') addInlineItem(si);
      else if (act === 'rename') renameSectionHeader(si);
    }

    // Header names and Station (role) cells are read-only until a double tap (or Rename Header). Enter saves; leaving locks again.
    var DOUBLE_TAP_EDIT = '.section-title-edit, .crew-role .ce';
    function enableHeaderEdit(el) {
      if (!el || el.getAttribute('contenteditable') === 'true') return;
      el.setAttribute('contenteditable', 'true');
      el.focus();
      // Put the cursor at the end, without highlighting the text.
      var range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      el.addEventListener('keydown', function onKey(ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); el.removeEventListener('keydown', onKey); }
      });
    }
    function renameSectionHeader(si) {
      enableHeaderEdit(document.querySelector('tr.row-section[data-i="' + si + '"] .section-title-edit'));
    }
    // Double tap / double-click on a header name opens it for editing.
    var lastHeaderTap = { el: null, t: 0 };
    els.tbody.addEventListener('dblclick', function (e) {
      var el = e.target.closest && e.target.closest(DOUBLE_TAP_EDIT);
      if (el) { e.preventDefault(); enableHeaderEdit(el); } // no word highlight on double-click
    });
    els.tbody.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch') return;
      var el = e.target.closest && e.target.closest(DOUBLE_TAP_EDIT);
      if (!el) { lastHeaderTap.el = null; return; }
      var now = Date.now();
      if (lastHeaderTap.el === el && now - lastHeaderTap.t < 350) {
        lastHeaderTap.el = null;
        enableHeaderEdit(el);
      } else {
        lastHeaderTap.el = el;
        lastHeaderTap.t = now;
      }
    });

    /* Move Item: 6-dot handles appear on the header's crew rows. Drag, or use Up/Down arrows. */
    /* Delete Item: same pattern as Move Item — the header's rows reveal a trash button
       in the left gutter, and Done puts them away. Nothing is ever hidden behind a
       scrolling menu, so the last item can always be reached on a phone. */
    function startDelete(si) {
      moveSectionIndex = null;
      deleteSectionIndex = si;
      render();
      var first = els.tbody.querySelector('.row-del-btn');
      if (first) first.focus();
    }

    function endDelete() {
      if (deleteSectionIndex === null) return;
      var si = deleteSectionIndex;
      deleteSectionIndex = null;
      render();
      var head = els.tbody.querySelector('tr.row-section[data-i="' + si + '"] .btn-section-menu');
      if (head) head.focus();
    }

    function startMove(si) {
      deleteSectionIndex = null;
      moveSectionIndex = si;
      render();
      var first = els.tbody.querySelector('.drag-handle');
      if (first) first.focus();
    }

    function endMove() {
      if (moveSectionIndex === null) return;
      var si = moveSectionIndex;
      moveSectionIndex = null;
      render();
      var head = els.tbody.querySelector('tr.row-section[data-i="' + si + '"] .btn-section-menu');
      if (head) head.focus();
    }

    // Move the item at data index `from` so it ends at data index `to` (both within its header).
    function reorderItem(from, to) {
      if (from === to) return;
      var item = data.splice(from, 1)[0];
      data.splice(to, 0, item);
      saveData();
      render();
      var h = els.tbody.querySelector('.drag-handle[data-i="' + to + '"]');
      if (h) h.focus();
    }

    function clearDropMarks() {
      var marked = els.tbody.querySelectorAll('.drop-before, .drop-after');
      for (var k = 0; k < marked.length; k++) marked[k].classList.remove('drop-before', 'drop-after');
    }

    var DRAG_START_PX = 5;          // movement before a press becomes a drag
    var justDragged = false;        // swallows the click that follows a real drag

    // The element that scrolls the schedule (so the drag can scroll it near the edges).
    function scrollParentOf(el) {
      var p = el.parentNode;
      while (p && p !== document.body && p !== document.documentElement) {
        var st = getComputedStyle(p);
        if (/(auto|scroll)/.test(st.overflowY) && p.scrollHeight > p.clientHeight) return p;
        p = p.parentNode;
      }
      return window;
    }

    // A floating copy of the row that follows the pointer, so you can see what you are holding.
    function makeDragGhost(tr) {
      var rect = tr.getBoundingClientRect();
      var ghost = document.createElement('table');
      ghost.className = 'schedule-table drag-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = rect.width + 'px';
      var clone = tr.cloneNode(true);
      clone.classList.remove('move-item', 'drag-source', 'drop-before', 'drop-after');
      clone.removeAttribute('data-i');
      var from = tr.children, to = clone.children;
      for (var c = 0; c < from.length && c < to.length; c++) {
        to[c].style.width = from[c].getBoundingClientRect().width + 'px';
      }
      var body = document.createElement('tbody');
      body.appendChild(clone);
      ghost.appendChild(body);
      document.body.appendChild(ghost);
      return { el: ghost, width: rect.width, top: rect.top, left: rect.left };
    }

    function placeDragGhost(d, e) {
      if (!d || !d.ghost) return;
      d.ghost.el.style.transform = 'translate(' + (e.clientX - d.offX) + 'px,' + (e.clientY - d.offY) + 'px)';
    }

    function beginDrag(e) {
      var d = dragState;
      d.pending = false;
      d.ghost = makeDragGhost(d.tr);
      var rect = d.tr.getBoundingClientRect();
      d.offX = e.clientX - rect.left;
      d.offY = e.clientY - rect.top;
      d.scroller = scrollParentOf(d.tr);
      d.tr.classList.add('drag-source');
      var h = d.tr.querySelector('.drag-handle');
      if (h) h.classList.add('dragging');
      document.body.classList.add('is-dragging-row');
      placeDragGhost(d, e);
      d.scrollFrame = requestAnimationFrame(autoScrollDrag);
    }

    // Finds the row under the pointer, within the same header, and marks where the item would land.
    function updateDropTarget(e) {
      clearDropMarks();
      dragState.over = -1;
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var tr = el && el.closest ? el.closest('#tableBody tr.row-crew') : null;
      if (!tr) return;
      var k = Number(tr.dataset.i);
      if (sectionItemIndexes(dragState.section).indexOf(k) === -1) return;   // only within its own header
      var rect = tr.getBoundingClientRect();
      dragState.before = e.clientY < rect.top + rect.height / 2;
      dragState.over = k;
      tr.classList.add(dragState.before ? 'drop-before' : 'drop-after');
    }

    // Scrolls the schedule while the held row is near its top or bottom edge.
    function autoScrollDrag() {
      var d = dragState;
      if (!d || !d.ghost) return;
      d.scrollFrame = requestAnimationFrame(autoScrollDrag);
      if (!d.lastE) return;
      var scroller = d.scroller;
      var box = scroller === window ? {top:0, bottom:window.innerHeight} : scroller.getBoundingClientRect();
      var step = d.lastE.clientY < box.top + 60 ? -12 : d.lastE.clientY > box.bottom - 60 ? 12 : 0;
      if (!step) return;
      if (scroller === window) window.scrollBy(0, step); else scroller.scrollTop += step;
      updateDropTarget(d.lastE);
    }

    els.tbody.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || moveSectionIndex === null) return;
      var tr = e.target.closest && e.target.closest('tr.row-crew.move-item');
      if (!tr) return;
      // Buttons and the delete control keep their own clicks; everything else on the row can be held.
      if (!e.target.closest('.drag-handle') && e.target.closest('button, .btn-row-del')) return;
      dragState = { pending: true, tr: tr, from: Number(tr.dataset.i), section: moveSectionIndex, over: -1, before: true,
                    sx: e.clientX, sy: e.clientY, ghost: null, offX: 0, offY: 0, scroller: window, lastE: null };
    });

    document.addEventListener('pointermove', function (e) {
      if (!dragState) return;
      if (dragState.pending) {
        if (Math.abs(e.clientX - dragState.sx) < DRAG_START_PX && Math.abs(e.clientY - dragState.sy) < DRAG_START_PX) return;
        beginDrag(e);
      }
      dragState.lastE = e;
      placeDragGhost(dragState, e);
      updateDropTarget(e);
    });

    function endDrag(commit) {
      var d = dragState;
      dragState = null;
      if (!d) return;
      if (d.scrollFrame) cancelAnimationFrame(d.scrollFrame);
      if (d.pending) return;                           // a click, not a drag
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 0);
      if (d.ghost) d.ghost.el.remove();
      d.tr.classList.remove('drag-source');
      var h = d.tr.querySelector('.drag-handle');
      if (h) h.classList.remove('dragging');
      document.body.classList.remove('is-dragging-row');
      clearDropMarks();
      if (!commit || d.over < 0) return;
      var p = d.before ? d.over : d.over + 1;          // insertion point in the current order
      var to = p > d.from ? p - 1 : p;
      reorderItem(d.from, to);
    }
    document.addEventListener('pointerup', function () { endDrag(true); });
    document.addEventListener('pointercancel', function () { endDrag(false); });

    // Swallow the click that a real drag produces, so the held row does not open its picker.
    document.addEventListener('click', function (e) {
      if (!justDragged) return;
      justDragged = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);

    // Keyboard: Up/Down on a handle moves the item within its header; Escape ends move mode.
    els.tbody.addEventListener('keydown', function (e) {
      if (e.target.classList && e.target.classList.contains('crew-input') && (e.key === 'ArrowDown' || e.key === 'Enter') && !crewPick.open) {
        e.preventDefault();
        openCrewPick(e.target, e.key === 'Enter' ? e.target.value.trim() : ''); // Enter carries the typed text into the search
        return;
      }
      if (e.target.classList && e.target.classList.contains('drag-handle') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        var from = Number(e.target.dataset.i);
        var items = sectionItemIndexes(moveSectionIndex);
        var pos = items.indexOf(from);
        var next = pos + (e.key === 'ArrowUp' ? -1 : 1);
        if (pos >= 0 && next >= 0 && next < items.length) reorderItem(from, items[next]);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (secMenu) { closeSectionMenu(true); e.preventDefault(); return; }
      if (deleteSectionIndex !== null && !els.modalOverlay.classList.contains('open') && !els.deleteOverlay.classList.contains('open')) {
        endDelete();
        e.preventDefault();
        return;
      }
      if (moveSectionIndex !== null && !els.modalOverlay.classList.contains('open') && !els.deleteOverlay.classList.contains('open')) {
        endMove();
        e.preventDefault();
      }
    });

    // The trash button on a row/header: delete straight from the schedule.
    document.addEventListener('click', function (e) {
      var del = e.target.closest && e.target.closest('.row-del-btn');
      if (del) { e.preventDefault(); handleRowDeleteClick(del); }
    });

    // Menu: clicks on items, outside clicks, arrow keys, and close on scroll or resize.
    document.addEventListener('click', function (e) {
      var item = e.target.closest && e.target.closest('.sec-menu [data-m]');
      if (item) { handleSectionMenuAction(item); return; }
      if (secMenu && !e.target.closest('.sec-menu') && !e.target.closest('.btn-section-menu')) closeSectionMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (!secMenu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      var items = sectionMenuItems();
      var idx = items.indexOf(document.activeElement);
      focusSectionMenuItem(e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx <= 0 ? items.length - 1 : idx - 1));
    });
    window.addEventListener('resize', function () { closeSectionMenu(false); });
    window.addEventListener('scroll', function () { closeSectionMenu(false); }, true);

    // Crew rows under a section: the consecutive crew rows that follow it.
    function sectionChildCount(index) {
      var n = 0;
      for (var k = index + 1; k < data.length && data[k].type === 'crew'; k++) n++;
      return n;
    }

    function deleteRow(i, trigger) {
      var row = data[i];
      if (!row || row.type === 'colheader') return;
      pendingDeleteRow = row;
      deleteTrigger = trigger || document.activeElement;
      var section = row.type === 'section';
      var label = row.name || row.role || (section ? 'this section' : 'this row');
      var children = section ? sectionChildCount(data.indexOf(row)) : 0;
      els.deleteTitle.textContent = section ? 'Delete section?' : 'Delete crew row?';
      els.deleteMessage.textContent = 'Delete "' + label + '"?';
      els.deleteNote.textContent = section
        ? (children
            ? 'Its ' + children + ' crew row' + (children === 1 ? '' : 's') + ' will also be removed from the schedule.'
            : 'This section has no crew rows.')
        : 'This row will be removed from the schedule.';
      els.deleteOverlay.classList.add('open');
      fitOverlayToVisibleViewport(els.deleteOverlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (els.deleteOverlay.classList.contains('open')) $('btnDeleteCancel').focus();
      });
    }

    function closeDeleteConfirmation(restoreFocus) {
      if (!els.deleteOverlay.classList.contains('open')) return;
      els.deleteOverlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var trigger = deleteTrigger;
      pendingDeleteRow = null;
      pendingDirectoryKey = null;
      pendingEventDelete = null;
      deleteTrigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus();
    }

    function confirmDeleteRow() {
      var index = data.indexOf(pendingDeleteRow);
      var directoryKey = pendingDirectoryKey;
      var eventDelete = pendingEventDelete;
      closeDeleteConfirmation(false);
      if (eventDelete) {
        if (window.ManagerCalendarEvents) {
          window.ManagerCalendarEvents.deleteEvent(eventDelete.date, eventDelete.id).catch(function (err) {
            console.error(err);
          });
        }
        return;
      }
      if (directoryKey) { removeDirectoryPerson(directoryKey); return; }
      if (index < 0) return;
      // A section takes its crew rows with it, like a header and its sub-items.
      var count = data[index].type === 'section' ? 1 + sectionChildCount(index) : 1;
      data.splice(index, count);
      saveData();
      render();
      var buttons = els.tbody.querySelectorAll('.btn-row-del');
      var next = null;
      for (var i = 0; i < buttons.length; i++) {
        if (Number(buttons[i].dataset.i) >= index) { next = buttons[i]; break; }
      }
      (next || buttons[buttons.length - 1] || els.search).focus();
    }

    /* ===== add group: name + items, with a live hours preview per item ===== */

    /* ===== add group: name + items, with a live hours preview per item ===== */
    // Reads "5AM-11AM", "7AM-12NN", "10:30PM-2AM" and returns the hours between them (overnight allowed), or null.
    function parseGroupTime(text) {
      var m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN)\s*-\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|NN)\s*$/i.exec(String(text || ''));
      if (!m) return null;
      function toMin(h, mi, ap) {
        h = Number(h); mi = Number(mi || 0); ap = ap.toUpperCase();
        if (h < 1 || h > 12 || mi > 59) return null;
        if (ap === 'NN') return h === 12 ? 12 * 60 + mi : null;
        if (ap === 'AM') return (h % 12) * 60 + mi;
        return (h % 12 + 12) * 60 + mi;
      }
      var a = toMin(m[1], m[2], m[3]), b = toMin(m[4], m[5], m[6]);
      if (a === null || b === null) return null;
      var diff = (b - a + 1440) % 1440;
      if (diff === 0) return null;
      return Math.round(diff / 60 * 100) / 100;
    }
    function groupHoursText(h) { return h + (h === 1 ? ' hr' : ' hrs'); }
    function updateGroupItemHours(rowEl) {
      var t = rowEl.querySelector('.gi-time').value;
      var out = rowEl.querySelector('.gi-hrs');
      var h = parseGroupTime(t);
      if (!t.trim()) { out.textContent = 'Enter time'; out.className = 'gi-hrs gi-hint col-start-2 whitespace-nowrap text-xs font-normal text-ink-3'; return; }
      if (h === null) { out.textContent = 'Check time, e.g. 5AM-11AM'; out.className = 'gi-hrs gi-bad col-start-2 whitespace-nowrap text-xs font-semibold text-danger'; return; }
      out.textContent = 'Total: ' + groupHoursText(h); out.className = 'gi-hrs gi-ok col-start-2 whitespace-nowrap text-xs font-semibold text-success';
    }
    function addGroupItemRow(name, time) {
      var row = document.createElement('div');
      row.className = 'group-item-row grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1.5 rounded border border-line bg-white p-2';
      row.innerHTML = '<input type="text" class="field-input gi-name border-line bg-white text-ink placeholder:text-ink-3 col-span-full ui-field" placeholder="Item name" aria-label="Item name" />' +
        '<input type="text" class="field-input gi-time border-line bg-white text-ink placeholder:text-ink-3 ui-field" placeholder="5AM-11AM" aria-label="Item time" />' +
        '<span class="gi-hrs col-start-2 whitespace-nowrap text-xs font-semibold"></span>' +
        '<button type="button" class="btn btn-secondary btn-icon gi-del border-line bg-white text-ink hover:bg-gray-100 col-start-3 p-0 text-base ui-action" aria-label="Remove item">&times;</button>';
      row.querySelector('.gi-name').value = name || '';
      row.querySelector('.gi-time').value = time || '';
      $('groupItemList').appendChild(row);
      updateGroupItemHours(row);
      row.querySelector('.gi-name').focus();
    }
    // Returns {items} or {error}. Errors are shown inside the dialog, not in a browser alert.
    function collectGroupItems() {
      var out = [];
      var rows = $('groupItemList').querySelectorAll('.group-item-row');
      for (var i = 0; i < rows.length; i++) {
        var name = rows[i].querySelector('.gi-name').value.trim();
        var time = rows[i].querySelector('.gi-time').value.trim();
        if (!name && !time) continue;
        if (!name) return { error: 'Each item needs a name.' };
        var h = parseGroupTime(time);
        if (h === null) return { error: 'Check the time for "' + name + '". Use a format like 5AM-11AM.' };
        out.push({ name: name, ta: time, hrs: h });
      }
      return { items: out };
    }
    $('groupItemList').addEventListener('focusin', function (e) {
      // Wait for the on-screen keyboard to finish opening, then bring the field into view.
      var el = e.target;
      setTimeout(function () { if (el.isConnected) el.scrollIntoView({ block: 'nearest' }); }, 300);
    });
    $('groupItemList').addEventListener('input', function (e) {
      if (e.target.classList.contains('gi-time')) updateGroupItemHours(e.target.closest('.group-item-row'));
    });
    $('groupItemList').addEventListener('click', function (e) {
      var b = e.target.closest('.gi-del');
      if (b) b.closest('.group-item-row').remove();
    });

    /* ===== add row modal ===== */
    /* Section Add Item: insert a blank row after the section's last crew row; user sets TA time before picking crew. */
    function addInlineItem(si) {
      if (!data[si] || data[si].type !== 'section') return;
      var pos = si + 1;
      for (var j = si + 1; j < data.length; j++) {
        if (data[j].type === 'section') break;
        pos = j + 1;
      }
      data.splice(pos, 0, { type: 'crew', name: '', isCC: false, role: '', ta: '', osco: '', hrs: '', meal: 'B' });
      saveData();
      render();
      var tr = els.tbody.querySelector('tr.row-crew[data-i="' + pos + '"]');
      if (!tr) return;
      tr.scrollIntoView({ block: 'nearest' });
      var taCell = tr.querySelector('.ta-pick');
      if (taCell) taCell.focus();
    }

    function openModal(type, selectedSectionIndex) {
      currentModalType = type;
      els.modalOverlay.classList.add('open');
      fitOverlayToVisibleViewport(els.modalOverlay);
      els.crewFields.classList.toggle('hidden', type !== 'crew');
      els.modalTitle.textContent = type === 'crew' ? 'Add Crew Row' : 'Add Group';
      els.modalSave.textContent = type === 'crew' ? 'Add Row' : 'Add Group';
      resetForm();
      els.modalBody.scrollTop = 0;

      if (type === 'crew') {
        var sel = els.inputSection;
        var opts = '<option value="-1">End of Table</option>';
        for (var i = 0; i < data.length; i++) {
          if (data[i].type === 'section') {
            opts += '<option value="' + i + '">' + esc(data[i].name || '(section row ' + (i + 1) + ')') + '</option>';
          }
        }
        sel.innerHTML = opts;
        if (selectedSectionIndex !== undefined && selectedSectionIndex !== null) {
          sel.value = String(selectedSectionIndex);
        }
        requestAnimationFrame(function () { els.inputName.focus(); });
      }
      closeSidebar();
    }

    function closeModal() {
      els.modalOverlay.classList.remove('open');
    }

    function resetForm() {
      els.inputName.value = '';
      els.inputIsCC.checked = false;
      els.inputRole.value = '';
      els.inputTA.value = '';
      els.inputOSCO.value = '';
      els.inputHours.value = '';
      els.inputMeal.value = 'B';
    }

    function saveRow() {
      if (currentModalType === 'crew') {
        var name = els.inputName.value.trim();
        var role = els.inputRole.value.trim();
        if (!name && !role) { UI.alert('Please enter at least a crew name or a position.', 'Crew row needs a name'); return; }
        if (!hasScheduleDate()) { UI.toast(NO_DATE_MSG); return; }
        var row = {
          type: 'crew', name: name,
          isCC: els.inputIsCC.checked,
          role: role,
          ta: els.inputTA.value.trim(),
          osco: els.inputOSCO.value.trim(),
          hrs: els.inputHours.value.trim(),
          meal: els.inputMeal.value.trim() || 'B'
        };
        var si = Number(els.inputSection.value);
        if (si === -1) {
          data.push(row);
        } else {
          var pos = si + 1;
          for (var j = si + 1; j < data.length; j++) {
            if (data[j].type === 'section') break;
            pos = j + 1;
          }
          data.splice(pos, 0, row);
        }
      }
      saveData();
      closeModal();
      render();
    }

    /* ===== add group (native dialog) ===== */
    function showGroupError(msg) {
      var p = $('groupError');
      p.textContent = msg || '';
      p.hidden = !msg;
    }
    function openGroupDialog() {
      var d = $('groupDialog');
      if (!d.open) d.showModal();
      $('groupNameInput').value = '';
      if ($('groupTypeSelect')) $('groupTypeSelect').value = '';
      $('groupItemList').innerHTML = '';
      var body = d.querySelector('.group-dialog-body');
      if (body) body.scrollTop = 0;
      showGroupError('');
      addGroupItemRow('', '');
      $('groupNameInput').focus();
    }
    function closeGroupDialog() {
      var d = $('groupDialog');
      if (d.open) d.close();
    }
    function saveGroup() {
      var sname = $('groupNameInput').value.trim();
      if (!sname) { showGroupError('Enter a group name.'); $('groupNameInput').focus(); return; }
      var typeSel = $('groupTypeSelect');
      var stype = typeSel ? String(typeSel.value || '').trim().toUpperCase() : '';
      if (!stype) {
        showGroupError('Choose a section type.');
        if (typeSel) UI.focusIn(UI.control(typeSel));
        return;
      }
      var res = collectGroupItems();
      if (res.error) { showGroupError(res.error); return; }
      if (!res.items.length) { showGroupError('Add at least one item.'); return; }
      var total = 0;
      res.items.forEach(function (it) { total += it.hrs; });
      data.push({ type: 'section', name: sname, sectionType: stype, hrs: Math.round(total * 100) / 100 });
      res.items.forEach(function (it) {
        data.push({ type: 'crew', name: '', isCC: false, role: it.name, ta: it.ta, osco: '', hrs: it.hrs, meal: 'B' });
      });
      saveData();
      closeGroupDialog();
      render();
    }

    /* ===== image export (lazy-loaded html2canvas) ===== */
    var h2cLoader = null;
    function loadHtml2canvas() {
      if (window.html2canvas) return Promise.resolve(window.html2canvas);
      if (!h2cLoader) {
        h2cLoader = new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
          s.async = true;
          s.onload = function () { resolve(window.html2canvas); };
          s.onerror = function () { h2cLoader = null; reject(new Error('Failed to load html2canvas')); };
          document.head.appendChild(s);
        });
      }
      return h2cLoader;
    }

    function buildCrewScheduleImageExport() {
      recomputeHours();
      var dateStr = '—';
      var dayStr = '—';
      var rawDate = String(headerData.date || '').trim();
      var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
      if (dm) {
        var dObj = new Date(+dm[1], +dm[2] - 1, +dm[3]);
        dateStr = dObj.toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
        dayStr = dObj.toLocaleDateString('en-US', { weekday: 'long' });
      }

      var bodyRowsHtml = '';
      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        if (!row || row.type === 'colheader') continue;
        if (row.type === 'section') {
          bodyRowsHtml += '<tr>' +
            '<td class="c-blu a-l bl">' + esc(row.name || '') + '</td>' +
            '<td class="c-blu"></td>' +
            '<td class="c-blu"></td>' +
            '<td class="c-blu"></td>' +
            '<td class="c-blu a-r">' + esc(row.hrs !== undefined && row.hrs !== null ? String(row.hrs) : '') + '</td>' +
            '<td class="c-blu"></td>' +
            '</tr>';
          continue;
        }
        if (row.type === 'crew') {
          var posCode = posCodeFor(row) || row.osco || '';
          var isCcRow = !!row.isCC || posCode === 'CC';
          var ot = isOvertimeHours(row.hrs);
          bodyRowsHtml += '<tr>' +
            '<td class="a-c t-bold bl' + (isCcRow ? ' t-role-red' : '') + '">' + esc(row.name || '') + '</td>' +
            '<td class="t-role-red a-l">' + esc(row.role || '') + '</td>' +
            '<td class="a-c">' + esc(row.ta || '') + '</td>' +
            '<td class="a-c' + (posCode === 'CC' ? ' t-role-red t-bold' : '') + '">' + esc(posCode) + '</td>' +
            '<td class="a-r t-bold' + (ot ? ' t-red' : '') + '">' + esc(row.hrs !== undefined && row.hrs !== null ? String(row.hrs) : '') + '</td>' +
            '<td class="a-l t-bold">' + esc(row.meal || '') + '</td>' +
            '</tr>';
        }
      }

      var colGroup =
        '<colgroup>' +
          '<col style="width:120px">' +
          '<col style="width:152px">' +
          '<col style="width:76px">' +
          '<col style="width:52px">' +
          '<col style="width:36px">' +
          '<col style="width:38px">' +
        '</colgroup>';

      var rowsHtml = '' +
        '<tr>' +
          '<td class="a-r t-italic bt bl">DATE:</td>' +
          '<td class="a-l t-italic bt">' + esc(dateStr) + '</td>' +
          '<td colspan="4" rowspan="2" class="no-b" style="vertical-align:bottom;padding-bottom:2px"><div class="full-sched-title" style="text-align:right">MABINI BATANGAS - 957</div></td>' +
        '</tr>' +
        '<tr>' +
          '<td class="a-r t-italic bl">Day:</td>' +
          '<td class="a-l t-italic">' + esc(dayStr) + '</td>' +
        '</tr>' +
        '<tr><td class="a-l t-bold bl">MIC OPEN</td><td class="a-l t-red">' + esc(headerData.micOpen || '') + '</td><td colspan="4" class="no-b"></td></tr>' +
        '<tr><td class="a-l t-bold bl">CM OPEN</td><td class="a-l t-red">' + esc(headerData.cmOpen || '') + '</td><td colspan="4" class="no-b"></td></tr>' +
        '<tr><td class="a-l t-bold bl">MIC CLOSE</td><td class="a-l t-red">' + esc(headerData.micClose || '') + '</td><td colspan="4" class="no-b"></td></tr>' +
        '<tr><td class="a-l t-bold bl">CM CLOSE</td><td class="a-l t-red">' + esc(headerData.cmClose || '') + '</td><td colspan="4" class="no-b bb"></td></tr>' +
        '<tr>' +
          '<td class="c-yel a-l t-bold bl">NAME OF CREW</td>' +
          '<td class="c-yel"></td>' +
          '<td class="c-yel a-c t-bold">TA</td>' +
          '<td class="c-yel a-c t-bold">POSCOD</td>' +
          '<td class="c-yel a-c t-bold">HRS.</td>' +
          '<td class="c-yel a-c t-bold">MEAL</td>' +
        '</tr>' +
        bodyRowsHtml;

      var wrap = document.createElement('div');
      wrap.className = 'full-sched-export';
      wrap.style.cssText = 'position:absolute;left:-99999px;top:0;width:502px;background:#fff;padding:12px 14px;';
      wrap.innerHTML = '<table class="full-sched-tbl" style="width:474px">' + colGroup + '<tbody>' + rowsHtml + '</tbody></table>';
      return wrap;
    }

    async function previewImage() {
      captureFilePrefix = 'crew-schedule-';
      if ($('btnPreviewXlsx')) $('btnPreviewXlsx').classList.add('hidden');
      closeSidebar();
      var overlay = els.previewOverlay;
      var loading = els.previewLoading;
      var img = els.previewImg;
      var info = els.previewInfo;

      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      loading.innerHTML = LOADING_HTML;
      loading.classList.remove('hidden');
      img.classList.add('hidden');
      img.removeAttribute('src');
      info.textContent = '';
      capturedDataURL = null;

      var clone = null;
      try {
        var h2c = await loadHtml2canvas();
        clone = buildCrewScheduleImageExport();
        document.body.appendChild(clone);
        // let layout settle before capture (2 frames ≈ one paint, faster than a fixed timeout)
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });

        var canvas = await h2c(clone, {
          scale: printExportScale(clone, 4),
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false
        });

        capturedDataURL = canvas.toDataURL('image/png');
        img.width = canvas.width;
        img.height = canvas.height;
        img.style.aspectRatio = canvas.width + " / " + canvas.height;
        img.src = capturedDataURL;
        img.classList.remove('hidden');
        loading.classList.add('hidden');

        var sizeKB = Math.round(capturedDataURL.length * 3 / 4 / 1024);
        info.textContent = canvas.width + ' × ' + canvas.height + ' px  ·  PNG  ·  ~' + sizeKB + ' KB';
      } catch (err) {
        loading.innerHTML = '<span style="color:#e03131;font-weight:600;">Error generating image</span>';
        console.error(err);
      } finally {
        if (clone && clone.parentNode) clone.parentNode.removeChild(clone);
      }
    }

    function isFixedScheduleRow(row, secName) {
      var s = String(secName || '').trim().toUpperCase();
      var r = String((row && row.role) || '').trim().toUpperCase();
      var p = String(posCodeFor(row) || (row && row.osco) || '').trim().toUpperCase();
      return s === 'MARKETING' || s === 'MAINTENANCE' || r === 'GEL' || r.indexOf('MAINTENANCE') !== -1 || p === 'GEL';
    }

    function crewHourMap(row, secName) {
      var map = {};
      if (!hasAssignedStation(row)) return map;
      var t = taWholeHours(row && row.ta);
      if (!t) return map;
      var fixedRow = isFixedScheduleRow(row, secName);
      var start = t.start;
      var end = t.end <= t.start ? t.end + 24 : t.end;
      for (var k = start; k < end; k++) {
        var h = k % 24;
        var isFixedHour = fixedRow || h === 5 || h === 22;
        map[h] = isFixedHour ? 0 : 1;
      }
      return map;
    }

    function fmtPhp(v) {
      return 'Php' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function computeScheduleMetrics() {
      var totalProjHrs = new Array(24).fill(0);
      var varProjHrs = new Array(24).fill(0);
      var actualVarHrs = new Array(24).fill(0);
      var totalVarHrs = 0;
      var totalFixedHrs = 0;
      var curSectionName = '';

      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        if (!row || row.type === 'colheader') continue;
        if (row.type === 'section') {
          curSectionName = row.name || '';
          continue;
        }
        if (row.type === 'crew') {
          var map = crewHourMap(row, curSectionName);
          for (var h = 0; h < 24; h++) {
            var val = map[h];
            if (val !== undefined) {
              totalProjHrs[h] += 1;
              if (val === 1) {
                varProjHrs[h] += 1;
                actualVarHrs[h] += 1;
                totalVarHrs += 1;
              } else {
                totalFixedHrs += 1;
              }
            }
          }
        }
      }

      var totalCrewHrs = totalVarHrs + totalFixedHrs;
      var rawNs = headerData && headerData.targetNs !== undefined ? String(headerData.targetNs).trim() : '';
      var hasTargetNs = rawNs !== '' && isFinite(Number(rawNs)) && Number(rawNs) >= 0;
      var targetNs = hasTargetNs ? Number(rawNs) : 0;
      var targetGs = hasTargetNs ? targetNs * 1.12 : null;

      var hourlyGcRaw = normalizeHourlyGc(headerData && headerData.hourlyGc);
      var hourlyGcDisplay = new Array(24);
      var targetGc = 0;
      for (var hh = 0; hh < 24; hh++) {
        var gVal = hourlyGcRaw[hh] !== '' ? Number(hourlyGcRaw[hh]) : 0;
        if (!isFinite(gVal) || gVal < 0) gVal = 0;
        targetGc += gVal;
        hourlyGcDisplay[hh] = gVal;
      }

      var aveCheck = (hasTargetNs && targetGc > 0) ? (targetNs / targetGc) : null;
      var gcpchVar = totalVarHrs > 0 ? (targetGc / totalVarHrs) : 0;
      var gcpchComb = totalCrewHrs > 0 ? (targetGc / totalCrewHrs) : 0;

      var hourlyGcpchComb = new Array(24);
      for (var hc = 0; hc < 24; hc++) {
        hourlyGcpchComb[hc] = totalProjHrs[hc] > 0 ? (hourlyGcDisplay[hc] / totalProjHrs[hc]).toFixed(1) : '-';
      }

      var projAcr = 75;
      var projLabor = totalCrewHrs * projAcr;
      var projLaborPct = (hasTargetNs && targetNs > 0) ? (projLabor / targetNs) * 100 : null;

      return {
        totalProjHrs: totalProjHrs,
        varProjHrs: varProjHrs,
        actualVarHrs: actualVarHrs,
        totalVarHrs: totalVarHrs,
        totalFixedHrs: totalFixedHrs,
        totalCrewHrs: totalCrewHrs,
        hasTargetNs: hasTargetNs,
        targetNs: targetNs,
        targetGs: targetGs,
        hourlyGcRaw: hourlyGcRaw,
        hourlyGcDisplay: hourlyGcDisplay,
        targetGc: targetGc,
        aveCheck: aveCheck,
        gcpchVar: gcpchVar,
        gcpchComb: gcpchComb,
        hourlyGcpchComb: hourlyGcpchComb,
        projAcr: projAcr,
        projLabor: projLabor,
        projLaborPct: projLaborPct
      };
    }

    function formatHourLabel(h) {
      if (h === 0) return '12AM';
      if (h < 12) return h + 'AM';
      if (h === 12) return '12NN';
      return (h - 12) + 'PM';
    }
    function isPeakHourIndex(idx) {
      return (idx >= 7 && idx <= 8) || (idx >= 11 && idx <= 13) || (idx >= 16 && idx <= 18);
    }

    function buildHourlyGcGrid() {
      var grid = $('targetsHourlyGrid');
      if (!grid || grid.childElementCount === 24) return;
      var html = '';
      for (var h = 0; h < 24; h++) {
        var lbl = formatHourLabel(h);
        html += '<label class="gc-hour-cell">' +
          '<span class="gc-hour-lbl' + (isPeakHourIndex(h) ? ' is-peak' : '') + '">' + lbl + '</span>' +
          '<input type="number" min="0" step="1" inputmode="numeric" class="gc-hour-input" data-gc-hour="' + h + '" placeholder="0" aria-label="Projected GC for ' + lbl + '" autocomplete="off">' +
          '<span class="gc-hour-gcpch" data-gcpch-hour="' + h + '" title="Projected GCPCH Combined = Hour GC ÷ Total Projected Hrs">—</span>' +
        '</label>';
      }
      grid.innerHTML = html;
    }

    function syncScheduleTargetsInputs() {
      headerData = normalizeHeaderData(headerData);
      var nsEl = $('inputTargetNs');
      if (nsEl && document.activeElement !== nsEl) {
        nsEl.value = headerData.targetNs || '';
      }
      var grid = $('targetsHourlyGrid');
      if (grid) {
        for (var h = 0; h < 24; h++) {
          var inp = grid.querySelector('input[data-gc-hour="' + h + '"]');
          if (inp && document.activeElement !== inp) {
            inp.value = headerData.hourlyGc[h] || '';
          }
        }
      }
      updateScheduleTargetsUI();
    }

    function updateScheduleTargetsUI() {
      var m = computeScheduleMetrics();
      var gsText = m.hasTargetNs ? fmtPhp(m.targetGs) : '-';
      var gcText = m.targetGc.toLocaleString('en-US');
      var acText = m.aveCheck !== null ? fmtPhp(m.aveCheck) : (m.hasTargetNs && m.targetGc === 0 ? '#DIV/0!' : '-');
      var laborText = fmtPhp(m.projLabor);
      var laborPctText = m.projLaborPct !== null ? (m.projLaborPct.toFixed(2) + '%') : '-';

      var dayBadge = $('targetsActiveDayBadge');
      if (dayBadge) {
        var dk = String((headerData && headerData.date) || activeScheduleDate || '').trim();
        var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dk);
        if (dm) {
          var dObj = new Date(+dm[1], +dm[2] - 1, +dm[3]);
          dayBadge.textContent = dObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        } else {
          dayBadge.textContent = 'No date selected';
        }
      }

      if ($('calcTargetGs')) $('calcTargetGs').textContent = gsText;
      if ($('calcTargetGc')) $('calcTargetGc').textContent = gcText;
      if ($('calcAveCheck')) $('calcAveCheck').textContent = acText;
      if ($('calcHoursSplit')) $('calcHoursSplit').textContent = m.totalVarHrs.toFixed(2) + ' + ' + m.totalFixedHrs.toFixed(2) + ' = ' + m.totalCrewHrs.toFixed(2);
      if ($('calcGcpchSplit')) $('calcGcpchSplit').textContent = m.gcpchVar.toFixed(2) + ' / ' + m.gcpchComb.toFixed(2);
      if ($('calcProjLaborFull')) $('calcProjLaborFull').textContent = laborText + ' (' + laborPctText + ')';

      var grid = $('targetsHourlyGrid');
      if (grid) {
        for (var h = 0; h < 24; h++) {
          var badge = grid.querySelector('[data-gcpch-hour="' + h + '"]');
          if (badge) {
            var v = m.hourlyGcpchComb[h];
            badge.textContent = v && v !== '-' ? ('GC/H ' + v) : '—';
          }
        }
      }
    }

    function initScheduleTargetsSection() {
      buildHourlyGcGrid();
      setScheduleSubView('grid');

      var tabGrid = $('tabScheduleGrid');
      if (tabGrid) tabGrid.addEventListener('click', function () { showView('schedule'); });
      var tabTargets = $('tabScheduleTargets');
      if (tabTargets) tabTargets.addEventListener('click', function () { showView('targets'); });

      var nsEl = $('inputTargetNs');
      if (nsEl) {
        nsEl.addEventListener('input', function () {
          var raw = String(nsEl.value || '').trim();
          if (raw === '') {
            headerData.targetNs = '';
          } else {
            var n = Number(raw);
            if (!isFinite(n) || n < 0) return;
            headerData.targetNs = String(Math.round(n * 100) / 100);
          }
          saveHeader();
          updateScheduleTargetsUI();
        });
      }

      var grid = $('targetsHourlyGrid');
      if (grid) {
        grid.addEventListener('input', function (e) {
          var inp = e.target.closest('input[data-gc-hour]');
          if (!inp) return;
          var h = Number(inp.dataset.gcHour);
          if (!isFinite(h) || h < 0 || h > 23) return;
          headerData.hourlyGc = normalizeHourlyGc(headerData.hourlyGc);
          var raw = String(inp.value || '').trim();
          if (raw === '') {
            headerData.hourlyGc[h] = '';
          } else {
            var n = Number(raw);
            if (!isFinite(n) || n < 0) return;
            headerData.hourlyGc[h] = String(Math.round(n * 100) / 100);
          }
          saveHeader();
          updateScheduleTargetsUI();
        });
      }

      function parseForecastGcText(raw) {
        var text = String(raw || '').replace(/\r\n?/g, '\n');
        if (!text.trim()) return null;
        var lines = text.split('\n');
        var timeRe = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM|NN|N)\b(.*)$/i;
        var numTokenRe = /[0-9][0-9,]*(?:\.[0-9]+)?/g;
        var totals = new Array(24);
        var seen = new Array(24);
        for (var k = 0; k < 24; k++) { totals[k] = 0; seen[k] = false; }
        var matchedRows = 0;
        var had1000 = false, had1030 = false;

        for (var i = 0; i < lines.length; i++) {
          var m = timeRe.exec(lines[i]);
          if (!m) continue;
          var hr = parseInt(m[1], 10);
          var min = parseInt(m[2], 10);
          var sfx = m[3].toUpperCase();
          if (isNaN(hr) || isNaN(min) || hr < 0 || hr > 12 || min < 0 || min > 59) continue;
          var hourIdx;
          if (sfx === 'NN' || sfx === 'N') {
            if (hr !== 12) continue;
            hourIdx = 12;
          } else if (sfx === 'AM') {
            hourIdx = hr % 12;
          } else {
            hourIdx = (hr % 12) + 12;
          }

          var nums = [];
          var restMatches = String(m[4] || '').match(numTokenRe);
          if (restMatches) {
            restMatches.forEach(function (tok) {
              var n = Number(tok.replace(/,/g, ''));
              if (isFinite(n) && n >= 0) nums.push(n);
            });
          }

          // When Manager Forecast wraps onto the next line (e.g. "4:00 AM\t0\t0\t\n0"),
          // pull up to 3 numeric cells from immediately following pure-number lines.
          while (nums.length < 3 && i + 1 < lines.length) {
            var nextLine = lines[i + 1].trim();
            if (!nextLine) { i++; continue; }
            if (timeRe.test(nextLine) || /[a-zA-Z]/.test(nextLine)) break;
            var nextMatches = nextLine.match(numTokenRe);
            if (!nextMatches || !nextMatches.length) break;
            nextMatches.forEach(function (tok) {
              if (nums.length < 3) {
                var n = Number(tok.replace(/,/g, ''));
                if (isFinite(n) && n >= 0) nums.push(n);
              }
            });
            i++;
          }

          if (!nums.length) continue;
          var managerGc = nums[nums.length - 1];
          totals[hourIdx] += managerGc;
          seen[hourIdx] = true;
          matchedRows++;
          if (hourIdx === 10 && min === 0) had1000 = true;
          if (hourIdx === 10 && min === 30) had1030 = true;
        }

        if (!matchedRows) return null;
        var out = emptyHourlyGc();
        var sumTotal = 0;
        for (var h = 0; h < 24; h++) {
          if (seen[h]) {
            var val = Math.round(totals[h] * 100) / 100;
            out[h] = String(val);
            sumTotal += val;
          }
        }
        return {
          hourlyGc: out,
          matchedRows: matchedRows,
          totalGc: Math.round(sumTotal * 100) / 100,
          combined10am: (had1000 && had1030) ? Math.round(totals[10] * 100) / 100 : null
        };
      }

      function applyPastedGcText(raw) {
        var parsed = parseForecastGcText(raw);
        if (!parsed) {
          UI.toast('No hourly forecast times found in clipboard. Copy the forecast table first.');
          return false;
        }
        headerData.hourlyGc = parsed.hourlyGc;
        syncScheduleTargetsInputs();
        saveHeader();
        var note10 = parsed.combined10am !== null ? (' (10AM combined: ' + parsed.combined10am + ')') : '';
        UI.toast('Filled GC from clipboard — Total GC: ' + parsed.totalGc.toLocaleString('en-US') + note10 + '.');
        return true;
      }

      var btnPaste = $('btnPasteHourlyGc');
      if (btnPaste) {
        btnPaste.addEventListener('click', function () {
          if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
            UI.toast('Clipboard read is unavailable here. Press Ctrl+V on this Targets & GC page.');
            return;
          }
          navigator.clipboard.readText().then(function (text) {
            if (!String(text || '').trim()) {
              UI.toast('Clipboard is empty. Copy the forecast table first.');
              return;
            }
            applyPastedGcText(text);
          }).catch(function () {
            UI.toast('Clipboard permission blocked. Allow clipboard access or press Ctrl+V here.');
          });
        });
      }

      document.addEventListener('paste', function (e) {
        var pane = $('scheduleTargetsPane');
        if (!pane || pane.hidden) return;
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        var text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
        if (!text.trim()) return;
        if (parseForecastGcText(text)) {
          e.preventDefault();
          applyPastedGcText(text);
        }
      });

      var btnClear = $('btnClearHourlyGc');
      if (btnClear) {
        btnClear.addEventListener('click', function () {
          headerData.hourlyGc = emptyHourlyGc();
          syncScheduleTargetsInputs();
          saveHeader();
        });
      }

      syncScheduleTargetsInputs();
    }

    var FULL_SCHED_FILL_HEX = {
      'c-yel': '#FFFF00',
      'c-pnk': '#FF8080',
      'c-grn': '#008000',
      'c-cyn': '#00B0F0',
      'c-org': '#FF6600',
      'c-blu': '#9BC2E6',
      'c-gry': '#969696',
      'c-row': '#ECECEC'
    };

    function buildFullScheduleGridModel() {
      recomputeHours();
      var HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      var COL_WIDTHS = [132, 178, 82, 58, 42, 44];
      for (var hc = 0; hc < 24; hc++) COL_WIDTHS.push(42);
      // Col 30 (AE): 20px gap, Col 31 (AF): 160px label, Col 32 (AG): 130px value/CALL-IN, Col 33 (AH): 16px gap, Col 34 (AI): 196px Meal/Sign
      COL_WIDTHS.push(20, 160, 130, 16, 196);
      var COL_COUNT = COL_WIDTHS.length; // 35

      var rows = [];
      var merges = [];
      function ensureRow(r) {
        while (rows.length <= r) rows.push(new Array(COL_COUNT));
        return rows[r];
      }
      function setCell(r, c, spec) {
        ensureRow(r)[c] = spec;
      }
      function addMerge(r1, c1, r2, c2) {
        merges.push({ r1: r1, c1: c1, r2: r2, c2: c2 });
      }
      function hourBandClass(idx) {
        if ((idx >= 7 && idx <= 8) || (idx >= 11 && idx <= 13) || (idx >= 16 && idx <= 18)) return 'c-org';
        return 'c-cyn';
      }
      function setHourBand(r, vals, cls, boxed) {
        for (var i = 0; i < 24; i++) {
          var v = vals && vals[i] !== undefined && vals[i] !== null ? vals[i] : '';
          var num = typeof v === 'number' && isFinite(v);
          setCell(r, 6 + i, {
            value: v,
            num: num,
            fillCls: cls || '',
            bold: true,
            align: 'center',
            boxed: boxed !== false
          });
        }
      }
      function setSummaryRow(r, label, vals, cls) {
        setCell(r, 1, { value: label, bold: true, align: 'right', padRight: 6 });
        addMerge(r, 1, r, 5);
        setHourBand(r, vals, cls, true);
      }

      var m = computeScheduleMetrics();
      var dateStr = '—';
      var dayStr = '—';
      var rawDate = String(headerData.date || '').trim();
      var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);
      if (dm) {
        var dObj = new Date(+dm[1], +dm[2] - 1, +dm[3]);
        dateStr = dObj.toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
        dayStr = dObj.toLocaleDateString('en-US', { weekday: 'long' });
      }

      // Rows 0..1: Date / Day + Store Title centered across hour columns (G..AD)
      setCell(0, 0, { value: 'DATE:', italic: true, align: 'right', boxed: true });
      setCell(0, 1, { value: dateStr, italic: true, align: 'left', boxed: true });
      setCell(0, 6, { value: 'MABINI BATANGAS - 957', bold: true, italic: true, align: 'center', valign: 'bottom', fontSize: 11, isTitle: true });
      addMerge(0, 6, 1, 29);

      setCell(1, 0, { value: 'Day:', italic: true, align: 'right', boxed: true });
      setCell(1, 1, { value: dayStr, italic: true, align: 'left', boxed: true });

      // Row 2: Hour Band (12..11)
      for (var i = 0; i < 24; i++) {
        setCell(2, 6 + i, { value: HOURS[i], num: true, fillCls: hourBandClass(i), bold: false, align: 'center', boxed: true });
      }
      // Rows 3..16: Summary metrics
      setSummaryRow(3, 'MACRO Projected GC', m.hourlyGcDisplay, 'c-pnk');
      setSummaryRow(4, 'ACTUAL GC', [], 'c-grn');
      setSummaryRow(5, 'Difference', [], 'c-yel');
      setHourBand(6, [], '', true);
      setSummaryRow(7, 'Total Projected Hrs', m.totalProjHrs, 'c-yel');
      setSummaryRow(8, 'Actual Hrs', [], 'c-grn');
      setHourBand(9, [], '', true);
      setSummaryRow(10, 'Projected GCPCH COMBINED', m.hourlyGcpchComb, 'c-yel');
      setHourBand(11, [], '', true);
      setHourBand(12, [], 'c-pnk', true);
      setHourBand(13, [], 'c-grn', true);
      setHourBand(14, [], 'c-yel', true);
      setSummaryRow(15, 'Variable Hours Projected', m.varProjHrs, 'c-pnk');
      setSummaryRow(16, 'Actual Variable Hours', m.actualVarHrs, 'c-yel');

      // Rows 17..20: MIC / CM Open & Close
      setCell(17, 0, { value: 'MIC OPEN', bold: true, align: 'left', boxed: true });
      setCell(17, 1, { value: headerData.micOpen || '', align: 'left', colorCls: 't-red', boxed: true });
      setCell(18, 0, { value: 'CM OPEN', bold: true, align: 'left', boxed: true });
      setCell(18, 1, { value: headerData.cmOpen || '', align: 'left', colorCls: 't-red', boxed: true });
      setCell(19, 0, { value: 'MIC CLOSE', bold: true, align: 'left', boxed: true });
      setCell(19, 1, { value: headerData.micClose || '', align: 'left', colorCls: 't-red', boxed: true });
      setCell(20, 0, { value: 'CM CLOSE', bold: true, align: 'left', boxed: true });
      setCell(20, 1, { value: headerData.cmClose || '', align: 'left', colorCls: 't-red', boxed: true });

      // Row 21: Column headers
      setCell(21, 0, { value: 'NAME OF CREW', fillCls: 'c-yel', bold: true, align: 'left', boxed: true });
      setCell(21, 1, { value: '', fillCls: 'c-yel', bold: true, align: 'left', boxed: true });
      setCell(21, 2, { value: 'TA', fillCls: 'c-yel', bold: true, align: 'center', boxed: true });
      setCell(21, 3, { value: 'POSCOD', fillCls: 'c-yel', bold: true, align: 'center', boxed: true });
      setCell(21, 4, { value: 'HRS.', fillCls: 'c-yel', bold: true, align: 'center', boxed: true });
      setCell(21, 5, { value: 'MEAL', fillCls: 'c-yel', bold: true, align: 'center', boxed: true });
      for (var h0 = 0; h0 < 24; h0++) {
        setCell(21, 6 + h0, { value: HOURS[h0], num: true, bold: false, align: 'center', boxed: true });
      }

      // Rows 22+: Section & Crew rows (track Excel 1-based row ranges for live SUM/COUNT formulas)
      function xlsxCol(cIdx) {
        var n = cIdx + 1;
        var out = '';
        while (n > 0) {
          var rem = (n - 1) % 26;
          out = String.fromCharCode(65 + rem) + out;
          n = Math.floor((n - 1) / 26);
        }
        return out;
      }
      var rIdx = 22;
      var curSectionName = '';
      var sectionSeen = 0;
      var crewRanges = [];
      var activeSecRow = -1;
      var activeSecCrewStart = 0;
      var activeSecCrewEnd = 0;
      function flushSectionRange() {
        if (activeSecRow >= 0 && activeSecCrewStart > 0 && activeSecCrewEnd >= activeSecCrewStart) {
          crewRanges.push({ start: activeSecCrewStart, end: activeSecCrewEnd });
          var secHrsCell = rows[activeSecRow] && rows[activeSecRow][4];
          if (secHrsCell) {
            secHrsCell.formula = 'SUM(E' + activeSecCrewStart + ':E' + activeSecCrewEnd + ')';
            secHrsCell.xlsxNum = true;
          }
        } else if (activeSecRow >= 0) {
          var emptySecHrs = rows[activeSecRow] && rows[activeSecRow][4];
          if (emptySecHrs) {
            emptySecHrs.formula = '0';
            emptySecHrs.xlsxValue = 0;
            emptySecHrs.xlsxNum = true;
          }
        }
        activeSecRow = -1;
        activeSecCrewStart = 0;
        activeSecCrewEnd = 0;
      }

      for (var di = 0; di < data.length; di++) {
        var row = data[di];
        if (!row || row.type === 'colheader') continue;
        if (row.type === 'section') {
          flushSectionRange();
          curSectionName = row.name || '';
          var hrsVal = (row.hrs !== undefined && row.hrs !== null && row.hrs !== '') ? Number(row.hrs) : '';
          var isNumHrs = typeof hrsVal === 'number' && isFinite(hrsVal);
          setCell(rIdx, 0, { value: curSectionName, fillCls: 'c-blu', bold: true, align: 'left', boxed: true });
          setCell(rIdx, 1, { value: '', fillCls: 'c-blu', bold: true, align: 'left', boxed: true });
          setCell(rIdx, 2, { value: '', fillCls: 'c-blu', bold: true, align: 'center', boxed: true });
          setCell(rIdx, 3, { value: '', fillCls: 'c-blu', bold: true, align: 'center', boxed: true });
          setCell(rIdx, 4, { value: isNumHrs ? hrsVal : (row.hrs || ''), xlsxValue: isNumHrs ? hrsVal : 0, xlsxNum: true, num: isNumHrs, fillCls: 'c-blu', bold: true, align: 'right', boxed: true });
          setCell(rIdx, 5, { value: '', fillCls: 'c-blu', bold: true, align: 'center', boxed: true });
          for (var sh = 0; sh < 24; sh++) {
            setCell(rIdx, 6 + sh, {
              value: sectionSeen > 0 ? HOURS[sh] : '',
              num: sectionSeen > 0,
              fillCls: 'c-blu',
              bold: false,
              align: 'center',
              boxed: true
            });
          }
          activeSecRow = rIdx;
          sectionSeen++;
          rIdx++;
          continue;
        }
        if (row.type === 'crew') {
          var map = crewHourMap(row, curSectionName);
          var posCode = posCodeFor(row) || row.osco || '';
          var isCcRow = !!row.isCC || posCode === 'CC';
          var ot = isOvertimeHours(row.hrs);
          var crewHrs = (row.hrs !== undefined && row.hrs !== null && row.hrs !== '') ? Number(row.hrs) : '';
          var isCrewHrsNum = typeof crewHrs === 'number' && isFinite(crewHrs);
          var excelRow = rIdx + 1;
          if (!activeSecCrewStart) activeSecCrewStart = excelRow;
          activeSecCrewEnd = excelRow;

          setCell(rIdx, 0, { value: row.name || '', bold: true, align: 'center', colorCls: isCcRow ? 't-role-red' : '', boxed: true });
          setCell(rIdx, 1, { value: row.role || '', align: 'left', colorCls: 't-role-red', boxed: true });
          setCell(rIdx, 2, { value: row.ta || '', align: 'center', boxed: true });
          setCell(rIdx, 3, { value: posCode, bold: posCode === 'CC', align: 'center', colorCls: posCode === 'CC' ? 't-role-red' : '', boxed: true });
          setCell(rIdx, 4, {
            value: isCrewHrsNum ? crewHrs : (row.hrs || ''),
            xlsxValue: isCrewHrsNum ? crewHrs : 0,
            xlsxNum: true,
            formula: 'COUNT(G' + excelRow + ':AD' + excelRow + ')',
            num: isCrewHrsNum,
            bold: true,
            align: 'right',
            colorCls: ot ? 't-red' : '',
            boxed: true
          });
          setCell(rIdx, 5, { value: row.meal || '', bold: true, align: 'left', boxed: true });

          for (var ch = 0; ch < 24; ch++) {
            var cVal = map[ch];
            var hasVal = cVal !== undefined && cVal !== null && cVal !== '';
            setCell(rIdx, 6 + ch, {
              value: hasVal ? cVal : '',
              num: hasVal && typeof cVal === 'number' && isFinite(cVal),
              fillCls: 'c-row',
              bold: true,
              align: 'center',
              colorCls: (isCcRow && hasVal) ? 't-red' : '',
              boxed: true
            });
          }
          rIdx++;
        }
      }
      flushSectionRange();

      // Wire live formulas on summary hourly rows (G..AD) referencing all crew row ranges
      function crewColRangeList(colL) {
        return crewRanges.map(function (rg) { return colL + rg.start + ':' + colL + rg.end; }).join(',');
      }
      for (var fh = 0; fh < 24; fh++) {
        var colL = xlsxCol(6 + fh);
        var refs = crewColRangeList(colL);
        if (rows[5] && rows[5][6 + fh]) {
          rows[5][6 + fh].formula = 'IF(' + colL + '5="","",' + colL + '5-' + colL + '4)';
          rows[5][6 + fh].xlsxValue = '';
          rows[5][6 + fh].xlsxNum = false;
        }
        if (rows[7] && rows[7][6 + fh]) {
          rows[7][6 + fh].formula = refs ? ('COUNT(' + refs + ')') : '0';
        }
        if (rows[10] && rows[10][6 + fh]) {
          rows[10][6 + fh].formula = 'IF(' + colL + '8>0,' + colL + '4/' + colL + '8,"-")';
          rows[10][6 + fh].xlsxValue = m.totalProjHrs[fh] > 0 ? (m.hourlyGcDisplay[fh] / m.totalProjHrs[fh]) : '-';
          rows[10][6 + fh].xlsxNum = m.totalProjHrs[fh] > 0;
          rows[10][6 + fh].numFmt = '0.0';
        }
        if (rows[15] && rows[15][6 + fh]) {
          rows[15][6 + fh].formula = refs ? ('SUM(' + refs + ')') : '0';
        }
        if (rows[16] && rows[16][6 + fh]) {
          rows[16][6 + fh].formula = refs ? ('SUM(' + refs + ')') : '0';
        }
      }

      // Right-side Targets, Metrics, CALL-IN, Crew Meal, and Signatures aligned on the exact same row grid!
      var targetNsDisplay = m.hasTargetNs ? fmtPhp(m.targetNs) : '-';
      var targetGsDisplay = m.hasTargetNs ? fmtPhp(m.targetGs) : '-';
      var targetGcDisplay = m.targetGc.toLocaleString('en-US');
      var aveCheckDisplay = m.aveCheck !== null ? fmtPhp(m.aveCheck) : '#DIV/0!';
      var projLaborPctDisplay = m.projLaborPct !== null ? (m.projLaborPct.toFixed(2) + '%') : '0.00%';

      // Targets (Rows 2..4 in AF=31, AG=32)
      setCell(2, 31, { value: 'Target NS:', bold: true, align: 'right', padRight: 6 });
      setCell(2, 32, { value: targetNsDisplay, xlsxValue: m.hasTargetNs ? m.targetNs : '', xlsxNum: m.hasTargetNs, numFmt: '"Php"#,##0.00', fillCls: 'c-yel', bold: true, align: 'right', boxed: true });
      setCell(3, 31, { value: 'Target GS:', bold: true, align: 'right', padRight: 6 });
      setCell(3, 32, { value: targetGsDisplay, formula: 'IF(AG3="","",AG3*1.12)', xlsxValue: m.hasTargetNs ? m.targetGs : '', xlsxNum: m.hasTargetNs, numFmt: '"Php"#,##0.00', fillCls: 'c-pnk', bold: true, align: 'right', boxed: true });
      setCell(4, 31, { value: 'Target GC:', bold: true, align: 'right', padRight: 6 });
      setCell(4, 32, { value: targetGcDisplay, formula: 'SUM(G4:AD4)', xlsxValue: m.targetGc, xlsxNum: true, numFmt: '#,##0', fillCls: 'c-pnk', bold: true, align: 'right', boxed: true });

      // Metrics (Rows 6..19 in AF=31, AG=32)
      setCell(6, 31, { value: 'AVE. CHECK', bold: true, align: 'left' });
      setCell(6, 32, { value: aveCheckDisplay, formula: 'IF(AG3="","",AG3/AG5)', xlsxValue: m.aveCheck !== null ? m.aveCheck : (m.hasTargetNs ? '#DIV/0!' : ''), xlsxNum: m.aveCheck !== null, numFmt: '"Php"#,##0.00', fillCls: 'c-yel', bold: true, align: 'center', boxed: true });
      setCell(7, 31, { value: 'TOTAL VAR. HRS', bold: true, align: 'left' });
      setCell(7, 32, { value: m.totalVarHrs.toFixed(2), formula: 'SUM(G16:AD16)', xlsxValue: m.totalVarHrs, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', bold: true, align: 'right', boxed: true });
      setCell(8, 31, { value: 'TOTAL FIXED HRS.', bold: true, align: 'left' });
      setCell(8, 32, { value: m.totalFixedHrs.toFixed(2), formula: 'AG10-AG8', xlsxValue: m.totalFixedHrs, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', align: 'right', boxed: true });
      setCell(9, 31, { value: 'TOTAL CREW HRS.', bold: true, align: 'left' });
      setCell(9, 32, { value: m.totalCrewHrs.toFixed(2), formula: 'SUM(G8:AD8)', xlsxValue: m.totalCrewHrs, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', align: 'right', boxed: true });

      setCell(11, 31, { value: 'GCPCH VARIABLE', bold: true, align: 'left' });
      setCell(11, 32, { value: m.gcpchVar.toFixed(2), formula: 'IF(AG8>0,AG5/AG8,0)', xlsxValue: m.gcpchVar, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', align: 'right', boxed: true });
      setCell(12, 31, { value: 'GCPCH COMB.', bold: true, align: 'left' });
      setCell(12, 32, { value: m.gcpchComb.toFixed(2), formula: 'IF(AG10>0,AG5/AG10,0)', xlsxValue: m.gcpchComb, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', align: 'right', boxed: true });

      setCell(14, 31, { value: 'Night Differential', bold: true, align: 'left' });
      setCell(14, 32, { value: '0.00', xlsxValue: 0, xlsxNum: true, numFmt: '0.00', fillCls: 'c-yel', align: 'right', boxed: true });
      setCell(15, 31, { value: 'Additional Expense', bold: true, align: 'left' });
      setCell(15, 32, { value: '', xlsxValue: '', numFmt: '"Php"#,##0.00', fillCls: 'c-grn', align: 'right', boxed: true });
      setCell(16, 31, { value: 'PROJ ACR', bold: true, align: 'left' });
      setCell(16, 32, { value: fmtPhp(m.projAcr), xlsxValue: m.projAcr, xlsxNum: true, numFmt: '"Php"#,##0.00', fillCls: 'c-yel', align: 'right', boxed: true });
      setCell(17, 31, { value: 'PROJ LABOR', bold: true, align: 'left' });
      setCell(17, 32, { value: fmtPhp(m.projLabor), formula: 'AG10*AG17+SUM(AG15:AG16)', xlsxValue: m.projLabor, xlsxNum: true, numFmt: '"Php"#,##0.00', fillCls: 'c-yel', align: 'right', boxed: true });

      setCell(19, 31, { value: 'PROJ LABOR', bold: true, align: 'left' });
      setCell(19, 32, { value: projLaborPctDisplay, formula: 'IF(AND(ISNUMBER(AG3),AG3>0),AG18/AG3,0)', xlsxValue: m.projLaborPct !== null ? (m.projLaborPct / 100) : 0, xlsxNum: true, numFmt: '0.00%', fillCls: 'c-yel', bold: true, align: 'right', boxed: true });

      // CALL-IN (Rows 22..28 in AG=32, cleanly aligned under Metrics value column!)
      setCell(22, 32, { value: 'CALL-IN', bold: true, align: 'center', boxed: true });
      for (var ci = 1; ci <= 6; ci++) {
        setCell(22 + ci, 32, { value: '', boxed: true });
      }

      // CREW MEAL & Signatures (Rows 6..20 in AI=34, cleanly aligned with Metrics!)
      setCell(6, 34, { value: '', fillCls: 'c-yel', boxed: true });
      setCell(7, 34, { value: '', fillCls: 'c-pnk', boxed: true });
      setCell(8, 34, { value: '', fillCls: 'c-pnk', boxed: true });
      setCell(9, 34, { value: '', boxed: true });
      setCell(10, 34, { value: 'CREW MEAL', fillCls: 'c-gry', bold: true, align: 'center', boxed: true });
      setCell(11, 34, { value: '', boxed: true });
      setCell(12, 34, { value: 'Meal A', bold: true, align: 'left', boxed: true });
      setCell(13, 34, { value: 'Meal B', bold: true, align: 'left', boxed: true });

      setCell(16, 34, { value: 'FRANCIS REJAY TADLE', bold: true, align: 'center', boxed: true });
      setCell(17, 34, { value: 'Restaurant Manager', align: 'center', boxed: true });
      setCell(19, 34, { value: 'LOUIEN FRANCO', bold: true, align: 'center', boxed: true });
      setCell(20, 34, { value: 'Scheduling Manager', align: 'center', boxed: true });

      // Ensure consistent row array lengths across the entire sheet
      for (var rr = 0; rr < rows.length; rr++) ensureRow(rr);

      return {
        colWidths: COL_WIDTHS,
        colCount: COL_COUNT,
        rows: rows,
        merges: merges,
        rawDate: rawDate
      };
    }

    function buildFullScheduleExport() {
      var model = buildFullScheduleGridModel();
      var rows = model.rows;
      var colCount = model.colCount;
      var totalWidth = model.colWidths.reduce(function (s, w) { return s + w; }, 0);

      // Build merge lookup maps for HTML rowspan / colspan rendering
      var mergeStart = {};
      var mergeSkip = {};
      model.merges.forEach(function (mg) {
        mergeStart[mg.r1 + ':' + mg.c1] = {
          colspan: mg.c2 - mg.c1 + 1,
          rowspan: mg.r2 - mg.r1 + 1,
          mg: mg
        };
        for (var rr = mg.r1; rr <= mg.r2; rr++) {
          for (var cc = mg.c1; cc <= mg.c2; cc++) {
            if (rr === mg.r1 && cc === mg.c1) continue;
            mergeSkip[rr + ':' + cc] = true;
          }
        }
      });

      function isBoxedAt(r, c) {
        return !!(rows[r] && rows[r][c] && rows[r][c].boxed);
      }

      var colGroup = '<colgroup>' + model.colWidths.map(function (w) {
        return '<col style="width:' + w + 'px">';
      }).join('') + '</colgroup>';

      var tbodyHtml = '';
      for (var r = 0; r < rows.length; r++) {
        tbodyHtml += '<tr>';
        for (var c = 0; c < colCount; c++) {
          var key = r + ':' + c;
          if (mergeSkip[key]) continue;
          var cell = rows[r][c];
          var span = mergeStart[key];
          var attrs = '';
          if (span) {
            if (span.colspan > 1) attrs += ' colspan="' + span.colspan + '"';
            if (span.rowspan > 1) attrs += ' rowspan="' + span.rowspan + '"';
          }
          if (!cell) {
            tbodyHtml += '<td' + attrs + ' class="no-b"></td>';
            continue;
          }
          var cls = [];
          if (!cell.boxed) {
            cls.push('no-b');
          } else {
            if (!isBoxedAt(r - 1, c)) cls.push('bt');
            if (!isBoxedAt(r, c - 1)) cls.push('bl');
          }
          if (cell.fillCls) cls.push(cell.fillCls);
          if (cell.bold) cls.push('t-bold');
          if (cell.italic) cls.push('t-italic');
          if (cell.colorCls) cls.push(cell.colorCls);
          if (cell.align === 'right') cls.push('a-r');
          else if (cell.align === 'center') cls.push('a-c');
          else cls.push('a-l');

          var inlineStyles = [];
          if (cell.padLeft) inlineStyles.push('padding-left:' + cell.padLeft + 'px');
          if (cell.padRight) inlineStyles.push('padding-right:' + cell.padRight + 'px');
          if (cell.valign === 'bottom') inlineStyles.push('vertical-align:bottom;padding-bottom:2px');
          if (inlineStyles.length) attrs += ' style="' + inlineStyles.join(';') + '"';

          var inner = cell.isTitle
            ? '<div class="full-sched-title">' + esc(String(cell.value || '')) + '</div>'
            : esc(cell.value !== undefined && cell.value !== null ? String(cell.value) : '');
          tbodyHtml += '<td' + attrs + ' class="' + cls.join(' ') + '">' + inner + '</td>';
        }
        tbodyHtml += '</tr>';
      }

      var wrap = document.createElement('div');
      wrap.className = 'full-sched-export';
      wrap.style.cssText = 'position:absolute;left:-99999px;top:0;background:#fff;width:' + (totalWidth + 28) + 'px;';
      wrap.innerHTML = '<table class="full-sched-tbl" style="width:' + totalWidth + 'px">' + colGroup + '<tbody>' + tbodyHtml + '</tbody></table>';
      return wrap;
    }

    function downloadFullScheduleXlsx() {
      if (!window.CrewXlsxExport || typeof window.CrewXlsxExport.generateBlob !== 'function') {
        UI.toast('XLSX export module is not loaded.');
        return;
      }
      var model = buildFullScheduleGridModel();
      var xlsxRows = model.rows.map(function (row) {
        return row.map(function (cell) {
          if (!cell) return null;
          var fill = cell.fillCls ? (FULL_SCHED_FILL_HEX[cell.fillCls] || '') : '';
          var color = '#000000';
          if (cell.fillCls === 'c-grn') color = '#FFFFFF';
          else if (cell.colorCls === 't-red') color = '#C92A2A';
          else if (cell.colorCls === 't-role-red') color = '#B91C1C';
          var xVal = cell.xlsxValue !== undefined ? cell.xlsxValue : cell.value;
          var xNum = cell.xlsxNum !== undefined ? !!cell.xlsxNum : !!cell.num;
          return {
            value: xVal !== undefined && xVal !== null ? xVal : '',
            num: xNum,
            formula: cell.formula || '',
            numFmt: cell.numFmt || '',
            fill: fill,
            color: color,
            bold: !!cell.bold,
            italic: !!cell.italic,
            align: cell.align || 'left',
            valign: cell.valign || 'center',
            fontSize: cell.fontSize || 10,
            borders: cell.boxed ? { t: true, b: true, l: true, r: true } : null
          };
        });
      });

      var sheetLabel = model.rawDate ? ('Sched ' + model.rawDate) : 'Full Schedule';
      var blob = window.CrewXlsxExport.generateBlob({
        sheetName: sheetLabel,
        colWidthsPx: model.colWidths,
        rowHeightPt: 15,
        rows: xlsxRows,
        merges: model.merges
      });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
      a.href = url;
      var stamp = model.rawDate || (function () {
        var now = new Date();
        return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      })();
      a.download = 'crew-schedule-full-' + stamp + '.xlsx';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      UI.toast('Full Schedule XLSX downloaded.');
    }

    async function previewFullImage() {
      captureFilePrefix = 'crew-schedule-full-';
      closeSidebar();
      var overlay = els.previewOverlay;
      var loading = els.previewLoading;
      var img = els.previewImg;
      var info = els.previewInfo;
      var btnXlsx = $('btnPreviewXlsx');
      if (btnXlsx) btnXlsx.classList.remove('hidden');

      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      loading.innerHTML = LOADING_HTML;
      loading.classList.remove('hidden');
      img.classList.add('hidden');
      img.removeAttribute('src');
      info.textContent = '';
      capturedDataURL = null;

      var wrap = null;
      try {
        var h2c = await loadHtml2canvas();
        wrap = buildFullScheduleExport();
        document.body.appendChild(wrap);
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });

        var canvas = await h2c(wrap, {
          scale: printExportScale(wrap, 3),
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false
        });

        capturedDataURL = canvas.toDataURL('image/png');
        img.width = canvas.width;
        img.height = canvas.height;
        img.style.aspectRatio = canvas.width + ' / ' + canvas.height;
        img.src = capturedDataURL;
        img.classList.remove('hidden');
        loading.classList.add('hidden');

        var sizeKB = Math.round(capturedDataURL.length * 3 / 4 / 1024);
        info.textContent = canvas.width + ' × ' + canvas.height + ' px  ·  PNG  ·  ~' + sizeKB + ' KB';
      } catch (err) {
        loading.innerHTML = '<span style="color:#e03131;font-weight:600;">Error generating image</span>';
        console.error(err);
      } finally {
        if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    }

    function closePreview() {
      els.previewOverlay.classList.remove('open');
      if ($('btnPreviewXlsx')) $('btnPreviewXlsx').classList.add('hidden');
      capturedDataURL = null;
    }

    var captureFilePrefix = 'crew-schedule-';
    function downloadImage() {
      if (!capturedDataURL) return;
      var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
      a.href = capturedDataURL;
      var now = new Date();
      var ts = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0') + '_' +
        String(now.getHours()).padStart(2, '0') +
        String(now.getMinutes()).padStart(2, '0');
      var isPng = capturedDataURL.indexOf('data:image/png') === 0;
      a.download = captureFilePrefix + ts + (isPng ? '.png' : '.jpg');
      a.click();
    }



    function exportJSON() {
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
      a.href = url;
      a.download = 'crew-schedule.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    /* ===== TA generator (directory availability) ===== */
    var AVAIL_KEY = 'crew-scheduler-availability-v1';
    var AVAIL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    var AVAIL_SHIFTS = [
      { v: 'open', l: 'Open', ta: '5AM-11AM' },
      { v: 'mid', l: 'Mid', ta: '11AM-5PM' },
      { v: 'close', l: 'Close', ta: '5PM-11PM' },
      { v: 'specify', l: 'Specify time', ta: 'SPECIFY' },
      { v: 'rest', l: 'Rest / Not Available', ta: 'REST / N/A' }
    ];
    var AVAIL_SECTIONS = ['PRODUCTION', 'SERVICE', 'MARKETING', 'MAINTENANCE'];
    var SECTION_SHORT = { PRODUCTION: 'PRD', SERVICE: 'SVC', MARKETING: 'MKT', MAINTENANCE: 'MNT' };
    var availability = loadAvailability();
    var availabilityLoaded = false;   // true once the database (or no database) has answered; until then no warning signs are drawn
    var availCurrentKey = null;
    var availTrigger = null;

    function dayShort(d) { return d.slice(0, 3); }
    function shiftValid(v) { return AVAIL_SHIFTS.some(function (sh) { return sh.v === v; }); }

    // Current shape: {days: {Monday: ['open','close']}, sections: ['PRODUCTION']}.
    // Earlier shape {Monday: 'open'} is still accepted so saved data keeps working.
    function normalizeEntry(e) {
      var out = { days: {}, sections: [], custom: {} };
      if (!e || typeof e !== 'object') return out;
      var days = (e.days && typeof e.days === 'object') ? e.days : (Array.isArray(e.sections) ? {} : e);
      AVAIL_DAYS.forEach(function (d) {
        var v = days[d];
        var list = Array.isArray(v) ? v : (typeof v === 'string' ? [v] : []);
        list = list.filter(shiftValid);
        if (list.indexOf('rest') !== -1) list = ['rest']; // Rest is exclusive
        if (list.indexOf('specify') !== -1) list = ['specify']; // Specify time is exclusive with Open/Mid/Close
        var c = (e.custom && typeof e.custom === 'object') ? e.custom[d] : null;
        if (list[0] === 'specify') {
          var t = c && c.specify;
          var from = t && Number(t.from), to = t && Number(t.to);
          if (!t || !isFinite(from) || !isFinite(to) || from < 0 || to < 0 || from > 23 || to > 23 || from === to) list = [];
          else out.custom[d] = { specify: { from: from, to: to } };
        }
        if (list.length) out.days[d] = list;
      });
      if (Array.isArray(e.sections)) {
        out.sections = AVAIL_SECTIONS.filter(function (x) { return e.sections.indexOf(x) !== -1; });
      }
      return out;
    }
    function entryHasData(n) { return Object.keys(n.days).length > 0 || n.sections.length > 0; }
    function availHas(key) { return entryHasData(normalizeEntry(availability[key])); }

    function loadAvailability() {
      try {
        var p = JSON.parse(CrewKV.getItem(AVAIL_KEY));
        var out = {};
        if (p && typeof p === 'object' && !Array.isArray(p)) {
          Object.keys(p).forEach(function (k) {
            var n = normalizeEntry(p[k]);
            if (entryHasData(n)) out[k] = n;
          });
        }
        return out;
      } catch (e) { return {}; }
    }
    /* ===== Firebase: names and TA live in one record per person, shared with the Scheduler page ===== */
    var FB_PATH = 'crew-scheduler-availability-v1';
    var FB_CONFIG = {
      apiKey: "AIzaSyAkK0mXoKWohNlVapFRv7EoCwPySubDzkI",
      authDomain: "louien-cloud.firebaseapp.com",
      databaseURL: "https://louien-cloud-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "louien-cloud",
      storageBucket: "louien-cloud.firebasestorage.app",
      messagingSenderId: "1060435920199",
      appId: "1:1060435920199:web:6dbe178c53c3dfed913862"
    };
    var FB_SHIFTS = ['open', 'mid', 'close', 'specify', 'rest'];
    var fbRef = null;
    try {
      if (window.firebase) {
        if (!firebase.apps.length) firebase.initializeApp(FB_CONFIG);
        fbRef = firebase.database().ref(FB_PATH);
      }
    } catch (e) { console.warn('Firebase unavailable', e); }
    function fbFail(e) {
      console.error(e);
      UI.toast('Not saved. Check the internet connection and save again.');
    }
    // src uses lists (['open']); the database uses true/false per shift and section.
    function fbDaysFrom(entry) {
      var out = {};
      AVAIL_DAYS.forEach(function (d) {
        var list = (entry.days && entry.days[d]) || [];
        out[d] = {};
        FB_SHIFTS.forEach(function (v) { out[d][v] = list.indexOf(v) !== -1; });
      });
      return out;
    }
    function fbSectionsFrom(entry) {
      var out = {};
      AVAIL_SECTIONS.forEach(function (s) { out[s] = entry.sections.indexOf(s) !== -1; });
      return out;
    }
    function fbCustomFrom(entry) {
      var out = {};
      AVAIL_DAYS.forEach(function (d) {
        if (entry.custom && entry.custom[d] && entry.custom[d].specify) out[d] = { specify: entry.custom[d].specify };
      });
      return Object.keys(out).length ? out : null;
    }
    function fbEntryFrom(p) {
      var obj = { days: {}, sections: [], custom: {} };
      AVAIL_DAYS.forEach(function (d) {
        var day = p.days && p.days[d];
        if (day) obj.days[d] = FB_SHIFTS.filter(function (v) { return day[v] === true; });
        if (p.custom && p.custom[d] && p.custom[d].specify) obj.custom[d] = { specify: p.custom[d].specify };
      });
      if (p.sections) obj.sections = AVAIL_SECTIONS.filter(function (s) { return p.sections[s] === true; });
      return normalizeEntry(obj);
    }
    // Rebuild the directory rows and TA from the database. Runs on every change, so all open screens stay in step.
    function fbApply(all) {
      var byGroup = {}, nextAvail = {};
      Object.keys(all || {}).forEach(function (key) {
        var p = all[key];
        if (!p || typeof p !== 'object' || !p.group) return;
        (byGroup[p.group] = byGroup[p.group] || []).push({ order: Number(p.order) || 0, row: [p.nickname || '', p.firstName || '', p.lastName || ''] });
        var n = fbEntryFrom(p);
        if (entryHasData(n)) nextAvail[key] = n;
      });
      directoryGroups.forEach(function (g) {
        g.rows = (byGroup[g.role] || []).sort(function (a, b) { return a.order - b.order; }).map(function (x) { return x.row; });
      });
      availability = nextAvail;
      availabilityLoaded = true;
      showDirectoryStatus('');
      if (directoryReady) renderDirectory();
      if (trackingReady) renderTracking();
      render(); // the schedule's crew dropdown reads the directory
      renderRequestOffIndicator();
      maybeMarkAppReady();
    }
    if (fbRef) {
      showDirectoryStatus('Loading names from the database...');
      fbRef.on('value', function (snap) { fbApply(snap.val()); }, function (err) {
        console.error(err);
        availabilityLoaded = true;
        showDirectoryStatus('Could not load names. Check the internet connection.');
        maybeMarkAppReady();
      });
    }
    // Writes only the TA fields, so the name fields on the same record are kept.
    function writeAvailability(keys) {
      if (!fbRef) return;
      (keys || Object.keys(availability)).forEach(function (key) {
        var n = availability[key];
        var ref = fbRef.child(key);
        var data = (!n || !entryHasData(n))
          ? { days: null, sections: null, custom: null }
          : { days: fbDaysFrom(n), sections: fbSectionsFrom(n), custom: fbCustomFrom(n) };
        ref.once('value').then(function (snap) {
          if (snap.exists()) return ref.update(data);
        }).catch(fbFail);
      });
    }
    function fbRemovePerson(key) {
      if (fbRef) fbRef.child(key).remove().catch(fbFail);
    }
    function fbAddPerson(group, nick, first, last, order) {
      if (!fbRef) return;
      fbRef.child(group + '|' + nick + '|' + last).set({ group: group, nickname: nick, firstName: first || '', lastName: last, order: order }).catch(fbFail);
    }
    /* Request Off lives in its own branch, written by the Crew Directory app.
       Reading it here keeps the schedule and the directory in step. */
    if (window.CrewRequestOff) {
      window.CrewRequestOff.onChange(function () {
        render();
        if (trackingReady) renderTracking();   // the Tracking RO column reads these dates
        if (roCrew.open) roCrewDraw();
        if (roPerson.open) roPersonDraw();
        maybeMarkAppReady();
      });
      if (window.firebase) window.CrewRequestOff.start(window.firebase);
    }
    if (window.firebase && window.CrewRestDay) window.CrewRestDay.start(window.firebase);
    if (window.firebase && window.CrewScheduleStore) window.CrewScheduleStore.start(window.firebase);
    if (window.ManagerCalendarEvents) {
      window.ManagerCalendarEvents.onChange(function () {
        renderScheduleEventsIndicator();
        if (els.eventsCard && !els.eventsCard.classList.contains('hidden')) renderEventsView();
        maybeMarkAppReady();
      });
      if (window.firebase) window.ManagerCalendarEvents.start(window.firebase);
    }

    /* ===== Delete person (directory) ===== */
    function findDirectoryPerson(key) {
      for (var g = 0; g < directoryGroups.length; g++) {
        var group = directoryGroups[g];
        for (var i = 0; i < group.rows.length; i++) {
          if (availKey(group.rows[i], group) === key) return { group: group, index: i, row: group.rows[i] };
        }
      }
      return null;
    }
    function deleteDirectoryPerson(key, trigger) {
      var found = findDirectoryPerson(key);
      if (!found) return;
      pendingDirectoryKey = key;
      deleteTrigger = trigger || document.activeElement;
      els.deleteTitle.textContent = 'Delete person?';
      els.deleteMessage.textContent = 'Delete "' + found.row[0] + ' ' + found.row[2] + '" from the ' + found.group.role + ' directory?';
      els.deleteNote.textContent = 'Their TA times are removed too.';
      els.deleteOverlay.classList.add('open');
      fitOverlayToVisibleViewport(els.deleteOverlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (els.deleteOverlay.classList.contains('open')) $('btnDeleteCancel').focus();
      });
    }
    function removeDirectoryPerson(key) {
      var found = findDirectoryPerson(key);
      if (!found) return;
      var nick = found.row[0], last = found.row[2], role = found.group.role;
      found.group.rows.splice(found.index, 1);
      // Added people are removed from their saved list; base people are recorded as removed.
      var added = loadAddedPeople();
      var kept = added.filter(function (p) { return !(p.group === role && p.nickname === nick && p.last === last); });
      if (kept.length !== added.length) saveAddedPeople(kept);
      var removed = loadRemovedPeople();
      if (removed.indexOf(key) === -1) removed.push(key);
      saveRemovedPeople(removed);
      delete availability[key];
      fbRemovePerson(key);
      renderDirectory();
      render(); // the schedule's crew dropdown reads the directory
      showDirectoryStatus('Deleted ' + nick + ' ' + last + ' from ' + role + '.');
      // Don't move focus into the search box (that opens the keyboard on phones); just drop focus from the removed row.
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }

    /* ===== Add Person (directory) ===== */
    var addPersonTrigger = null;
    function openAddPerson(trigger) {
      addPersonTrigger = trigger || null;
      if (!$('addPersonGroup').__refresh && window.schedulerBuildDropdown) window.schedulerBuildDropdown($('addPersonGroup'));
      $('addPersonForm').reset();
      if ($('addPersonGroup').__refresh) $('addPersonGroup').__refresh();
      $('addPersonError').hidden = true;
      $('addPersonNick').removeAttribute('aria-invalid');
      $('addPersonLast').removeAttribute('aria-invalid');
      $('addPersonOverlay').hidden = false;
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () { $('addPersonNick').focus(); });
    }
    function closeAddPerson(restoreFocus) {
      var overlay = $('addPersonOverlay');
      if (overlay.hidden) return;
      overlay.hidden = true;
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var trigger = addPersonTrigger;
      addPersonTrigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus();
    }
    function showAddPersonError(msg, field) {
      var box = $('addPersonError');
      box.textContent = msg;
      box.hidden = false;
      if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    }
    function saveAddPerson(e) {
      e.preventDefault();
      var group = $('addPersonGroup').value;
      var nick = $('addPersonNick').value.trim();
      var first = $('addPersonFirst').value.trim();
      var last = $('addPersonLast').value.trim();
      var g = directoryGroups.filter(function (x) { return x.role === group; })[0];
      if (!nick) return showAddPersonError('Enter a nickname.', $('addPersonNick'));
      if (!last) return showAddPersonError('Enter a last name.', $('addPersonLast'));
      var dup = g.rows.some(function (r) {
        return String(r[0]).toLowerCase() === nick.toLowerCase() && String(r[2] || '').toLowerCase() === last.toLowerCase();
      });
      if (dup) return showAddPersonError(nick + ' ' + last + ' is already in ' + group + '.', $('addPersonNick'));
      var list = loadAddedPeople();
      list.push({ group: group, nickname: nick, first: first, last: last });
      saveAddedPeople(list);
      var key = group + '|' + nick + '|' + last;
      saveRemovedPeople(loadRemovedPeople().filter(function (k) { return k !== key; }));
      g.rows.push([nick, first, last]);
      fbAddPerson(group, nick, first, last, g.rows.length);
      renderDirectory();
      render(); // the schedule's crew dropdown reads the directory
      closeAddPerson(true);
      showDirectoryStatus('Added ' + nick + ' ' + last + ' to ' + group + '.');
    }
    $('btnAddPerson').addEventListener('click', function () { openAddPerson(this); });
    $('addPersonForm').addEventListener('submit', saveAddPerson);
    $('btnAddPersonCancel').addEventListener('click', function () { closeAddPerson(true); });
    $('addPersonOverlay').addEventListener('click', function (e) { if (e.target.classList.contains('modal-back')) closeAddPerson(true); });
    $('addPersonForm').addEventListener('input', function (e) { if (e.target.hasAttribute('aria-invalid')) e.target.removeAttribute('aria-invalid'); });
    document.addEventListener('keydown', function (e) {
      var overlay = $('addPersonOverlay');
      if (overlay.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); closeAddPerson(true); return; }
      if (e.key !== 'Tab') return;
      // keep Tab inside the dialog
      var items = Array.prototype.slice.call(overlay.querySelectorAll('input, select, button')).filter(function (el) { return !el.disabled; });
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    function availKey(row, group) { return group.role + '|' + row[0] + '|' + row[2]; }
    function availIsOpen() { return $('availOverlay').classList.contains('open'); }
    var availReturnTo = null, availReturnKey = null; // where to go back to after the editor closes

    function availRenderOutput(sel) {
      var lines = AVAIL_DAYS.map(function (d) {
        var list = sel.days[d];
        if (!list || !list.length) return d + ': —';
        if (list.indexOf('rest') !== -1) return d + ': REST / N/A';
        if (list.indexOf('specify') !== -1) {
          var sc = sel.custom && sel.custom[d] && sel.custom[d].specify;
          return d + ': SPECIFY ' + (sc ? taFormat(sc.from, sc.to) : '—');
        }
        var times = AVAIL_SHIFTS.filter(function (sh) { return list.indexOf(sh.v) !== -1; })
          .map(function (sh) {
            return sh.v === 'rest' ? sh.ta : sh.v.toUpperCase() + ' ' + sh.ta;
          });
        return d + ': ' + times.join(' / ');
      });
      lines.push('Sections: ' + (sel.sections.length ? sel.sections.join(', ') : '—'));
      return lines.join('\n');
    }
    var AVAIL_DEFAULT_TIMES = { open: [5, 11], mid: [11, 17], close: [17, 23] };
    // Specify time: { Monday: {from, to} } for the days that have "Specify time" checked.
    var availTimes = {};
    function availReadForm() {
      var days = {};
      var custom = {};
      AVAIL_DAYS.forEach(function (d) {
        var list = Array.prototype.map.call(
          document.querySelectorAll('#availForm input[name="av-' + dayShort(d) + '"]:checked:not(:disabled)'),
          function (i) { return i.value; });
        if (list.length) days[d] = list;
        var t = availTimes[d];
        if (list.indexOf('specify') !== -1 && t && t.from !== t.to) custom[d] = { specify: { from: t.from, to: t.to } };
      });
      var sections = Array.prototype.map.call(
        document.querySelectorAll('#availForm input[name="av-sec"]:checked'),
        function (i) { return i.value; });
      var out = { days: days, sections: sections };
      if (Object.keys(custom).length) out.custom = custom; // only stored for days with Specify time
      return out;
    }
    // Builds the from/to pickers under each day whose "Specify time" is checked.
    function availRenderTimes() {
      AVAIL_DAYS.forEach(function (d) {
        var s = dayShort(d);
        var box = document.getElementById('av-times-' + s);
        if (!box) return;
        var el = document.getElementById('av-' + s + '-specify');
        var html = '';
        if (el && el.checked) {
          var t = availTimes[d] || (availTimes[d] = { from: 9, to: 17 });
          var opts = function (sel) {
            var h = '';
            for (var k = 0; k < 24; k++) h += '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + taHourLabel(k) + '</option>';
            return h;
          };
          var name = d + ' specified time';
          // Stable ids: the select is replaced in place, so the custom dropdown keeps its wrapper and button.
          var idFor = function (end) { return 'av-time-' + s + '-' + end; };
          html = '<div class="av-time-row">' +
            '<label class="av-time-lbl" for="' + idFor('from') + '">from <select class="av-time-sel" id="' + idFor('from') + '" data-day="' + d + '" data-end="from" aria-label="' + name + ' from">' + opts(t.from) + '</select></label>' +
            '<label class="av-time-lbl" for="' + idFor('to') + '">to <select class="av-time-sel" id="' + idFor('to') + '" data-day="' + d + '" data-end="to" aria-label="' + name + ' to">' + opts(t.to) + '</select></label>' +
            (t.from === t.to ? '<span class="av-time-err" role="status">Start and end must differ</span>' : '') +
            '</div>';
        }
        box.innerHTML = html;
      });
      // Save is blocked while a specified time has the same start and end.
      UI.enhanceAll($('availDays'));
      availRefreshSave();
    }
    function availReadTimeSelects() {
      document.querySelectorAll('#availDays .av-time-sel').forEach(function (sel) {
        var d = sel.dataset.day;
        availTimes[d] = availTimes[d] || { from: 9, to: 17 };
        availTimes[d][sel.dataset.end] = Number(sel.value);
      });
    }
    function availUpdateOutput() { $('availOutput').textContent = availRenderOutput(availReadForm()); availRefreshSave(); }
    // Every day (Monday to Sunday) needs a shift before the TA can be saved.
    function availRefreshSave() {
      var sel = availReadForm();
      var missing = AVAIL_DAYS.filter(function (d) { return !(sel.days[d] && sel.days[d].length); });
      var timeErr = !!document.querySelector('#availDays .av-time-err');
      var hint = $('availHint');
      var msg = missing.length ? 'Choose a shift for every day. Missing: ' + missing.join(', ') + '.' : '';
      hint.textContent = msg;
      hint.hidden = !msg;
      $('btnAvailSave').disabled = timeErr;
    }

    // Rest is exclusive: while a day's Rest is checked, its Open/Mid/Close are cleared and disabled.
    function availSyncRest() {
      // Days are locked until at least one "Can duty in" section is ticked.
      var anySec = !!document.querySelector('#availForm input[name="av-sec"]:checked');
      if (!anySec) {
        document.querySelectorAll('#availForm input.av-input[name^="av-"]:not([name="av-sec"])').forEach(function (i) { i.checked = false; });
      }
      AVAIL_DAYS.forEach(function (d) {
        var s = dayShort(d);
        var rest = document.getElementById('av-' + s + '-rest');
        var on = !!(rest && rest.checked);
        ['open', 'mid', 'close', 'specify', 'rest'].forEach(function (v) {
          var el = document.getElementById('av-' + s + '-' + v);
          if (!el) return;
          if (on && v !== 'rest') el.checked = false;
          el.disabled = !anySec || (on && v !== 'rest');
        });
      });
    }
    function availFormChange(e) {
      var t = e && e.target;
      if (t && t.classList && t.classList.contains('av-time-sel')) availReadTimeSelects();
      if (t && t.classList && t.classList.contains('av-input') && t.checked) {
        var m = /^av-(.+)-(open|mid|close|specify)$/.exec(t.id);
        if (m) {
          var others = t.id.endsWith('-specify') ? ['open', 'mid', 'close'] : ['specify'];
          others.forEach(function (v) {
            var el = document.getElementById('av-' + m[1] + '-' + v);
            if (el) el.checked = false;
          });
        }
      }
      availSyncRest();
      availRenderTimes();
      availUpdateOutput();
    }

    function openAvailability(tr, trigger) {
      availCurrentKey = tr.dataset.key;
      availTrigger = trigger || tr;
      var group = availCurrentKey.split('|')[0];
      $('availName').textContent = tr.cells[0].textContent.trim() + ' ' + tr.cells[2].textContent.trim() + ' · ' + group;
      var saved = normalizeEntry(availability[availCurrentKey]);
      availTimes = {};
      Object.keys(saved.custom || {}).forEach(function (d) {
        if (saved.custom[d].specify) availTimes[d] = { from: saved.custom[d].specify.from, to: saved.custom[d].specify.to };
      });
      var html = '<p class="mb-1 text-[12px] text-ink-3">You can select more than one option in each list.</p>' +
        '<fieldset class="av-day relative mb-1.5 rounded-lg border border-line px-2 pb-2 pt-1.5"><legend>Can duty in</legend><div class="av-opts av-grid av-grid-2 flex flex-wrap gap-1 grid grid-cols-3 gap-1.5 grid-cols-2">';
      AVAIL_SECTIONS.forEach(function (sec) {
        var id = 'av-sec-' + sec;
        var checked = saved.sections.indexOf(sec) !== -1 ? ' checked' : '';
        html += '<input class="av-input" type="checkbox" name="av-sec" id="' + id + '" value="' + sec + '"' + checked + '>' +
                '<label class="av-opt" for="' + id + '">' + sec + '</label>';
      });
      html += '</div></fieldset>';
      AVAIL_DAYS.forEach(function (d) {
        var s = dayShort(d);
        var list = saved.days[d] || [];
        html += '<fieldset class="av-day relative mb-1.5 rounded-lg border border-line px-2 pb-2 pt-1.5"><legend>' + d + '</legend><div class="av-opts av-grid flex flex-wrap gap-1 grid grid-cols-3 gap-1.5">';
        AVAIL_SHIFTS.forEach(function (sh) {
          var id = 'av-' + s + '-' + sh.v;
          var checked = list.indexOf(sh.v) !== -1 ? ' checked' : '';
          html += '<input class="av-input" type="checkbox" name="av-' + s + '" id="' + id + '" value="' + sh.v + '"' + checked + '>' +
                  '<label class="av-opt' + (sh.v === 'specify' || sh.v === 'rest' ? ' av-wide' : '') + '" for="' + id + '">' + sh.l + '</label>';
        });
        html += '</div><div class="av-times mt-1.5 flex flex-col gap-1.5 empty:hidden" id="av-times-' + s + '"></div></fieldset>';
      });
      $('availDays').innerHTML = html;
      UI.enhanceAll($('availDays'));
      availSyncRest();
      availRenderTimes();
      availUpdateOutput();
      els.availOverlay.classList.add('open');
      var availBody = els.availOverlay.querySelector('.ui-dialog-body');
      if (availBody) availBody.scrollTop = 0;
      fitOverlayToVisibleViewport(els.availOverlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      closeSidebar();
      requestAnimationFrame(function () {
        var first = document.querySelector('#availForm input.av-input:checked') || document.querySelector('#availForm input.av-input');
        if (first && els.availOverlay.classList.contains('open')) first.focus();
      });
    }

    function closeAvailability(restoreFocus) {
      if (!availIsOpen()) return;
      els.availOverlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var trigger = availTrigger;
      availCurrentKey = null;
      availTrigger = null;
      if (restoreFocus && trigger && trigger.isConnected) trigger.focus();
      var back = availReturnTo;
      availReturnTo = null;
      if (back === 'person' && availReturnKey) openPersonPreview(availReturnKey, personPreviewTrigger);
      availReturnKey = null;
    }

    function saveAvailability() {
      var key = availCurrentKey;
      var n = availReadForm();
      var noDay = AVAIL_DAYS.some(function (d) { return !(n.days[d] && n.days[d].length); });
      if (noDay) { UI.toast('All days are required. Fill out a shift for every day, Monday to Sunday.'); return; }
      if (entryHasData(n)) availability[key] = n;
      else delete availability[key];
      writeAvailability([key]);
      closeAvailability(false);
      renderDirectory(); // refresh the TA dots (rows are rebuilt)
      render(); // the schedule's crew dropdown reads the sections
      var rows = els.directoryTable.querySelectorAll('tr.directory-person');
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].dataset.key === key) { rows[i].focus(); break; }
      }
    }


    function showDirectoryStatus(msg) {
      var el = $('directoryStatus');
      el.textContent = msg || '';
      el.hidden = !msg;
    }

    function clearAvailabilityAll() {
      document.querySelectorAll('#availForm input.av-input').forEach(function (i) { i.checked = false; });
      availTimes = {};
      availSyncRest();
      availRenderTimes();
      availUpdateOutput();
    }

    /* ===== sidebar ===== */
    function toggleSidebar() {
      els.sidebar.classList.toggle('open');
      els.sidebarOverlay.classList.toggle('open');
    }

    function closeSidebar() {
      els.sidebar.classList.remove('open');
      els.sidebarOverlay.classList.remove('open');
    }

    /* ===== delegated events (bound once — survives every re-render) ===== */
    els.tbody.addEventListener('focusout', function (e) {
      var el = e.target;
      if (!el.classList || !el.classList.contains('ce')) return;
      if (el.matches('.section-title-edit, .crew-role .ce')) el.setAttribute('contenteditable', 'false'); // lock again after editing
      var tr = el.closest('tr');
      var i = tr ? Number(tr.dataset.i) : -1;
      var key = el.dataset.key;
      if (!key || !data[i]) return;

      var v = el.innerText.trim();
      var row = data[i];
      if (String(row[key] === undefined || row[key] === null ? '' : row[key]) === v) return; // no change → no work

      row[key] = v;

      if (row.type === 'crew') {
        if (key === 'name') {
          row.isCC = v.toUpperCase().startsWith('CC ');
          el.parentElement.classList.toggle('is-cc', row.isCC);
        } else if (key === 'osco') {
          el.parentElement.classList.toggle('is-cc', v.trim().toUpperCase() === 'CC');
        }
      }

      if ((key === 'ta' || key === 'role' || key === 'name') && recomputeHours()) updateHoursCells();
      saveData();
      fitSchedule();
      updateStats(); // targeted update — no full table rebuild on every cell edit
      if (typeof updateScheduleTargetsUI === 'function') updateScheduleTargetsUI();
    });

    els.tbody.addEventListener('click', function (e) {
      var taCell = e.target.closest('.ta-pick');
      if (taCell) {
        var taRow = taCell.closest('tr');
        openTaPicker(taCell, Number(taRow.dataset.i));
        return;
      }
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var i = Number(btn.dataset.i);
      if (btn.dataset.act === 'menu') toggleSectionMenu(i, btn);
      else if (btn.dataset.act === 'movedone') endMove();
      else if (btn.dataset.act === 'deletedone') endDelete();
      else if (btn.dataset.act === 'add') addInlineItem(i);
    });

    els.tbody.addEventListener('click', function (e) {
      var el = e.target;
      if (el.classList && el.classList.contains('crew-input')) { openCrewPick(el, ''); return; }
    });
    els.tbody.addEventListener('input', function (e) {
      var el = e.target;
      if (el.classList && el.classList.contains('crew-input')) return; // typing stays in the cell; Tab saves it
      var hk = el.dataset && el.dataset.hk;
      if (!hk || hk === 'date') return;
      headerData[hk] = el.value;
      saveHeader();
    });

    els.tbody.addEventListener('change', function (e) {
      var el = e.target;
      if (el.classList && el.classList.contains('crew-input')) { if (!crewPick.open) handleCrewName(el); return; }
      if (el.dataset && el.dataset.hk === 'date') {
        headerData.date = el.value;
        saveHeader();
        render(); // crew cells lock or unlock with the date
      }
    });

    // keep edited cells single-line / plain text
    els.tbody.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('ta-pick')) {
        e.preventDefault();
        openTaPicker(e.target, Number(e.target.closest('tr').dataset.i));
        return;
      }
      if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('ce')) {
        e.preventDefault();
        e.target.blur();
      }
    });

    els.tbody.addEventListener('paste', function (e) {
      var el = e.target;
      if (!el.classList || !el.classList.contains('ce')) return;
      e.preventDefault();
      var text = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\s+/g, ' ');
      document.execCommand('insertText', false, text);
    });

    // debounced search (120ms) — one re-render per pause instead of one per keystroke
    var searchTimer = 0;
    els.search.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 120);
    });

    /* ===== Custom UI kit: dialogs, dropdowns, listboxes, date picker =====
       Built with CDN Tailwind utility classes (no build step). The native <select>/<input> stays in the
       DOM, hidden, as the value store; the visible control writes to it and fires change. */
    var UI = (function () {
      var BTN = 'ui-select-button flex h-control w-full min-w-0 items-center justify-between gap-2 rounded border border-gray-200 bg-white px-2 text-left text-[12px] text-gray-800 hover:border-gray-300 disabled:bg-gray-50 disabled:text-gray-400';
      var PANEL = 'fixed z-[400] max-h-[260px] overflow-y-auto rounded-sm border border-gray-200 bg-white p-1 shadow-xl';
      var OPT = 'ui-option flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-sm px-2.5 py-1.5 text-left text-[13px] text-gray-800 hover:bg-gray-100 focus:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent';
      var DAY = 'flex h-8 w-8 items-center justify-center rounded-sm text-[13px] text-gray-800 hover:bg-gray-100   ';
      var NAV = 'flex h-7 w-7 items-center justify-center rounded-sm text-[16px] text-gray-600 hover:bg-gray-100   ';
      var CHEV = '<svg class="h-3 w-3 shrink-0 text-gray-500" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      var CAL = '<svg class="h-3.5 w-3.5 shrink-0 text-gray-500" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
      var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      var WEEK = ['Su','Mo','Tu','We','Th','Fr','Sa'];

      /* A wrapped date field's label comes from the field itself when it has one, so a
         dialog can name it ("Date of last rest") without changing any markup. */
      function dateFieldLabel(inp) {
        var lbl = inp.id && document.querySelector('label[for="' + inp.id + '"]');
        return (lbl && lbl.textContent.trim().replace(/\s*\*$/, '')) || inp.getAttribute('aria-label') || 'Date';
      }
      function hideNative(el) {
        el.classList.add('ui-native-control');
        el.tabIndex = -1;
        el.setAttribute('aria-hidden', 'true');
      }
      function labelOf(el) {
        var lbl = el.id && document.querySelector('label[for="' + el.id + '"]');
        return (lbl && lbl.textContent.trim()) || el.getAttribute('aria-label') || el.id || 'Option';
      }
      function optionButton(label, hint, selected, disabled, color, unavailable, assigned) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = OPT + (unavailable ? ' bg-red-50 hover:bg-red-100' : '');
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', selected ? 'true' : 'false');
        b.disabled = !!disabled;
        if (color) {
          var dot = document.createElement('span');
          dot.className = 'inline-block h-2.5 w-2.5 shrink-0 rounded-full';
          dot.style.background = color;
          dot.setAttribute('aria-hidden', 'true');
          b.appendChild(dot);
        }
        var t = document.createElement('span');
        t.className = 'min-w-0 flex-1 truncate text-left';
        t.textContent = label;
        b.appendChild(t);
        if (hint) {
          var h = document.createElement('span');
          h.className = 'text-[11px] text-gray-400';
          h.textContent = hint;
          b.appendChild(h);
        }
        if (assigned) {
          var a = document.createElement('span');
          a.className = 'shrink-0 rounded-sm bg-amber-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-800';
          a.textContent = 'Assigned';
          a.title = 'Already on the schedule. Choosing this name moves them to this row.';
          b.appendChild(a);
        }
        if (unavailable) {
          var x = document.createElement('span');
          x.className = 'ml-1 text-[13px] font-bold text-red-600';
          x.setAttribute('aria-label', 'Not available on this day');
          x.title = 'Not available on this day';
          x.innerHTML = '<i data-lucide="x"></i>';
          b.appendChild(x);
        }
        return b;
      }

      /* ---- one shared floating panel ---- */
      var owner = null;   // { anchor, onClose }
      var panel = null;
      function getPanel() {
        if (panel) return panel;
        panel = document.createElement('div');
        panel.id = 'uiPanel';
        panel.className = PANEL;
        panel.hidden = true;
        panel.setAttribute('role', 'listbox');
        document.body.appendChild(panel);
        panel.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
        panel.addEventListener('keydown', function (e) {
          var btns = [].slice.call(panel.querySelectorAll('button:not(:disabled)'));
          var idx = btns.indexOf(document.activeElement);
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            var n = e.key === 'ArrowDown' ? (idx + 1) % btns.length : (idx <= 0 ? btns.length - 1 : idx - 1);
            if (btns[n]) btns[n].focus();
          } else if (e.key === 'Tab') {
            close(true);
          }
        });
        return panel;
      }
      function place(anchor, width) {
        var p = getPanel();
        var r = anchor.getBoundingClientRect();
        var w = Math.min(Math.max(width || r.width, 160), window.innerWidth - 16);
        var cssWidth = w + 'px';
        if (p.style.width !== cssWidth) p.style.width = cssWidth;
        var below = Math.max(0, window.innerHeight - r.bottom - 8);
        var above = Math.max(0, r.top - 8);
        var height = Math.min(p.scrollHeight, 260);
        var down = below >= height || below >= above;
        var available = down ? below : above;
        var h = Math.min(height, available);
        p.style.maxHeight = Math.max(0, available) + 'px';
        p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
        p.style.top = Math.max(8, down ? r.bottom + 4 : r.top - h - 4) + 'px';
      }
      function show(anchor, fill, opts) {
        opts = opts || {};
        if (owner && owner.anchor !== anchor) close(false);
        var p = getPanel();
        var host = (anchor && anchor.closest && anchor.closest('dialog[open]')) || document.body;
        if (p.parentNode !== host) host.appendChild(p);
        p.innerHTML = '';
        p.setAttribute('role', opts.role || 'listbox');
        p.setAttribute('aria-label', opts.label || anchor.getAttribute('aria-label') || 'Options');
        if (anchor.id) anchor.setAttribute('aria-controls', p.id);
        fill(p);
        p.hidden = false;
        place(anchor, opts.width);
        owner = { anchor: anchor, onClose: opts.onClose, width: opts.width };
        if (anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
      }
      function close(restore) {
        if (!owner) return;
        var o = owner;
        owner = null;
        var p = getPanel();
        p.hidden = true;
        p.innerHTML = '';
        if (p.parentNode !== document.body) document.body.appendChild(p);
        if (o.anchor.setAttribute) o.anchor.setAttribute('aria-expanded', 'false');
        if (o.onClose) o.onClose();
        if (restore && o.anchor.isConnected && o.anchor.focus) o.anchor.focus();
      }
      document.addEventListener('mousedown', function (e) {
        if (!owner || !panel) return;
        if (panel.contains(e.target) || owner.anchor.contains(e.target)) return;
        close(false);
      }, true);
      document.addEventListener('keydown', function (e) {
        if (owner && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      }, true);
      window.addEventListener('resize', function () { close(false); });
      var panelPlaceFrame = 0;
      window.addEventListener('scroll', function (e) {
        if (!owner || (panel && panel.contains(e.target)) || panelPlaceFrame) return;
        panelPlaceFrame = requestAnimationFrame(function () {
          panelPlaceFrame = 0;
          if (!owner) return;
          if (owner.anchor.isConnected) place(owner.anchor, owner.width); else close(false);
        });
      }, {capture: true, passive: true});

      /* ---- dropdown and listbox (wraps a native select) ---- */
      function syncSelect(sel) {
        var opt = sel.options[sel.selectedIndex];
        if (sel.__uiBtn) {
          sel.__uiBtn.querySelector('.ui-label').textContent = opt ? opt.text : '';
          sel.__uiBtn.disabled = sel.disabled;
        }
        var box = sel.__uiBox;
        if (box) {
          var optSignature = JSON.stringify([sel.disabled, [].map.call(sel.options, function (option) {
            return [option.text, option.value, option.disabled];
          })]);
          if (box.__optionsSignature !== optSignature) {
            box.__optionsSignature = optSignature;
            box.innerHTML = '';
            [].forEach.call(sel.options, function (o, i) {
              var b = optionButton(o.text, '', i === sel.selectedIndex, o.disabled || sel.disabled);
              b.dataset.index = String(i);
              b.tabIndex = i === sel.selectedIndex ? 0 : -1;
              box.appendChild(b);
            });
            centerSelected(sel);
          } else {
            var btns = box.children;
            for (var i = 0; i < btns.length; i++) {
              var isSel = i === sel.selectedIndex;
              var b = btns[i];
              var wantSel = isSel ? 'true' : 'false';
              if (b.getAttribute('aria-selected') !== wantSel) b.setAttribute('aria-selected', wantSel);
              var wantTab = isSel ? 0 : -1;
              if (b.tabIndex !== wantTab) b.tabIndex = wantTab;
            }
            var cur = box.querySelector('[aria-selected="true"]');
            if (cur && box.clientHeight > 0) {
              var br = box.getBoundingClientRect();
              var cr = cur.getBoundingClientRect();
              if (cr.top < br.top) {
                box.scrollTop += cr.top - br.top;
              } else if (cr.bottom > br.bottom) {
                box.scrollTop += cr.bottom - br.bottom;
              }
            }
          }
        }
      }
      function centerSelected(sel) {
        var box = sel && sel.__uiBox;
        if (!box) return;
        var s = box.querySelector('[aria-selected="true"]');
        if (s && box.clientHeight > 0) {
          var br = box.getBoundingClientRect();
          var sr = s.getBoundingClientRect();
          var relTop = sr.top - br.top + box.scrollTop;
          box.scrollTop = Math.max(0, relTop - box.clientHeight / 2 + sr.height / 2);
        }
      }
      function pickIndex(sel, i) {
        var o = sel.options[i];
        if (!o || o.disabled) return;
        sel.value = o.value;                          // goes through the value setter below
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      function openSelect(sel, btn) {
        if (owner && owner.anchor === btn) { close(true); return; }
        show(btn, function (p) {
          [].forEach.call(sel.options, function (o, i) {
            var b = optionButton(o.text, '', i === sel.selectedIndex, o.disabled);
            b.addEventListener('click', function () { pickIndex(sel, i); close(true); });
            p.appendChild(b);
          });
        }, { width: btn.offsetWidth });
        var target = panel.querySelector('[aria-selected="true"]') || panel.querySelector('button');
        if (target) target.focus();
      }
      function enhanceSelect(sel) {
        if (sel.__ui) return;
        sel.__ui = true;
        var isList = sel.classList.contains('ui-list');
        var wrap = document.createElement('div');
        wrap.className = 'relative w-full min-w-0';
        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(sel);
        hideNative(sel);
        var lbl = sel.id && document.querySelector('label[for="' + sel.id + '"]');
        if (isList) {
          var box = document.createElement('div');
          box.className = 'ui-listbox flex max-h-[200px] flex-col gap-0.5 overflow-y-auto rounded-sm border border-gray-200 bg-white p-1';
          box.setAttribute('role', 'listbox');
          box.setAttribute('aria-label', labelOf(sel));
          box.addEventListener('click', function (event) {
            var option = event.target.closest('button[data-index]');
            if (option && !option.disabled) pickIndex(sel, Number(option.dataset.index));
          });
          box.addEventListener('dblclick', function (event) {
            if (event.target.closest('button[data-index]')) sel.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
          });
          box.addEventListener('keydown', function (e) {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            var n = sel.selectedIndex + (e.key === 'ArrowDown' ? 1 : -1);
            if (n < 0 || n >= sel.options.length) return;
            pickIndex(sel, n);
            var t = box.querySelector('[aria-selected="true"]');
            if (t) t.focus();
          });
          wrap.appendChild(box);
          sel.__uiBox = box;
          if (lbl) { lbl.id = sel.id + 'Label'; box.setAttribute('aria-labelledby', lbl.id); lbl.removeAttribute('for'); }
        } else {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = BTN;
          btn.id = (sel.id || 'uiSel' + Math.random().toString(36).slice(2, 8)) + 'Btn';
          btn.setAttribute('aria-haspopup', 'listbox');
          btn.setAttribute('aria-expanded', 'false');
          btn.setAttribute('aria-label', labelOf(sel));
          btn.innerHTML = '<span class="ui-label truncate"></span>' + CHEV;
          wrap.appendChild(btn);
          btn.addEventListener('click', function () { openSelect(sel, btn); });
          btn.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openSelect(sel, btn); }
          });
          sel.__uiBtn = btn;
          if (lbl) lbl.setAttribute('for', btn.id);
        }
        var proto = HTMLSelectElement.prototype;
        var vd = Object.getOwnPropertyDescriptor(proto, 'value');
        var sd = Object.getOwnPropertyDescriptor(proto, 'selectedIndex');
        Object.defineProperty(sel, 'value', {
          configurable: true,
          get: function () { return vd.get.call(this); },
          set: function (v) { vd.set.call(this, v); syncSelect(this); }
        });
        Object.defineProperty(sel, 'selectedIndex', {
          configurable: true,
          get: function () { return sd.get.call(this); },
          set: function (v) { sd.set.call(this, v); syncSelect(this); }
        });
        var sync = function () { syncSelect(sel); };
        sel.addEventListener('change', sync);
        new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
        syncSelect(sel);
      }

      /* ---- date picker (wraps a native date input) ---- */
      function parseIso(v) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
        return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
      }
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      function dateLabel(v) {
        var p = parseIso(v);
        if (!p) return 'Pick a date';
        return new Date(p.y, p.m - 1, p.d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      }
      function shortDateText(v) {
        var p = parseIso(v);
        if (!p) return '';
        return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d + ', ' + p.y;
      }
      function syncDate(inp) {
        if (!inp.__uiBtn) return;
        var label = inp.__uiBtn.querySelector('.ui-label');
        var text = dateLabel(inp.value);
        if (label.textContent !== text) label.textContent = text;
      }
      function setIsoIso(inp, iso) {
        inp.value = iso;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        syncDate(inp);
      }
      function drawCal(p, inp, view) {
        p.innerHTML = '';
        var sel = parseIso(inp.value);
        var now = new Date();
        var head = document.createElement('div');
        head.className = 'flex items-center justify-between px-1 pb-1';
        head.innerHTML = '<button type="button" class="' + NAV + '" aria-label="Previous month"><i data-lucide="chevron-left"></i></button>' +
          '<span class="text-[13px] font-semibold text-gray-800"></span>' +
          '<button type="button" class="' + NAV + '" aria-label="Next month"><i data-lucide="chevron-right"></i></button>';
        head.querySelector('span').textContent = MONTHS[view.m - 1] + ' ' + view.y;
        head.children[0].addEventListener('click', function () { view.m--; if (view.m < 1) { view.m = 12; view.y--; } drawCal(p, inp, view); });
        head.children[2].addEventListener('click', function () { view.m++; if (view.m > 12) { view.m = 1; view.y++; } drawCal(p, inp, view); });
        p.appendChild(head);
        var grid = document.createElement('div');
        grid.className = 'grid grid-cols-7 gap-0.5 px-1 pb-1';
        WEEK.forEach(function (w) {
          var s = document.createElement('span');
          s.className = 'flex h-6 w-8 items-center justify-center text-[11px] text-gray-400';
          s.textContent = w;
          grid.appendChild(s);
        });
        var first = new Date(view.y, view.m - 1, 1).getDay();
        var days = new Date(view.y, view.m, 0).getDate();
        for (var b = 0; b < first; b++) grid.appendChild(document.createElement('span'));
        for (var d = 1; d <= days; d++) {
          var btn = document.createElement('button');
          btn.type = 'button';
          var isSel = sel && sel.y === view.y && sel.m === view.m && sel.d === d;
          var isToday = now.getFullYear() === view.y && now.getMonth() + 1 === view.m && now.getDate() === d;
          var iso = view.y + '-' + pad(view.m) + '-' + pad(d);
          var min = inp.min, max = inp.max;
          btn.className = DAY + ' ui-cal-day' + (isSel ? ' is-selected' : '') + (isToday && !isSel ? ' ui-calendar-today' : '');
          if (isSel) btn.setAttribute('aria-current', 'date');   // outlined, never filled
          btn.textContent = String(d);
          btn.setAttribute('aria-label', MONTHS[view.m - 1] + ' ' + d + ', ' + view.y);
          btn.dataset.day = String(d);
          if ((min && iso < min) || (max && iso > max)) btn.disabled = true;
          btn.addEventListener('click', (function (isoValue) { return function () { setIsoIso(inp, isoValue); close(true); }; })(iso));
          grid.appendChild(btn);
        }
        p.appendChild(grid);
        var foot = document.createElement('div');
        foot.className = 'border-t border-gray-100 px-1 pt-1';
        foot.innerHTML = '<button type="button" class="w-full rounded-sm px-2 py-1.5 text-[12px] text-red-600 hover:bg-red-50">Clear date</button>';
        foot.querySelector('button').addEventListener('click', function () {
          inp.value = '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          close(true);
        });
        p.appendChild(foot);
      }
      function openCal(inp, btn) {
        if (owner && owner.anchor === btn) { close(true); return; }
        var sel = parseIso(inp.value) || parseIso(inp.max) || parseIso(inp.min) || { y: new Date().getFullYear(), m: new Date().getMonth() + 1, d: 1 };
        var view = { y: sel.y, m: sel.m };
        show(btn, function (p) { drawCal(p, inp, view); }, { width: 248, role: 'dialog', label: 'Choose schedule date' });
        var t = panel.querySelector('[aria-current="date"]') || panel.querySelector('[aria-selected="true"]') || panel.querySelector('button');
        if (t) t.focus();
      }
      function enhanceDate(inp) {
        if (inp.__ui) return;
        inp.__ui = true;
        var wrap = document.createElement('div');
        wrap.className = 'relative w-full min-w-0';
        inp.parentNode.insertBefore(wrap, inp);
        wrap.appendChild(inp);
        hideNative(inp);
        // The custom date button is the only visible field; shared CSS hides the native input.
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ui-select-button flex h-control w-full min-w-0 items-center justify-between gap-2 rounded border border-gray-200 bg-white px-2 text-[12px] text-gray-800 hover:bg-gray-100 disabled:text-gray-400';
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', dateFieldLabel(inp));
        btn.classList.add('ui-date-button');
        btn.innerHTML = '<span class="ui-label truncate"></span>' + CAL;
        wrap.appendChild(btn);
        inp.__uiBtn = btn;
        btn.addEventListener('click', function () {
          if (inp.dataset && inp.dataset.rangeDate === '1') {
            var range = window.CrewScheduleStore && window.CrewScheduleStore.getRange();
            if (!range) {
              if (typeof openRangeModal === 'function') openRangeModal();
            } else {
              UI.toast('Use the day pills above to switch days, or click the range button to adjust dates.');
              var stripBtn = $('btnScheduleRange');
              if (stripBtn && stripBtn.focus) stripBtn.focus();
            }
            return;
          }
          openCal(inp, btn);
        });
        btn.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (inp.dataset && inp.dataset.rangeDate === '1') { btn.click(); return; }
            openCal(inp, btn);
          }
        });
        var vd = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        Object.defineProperty(inp, 'value', {
          configurable: true,
          get: function () { return vd.get.call(this); },
          set: function (v) { vd.set.call(this, v); syncDate(this); }
        });
        inp.addEventListener('change', function () { syncDate(inp); });
        syncDate(inp);
      }

      /* ---- confirm / alert dialog (replaces window.alert and window.confirm) ---- */
      var dlg = null, dlgResolve = null, dlgPrev = null, dlgTimer = null;
      var OK_BLUE = 'rounded-sm bg-blue-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50  ';
      var OK_RED = 'rounded-sm bg-red-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50  ';
      var CANCEL = 'rounded-sm border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-100   ';
      function clearDlgTimer() {
        if (dlgTimer) {
          clearInterval(dlgTimer);
          dlgTimer = null;
        }
      }
      function finish(ok) {
        clearDlgTimer();
        if (!dlgResolve) return;
        var r = dlgResolve;
        dlgResolve = null;
        if (dlg) {
          var okBtn = dlg.querySelector('#uiDlgOk');
          if (okBtn) okBtn.disabled = false;
          dlg.classList.add('hidden');
          dlg.classList.remove('flex');
        }
        if (dlgPrev && dlgPrev.isConnected && dlgPrev.focus) dlgPrev.focus();
        r(ok);
      }
      function getDialog() {
        if (dlg) return dlg;
        dlg = document.createElement('div');
        dlg.id = 'uiDialog';
        dlg.className = 'fixed inset-0 z-[600] hidden items-center justify-center bg-black/30 p-4';
        dlg.innerHTML =
          '<div role="alertdialog" aria-modal="true" aria-labelledby="uiDlgTitle" aria-describedby="uiDlgMsg" class="w-full max-w-[420px] overflow-hidden rounded bg-white shadow-2xl">' +
            '<div class="px-5 pb-4 pt-5"><h3 id="uiDlgTitle" class="text-[15px] font-bold text-gray-900"></h3>' +
            '<p id="uiDlgMsg" class="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-gray-600"></p></div>' +
            '<div class="flex justify-end gap-2 border-t border-gray-200 bg-gray-50 px-5 py-3">' +
              '<button id="uiDlgCancel" type="button" class="' + CANCEL + '">Cancel</button>' +
              '<button id="uiDlgOk" type="button" class="' + OK_BLUE + '">OK</button>' +
            '</div></div>';
        document.body.appendChild(dlg);
        dlg.querySelector('#uiDlgCancel').addEventListener('click', function () { finish(false); });
        dlg.querySelector('#uiDlgOk').addEventListener('click', function () {
          if (dlg.querySelector('#uiDlgOk').disabled) return;
          finish(true);
        });
        dlg.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
          if (e.key === 'Tab') {
            var a = dlg.querySelector('#uiDlgCancel'), b = dlg.querySelector('#uiDlgOk');
            if (a.hidden || b.disabled) { e.preventDefault(); (b.disabled && !a.hidden ? a : b).focus(); return; }
            if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); }
            else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
          }
        });
        return dlg;
      }
      function dialog(opts) {
        return new Promise(function (resolve) {
          if (dlgResolve) { finish(false); }
          clearDlgTimer();
          var d = getDialog();
          dlgResolve = resolve;
          dlgPrev = document.activeElement;
          d.querySelector('#uiDlgTitle').textContent = opts.title || '';
          d.querySelector('#uiDlgMsg').textContent = opts.message || '';
          var cancel = d.querySelector('#uiDlgCancel'), ok = d.querySelector('#uiDlgOk');
          var okLabel = opts.okLabel || 'OK';
          var countdown = Math.max(0, Math.floor(Number(opts.countdown) || 0));
          cancel.hidden = !!opts.single;
          ok.className = opts.danger ? OK_RED : OK_BLUE;
          d.classList.remove('hidden');
          d.classList.add('flex');
          if (countdown > 0) {
            ok.disabled = true;
            ok.textContent = okLabel + ' (' + countdown + 's)';
            if (!cancel.hidden) cancel.focus();
            dlgTimer = setInterval(function () {
              countdown -= 1;
              if (countdown > 0) {
                ok.textContent = okLabel + ' (' + countdown + 's)';
              } else {
                clearDlgTimer();
                ok.disabled = false;
                ok.textContent = okLabel;
              }
            }, 1000);
          } else {
            ok.disabled = false;
            ok.textContent = okLabel;
            ok.focus();
          }
        });
      }

      function enhanceAll(root) {
        root = root || document;
        [].forEach.call(root.querySelectorAll('select.ui-select, select.ui-list, select.av-time-sel'), enhanceSelect);
        [].forEach.call(root.querySelectorAll('input.ui-date'), enhanceDate);
      }
      /* Re-reads a wrapped date field's bounds (a dialog can set them when it opens) and
         repaints its label, so the custom calendar always matches the field. */
      function refreshDate(inp) {
        if (inp && inp.__uiBtn) syncDate(inp);
      }
      // The element a keyboard user lands on for a wrapped control.
      function control(sel) { return sel.__uiBtn || sel.__uiBox || sel; }
      function focusIn(node) {
        if (!node) return;
        if (node.tagName === 'DIV') {
          var t = node.querySelector('[aria-selected="true"]') || node.querySelector('button');
          if (t) t.focus();
        } else if (node.focus) {
          node.focus();
        }
      }

      return {
        enhanceAll: enhanceAll,
        refreshDate: refreshDate,
        centerSelected: centerSelected,
        shortDateText: shortDateText,
        control: control,
        focusIn: focusIn,
        confirm: function (o) { return dialog(o); },
        toast: function (message) {
          var t = document.getElementById('appToast');
          if (!t) {
            t = document.createElement('div');
            t.id = 'appToast';
            t.className = 'app-toast';
            t.setAttribute('role', 'status');
            t.setAttribute('aria-live', 'polite');
            document.body.appendChild(t);
          }
          t.textContent = message;
          t.classList.add('show');
          clearTimeout(t._timer);
          t._timer = setTimeout(function () { t.classList.remove('show'); }, 3000);
        },
        alert: function (message, title) { return dialog({ title: title || 'Notice', message: message, single: true }); },
        close: close
      };
    })();

    /* ===== static UI wiring ===== */
    UI.enhanceAll(document);
    els.navSchedule.addEventListener('click', function () { showView('schedule'); });
    if (els.navScheduleTargets) els.navScheduleTargets.addEventListener('click', function () { showView('targets'); });
    els.navDirectory.addEventListener('click', function () { showView('directory'); });
    els.navScheduler.addEventListener('click', function () { showView('scheduler'); });
    els.navTracking.addEventListener('click', function () { showView('tracking'); });
    if (els.navEvents) els.navEvents.addEventListener('click', function () { showView('events'); });
    if (els.eventsSearch) els.eventsSearch.addEventListener('input', debounce(renderEventsList, 90));
    els.directorySearch.addEventListener('input', debounce(renderDirectory, 90));
    $('scheduleReset').addEventListener('click', function () {
      setScheduleMenu(false, false);
      UI.confirm({
        title: 'Reset schedule?',
        message: 'Reset the schedule to the default layout? Your current schedule changes will be lost.',
        okLabel: 'Reset',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        data = JSON.parse(JSON.stringify(defaultData));
        headerData = normalizeHeaderData(defaultHeader, activeScheduleDate || '');
        syncScheduleTargetsInputs();
        saveHeader();
        saveData();
        render();
      });
    });
    /* ===== Person preview: click a name to see that person's TA, day by day ===== */
    var personPreviewKey = null, personPreviewTrigger = null;
    function personInfo(key) {
      var found = null;
      directoryGroups.forEach(function (g) { g.rows.forEach(function (r) { if (availKey(r, g) === key) found = { r: r, g: g }; }); });
      return found;
    }
    function openPersonPreview(key, trigger) {
      var info = personInfo(key);
      if (!info) return;
      personPreviewKey = key;
      personPreviewTrigger = trigger || null;
      $('personPreviewTitle').textContent = info.r[0] + ' ' + info.r[2];
      $('personPreviewSub').textContent = info.g.role + (info.r[1] ? ' · ' + info.r[1] : '');
      var sel = normalizeEntry(availability[key]);
      var html = '';
      if (!hasTADataText(sel)) {
        html = '<p class="py-6 text-[13px] text-ink-3">No TA saved yet.</p>';
      } else {
        html = '<div class="mb-3 rounded-sm bg-gray-50 px-3 py-2 text-[12px] text-gray-700"><span class="font-bold">Can duty in:</span> ' +
          (sel.sections.length ? esc(sel.sections.join(', ')) : '—') + '</div>';
        html += AVAIL_DAYS.map(function (d) {
          var t = taCellText(sel.days[d], sel, d);
          return '<div class="flex items-baseline justify-between gap-3 border-b border-line-soft py-2 last:border-b-0">' +
            '<span class="text-[13px] font-bold text-gray-800">' + d + '</span>' +
            '<span class="text-right text-[13px]' + (t === '—' ? 'text-gray-300' : 'text-gray-800') + '">' + esc(t) + '</span></div>';
        }).join('');
      }
      $('personPreviewBody').innerHTML = html;
      $('personPreviewOverlay').classList.add('open');
      requestAnimationFrame(function () { $('btnPersonPreviewEdit').focus(); });
    }
    function hasTADataText(sel) { return Object.keys(sel.days).length > 0 || sel.sections.length > 0; }
    function closePersonPreview(restoreFocus) {
      $('personPreviewOverlay').classList.remove('open');
      if (restoreFocus && personPreviewTrigger && personPreviewTrigger.isConnected) personPreviewTrigger.focus();
    }
    function editFromPersonPreview() {
      var key = personPreviewKey;
      var info = personInfo(key);
      if (!info) return;
      closePersonPreview(false);
      availReturnTo = 'person';
      availReturnKey = key;
      openAvailability({ dataset: { key: key }, cells: [{ textContent: info.r[0] }, { textContent: info.r[1] || '' }, { textContent: info.r[2] }] }, personPreviewTrigger);
    }
    $('btnPersonPreviewClose').addEventListener('click', function () { closePersonPreview(true); });
    $('btnPersonPreviewEdit').addEventListener('click', editFromPersonPreview);
    $('personPreviewOverlay').addEventListener('click', function (e) { if (e.target === this) closePersonPreview(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('personPreviewOverlay').classList.contains('open')) closePersonPreview(true);
    });

    function taCellText(list, sel, d) {
      if (!list || !list.length) return '—';
      if (list.indexOf('rest') !== -1) return 'REST / N/A';
      if (list.indexOf('specify') !== -1) {
        var c = sel.custom && sel.custom[d] && sel.custom[d].specify;
        return 'SPECIFY ' + (c ? taFormat(c.from, c.to) : '—');
      }
      return AVAIL_SHIFTS.filter(function (sh) { return list.indexOf(sh.v) !== -1; }).map(function (sh) {
        return sh.v.toUpperCase();
      }).join(' / ');
    }
    function setScheduleMenu(open, restoreFocus) {
      $('scheduleMenuPanel').hidden = !open;
      $('btnScheduleMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && restoreFocus) $('btnScheduleMenu').focus();
    }
    $('btnScheduleMenu').addEventListener('click', function (e) {
      e.stopPropagation();
      setScheduleMenu($('scheduleMenuPanel').hidden);
    });
    document.addEventListener('click', function (e) {
      if (!$('scheduleMenuPanel').hidden && !e.target.closest('.dir-menu')) setScheduleMenu(false, false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('scheduleMenuPanel').hidden) setScheduleMenu(false, true);
    });
    $('btnScheduleCopyReport').addEventListener('click', function () { setScheduleMenu(false, false); copyScheduleReport($('btnScheduleMenu')); });
    $('btnScheduleAddGroup').addEventListener('click', function () { setScheduleMenu(false, false); openGroupDialog(); });
    $('btnScheduleSaveJson').addEventListener('click', function () { setScheduleMenu(false, false); exportJSON(); });
    $('btnScheduleImage').addEventListener('click', function () { setScheduleMenu(false, false); previewImage(); });
    if ($('btnScheduleFullImage')) $('btnScheduleFullImage').addEventListener('click', function () { setScheduleMenu(false, false); previewFullImage(); });
    if ($('btnScheduleFullXlsx')) $('btnScheduleFullXlsx').addEventListener('click', function () { setScheduleMenu(false, false); downloadFullScheduleXlsx(); });
    if ($('btnScheduleCrewImage')) $('btnScheduleCrewImage').addEventListener('click', function () { setScheduleMenu(false, false); previewCrewPickImage(); });

    // Request Off indicator + logbook RO manager dialogs (header button & per-person Tracking RO).
    $('btnRequestOff').addEventListener('click', function () {
      setScheduleMenu(false, false);
      if (roCrew.open) closeRoCrew(true); else openRoCrew();
    });
    $('btnRoCrewClose').addEventListener('click', function () { closeRoCrew(true); });
    $('btnRoCrewDone').addEventListener('click', function () { closeRoCrew(true); });
    $('roCrewOverlay').addEventListener('click', function (e) { if (e.target === this) closeRoCrew(true); });
    if ($('roManageDate')) {
      $('roManageDate').addEventListener('input', function () { setRoManageError(''); roCrewDraw(); });
      $('roManageDate').addEventListener('change', function () { setRoManageError(''); roCrewDraw(); });
    }
    if ($('btnRoManageAdd')) {
      $('btnRoManageAdd').addEventListener('click', function () {
        var api = window.CrewRequestOff;
        var dk = $('roManageDate') ? String($('roManageDate').value || '').trim() : '';
        var pk = $('roManageCrew') ? String($('roManageCrew').value || '').trim() : '';
        if (!dk) { setRoManageError('Pick an RO date.'); return; }
        if (!pk) { setRoManageError('Select a crew member.'); if ($('roManageCrew')) $('roManageCrew').focus(); return; }
        if (!api || typeof api.add !== 'function') { setRoManageError('Request Off store is unavailable.'); return; }
        var btn = $('btnRoManageAdd');
        btn.disabled = true;
        setRoManageError('');
        api.add(pk, dk).then(function () {
          btn.disabled = false;
          if ($('roManageCrew')) $('roManageCrew').value = '';
          UI.toast('Added RO for ' + roPersonLabelFor(pk).split(' · ')[0] + ' on ' + shortDate(dk) + '.');
        }).catch(function (err) {
          btn.disabled = false;
          setRoManageError((err && err.message) || 'Could not save Request Off.');
        });
      });
    }
    if ($('roCrewList')) {
      $('roCrewList').addEventListener('click', function (e) {
        var remBtn = e.target.closest('[data-ro-remove]');
        if (!remBtn) return;
        var api = window.CrewRequestOff;
        var pk = remBtn.dataset.roRemove;
        var dk = remBtn.dataset.roDate;
        if (!api || typeof api.remove !== 'function' || !pk || !dk) return;
        remBtn.disabled = true;
        api.remove(pk, dk).then(function () {
          UI.toast('Removed RO for ' + roPersonLabelFor(pk).split(' · ')[0] + ' on ' + shortDate(dk) + '.');
        }).catch(function (err) {
          remBtn.disabled = false;
          setRoManageError((err && err.message) || 'Could not remove Request Off.');
        });
      });
    }
    if ($('btnRoPersonClose')) $('btnRoPersonClose').addEventListener('click', function () { closeRoPerson(true); });
    if ($('btnRoPersonDone')) $('btnRoPersonDone').addEventListener('click', function () { closeRoPerson(true); });
    if ($('roPersonOverlay')) $('roPersonOverlay').addEventListener('click', function (e) { if (e.target === this) closeRoPerson(true); });
    if ($('btnRoPersonAdd')) {
      $('btnRoPersonAdd').addEventListener('click', function () {
        var api = window.CrewRequestOff;
        var dk = $('roPersonDate') ? String($('roPersonDate').value || '').trim() : '';
        if (!roPerson.key) return;
        if (!dk) { setRoPersonError('Pick an RO date.'); return; }
        if (!api || typeof api.add !== 'function') { setRoPersonError('Request Off store is unavailable.'); return; }
        var btn = $('btnRoPersonAdd');
        btn.disabled = true;
        setRoPersonError('');
        api.add(roPerson.key, dk).then(function () {
          btn.disabled = false;
          UI.toast('Added RO on ' + shortDate(dk) + '.');
        }).catch(function (err) {
          btn.disabled = false;
          setRoPersonError((err && err.message) || 'Could not save Request Off.');
        });
      });
    }
    if ($('roPersonDatesList')) {
      $('roPersonDatesList').addEventListener('click', function (e) {
        var delBtn = e.target.closest('[data-ro-person-del]');
        if (!delBtn || !roPerson.key) return;
        var dk = delBtn.dataset.roPersonDel;
        var api = window.CrewRequestOff;
        if (!api || typeof api.remove !== 'function' || !dk) return;
        delBtn.disabled = true;
        api.remove(roPerson.key, dk).then(function () {
          UI.toast('Removed RO on ' + shortDate(dk) + '.');
        }).catch(function (err) {
          delBtn.disabled = false;
          setRoPersonError((err && err.message) || 'Could not remove Request Off.');
        });
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && roPerson.open) { closeRoPerson(true); return; }
      if (e.key === 'Escape' && roCrew.open) closeRoCrew(true);
    });

    // Manager Events indicator, quick-view dialog, and Events Calendar section wiring.
    if ($('btnScheduleEvents')) {
      $('btnScheduleEvents').addEventListener('click', function () {
        setScheduleMenu(false, false);
        if (evUi.dayOpen) closeDayEvents(true); else openDayEvents();
      });
    }
    if ($('btnDayEventsClose')) $('btnDayEventsClose').addEventListener('click', function () { closeDayEvents(true); });
    if ($('btnDayEventsDone')) $('btnDayEventsDone').addEventListener('click', function () { closeDayEvents(true); });
    if ($('dayEventsOverlay')) $('dayEventsOverlay').addEventListener('click', function (e) { if (e.target === this) closeDayEvents(true); });
    if ($('btnDayEventsAdd')) {
      $('btnDayEventsAdd').addEventListener('click', function () {
        var d = String(headerData.date || '').trim();
        closeDayEvents(false);
        openEventModal({ date: d, trigger: $('btnScheduleEvents') });
      });
    }
    if ($('btnDayEventsCalendar')) {
      $('btnDayEventsCalendar').addEventListener('click', function () {
        var d = String(headerData.date || '').trim();
        var api = window.ManagerCalendarEvents;
        if (api && api.isIso(d)) {
          var parsed = api.parseKey(d);
          if (parsed) { evUi.viewYear = parsed.getFullYear(); evUi.viewMonth = parsed.getMonth() + 1; }
          evUi.selectedDate = d;
          evUi.filter = 'date';
        }
        closeDayEvents(false);
        showView('events');
      });
    }
    if ($('dayEventsList')) {
      $('dayEventsList').addEventListener('click', function (e) {
        var editBtn = e.target.closest('[data-ev-edit]');
        if (editBtn) {
          var api = window.ManagerCalendarEvents;
          var items = api ? api.listOn(editBtn.dataset.evDate) : [];
          var target = null;
          for (var i = 0; i < items.length; i++) if (items[i].id === editBtn.dataset.evEdit) { target = items[i]; break; }
          if (target) { closeDayEvents(false); openEventModal({ event: target, trigger: $('btnScheduleEvents') }); }
          return;
        }
        var delBtn = e.target.closest('[data-ev-del]');
        if (delBtn) deleteManagerEvent(delBtn.dataset.evDate, delBtn.dataset.evDel, delBtn);
      });
    }

    if ($('btnAddEvent')) {
      $('btnAddEvent').addEventListener('click', function () {
        openEventModal({ date: evUi.selectedDate || (window.ManagerCalendarEvents ? window.ManagerCalendarEvents.todayKey() : ''), trigger: this });
      });
    }
    if ($('btnAddEventOnDate')) {
      $('btnAddEventOnDate').addEventListener('click', function () {
        openEventModal({ date: evUi.selectedDate || (window.ManagerCalendarEvents ? window.ManagerCalendarEvents.todayKey() : ''), trigger: this });
      });
    }
    if ($('btnEvPrevMonth')) {
      $('btnEvPrevMonth').addEventListener('click', function () {
        evUi.viewMonth--;
        if (evUi.viewMonth < 1) { evUi.viewMonth = 12; evUi.viewYear--; }
        renderEventsCalendar();
      });
    }
    if ($('btnEvNextMonth')) {
      $('btnEvNextMonth').addEventListener('click', function () {
        evUi.viewMonth++;
        if (evUi.viewMonth > 12) { evUi.viewMonth = 1; evUi.viewYear++; }
        renderEventsCalendar();
      });
    }
    if ($('btnEvToday')) {
      $('btnEvToday').addEventListener('click', function () {
        var now = new Date();
        evUi.viewYear = now.getFullYear();
        evUi.viewMonth = now.getMonth() + 1;
        evUi.selectedDate = window.ManagerCalendarEvents ? window.ManagerCalendarEvents.todayKey(now) : '';
        evUi.filter = 'date';
        renderEventsView();
      });
    }
    if ($('evCalendarGrid')) {
      $('evCalendarGrid').addEventListener('click', function (e) {
        var btn = e.target.closest('[data-ev-cal-date]');
        if (!btn) return;
        var iso = btn.dataset.evCalDate;
        if (evUi.selectedDate === iso && evUi.filter === 'date') {
          evUi.selectedDate = '';
          evUi.filter = 'upcoming';
        } else {
          evUi.selectedDate = iso;
          evUi.filter = 'date';
        }
        renderEventsView();
      });
    }
    if ($('evFilterUpcoming')) $('evFilterUpcoming').addEventListener('click', function () { evUi.filter = 'upcoming'; renderEventsList(); });
    if ($('evFilterDate')) $('evFilterDate').addEventListener('click', function () { if (evUi.selectedDate) { evUi.filter = 'date'; renderEventsList(); } });
    if ($('evFilterAll')) $('evFilterAll').addEventListener('click', function () { evUi.filter = 'all'; renderEventsList(); });
    if ($('evEventsList')) {
      $('evEventsList').addEventListener('click', function (e) {
        var editBtn = e.target.closest('[data-ev-edit]');
        if (editBtn) {
          var api = window.ManagerCalendarEvents;
          var items = api ? api.listOn(editBtn.dataset.evDate) : [];
          var target = null;
          for (var i = 0; i < items.length; i++) if (items[i].id === editBtn.dataset.evEdit) { target = items[i]; break; }
          if (target) openEventModal({ event: target, trigger: editBtn });
          return;
        }
        var delBtn = e.target.closest('[data-ev-del]');
        if (delBtn) { deleteManagerEvent(delBtn.dataset.evDate, delBtn.dataset.evDel, delBtn); return; }
        var card = e.target.closest('[data-ev-card-date]');
        if (card && !e.target.closest('button')) {
          var iso = card.dataset.evCardDate;
          var parsed = window.ManagerCalendarEvents && window.ManagerCalendarEvents.parseKey(iso);
          if (parsed) { evUi.viewYear = parsed.getFullYear(); evUi.viewMonth = parsed.getMonth() + 1; }
          evUi.selectedDate = iso;
          renderEventsCalendar();
          renderEventsList();
        }
      });
    }

    if ($('btnEventModalClose')) $('btnEventModalClose').addEventListener('click', function () { closeEventModal(true); });
    if ($('btnEventModalCancel')) $('btnEventModalCancel').addEventListener('click', function () { closeEventModal(true); });
    if ($('eventModalOverlay')) $('eventModalOverlay').addEventListener('click', function (e) { if (e.target === this) closeEventModal(true); });
    if ($('eventModalForm')) {
      $('eventModalForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var api = window.ManagerCalendarEvents;
        if (!api) return;
        var d = $('eventDate').value;
        var title = ($('eventTitle').value || '').trim();
        var plan = ($('eventPlan').value || '').trim();
        var notes = ($('eventNotes').value || '').trim();
        if (!api.isIso(d)) { setEventModalError('Please choose an event date.'); return; }
        if (!title) { setEventModalError('Please enter an event name.'); $('eventTitle').focus(); return; }
        var saveBtn = $('btnEventModalSave');
        if (saveBtn) saveBtn.disabled = true;
        api.saveEvent({
          id: evUi.editId,
          date: d,
          prevDate: evUi.editPrevDate,
          title: title,
          plan: plan,
          notes: notes
        }).then(function () {
          var parsed = api.parseKey(d);
          if (parsed) { evUi.viewYear = parsed.getFullYear(); evUi.viewMonth = parsed.getMonth() + 1; }
          evUi.selectedDate = d;
          closeEventModal(true);
          renderEventsView();
          UI.toast(evUi.editId ? 'Event updated' : 'Event saved');
        }).catch(function (err) {
          setEventModalError((err && err.message) || 'Could not save event.');
        }).finally(function () {
          if (saveBtn) saveBtn.disabled = false;
        });
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (els.deleteOverlay && els.deleteOverlay.classList.contains('open')) return;
      if (evUi.modalOpen) closeEventModal(true);
      else if (evUi.dayOpen) closeDayEvents(true);
    });

    // Directory rows open the TA generator (mouse, Enter or Space).
    $('directoryTable').addEventListener('click', function (e) {
      var del = e.target.closest('.btn-person-del');
      if (del) { deleteDirectoryPerson(del.dataset.key, del); return; }
      var tr = e.target.closest('tr.directory-person');
      if (tr) openPersonPreview(tr.dataset.key, tr);
    });
    $('directoryTable').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var tr = e.target.closest && e.target.closest('tr.directory-person');
      if (!tr || e.target !== tr) return;
      e.preventDefault();
      openPersonPreview(tr.dataset.key, tr);
    });
    $('availForm').addEventListener('change', availFormChange);
    $('btnAvailClose').addEventListener('click', function () { closeAvailability(true); });
    $('btnAvailCancel').addEventListener('click', function () { closeAvailability(true); });
    $('crewPickSearch').addEventListener('input', crewPickDraw);
    $('crewPickList').addEventListener('click', function (e) {
      var b = e.target.closest('[role="option"]');
      if (b) crewPickChoose(Number(b.dataset.i));
    });
    $('btnCrewPickClose').addEventListener('click', function () { crewPickClose(true); });
    $('btnCrewPickCancel').addEventListener('click', function () { crewPickClose(true); });
    $('btnCrewPickClear').addEventListener('click', function () { crewPickClear(); });
    $('btnCrewPickUse').addEventListener('click', function () { crewPickCommit($('crewPickSearch').value.trim()); });
    $('crewPickOverlay').addEventListener('mousedown', function (e) { if (e.target === this) crewPickClose(true); });
    $('crewPickOverlay').addEventListener('keydown', function (e) {
      if (!crewPick.open || els.previewOverlay.classList.contains('open')) return;
      if (e.key === 'Escape') { e.preventDefault(); crewPickClose(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); crewPickMove(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); crewPickMove(-1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (crewPick.items.length) crewPickChoose(crewPick.active);
        else if ($('crewPickSearch').value.trim() && !activeSameCrewBase()) crewPickCommit($('crewPickSearch').value.trim());
      }
    });
    $('btnAvailSave').addEventListener('click', saveAvailability);
    $('btnAvailClear').addEventListener('click', clearAvailabilityAll);
    /* ===== Save as Image (directory): every name, with the TA indicator ===== */
    function buildDirectoryExport() {
      var total = 0, withTa = 0;
      directoryGroups.forEach(function (g) {
        g.rows.forEach(function (r) { total++; if (availHas(availKey(r, g))) withTa++; });
      });
      var wrap = document.createElement('div');
      wrap.className = 'directory-export';
      wrap.style.cssText = 'position:absolute;left:-99999px;top:0;background:#fff;padding:20px 22px;border:0;width:max-content;';
      var head = document.createElement('div');
      // plain header: no colour band, dark text on white
      head.style.cssText = 'margin:0 0 14px;padding:0;background:#fff;color:#18181b;';
      head.innerHTML =
        '<div class="directory-title text-[15px] font-semibold leading-5 text-ink" style="color:#18181b">' + esc($('directoryCard').querySelector('.directory-title').textContent) + '</div>' +
        '<div class="directory-subtitle mt-0.5 text-[13px] leading-5 text-ink-3" style="color:#71717a">' + esc($('directoryCard').querySelector('.directory-subtitle').textContent) + '</div>' +
        '<div style="margin-top:10px;font-size:12px;color:#3f3f46">' +
          '<span class="ta-dot has" style="border-color:#16a34a;background:#16a34a"></span>TA declared (' + withTa + ')&nbsp;&nbsp;&nbsp;' +
          '<span class="ta-dot" style="border-color:#a1a1aa"></span>No TA yet (' + (total - withTa) + ')&nbsp;&nbsp;·&nbsp;' + total + ' names' +
        '</div>';
      var table = $('directoryTable').cloneNode(true);
      table.removeAttribute('id');
      table.style.minWidth = '';
      var html = '';
      directoryGroups.forEach(function (g) {
        // colour per category in the image: CC red, GEL green, CREW blue
        var bar = { CC: '#c92a2a', GEL: '#2f9e44', CREW: '#1c7ed6' }[g.role] || '#8a949e';
        html += '<tr class="directory-group"><th scope="rowgroup" colspan="3" style="background:' + bar + ';--directory-group-border:' + bar + ';box-shadow:none;color:#fff"><div class="directory-group-line flex items-center justify-between gap-3 px-2"><span>' +
          esc(g.role) + '</span><span class="directory-group-count whitespace-nowrap text-[11px] font-medium" style="color:#fff">' + g.rows.length + (g.rows.length === 1 ? ' person' : ' people') + '</span></div></th></tr>';
        g.rows.forEach(function (r) {
          var has = availHas(availKey(r, g));
          html += '<tr class="directory-person"><td><span class="ta-dot' + (has ? ' has' : '') + '"></span>' + esc(r[0]) + '</td><td>' +
            (r[1] ? esc(r[1]) : '—') + '</td><td>' + esc(r[2]) + '</td></tr>';
        });
      });
      // the live table has one body per group plus an empty-state row; replace them all with one body
      Array.prototype.slice.call(table.querySelectorAll('tbody, tfoot')).forEach(function (el) { el.remove(); });
      var tbody = document.createElement('tbody');
      tbody.innerHTML = html;
      table.appendChild(tbody);
      // fixed width from the column widths (no percentage widths, so the capture is not stretched)
      // column widths come from the live table as drawn on screen (its widths can be set by CSS, not only inline)
      var liveWidths = Array.prototype.slice.call($('directoryTable').querySelectorAll('thead th')).map(function (th) { return Math.round(th.getBoundingClientRect().width); });
      var exportCols = table.querySelectorAll('colgroup col');
      exportCols.forEach(function (c, i) { c.style.setProperty('width', (liveWidths[i] || 0) + 'px', 'important'); });
      Array.prototype.slice.call(table.querySelectorAll('thead th')).forEach(function (th, i) { th.style.setProperty('width', (liveWidths[i] || 0) + 'px', 'important'); });
      var colW = liveWidths.reduce(function (n, w) { return n + w; }, 0);
      table.style.width = colW + 'px';
      table.style.maxWidth = 'none';
      // content-box sizing: padding (22px each side) and border (1px each side) are added outside the table width
      wrap.style.boxSizing = 'content-box';
      wrap.style.width = colW + 'px';
      wrap.appendChild(head);
      wrap.appendChild(table);
      return wrap;
    }
    // Picks the highest print-crisp capture scale (3x-4x) within safe cross-browser canvas bounds.
    function printExportScale(el, preferred) {
      var s = preferred || 3;
      var rect = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      var w = rect && rect.width ? rect.width : 1000;
      var h = rect && rect.height ? rect.height : 1000;
      var maxDim = 6500;
      var maxArea = 15000000;
      while (s > 2 && (w * s > maxDim || h * s > maxDim || (w * h * s * s) > maxArea)) {
        s = Math.max(2, Math.floor((s - 0.5) * 10) / 10);
      }
      return s;
    }
    // Crops the captured image to its content, then centres it on a white square with the same margin on every side (1:1, equal padding).
    function squareExportCanvas(src, pad) {
      var w = src.width, h = src.height;
      var d = src.getContext('2d').getImageData(0, 0, w, h).data;
      var minX = w, minY = h, maxX = -1, maxY = -1;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var i = (y * w + x) * 4;
          if (d[i + 3] > 0 && (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250)) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) return src;
      var cw = maxX - minX + 1, ch = maxY - minY + 1;
      var side = Math.max(cw, ch) + 2 * pad;
      var out = document.createElement('canvas');
      out.width = side; out.height = side;
      var o = out.getContext('2d');
      o.imageSmoothingEnabled = false;
      o.fillStyle = '#ffffff';
      o.fillRect(0, 0, side, side);
      o.drawImage(src, minX, minY, cw, ch, Math.round((side - cw) / 2), Math.round((side - ch) / 2), cw, ch);
      return out;
    }
    // Export only: match the schedule cells (13px text, 2px 4px padding), then widen the columns so the table is square with the title.
    function fitExportSquare(wrap) {
      var table = wrap.querySelector('table');
      if (!table) return;
      table.querySelectorAll('tbody td').forEach(function (td) {
        td.style.setProperty('font-size', '13px', 'important');
        td.style.setProperty('padding', '2px 4px', 'important');
        td.style.setProperty('line-height', '18px', 'important');
      });
      table.querySelectorAll('tbody th').forEach(function (th) {
        th.style.setProperty('font-size', '13px', 'important');
        th.style.setProperty('padding', '2px 4px', 'important');
        th.style.setProperty('line-height', '18px', 'important');
      });
      table.querySelectorAll('thead th').forEach(function (th) {
        th.style.setProperty('font-size', '11px', 'important');
        th.style.setProperty('padding', '2px 4px', 'important');
      });
      var oldT = table.getBoundingClientRect().width;
      var headBox = wrap.firstElementChild.getBoundingClientRect();
      var inkH = table.getBoundingClientRect().bottom - headBox.top;   // title block + table: the real visible height
      var newT = Math.max(oldT, Math.ceil(inkH) - 6);   // -6px: the title text and table border sit inside their boxes, so the visible height is a little smaller
      var k = newT / oldT;
      table.querySelectorAll('colgroup col, thead th').forEach(function (el) {
        var w = parseFloat(el.style.width) || el.getBoundingClientRect().width;
        el.style.setProperty('width', Math.round(w * k) + 'px', 'important');
      });
      table.style.width = newT + 'px';
      wrap.style.width = newT + 'px';
      // The table can render a little wider than its set width (cell borders, minimum widths): measure, then correct once.
      var drawn = table.getBoundingClientRect().width;
      if (Math.abs(drawn - newT) > 0.5) {
        var k2 = newT / drawn;
        table.querySelectorAll('colgroup col, thead th').forEach(function (el) {
          var w2 = parseFloat(el.style.width) || 0;
          el.style.setProperty('width', Math.round(w2 * k2) + 'px', 'important');
        });
        table.style.width = Math.round(newT * k2) + 'px';
        wrap.style.width = Math.round(newT * k2) + 'px';
      }
    }
    async function previewDirectoryImage() {
      if ($('btnPreviewXlsx')) $('btnPreviewXlsx').classList.add('hidden');
      var overlay = els.previewOverlay;
      var loading = els.previewLoading;
      var img = els.previewImg;
      var info = els.previewInfo;
      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      loading.innerHTML = LOADING_HTML;
      loading.classList.remove('hidden');
      img.classList.add('hidden');
      img.removeAttribute('src');
      info.textContent = '';
      capturedDataURL = null;

      var wrap = null;
      try {
        var h2c = await loadHtml2canvas();
        wrap = buildDirectoryExport();
        document.body.appendChild(wrap);
        fitExportSquare(wrap);
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
        var scale = printExportScale(wrap, 3);
        var captured = await h2c(wrap, { scale: scale, backgroundColor: '#ffffff', useCORS: true, logging: false });
        var canvas = squareExportCanvas(captured, Math.round(20 * scale));
        capturedDataURL = canvas.toDataURL('image/png');
        captureFilePrefix = 'crew-directory-';
        img.width = canvas.width;
        img.height = canvas.height;
        img.style.aspectRatio = canvas.width + " / " + canvas.height;
        img.src = capturedDataURL;
        img.classList.remove('hidden');
        loading.classList.add('hidden');
        var sizeKB = Math.round(capturedDataURL.length * 3 / 4 / 1024);
        info.textContent = canvas.width + ' × ' + canvas.height + ' px  ·  1:1 PNG  ·  ~' + sizeKB + ' KB';
      } catch (err) {
        loading.innerHTML = '<span style="color:#e03131;font-weight:600;">Error generating image</span>';
        console.error(err);
      } finally {
        if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    }
    function setDirectoryMenu(open, restoreFocus) {
      var panel = $('directoryMenuPanel');
      var btn = $('btnDirectoryMenu');
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && restoreFocus) btn.focus();
    }
    $('btnDirectoryMenu').addEventListener('click', function (e) {
      e.stopPropagation();
      setDirectoryMenu($('directoryMenuPanel').hidden);
    });
    document.addEventListener('click', function (e) {
      if (!$('directoryMenuPanel').hidden && !e.target.closest('.dir-menu')) setDirectoryMenu(false, false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('directoryMenuPanel').hidden) setDirectoryMenu(false, true);
    });
    $('btnDirectoryImage').addEventListener('click', function () { setDirectoryMenu(false, false); previewDirectoryImage(); });
    /* Tracking: the search box is the only toolbar control on this view. */
    els.trackingSearch.addEventListener('input', debounce(renderTracking, 90));
    els.availOverlay.addEventListener('click', function (e) {
      if (e.target === els.availOverlay) closeAvailability(true);
    });

    els.hamburger.addEventListener('click', toggleSidebar);
    els.sidebarOverlay.addEventListener('click', closeSidebar);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', queueOverlayViewportFit);
      window.visualViewport.addEventListener('scroll', queueOverlayViewportFit);
    }

    $('btnModalClose').addEventListener('click', closeModal);
    $('btnModalCancel').addEventListener('click', closeModal);
    $('btnModalSave').addEventListener('click', saveRow);
    $('btnGroupClose').addEventListener('click', closeGroupDialog);
    $('btnGroupCancel').addEventListener('click', closeGroupDialog);
    $('btnGroupSave').addEventListener('click', saveGroup);
    $('groupDialog').addEventListener('click', function (e) { if (e.target === this) closeGroupDialog(); });
    $('groupForm').addEventListener('input', function () { showGroupError(''); });
    $('groupForm').addEventListener('change', function () { showGroupError(''); });
    $('btnDeleteClose').addEventListener('click', function () { closeDeleteConfirmation(true); });
    $('btnDeleteCancel').addEventListener('click', function () { closeDeleteConfirmation(true); });
    $('btnDeleteConfirm').addEventListener('click', confirmDeleteRow);

    $('btnPreviewClose').addEventListener('click', closePreview);
    $('btnPreviewCancel').addEventListener('click', closePreview);
    if ($('btnPreviewXlsx')) $('btnPreviewXlsx').addEventListener('click', downloadFullScheduleXlsx);
    $('btnPreviewSave').addEventListener('click', downloadImage);

    els.modalOverlay.addEventListener('click', function (e) {
      if (e.target === els.modalOverlay) closeModal();
    });

    /* ===== Schedule Range & Sequential Day Switcher ===== */
    var rangeTrigger = null;
    function defaultScheduleRows() {
      return JSON.parse(JSON.stringify(defaultData));
    }

    function hasPlottedCrew(rows) {
      return (Array.isArray(rows) ? rows : []).some(function (r) {
        return r && r.type === 'crew' && (r.person || String(r.name || '').trim());
      });
    }

    function collectUnsavedDays() {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (!store || !range || !range.days) return [];
      var out = [];
      range.days.forEach(function (dk) {
        if (dk === activeScheduleDate) {
          var isDirty = !!dirtyDays[dk];
          var notDoneWithCrew = !store.isCompleted(dk) && hasPlottedCrew(data);
          if (isDirty || notDoneWithCrew) {
            out.push({ dateKey: dk, header: headerData, rows: data });
          }
          return;
        }
        var draft = loadDayDraft(dk);
        if (draft || dirtyDays[dk]) {
          var src = draft || store.dayRecord(dk) || { header: { date: dk }, rows: defaultScheduleRows() };
          out.push({ dateKey: dk, header: src.header || { date: dk }, rows: src.rows || [] });
        }
      });
      return out;
    }

    function updateSaveStateLabel() {
      var lbl = $('scheduleSaveState');
      var btn = $('btnSaveSchedule');
      var btnRetrieve = $('btnRetrieveSchedule');
      var btnLbl = $('saveScheduleLabel');
      var btnCopy = $('btnCopyReport');
      var btnSame = $('btnSameCrew');
      var btnSameLbl = $('sameCrewBtnLabel');
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (btnCopy) btnCopy.disabled = !range;
      var scGroups = (store && range) ? store.getSameCrewGroups() : [];
      if (btnSame) {
        btnSame.disabled = !range || range.days.length < 2;
        btnSame.classList.toggle('has-groups', scGroups.length > 0);
        if (btnSameLbl) btnSameLbl.textContent = scGroups.length ? ('Same People (' + scGroups.length + ')') : 'Same People';
      }
      var unsaved = range ? collectUnsavedDays() : [];
      if (btnLbl) btnLbl.textContent = unsaved.length > 1 ? ('Save (' + unsaved.length + ')') : 'Save';
      if (btnRetrieve) {
        var canRetrieveCurrent = !!(range && activeScheduleDate && (dirtyDays[activeScheduleDate] || loadDayDraft(activeScheduleDate)));
        var canRetrievePrev = !!(range && activeScheduleDate && store && store.canUndoDay && store.canUndoDay(activeScheduleDate));
        btnRetrieve.disabled = !canRetrieveCurrent && !canRetrievePrev;
        btnRetrieve.title = canRetrieveCurrent
          ? 'Retrieve saved schedule from the database (discard unsaved edits)'
          : (canRetrievePrev
            ? 'Retrieve previous saved schedule from the database'
            : 'No saved database schedule to retrieve for this date');
      }
      if (!btn) return;
      if (!range || !activeScheduleDate) {
        btn.disabled = true;
        if (lbl) lbl.textContent = 'No range set';
        return;
      }
      btn.disabled = false;
      var done = store.isCompleted(activeScheduleDate);
      var dirty = !!dirtyDays[activeScheduleDate];
      if (lbl) {
        if (dirty && unsaved.length > 1) lbl.textContent = unsaved.length + ' days unsaved';
        else if (dirty) lbl.textContent = 'Unsaved edits';
        else if (unsaved.length > 0) lbl.textContent = unsaved.length + (unsaved.length === 1 ? ' other day unsaved' : ' other days unsaved');
        else if (done) lbl.textContent = 'Saved in database';
        else lbl.textContent = 'Not yet completed';
      }
    }

    var dayPage = 0;
    function rangeLabelText(store, range, compact) {
      if (!range) return 'Set schedule range';
      var n = range.days.length;
      if (n === 1) return store.formatShort(range.start) + (compact ? '' : ' (1 day)');
      return store.formatShort(range.start) + ' – ' + store.formatShort(range.end) + (compact ? '' : (' (' + n + ' days)'));
    }

    function measureRightControlsWidth(rightBox) {
      if (!rightBox) return 220;
      var total = 0, count = 0;
      for (var i = 0; i < rightBox.children.length; i++) {
        var ch = rightBox.children[i];
        var w = ch.offsetWidth || 0;
        if (w > 0) {
          total += w;
          count++;
        }
      }
      if (!count) return 220;
      return total + (count - 1) * 6;
    }

    function computeRangeBarLayout(totalDays) {
      var bar = $('scheduleRangeBar');
      var rangeBtn = $('btnScheduleRange');
      var rightBox = bar ? bar.querySelector('.schedule-range-right') : null;
      var w = window.innerWidth || 1200;
      var narrow = w <= 600;
      var pillW = narrow ? 60 : 72;
      var gap = narrow ? 4 : 5;
      var step = pillW + gap;
      var navW = totalDays > 2 ? (narrow ? 86 : 96) : 0; // arrows + readout + gaps + cushion
      var measuredRight = measureRightControlsWidth(rightBox);
      var rightW = w >= 640 ? Math.max(160, measuredRight) : 0;
      var barCs = bar ? getComputedStyle(bar) : null;
      var padX = barCs ? (parseFloat(barCs.paddingLeft) || 0) + (parseFloat(barCs.paddingRight) || 0) : 32;
      var barInnerW = bar && bar.clientWidth ? Math.max(0, bar.clientWidth - padX) : 0;
      var btnW = rangeBtn ? Math.ceil(rangeBtn.getBoundingClientRect().width) : (narrow ? 120 : 180);
      if (!barInnerW || !btnW) {
        var fallback = w < 640 ? 2 : w < 900 ? 3 : w < 1150 ? 4 : 5;
        return { size: fallback, compact: w < 760 };
      }
      // Keep rangeBtn, pager (>= 2 items), and right save controls on one row when they fit cleanly.
      var singleAvail = barInnerW - btnW - rightW - 24;
      if (w > 640 && singleAvail >= navW + 2 * pillW + gap) {
        var fitSingle = Math.min(7, Math.max(2, Math.floor((singleAvail - navW + gap) / step)));
        return { size: fitSingle, compact: false };
      }
      // Otherwise right save controls sit on row 2, and pager stays beside rangeBtn on row 1.
      var leftAvail = barInnerW - btnW - (narrow ? 12 : 20);
      var fitBeside = Math.min(7, Math.max(2, Math.floor((leftAvail - navW + gap) / step)));
      return { size: fitBeside, compact: true };
    }

    function renderScheduleRangeBar(keepPage) {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      var bar = $('scheduleRangeBar');
      var rangeLbl = $('scheduleRangeLabel');
      var strip = $('scheduleDayStrip');
      var btnPrev = $('btnDayPrev');
      var btnNext = $('btnDayNext');
      var pageInfo = $('scheduleDayPageInfo');
      if (!strip || !rangeLbl) return;
      var narrow = (window.innerWidth || 1200) <= 600;
      if (!range) {
        dayPage = 0;
        rangeLbl.textContent = 'Set schedule range';
        strip.classList.add('is-empty');
        strip.style.removeProperty('--day-cols');
        strip.innerHTML = '<span class="text-[12px] text-ink-3 whitespace-nowrap">Minimum 1 day — set Start &amp; End dates to begin.</span>';
        if (bar) bar.classList.remove('is-compact');
        if (btnPrev) btnPrev.hidden = true;
        if (btnNext) btnNext.hidden = true;
        if (pageInfo) pageInfo.hidden = true;
        updateSaveStateLabel();
        return;
      }
      strip.classList.remove('is-empty');
      updateSaveStateLabel();
      var n = range.days.length;
      // Set range label first so rangeBtn.offsetWidth reflects the exact width at this viewport.
      rangeLbl.textContent = rangeLabelText(store, range, narrow);
      var layout = computeRangeBarLayout(n);
      var size = layout.size;
      if (bar) bar.classList.toggle('is-compact', !!layout.compact);
      var totalPages = Math.max(1, Math.ceil(n / size));
      if (!keepPage && activeScheduleDate) {
        var activeIdx = range.days.indexOf(activeScheduleDate);
        if (activeIdx !== -1) dayPage = Math.floor(activeIdx / size);
      }
      if (dayPage < 0) dayPage = 0;
      if (dayPage >= totalPages) dayPage = totalPages - 1;
      var slice = range.days.slice(dayPage * size, (dayPage + 1) * size);
      strip.style.setProperty('--day-cols', String(Math.max(1, slice.length)));
      var frag = document.createDocumentFragment();
      slice.forEach(function (dk) {
        var done = store.isCompleted(dk);
        var unlocked = store.isUnlocked(dk);
        var active = dk === activeScheduleDate;
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.day = dk;
        b.setAttribute('aria-selected', active ? 'true' : 'false');
        if (!unlocked) {
          b.disabled = true;
          b.setAttribute('aria-disabled', 'true');
        }
        var scGrp = store.sameCrewGroupFor ? store.sameCrewGroupFor(dk) : null;
        b.className = 'day-pill' + (done && unlocked ? ' is-done' : '') + (!unlocked ? ' is-locked' : '') + (active ? ' is-active' : '') + (scGrp ? ' is-same-crew' : '');
        var icon = !unlocked
          ? '<span class="day-pill-ic" aria-hidden="true"><i data-lucide="lock"></i></span>'
          : (done ? '<span class="day-pill-ic" aria-hidden="true"><i data-lucide="check"></i></span>' : '');
        b.innerHTML = icon + '<span>' + esc(store.formatShort(dk)) + '</span>';
        var scNote = scGrp
          ? (scGrp.isBase
            ? (' · Source people for ' + scGrp.dates.map(function (d) { return store.formatShort(d); }).join(', '))
            : (' · Same people as ' + store.formatShort(scGrp.base)))
          : '';
        b.title = (!unlocked
          ? ('Locked — complete ' + store.formatShort(store.blockingDateFor(dk)) + ' first')
          : (done ? (store.formatLong(dk) + ' (completed — click to view or edit)') : (store.formatLong(dk) + ' (active)'))) + scNote;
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
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons($('scheduleRangeBar'));
      updateSaveStateLabel();
    }

    function selectScheduleDay(dateKey) {
      var store = window.CrewScheduleStore;
      if (!store) return false;
      if (!store.isUnlocked(dateKey)) {
        var blocker = store.blockingDateFor(dateKey);
        UI.toast('Complete ' + store.formatShort(blocker) + ' first before scheduling ' + store.formatShort(dateKey) + '.');
        return false;
      }
      if (activeScheduleDate && dirtyDays[activeScheduleDate]) saveDayDraft();
      activeScheduleDate = dateKey;
      try { CrewKV.setItem(ACTIVE_DAY_KEY, dateKey); } catch (e) {}
      var draft = loadDayDraft(dateKey);
      var saved = store.dayRecord(dateKey);
      if (draft) {
        headerData = normalizeHeaderData(draft.header, dateKey);
        data = JSON.parse(JSON.stringify(draft.rows));
        dirtyDays[dateKey] = true;
      } else if (saved) {
        headerData = normalizeHeaderData(saved.header, dateKey);
        data = JSON.parse(JSON.stringify(saved.rows));
        delete dirtyDays[dateKey];
      } else {
        headerData = normalizeHeaderData(defaultHeader, dateKey);
        data = defaultScheduleRows();
        delete dirtyDays[dateKey];
      }
      syncScheduleTargetsInputs();
      writeHeader();
      writeData();
      renderScheduleRangeBar();
      render();
      return true;
    }

    function clearAllDayDrafts() {
      Object.keys(dirtyDays || {}).forEach(function (dk) { clearDayDraft(dk); });
      dirtyDays = Object.create(null);
      try {
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf(DAY_DRAFT_PREFIX) === 0) {
            try { CrewKV.removeItem(k); } catch (e) {}
            try { localStorage.removeItem(k); } catch (e) {}
          }
        });
      } catch (e) {}
    }

    function syncRangeOnLoad() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var range = store.getRange();
      if (!range) {
        var hadDate = !!activeScheduleDate || !!headerData.date;
        var hasPlotted = (Array.isArray(data) ? data : []).some(function (r) {
          return r && r.type === 'crew' && (r.person || String(r.name || '').trim());
        });
        activeScheduleDate = '';
        try { CrewKV.removeItem(ACTIVE_DAY_KEY); } catch (e) {}
        if (hadDate || hasPlotted || (typeof store.isLoaded === 'function' && store.isLoaded())) {
          clearAllDayDrafts();
          headerData = normalizeHeaderData(defaultHeader, '');
          data = defaultScheduleRows();
          syncScheduleTargetsInputs();
          writeHeader();
          writeData();
          render();
        }
        renderScheduleRangeBar();
        return;
      }
      var target = activeScheduleDate;
      if (!target || range.days.indexOf(target) === -1 || !store.isUnlocked(target)) {
        var stored = '';
        try { stored = CrewKV.getItem(ACTIVE_DAY_KEY) || ''; } catch (e) {}
        if (stored && range.days.indexOf(stored) !== -1 && store.isUnlocked(stored)) {
          target = stored;
        } else {
          target = store.firstUncompleted() || range.days[range.days.length - 1];
        }
      }
      if (activeScheduleDate !== target) {
        selectScheduleDay(target);
        return;
      }
      if (!dirtyDays[activeScheduleDate]) {
        var rec = store.dayRecord(activeScheduleDate);
        if (rec) {
          headerData = normalizeHeaderData(rec.header, activeScheduleDate);
          data = JSON.parse(JSON.stringify(rec.rows));
          syncScheduleTargetsInputs();
          writeHeader();
          writeData();
        } else if (hasPlottedCrew(data)) {
          headerData = normalizeHeaderData(defaultHeader, activeScheduleDate);
          data = defaultScheduleRows();
          syncScheduleTargetsInputs();
          writeHeader();
          writeData();
        }
      }
      renderScheduleRangeBar();
      render();
    }

    function updateRangePreview() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var s = $('rangeStart').value;
      var e = $('rangeEnd').value;
      var err = $('rangeErr');
      if (!s || !e || s > e) {
        $('rangeSpanCount').textContent = '—';
        $('rangeSpanText').textContent = 'Pick a valid start and end date (minimum 1 day).';
        err.hidden = true;
        return;
      }
      var days = store.daysBetween(s, e) + 1;
      $('rangeSpanCount').textContent = days + (days === 1 ? ' day' : ' days');
      $('rangeSpanText').textContent = days === 1
        ? store.formatLong(s)
        : (store.formatLong(s) + ' — ' + store.formatLong(e));
      err.hidden = true;
    }

    function openRangeModal(trigger) {
      var overlay = $('rangeOverlay');
      if (!overlay) return;
      rangeTrigger = trigger || document.activeElement;
      var startEl = $('rangeStart'), endEl = $('rangeEnd'), daysEl = $('rangeDays');
      startEl.value = '';
      endEl.min = '';
      endEl.value = '';
      daysEl.value = '';
      UI.refreshDate(startEl);
      UI.refreshDate(endEl);
      $('rangeErr').hidden = true;
      updateRangePreview();
      els.rangeOverlay = overlay;
      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!overlay.classList.contains('open')) return;
        (startEl.__uiBtn && startEl.__uiBtn.isConnected ? startEl.__uiBtn : startEl).focus();
      });
    }

    function closeRangeModal(restoreFocus) {
      var overlay = $('rangeOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      overlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var tr = rangeTrigger;
      rangeTrigger = null;
      if (restoreFocus && tr && tr.isConnected) tr.focus();
    }

    function applyRangeModal() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var start = $('rangeStart').value;
      var end = $('rangeEnd').value;
      var err = $('rangeErr');
      if (!start || !end) {
        err.textContent = 'Pick both a start date and an end date.';
        err.hidden = false;
        return;
      }
      if (end < start) {
        err.textContent = 'End date must be on or after the start date (minimum 1 day).';
        err.hidden = false;
        return;
      }
      var days = store.daysBetween(start, end) + 1;
      if (days < 1 || days > 366) {
        err.textContent = 'Range must be between 1 and 366 days.';
        err.hidden = false;
        return;
      }
      $('btnRangeApply').disabled = true;
      store.setRange(start, end).then(function (range) {
        $('btnRangeApply').disabled = false;
        closeRangeModal(false);
        var next = store.firstUncompleted() || range.days[0];
        selectScheduleDay(next);
        UI.toast(days === 1
          ? ('Schedule set for ' + store.formatShort(start) + ' (1 day).')
          : ('Schedule range set: ' + store.formatShort(start) + ' – ' + store.formatShort(end) + ' (' + days + ' days).'));
      }).catch(function (e) {
        $('btnRangeApply').disabled = false;
        err.textContent = (e && e.message) || 'Could not save range.';
        err.hidden = false;
      });
    }

    /* ===== Same People Dates Modal ===== */
    var sameCrewTrigger = null;
    var sameCrewDraftGroups = [];
    var sameCrewSelectedDates = [];

    function sameCrewUsedMap() {
      var used = {};
      sameCrewDraftGroups.forEach(function (g) {
        used[g.base] = true;
        (g.dates || []).forEach(function (dk) { used[dk] = true; });
      });
      return used;
    }

    function renderSameCrewModal() {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      var listEl = $('sameCrewGroupsList');
      var gridEl = $('sameCrewDateGrid');
      var previewEl = $('sameCrewPreview');
      var btnAdd = $('btnSameCrewAddGroup');
      var errEl = $('sameCrewErr');
      if (!store || !range || !gridEl) return;
      if (errEl) errEl.hidden = true;

      if (listEl) {
        if (sameCrewDraftGroups.length) {
          listEl.hidden = false;
          listEl.innerHTML = sameCrewDraftGroups.map(function (g, idx) {
            var follow = g.dates.map(function (d) { return store.formatShort(d); }).join(', ');
            return '<div class="same-crew-group-card">' +
              '<div class="min-w-0 flex-1 truncate"><strong>' + esc(store.formatShort(g.base)) + '</strong> → ' + esc(follow) + '</div>' +
              '<div class="flex shrink-0 items-center gap-1">' +
                '<button type="button" class="btn btn-secondary border-line bg-white text-ink hover:bg-gray-100" data-sc-edit="' + idx + '">Edit</button>' +
                '<button type="button" class="btn btn-secondary border-line bg-white text-danger hover:bg-red-50" data-sc-del="' + idx + '">Remove</button>' +
              '</div>' +
            '</div>';
          }).join('');
        } else {
          listEl.hidden = true;
          listEl.innerHTML = '';
        }
      }

      var used = sameCrewUsedMap();
      var sortedSel = sameCrewSelectedDates.slice().sort();
      var basePreview = sortedSel.length >= 2 ? sortedSel[0] : '';

      gridEl.innerHTML = '';
      var frag = document.createDocumentFragment();
      range.days.forEach(function (dk) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.day = dk;
        var isSel = sortedSel.indexOf(dk) !== -1;
        var isBase = dk === basePreview;
        var isClaimed = !!used[dk] && !isSel;
        b.disabled = isClaimed;
        b.className = 'same-crew-chip' + (isBase ? ' is-base' : (isSel ? ' is-selected' : ''));
        b.textContent = store.formatShort(dk) + (isBase ? ' (Base)' : '');
        b.title = isClaimed
          ? (store.formatLong(dk) + ' — already in another group above')
          : (isBase ? 'Base date — crew plotted here define the list for linked dates' : store.formatLong(dk));
        frag.appendChild(b);
      });
      gridEl.appendChild(frag);

      if (btnAdd) btnAdd.disabled = sortedSel.length < 2;
      if (previewEl) {
        if (sortedSel.length < 2) {
          previewEl.textContent = 'Pick at least 2 dates to link.';
        } else {
          var followLabels = sortedSel.slice(1).map(function (d) { return store.formatShort(d); }).join(', ');
          previewEl.innerHTML = 'Base: <strong>' + esc(store.formatShort(sortedSel[0])) + '</strong> → Same people on: <strong>' + esc(followLabels) + '</strong>. Other dates stay normal.';
        }
      }
    }

    function commitSameCrewSelection() {
      var sorted = sameCrewSelectedDates.slice().sort();
      if (sorted.length < 2) return false;
      sameCrewDraftGroups.push({ base: sorted[0], dates: sorted.slice(1) });
      sameCrewSelectedDates = [];
      return true;
    }

    function openSameCrewModal(trigger) {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (!store || !range || range.days.length < 2) {
        UI.toast('Set a schedule range of at least 2 days first.');
        return;
      }
      var overlay = $('sameCrewOverlay');
      if (!overlay) return;
      sameCrewTrigger = trigger || document.activeElement;
      var existing = store.getSameCrewGroups();
      if (existing.length === 1) {
        sameCrewDraftGroups = [];
        sameCrewSelectedDates = [existing[0].base].concat(existing[0].dates || []);
      } else {
        sameCrewDraftGroups = existing.map(function (g) {
          return { base: g.base, dates: (g.dates || []).slice() };
        });
        sameCrewSelectedDates = [];
      }
      renderSameCrewModal();
      els.sameCrewOverlay = overlay;
      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!overlay.classList.contains('open')) return;
        var firstChip = $('sameCrewDateGrid') && $('sameCrewDateGrid').querySelector('button:not(:disabled)');
        (firstChip || $('btnSameCrewApply')).focus();
      });
    }

    function closeSameCrewModal(restoreFocus) {
      var overlay = $('sameCrewOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      overlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var tr = sameCrewTrigger;
      sameCrewTrigger = null;
      if (restoreFocus && tr && tr.isConnected) tr.focus();
    }

    function applySameCrewModal() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var errEl = $('sameCrewErr');
      if (sameCrewSelectedDates.length === 1) {
        if (errEl) {
          errEl.textContent = 'Select at least 2 dates for a Same People group, or unselect the single date.';
          errEl.hidden = false;
        }
        return;
      }
      var groupsToSave = sameCrewDraftGroups.slice();
      if (sameCrewSelectedDates.length >= 2) {
        var sorted = sameCrewSelectedDates.slice().sort();
        groupsToSave.push({ base: sorted[0], dates: sorted.slice(1) });
      }
      $('btnSameCrewApply').disabled = true;
      store.setSameCrewGroups(groupsToSave).then(function (saved) {
        $('btnSameCrewApply').disabled = false;
        closeSameCrewModal(false);
        renderScheduleRangeBar();
        render();
        if (!saved.length) {
          UI.toast('Same People groups cleared. All dates use the normal full crew list.');
        } else {
          var summary = saved.map(function (g) {
            return store.formatShort(g.base) + ' → ' + g.dates.map(function (d) { return store.formatShort(d); }).join(', ');
          }).join(' | ');
          UI.toast('Same People active: ' + summary);
        }
      }).catch(function (e) {
        $('btnSameCrewApply').disabled = false;
        if (errEl) {
          errEl.textContent = (e && e.message) || 'Could not save Same People dates.';
          errEl.hidden = false;
        }
      });
    }

    function completeCurrentDay() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var range = store.getRange();
      if (!range || !activeScheduleDate) {
        UI.toast('Set a schedule range first.');
        openRangeModal($('btnScheduleRange'));
        return;
      }
      var wasDone = store.isCompleted(activeScheduleDate);
      var savedDate = activeScheduleDate;
      var btnSave = $('btnSaveSchedule');
      if (btnSave) btnSave.disabled = true;
      store.saveDay(savedDate, { header: headerData, rows: data }).then(function (res) {
        clearDayDraft(savedDate);
        delete dirtyDays[savedDate];
        if (trackingReady) renderTracking();
        var next = store.firstUncompleted();
        if (res && res.cleared) {
          if (next && next !== savedDate && !store.isUnlocked(savedDate)) {
            selectScheduleDay(next);
          } else {
            renderScheduleRangeBar();
            render();
          }
          UI.toast(wasDone
            ? (store.formatShort(savedDate) + ' cleared and saved. Following dates are now locked.')
            : (store.formatShort(savedDate) + ' saved as cleared (not completed).'));
        } else if (!wasDone && next && next !== savedDate) {
          selectScheduleDay(next);
          UI.toast(store.formatShort(savedDate) + ' saved to database. ' + store.formatShort(next) + ' is now unlocked.');
        } else if (!next && !wasDone) {
          renderScheduleRangeBar();
          render();
          UI.toast(store.formatShort(savedDate) + ' saved! All ' + range.days.length + (range.days.length === 1 ? ' day is' : ' days are') + ' completed.');
        } else {
          renderScheduleRangeBar();
          render();
          UI.toast(store.formatShort(savedDate) + ' schedule updated in database.');
        }
      }).catch(function (err) {
        updateSaveStateLabel();
        console.error(err);
        UI.toast((err && err.message) || 'Could not save schedule day. Check the internet connection.');
      }).finally(function () {
        updateSaveStateLabel();
      });
    }

    function saveAllDays() {
      var store = window.CrewScheduleStore;
      if (!store) return;
      var range = store.getRange();
      if (!range) {
        UI.toast('Set a schedule range first.');
        openRangeModal($('btnScheduleRange'));
        return;
      }
      var items = collectUnsavedDays();
      if (!items.length) {
        UI.toast('All scheduled days are already saved in the database.');
        return;
      }
      var btnSave = $('btnSaveSchedule');
      if (btnSave) btnSave.disabled = true;
      store.saveManyDays(items).then(function (savedList) {
        items.forEach(function (it) {
          clearDayDraft(it.dateKey);
          delete dirtyDays[it.dateKey];
        });
        if (trackingReady) renderTracking();
        var next = store.firstUncompleted();
        var activeSaved = items.some(function (it) { return it.dateKey === activeScheduleDate; });
        var hasCleared = (savedList || []).some(function (r) { return r && r.cleared; });
        var n = savedList ? savedList.length : items.length;
        if (activeScheduleDate && !store.isUnlocked(activeScheduleDate) && next) {
          selectScheduleDay(next);
          UI.toast('Saved ' + n + (n === 1 ? ' day' : ' days') + '. Following dates after ' + store.formatShort(next) + ' are locked.');
        } else if (activeSaved && next && next !== activeScheduleDate && !dirtyDays[next] && !hasCleared) {
          selectScheduleDay(next);
          UI.toast('Saved all ' + n + (n === 1 ? ' day' : ' days') + ' to database. ' + store.formatShort(next) + ' is now unlocked.');
        } else {
          renderScheduleRangeBar();
          render();
          UI.toast('Saved all ' + n + (n === 1 ? ' day' : ' days') + ' to database.');
        }
      }).catch(function (err) {
        updateSaveStateLabel();
        console.error(err);
        UI.toast((err && err.message) || 'Could not save all schedule days. Check the internet connection.');
      }).finally(function () {
        updateSaveStateLabel();
      });
    }

    function applyScheduleStateForDay(dateKey, rec) {
      if (rec) {
        headerData = normalizeHeaderData(rec.header, dateKey);
        data = JSON.parse(JSON.stringify(rec.rows));
      } else {
        headerData = normalizeHeaderData(defaultHeader, dateKey);
        data = defaultScheduleRows();
      }
      syncScheduleTargetsInputs();
      writeHeader();
      writeData();
    }

    function retrieveCurrentScheduleDay(trigger) {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (!store || !range || !activeScheduleDate) {
        UI.toast('Set a schedule range first.');
        openRangeModal(trigger || $('btnScheduleRange'));
        return;
      }
      var dateKey = activeScheduleDate;
      var hasUnsaved = !!(dirtyDays[dateKey] || loadDayDraft(dateKey));
      if (hasUnsaved) {
        var dbRec = store.dayRecord(dateKey);
        clearDayDraft(dateKey);
        delete dirtyDays[dateKey];
        applyScheduleStateForDay(dateKey, dbRec);
        renderScheduleRangeBar();
        render();
        UI.toast(dbRec
          ? ('Retrieved saved schedule for ' + store.formatShort(dateKey) + ' from the database.')
          : ('Retrieved database state — ' + store.formatShort(dateKey) + ' has no saved schedule yet.'));
        return;
      }
      if (!store.canUndoDay || !store.canUndoDay(dateKey)) {
        UI.toast('No saved schedule to retrieve for ' + store.formatShort(dateKey) + '.');
        updateSaveStateLabel();
        return;
      }
      UI.confirm({
        title: 'Retrieve previous schedule from database?',
        message: 'Retrieve the previous saved schedule in the database for ' + store.formatLong(dateKey) + '?',
        okLabel: 'Retrieve from Database'
      }).then(function (ok) {
        if (!ok) {
          if (trigger && trigger.isConnected && trigger.focus) trigger.focus();
          return;
        }
        var btnRetrieve = $('btnRetrieveSchedule');
        if (btnRetrieve) btnRetrieve.disabled = true;
        store.undoDay(dateKey).then(function (res) {
          clearDayDraft(dateKey);
          delete dirtyDays[dateKey];
          applyScheduleStateForDay(dateKey, res && res.record ? res.record : null);
          if (trackingReady) renderTracking();
          if (!store.isUnlocked(dateKey)) {
            var next = store.firstUncompleted();
            if (next) selectScheduleDay(next);
            else { renderScheduleRangeBar(); render(); }
          } else {
            renderScheduleRangeBar();
            render();
          }
          UI.toast((res && res.cleared)
            ? ('Retrieved previous state — ' + store.formatShort(dateKey) + ' reverted to uncompleted in database.')
            : ('Retrieved previous database schedule for ' + store.formatShort(dateKey) + '.'));
        }).catch(function (err) {
          console.error(err);
          UI.toast((err && err.message) || 'Could not retrieve schedule day. Check the internet connection.');
        }).finally(function () {
          updateSaveStateLabel();
        });
      });
    }

    var saveChoiceTrigger = null;
    function openSaveChoiceModal(trigger) {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (!store || !range || !activeScheduleDate) {
        UI.toast('Set a schedule range first.');
        openRangeModal(trigger || $('btnScheduleRange'));
        return;
      }
      var overlay = $('saveChoiceOverlay');
      if (!overlay) { completeCurrentDay(); return; }
      saveChoiceTrigger = trigger || document.activeElement;
      var done = store.isCompleted(activeScheduleDate);
      var hasPlotted = hasPlottedCrew(data);
      var activeLabel = store.formatShort(activeScheduleDate);
      var unsaved = collectUnsavedDays();

      if (!hasPlotted) {
        $('saveChoiceCurrentTitle').textContent = done ? 'Clear & Undo Day' : 'Save Cleared Day';
        $('saveChoiceCurrentDesc').textContent = done
          ? ('Remove ' + activeLabel + ' from completed days and lock following dates')
          : ('Save ' + activeLabel + ' as cleared (uncompleted) and keep following dates locked');
      } else {
        $('saveChoiceCurrentTitle').textContent = done ? 'Save Changes' : 'Save & Complete Day';
        $('saveChoiceCurrentDesc').textContent = done
          ? ('Update only ' + activeLabel + ' in the database')
          : ('Complete and save only ' + activeLabel + ' to the database');
      }

      var btnAll = $('btnSaveChoiceAll');
      if (unsaved.length > 0) {
        btnAll.disabled = false;
        $('saveChoiceAllTitle').textContent = unsaved.length === 1 ? 'Save All (1 day)' : ('Save All (' + unsaved.length + ' days)');
        $('saveChoiceAllDesc').textContent = 'Save all unsaved changes: ' + unsaved.map(function (it) { return store.formatShort(it.dateKey); }).join(', ');
      } else {
        btnAll.disabled = true;
        $('saveChoiceAllTitle').textContent = 'Save All';
        $('saveChoiceAllDesc').textContent = 'All scheduled days are already up to date in the database';
      }

      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!overlay.classList.contains('open')) return;
        $('btnSaveChoiceCurrent').focus();
      });
    }

    function closeSaveChoiceModal(restoreFocus) {
      var overlay = $('saveChoiceOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      overlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var tr = saveChoiceTrigger;
      saveChoiceTrigger = null;
      if (restoreFocus && tr && tr.isConnected) tr.focus();
    }

    function allRosterKeys() {
      var out = [];
      directoryGroups.forEach(function (g) {
        (g.rows || []).forEach(function (row) {
          out.push(g.role + '|' + row[0] + '|' + row[2]);
        });
      });
      return out;
    }

    function clearScheduleWorkspace(rangeDays) {
      (rangeDays || []).forEach(function (dk) { clearDayDraft(dk); });
      activeScheduleDate = '';
      dirtyDays = Object.create(null);
      try { CrewKV.removeItem(ACTIVE_DAY_KEY); } catch (e) {}
      headerData = normalizeHeaderData(defaultHeader, '');
      data = defaultScheduleRows();
      syncScheduleTargetsInputs();
      writeHeader();
      writeData();
      renderScheduleRangeBar();
      render();
    }

    function syncRestDaysFromRange(trigger) {
      var store = window.CrewScheduleStore;
      var rest = window.CrewRestDay;
      if (!store || !rest || typeof store.rangeRestSnapshot !== 'function' || typeof rest.saveMany !== 'function') {
        UI.toast('Schedule or rest day data is unavailable.');
        return;
      }
      var range = store.getRange();
      if (!range) {
        UI.toast('Set a schedule range first.');
        return;
      }
      var snap = store.rangeRestSnapshot(allRosterKeys());
      if (snap.completedCount < snap.totalDays) {
        UI.toast('Complete all ' + snap.totalDays + ' day' + (snap.totalDays === 1 ? '' : 's') +
          ' in this range before updating rest days (' + snap.completedCount + ' of ' + snap.totalDays + ' completed).');
        return;
      }
      var rangeLabel = store.formatShort(range.start) + (range.start === range.end ? '' : ' – ' + store.formatShort(range.end));
      var warn1Title = snap.updateCount ? 'Update RD and Reset?' : 'Reset schedule range?';
      var warn1Msg = snap.updateCount
        ? ('This will update each crew member\'s Last Rest Day in Tracking to the latest unplotted day from ' + rangeLabel +
            ' (all ' + snap.totalDays + ' day' + (snap.totalDays === 1 ? '' : 's') + ' completed) and reset the active schedule range.\n\n' +
            '• ' + snap.updateCount + ' crew member' + (snap.updateCount === 1 ? '' : 's') + ' will be updated to their latest Last Rest Day.\n' +
            '• Crew plotted on every day keep their previous Last Rest Day.\n' +
            '• The active date range and daily schedule will reset for a new range.')
        : ('All ' + snap.totalDays + ' day' + (snap.totalDays === 1 ? '' : 's') + ' in ' + rangeLabel +
            ' are completed, and all crew were plotted on every day (their previous Last Rest Day stays unchanged).\n\n' +
            'Continuing will reset the active date range and clear the schedule so you can start a new range.');
      UI.confirm({
        title: warn1Title,
        message: warn1Msg,
        okLabel: 'Continue'
      }).then(function (ok1) {
        if (!ok1) {
          if (trigger && trigger.isConnected && trigger.focus) trigger.focus();
          return;
        }
        return UI.confirm({
          title: 'Final Warning: Permanent Reset',
          message: 'Warning: Once you proceed, it will NOT restore any data from the previous schedule (' + rangeLabel + ').\n\n' +
            'Last Rest Days will be updated to the latest and all schedule entries from the previous range will be permanently cleared.',
          okLabel: 'Update RD & Reset',
          danger: true,
          countdown: 3
        }).then(function (ok2) {
          if (!ok2) {
            if (trigger && trigger.isConnected && trigger.focus) trigger.focus();
            return;
          }
          var btnA = $('btnSyncRestDays');
          var btnB = $('btnTrackingSyncRestDays');
          if (btnA) btnA.disabled = true;
          if (btnB) btnB.disabled = true;
          var saveOp = snap.updateCount ? rest.saveMany(snap.updates) : Promise.resolve({ ok: true, count: 0 });
          saveOp.then(function (res) {
            var clearOp = typeof store.clearActiveRange === 'function' ? store.clearActiveRange() : Promise.resolve();
            return clearOp.then(function () { return res; });
          }).then(function (res) {
            if (btnA) btnA.disabled = false;
            if (btnB) btnB.disabled = false;
            clearScheduleWorkspace(range.days);
            if (trackingReady) renderTracking();
            var n = (res && res.count) || 0;
            UI.toast(n
              ? ('Updated last rest day to latest for ' + n + ' crew member' + (n === 1 ? '' : 's') + ' from ' + rangeLabel + ' and reset the schedule range.')
              : ('Reset ' + rangeLabel + ' — schedule is ready for a new range.'));
          }).catch(function (err) {
            if (btnA) btnA.disabled = false;
            if (btnB) btnB.disabled = false;
            console.error(err);
            UI.toast('Could not update rest days. Check the internet connection.');
          });
        });
      });
    }

    /* ===== Copy Schedule Report (plug-and-play message for crew) ===== */
    var reportTrigger = null;
    var REPORT_CREW_URL = 'https://workdata.dpdns.org/people/';
    var REPORT_MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    function formatReportRangeTitle(store, startKey, endKey) {
      var s = store.parseKey(startKey);
      var e = store.parseKey(endKey);
      if (!s || !e) return '';
      var sm = REPORT_MONTHS_FULL[s.getMonth()], sd = s.getDate(), sy = s.getFullYear();
      var em = REPORT_MONTHS_FULL[e.getMonth()], ed = e.getDate(), ey = e.getFullYear();
      if (startKey === endKey) return sm + ' ' + sd + ', ' + sy;
      if (sy === ey && s.getMonth() === e.getMonth()) return sm + ' ' + sd + '–' + ed + ', ' + sy;
      if (sy === ey) return sm + ' ' + sd + ' – ' + em + ' ' + ed + ', ' + sy;
      return sm + ' ' + sd + ', ' + sy + ' – ' + em + ' ' + ed + ', ' + ey;
    }

    function formatReportDay(store, dateKey) {
      var d = store.parseKey(dateKey);
      if (!d) return String(dateKey || '');
      try {
        return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      } catch (e) {
        return store.formatShort(dateKey);
      }
    }

    function buildScheduleReport() {
      var store = window.CrewScheduleStore;
      var range = store ? store.getRange() : null;
      if (!store || !range || !range.days || !range.days.length) return null;

      var now = new Date();
      var hr = now.getHours();
      var greeting = hr < 12 ? 'Good Morning' : (hr < 18 ? 'Good Afternoon' : 'Good Evening');
      var today = store.keyOf(now);
      var tomorrow = store.addDays(today, 1);

      var reportDays = range.days.slice();
      var rangeTitle = formatReportRangeTitle(store, range.start, range.end);

      var lines = [];

      reportDays.forEach(function (dk) {
        var done = store.isCompleted(dk);
        var label = formatReportDay(store, dk);
        var relTag = dk < today ? ' (Past Date)' : (dk === today ? ' (Today)' : (dk === tomorrow ? ' (Tomorrow)' : ''));
        if (!done) {
          lines.push('- ' + label + relTag + ' — No schedule yet');
        } else if (dk > tomorrow) {
          lines.push('- ' + label + ' — Future Schedule (Not final, subject to change)');
        } else {
          lines.push('- ' + label + relTag + ' — Current Finished');
        }
      });

      var parts = [
        greeting + ', this is the schedule for ' + rangeTitle + '.',
        '',
        'Schedule Summary:'
      ].concat(lines).concat([
        '',
        'View the schedule here:',
        REPORT_CREW_URL,
        '',
        'Note: I will also send schedule images for those who cannot access the link or have limited internet access.',
        '',
        'Thank you.'
      ]);

      return {
        text: parts.join('\n'),
        hasUnsavedActive: collectUnsavedDays().length > 0
      };
    }

    function fallbackExecCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }

    function copyTextToClipboard(text) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(function () {
          return true;
        }).catch(function () {
          return fallbackExecCopy(text);
        });
      }
      return Promise.resolve(fallbackExecCopy(text));
    }

    function openReportModal(text, trigger) {
      var overlay = $('reportOverlay');
      var ta = $('reportTextArea');
      if (!overlay || !ta) return;
      reportTrigger = trigger || document.activeElement;
      ta.value = text;
      overlay.classList.add('open');
      fitOverlayToVisibleViewport(overlay);
      els.sidebar.setAttribute('inert', '');
      els.main.setAttribute('inert', '');
      requestAnimationFrame(function () {
        if (!overlay.classList.contains('open')) return;
        ta.focus();
        ta.select();
      });
    }

    function closeReportModal(restoreFocus) {
      var overlay = $('reportOverlay');
      if (!overlay || !overlay.classList.contains('open')) return;
      overlay.classList.remove('open');
      els.sidebar.removeAttribute('inert');
      els.main.removeAttribute('inert');
      var tr = reportTrigger;
      reportTrigger = null;
      if (restoreFocus && tr && tr.isConnected) tr.focus();
    }

    function copyScheduleReport(trigger) {
      var report = buildScheduleReport();
      if (!report) {
        UI.toast('Set a schedule range first before copying a report.');
        openRangeModal(trigger || $('btnScheduleRange'));
        return;
      }
      copyTextToClipboard(report.text).then(function (ok) {
        if (ok) {
          UI.toast(report.hasUnsavedActive
            ? 'Report copied. Note: unsaved edits remain — click Save to publish.'
            : 'Schedule report copied. Ready to paste and send.');
        } else {
          openReportModal(report.text, trigger);
        }
      });
    }

    (function wireScheduleRange() {
      var btnRange = $('btnScheduleRange');
      var btnRangeActions = $('btnRangeActions');
      var rangeActionsPanel = $('rangeActionsPanel');
      var btnSameCrew = $('btnSameCrew');
      var strip = $('scheduleDayStrip');
      var btnPrev = $('btnDayPrev');
      var btnNext = $('btnDayNext');
      var btnRetrieve = $('btnRetrieveSchedule');
      var btnSave = $('btnSaveSchedule');
      var btnCopy = $('btnCopyReport');
      var btnSync = $('btnSyncRestDays');
      var btnTrackSync = $('btnTrackingSyncRestDays');
      var overlay = $('rangeOverlay');
      var sameCrewOv = $('sameCrewOverlay');
      var reportOv = $('reportOverlay');
      var saveChoiceOv = $('saveChoiceOverlay');
      function setRangeActionsMenu(open, restoreFocus) {
        if (!rangeActionsPanel || !btnRangeActions) return;
        rangeActionsPanel.hidden = !open;
        btnRangeActions.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!open && restoreFocus) btnRangeActions.focus();
      }
      if (btnRangeActions && rangeActionsPanel) {
        btnRangeActions.addEventListener('click', function (e) {
          e.stopPropagation();
          setRangeActionsMenu(rangeActionsPanel.hidden);
        });
        document.addEventListener('click', function (e) {
          if (!rangeActionsPanel.hidden && !e.target.closest('.range-actions-menu')) setRangeActionsMenu(false, false);
        });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && !rangeActionsPanel.hidden) setRangeActionsMenu(false, true);
        });
      }
      if (btnRange) btnRange.addEventListener('click', function () { setRangeActionsMenu(false, false); openRangeModal(btnRange); });
      if (btnSameCrew) btnSameCrew.addEventListener('click', function () { setRangeActionsMenu(false, false); openSameCrewModal(btnRangeActions || btnSameCrew); });
      if (sameCrewOv) {
        els.sameCrewOverlay = sameCrewOv;
        $('btnSameCrewClose').addEventListener('click', function () { closeSameCrewModal(true); });
        $('btnSameCrewCancel').addEventListener('click', function () { closeSameCrewModal(true); });
        $('btnSameCrewApply').addEventListener('click', applySameCrewModal);
        $('btnSameCrewClear').addEventListener('click', function () {
          sameCrewDraftGroups = [];
          sameCrewSelectedDates = [];
          renderSameCrewModal();
        });
        $('btnSameCrewAddGroup').addEventListener('click', function () {
          if (commitSameCrewSelection()) renderSameCrewModal();
        });
        $('sameCrewDateGrid').addEventListener('click', function (e) {
          var chip = e.target.closest('button[data-day]');
          if (!chip || chip.disabled) return;
          var dk = chip.dataset.day;
          var idx = sameCrewSelectedDates.indexOf(dk);
          if (idx === -1) sameCrewSelectedDates.push(dk);
          else sameCrewSelectedDates.splice(idx, 1);
          renderSameCrewModal();
        });
        $('sameCrewGroupsList').addEventListener('click', function (e) {
          var delBtn = e.target.closest('button[data-sc-del]');
          if (delBtn) {
            var di = Number(delBtn.dataset.scDel);
            if (!isNaN(di)) { sameCrewDraftGroups.splice(di, 1); renderSameCrewModal(); }
            return;
          }
          var editBtn = e.target.closest('button[data-sc-edit]');
          if (editBtn) {
            var ei = Number(editBtn.dataset.scEdit);
            if (!isNaN(ei) && sameCrewDraftGroups[ei]) {
              if (sameCrewSelectedDates.length >= 2) commitSameCrewSelection();
              var grp = sameCrewDraftGroups.splice(ei, 1)[0];
              sameCrewSelectedDates = [grp.base].concat(grp.dates || []);
              renderSameCrewModal();
            }
          }
        });
        sameCrewOv.addEventListener('click', function (e) { if (e.target === sameCrewOv) closeSameCrewModal(true); });
      }
      if (btnRetrieve) btnRetrieve.addEventListener('click', function () { setRangeActionsMenu(false, false); retrieveCurrentScheduleDay(btnRangeActions || btnRetrieve); });
      if (btnSave) btnSave.addEventListener('click', function () { setRangeActionsMenu(false, false); openSaveChoiceModal(btnSave); });
      if (btnCopy) btnCopy.addEventListener('click', function () { setRangeActionsMenu(false, false); copyScheduleReport(btnRangeActions || btnCopy); });
      if (btnSync) btnSync.addEventListener('click', function () { setRangeActionsMenu(false, false); syncRestDaysFromRange(btnRangeActions || btnSync); });
      if (btnTrackSync) btnTrackSync.addEventListener('click', function () { syncRestDaysFromRange(btnTrackSync); });
      if (saveChoiceOv) {
        $('btnSaveChoiceClose').addEventListener('click', function () { closeSaveChoiceModal(true); });
        $('btnSaveChoiceCancel').addEventListener('click', function () { closeSaveChoiceModal(true); });
        $('btnSaveChoiceCurrent').addEventListener('click', function () { closeSaveChoiceModal(false); completeCurrentDay(); });
        $('btnSaveChoiceAll').addEventListener('click', function () { closeSaveChoiceModal(false); saveAllDays(); });
        saveChoiceOv.addEventListener('click', function (e) { if (e.target === saveChoiceOv) closeSaveChoiceModal(true); });
      }
      if (reportOv) {
        $('btnReportClose').addEventListener('click', function () { closeReportModal(true); });
        $('btnReportDone').addEventListener('click', function () { closeReportModal(true); });
        $('btnReportCopy').addEventListener('click', function () {
          var txt = $('reportTextArea').value;
          copyTextToClipboard(txt).then(function (ok) {
            UI.toast(ok ? 'Schedule report copied. Ready to paste and send.' : 'Select the text above and press Ctrl+C / Cmd+C to copy.');
          });
        });
        reportOv.addEventListener('click', function (e) { if (e.target === reportOv) closeReportModal(true); });
      }
      if (btnPrev) {
        btnPrev.addEventListener('click', function () {
          if (dayPage > 0) { dayPage--; renderScheduleRangeBar(true); }
        });
      }
      if (btnNext) {
        btnNext.addEventListener('click', function () {
          dayPage++;
          renderScheduleRangeBar(true);
        });
      }
      var rangeRaf = 0;
      function scheduleRangeReflow() {
        if (rangeRaf) return;
        rangeRaf = requestAnimationFrame(function () {
          rangeRaf = 0;
          renderScheduleRangeBar(true);
        });
      }
      window.addEventListener('resize', scheduleRangeReflow);
      if (window.ResizeObserver && $('scheduleRangeBar')) {
        try {
          new window.ResizeObserver(scheduleRangeReflow).observe($('scheduleRangeBar'));
        } catch (e) {}
      }
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(scheduleRangeReflow);
      }
      if (strip) {
        strip.addEventListener('click', function (e) {
          var pill = e.target.closest('.day-pill');
          if (!pill || !pill.dataset.day) return;
          selectScheduleDay(pill.dataset.day);
        });
      }
      if (overlay) {
        els.rangeOverlay = overlay;
        var sEl = $('rangeStart'), eEl = $('rangeEnd'), dEl = $('rangeDays');
        sEl.addEventListener('change', function () {
          var store = window.CrewScheduleStore;
          if (!store || !sEl.value) {
            eEl.min = '';
            updateRangePreview();
            return;
          }
          eEl.min = sEl.value;
          var parsedDays = parseInt(dEl.value, 10);
          if (parsedDays >= 1) {
            var nClamped = Math.min(366, parsedDays);
            dEl.value = String(nClamped);
            eEl.value = store.addDays(sEl.value, nClamped - 1);
            UI.refreshDate(eEl);
          } else if (eEl.value) {
            if (eEl.value < sEl.value) {
              eEl.value = sEl.value;
              UI.refreshDate(eEl);
            }
            dEl.value = String(Math.max(1, store.daysBetween(sEl.value, eEl.value) + 1));
          }
          updateRangePreview();
        });
        eEl.addEventListener('change', function () {
          var store = window.CrewScheduleStore;
          if (!store || !eEl.value) {
            dEl.value = '';
            updateRangePreview();
            return;
          }
          if (!sEl.value) { updateRangePreview(); return; }
          if (eEl.value < sEl.value) {
            eEl.value = sEl.value;
            UI.refreshDate(eEl);
          }
          dEl.value = String(Math.max(1, store.daysBetween(sEl.value, eEl.value) + 1));
          updateRangePreview();
        });
        dEl.addEventListener('input', function () {
          var store = window.CrewScheduleStore;
          if (!store || !sEl.value) return;
          var n = parseInt(dEl.value, 10);
          if (!n || n < 1) {
            eEl.value = '';
            UI.refreshDate(eEl);
            updateRangePreview();
            return;
          }
          if (n > 366) n = 366;
          eEl.value = store.addDays(sEl.value, n - 1);
          UI.refreshDate(eEl);
          updateRangePreview();
        });
        dEl.addEventListener('blur', function () {
          if (!String(dEl.value || '').trim()) return;
          var n = Math.max(1, Math.min(366, parseInt(dEl.value, 10) || 1));
          dEl.value = String(n);
          dEl.dispatchEvent(new Event('input', { bubbles: true }));
        });
        $('btnRangeApply').addEventListener('click', applyRangeModal);
        $('btnRangeCancel').addEventListener('click', function () { closeRangeModal(true); });
        $('btnRangeClose').addEventListener('click', function () { closeRangeModal(true); });
        overlay.addEventListener('click', function (e) { if (e.target === overlay) closeRangeModal(true); });
      }
      if (window.CrewScheduleStore) {
        window.CrewScheduleStore.onChange(function () {
          syncRangeOnLoad();
          if (trackingReady) renderTracking();
          maybeMarkAppReady();
        });
      }
    })();

    /* ===== Last rest day dialog wiring ===== */
    (function wireRestDay() {
      var overlay = $('restOverlay');
      if (!overlay) return;
      els.restOverlay = overlay;
      var date = $('restDate');
      if (date) date.addEventListener('input', updateRestPreview);
      if (date) date.addEventListener('change', updateRestPreview);
      $('btnRestSave').addEventListener('click', saveRestDay);
      $('btnRestCancel').addEventListener('click', function () { closeRestDay(true); });
      $('btnRestClear').addEventListener('click', clearRestDay);
      $('btnRestClose').addEventListener('click', function () { closeRestDay(true); });
      if ($('btnRestManageRo')) {
        $('btnRestManageRo').addEventListener('click', function () {
          var key = restKey;
          var trig = restTrigger;
          closeRestDay(false);
          if (key) openRoPerson(key, trig);
        });
      }
      overlay.addEventListener('click', function (e) { if (e.target === overlay) closeRestDay(true); });
      // Enter saves; Escape closes (handled with the other dialogs below).
      overlay.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target !== $('btnRestCancel') && e.target !== $('btnRestClear') && e.target !== $('btnRestManageRo')) {
          e.preventDefault();
          saveRestDay();
        }
      });
      // Tracking RO cell opens per-person Logbook RO dialog; rest of row opens Last rest day.
      var table = $('trackingTable');
      if (table) {
        table.addEventListener('click', function (e) {
          var tr = e.target.closest('tr.tracking-clickable');
          if (!tr) return;
          var roCell = e.target.closest('td.tracking-ro');
          if (roCell) openRoPerson(tr.dataset.key, roCell);
          else openRestDay(tr.dataset.key, tr);
        });
        table.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          var tr = e.target.closest('tr.tracking-clickable');
          if (!tr) return;
          e.preventDefault();
          var roCell = e.target.closest('td.tracking-ro');
          if (roCell) openRoPerson(tr.dataset.key, roCell);
          else openRestDay(tr.dataset.key, tr);
        });
      }
      // Saved rest days arrive from the database: repaint Tracking when they do.
      if (window.CrewRestDay) {
        window.CrewRestDay.onChange(function () {
          if (trackingReady) renderTracking();
          maybeMarkAppReady();
        });
      }
    })();

    els.deleteOverlay.addEventListener('click', function (e) {
      if (e.target === els.deleteOverlay) closeDeleteConfirmation(true);
    });

    els.previewOverlay.addEventListener('click', function (e) {
      if (e.target === els.previewOverlay) closePreview();
    });

    document.addEventListener('keydown', function (e) {
      if (els.previewOverlay.classList.contains('open')) {
        if (e.key === 'Escape') { e.preventDefault(); closePreview(); }
        return;
      }
      if (taIsOpen()) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeTaPicker(true);
        } else if (e.key === 'Tab') {
          var taFocusable = [UI.control(els.taLabel), UI.control(els.taIn), UI.control(els.taOut), $('btnTaCancel'), els.btnTaSave];
          var idx = taFocusable.findIndex(function (g) { return g === document.activeElement || g.contains(document.activeElement); });
          var nextIdx = e.shiftKey ? (idx <= 0 ? taFocusable.length - 1 : idx - 1) : (idx === -1 || idx === taFocusable.length - 1 ? 0 : idx + 1);
          e.preventDefault();
          UI.focusIn(taFocusable[nextIdx]);
        }
        return;
      }
      if (availIsOpen()) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeAvailability(true);
        } else if (e.key === 'Tab') {
          var af = document.querySelector('#availForm input.av-input');
          var al = $('btnAvailSave');
          var modal = els.availOverlay;
          if (e.shiftKey && (document.activeElement === af || !modal.contains(document.activeElement))) {
            e.preventDefault(); al.focus();
          } else if (!e.shiftKey && (document.activeElement === al || !modal.contains(document.activeElement))) {
            e.preventDefault(); $('btnAvailClose').focus();
          }
        }
        return;
      }
      if (els.restOverlay && els.restOverlay.classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeRestDay(true);
        } else if (e.key === 'Tab') {
          var rFocus = Array.prototype.slice.call(els.restOverlay.querySelectorAll('input, button')).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
          if (rFocus.length) {
            var rFirst = rFocus[0], rLast = rFocus[rFocus.length - 1];
            if (e.shiftKey && (document.activeElement === rFirst || !els.restOverlay.contains(document.activeElement))) { e.preventDefault(); rLast.focus(); }
            else if (!e.shiftKey && (document.activeElement === rLast || !els.restOverlay.contains(document.activeElement))) { e.preventDefault(); rFirst.focus(); }
          }
        }
        return;
      }
      if ($('saveChoiceOverlay') && $('saveChoiceOverlay').classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeSaveChoiceModal(true);
        } else if (e.key === 'Tab') {
          var sFocus = Array.prototype.slice.call($('saveChoiceOverlay').querySelectorAll('button')).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
          if (sFocus.length) {
            var sFirst = sFocus[0], sLast = sFocus[sFocus.length - 1];
            if (e.shiftKey && (document.activeElement === sFirst || !$('saveChoiceOverlay').contains(document.activeElement))) { e.preventDefault(); sLast.focus(); }
            else if (!e.shiftKey && (document.activeElement === sLast || !$('saveChoiceOverlay').contains(document.activeElement))) { e.preventDefault(); sFirst.focus(); }
          }
        }
        return;
      }
      if ($('reportOverlay') && $('reportOverlay').classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeReportModal(true);
        }
        return;
      }
      if (els.rangeOverlay && els.rangeOverlay.classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeRangeModal(true);
        } else if (e.key === 'Tab') {
          var gFocus = Array.prototype.slice.call(els.rangeOverlay.querySelectorAll('input, button')).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
          if (gFocus.length) {
            var gFirst = gFocus[0], gLast = gFocus[gFocus.length - 1];
            if (e.shiftKey && (document.activeElement === gFirst || !els.rangeOverlay.contains(document.activeElement))) { e.preventDefault(); gLast.focus(); }
            else if (!e.shiftKey && (document.activeElement === gLast || !els.rangeOverlay.contains(document.activeElement))) { e.preventDefault(); gFirst.focus(); }
          }
        }
        return;
      }
      if (els.sameCrewOverlay && els.sameCrewOverlay.classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeSameCrewModal(true);
        } else if (e.key === 'Tab') {
          var scFocus = Array.prototype.slice.call(els.sameCrewOverlay.querySelectorAll('input, button')).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
          if (scFocus.length) {
            var scFirst = scFocus[0], scLast = scFocus[scFocus.length - 1];
            if (e.shiftKey && (document.activeElement === scFirst || !els.sameCrewOverlay.contains(document.activeElement))) { e.preventDefault(); scLast.focus(); }
            else if (!e.shiftKey && (document.activeElement === scLast || !els.sameCrewOverlay.contains(document.activeElement))) { e.preventDefault(); scFirst.focus(); }
          }
        }
        return;
      }
      if (els.deleteOverlay.classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeDeleteConfirmation(true);
        } else if (e.key === 'Tab') {
          var first = $('btnDeleteClose');
          var last = $('btnDeleteConfirm');
          if (e.shiftKey && (document.activeElement === first || !els.deleteOverlay.contains(document.activeElement))) {
            e.preventDefault(); last.focus();
          } else if (!e.shiftKey && (document.activeElement === last || !els.deleteOverlay.contains(document.activeElement))) {
            e.preventDefault(); first.focus();
          }
        }
        return;
      }
      if (els.modalOverlay.classList.contains('open') && e.key === 'Tab') {
        var mItems = Array.prototype.slice.call(els.modalOverlay.querySelectorAll('input, select, textarea, button')).filter(function (el) { return !el.disabled && el.getClientRects().length > 0; });
        if (mItems.length) {
          var mFirst = mItems[0], mLast = mItems[mItems.length - 1];
          if (e.shiftKey && (document.activeElement === mFirst || !els.modalOverlay.contains(document.activeElement))) { e.preventDefault(); mLast.focus(); }
          else if (!e.shiftKey && (document.activeElement === mLast || !els.modalOverlay.contains(document.activeElement))) { e.preventDefault(); mFirst.focus(); }
        }
        return;
      }
      if (e.key === 'Escape') { closeModal(); closePreview(); closeSidebar(); }
    });

    window.addEventListener('pagehide', flushSaves);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushSaves();
    });

    /* ===== init ===== */
    function maybeMarkAppReady() {
      var hasFb = !!(fbRef || window.firebase);
      if (hasFb) {
        var availDone = !fbRef || availabilityLoaded;
        var schedDone = !window.CrewScheduleStore || window.CrewScheduleStore.isLoaded();
        var restDone = !window.CrewRestDay || window.CrewRestDay.isLoaded();
        var roDone = !window.CrewRequestOff || window.CrewRequestOff.isLoaded();
        var eventsDone = !window.ManagerCalendarEvents || window.ManagerCalendarEvents.isLoaded();
        if (!availDone || !schedDone || !restDone || !roDone || !eventsDone) return;
      }
      if (window.markAppReady) window.markAppReady();
    }

    if (!fbRef) availabilityLoaded = true;   // no database to wait for
    initScheduleTargetsSection();
    syncRangeOnLoad();
    render();
    maybeMarkAppReady();
  })();
  });
  