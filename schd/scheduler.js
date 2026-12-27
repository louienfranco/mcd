

  (function () {
    'use strict';
    if (!window.firebase) {
      document.getElementById('sum').textContent = 'Availability is offline';
      document.getElementById('status').textContent = 'Could not load the database library. Check your connection and reload.';
      return;
    }
    // same Firebase project and data as the crew app
    if (!firebase.apps.length) firebase.initializeApp({
      apiKey: "AIzaSyAkK0mXoKWohNlVapFRv7EoCwPySubDzkI",
      authDomain: "louien-cloud.firebaseapp.com",
      databaseURL: "https://louien-cloud-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "louien-cloud",
      storageBucket: "louien-cloud.firebasestorage.app",
      messagingSenderId: "1060435920199",
      appId: "1:1060435920199:web:6dbe178c53c3dfed913862"
    });
    var ref = firebase.database().ref('crew-scheduler-availability-v1');

    var ROLES = ['CC', 'GEL', 'CREW'];
    var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    var SECTIONS = ['PRODUCTION', 'SERVICE', 'MARKETING', 'MAINTENANCE'];
    var SHIFTS = ['open', 'mid', 'close', 'specify', 'rest'];
    // short codes for the "Can duty in" column (full names in the tooltip)
    var SECTION_SHORT = { PRODUCTION: 'PRD', SERVICE: 'SVC', MARKETING: 'MKT', MAINTENANCE: 'MNT' };
    var LABEL = { open: 'OPEN', mid: 'MID', close: 'CLOSE', specify: 'SPECIFY', rest: 'REST / N/A' };
    var people = [];   // [{key, group, nickname, firstName, lastName, order, node}]

    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    var dom = Object.create(null);
    function $(id) {
      var node = dom[id];
      return node && node.isConnected ? node : (dom[id] = document.getElementById(id));
    }
    function status(msg) { $('status').textContent = msg; }

    // a day is stored as { open: true, mid: false, ... } (older data may be a list)
    function shiftsOf(v) {
      if (!v) return [];
      if (Array.isArray(v)) return v;
      if (typeof v === 'object') return SHIFTS.filter(function (k) { return v[k] === true; });
      return [];
    }
    function sectionsOf(v) {
      if (!v) return [];
      if (Array.isArray(v)) return SECTIONS.filter(function (x) { return v.indexOf(x) !== -1; });
      if (typeof v === 'object') return SECTIONS.filter(function (x) { return v[x] === true; });
      return [];
    }
    function hour(h) { h = Number(h); return h === 0 ? '12AM' : h < 12 ? h + 'AM' : h === 12 ? '12PM' : (h - 12) + 'PM'; }
    // one day as plain text
    function dayText(node, day) {
      var list = shiftsOf(node.days && node.days[day]);
      if (!list.length) return '';
      if (list.indexOf('rest') !== -1) return 'REST / N/A';
      if (list.indexOf('specify') !== -1) {
        var c = node.custom && node.custom[day] && node.custom[day].specify;
        return 'SPECIFY ' + (c ? hour(c.from) + '-' + hour(c.to) : '');
      }
      return list.map(function (k) { return LABEL[k]; }).join(', ');
    }
    function hasTA(node) {
      return DAYS.some(function (d) { return shiftsOf(node.days && node.days[d]).length > 0; }) || sectionsOf(node.sections).length > 0;
    }

    function load(obj) {
      var list = [];
      Object.keys(obj || {}).forEach(function (k) {
        var n = obj[k];
        if (n && typeof n.nickname === 'string' && ROLES.indexOf(n.group) !== -1) list.push({ key: k, group: n.group, nickname: n.nickname, firstName: n.firstName || '', lastName: n.lastName || '', order: n.order || 0, node: n });
      });
      list.sort(function (a, b) {
        var r = ROLES.indexOf(a.group) - ROLES.indexOf(b.group);
        return r || a.order - b.order;
      });
      people = list;
      render();
    }

    function skeletonRows(count) {
      var head = '<tr class="directory-group directory-skeleton" aria-hidden="true"><th colspan="11"><div class="directory-group-line flex items-center justify-between gap-3 px-2">' +
        '<span class="sk-bar" style="width:72px;height:10px;background:rgba(255,255,255,.6)"></span>' +
        '<span class="sk-bar" style="width:56px;height:10px;background:rgba(255,255,255,.6)"></span></div></th></tr>';
      var html = head;
      var widths = [['78%', '62%', '70%'], ['64%', '48%', '66%'], ['82%', '55%', '60%'], ['70%', '66%', '74%']];
      for (var i = 0; i < count; i++) {
        var w = widths[i % widths.length];
        html += '<tr class="directory-person directory-skeleton" aria-hidden="true">' +
          '<td><span class="sk-bar" style="width:' + w[0] + '"></span></td>' +
          '<td><span class="sk-bar" style="width:' + w[1] + '"></span></td>' +
          '<td><span class="sk-bar" style="width:' + w[2] + '"></span></td>' +
          '<td><span class="sk-bar" style="width:' + w[0] + '"></span></td>' +
          '<td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
      }
      return html;
    }
    function clearTable() {
      $('tbl').querySelectorAll('tbody').forEach(function (b) { b.remove(); });
    }
    function showSkeleton() {
      clearTable();
      var html = '';
      [['CC', 5], ['GEL', 8], ['CREW', 10]].forEach(function (x) {
        html += '<tbody class="directory-' + x[0].toLowerCase() + '">' + skeletonRows(x[1]) + '</tbody>';
      });
      $('tbl').insertAdjacentHTML('beforeend', html);
    }
    function groupHead(g, n) {
      return '<tbody class="directory-' + g.toLowerCase() + '"><tr class="directory-group"><th scope="rowgroup" colspan="11"><div class="directory-group-line flex items-center justify-between gap-3 px-2"><span>' +
        esc(g) + '</span><span class="directory-group-count whitespace-nowrap text-[11px] font-medium">' + n + (n === 1 ? ' person' : ' people') + '</span></div></th></tr>';
    }
    function personRow(p) {
      var n = p.node, has = hasTA(n), secs = sectionsOf(n.sections);
      var html = '<tr class="directory-person"><td title="' + (has ? 'TA saved' : 'No TA yet') + '">' +
        '<span class="ta-dot' + (has ? ' has' : '') + '"></span>' + esc(p.nickname) + '</td>' +
        '<td>' + esc(p.firstName) + '</td><td>' + esc(p.lastName) + '</td>' +
        '<td title="' + esc(secs.join(', ')) + '">' + esc(secs.map(function (x) { return SECTION_SHORT[x] || x; }).join(', ')) + '</td>';
      DAYS.forEach(function (d) {
        var txt = dayText(n, d);
        html += '<td' + (txt === 'REST / N/A' ? ' style="color:#c92a2a;font-weight:700"' : '') + '>' + esc(txt) + '</td>';
      });
      return html + '</tr>';
    }
    function fitGroupLines() {
      var wrap = document.querySelector('#schedulerCard .wrap');
      if (!wrap || !wrap.clientWidth) return;
      var width = Math.max(0, wrap.clientWidth - 20) + 'px';
      wrap.querySelectorAll('.directory-group-line').forEach(function (el) {
        if (el.style.width !== width) el.style.width = width;
      });
    }
    var tableViewport = document.querySelector('#schedulerCard .wrap');
    function rafThrottle(fn) {
      var frame = 0;
      return function () {
        if (frame) return;
        frame = requestAnimationFrame(function () { frame = 0; fn(); });
      };
    }
    var fitGroupLinesSoon = rafThrottle(fitGroupLines);
    if (window.ResizeObserver && tableViewport) new ResizeObserver(fitGroupLinesSoon).observe(tableViewport);
    else window.addEventListener('resize', fitGroupLinesSoon);
    // One render per pause while typing, not one per keystroke.
    function debounce(fn, wait) {
      var timer = 0;
      return function () { clearTimeout(timer); timer = setTimeout(fn, wait || 90); };
    }
    function render() {
      var q = $('q').value.trim().toLowerCase();
      var terms = q ? q.split(/\s+/) : [];
      var shown = people.filter(function (p) {
        if (!p.hay) p.hay = (p.group + ' ' + p.nickname + ' ' + p.firstName + ' ' + p.lastName).toLowerCase();  // built once per person
        return terms.every(function (t) { return p.hay.indexOf(t) !== -1; });
      });
      var withTa = people.filter(function (p) { return hasTA(p.node); }).length;
      $('sum').textContent = people.length + ' people · ' + withTa + ' with TA saved';
      $('pill').textContent = people.length + ' names';
      var tbl = $('tbl');
      tbl.querySelectorAll('tbody').forEach(function (b) { b.remove(); });
      var html = '';
      ROLES.forEach(function (g) {
        var rows = shown.filter(function (p) { return p.group === g; });
        if (!rows.length) return;
        html += groupHead(g, rows.length);
        rows.forEach(function (p) { html += personRow(p); });
        html += '</tbody>';
      });
      tbl.insertAdjacentHTML('beforeend', html);
      fitGroupLines();
      var empty = $('empty');
      empty.hidden = shown.length !== 0;
      empty.textContent = people.length ? 'No match.' : 'No names yet. Import crew.json to add them.';
    }

    $('q').addEventListener('input', debounce(render, 90));

    // Import: names merge into each person's record; their TA is kept
    // Add crew: creates a new person record; existing people (and their TA) are not touched
    // Build the visible dropdown from the native select (value is still read from the select)
    function buildDropdown(sel) {
      if (sel.__refresh) return;
      var wrap = document.createElement('div');
      wrap.className = 'dd';
      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      sel.classList.add('dd-native');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dd-btn';
      btn.id = sel.id + 'Button';
      btn.setAttribute('aria-label', 'Group');
      var fieldLabel = document.querySelector('label[for="' + sel.id + '"]');
      if (fieldLabel) fieldLabel.setAttribute('for', btn.id);
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<span class="dd-label"></span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      wrap.appendChild(btn);
      var panel = null;
      var labelNode = btn.querySelector('.dd-label');
      function label() { labelNode.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : ''; }
      function close() { if (panel) { panel.remove(); panel = null; } btn.setAttribute('aria-expanded', 'false'); btn.removeAttribute('aria-controls'); }
      function open() {
        close();
        panel = document.createElement('div');
        panel.className = 'dd-panel';
        panel.id = sel.id + 'Options';
        panel.setAttribute('role', 'listbox');
        panel.setAttribute('aria-label', 'Group');
        btn.setAttribute('aria-controls', panel.id);
        panel.addEventListener('keydown', function (event) {
          var items = Array.prototype.slice.call(panel.querySelectorAll('[role=option]'));
          var index = items.indexOf(document.activeElement);
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            var next = (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            if (items[next]) items[next].focus();
          } else if (event.key === 'Escape' || event.key === 'Tab') { close(); btn.focus(); if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); } }
        });
        [].forEach.call(sel.options, function (o, i) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'dd-opt';
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', i === sel.selectedIndex ? 'true' : 'false');
          b.textContent = o.text;
          b.addEventListener('click', function () {
            sel.value = o.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            label(); close(); btn.focus();
          });
          panel.appendChild(b);
        });
        (sel.closest(".modal-back") || document.getElementById("schedulerCard")).appendChild(panel);
        var r = btn.getBoundingClientRect();
        var width = Math.min(r.width, window.innerWidth - 16);
        panel.style.width = width + 'px';
        var height = Math.min(panel.scrollHeight, 260);
        var below = Math.max(0, window.innerHeight - r.bottom - 8);
        var above = Math.max(0, r.top - 8);
        var down = below >= height || below >= above;
        var available = down ? below : above;
        panel.style.maxHeight = available + 'px';
        panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) + 'px';
        panel.style.top = Math.max(8, down ? r.bottom + 4 : r.top - Math.min(height, available) - 4) + 'px';
        btn.setAttribute('aria-expanded', 'true');
        var cur = panel.querySelector('[aria-selected=true]') || panel.querySelector('button');
        if (cur) cur.focus();
      }
      btn.addEventListener('click', function () { panel ? close() : open(); });
      btn.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
      document.addEventListener('mousedown', function (e) { if (panel && !wrap.contains(e.target) && !panel.contains(e.target)) close(); });
      window.addEventListener('resize', close);
      var dropdownDialog = sel.closest('.modal-back');
      if (dropdownDialog) dropdownDialog.addEventListener('scroll', close, {capture: true, passive: true});
      label();
      sel.__refresh = label;
    }
    window.schedulerBuildDropdown = buildDropdown;

    // Delete crew: the row button opens a confirm modal; Delete in the modal removes the person and their TA
    var pendingDelete = null;
    var delModal = $('delModal');
    function closeDelModal() { delModal.hidden = true; pendingDelete = null; }
    $('tbl').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-del]');
      if (!btn) return;
      var key = btn.getAttribute('data-del');
      var person = people.filter(function (p) { return p.key === key; })[0];
      pendingDelete = key;
      $('delText').textContent = 'This removes ' + (person ? person.nickname + ' ' + person.lastName : key) + ' from the list. Their TA is deleted too. This cannot be undone.';
      delModal.hidden = false;
      $('delOk').focus();
    });
    $('delCancel').addEventListener('click', closeDelModal);
    delModal.addEventListener('click', function (e) { if (e.target === delModal) closeDelModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !delModal.hidden) closeDelModal(); });
    $('delOk').addEventListener('click', function () {
      var key = pendingDelete;
      if (!key) return;
      closeDelModal();
      ref.child(key).remove().then(function () {
        status('Deleted.');
      }, function (err) {
        console.error(err);
        status('Not deleted. Check the internet connection and try again.');
      });
    });

    $('btnDirectoryNamesImport').addEventListener('click', function () { $('file').click(); });
    $('file').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var obj;
        try { obj = JSON.parse(reader.result); } catch (err) { status('That file is not valid JSON.'); return; }
        if (!obj || obj.format !== 'crew-directory-names' || !Array.isArray(obj.groups)) { status('That file is not a crew names file.'); return; }
        var updates = {}, count = 0, ok = true;
        obj.groups.forEach(function (grp) {
          if (!grp || ROLES.indexOf(grp.role) === -1 || !Array.isArray(grp.people)) { ok = false; return; }
          grp.people.forEach(function (p, idx) {
            if (!p || typeof p.nickname !== 'string' || typeof p.lastName !== 'string') { ok = false; return; }
            var nick = p.nickname.trim(), last = p.lastName.trim();
            var k = grp.role + '|' + nick + '|' + last;
            updates[k + '/group'] = grp.role;
            updates[k + '/nickname'] = nick;
            updates[k + '/firstName'] = typeof p.firstName === 'string' ? p.firstName.trim() : '';
            updates[k + '/lastName'] = last;
            updates[k + '/order'] = idx;
            count++;
          });
        });
        if (!ok) { status('The names file has an unknown group or an incomplete name.'); return; }
        status('Saving ' + count + ' names...');
        ref.update(updates).then(function () {
          status('Saved ' + count + ' names. TA is kept.');
        }, function (err) {
          console.error(err);
          status('Names not saved. Check the internet connection and import again.');
        });
      };
      reader.onerror = function () { status('The file could not be read.'); };
      reader.readAsText(file);
    });

    // More menu (⋮): opens the four import/export actions; closes after a pick, on outside click or Escape
    var moreMenu = $('moreMenu'), btnMore = $('btnMore');
    function closeMore() { moreMenu.hidden = true; btnMore.setAttribute('aria-expanded', 'false'); }
    btnMore.addEventListener('click', function (e) {
      e.stopPropagation();
      moreMenu.hidden = !moreMenu.hidden;
      btnMore.setAttribute('aria-expanded', String(!moreMenu.hidden));
    });
    moreMenu.addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') closeMore(); });
    document.addEventListener('click', function (e) { if (!moreMenu.hidden && !e.target.closest('.menu-wrap')) closeMore(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMore(); });

    // Export crew names: names only, same format as crew.json (no TA)
    $('btnDirectoryNamesExport').addEventListener('click', function () {
      var payload = { format: 'crew-directory-names', version: 1, groups: ROLES.map(function (role) {
        return { role: role, people: people.filter(function (p) { return p.group === role; }).map(function (p) {
          return { nickname: p.nickname, firstName: p.firstName, lastName: p.lastName };
        }) };
      }) };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
      a.href = url; a.download = 'crew.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      status('Exported ' + people.length + ' names.');
    });

    // Import TA backup: the file made by "Export TA (JSON)". Restores each person with their TA as saved.
    $('btnImportBackup').addEventListener('click', function () { $('fileBackup').click(); });
    $('fileBackup').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var obj;
        try { obj = JSON.parse(reader.result); } catch (err) { status('That backup is not valid JSON.'); return; }
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { status('That file is not a TA backup.'); return; }
        var keys = Object.keys(obj);
        if (!keys.length) { status('The backup has no people.'); return; }
        var updates = {};
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i], rec = obj[k];
          if (!rec || typeof rec !== 'object' || ROLES.indexOf(rec.group) === -1 ||
              typeof rec.nickname !== 'string' || typeof rec.lastName !== 'string' ||
              k !== rec.group + '|' + rec.nickname.trim() + '|' + rec.lastName.trim()) {
            status('The backup has a wrong key or missing name. Nothing was saved.');
            return;
          }
          updates[k] = rec;   // whole record, TA included, exactly as in the backup
        }
        status('Restoring ' + keys.length + ' people...');
        ref.update(updates).then(function () {
          status('Restored ' + keys.length + ' people with their TA. Others were kept.');
        }, function (err) {
          console.error(err);
          status('Not restored. Check the internet connection and try again.');
        });
      };
      reader.onerror = function () { status('The file could not be read.'); };
      reader.readAsText(file);
    });

    // Save as CSV: the TA table as a spreadsheet (same people and order as the table, full shift text)
    function csvCell(v) {
      v = String(v == null ? '' : v);
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }
    $('btnSaveCsv').addEventListener('click', function () {
      var rows = [['Group', 'Nickname', 'First Name', 'Last Name', 'Can duty in'].concat(DAYS)];
      ROLES.forEach(function (g) {
        people.filter(function (p) { return p.group === g; }).forEach(function (p) {
          var secs = sectionsOf(p.node.sections);
          rows.push([g, p.nickname, p.firstName, p.lastName, secs.join(', ')].concat(DAYS.map(function (d) { return dayText(p.node, d); })));
        });
      });
      var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
      var d = new Date();
      var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      a.href = url;
      a.download = 'crew-ta-' + stamp + '.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    });

    // Export TA: the whole database node, exactly as stored in Firebase (one record per person, TA included)
    $('btnExport').addEventListener('click', function () {
      ref.once('value').then(function (snap) {
        var data = snap.val() || {};
        var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
      a.setAttribute('aria-hidden', 'true');
      a.tabIndex = -1;
        var d = new Date();
        var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        a.href = url;
        a.download = 'crew-ta-backup-' + stamp + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        status('Exported ' + Object.keys(data).length + ' records.');
      }, function (err) {
        console.error(err);
        status('Not exported. Check the internet connection and try again.');
      });
    });

    showSkeleton();
    ref.on('value', function (snap) { load(snap.val() || {}); status(''); }, function (err) {
      console.error(err);
      clearTable();
      status('Could not load the data. Check the internet connection.');
    });
  })();
    