/* ==========================================================================
   万象棋 API 客户端
   - 公开接口，允许跨域（Access-Control-Allow-Origin: *），因此纯静态站可直接调用
   - 同时实现 JSONP 兜底：用 file:// 直接打开页面时 fetch 会失败，可自动降级
   - 带 localStorage 缓存与请求去重，减少对上游的调用次数
   ========================================================================== */
(function (global) {
  'use strict';

  var API_BASE = 'https://api.tangdouz.com/a/wxq/wxq.php';

  /** 缓存有效期（毫秒），可按需调整 */
  var TTL = {
    stats: 30 * 60 * 1000,
    cards: 60 * 60 * 1000,
    card: 6 * 60 * 60 * 1000,
    lords: 60 * 60 * 1000,
    lord: 6 * 60 * 60 * 1000,
    lineups: 30 * 60 * 1000,
    lineup: 3 * 60 * 60 * 1000,
    news: 10 * 60 * 1000,
    newsdetail: 60 * 60 * 1000,
    search: 30 * 60 * 1000
  };

  var CACHE_PREFIX = 'wxq:v1:';
  var inflight = {};
  var jsonpSeq = 0;

  /* ---------------- 小工具 ---------------- */

  function buildQuery(params) {
    var parts = [];
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
      var v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    }
    return parts.join('&');
  }

  function cacheGet(key) {
    try {
      var raw = global.localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || typeof box.t !== 'number') return null;
      var ttl = box.ttl || 30 * 60 * 1000;
      if (Date.now() - box.t > ttl) return null;
      return box.v;
    } catch (e) {
      return null;
    }
  }

  function cacheSet(key, value, ttl) {
    try {
      global.localStorage.setItem(
        CACHE_PREFIX + key,
        JSON.stringify({ t: Date.now(), ttl: ttl, v: value })
      );
    } catch (e) {
      /* 超配额或隐私模式：直接忽略缓存 */
    }
  }

  /* ---------------- 传输层 ---------------- */

  function viaFetch(url, timeout) {
    return new Promise(function (resolve, reject) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
        reject(new Error('timeout'));
      }, timeout || 15000);

      fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (json) {
          clearTimeout(timer);
          resolve(json);
        })
        .catch(function (err) {
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  function viaJsonp(url, timeout) {
    return new Promise(function (resolve, reject) {
      var cb = '__wxqJsonp' + (++jsonpSeq) + '_' + Math.floor(Math.random() * 1e6);
      var script = document.createElement('script');
      var done = false;

      var timer = setTimeout(function () { cleanup(new Error('jsonp timeout')); }, timeout || 15000);

      function cleanup(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete global[cb]; } catch (e) { global[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        if (err) reject(err);
      }

      global[cb] = function (json) {
        cleanup(null);
        resolve(json);
      };

      script.onerror = function () { cleanup(new Error('jsonp error')); };
      script.src = url + (url.indexOf('?') === -1 ? '?' : '&') +
        'format=jsonp&callback=' + cb;
      document.head.appendChild(script);
    });
  }

  /* ---------------- 对外主方法 ---------------- */

  function attachMeta(payload, meta) {
    if (!payload || typeof payload !== 'object') return payload;
    try {
      Object.defineProperty(payload, '__meta', {
        value: meta || {},
        enumerable: false,
        configurable: true,
        writable: true
      });
    } catch (e) { /* 冻结对象等极端情况：忽略 */ }
    return payload;
  }

  /**
   * @param {Object} params  接口参数，必须含 f
   * @param {Object} [opts]  { ttl, force, timeout }
   * @returns {Promise<any>} resolve 业务数据 data（code===0），并在其上挂 __meta
   */
  function request(params, opts) {
    opts = opts || {};
    var qs = buildQuery(params);
    var f = params.f || '';
    var ttl = opts.ttl !== undefined ? opts.ttl : (TTL[f] || 15 * 60 * 1000);

    if (!opts.force) {
      var hit = cacheGet(qs);
      if (hit && typeof hit === 'object' && 'd' in hit) {
        return Promise.resolve(attachMeta(hit.d, hit.m));
      }
    }

    if (inflight[qs]) return inflight[qs];

    var url = API_BASE + '?' + qs;

    var p = viaFetch(url, opts.timeout)
      .catch(function (err) {
        // 跨域失败 / 直接以 file:// 打开 / 网络异常：退回 JSONP
        return viaJsonp(url, opts.timeout);
      })
      .then(function (json) {
        delete inflight[qs];
        if (!json || typeof json.code === 'undefined') {
          throw new Error('返回格式异常');
        }
        if (json.code !== 0) {
          var e = new Error(json.msg || ('接口错误 ' + json.code));
          e.code = json.code;
          throw e;
        }
        var meta = json.meta || {};
        cacheSet(qs, { d: json.data, m: meta }, ttl);
        return attachMeta(json.data, meta);
      })
      .catch(function (err) {
        delete inflight[qs];
        throw err;
      });

    inflight[qs] = p;
    return p;
  }

  /* 便捷方法 */
  var api = {
    base: API_BASE,
    request: request,
    stats: function () { return request({ f: 'stats' }); },
    cards: function (p) { return request(Object.assign({ f: 'cards' }, p)); },
    card: function (id) { return request({ f: 'card', id: id }); },
    cardByName: function (name) { return request({ f: 'card', name: name }); },
    lords: function (p) { return request(Object.assign({ f: 'lords' }, p)); },
    lord: function (id) { return request({ f: 'lord', id: id }); },
    lineups: function (p) { return request(Object.assign({ f: 'lineups' }, p)); },
    lineup: function (key) { return request({ f: 'lineup', key: key }); },
    news: function (p) { return request(Object.assign({ f: 'news' }, p)); },
    newsdetail: function (id) { return request({ f: 'newsdetail', id: id }); },
    search: function (q, p) { return request(Object.assign({ f: 'search', q: q }, p)); },
    clearCache: function () {
      try {
        var keys = [];
        for (var i = 0; i < global.localStorage.length; i++) {
          var k = global.localStorage.key(i);
          if (k && k.indexOf(CACHE_PREFIX) === 0) keys.push(k);
        }
        keys.forEach(function (k) { global.localStorage.removeItem(k); });
      } catch (e) { /* ignore */ }
    }
  };

  global.WXQ = api;
})(window);
