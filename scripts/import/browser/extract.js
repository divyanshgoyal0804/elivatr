/* Runs inside the page (injected with addInitScript). Plain JS on purpose: no transpiler helpers.
   Exposes window.__elivatrExtract = { blocks(), media(), links(), seo(), forms(), reveal helpers }.
   It only reads the DOM. It never submits forms. */
(function () {
  if (window.__elivatrExtract) return;

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, META: 1, LINK: 1, IFRAME: 1, CANVAS: 1, OBJECT: 1, EMBED: 1, SELECT: 0 };
  var INLINE_DISPLAY = { inline: 1, 'inline-block': 1, 'inline-flex': 1, 'inline-grid': 1, contents: 1, ruby: 1, 'ruby-text': 1 };

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function isSvg(el) { return el.namespaceURI === 'http://www.w3.org/2000/svg'; }
  function skip(el) { return !!SKIP_TAGS[el.tagName] || isSvg(el); }
  function cs(el) { return window.getComputedStyle(el); }
  function isInline(el) {
    var d = cs(el).display;
    if (el.tagName === 'BR') return true;
    return !!INLINE_DISPLAY[d];
  }

  /* ---------- text flattening (BR -> space, block boundaries -> space, inline joins) ---------- */
  function flat(node) {
    var out = '';
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) out += c.data;
      else if (c.nodeType === 1) {
        if (skip(c)) continue;
        if (c.tagName === 'BR') { out += ' '; continue; }
        if (c.tagName === 'INPUT') continue;
        var inl = isInline(c);
        var t = flat(c);
        out += inl ? t : ' ' + t + ' ';
      }
    }
    return out;
  }

  /* ---------- memoised "does this subtree hold a block element with text" ---------- */
  var memoText = new WeakMap();
  var memoBlock = new WeakMap();
  function hasText(el) {
    if (memoText.has(el)) return memoText.get(el);
    var r = false;
    for (var c = el.firstChild; c && !r; c = c.nextSibling) {
      if (c.nodeType === 3) { if (norm(c.data)) r = true; }
      else if (c.nodeType === 1 && !skip(c)) {
        if (c.tagName === 'OPTION' || c.tagName === 'SELECT') { r = true; }
        else if (hasText(c)) r = true;
      }
    }
    memoText.set(el, r);
    return r;
  }
  function hasBlockText(el) {
    if (memoBlock.has(el)) return memoBlock.get(el);
    var r = false;
    for (var c = el.firstChild; c && !r; c = c.nextSibling) {
      if (c.nodeType !== 1 || skip(c)) continue;
      if (c.tagName === 'SELECT') { r = true; break; }
      if (!isInline(c)) { if (hasText(c)) r = true; }
      else if (hasBlockText(c)) r = true;
    }
    memoBlock.set(el, r);
    return r;
  }

  /* ---------- selectors ---------- */
  function cssEscape(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&'); }
  function selectorOf(el) {
    var parts = [];
    var e = el;
    while (e && e.nodeType === 1 && e !== document.documentElement) {
      if (e === document.body) { parts.unshift('body'); break; }
      var did = e.getAttribute('data-id');
      var id = e.getAttribute('id');
      if (did && /elementor-element/.test(e.className || '')) { parts.unshift('[data-id="' + did + '"]'); break; }
      if (id && /^[A-Za-z][\w-]*$/.test(id) && !/\d{4,}$/.test(id)) { parts.unshift('#' + cssEscape(id)); break; }
      var seg = e.tagName.toLowerCase();
      var p = e.parentElement;
      if (p) {
        var same = 0, idx = 0;
        for (var s = p.firstElementChild; s; s = s.nextElementSibling) {
          if (s.tagName === e.tagName) { same++; if (s === e) idx = same; }
        }
        if (same > 1) seg += ':nth-of-type(' + idx + ')';
      }
      parts.unshift(seg);
      e = e.parentElement;
    }
    return parts.join(' > ');
  }

  /* ---------- visibility (ignores opacity/off-screen on purpose; entrance animations are not "hidden") ---------- */
  function visibleEl(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var s = cs(e);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
    }
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    // fixed slide-in panels (off-canvas menu) are "visible" only while they sit inside the viewport
    if (el.closest('.mk-off-canvas, [id^="offcanvas"]')) {
      return r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
    }
    return true;
  }
  function visibleRun(el) { return visibleEl(el); }

  /* ---------- clone markers ---------- */
  var CLONE_CLASS = /(^|\s)(swiper-slide-duplicate|slick-cloned|cloned|splide__slide--clone|owl-item\s+cloned|marquee-clone|is-clone|clone)(\s|$)/;
  function cloneMarker(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var cn = typeof e.className === 'string' ? e.className : '';
      if (CLONE_CLASS.test(cn)) return 'clone-class:' + cn.match(CLONE_CLASS)[2];
      if (e.hasAttribute('data-clone') || e.hasAttribute('data-cloned')) return 'data-clone';
    }
    return '';
  }

  /* ---------- roles ---------- */
  function ctxOf(el) {
    var c = '';
    if (el.closest('#swm-sticky-header, .swm_header_sticky_section')) c = 'sticky-header';
    else if (el.closest('header, #swm-header, .swm_header_custom_section')) c = 'header';
    else if (el.closest('footer, #footer')) c = 'footer';
    else if (el.closest('.mk-off-canvas, [id^="offcanvas"]')) c = 'off-canvas';
    else if (el.closest('#ht-ctc-chat, .ht-ctc')) c = 'whatsapp-widget';
    else if (el.closest('main, #content')) c = 'main';
    return c;
  }
  function roleOf(el, tag, href, ctx, pageKind) {
    var cn = typeof el.className === 'string' ? el.className : '';
    var anc = function (sel) { return el.closest(sel); };
    if (tag === 'OPTION') return 'option';
    if (anc('.elementor-counter, [class*="counter"]')) return 'stat';
    if ((anc('h1,h2,h3,h4,h5,h6,[role=heading]') || anc('[class*="-heading"], [class*="heading-"]')) && !anc('nav, .elementor-nav-menu, [class*="testimonial"]')) {
      if (ctx === 'header' || ctx === 'sticky-header' || ctx === 'off-canvas') return 'heading';
      if (ctx === 'footer') return 'footer';
      return 'heading';
    }
    if (anc('nav, .elementor-nav-menu, .menu-item, .sub-menu, [class*="nav-menu"]') ) return 'nav';
    if (ctx === 'header' || ctx === 'sticky-header') return 'nav';
    if (anc('time, [class*="date"]') && !anc('[class*="testimonial"]')) return 'meta';
    if (anc('[class*="testimonial"]')) {
      var tc = '';
      for (var e = el; e && e.nodeType === 1; e = e.parentElement) { tc += ' ' + (e.className || ''); if (/testimonial/.test(e.className || '') && !/testimonial__/.test(tc)) break; }
      if (/testimonial__(name|title|image|footer|cite)|__name|__title|author|cite/i.test(tc)) return 'attribution';
      return 'testimonial';
    }
    if (anc('blockquote')) return 'testimonial';
    if (ctx === 'footer') {
      if (/©|all rights? reserved/i.test(el.textContent || '')) return 'legal';
      return 'footer';
    }
    if (tag === 'BUTTON' || (tag === 'A' && /(^|[\s_-])(button|btn)([\s_-]|$)/i.test(cn + ' ' + (el.closest('a') ? el.closest('a').className : ''))) || anc('.elementor-button, .elementor-button-wrapper, [role=button]')) return 'button';
    if (anc('figcaption, [class*="caption"]')) return 'caption';
    if (anc('label, legend, .elementor-field-label, .elementor-field-group > label')) return 'label';
    if (anc('[class*="excerpt"]')) return 'excerpt';
    if (anc('.elementor-counter')) return 'stat';
    if (anc('[class*="meta"], .entry-meta, .post-meta, [class*="category"], [class*="cat-"]')) return 'meta';
    if (tag === 'A' || anc('a')) return 'link';
    if (anc('[class*="title"]')) return 'title';
    return 'paragraph';
  }

  /* ---------- block collection ---------- */
  function collectBlocks(opts) {
    opts = opts || {};
    var blocks = [];
    var seenData = {};
    var order = 0;

    function metaFor(el, text, anonIdx) {
      var a = el.closest('a[href]');
      var ctx = ctxOf(el);
      var cn = typeof el.className === 'string' ? el.className : '';
      var st = cs(el);
      var b = {
        order: order++,
        selector: selectorOf(el) + (anonIdx != null ? ' ::text(' + anonIdx + ')' : ''),
        tag: el.tagName.toLowerCase(),
        text: text,
        href: a ? a.getAttribute('href') : undefined,
        hrefAbs: a ? a.href : undefined,
        ariaLabel: a && a.getAttribute('aria-label') ? a.getAttribute('aria-label') : undefined,
        title: (el.getAttribute('title') || (a && a.getAttribute('title'))) || undefined,
        ctx: ctx,
        classes: cn.split(/\s+/).filter(Boolean).slice(0, 8).join(' '),
        visible: visibleRun(el),
        textTransform: st.textTransform !== 'none' ? st.textTransform : undefined,
        clone: ''
      };
      b.role = roleOf(el, el.tagName, b.href, ctx);
      return b;
    }

    function markCloneFor(el) {
      return cloneMarker(el) || dupAncestor(el) || '';
    }

    function emit(el, text, anonIdx, cloneReason) {
      var t = norm(text);
      if (!t) return;
      var b = metaFor(el, t, anonIdx);
      var cr = cloneReason || markCloneFor(el);
      if (cr) b.clone = cr;
      // transform info: rendered text vs DOM text
      if (b.textTransform) {
        var rt = b.textTransform === 'uppercase' ? t.toUpperCase() : b.textTransform === 'lowercase' ? t.toLowerCase() : null;
        if (rt && rt !== t) b.renderedText = rt;
      }
      blocks.push(b);
    }

    function leafText(el) {
      if (el.tagName === 'INPUT') return '';
      return flat(el);
    }

    function walk(el, cloneReason) {
      if (skip(el)) return;
      // elementor duplicate data-id => structural clone candidate (decided in node post-processing)
      var did = el.getAttribute && el.getAttribute('data-id');
      var cr = cloneReason;
      if (!cr) {
        var tw = twinOf(el);
        if (tw) { emit(el, el.textContent, null, tw); return; }
      }
      if (!cr && did && /elementor-element/.test(el.className || '')) {
        if (seenData[did]) cr = 'duplicate-data-id:' + did;
        else seenData[did] = true;
      }
      if (el.tagName === 'SELECT') {
        for (var o = el.firstElementChild; o; o = o.nextElementSibling) {
          if (o.tagName === 'OPTION' || o.tagName === 'OPTGROUP') {
            var opts2 = o.tagName === 'OPTGROUP' ? o.children : [o];
            for (var k = 0; k < opts2.length; k++) emit(opts2[k], opts2[k].textContent, null, cr);
          }
        }
        return;
      }
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        var ph = el.getAttribute('placeholder');
        if (ph) { var pb = metaFor(el, norm(ph), null); pb.role = 'label'; pb.selector += ' @placeholder'; pb.attr = 'placeholder'; if (cr || markCloneFor(el)) pb.clone = cr || markCloneFor(el); blocks.push(pb); }
        var ty = (el.getAttribute('type') || '').toLowerCase();
        if ((ty === 'submit' || ty === 'button') && el.value) { var vb = metaFor(el, norm(el.value), null); vb.role = 'button'; vb.selector += ' @value'; vb.attr = 'value'; blocks.push(vb); }
        return;
      }
      if (!hasText(el)) { return; }
      if (!hasBlockText(el)) { emit(el, leafText(el), null, cr); return; }
      var run = '', runStart = null, anon = 0;
      var flush = function () { if (norm(run)) { emit(el, run, anon++, cr); } run = ''; };
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { run += c.data; }
        else if (c.nodeType === 1 && !skip(c)) {
          if (c.tagName === 'BR') { run += ' '; continue; }
          if (c.tagName === 'SELECT') { flush(); walk(c, cr); continue; }
          if (isInline(c) && !hasBlockText(c)) { run += flat(c); }
          else { flush(); walk(c, cr); }
        }
      }
      flush();
    }

    memoText = new WeakMap(); memoBlock = new WeakMap();
    walk(document.body, '');

    // form controls: placeholders, button values and select options are public copy too
    document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(function (inp) {
      var ph = norm(inp.getAttribute('placeholder'));
      if (!ph) return;
      var pb = metaFor(inp, ph, null); pb.role = 'label'; pb.selector += ' @placeholder'; pb.attr = 'placeholder';
      pb.clone = markCloneFor(inp); blocks.push(pb);
    });
    document.querySelectorAll('input[type=submit], input[type=button]').forEach(function (inp) {
      if (!inp.value) return;
      var vb = metaFor(inp, norm(inp.value), null); vb.role = 'button'; vb.selector += ' @value'; vb.attr = 'value';
      vb.clone = markCloneFor(inp); blocks.push(vb);
    });
    document.querySelectorAll('select').forEach(function (sel) {
      Array.prototype.forEach.call(sel.options, function (o, i) {
        var t = norm(o.textContent); if (!t) return;
        var ob = metaFor(o, t, null); ob.role = 'option'; ob.selector = selectorOf(sel) + ' > option:nth-of-type(' + (i + 1) + ')'; ob.attr = 'option';
        ob.visible = visibleEl(sel); ob.clone = markCloneFor(sel); blocks.push(ob);
      });
    });
    // standalone anchors without text (icon links / overlay links) and elements carrying only aria-label
    var anchors = document.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      if (skip(a)) continue;
      if (norm(flat(a))) continue;
      var did2 = '';
      var b = {
        order: order++, selector: selectorOf(a), tag: 'a', text: '',
        href: a.getAttribute('href'), hrefAbs: a.href,
        ariaLabel: a.getAttribute('aria-label') || undefined, title: a.getAttribute('title') || undefined,
        ctx: ctxOf(a), classes: (a.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 8).join(' '),
        visible: visibleEl(a) || (function () { var r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0; })(),
        role: 'link', clone: markCloneFor(a), emptyLink: true, hasImage: !!a.querySelector('img,svg'),
        host: a.hostname
      };
      // data-id duplicate inherited
      var dupAnc = null;
      for (var e = a; e && e.nodeType === 1; e = e.parentElement) { /* resolved in node post-process via ancestor data-id list */ }
      b.ancestorDataIds = ancestorDataIds(a);
      blocks.push(b);
    }
    return blocks;
  }

  function dupAncestor(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var d = e.getAttribute('data-id');
      if (d && /elementor-element/.test(e.className || '')) {
        var first = document.querySelector('.elementor-element[data-id="' + d + '"]');
        if (first && first !== e && !first.contains(e)) return 'duplicate-data-id:' + d;
      }
    }
    return '';
  }
  function twinOf(el) {
    var p = el.previousElementSibling;
    if (!p || p.tagName !== el.tagName || skip(el)) return '';
    if ((p.className || '') !== (el.className || '')) return '';
    var a = norm(el.textContent), b = norm(p.textContent);
    if (a && a === b && a.length >= 2 && !el.querySelector('img,video')) return 'adjacent-sibling-twin';
    return '';
  }
  function ancestorDataIds(el) {
    var ids = [];
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var d = e.getAttribute('data-id');
      if (d && /elementor-element/.test(e.className || '')) ids.push(d);
    }
    return ids;
  }

  /* ---------- media ---------- */
  function bestFromSrcset(ss) {
    if (!ss) return null;
    var best = null;
    ss.split(',').forEach(function (part) {
      var m = part.trim().split(/\s+/);
      if (!m[0] || /^data:/.test(m[0])) return;
      var w = 0;
      if (m[1]) { var n = parseFloat(m[1]); if (/w$/.test(m[1])) w = n; else if (/x$/.test(m[1])) w = n * 1000; }
      if (!best || w > best.w) best = { url: m[0], w: w };
    });
    return best;
  }
  function abs(u) { try { return new URL(u, document.baseURI).href; } catch (e) { return null; } }

  function collectMedia() {
    var out = [];
    var order = 0;
    function push(m) { m.order = order++; out.push(m); }
    var imgs = document.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      if (im.closest('noscript')) continue;
      var cands = [];
      var ss = [im.getAttribute('srcset'), im.getAttribute('data-srcset'), im.getAttribute('data-lazy-srcset')];
      var best = null;
      ss.forEach(function (s) { var b = bestFromSrcset(s); if (b && (!best || b.w > best.w)) best = b; });
      var plain = [im.currentSrc, im.getAttribute('src'), im.getAttribute('data-src'), im.getAttribute('data-lazy-src'), im.getAttribute('data-orig-src')];
      plain.forEach(function (u) { if (u && !/^data:/.test(u)) cands.push(abs(u)); });
      if (best) cands.unshift(abs(best.url));
      var pic = im.closest('picture');
      if (pic) pic.querySelectorAll('source').forEach(function (s) { var b2 = bestFromSrcset(s.getAttribute('srcset') || s.getAttribute('data-srcset')); if (b2) cands.push(abs(b2.url)); });
      cands = cands.filter(Boolean).filter(function (u, ix, arr) { return arr.indexOf(u) === ix; });
      if (!cands.length) continue;
      var a = im.closest('a[href]');
      var fig = im.closest('figure');
      var cap = fig && fig.querySelector('figcaption');
      push({
        kind: 'img', selector: selectorOf(im), candidates: cands,
        srcsetBest: best ? { url: abs(best.url), w: best.w } : null,
        alt: im.getAttribute('alt') == null ? null : im.getAttribute('alt'),
        title: im.getAttribute('title') || undefined,
        width: im.naturalWidth || parseInt(im.getAttribute('width') || '0', 10) || 0,
        height: im.naturalHeight || parseInt(im.getAttribute('height') || '0', 10) || 0,
        href: a ? a.getAttribute('href') : undefined, hrefAbs: a ? a.href : undefined,
        caption: cap ? norm(cap.textContent) : undefined,
        ctx: ctxOf(im), visible: visibleEl(im), clone: (cloneMarker(im) || dupAncestor(im)), ancestorDataIds: ancestorDataIds(im),
        classes: (im.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 8).join(' ')
      });
    }
    // video
    document.querySelectorAll('video').forEach(function (v) {
      var srcs = [];
      if (v.currentSrc) srcs.push(v.currentSrc);
      if (v.getAttribute('src')) srcs.push(abs(v.getAttribute('src')));
      v.querySelectorAll('source').forEach(function (s) { if (s.getAttribute('src')) srcs.push(abs(s.getAttribute('src'))); });
      srcs = srcs.filter(Boolean);
      push({ kind: 'video', selector: selectorOf(v), candidates: srcs, poster: v.getAttribute('poster') ? abs(v.getAttribute('poster')) : undefined, alt: null, width: v.videoWidth || 0, height: v.videoHeight || 0, ctx: ctxOf(v), visible: visibleEl(v), clone: (cloneMarker(v) || dupAncestor(v)), ancestorDataIds: ancestorDataIds(v) });
    });
    document.querySelectorAll('iframe').forEach(function (f) {
      var s = f.getAttribute('src') || f.getAttribute('data-src') || f.getAttribute('data-lazy-src');
      if (!s || /^about:/.test(s)) return;
      push({ kind: 'embed', selector: selectorOf(f), candidates: [abs(s)], alt: f.getAttribute('title') || null, ctx: ctxOf(f), visible: visibleEl(f), clone: (cloneMarker(f) || dupAncestor(f)), ancestorDataIds: ancestorDataIds(f) });
    });
    // css backgrounds
    var all = document.body.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      if (skip(el)) continue;
      var bg = cs(el).backgroundImage;
      if (!bg || bg === 'none' || bg.indexOf('url(') < 0) continue;
      var re = /url\((['"]?)(.*?)\1\)/g, m;
      while ((m = re.exec(bg))) {
        if (/^data:/.test(m[2])) continue;
        push({ kind: 'background', selector: selectorOf(el), candidates: [abs(m[2])], alt: null, ctx: ctxOf(el), visible: visibleEl(el), clone: (cloneMarker(el) || dupAncestor(el)), ancestorDataIds: ancestorDataIds(el) });
      }
    }
    // inline svg (logos only: sized >= 60px wide, or inside a link/header/footer and with title)
    document.querySelectorAll('svg').forEach(function (sv) {
      if (sv.closest('noscript')) return;
      var r = sv.getBoundingClientRect();
      var inLink = sv.closest('a');
      if (r.width < 60 && !(inLink && (inLink.closest('header') || inLink.closest('footer')) && r.width >= 28)) return;
      push({ kind: 'inline-svg', selector: selectorOf(sv), candidates: [], svg: sv.outerHTML, alt: sv.getAttribute('aria-label') || (sv.querySelector('title') ? sv.querySelector('title').textContent : null), width: Math.round(r.width), height: Math.round(r.height), ctx: ctxOf(sv), visible: visibleEl(sv), clone: (cloneMarker(sv) || dupAncestor(sv)), ancestorDataIds: ancestorDataIds(sv), hrefAbs: inLink ? inLink.href : undefined });
    });
    // head links
    document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"], link[rel="mask-icon"]').forEach(function (l) {
      push({ kind: 'icon', selector: 'head > link[rel="' + l.getAttribute('rel') + '"]', candidates: [abs(l.getAttribute('href'))], alt: null, sizes: l.getAttribute('sizes') || undefined, ctx: 'head', visible: false, clone: '' });
    });
    ['og:image', 'twitter:image', 'og:image:secure_url'].forEach(function (p) {
      document.querySelectorAll('meta[property="' + p + '"], meta[name="' + p + '"]').forEach(function (m) {
        push({ kind: 'social-image', selector: 'head > meta[' + (m.getAttribute('property') ? 'property' : 'name') + '="' + p + '"]', candidates: [abs(m.getAttribute('content'))], alt: null, ctx: 'head', visible: false, clone: '' });
      });
    });
    var tile = document.querySelector('meta[name="msapplication-TileImage"]');
    if (tile) push({ kind: 'icon', selector: 'head > meta[name="msapplication-TileImage"]', candidates: [abs(tile.getAttribute('content'))], alt: null, ctx: 'head', visible: false, clone: '' });
    // file links
    document.querySelectorAll('a[href]').forEach(function (a) {
      var h = a.getAttribute('href') || '';
      if (/\.(pdf|mp4|webm|mov|zip|docx?|pptx?|xlsx?|svg|png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(h) && !a.querySelector('img')) {
        push({ kind: 'file-link', selector: selectorOf(a), candidates: [abs(h)], alt: null, linkText: norm(flat(a)), ctx: ctxOf(a), visible: visibleEl(a), clone: (cloneMarker(a) || dupAncestor(a)), ancestorDataIds: ancestorDataIds(a) });
      } else if (/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(h) && a.querySelector('img')) {
        push({ kind: 'lightbox-target', selector: selectorOf(a), candidates: [abs(h)], alt: null, ctx: ctxOf(a), visible: visibleEl(a), clone: (cloneMarker(a) || dupAncestor(a)), ancestorDataIds: ancestorDataIds(a) });
      }
    });
    return out;
  }

  /* ---------- links ---------- */
  function collectLinks() {
    var out = [];
    document.querySelectorAll('a[href], area[href]').forEach(function (a) {
      out.push({ href: a.getAttribute('href'), abs: a.href, text: norm(flat(a)), ariaLabel: a.getAttribute('aria-label') || undefined, target: a.getAttribute('target') || undefined, rel: a.getAttribute('rel') || undefined, ctx: ctxOf(a), visible: visibleEl(a), selector: selectorOf(a), hasPopup: a.getAttribute('aria-haspopup') || undefined, expanded: a.getAttribute('aria-expanded') || undefined });
    });
    // whatsapp / click-to-chat widgets expose their number in data attributes
    document.querySelectorAll('[data-number], [data-ctc], [data-phone]').forEach(function (e) {
      out.push({ href: null, abs: null, text: norm(flat(e)), dataAttrs: { number: e.getAttribute('data-number') || e.getAttribute('data-phone'), ctc: e.getAttribute('data-ctc') }, ctx: ctxOf(e), visible: visibleEl(e), selector: selectorOf(e) });
    });
    return out;
  }

  /* ---------- seo ---------- */
  function collectSeo() {
    function m(sel, attr) { var e = document.querySelector(sel); return e ? e.getAttribute(attr || 'content') : null; }
    var seo = {
      url: location.href,
      title: document.title,
      lang: document.documentElement.getAttribute('lang'),
      description: m('meta[name="description"]'),
      robots: m('meta[name="robots"]'),
      canonical: m('link[rel="canonical"]', 'href'),
      themeColor: m('meta[name="theme-color"]'),
      og: {}, twitter: {}, other: {},
      jsonLd: [],
      alternates: [],
      h1: []
    };
    document.querySelectorAll('meta[property^="og:"], meta[property^="article:"], meta[property^="profile:"]').forEach(function (e) { var k = e.getAttribute('property'); var v = e.getAttribute('content'); if (seo.og[k] === undefined) seo.og[k] = v; else seo.og[k] = [].concat(seo.og[k], v); });
    document.querySelectorAll('meta[name^="twitter:"]').forEach(function (e) { seo.twitter[e.getAttribute('name')] = e.getAttribute('content'); });
    document.querySelectorAll('meta[name]').forEach(function (e) { var n = e.getAttribute('name'); if (!/^(description|robots|viewport|theme-color)$/.test(n) && !/^twitter:/.test(n)) seo.other[n] = e.getAttribute('content'); });
    document.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) { try { seo.jsonLd.push(JSON.parse(s.textContent)); } catch (e) { seo.jsonLd.push({ parseError: String(e), raw: s.textContent.slice(0, 5000) }); } });
    document.querySelectorAll('link[rel="alternate"]').forEach(function (l) { seo.alternates.push({ type: l.getAttribute('type'), hreflang: l.getAttribute('hreflang'), href: l.getAttribute('href'), title: l.getAttribute('title') }); });
    document.querySelectorAll('h1').forEach(function (h) { seo.h1.push(norm(flat(h))); });
    return seo;
  }

  /* ---------- forms (read-only description) ---------- */
  function collectForms() {
    var out = [];
    document.querySelectorAll('form').forEach(function (f) {
      var fields = [];
      f.querySelectorAll('input, select, textarea, button').forEach(function (e) {
        var lab = '';
        if (e.id) { var l = document.querySelector('label[for="' + cssEscape(e.id) + '"]'); if (l) lab = norm(flat(l)); }
        if (!lab && e.closest('label')) lab = norm(flat(e.closest('label')));
        fields.push({ tag: e.tagName.toLowerCase(), type: e.getAttribute('type') || undefined, name: e.getAttribute('name') || undefined, id: e.id || undefined, placeholder: e.getAttribute('placeholder') || undefined, required: e.hasAttribute('required') || undefined, label: lab || undefined, options: e.tagName === 'SELECT' ? Array.prototype.map.call(e.options, function (o) { return { value: o.value, text: norm(o.textContent) }; }) : undefined, accept: e.getAttribute('accept') || undefined });
      });
      out.push({ selector: selectorOf(f), action: f.getAttribute('action'), actionAbs: f.action, method: f.getAttribute('method'), enctype: f.getAttribute('enctype'), id: f.id || undefined, classes: (f.className || '').toString().slice(0, 120), fields: fields, visible: visibleEl(f) });
    });
    return out;
  }

  /* ---------- reveal helpers (only non-navigating, non-form controls) ---------- */
  function revealTargets() {
    var list = [];
    var sels = [
      ['accordion', '.elementor-accordion-title, .elementor-toggle-title, .accordion-header, .accordion__header, .accordion-button, .faq-question, [data-toggle="collapse"]'],
      ['tab', '[role="tab"], .elementor-tab-title, .elementor-tab-mobile-title, .nav-tabs a, .tabs a[href^="#"]'],
      ['details', 'details > summary'],
      ['expanded-control', '[aria-expanded="false"]:not(a[href]:not([href^="#"]))'],
      ['filter', '.vp-filter__item a, .vp-filter a, .filter a[href^="#"], [data-filter]'],
      ['load-more', '.vp-pagination__load-more a, .vp-pagination__load-more button, .load-more, [class*="load-more"] a, [class*="load-more"] button'],
      ['menu-hover', '.menu-item-has-children > a, .has-submenu > a, [aria-haspopup="true"], a[href="#"]:not([class*="off-canvas"])'],
      ['off-canvas', 'a[href^="#offcanvas"], .mk-off-canvas-trigger, .hamburger, .menu-toggle']
    ];
    sels.forEach(function (pair) {
      document.querySelectorAll(pair[1]).forEach(function (e) {
        if (e.closest('form')) return;
        var tag = e.tagName;
        var href = e.getAttribute('href');
        if (tag === 'A' && href && href.charAt(0) !== '#') return;
        if (e.getAttribute('type') === 'submit') return;
        if (!visibleEl(e)) return;
        for (var q = 0; q < list.length; q++) { if (list[q].el.contains(e) || e.contains(list[q].el)) return; }
        list.push({ el: e, kind: pair[0], selector: selectorOf(e), text: norm(flat(e)).slice(0, 60), ctx: ctxOf(e) });
      });
    });
    return list.map(function (x) { return { kind: x.kind, selector: x.selector, text: x.text, ctx: x.ctx }; });
  }

  window.__elivatrExtract = { blocks: collectBlocks, media: collectMedia, links: collectLinks, seo: collectSeo, forms: collectForms, revealTargets: revealTargets, norm: norm, selectorOf: selectorOf };
})();
