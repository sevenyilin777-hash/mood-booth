# MOOD BOOTH 部署

## Netlify 同域二维码取片更新

更新后的公网二维码在照相亭的 Netlify 域名打开。取片请求由 `netlify/edge-functions/photo-pickup.js` 处理，原始 PNG 保存在站点的 Netlify Blobs 中，取片链接有效期为 24 小时。较大的 PNG 会分段上传，下载仍返回原文件。

此更新需要用官方 Netlify CLI 或已连接 Git 的 Netlify 构建发布，因为静态拖拽上传不会部署 Edge Function。已有站点可通过 `npm ci`、`netlify login` 和 `netlify deploy --prod --site 93e9b802-97fe-4ef9-b5b6-b8dd12994fe9` 更新。

同域取片已发布到正式站点。上线后已验证从 Result 扫描生成的链接、在独立浏览器打开照片、下载并比对原始 PNG、过期链接返回 410。已生成的旧二维码仍指向旧取片服务，更新页面后生成的二维码才会使用正式站点域名。

## 当前改用 Netlify

Vercel 手机验证无法完成，现改用 Netlify。`netlify.toml` 已配置构建命令、`dist` 输出、Node 22、同源摄像头策略及 WASM MIME。Git 集成时导入同一仓库即可使用这些设置。

静态预览可通过 https://app.netlify.com/drop 上传 `dist` 文件夹或其内容的 ZIP（根层必须是 index.html）。上线同域取片时，请使用 Netlify CLI 或连接 Git 仓库构建，以便一并发布 Edge Function。

未登录上传后需检查页面是否要求领取项目、是否有链接过期或访问保护；取得长期网站应将项目领取到自己的 Netlify 账号。不要将临时预览误当作永久公开部署。后续手动更新在同一项目的 Deploys 页面上传新的构建；连接 GitHub 后可改为 push 自动部署。二维码服务已通过 Sites 发布第 3 版，允许此确切 HTTPS origin，同时保留 localhost。

本次网站已由用户领取到 Netlify 账号，访问设置已改为 Public。正式地址：https://candid-phoenix-8eacfc.netlify.app/ 。未登录 HTTPS 请求返回 200，无须临时密码；未领取时的一小时过期限制不再作为本项目当前状态。

正式站原先采用手动部署。要用仓库自动构建，可在现有 Netlify 站点连接 GitHub 并将生产分支设为 `main`，继续使用现有网址。

## 技术与入口

项目是原生 HTML/CSS/ES Modules，不是 Vite；原先根目录没有 package.json 或构建工具。
`booth.html` 注册 INTRO（Home）、CAPTURE（Booth）、DEVELOP、RESULT，通过 AppState 在浏览器内切换，没有独立的 Develop/Result HTML 或 URL 路由。刷新会回到 Home，内存中的照片不会持久化，这是现有行为。

`node scripts/build.mjs` 将网页运行必需文件复制到 `dist`，不打包、不改写交互代码：

- `/` 和 `/booth.html`：原照相亭网站。
- `/prototype.html`：原互动原型。
- `src`、`assets`、`models`、`vendor/mediapipe`、`vendor/qrcode`：保持既有路径。
- 不发布服务端代码、内部文档、测试截图、备用 MediaPipe 或本地配置。

字体使用已有 CSS 系统字体栈；未发现远程字体或音频文件依赖。PNG、MP4、模型与 WASM 同源加载。识别模型无需外网 CDN，也无本地绝对文件路径依赖。localhost 字样主要在说明、测试和错误提示中，不限制 HTTPS 摄像头调用。

## 本地开发与生产预览

原开发方式保持不变：`python3 server.py`，打开 `http://localhost:5173/booth.html`。

新增 npm 脚本（需自行安装 Node.js/npm；无第三方构建依赖）：

```sh
npm run dev
npm run build
npm run preview
```

没有 npm 时也可以直接运行：

```sh
node scripts/build.mjs
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

预览照相亭首页：`http://localhost:4173/`。

## GitHub + Vercel

项目仓库见 [sevenyilin777-hash/mood-booth](https://github.com/sevenyilin777-hash/mood-booth)。

Vercel Dashboard → Add New / Project → 导入上述 GitHub 仓库：

| 项目 | 配置 |
| --- | --- |
| Framework Preset | Other |
| Root Directory | 仓库根目录 |
| Build Command | `node scripts/build.mjs` |
| Output Directory | `dist` |
| Node.js | 22 或更新的受支持版本 |
| Environment Variables | 前端无须密钥 |

`vercel.json` 已提供构建与输出设置、WASM MIME 和同源摄像头权限策略。不要添加全路径 SPA 重写，避免缺失的模型文件错误地返回 HTML。

部署后以 Dashboard 的实际 Production URL 为准，确认未要求访问者登录；使用 HTTPS 访问和授权摄像头。Git 集成完成后，对生产分支的 push 会触发生产部署；其他分支可用于预览。保持域名稳定，以便既有分享链接持续有效。

## 二维码取片服务

前端保存 PNG 功能无需后端。正式站的二维码通过 `netlify/edge-functions/photo-pickup.js` 同域取片，本地开发则使用单独部署的取片服务。更换正式部署域名时，请同步检查 `src/booth/ui/result-qr.js` 中选择取片服务的域名，以及对应服务允许的确切来源。

取片服务使用自己的既有部署流程，不能作为 Vercel 前端构建输出上传。每次启用新自定义域名后也需同步允许列表。

## 验证与限制（2026-11-28）

- 生产构建成功，输出首页与源 `booth.html` 字节相同；应用 JS/CSS 未改动。
- 桌面 1280×900、手机视口 375×812 的既有 `tests/capture-sync.cjs` 均通过，未发生页面 JS 异常。
- 测试使用 Chrome 模拟摄像头：四种情绪特效绘制、滤镜切换、即时快门、四张照片保存稳定性、DELETE 后重拍、进入 DEVELOP、1040×4104 合成和裁切检查通过。
- 模拟特效绘制不等于真人手势识别验收；手机视口不等于真实手机测试。公网 HTTPS 权限、真实手势、Safari/iOS、Android 下载行为及各网络下模型加载仍需部署后真机检查。
- `tests/result-qr.cjs` 通过：合成测试成片上传至既有公网取片服务、二维码解码、手机尺寸取片页、下载 PNG 字节一致性、原保存照片按钮、页面往返和断网回退均正常；测试上传已撤销。本项从 localhost 生产预览发起，不代表新的 Vercel origin 已获授权。
- 生产预览 WASM 请求返回 200 和 `application/wasm`。
- 原 Vercel 流程由上方的 Netlify 手动部署替代。
- 首次加载包含本地模型及 WASM，较慢网络与低性能手机的加载时间和识别帧率需实际测量；本次不修改既有性能或视觉参数。
- 部署尚未完成时不得把预估的 vercel.app 域名当作可访问网站。

## 正式公网验证（2026-11-28）

- 未登录 HTTPS 首页 200，camera=(self) 策略正常。
- Chrome 完整初始化人脸、手部、姿态、人物分割模型和本地 WASM，MODELS READY，无页面 JS 异常。
- 正式域名上桌面 1280×900、手机视口 375×812 使用模拟摄像头，四情绪绘制、滤镜、快门、DELETE 重拍、四格裁切与合成、完整 Develop 动画、Result 和 PNG 下载通过。
- 真实手机、Safari 与真人手势尚未验收；模拟摄像头不代表识别准确率测试。
- 正式 Netlify origin 下二维码端到端测试通过：二维码解码、取片页、下载字节一致、桌面/手机视口、再次进入、断网回退；测试上传已撤销。
