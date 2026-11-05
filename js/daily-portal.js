(function () {
  "use strict";

  function dateKey(value) {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
      return value;
    var date = value instanceof Date ? value : new Date();
    return date.toISOString().slice(0, 10);
  }

  function choose(games, date) {
    if (!Array.isArray(games) || !games.length) return null;
    var key = dateKey(date);
    var hash = 2166136261;
    for (var index = 0; index < key.length; index++) {
      hash ^= key.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return games[(hash >>> 0) % games.length];
  }

  window.SlipstreamDailyPortal = { dateKey: dateKey, choose: choose };
})();
