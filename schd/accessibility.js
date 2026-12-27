/* Progressive keyboard behavior only; business actions remain in app.js/scheduler.js. */
(function () {
  'use strict';
  var drawer = document.getElementById('sidebar');
  var toggle = document.getElementById('hamburger');
  var mobile = window.matchMedia('(max-width: 899.98px)');
  var focusable = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  function visible(el) {
    return !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden],[inert]'));
  }
  function items(root) {
    return Array.prototype.filter.call(root.querySelectorAll(focusable), function (el) { return el.tabIndex >= 0 && visible(el); });
  }
  function syncDrawer() {
    var open = mobile.matches && drawer.classList.contains('open');
    toggle.setAttribute('aria-expanded', String(open));
    if (mobile.matches && !open) drawer.setAttribute('inert', '');
    else if (!Array.prototype.some.call(document.querySelectorAll('.overlay.open, .preview-overlay.open, #addPersonOverlay:not([hidden])'), visible)) drawer.removeAttribute('inert');
    // The existing controllers handle close actions; restore the toggle after dismissal.
    if (syncDrawer.wasOpen && !open && mobile.matches && drawer.contains(document.activeElement)) toggle.focus();
    syncDrawer.wasOpen = open;
  }
  new MutationObserver(syncDrawer).observe(drawer, { attributes: true, attributeFilter: ['class'] });
  mobile.addEventListener('change', syncDrawer);
  syncDrawer();
  toggle.addEventListener('click', function () {
    if (drawer.classList.contains('open')) {
      var first = drawer.querySelector('[aria-current="page"]') || items(drawer)[0];
      if (first) first.focus();
    }
  });
  document.addEventListener('keydown', function (event) {
    // Make read-only section/role names operable without a double-click.
    var edit = event.target.closest('.section-title-edit, .crew-role .ce');
    if (edit && (event.key === 'Enter' || event.key === 'F2') && edit.getAttribute('contenteditable') === 'false') {
      event.preventDefault();
      event.stopImmediatePropagation();
      edit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return;
    }
    var menu = event.target.closest('[role="menu"], .dd-panel');
    if (menu && /^(ArrowDown|ArrowUp|Home|End)$/.test(event.key)) {
      var choices = items(menu), index = choices.indexOf(document.activeElement);
      if (!choices.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
      choices[next].focus();
      return;
    }
    // ArrowDown from a menu trigger opens its existing controller and enters the menu.
    var trigger = event.target.closest('[aria-haspopup="menu"][aria-controls]');
    if (trigger && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
      var panel = document.getElementById(trigger.getAttribute('aria-controls'));
      if (panel) {
        var options = items(panel);
        var target = event.key === 'ArrowUp' ? options[options.length - 1] : options[0];
        if (target) target.focus();
      }
      return;
    }
    if (event.key !== 'Tab') return;
    var dialogs = Array.prototype.filter.call(document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]'), visible);
    var dialog = dialogs[dialogs.length - 1];
    var scope = dialog || (mobile.matches && drawer.classList.contains('open') ? drawer : null);
    if (!scope) return;
    // Floating option lists belong to their owning dialog even when portalled into body.
    var popup = document.querySelector('#uiPanel:not([hidden]), .dd-panel');
    if (popup && visible(popup)) return;
    var controls = items(scope);
    if (!controls.length) return;
    var first = controls[0], last = controls[controls.length - 1];
    if (!scope.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      (event.shiftKey ? last : first).focus();
    }
  }, true);
  var lastOutsideFocus = document.activeElement;
  document.addEventListener('focusin', function (event) {
    if (!event.target.closest('[role=dialog], [role=alertdialog], dialog[open], #uiPanel, .dd-panel')) lastOutsideFocus = event.target;
  });
  // Escape dismisses the menu through its existing trigger/controller and restores focus.
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var menu = event.target.closest('[role=menu][id]');
    if (!menu || !visible(menu)) return;
    var trigger = document.querySelector('[aria-controls="' + menu.id + '"][aria-haspopup=menu]');
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (trigger.getAttribute('aria-expanded') === 'true') trigger.click();
    trigger.focus();
  }, true);
  // Watch only overlay state, not every table mutation or class change in the app.
  document.querySelectorAll('.overlay, .preview-overlay, #delModal, #addPersonOverlay').forEach(function (overlay) {
    var previous = null;
    var wasOpen = false;
    new MutationObserver(function () {
      var open = visible(overlay);
      if (open && !wasOpen) {
        previous = overlay.contains(document.activeElement) ? lastOutsideFocus : document.activeElement;
        requestAnimationFrame(function () {
          if (!visible(overlay) || overlay.contains(document.activeElement)) return;
          var first = items(overlay)[0];
          if (first) first.focus();
        });
      } else if (!open && wasOpen && (overlay.contains(document.activeElement) || document.activeElement === document.body) && previous && visible(previous)) {
        previous.focus();
      }
      wasOpen = open;
    }).observe(overlay, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  });
  // Card menus stay inside the visible viewport, including short landscape screens.
  // Keep each menu in its original DOM parent so all delegated handlers still work.
  var menus = ['scheduleMenuPanel', 'directoryMenuPanel', 'moreMenu'].map(function (id) {
    return {panel: document.getElementById(id), trigger: document.querySelector('[aria-controls="' + id + '"]')};
  });
  function positionMenu(entry) {
    var panel = entry.panel, trigger = entry.trigger;
    if (!visible(panel) || !visible(trigger)) return;
    var rect = trigger.getBoundingClientRect();
    var width = Math.min(220, window.innerWidth - 16);
    panel.style.position = 'fixed';
    panel.style.width = width + 'px';
    var height = Math.min(panel.scrollHeight, 260);
    var below = Math.max(0, window.innerHeight - rect.bottom - 8);
    var above = Math.max(0, rect.top - 8);
    var down = below >= height || below >= above;
    var available = down ? below : above;
    panel.style.maxHeight = available + 'px';
    panel.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
    panel.style.top = Math.max(8, down ? rect.bottom + 4 : rect.top - Math.min(height, available) - 4) + 'px';
  }
  menus.forEach(function (entry) {
    new MutationObserver(function () { positionMenu(entry); }).observe(entry.panel, {attributes: true, attributeFilter: ['hidden']});
  });
  var menuFrame = 0;
  function queueMenus() {
    if (menuFrame) return;
    menuFrame = requestAnimationFrame(function () {
      menuFrame = 0;
      menus.forEach(positionMenu);
    });
  }
  window.addEventListener('resize', queueMenus);
  window.addEventListener('scroll', queueMenus, {capture: true, passive: true});
})();
