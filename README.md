# 王者万象棋 · 新手全景指南

一个给新玩家看的《王者万象棋》介绍页：玩法规则、核心机制、运营节奏、卡牌图鉴、棋手厅、热门阵容、常见问题与最新资讯，全部整合在一个页面里。

**纯静态站点**：只有一个 `index.html` + `assets/` 目录，没有构建步骤、没有 npm 依赖、不加载任何外部 JS/CSS 库，宝塔解压即可用。

---

## 一、宝塔面板部署（最简单）

### 方式 A：解压到站点根目录（推荐）

1. 宝塔面板 → **网站** → **添加站点**
   - 域名：填你的域名
   - PHP 版本：选 **纯静态**（没有纯静态选项时选任意 PHP 版本也可以，本页不使用 PHP）
2. 进入站点根目录 `/www/wwwroot/你的域名/`，**删除**宝塔自动生成的 `index.html`、`404.html`（如果存在）
3. 把 `wanxiangqi-guide.zip` 上传到该目录 → 右键 **解压**
4. 确认解压后目录结构如下（`index.html` 必须直接位于站点根目录）：

   ```
   /www/wwwroot/你的域名/
   ├── index.html
   ├── README.md
   └── assets/
       ├── css/main.css
       ├── js/api.js
       ├── js/main.js
       └── img/favicon.svg
   ```

   > 如果解压后多套了一层目录（例如 `wanxiangqi-guide/index.html`），把里层文件全部剪切到站点根目录即可。

5. 浏览器访问你的域名，完成。
6. **HTTPS**：宝塔 → 网站 → SSL → 申请 Let's Encrypt 证书 → 开启“强制 HTTPS”。本页所有外部资源（接口与图片）都是 https，开启后不会出现混合内容警告。

### 方式 B：放在子目录

把整个文件夹上传到 `/www/wwwroot/你的域名/wanxiangqi/`，然后访问 `https://你的域名/wanxiangqi/`。
所有资源都使用相对路径，子目录部署无需任何修改。

### 需要注意的地方

- **不需要伪静态、不需要数据库、不需要 PHP**；Nginx 默认配置即可正常工作。
- 页面数据通过公开 API 实时获取，访客的浏览器需要能访问外网（可以访问 `api.tangdouz.com` 与腾讯图片 CDN）。
- 如果站点开启了“防盗链”插件，请把本站自身域名加入白名单，否则外部图片可能被拦截（本站不引用自身图片，一般无需处理）。
- 如果站点开启了严格 CSP，需要放行 `https://api.tangdouz.com`（connect-src）与 `https://*.qq.com`、`https://*.tencentcos.cn`、`https://*.kohsocialapp.qq.com`、`https://staticimage-prod.osgame.qq.com`、`https://static.gametalk.qq.com`（img-src）。默认不开启 CSP 时无需任何配置。

---

## 二、其他部署方式

| 方式 | 操作 |
| --- | --- |
| GitHub Pages | 仓库 → Settings → Pages → Source 选 `Deploy from a branch` → 分支 `main`、目录 `/ (root)` → 保存 |
| Gitee Pages | 导入仓库后在服务菜单里开启 Pages，部署目录选根目录 |
| Netlify / Vercel / Cloudflare Pages | 拖拽整个仓库或连 Git，构建命令留空，发布目录填 `/` |
| 对象存储（OSS / COS） | 上传后开启静态网站托管，默认首页设为 `index.html` |
| 本地预览 | 直接双击 `index.html` 也能跑（接口请求会自动降级为 JSONP 模式） |

> 所有资源都使用相对路径，因此部署在子路径下（例如 `https://用户名.github.io/wanxiangqi/`）也无需改任何代码。
> 仓库里已包含 `.nojekyll`，GitHub Pages 会直接按静态文件发布，不做 Jekyll 处理。

> 本地预览若想更接近线上效果，可在目录内执行 `python3 -m http.server 8080`，然后访问 `http://127.0.0.1:8080/`。

### 想要“解压即用”的压缩包？

在仓库根目录执行（或直接用宝塔文件管理器把 `index.html`、`assets/`、`README.md` 勾选压缩）：

```bash
zip -r wanxiangqi-guide.zip index.html README.md assets
```

生成的 zip 解压到站点根目录即可，详见上面第一节。

---

## 三、想改点东西？

| 想改什么 | 改哪里 |
| --- | --- |
| 文案、章节、标题 | `index.html`（纯 HTML，每个区块都有中文注释） |
| 配色 / 圆角 / 字号 | `assets/css/main.css` 顶部的 `:root` 设计令牌 |
| 阶级（1–5 阶）颜色 | `assets/css/main.css` 的 `--q1` ~ `--q6` |
| 阵营颜色 | `assets/js/main.js` 里的 `CAMP_COLOR` |
| 接口地址 | `assets/js/api.js` 里的 `API_BASE` |
| 数据缓存时长 | `assets/js/api.js` 里的 `TTL`（默认卡牌 1 小时、资讯 10 分钟） |
| 首屏立绘用哪位棋手 | `assets/js/main.js` 里的 `HERO_PREF` 数组 |
| 首屏统计数字 | 自动读取接口的 `stats`，无需手改 |

### 关于接口调用量

页面首次打开大约会请求 5 次接口（数据总览、棋手、卡牌首页、阵容、资讯），之后每次点开详情才会再请求一次。
所有结果都会缓存在浏览器 `localStorage`（卡牌 1 小时、阵容 30 分钟、资讯 10 分钟），刷新页面会优先读缓存，不会重复消耗请求次数。

如果想手动清缓存，可在浏览器控制台执行：`WXQ.clearCache()`。

---

## 四、数据来源与声明

- 卡牌、棋手、阵容、资讯数据来自公开接口：[糖豆子 API · 万象棋](https://api.tangdouz.com/api/%E4%B8%87%E8%B1%A1%E6%A3%8B.html)（上游为腾讯官方公开数据）。
- 游戏官网：[https://wxq.qq.com/](https://wxq.qq.com/)
- 本站为玩家自制的学习交流页面，**与腾讯公司无关，非官方网站**。所有游戏素材、卡牌图片、角色形象版权归原作者与游戏方所有，如有侵权请联系删除。
- 页面中的机制与数值说明整理自当前公开资料，版本更新后可能与游戏内实际略有差异，请以游戏内显示为准。

## 五、浏览器兼容

Chrome / Edge / Firefox / Safari 近两年版本，以及微信内置浏览器、手机 QQ 浏览器均可正常访问；
已针对 360px 起的移动端宽度做适配，并支持 `prefers-reduced-motion`（系统开启“减弱动态效果”时自动关闭动画）。

## 六、开发自检（可选）

`.dev/verify.cjs` 是一个基于 jsdom 的自检脚本：它会加载页面、真实请求接口，并逐个验证首屏统计、卡牌筛选/分页、棋手/阵容/资讯弹窗等交互是否正常。

```bash
node .dev/verify.cjs
```

该脚本仅用于开发验证，**部署时不需要上传 `.dev` 目录**（发布的 zip 包中已排除）。

