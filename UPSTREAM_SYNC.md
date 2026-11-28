# 上游同步记录（UPSTREAM_SYNC）

本文件记录 `linhlinsiyi217/ai-virtual-phone`（目标仓库，唯一推送目标）每次从 4 个上游来源仓库**只读**同步到的版本，方便后续只比对该 commit 之后新增的 Bug 修复与新功能。

> 同步原则：4 个来源均为只读参考；**任何内容都不会推送回来源仓库**。最终只推送到 `linhlinsiyi217/ai-virtual-phone` 的 `main` 分支，触发 Vercel 自动部署。
> 硬约束：**完整保留本仓库原有的聊天界面美化样式**；合入后必须 `npm install` / `npm run build` / `npx tsc --noEmit` 全部 0 报错通过。

---

## 本次同步

- **同步时间**：2026-11-28 03:01 (CST / UTC+8)
- **同步前目标仓库 main**：`e164a86d1405ab18f1904db264f77fb95f673fc7`（2026-11-26）
- **本次归档来源**：4 个仓库的最新 `main` 分支 tarball 重新下载（弃用旧缓存），逐文件比对
- **部署方式**：已绑定 Vercel 自动部署，推送到 main 即可

### 各来源同步到的最新 commit

| # | 来源仓库 | 分支 | 最新 commit ID | 提交日期 (UTC) | 主要近期方向 |
|---|----------|------|----------------|----------------|--------------|
| 1 | `jianchu-in/momo.float.phone` | main | `a7fe5c3e947e65425391036cbb0a6b31b8aa0515` | 2026-11-04T22:48:16Z | 在场访谈/记忆选择、剧情美化、收藏独立备份、联系人名片 |
| 2 | `doremy1203/doremy.float.phone` | main | `27ad342c18d93c67692549e588bc417fafbb139a` | 2026-11-27T12:49:33Z | 签到提醒去重、无障碍/保活修复、钱包/截图设置、性能诊断 |
| 3 | `Yyk-Y2k/ai-virtual-phone-Y2Kversion` | main | `c49730e12c60be7c3db916d96b2f8c4a82c86996` | 2026-10-24T13:33:17Z | 1.2.0 聊天/语音/一起听、截图/音乐分享原版、图库 photo-album |
| 4 | `jinyixuan9-tech/Tutumaver-float-phone` | main | `9e03b463895c389ec8fe2d6648c314396c23cfdd` | 2026-11-27T11:07:31Z | 钱包结算、离线回复版本、阅读翻页、反查手机统一顶栏几何、悬浮面板样式 |

> 下次同步只需比对上表各 commit 之后的新提交（`git log <commit>..main` 或 GitHub compare），无需全量重比。

---

## 本次合入内容

### 1. CSS 缺失样式补齐（纯增补，新增 `styles/upstream-additions.css`）

从 4 个来源的 `app/globals.css` 与 `styles/` 中，提取"**本地组件引用、来源有完整定义、但本地 CSS 未定义**"的选择器规则，生成纯增补文件，并在 `app/globals.css` 末尾追加 `@import`。

- 覆盖 **429 个缺失类 / 996 条规则 / 15 个 @keyframes**（约 150 KB）
- 重点覆盖：
  - **提示音设置**：`chat-sound-*`（音频文件选择、URL 输入、开关行对齐、`subtoggle` 等）9/9 类
  - **收藏应用**：`favorites-*`（卡片、详情、标签、筛选、导入导出、空态）8/8 类
  - **图库应用**：`photo-album-*`（含 `.photo-album-header` 顶栏安全区 `padding: var(--phone-titlebar-safe-top) …`）6/6 类
  - **拾页/备忘录**：`memory-repair-*`（弹窗、遮罩、结果、操作区）
  - **钱包**：`wallet-page-root` / `wallet-card-stack` 等
  - **联系人名片**：`contact-profile-*` 大部分
  - 剧情设置/分页 `story-*`、一起听 `listening-*`、画图 `drawing-*`、X 社交 `feed-*` 中可独立增补的部分
- **零覆盖保证**：所有被纳入规则的选择器，其类名**全部**属于"本地未定义"集合；经校验，增补文件 **0 条规则混入本地已有类**，因此不会与聊天室美化 CSS（含 `styles/chat.css`、`forwarded-chat.module.css`）发生任何层叠覆盖。

### 2. 顶栏安全区（要点二）统一兜底

- 核实结论：本地已有完整安全区体系——通用 `.page-header` 内含 `.page-header-safe-area`（高度 = `--page-header-safe-top`）；反查手机系列 `cp-*` 顶栏的 `UNIFIED CHECKPHONE APPBAR GEOMETRY` 段（用 `--cp-appbar-safe-top`）与 Tutumaver 最新版**逐字节一致**；照片墙用内联 `paddingTop`；图库头部已由本次 CSS 增补补齐。
- 在 `upstream-additions.css` 追加一段 `:where()` **零优先级**兜底：仅对"应用打开时 `.phone-app-pane` 内、自身完全无 `padding-top` 规则、且非 appbar/topbar/titlebar/safe/page-header/photo-album-header"的自定义 `<header>` 注入 `--page-header-safe-top` 偏移，确保返回键/右上角按钮不被 `19:30` 状态栏与灵动岛遮挡；任何已有安全区规则均可覆盖它，绝不双重偏移、绝不改美化。

### 3. 桌面图标与小组件重叠（要点三）修复

- 定位根因：`components/desktop-shell.tsx` 的 `computeIconPositions(pageIcons, _pageWidgets)` 原先**忽略**了 `pageWidgets` 参数，渲染层直接按存储坐标返回图标位置，未做 widget 占位避让（4 个来源版本均如此）。
- 修复：让该函数真正使用 `pageWidgets`，复用同文件既有的 `buildWidgetOccupancy` + `findNearestFreeCell`，在渲染层把落在"天气/日历小组件等占位格"或重复格上的图标**就近顺延到本页空白格**；本页无空位时保留原坐标，交由数据层 `placeIconOnAvailablePage` 顺延到下一页。纯渲染层修正，不改布局数据结构、不动聊天美化。

### 4. 验证

- `npm install` / `npm run build` / `npx tsc --noEmit` 三者退出码均为 0（详见本仓库构建日志与发布说明）。
- CSS 经 PostCSS 解析校验通过（大括号/圆括号平衡，`POSTCSS_OK`）。

---

## 未合入的部分与原因（重要）

4 个来源是从同一上游各自独立演化的完整分叉：相对本仓库，本地缺失的文件数分别为 momo 12 / doremy 176 / y2k 134 / Tutumaver 382，另有 108~631 个同名文件内容不同。在"**完整保留聊天美化 + 三条验证 0 报错**"的硬约束下，以下内容**未做全量合入**，仅保留为后续逐项比对的候选：

1. **绑定在聊天美化选择器上的分叉样式**：如 `.apple-social-page .feed-*`、`.chat-main-content … .page-title`、`:root .chat-msg-wrapper .chat-*` 等，来自各 fork 的 `chat.css` / `chat-social-apple.css`。它们与朋友圈/聊天室美化样式强耦合，强行补入会产生层叠覆盖，按硬约束排除。
2. **带资源依赖或强耦合的分叉新功能**：如 Tutumaver 的"内置默认提示音"（依赖 `public/sounds/default/*.mp3` 音频与 `call-visual-settings`/`phone-lock-settings` 等一串独有组件）、`weverse-engine` / `wallet-life-generation` / `reverse-phone-prompt` 等 fork 独有应用的配套 lib，本地无对应应用，引入即成死代码或破坏类型检查。
3. **提示词**：核心提示词文件（`brief-persona.ts`、`npc-generator.ts`、`chat-plugin-docs.ts`、`mascot-prompts.ts` 等）经比对与 momo/doremy/Tutumaver **逐字节一致**；y2k 版本为其自身分叉文案，非新增。Tutumaver 的 `*-prompt-settings.ts` 均为其独有应用配套，未引入。
4. **分叉间的小文件差异**：多为本地上一轮合并已补的增强字段（`destination`、`cssSized`、时间戳函数等）或 CRLF/默认值差异，按来源覆盖反而会删功能、引入类型错误。

> 如需合入上述任一项，建议单独指定来源 + 具体功能，逐项做依赖闭包与类型验证后再合入，避免整体覆盖。

---

## 许可提示

目标仓库为 AGPL-3.0-only，README 声明仅限自用或亲友使用、代码与灵感不得挪用于同类项目；本文件涉及的 4 个来源亦各有其许可声明，二次分发前请确认许可兼容性。
