/* Draw only newly inserted icon subtrees; coalesce a render's mutations. */
(function () {
  'use strict';
  var roots = new Set();
  var frame = 0;
  function flush() {
    frame = 0;
    if (window.lucide) roots.forEach(function (root) {
      if (root.isConnected) window.lucide.createIcons(root);
    });
    roots.clear();
  }
  new MutationObserver(function (records) {
    records.forEach(function (record) {
      Array.prototype.forEach.call(record.addedNodes, function (node) {
        if (node.nodeType !== 1 || (!node.matches('i[data-lucide]') && !node.querySelector('i[data-lucide]'))) return;
        var covered = false;
        roots.forEach(function (root) {
          if (root.contains(node)) covered = true;
          else if (node.contains(root)) roots.delete(root);
        });
        if (!covered) roots.add(node);
      });
    });
    if (roots.size && !frame) frame = requestAnimationFrame(flush);
  }).observe(document.body, { childList: true, subtree: true });
  if (window.lucide) window.lucide.createIcons();
})();
