/* ==========================================================================
   王者万象棋 · 新手全景指南  ——  交互与数据渲染
   原生 JS，无依赖
   ========================================================================== */
(function () {
  'use strict';

  /* ======================================================================
     0. 基础工具
     ====================================================================== */

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ESC_MAP[c];
    });
  }

  function num(n) {
    if (n === undefined || n === null || n === '') return '—';
    var v = Number(n);
    if (!isFinite(v)) return String(n);
    return v.toLocaleString('en-US');
  }

  function compactNum(n) {
    var v = Number(n) || 0;
    if (v >= 100000000) return (v / 100000000).toFixed(1).replace(/\.0$/, '') + ' 亿';
    if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
    return num(v);
  }

  function debounce(fn, wait) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  /** hex(#rrggbb) + alpha -> rgba() */
  function hexA(hex, a) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    if ([r, g, b].some(isNaN)) return 'rgba(255,255,255,' + a + ')';
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  /* 阶级 / 阵营配色 */
  var Q_COLOR = { 1: '#7f93ab', 2: '#4fc27a', 3: '#3ea0ff', 4: '#a86bff', 5: '#ffb02e', 6: '#ff5f6d' };
  function qColor(q) { return Q_COLOR[q] || '#8b97a8'; }

  var CAMP_COLOR = {
    '河洛': '#4fd1c5',
    '逐鹿': '#ff8a5c',
    '大河流域': '#4a9eff',
    '日落海': '#b48cff',
    '三分之地': '#f5c451',
    '建木': '#7ede8a',
    '无阵营': '#8b97a8',
    '通用': '#9aa7bb'
  };
  function campColor(name) { return CAMP_COLOR[name] || '#8b97a8'; }

  /** 阵营筛选项（静态基线 + 运行时按实际数据补全） */
  var KNOWN_CAMPS = ['河洛', '逐鹿', '大河流域', '日落海', '三分之地', '无阵营'];

  /**
   * 游戏内富文本（含 <color=#fff> / <b> / <a href=10> 等标记）转安全 HTML。
   * 先整体转义，再仅放行颜色、加粗、关键词包裹，最后清掉其余标签。
   */
  function richText(raw, fallbackPlain) {
    var src = raw || '';
    if (!src) return esc(fallbackPlain || '');
    var s = esc(src);
    s = s.replace(/&lt;color=#([0-9a-zA-Z]{3,8})&gt;/gi, function (m, hex) {
      return '<span class="kw" style="color:#' + hex.replace(/[^0-9a-zA-Z]/g, '') + '">';
    });
    s = s.replace(/&lt;\/color&gt;/gi, '</span>');
    s = s.replace(/&lt;b&gt;/gi, '<strong>').replace(/&lt;\/b&gt;/gi, '</strong>');
    s = s.replace(/&lt;i&gt;/gi, '<em>').replace(/&lt;\/i&gt;/gi, '</em>');
    s = s.replace(/&lt;a\s+href=\d*&gt;/gi, '<span class="kw">');
    s = s.replace(/&lt;\/a&gt;/gi, '</span>');
    s = s.replace(/&lt;[^&]{0,40}?&gt;/g, '');
    s = s.replace(/\r?\n/g, '<br>');
    return s;
  }

  /** 清理官方描述里可能残留的标签，用于纯文本预览 */
  function plainText(t) {
    return String(t || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }

  function imgTag(src, alt, extra) {
    if (!src) return '';
    return '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async" ' +
      'onload="this.classList.add(\'is-loaded\')" onerror="this.style.opacity=0" ' + (extra || '') + '>';
  }

  /* ======================================================================
     1. 弹窗
     ====================================================================== */

  var Modal = (function () {
    var el = $('#modal');
    var content = $('#modalContent');
    var lastFocus = null;

    function open(html) {
      lastFocus = document.activeElement;
      content.innerHTML = html;
      content.scrollTop = 0;
      el.hidden = false;
      document.body.classList.add('is-locked');
      var closeBtn = $('#modalClose');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }

    function close() {
      el.hidden = true;
      document.body.classList.remove('is-locked');
      content.innerHTML = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    if (el) {
      el.addEventListener('click', function (e) {
        if (e.target && e.target.getAttribute('data-close')) close();
      });
      var cb = $('#modalClose');
      if (cb) cb.addEventListener('click', close);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !el.hidden) close();
      });
    }

    return { open: open, close: close };
  })();

  function loadingHTML(text) {
    return '<div class="statebox"><strong>' + esc(text || '正在加载…') + '</strong>' +
      '<p>数据来自公开接口，通常只需要一两秒。</p></div>';
  }

  function errorHTML(err, retryAttr, tip) {
    return '<div class="statebox">' +
      '<strong>数据没能加载出来</strong>' +
      '<p>' + esc(tip || '可能是网络波动或接口暂时不可用。稍后重试，或者直接去官网查看。') + '</p>' +
      (err && err.message ? '<p><code>' + esc(err.message) + '</code></p>' : '') +
      (retryAttr ? '<button class="btn btn--ghost btn--sm" ' + retryAttr + '>重新加载</button>' : '') +
      '</div>';
  }

  /* ======================================================================
     2. 滚动进场动画 + 导航
     ====================================================================== */

  function initReveal() {
    var items = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      items.forEach(function (n) { n.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-in');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (n) { io.observe(n); });
  }

  function initNav() {
    var nav = $('#nav');
    var toggle = $('#navToggle');
    var links = $('#navLinks');
    var toTop = $('#toTop');

    function onScroll() {
      var y = window.scrollY || window.pageYOffset;
      if (nav) nav.classList.toggle('is-stuck', y > 24);
      if (toTop) toTop.hidden = y < 600;
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (toggle && links) {
      toggle.addEventListener('click', function () {
        var open = links.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      $$('a', links).forEach(function (a) {
        a.addEventListener('click', function () {
          links.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
        });
      });
    }

    if (toTop) {
      toTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    /* 滚动高亮当前区块 */
    var map = {};
    $$('a[href^="#"]', links || document).forEach(function (a) {
      var id = a.getAttribute('href').slice(1);
      if (id) map[id] = a;
    });
    if ('IntersectionObserver' in window) {
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var a = map[en.target.id];
          if (!a) return;
          if (en.isIntersecting) {
            $$('a', links).forEach(function (x) { x.classList.remove('is-active'); });
            a.classList.add('is-active');
          }
        });
      }, { rootMargin: '-46% 0px -50% 0px' });
      Object.keys(map).forEach(function (id) {
        var sec = document.getElementById(id);
        if (sec) spy.observe(sec);
      });
    }
  }

  function initStars() {
    var box = $('#heroStars');
    if (!box) return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 46; i++) {
      var s = document.createElement('i');
      var size = Math.random() * 2.4 + 0.8;
      s.style.cssText =
        'left:' + (Math.random() * 100).toFixed(2) + '%;' +
        'top:' + (Math.random() * 88).toFixed(2) + '%;' +
        'width:' + size.toFixed(2) + 'px;height:' + size.toFixed(2) + 'px;' +
        'animation-delay:' + (Math.random() * 4.5).toFixed(2) + 's;' +
        'animation-duration:' + (3.2 + Math.random() * 3.4).toFixed(2) + 's;';
      frag.appendChild(s);
    }
    box.appendChild(frag);
  }

  /* ======================================================================
     3. 首屏数据总览（stats）
     ====================================================================== */

  function animateNumber(node, target) {
    var start = 0;
    var dur = 900;
    var t0 = 0;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min((ts - t0) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = num(Math.round(start + (target - start) * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function initStats() {
    var host = $('#heroStats');
    if (!host) return;
    WXQ.stats().then(function (d) {
      var pairs = {
        card_total: d.card_total,
        lords: d.lords,
        lineups: d.lineups,
        news: d.news
      };
      Object.keys(pairs).forEach(function (k) {
        var node = host.querySelector('[data-stat="' + k + '"]');
        if (node && typeof pairs[k] === 'number') {
          animateNumber(node, pairs[k]);
        }
      });
      var f = $('#footerUpdated');
      if (f) {
        var t = new Date();
        f.textContent = '页面数据缓存于 ' + t.toLocaleString('zh-CN', { hour12: false }) +
          '，刷新即可更新。';
      }
    }).catch(function () {
      $$('[data-stat]', host).forEach(function (n) { n.textContent = '—'; });
    });
  }

  /* ======================================================================
     4. 首屏立绘
     ====================================================================== */

  var HERO_PREF = ['小妲己', '武凤', '阿离', '昭君', '庄小鱼', '明先生'];

  function initHeroArt() {
    var host = $('#heroArt');
    if (!host) return;
    WXQ.lords().then(function (list) {
      if (!Array.isArray(list) || !list.length) return;
      var picked = [];
      function hasArt(l) { return !!(l.images && l.images.portrait_v2); }

      HERO_PREF.forEach(function (name) {
        if (picked.length >= 3) return;
        var found = list.filter(function (l) { return l.name === name && hasArt(l); })[0];
        if (found && picked.indexOf(found) === -1) picked.push(found);
      });
      list.forEach(function (l) {
        if (picked.length >= 3) return;
        if (hasArt(l) && picked.indexOf(l) === -1) picked.push(l);
      });
      if (!picked.length) return;

      /* 小屏只加载一张，避免首屏被几张 2250×2250 的大图拖慢 */
      if (window.innerWidth < 760) picked = picked.slice(0, 1);

      /* 从最远处开始 append，主立绘最后入列 → 视觉上位于最右、层级最高 */
      var order = [
        { lord: picked[2], cls: 'hero__fig--side2' },
        { lord: picked[1], cls: 'hero__fig--side' },
        { lord: picked[0], cls: 'hero__fig--main' }
      ].filter(function (x) { return x.lord; });

      order.forEach(function (item, i) {
        var fig = document.createElement('div');
        fig.className = 'hero__fig ' + item.cls;
        fig.style.transitionDelay = (0.1 * i) + 's';
        var img = new Image();
        img.alt = item.lord.name;
        img.decoding = 'async';
        img.onload = function () { fig.classList.add('is-in'); };
        img.src = item.lord.images.portrait_v2;
        fig.appendChild(img);
        host.appendChild(fig);
      });
    }).catch(function () { /* 立绘只是装饰，失败就保持纯 CSS 背景 */ });
  }

  /* ======================================================================
     5. 卡牌图鉴
     ====================================================================== */

  function initCards() {
    var grid = $('#cardGrid');
    if (!grid) return;

    var state = {
      type: 'hero',
      q: '',
      quality: '',
      camp: '',
      sort: 'default',
      page: 1,
      size: 30,
      total: 0,
      pages: 0,
      busy: false,
      done: false
    };

    var countEl = $('#cardCount');
    var moreBtn = $('#cardMore');
    var resetBtn = $('#cardReset');
    var searchEl = $('#cardSearch');
    var campsBuilt = false;

    function skeletons(n) {
      var html = '';
      for (var i = 0; i < n; i++) {
        html += '<div class="ctile ctile--skel" aria-hidden="true">' +
          '<div class="ctile__art"></div><div class="ctile__body"></div></div>';
      }
      return html;
    }

    function updateResetBtn() {
      if (!resetBtn) return;
      var active = !!(state.q || state.quality || state.camp || state.sort !== 'default');
      resetBtn.hidden = !active;
    }

    function buildCampFilters(names) {
      var host = $('#campFilters');
      if (!host || campsBuilt) return;
      if (!names || !names.length) return;
      var html = '<span class="filter-row__label">阵营</span>' +
        '<button class="fbtn is-active" data-camp="">全部</button>';
      names.forEach(function (n) {
        html += '<button class="fbtn" data-camp="' + esc(n) + '">' + esc(n) + '</button>';
      });
      host.innerHTML = html;
      host.hidden = false;
      campsBuilt = true;
      host.addEventListener('click', function (e) {
        var btn = e.target.closest('.fbtn');
        if (!btn) return;
        $$('.fbtn', host).forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.camp = btn.getAttribute('data-camp') || '';
        reload();
      });
    }

    function rememberCamps(cards) {
      if (campsBuilt || state.type !== 'hero') return;
      var seen = {};
      (cards || []).forEach(function (c) {
        if (c.camp) seen[c.camp] = (seen[c.camp] || 0) + 1;
      });
      /* 已知顺序优先，接口新增的阵营（如后续赛季新阵营）追加到末尾 */
      var ordered = KNOWN_CAMPS.filter(function (n) { return seen[n]; });
      Object.keys(seen).forEach(function (n) {
        if (KNOWN_CAMPS.indexOf(n) === -1) ordered.push(n);
      });
      if (ordered.length) buildCampFilters(ordered);
    }

    function tileHTML(c) {
      var isHero = c.type_key === 'hero' || c.type === 1;
      var src = '';
      if (isHero) {
        src = (c.images && (c.images.portrait || c.images.card)) || '';
      } else {
        src = (c.images && (c.images.thumb || c.images.portrait || c.images.card)) || '';
      }
      /* 没有图时用首字占位，避免出现空白格 */
      var art = src
        ? imgTag(src, c.name)
        : '<div class="ctile__ph ctile__ph--none">' + esc(String(c.name || '?').slice(0, 1)) + '</div>';

      var q = c.quality;
      var qc = qColor(q);
      var badges =
        '<div class="ctile__top">' +
        (q ? '<span class="ctile__q" style="color:' + qc + '">' + esc(c.quality_name || q + '阶') + '</span>' : '<span></span>') +
        (c.camp ? '<span class="ctile__camp" style="color:' + campColor(c.camp) + '">' + esc(c.camp) + '</span>' : '') +
        '</div>';

      var sub = '';
      if (c.keywords && c.keywords.length) sub = c.keywords.slice(0, 2).join(' · ');
      else sub = c.type_name || '';

      return '<button class="ctile' + (isHero ? '' : ' ctile--icon') + '" type="button" ' +
        'data-id="' + esc(c.id) + '" ' +
        'aria-label="查看 ' + esc(c.name) + '">' +
        '<div class="ctile__art">' + art + badges + '</div>' +
        '<div class="ctile__body">' +
        '<div class="ctile__name">' + esc(c.name) + '</div>' +
        '<div class="ctile__sub">' + esc(sub) + '</div>' +
        '</div></button>';
    }

    function render(list, append) {
      var html = list.map(tileHTML).join('');
      if (append) {
        grid.insertAdjacentHTML('beforeend', html);
      } else {
        grid.innerHTML = html || '';
      }
    }

    function load(append) {
      if (state.busy) return;
      state.busy = true;
      if (!append) {
        state.page = 1;
        state.done = false;
        grid.innerHTML = skeletons(Math.min(state.size, 15));
        if (countEl) countEl.textContent = '正在加载…';
      }
      if (moreBtn) moreBtn.disabled = true;

      var params = {
        f: 'cards',
        type: state.type,
        page: state.page,
        size: state.size,
        fields: 'brief'
      };
      if (state.q) params.q = state.q;
      if (state.quality) params.quality = state.quality;
      if (state.camp) params.camp = state.camp;
      if (state.sort && state.sort !== 'default') params.sort = state.sort;

      WXQ.cards(params).then(function (data) {
        var list = Array.isArray(data) ? data : [];
        var meta = data && data.__meta ? data.__meta : {};

        if (!append) grid.innerHTML = '';
        if (!list.length && !append) {
          grid.innerHTML = '<div class="statebox"><strong>没有匹配的卡牌</strong>' +
            '<p>换个关键词，或者点上面的「全部」清掉筛选再试试。</p></div>';
        } else {
          render(list, append);
        }

        rememberCamps(list);

        var shown = grid.querySelectorAll('.ctile:not(.ctile--skel)').length;
        if (countEl) {
          var typeName = { hero: '英雄牌', talent: '天赋牌', equip: '装备牌', effect: '效果牌' }[state.type] || '卡牌';
          var totalText = typeof meta.total === 'number' ? '共 ' + num(meta.total) + ' 张 · ' : '';
          countEl.textContent = totalText + '已展示 ' + shown + ' 张' + typeName +
            (state.q ? ' · 关键词「' + state.q + '」' : '');
        }

        /* 本页未取满，说明后面没有更多了 */
        var pageSize = meta.size || state.size;
        state.done = list.length < pageSize;
        if (moreBtn) {
          moreBtn.hidden = state.done;
          moreBtn.disabled = false;
          moreBtn.textContent = '加载更多';
        }
        state.busy = false;
      }).catch(function (err) {
        state.busy = false;
        if (!append) {
          grid.innerHTML = errorHTML(err, 'data-retry="cards"',
            '卡牌数据来自公开接口，可能是网络波动或接口暂时不可用。');
          var rb = grid.querySelector('[data-retry="cards"]');
          if (rb) rb.addEventListener('click', function () { load(false); });
        }
        if (countEl) countEl.textContent = '加载失败';
        if (moreBtn) { moreBtn.hidden = true; moreBtn.disabled = false; }
      });
    }

    function reload() {
      state.total = 0;
      state.done = false;
      load(false);
      updateResetBtn();
    }

    /* --- 类型切换 --- */
    var typesHost = $('#cardTypes');
    if (typesHost) {
      typesHost.addEventListener('click', function (e) {
        var btn = e.target.closest('.seg__btn');
        if (!btn) return;
        $$('.seg__btn', typesHost).forEach(function (b) {
          b.classList.remove('is-active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');
        state.type = btn.getAttribute('data-type') || 'hero';
        state.quality = '';
        state.camp = '';
        $$('#qualityFilters .fbtn').forEach(function (b) {
          b.classList.toggle('is-active', !b.getAttribute('data-quality'));
        });
        var campHost = $('#campFilters');
        if (campHost && campsBuilt) {
          $$('.fbtn', campHost).forEach(function (b) {
            b.classList.toggle('is-active', !b.getAttribute('data-camp'));
          });
        }
        reload();
      });
    }

    /* --- 阶级筛选 --- */
    var qHost = $('#qualityFilters');
    if (qHost) {
      qHost.addEventListener('click', function (e) {
        var btn = e.target.closest('.fbtn');
        if (!btn) return;
        $$('.fbtn', qHost).forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.quality = btn.getAttribute('data-quality') || '';
        reload();
      });
    }

    /* --- 排序 --- */
    var sortHost = $('.filter-row--sort');
    if (sortHost) {
      sortHost.addEventListener('click', function (e) {
        var btn = e.target.closest('.fbtn');
        if (!btn) return;
        $$('.fbtn', sortHost).forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.sort = btn.getAttribute('data-sort') || 'default';
        reload();
      });
    }

    /* --- 搜索 --- */
    if (searchEl) {
      searchEl.addEventListener('input', debounce(function () {
        state.q = searchEl.value.trim();
        reload();
      }, 380));
      searchEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          state.q = searchEl.value.trim();
          reload();
        }
      });
    }

    /* --- 清除筛选 --- */
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.q = '';
        state.quality = '';
        state.camp = '';
        state.sort = 'default';
        if (searchEl) searchEl.value = '';
        $$('#qualityFilters .fbtn').forEach(function (b) {
          b.classList.toggle('is-active', !b.getAttribute('data-quality'));
        });
        var campHost = $('#campFilters');
        if (campHost) {
          $$('.fbtn', campHost).forEach(function (b) {
            b.classList.toggle('is-active', !b.getAttribute('data-camp'));
          });
        }
        var sHost = $('.filter-row--sort');
        if (sHost) {
          $$('.fbtn', sHost).forEach(function (b) {
            b.classList.toggle('is-active', b.getAttribute('data-sort') === 'default');
          });
        }
        reload();
      });
    }

    /* --- 加载更多 --- */
    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        state.page += 1;
        moreBtn.textContent = '加载中…';
        load(true);
      });
    }

    /* --- 点击查看详情 --- */
    grid.addEventListener('click', function (e) {
      var tile = e.target.closest('.ctile');
      if (!tile || tile.classList.contains('ctile--skel')) return;
      var id = tile.getAttribute('data-id');
      if (!id) return;
      openCardDetail(id);
    });

    load(false);
  }

  /* ---------------- 卡牌详情 ---------------- */

  function openCardDetail(id) {
    Modal.open('<div class="modal__body">' + loadingHTML('正在读取卡牌详情…') + '</div>');
    var inner = $('#modalContent');

    WXQ.card(id).then(function (c) {
      var isHero = c.type_key === 'hero' || c.type === 1;
      var art = '';
      var artSrc = (c.images && (c.images.card || c.images.portrait)) || '';
      if (artSrc) {
        art = '<div class="cd__art' + (isHero ? '' : ' cd__art--icon') + '">' +
          imgTag(artSrc, c.name) + '</div>';
      }

      var qc = qColor(c.quality);
      var badges = '';
      if (c.type_name) badges += '<span class="tag tag--blue">' + esc(c.type_name) + '</span>';
      if (c.quality_name) {
        badges += '<span class="tag" style="color:' + qc +
          ';border-color:' + hexA(qc, 0.45) + ';background:' + hexA(qc, 0.12) + '">' +
          esc(c.quality_name) + '</span>';
      }
      if (c.camp) {
        var cc = campColor(c.camp);
        badges += '<span class="tag" style="color:' + cc +
          ';border-color:' + hexA(cc, 0.4) + ';background:' + hexA(cc, 0.1) + '">' +
          esc(c.camp) + '</span>';
      }
      if (c.keywords && c.keywords.length) {
        c.keywords.forEach(function (k) {
          badges += '<span class="tag tag--gold">' + esc(k) + '</span>';
        });
      }

      var meta = '<div class="cd__meta">';
      if (c.cost && typeof c.cost.Count !== 'undefined') {
        meta += '<div><dt>消耗</dt><dd>' + esc(c.cost.Count) + ' 能量</dd></div>';
      }
      if (c.talent_stage_desc) {
        meta += '<div><dt>天赋阶段</dt><dd>' + esc(c.talent_stage_desc) + '</dd></div>';
      }
      if (c.effect_type_desc) {
        meta += '<div><dt>效果类型</dt><dd>' + esc(c.effect_type_desc) + '</dd></div>';
      }
      meta += '</div>';

      var desc = richText(c.desc, c.desc_text);

      var awaken = '';
      if (c.awaken && c.awaken.name) {
        var awArt = (c.awaken.images && (c.awaken.images.portrait || c.awaken.images.card)) || '';
        awaken = '<div class="cd__sect"><h4>觉醒形态</h4><div class="awaken">' +
          (awArt ? '<img src="' + esc(awArt) + '" alt="' + esc(c.awaken.name) + ' 觉醒" loading="lazy">' : '') +
          '<div class="awaken__txt"><strong>' + esc(c.awaken.name) + ' · 觉醒</strong>' +
          '<p>' + richText(c.awaken.desc, c.awaken.desc_text) + '</p></div></div></div>';
      }

      var related = '';
      var rels = [].concat(c.preview_cards || [], c.source_cards || []);
      if (rels.length) {
        var chips = rels.map(function (r) {
          return '<span>' + esc(r.name) + (r.quality_name ? ' · ' + esc(r.quality_name) : '') + '</span>';
        }).join('');
        related = '<div class="cd__sect"><h4>关联卡牌</h4><div class="cardrefs">' + chips + '</div></div>';
      }

      var getDesc = c.get_desc ?
        '<div class="cd__sect"><h4>获得途径</h4><div class="cd__desc">' +
        esc(plainText(c.get_desc)) + '</div></div>' : '';

      inner.innerHTML =
        '<div class="cd">' + art +
        '<div class="cd__main">' +
        '<div class="cd__head"><div class="cd__badges">' + badges + '</div>' +
        '<h3 class="cd__title" id="modalTitle">' + esc(c.name) + '</h3></div>' +
        '<div class="cd__desc">' + (desc || '暂无描述') + '</div>' +
        meta + awaken + related + getDesc +
        '</div></div>';
    }).catch(function (err) {
      inner.innerHTML = '<div class="statebox"><strong>详情加载失败</strong>' +
        '<p>' + esc(err.message || '请稍后重试') + '</p></div>';
    });
  }

  /* ======================================================================
     6. 棋手厅
     ====================================================================== */

  var lordsCache = [];

  function lordSkeletons(n) {
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="ltile" aria-hidden="true">' +
        '<div class="ltile__art skel-shine"></div></div>';
    }
    return html;
  }

  function renderLords(grid) {
    grid.innerHTML = lordSkeletons(12);
    WXQ.lords().then(function (list) {
      list = Array.isArray(list) ? list : [];
      lordsCache = list;
      if (!list.length) {
        grid.innerHTML = '<div class="statebox"><strong>暂无棋手数据</strong></div>';
        return;
      }
      grid.innerHTML = list.map(function (l) {
        var icon = (l.images && (l.images.icon || l.images.avatar)) || '';
        var slots = (l.skills || []).slice(0, 3).map(function (s) {
          return s.icon ? '<img src="' + esc(s.icon) + '" alt="' + esc(s.slot || '') + '" loading="lazy">' : '';
        }).join('');
        return '<button class="ltile" type="button" data-id="' + esc(l.id) + '" ' +
          'aria-label="查看棋手 ' + esc(l.name) + '">' +
          '<div class="ltile__art">' + imgTag(icon, l.name) + '</div>' +
          '<div class="ltile__name"><strong>' + esc(l.name) + '</strong>' +
          '<span class="ltile__slots">' + slots + '</span></div>' +
          '</button>';
      }).join('');
    }).catch(function (err) {
      grid.innerHTML = errorHTML(err, 'data-retry="lords"',
        '棋手数据来自公开接口，可能是网络波动或接口暂时不可用。');
      var rb = grid.querySelector('[data-retry="lords"]');
      if (rb) rb.addEventListener('click', function () { renderLords(grid); });
    });
  }

  function initLords() {
    var grid = $('#lordGrid');
    if (!grid) return;

    /* 事件委托只注册一次，重试时不重复绑定 */
    grid.addEventListener('click', function (e) {
      var tile = e.target.closest('.ltile');
      if (!tile) return;
      var id = tile.getAttribute('data-id');
      var raw = lordsCache.filter(function (x) { return String(x.id) === String(id); })[0];
      if (raw) openLordDetail(raw);
    });

    renderLords(grid);
  }

  function openLordDetail(lord) {
    var artSrc = (lord.images && (lord.images.portrait_v2 || lord.images.portrait)) || '';
    var skills = lord.skills || [];

    var skillsHTML = skills.map(function (s) {
      var card = (s.cards && s.cards[0]) || {};
      var lvl = s.level ? 'Lv.' + s.level + ' 解锁' : '';
      return '<div class="skill">' +
        '<div class="skill__icon">' + (s.icon ? '<img src="' + esc(s.icon) + '" alt="" loading="lazy">' : '') + '</div>' +
        '<div class="skill__body">' +
        '<div class="skill__slot"><b>' + esc(s.slot || '') + '</b>' +
        (lvl ? '<span>' + esc(lvl) + '</span>' : '') + '</div>' +
        (card.name ? '<div class="skill__name">' + esc(card.name) + '</div>' : '') +
        '<div class="skill__desc">' + richText(card.desc, card.desc_text) + '</div>' +
        '</div></div>';
    }).join('');

    var html =
      '<div class="ld">' +
      '<div class="ld__art">' + (artSrc ? '<img src="' + esc(artSrc) + '" alt="' + esc(lord.name) + '">' : '') + '</div>' +
      '<div class="ld__main">' +
      '<h3 class="ld__title" id="modalTitle">' + esc(lord.name) + '</h3>' +
      '<p class="ld__sub">棋手 · 技能 / 秘技 / 专属 三槽</p>' +
      (skillsHTML || '<div class="cd__desc">暂无技能数据</div>') +
      '</div></div>';

    Modal.open(html);

    /* 补充拉取完整详情（含棋手专属牌与攻略） */
    WXQ.lord(lord.id).then(function (full) {
      if (!full) return;
      var box = $('#modalContent .ld__main');
      if (!box) return;
      var extra = '';
      if (full.lord_cards && full.lord_cards.length) {
        var chips = full.lord_cards.map(function (c) {
          return '<span>' + esc(c.name) + '</span>';
        }).join('');
        extra += '<div class="cd__sect"><h4>棋手专属牌（' + full.lord_cards.length + '）</h4>' +
          '<div class="cardrefs">' + chips + '</div></div>';
      }
      if (extra) box.insertAdjacentHTML('beforeend', extra);
    }).catch(function () { /* 忽略：基础信息已展示 */ });
  }

  /* ======================================================================
     7. 阵容库
     ====================================================================== */

  function lineupSkeletons(n) {
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="litile" aria-hidden="true" style="pointer-events:none">' +
        '<div class="skel-line" style="width:46%"></div>' +
        '<div class="skel-line" style="width:82%;margin-top:14px"></div>' +
        '<div class="skel-line" style="width:64%;margin-top:9px"></div>' +
        '</div>';
    }
    return html;
  }

  function renderLineups(grid) {
    grid.innerHTML = lineupSkeletons(3);
    WXQ.lineups({ sort: 'use', size: 6, page: 1 }).then(function (list) {
      list = Array.isArray(list) ? list : [];
      if (!list.length) {
        grid.innerHTML = '<div class="statebox"><strong>暂无阵容数据</strong></div>';
        return;
      }
      grid.innerHTML = list.map(function (l) {
        var lords = (l.lords || []).map(function (x) {
          return imgTag(x.icon, x.name);
        }).join('');
        var heroes = (l.heroes || []).slice(0, 7).map(function (x) {
          return imgTag(x.icon, x.name);
        }).join('');
        var score = (l.stats && l.stats.score) || '';
        var useNum = l.use_num ? compactNum(l.use_num) + ' 次使用' : '';
        return '<button class="litile" type="button" data-key="' + esc(l.key) + '">' +
          '<div class="litile__head">' +
          '<div class="litile__title">' + esc(l.name) +
          (l.tag ? '<span class="litile__tag">' + esc(l.tag) + '</span>' : '') + '</div>' +
          (score ? '<div class="litile__score"><b>' + esc(score) + '</b><em>评分</em></div>' : '') +
          '</div>' +
          '<div class="litile__icons">' + lords +
          (lords && heroes ? '<span class="sep"></span>' : '') + heroes + '</div>' +
          '<p class="litile__brief">' + esc(plainText(l.brief)) + '</p>' +
          '<div class="litile__foot"><span>' + esc(useNum) + '</span>' +
          '<span>' + esc(l.create_time || '') + '</span></div>' +
          '</button>';
      }).join('');
    }).catch(function (err) {
      grid.innerHTML = errorHTML(err, 'data-retry="lineups"',
        '阵容数据来自公开接口，可能是网络波动或接口暂时不可用。');
      var rb = grid.querySelector('[data-retry="lineups"]');
      if (rb) rb.addEventListener('click', function () { renderLineups(grid); });
    });
  }

  function initLineups() {
    var grid = $('#lineupGrid');
    if (!grid) return;

    grid.addEventListener('click', function (e) {
      var tile = e.target.closest('.litile');
      if (!tile) return;
      var key = tile.getAttribute('data-key');
      if (key) openLineupDetail(key);
    });

    renderLineups(grid);
  }

  function heroChips(list) {
    return (list || []).map(function (h) {
      return '<span class="hchip">' + imgTag(h.icon, h.name) + esc(h.name) +
        (h.quality_name ? '<em>' + esc(h.quality_name) + '</em>' : '') + '</span>';
    }).join('');
  }

  function openLineupDetail(key) {
    Modal.open(loadingHTML('正在读取阵容详情…'));
    var inner = $('#modalContent');

    WXQ.lineup(key).then(function (d) {
      var stats = d.stats || {};
      var statHTML = '';
      if (stats.score) statHTML += '<span class="lud__stat">评分 <b>' + esc(stats.score) + '</b></span>';
      if (stats.like_num) statHTML += '<span class="lud__stat">点赞 <b>' + num(stats.like_num) + '</b></span>';
      if (d.use_num) statHTML += '<span class="lud__stat">使用 <b>' + compactNum(d.use_num) + '</b></span>';
      if (d.author && d.author.name) statHTML += '<span class="lud__stat">作者 <b>' + esc(d.author.name) + '</b></span>';
      if (d.create_time) statHTML += '<span class="lud__stat">发布 <b>' + esc(d.create_time) + '</b></span>';

      var lordsHTML = (d.lords || []).map(function (l) {
        return '<div class="op">' +
          '<div class="op__head">' +
          '<img src="' + esc(l.icon) + '" alt="' + esc(l.name) + '" width="34" height="34" ' +
          'style="border-radius:9px;object-fit:cover" loading="lazy">' +
          '<b style="font-size:.92rem">' + esc(l.name) + '</b>' +
          '</div>' +
          (l.desc ? '<p class="op__desc">' + esc(l.desc) + '</p>' : '') +
          '</div>';
      }).join('');

      var opsHTML = (d.operations || []).map(function (op) {
        var main = (op.main_heroes || []).map(function (h) { return imgTag(h.icon, h.name); }).join('');
        var sub = (op.sub_heroes || []).map(function (h) { return imgTag(h.icon, h.name); }).join('');
        return '<div class="op">' +
          '<div class="op__head">' +
          '<span class="op__round">第 ' + esc(op.begin_round) + '–' + esc(op.end_round) + ' 回合</span>' +
          '<span class="op__heroes">' + main + (sub ? '<span style="opacity:.55">＋</span>' + sub : '') + '</span>' +
          '</div>' +
          (op.desc ? '<p class="op__desc">' + esc(op.desc) + '</p>' : '') +
          '</div>';
      }).join('');

      var talents = (d.talent_cards || []).map(function (c) { return '<span>' + esc(c.name) + '</span>'; }).join('');
      var effects = (d.effect_cards || []).map(function (c) { return '<span>' + esc(c.name) + '</span>'; }).join('');
      var refsHTML = '';
      if (talents || effects) {
        refsHTML = '<div class="roster">' +
          (talents ? '<div><span class="roster__label">天赋牌</span><div class="cardrefs">' + talents + '</div></div>' : '') +
          (effects ? '<div><span class="roster__label">效果牌</span><div class="cardrefs">' + effects + '</div></div>' : '') +
          '</div>';
      }

      var posHTML = d.position_desc ?
        '<div class="tipblock"><h5>站位思路</h5><p>' + esc(d.position_desc) + '</p></div>' : '';
      var equipHTML = d.equip_desc ?
        '<div class="tipblock"><h5>装备建议</h5><p>' + esc(d.equip_desc) + '</p></div>' : '';

      inner.innerHTML =
        '<div class="lud">' +
        '<div class="lud__head">' +
        '<div class="cd__badges">' +
        (d.tag ? '<span class="tag tag--jade">' + esc(d.tag) + '</span>' : '') +
        '<span class="tag tag--gold">热门阵容</span></div>' +
        '<h3 class="lud__title" id="modalTitle">' + esc(d.name) + '</h3>' +
        '<div class="lud__stats">' + statHTML + '</div>' +
        (d.brief ? '<p class="lud__brief">' + esc(plainText(d.brief)) + '</p>' : '') +
        '</div>' +

        '<div class="cd__sect"><h4>阵容构成</h4>' +
        '<div class="roster"><div><span class="roster__label">棋手</span><div class="hrow">' + heroChips(d.lords) + '</div></div>' +
        '<div><span class="roster__label">英雄</span><div class="hrow">' + heroChips(d.heroes) + '</div></div></div></div>' +

        (lordsHTML ? '<div class="cd__sect"><h4>棋手选择与思路</h4><div class="roster">' + lordsHTML + '</div></div>' : '') +
        (opsHTML ? '<div class="cd__sect"><h4>分回合运营</h4><div class="ops">' + opsHTML + '</div></div>' : '') +
        posHTML + equipHTML +
        (refsHTML ? '<div class="cd__sect"><h4>关键卡牌</h4>' + refsHTML + '</div>' : '') +
        (d.jump_url ? '<div class="news-detail__acts"><a class="btn btn--ghost btn--sm" href="' +
          esc(d.jump_url) + '" target="_blank" rel="noopener nofollow">查看原始阵容页</a></div>' : '') +
        '</div>';
    }).catch(function (err) {
      inner.innerHTML = '<div class="statebox"><strong>阵容详情加载失败</strong>' +
        '<p>' + esc(err.message || '请稍后重试') + '</p></div>';
    });
  }

  /* ======================================================================
     8. 资讯
     ====================================================================== */

  function initNews() {
    var grid = $('#newsGrid');
    var cats = $('#newsCats');
    if (!grid) return;
    var cat = 'all';

    function skeletons() {
      var html = '';
      for (var i = 0; i < 6; i++) {
        html += '<div class="ntile" aria-hidden="true">' +
          '<div class="ntile__cover" style="background:linear-gradient(110deg,#111725 20%,#1a2233 45%,#111725 70%);background-size:220% 100%;animation:shimmer 1.4s linear infinite"></div>' +
          '<div class="ntile__body"><div style="height:14px;border-radius:6px;background:#141b28;margin-bottom:10px"></div>' +
          '<div style="height:14px;width:60%;border-radius:6px;background:#141b28"></div></div></div>';
      }
      return html;
    }

    function formatTime(t) {
      if (!t) return '';
      var m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
      if (m) return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
      return String(t);
    }

    function load() {
      grid.innerHTML = skeletons();
      WXQ.news({ cat: cat, size: 6, page: 1 }).then(function (list) {
        list = Array.isArray(list) ? list : [];
        if (!list.length) {
          grid.innerHTML = '<div class="statebox"><strong>暂无资讯</strong><p>换个分类看看。</p></div>';
          return;
        }
        grid.innerHTML = list.map(function (n) {
          var catName = (n.categories && n.categories[0]) || n.type_name || '资讯';
          return '<button class="ntile" type="button" data-id="' + esc(n.id) + '">' +
            '<div class="ntile__cover">' + imgTag(n.cover, n.title) + '</div>' +
            '<div class="ntile__body">' +
            '<span class="ntile__cat">' + esc(catName) + '</span>' +
            '<div class="ntile__title">' + esc(n.title) + '</div>' +
            '<div class="ntile__time">' + esc(formatTime(n.time)) + ' · ' + esc(n.author || '王者万象棋') + '</div>' +
            '</div></button>';
        }).join('');
      }).catch(function (err) {
        grid.innerHTML = errorHTML(err, 'data-retry="news"');
        var rb = grid.querySelector('[data-retry="news"]');
        if (rb) rb.addEventListener('click', load);
      });
    }

    if (cats) {
      cats.addEventListener('click', function (e) {
        var btn = e.target.closest('.seg__btn');
        if (!btn) return;
        $$('.seg__btn', cats).forEach(function (b) {
          b.classList.remove('is-active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');
        cat = btn.getAttribute('data-cat') || 'all';
        load();
      });
    }

    grid.addEventListener('click', function (e) {
      var tile = e.target.closest('.ntile');
      if (!tile || !tile.getAttribute('data-id')) return;
      openNewsDetail(tile.getAttribute('data-id'));
    });

    load();
  }

  function openNewsDetail(id) {
    Modal.open(loadingHTML('正在读取资讯内容…'));
    var inner = $('#modalContent');

    WXQ.newsdetail(id).then(function (d) {
      var catName = (d.categories && d.categories[0]) || d.type_name || '资讯';
      inner.innerHTML =
        '<div class="news-detail">' +
        '<h3 class="news-detail__title" id="modalTitle">' + esc(d.title) + '</h3>' +
        '<div class="news-detail__meta">' +
        '<span class="tag tag--gold">' + esc(catName) + '</span>' +
        '<span>' + esc(d.author || '王者万象棋') + '</span>' +
        '<span>' + esc(d.time || '') + '</span>' +
        (d.summary ? '<span>' + esc(d.summary) + '</span>' : '') +
        '</div>' +
        (d.cover ? '<div class="news-detail__cover">' + imgTag(d.cover, d.title) + '</div>' : '') +
        '<div class="news-detail__text">' + esc(d.content_text || plainText(d.content_html) || '（该条资讯暂无正文）') + '</div>' +
        '<div class="news-detail__acts">' +
        (d.web_url ? '<a class="btn btn--primary btn--sm" href="' + esc(d.web_url) +
          '" target="_blank" rel="noopener nofollow">前往官网阅读全文</a>' : '') +
        '<button class="btn btn--ghost btn--sm" data-close="1">关闭</button>' +
        '</div>' +
        (d.related && d.related.length ?
          '<div class="cd__sect"><h4>相关阅读</h4><div class="cardrefs">' +
          d.related.map(function (r) { return '<span>' + esc(r.title) + '</span>'; }).join('') +
          '</div></div>' : '') +
        '</div>';
    }).catch(function (err) {
      inner.innerHTML = '<div class="statebox"><strong>无法读取这条资讯</strong>' +
        '<p>' + esc(err.message || '可能是视频类条目没有详情页，可以到官网查看。') + '</p>' +
        '<a class="btn btn--ghost btn--sm" href="https://wxq.qq.com/" target="_blank" ' +
        'rel="noopener nofollow">前往官网</a></div>';
    });
  }

  /* ======================================================================
     9. 启动
     ====================================================================== */

  function boot() {
    initReveal();
    initNav();
    initStars();
    initStats();
    initHeroArt();
    initCards();
    initLords();
    initLineups();
    initNews();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
