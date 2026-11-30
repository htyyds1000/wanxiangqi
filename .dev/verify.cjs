/* jsdom 端到端验证：加载 index.html → 执行脚本 → 真实请求接口 → 检查渲染结果与控制台错误
 *
 * 用法：
 *   npm i -D jsdom     # 若本地还没有 jsdom
 *   node .dev/verify.cjs
 */
const fs = require('node:fs');
const path = require('node:path');

/** 优先用项目依赖里的 jsdom，找不到时回退到常见的全局安装位置 */
function loadJsdom() {
  const candidates = [
    'jsdom',
    '/opt/deepseek-harness/node_modules/jsdom',
    path.resolve(process.cwd(), 'node_modules/jsdom')
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch (e) { /* 继续尝试下一个 */ }
  }
  console.error('未找到 jsdom，请先执行：npm i -D jsdom');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = loadJsdom();

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const errors = [];
const logs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e.stack || e.message)));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
vc.on('warn', (...a) => logs.push('warn: ' + a.join(' ')));

const dom = new JSDOM(html, {
  url: 'http://127.0.0.1:8099/index.html',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  virtualConsole: vc,
});
const { window } = dom;

window.fetch = (url, opts) => fetch(url, opts);

class IO {
  constructor(cb) { this.cb = cb; }
  observe(el) { this.cb([{ isIntersecting: true, target: el }], this); }
  unobserve() {}
  disconnect() {}
}
window.IntersectionObserver = IO;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

for (const s of ['assets/js/api.js', 'assets/js/main.js']) {
  const code = fs.readFileSync(path.join(ROOT, s), 'utf8');
  try {
    window.eval(code);
  } catch (e) {
    errors.push('执行 ' + s + ' 失败: ' + (e.stack || e.message));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = (label, value) => console.log('\n=== ' + label + ' ===\n' + value);
const $ = (s) => window.document.querySelector(s);
const $$ = (s) => [...window.document.querySelectorAll(s)];
const click = (el) => el && el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

(async () => {
  await sleep(8000);

  report('控制台错误', errors.length ? errors.join('\n---\n') : '（无）');
  report('首屏统计数字', $$('#heroStats [data-stat]').map((n) => n.textContent).join(' | '));
  report('首屏立绘', 'hero__fig 数量=' + $$('#heroArt .hero__fig').length);
  report('卡牌统计行', $('#cardCount') ? $('#cardCount').textContent.trim() : '(无)');
  report('卡牌瓦片', $$('#cardGrid .ctile').length + ' 张；图片=' + $$('#cardGrid .ctile img').length +
    '；首张=' + (($('#cardGrid .ctile__name') || {}).textContent || ''));
  report('阵营筛选项', $$('#campFilters .fbtn').map((b) => b.textContent).join(' / ') + ' (hidden=' + $('#campFilters').hidden + ')');
  report('加载更多', 'hidden=' + $('#cardMore').hidden + ', text=' + $('#cardMore').textContent);
  report('棋手瓦片', $$('#lordGrid .ltile').length + ' 张；' + $$('#lordGrid .ltile__name strong').map((n) => n.textContent).slice(0, 6).join(', '));
  report('阵容瓦片', $$('#lineupGrid .litile').length + ' 条；' + $$('#lineupGrid .litile__title').map((n) => n.textContent.trim()).slice(0, 3).join(' | '));
  report('资讯瓦片', $$('#newsGrid .ntile').length + ' 条；' + $$('#newsGrid .ntile__title').map((n) => n.textContent.trim()).slice(0, 2).join(' | '));
  report('进场动画', $$('.reveal').length + ' 个 / 已触发 ' + $$('.reveal.is-in').length);
  report('页脚更新时间', ($('#footerUpdated') || {}).textContent || '(空)');

  /* 卡牌详情 */
  const firstTile = $('#cardGrid .ctile');
  if (firstTile) {
    click(firstTile);
    await sleep(4000);
    const descHTML = ($('#modalContent .cd__desc') || {}).innerHTML || '';
    report('卡牌弹窗', 'hidden=' + $('#modal').hidden +
      '; 标题=' + (($('#modalContent .cd__title') || {}).textContent || '(无)') +
      '; 标签=' + $$('#modalContent .cd__badges .tag').map((n) => n.textContent).join(',') +
      '; 描述字数=' + descHTML.length +
      '; 残留原始标记=' + (/&lt;color|&lt;\/?a |<color=/i.test(descHTML) ? '有！' : '无'));
    click($('#modalClose'));
    await sleep(200);
    report('弹窗关闭', 'hidden=' + $('#modal').hidden);
  }

  /* 棋手详情 */
  if ($('#lordGrid .ltile')) {
    click($('#lordGrid .ltile'));
    await sleep(3500);
    report('棋手弹窗', '标题=' + (($('#modalContent .ld__title') || {}).textContent || '(无)') +
      '; 技能条=' + $$('#modalContent .skill').length +
      '; 专属牌=' + $$('#modalContent .cardrefs span').length +
      '; 残留原始标记=' + (/&lt;color|<color=/i.test($('#modalContent').innerHTML) ? '有！' : '无'));
    click($('#modalClose'));
    await sleep(200);
  }

  /* 阵容详情 */
  if ($('#lineupGrid .litile')) {
    click($('#lineupGrid .litile'));
    await sleep(5000);
    report('阵容弹窗', '标题=' + (($('#modalContent .lud__title') || {}).textContent || '(无)') +
      '; 回合/棋手块=' + $$('#modalContent .op').length +
      '; 英雄chip=' + $$('#modalContent .hchip').length +
      '; 提示块=' + $$('#modalContent .tipblock').length);
    click($('#modalClose'));
    await sleep(200);
  }

  /* 资讯详情 */
  if ($('#newsGrid .ntile')) {
    click($('#newsGrid .ntile'));
    await sleep(4000);
    report('资讯弹窗', '标题=' + (($('#modalContent .news-detail__title') || {}).textContent || '(无)') +
      '; 正文字数=' + (($('#modalContent .news-detail__text') || {}).textContent || '').length);
    click($('#modalClose'));
    await sleep(200);
  }

  /* 阶级筛选 */
  const q5 = $$('#qualityFilters .fbtn').find((b) => b.getAttribute('data-quality') === '5');
  if (q5) {
    click(q5);
    await sleep(4000);
    report('5 阶筛选', $('#cardCount').textContent.trim() + '；瓦片=' + $$('#cardGrid .ctile').length +
      '；阶=' + [...new Set($$('#cardGrid .ctile__q').map((n) => n.textContent))].join(','));
    click($('#cardReset'));
    await sleep(2500);
    report('清除筛选后', $('#cardCount').textContent.trim() + '；瓦片=' + $$('#cardGrid .ctile').length);
  }

  /* 类型切换 */
  const talentBtn = $$('#cardTypes .seg__btn').find((b) => b.getAttribute('data-type') === 'talent');
  if (talentBtn) {
    click(talentBtn);
    await sleep(4000);
    report('切到天赋牌', $('#cardCount').textContent.trim() + '；瓦片=' + $$('#cardGrid .ctile').length +
      '；方图模式=' + $$('#cardGrid .ctile--icon').length);
  }

  /* 加载更多 */
  const more = $('#cardMore');
  if (more && !more.hidden) {
    click(more);
    await sleep(4000);
    report('加载更多后', $('#cardCount').textContent.trim() + '；瓦片=' + $$('#cardGrid .ctile').length);
  }

  /* 资讯分类切换 */
  const catBtn = $$('#newsCats .seg__btn').find((b) => b.getAttribute('data-cat') === 'notice');
  if (catBtn) {
    click(catBtn);
    await sleep(3500);
    report('资讯切公告', $$('#newsGrid .ntile').length + ' 条；分类标签=' +
      [...new Set($$('#newsGrid .ntile__cat').map((n) => n.textContent))].join(','));
  }

  console.log('\n=== 最终错误汇总 ===\n' + (errors.length ? errors.join('\n---\n') : '（无错误）'));
  if (logs.length) console.log('\n警告（前 3 条）：\n' + logs.slice(0, 3).join('\n'));
  process.exit(errors.length ? 1 : 0);
})();
