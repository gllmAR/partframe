/*!
 * docsify-basepath-fix
 * Normalizes double-slashes in history.pushState / replaceState URLs.
 *
 * When a Docsify site is hosted in a subdirectory and configured with
 * basePath, the router may produce URLs containing `//` when navigating
 * to the root route:
 *
 *   basePath + "/" + route   →   "/subdir/" + "/" + "/"   →   "/subdir//"
 *
 * This breaks all relative resource URLs (scripts, CSS, favicons).
 *
 * The fix monkey-patches history.pushState and history.replaceState
 * to collapse consecutive slashes before calling the native methods.
 *
 * Usage:
 *   <script src="vendor/docsify-basepath-fix/docsify-basepath-fix.js"></script>
 *
 * No configuration needed.  Load after Docsify's config block but
 * before docsify.min.js so the patch is in place before the first
 * router navigation.
 */
(function () {
  'use strict';

  var _push = history.pushState;
  var _replace = history.replaceState;

  function normalize(url) {
    // Collapse any sequence of 2+ slashes that isn't the protocol `://`.
    //   "://" stays, "//" elsewhere becomes "/", "///" becomes "/", etc.
    if (typeof url !== 'string') return url;
    return url.replace(/([^:])\/{2,}/g, '$1/');
  }

  history.pushState = function () {
    if (arguments[2] !== undefined && arguments[2] !== null) {
      arguments[2] = normalize(arguments[2]);
    }
    return _push.apply(this, arguments);
  };

  history.replaceState = function () {
    if (arguments[2] !== undefined && arguments[2] !== null) {
      arguments[2] = normalize(arguments[2]);
    }
    return _replace.apply(this, arguments);
  };
})();
