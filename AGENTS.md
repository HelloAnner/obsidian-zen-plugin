# AGENTS.md — Zen (obsidian-zen-plugin)

高度定制的 Obsidian 个人插件仓库。目标仓库（vault）：`../notes/soul`。

## Git 约定

- 默认只在 `main` 分支修改、提交，并推送到 `origin/main`；不要主动创建功能分支。
- 如已有功能分支上的改动，完成后必须合并到 `main`，不能只推送功能分支就结束。
- 用户明确要求独立分支或 worktree 时除外，完成后仍按用户要求合并回 `main`。

## 工作流（重要）

**每次修改插件功能、样式或修复问题后，都必须主动完成部署，无需用户再次提醒或确认。仅修改文档时也按本项目约定执行一次部署检查。**

结束任务前必须执行：

```bash
npm run deploy
```

该命令会：
1. 用 esbuild 构建 `src/main.ts` → `main.js`
2. 将 `main.js` / `manifest.json` / `styles.css` 复制到 `../notes/soul/.obsidian/plugins/obsidian-zen-plugin/`
3. 插件内置热重载（监听自身 main.js 变化后 disable/enable），**改动自动生效，无需重启 Obsidian**

固定流程：修改 → `npm run deploy` → 等待热重载 → 验证实际生效 → 提交并推送 `main`。

- 不得仅完成源码修改、构建或 push 就结束；必须部署到目标 vault。
- 部署后确认目标文件与源码/构建产物一致；涉及界面时，在实际 Obsidian 中验证，不能只以命令退出码判断生效。
- 热重载有延迟，验证时须等其完成；若自动重载未生效，主动检查并重新加载插件。
- 部署或验证失败时继续排查；如确实受阻，明确说明失败原因与未完成步骤，不得声称已生效。
- 最终回复说明部署及验证结果，并告知 `main` 的提交和推送状态。

## 结构

- `src/main.ts` — 插件入口（Plugin 子类）：界面定制 + 热重载 + 挂载各 feature
- `src/file-reveal/` — 当前笔记行完整可见时保留左侧文件树滚动位置；否则使用原生虚拟树展开祖先目录，按最近边缘滚动到可见，不强制居中、不抢编辑器焦点。
- `src/file-tree-navigation/` — 按左侧文件树的原生顺序和展开状态导航，不记录阅读历史。
- `src/publish/` — 发布功能模块（移植自 obsidian-publish-everywhere，已改名 ZenPublishFeature）
  - `publish-feature.ts` — 模块入口，通过 shim（app/addCommand/loadData…）挂在 ZenPlugin 上
  - `settings.ts` — 设置页（ZenPublishSettingTab）
  - `confluence/ feishu/ notion/ github/ xiaohongshu/ shared/` — 各平台发布实现
- `styles.css` — 界面定制样式（通过 body class 开关）
- `scripts/install.mjs` — 安装到 vault 并自动启用
- `manifest.json` — 插件清单

## 配置

- 发布功能配置存储在 vault 的 `plugins/obsidian-zen-plugin/data.json` 的 **`publish` 键下**（与 Zen 自身配置隔离）
- 已从旧插件迁移（KMS/飞书/Notion 等），data.json 含密钥，严禁提交

## 约定

- 每个界面定制功能用独立的 body class（如 `zen-hide-left-ribbon`）+ styles.css 规则实现，便于后续做设置开关
- 大功能按 `src/<feature>/` 独立目录组织，入口只负责挂载
- `main.js` 为构建产物，不提交；本地通过 deploy 生成

## 文件树导航约定

- `Option + ↑ / ↓` 实时读取左侧文件树，跨展开目录按顺序循环，只切换 Markdown，跳过折叠目录、过滤项和附件。
- `Cmd + W` 切到下一篇；若无其他可见笔记，关闭当前页，不删除文件。不创建最近阅读列表，不缓存每篇笔记的位置。
- `Cmd + Shift + C` 复制当前笔记的系统绝对路径。
- 快捷输入：`Ctrl + Enter` 在空行插入 `- [ ] `，非空行复用原生待办切换；`Option + Shift + C` 在光标处插入本地时间 `YYYY-MM-DD HH:mm:ss`。

## 功能清单

- [x] 隐藏左侧 Ribbon（顶部动作图标列 + 左下角 vault/帮助/设置栏 `.workspace-sidedock-vault-profile`）：`zen-hide-left-ribbon`
- [x] 隐藏右下角状态栏 `.status-bar`：`zen-hide-status-bar`
- [x] 发布功能（移植自 obsidian-publish-everywhere）：KMS/Confluence、飞书、Notion、GitHub、小红书，命令 `发布到KMS/飞书/Notion/GitHub/小红书`、`🚀 一键发布到所有平台`
- [x] 正文宽度放宽到视口 2/3：`zen-wide-content`
- [x] 日记（src/diary/）：快捷键 Option+Shift+D 新建/打开今日日记，路径 `个人/日记与回忆/日记/YYYY/YYYY-MM/YYYY-MM-DD 周三 日记.md`（中文星期），自动建年/月文件夹，空白无模板

## 右侧终端（macOS）

- 右侧原生终端页签或命令「打开侧栏终端」进入。首次显示时，以当前笔记库根目录（`soul`）启动真实交互式登录 shell。保留一个终端页签，按 Markdown 文件对象隔离会话；打开笔记时仅在终端页签可见时创建或恢复会话，不抢正文焦点；点击终端或按 `⌘⇧J` 也会创建或恢复并聚焦。定时清理与尺寸变化不创建会话。新 shell 的 `ZEN_NOTE_PATH` 标识启动时笔记的绝对路径。后台输出不延长寿命，18 小时无交互回收；删除笔记也会回收。插件卸载、热重载或退出 Obsidian 会终止会话。
- `src/terminal/` 使用 xterm.js、原生 DOM 文本渲染（字号与侧栏一致，字体保留 Ghostty 等宽配置）和 macOS `/usr/bin/python3` 的 PTY 桥 `scripts/zen-pty.py`。部署时先复制桥，再复制触发热重载的 main.js。配色跟随 Obsidian 当前主题；Ghostty 仅提供等宽字体、光标样式和 Option 键偏好，不执行配置命令；`@` 文件搜索由运行中的 CLI 提供。
