/**
 * docsify-pdf-link.js
 *
 * Injects a "Download PDF" icon next to the first H1 heading of any page
 * whose YAML frontmatter declares a PDF.
 *
 * Frontmatter usage (any of):
 *   ---
 *   pdf: my-document.pdf        # generic docsify key — custom path
 *   ---
 *   ---
 *   doc_pdf: true               # docsh convention — <dir>/<dirname>.pdf
 *   doc_pdf_name: report.pdf    # docsh convention — explicit filename
 *   ---
 *
 * `doc_pdf` / `doc_pdf_name` are the keys docsh generates for PDF
 * documents (doc_pdf: true compiles README.md into <dirname>.pdf,
 * doc_pdf_name overrides the filename), so pages produced by docsh
 * get their download link with no extra frontmatter.  The path is
 * resolved relative to the current page's directory.
 *
 * Remote pages (docsify-remote-repo `#/remote/...` routes) resolve the
 * PDF against the repository's raw content URL (raw.githubusercontent.com,
 * gitlab.com/-/raw, codeberg.org/api/v1/.../raw) via the
 * `window.__remoteRepoAPI` exposed by docsify-remote-repo, and open it
 * in a new tab.
 *
 * Optional configuration (window.$docsify.pdfLink):
 *   pdfLink: {
 *     title: 'Download PDF',    // tooltip + accessible label
 *     className: 'pdf-link',    // anchor class (default: pdf-link)
 *   }
 */

// Node.js compatibility stubs (for unit testing; no-op in browsers)
if (typeof window === 'undefined') { globalThis.window = { $docsify: { plugins: [] } }; }
if (typeof document === 'undefined') { globalThis.document = { getElementById: () => null, querySelector: () => null, head: { appendChild() {} }, createElement: () => ({ dataset: {}, set textContent(v) {}, set innerHTML(v) {}, set id(v) {} }) }; }

(function () {
  'use strict';

  /* ── Styles ─────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('docsify-pdf-link-style')) return;
    var s = document.createElement('style');
    s.id = 'docsify-pdf-link-style';
    s.textContent =
      '.pdf-link{display:inline-flex;align-items:center;margin-left:auto;padding-left:.5em;flex-shrink:0;opacity:.35;color:inherit;text-decoration:none;transition:opacity .15s}' +
      '.pdf-link svg{width:.75em;height:.75em}' +
      '.pdf-link:hover{opacity:1}';
    document.head.appendChild(s);
  }

  // Clean SVG icon — document with folded corner and "PDF" label
  const PDF_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
  <polyline points="14 2 14 8 20 8"/>
  <line x1="9" y1="13" x2="15" y2="13"/>
  <line x1="9" y1="17" x2="13" y2="17"/>
  <line x1="9" y1="9"  x2="11" y2="9"/>
</svg>`;

  /**
   * Resolve the frontmatter PDF value into a page link.
   *
   * Accepts (in order):
   *   - `pdf: <path>`            — the raw value is used as-is
   *   - `doc_pdf: true`          — <page-directory>/<directory>.pdf
   *   - `doc_pdf_name: <name>`   — <page-directory>/<name>
   *
   * Returns a string href, or null when the page has no PDF.
   */
  function resolvePdfValue(vm, fm) {
    if (fm.pdf) {
      return String(fm.pdf);
    }
    if (fm.doc_pdf === true || fm.doc_pdf === 'true' || fm.doc_pdf === 1) {
      if (fm.doc_pdf_name) {
        return String(fm.doc_pdf_name);
      }
      // docsh default: README.md in a directory compiles to
      // <directory>.pdf — mirror pdf_output_name().
      var route = (vm.route && vm.route.path) || '/';
      var base = route.replace(/\/[^/]*$/, '').replace(/\/+$/, '');
      var dir = base.substring(base.lastIndexOf('/') + 1) || route;
      return (dir || 'README') + '.pdf';
    }
    return null;
  }

  /**
   * Resolve a PDF path on a docsify-remote-repo route.
   *
   * When the current route is ``#/remote/{host}/{repo}/...`` the PDF lives
   * in the remote repository, not on the site.  Build the forge's raw
   * content URL (raw.githubusercontent.com, gitlab.com/-/raw,
   * codeberg.org/api/v1/.../raw) using the API exposed by
   * docsify-remote-repo (window.__remoteRepoAPI), so the button points
   * at the real file instead of a dead SPA route.
   *
   * Returns null when the route isn't remote or the API is unavailable.
   */
  function resolveRemotePdfUrl(vm, pdfValue) {
    const route = (vm.route && vm.route.path) || '';
    if (!route.startsWith('/remote/')) return null;
    const api = window.__remoteRepoAPI;
    if (!api) return null;
    const parsed = api.parseRemoteRoute(route);
    if (!parsed) return null;
    const parts = api.splitRepoPath(parsed.host, parsed.fullPath);
    if (!parts || !parts.repo) return null;
    const rawBase = api.HOSTS[parsed.host].rawBase(parts.repo, api.getRef());
    // Explicitly escape non-ASCII characters and URI delimiters (é,
    // spaces, #, ? …) so the raw URL is always valid, whatever the
    // frontmatter filename contains.  Per-segment encoding keeps the
    // path separators intact.
    const enc = (s) => s.split('/').map(encodeURIComponent).join('/');
    // Absolute repo paths (/file.pdf) resolve against the repo root
    let url;
    if (pdfValue.startsWith('/')) {
      url = rawBase + enc(pdfValue.slice(1));
    } else {
      // Page directory inside the repo: file routes (…/page.md) resolve to
      // their parent dir, directory routes (…/dir/) to the dir itself.
      const sub = parts.sub || '';
      const dir = /\.\w+$/.test(sub)
        ? sub.replace(/[^/]*$/, '')
        : (sub ? sub.replace(/\/?$/, '/') : '');
      url = rawBase + enc(dir) + enc(pdfValue);
    }
    return url;
  }

  function resolvePdfPath(vm, pdfValue) {
    // Full URL: use as-is
    if (pdfValue.startsWith('http')) {
      return pdfValue;
    }

    // Remote repo route: resolve against the repo's raw content URL
    const remote = resolveRemotePdfUrl(vm, pdfValue);
    if (remote) {
      return remote;
    }

    // Site base path (e.g. "/docsify-pdf-link/" when served as a
    // GitHub Pages project site) so links work on any deployment base
    const base =
      vm.router && typeof vm.router.getBasePath === 'function'
        ? vm.router.getBasePath()
        : '';
    const basePath = (base && base.replace(/\/+$/, '')) || '';

    // Absolute path: resolve against the site root
    if (pdfValue.startsWith('/')) {
      return basePath + '/' + pdfValue.replace(/^\/+/, '');
    }

    // Otherwise resolve relative to the current page's directory
    const route = (vm.route && vm.route.path) || '/';
    const dir = route.replace(/\/[^/]*$/, '/');
    return basePath + dir + pdfValue;
  }

  function inject(vm, pdf, opts) {
    const h1 = document.querySelector('#main h1, .markdown-section h1, article h1');
    if (!h1) return;
    if (h1.querySelector('.pdf-link')) return; // already injected

    const href = resolvePdfPath(vm, pdf);
    const title = (opts && opts.title) || 'Télécharger le PDF';

    const link = document.createElement('a');
    link.className = (opts && opts.className) || 'pdf-link';
    link.href = href;
    link.title = title;
    link.setAttribute('aria-label', title);
    link.innerHTML = PDF_ICON_SVG;

    // Remote-repo raw URLs point off-site: open in a new tab so the
    // SPA stays where it is.
    if (href.startsWith('http') && ((vm.route && vm.route.path) || '').startsWith('/remote/')) {
      link.target = '_blank';
      link.rel = 'noopener';
    }

    h1.style.display = 'flex';
    h1.style.alignItems = 'center';
    h1.appendChild(link);
  }

  const plugin = function (hook, vm) {
    hook.doneEach(function () {
      injectStyles();
      const fm = vm.frontmatter || {};
      const pdf = resolvePdfValue(vm, fm);
      if (pdf) {
        inject(vm, pdf, (window.$docsify || {}).pdfLink);
      }
    });
  };

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = (window.$docsify.plugins || []).concat(plugin);

  // ═══ NODE.JS TEST EXPORT ═══════════════════════════════════════════
  // Exposes pure functions for unit testing; no-op in browsers.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      resolvePdfValue,
      resolvePdfPath,
      resolveRemotePdfUrl,
    };
  }
})();
