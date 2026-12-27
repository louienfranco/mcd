
  /* ===== Storage: IndexedDB, loaded once at startup, read synchronously by the app ===== */
  var CrewKV = (function () {
    var DB_NAME = 'crew-scheduler';
    var STORE_NAME = 'kv';
    var MIGRATED_FLAG = 'storage-migrated-to-indexeddb-v1';
    var LEGACY_KEYS = [
      'crew-scheduler-neutral-v6',
      'crew-scheduler-header-v5',
      'crew-scheduler-availability-v1',
      'crew-scheduler-pos1-bahi-removed-v1',
      'crew-scheduler-initiator-removed-v1'
    ];
    var cache = {};
    var pending = {};   // key -> string value, or null for a delete
    var timer = 0;
    var db = null;
    var degraded = false;

    function openDb() {
      return new Promise(function (resolve, reject) {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore(STORE_NAME); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
        req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
      });
    }
    function readAll(database) {
      return new Promise(function (resolve, reject) {
        var out = {};
        var t = database.transaction(STORE_NAME, 'readonly');
        var req = t.objectStore(STORE_NAME).openCursor();
        req.onsuccess = function () {
          var cur = req.result;
          if (cur) { out[cur.key] = cur.value; cur.continue(); } else { resolve(out); }
        };
        req.onerror = function () { reject(req.error); };
      });
    }
    function writeMany(database, entries) {
      return new Promise(function (resolve, reject) {
        var t = database.transaction(STORE_NAME, 'readwrite');
        var store = t.objectStore(STORE_NAME);
        Object.keys(entries).forEach(function (k) {
          if (entries[k] === null) store.delete(k); else store.put(entries[k], k);
        });
        t.oncomplete = function () { resolve(); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error); };
      });
    }
    function writeLocal(batch) {
      // localStorage copy of every change, so a reload still has the latest data even if IndexedDB is slow or unavailable.
      Object.keys(batch).forEach(function (k) {
        try { if (batch[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, batch[k]); } catch (e) {}
      });
    }
    function writePending() {
      clearTimeout(timer);
      timer = 0;
      if (!Object.keys(pending).length) return Promise.resolve();
      writeLocal(pending);
      if (!db) {
        // IndexedDB not open yet: keep the changes and write them as soon as it opens. If it is unavailable, localStorage is the only copy.
        if (degraded) pending = {};
        return Promise.resolve();
      }
      var batch = pending;
      pending = {};
      return writeMany(db, batch).catch(function (err) {
        console.warn('Could not save to IndexedDB', err);
        // keep the change so the next write retries it
        Object.keys(batch).forEach(function (k) { if (!(k in pending)) pending[k] = batch[k]; });
      });
    }

    // Start the IndexedDB write straight away (next microtask) so it begins before the page can unload.
    var writeScheduled = false;
    function scheduleWrite() {
      if (writeScheduled) return;
      writeScheduled = true;
      Promise.resolve().then(function () { writeScheduled = false; writePending(); });
    }

    var loaded = false;
    var timedOut = false;
    var initPromise = (async function () {
      try {
        db = await openDb();
        var stored = await readAll(db);
        if (!(MIGRATED_FLAG in stored)) {
          // One-time copy of anything saved in localStorage by earlier versions.
          var moved = {};
          LEGACY_KEYS.forEach(function (k) {
            var v = null;
            try { v = localStorage.getItem(k); } catch (e) {}
            if (v !== null && !(k in stored)) moved[k] = v;
          });
          moved[MIGRATED_FLAG] = '1';
          await writeMany(db, moved);
          // Only clear the old copies after IndexedDB has them.
          LEGACY_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
          Object.keys(moved).forEach(function (k) { if (k !== MIGRATED_FLAG) stored[k] = moved[k]; });
        }
        if (timedOut) {
          // Late IndexedDB data only fills gaps; changes made since the fallback are kept.
          Object.keys(stored).forEach(function (k) { if (!(k in cache)) cache[k] = stored[k]; });
        } else {
          cache = stored;
        }
        loaded = true;
        if (Object.keys(pending).length) writePending();
      } catch (err) {
        // IndexedDB unavailable: keep working for this session from localStorage.
        degraded = true;
        console.warn('IndexedDB unavailable, using localStorage for this session', err);
        LEGACY_KEYS.forEach(function (k) {
          try { var v = localStorage.getItem(k); if (v !== null) cache[k] = v; } catch (e) {}
        });
        loaded = true;
        if (Object.keys(pending).length) writePending();
      }
    })();

    // Never wait forever: if IndexedDB has not answered in time, continue from the localStorage copy.
    var ready = Promise.race([initPromise, new Promise(function (resolve) {
      setTimeout(function () {
        if (!loaded) {
          timedOut = true;
          LEGACY_KEYS.forEach(function (k) {
            try { var v = localStorage.getItem(k); if (v !== null && !(k in cache)) cache[k] = v; } catch (e) {}
          });
        }
        resolve();
      }, 1500);
    })]);

    return {
      ready: ready,
      isDegraded: function () { return degraded; },
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null; },
      setItem: function (k, v) {
        cache[k] = String(v);
        pending[k] = String(v);
        scheduleWrite();
      },
      removeItem: function (k) {
        delete cache[k];
        pending[k] = null;
        scheduleWrite();
      },
      flush: writePending
    };
  })();
  