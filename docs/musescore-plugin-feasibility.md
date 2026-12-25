# 评估：将本工具做成 MuseScore 插件的可行性

> 状态：仅评估，未实施（2026-12）
> 参考：[MuseScore Handbook - Plugins](https://handbook.musescore.org/en_gb/customization/plugins)、[Plugins for 4.x](https://musescore.org/en/node/337468)、MuseScore 源码 `src/engraving/api/v1/qmlpluginapi.h`

## 结论（TL;DR）

| 部分 | 可行性 | 说明 |
| - | - | - |
| 转换器（乐谱 → Sparks NMN 文本） | ✅ 高度可行，且比现方案更简单 | 插件 API 直接提供结构化乐谱数据，无需解压/解析 XML |
| 简谱渲染（NMN → 视觉简谱） | ❌ 不可行 | Sparks NMN 内核深度依赖浏览器 DOM，插件运行环境没有 DOM |
| 推荐架构 | 混合式 | 插件负责转换 + 导出 NMN + 拉起外部浏览器查看器（即本仓库的网页） |

## 1. MuseScore 4 插件运行环境

- 插件是 `.qml` 文件（根元素 `MuseScore { }`），可附带 `.js`、图片、翻译；`pluginType: "dialog"` 支持自定义 QML 界面、`FileDialog`/`MessageDialog` 等
- JS 运行在 **Qt QJSEngine** 中：**没有** `window`、`document`、CSS、`FontFace`、`getBoundingClientRect` 等浏览器 API
- 乐谱数据通过 `MuseScore` 全局对象访问：`curScore`、`score.walkMeasure()`、`measure.voice(i)`、`chord.notes[i].pitch/.tpc`、`chord.rest`、时值/附点/连音（tuplet）、KeySig/TimeSig/Tempo 元素等
- 文件与进程：`MuseScore.writeScore()` 可导出文件；`MuseScore.newQProcess()`（`MsProcess`，QProcess 封装）**可以启动外部进程**（例如 `open <url>` 打开浏览器）
- 分发：放入 `~/Documents/MuseScore4/Plugins/`，或打包 release；无官方商店审核流程（musescore.org/plugins 社区分发）

## 2. 为什么渲染器进不去插件

Sparks NMN 内核（vendor/core）的渲染管线：

- `Renderer.render()` → `DomPaint`：全部排版基于真实 DOM 元素的创建与测量
- `FontLoader`/`FontLoaderProxy`：使用 `FontFace` + `document.fonts`（Web Font Loading API）
- `Equifield`：基于 DOM/CSS 的等宽栏布局

这些在 QJSEngine 中全部不可用。可行替代都代价过高：

- 移植渲染器到 QML Canvas：等于重写整个内核排版层（数万行、含精确的字体度量与折行算法），不现实
- 插件内嵌 WebView：MuseScore 的 QML 引擎未向插件暴露 QtWebEngine 模块，不可用
- NMN 上游无 Canvas/SVG 后端（官方 README 明确"核心基于 Web 技术"）

## 3. 推荐架构：转换插件 + 网页查看器

```
MuseScore（插件）                      浏览器（本仓库网页）
┌─────────────────────┐   NMN 文本    ┌──────────────────────┐
│ 遍历 curScore API   │ ──────────── → │ Sparks NMN 渲染简谱    │
│ 生成 Sparks NMN     │  写文件/剪贴板  │ （已有完整实现）        │
│ 导出 + open <url>   │               └──────────────────────┘
└─────────────────────┘
```

插件侧工作：

1. QML 对话框（选项：声部取舍、八度锚定、是否直接打开浏览器）
2. 转换器移植：把 `src/convert.ts` 的"XML 遍历"换成"API 遍历"，音高→简谱 token、符杠分组、三连音、多声部选择等逻辑可原样保留（纯字符串处理，无 DOM 依赖，可直接复用）
3. 输出：
   - `MuseScore.writeScore` 不适用（仅支持乐谱格式）→ 用 FileIO/进程写 `.nmn.txt`，或复制到剪贴板
   - `newQProcess()` 启动 `open <viewer-url>`（macOS）/ `xdg-open`（Linux）/ `start`（Windows），URL 指向本地查看器并携带 NMN 文件路径

查看器侧工作（少量）：

- 本仓库网页已支持拖入/选择文件；可加一个 `?score=<file url>` 或剪贴板读取入口，实现"一键从 MuseScore 弹出简谱"

## 4. 转换器移植到插件 API 的要点

相比解析 `.mscz`，API 遍历反而更干净：

| 现方案（mscx XML） | 插件 API |
| - | - |
| JSZip 解压 + DOMParser | 直接 `curScore`，无解压 |
| `concertKey` 五度圈换算 | KeySig 元素直接可读（仍需换算为首调） |
| durationType 表 + Division 换算 | `chord.duration.type` + `score.durationType`，tuplet 比例直接可得（`chord.tupletNotes` 等） |
| Accidental subtype 字符串 | `note.accidental` 枚举 |
| Tie/Slur Spanner 的 next/prev 位置分析 | `chord.ties` / `chord.slurs` 结构化数据 |
| 8va 忽略 | Ottava 同样可忽略（API pitch 亦为实际音高） |

风险点：

- MuseScore 3.x 与 4.x 插件 API 差异大（4.x 才有 QML dialog 插件），需限定 4.x
- API 在不同 4.x 小版本间有变动（如 tempo 的新存储格式），需要版本探测
- `readScore`/`writeScore` 在部分 4.x 版本曾有回归（官方移植指南提及），文件导出路径需实测；剪贴板/进程方案可作为兜底
- 插件无法单元测试渲染效果，调试依赖 MuseScore 内的 `console.log` + 外部查看器对照

## 5. 工作量估计

| 项 | 估计 |
| - | - |
| 插件骨架 + QML 对话框 | 0.5 天 |
| convert.ts 适配 API 数据源（抽出纯转换层） | 1–2 天 |
| 文件导出 + 拉起浏览器查看器 | 0.5 天 |
| 查看器增加 URL/剪贴板入口 | 0.5 天 |
| 跨平台实测（macOS/Windows/Linux）与版本兼容 | 1 天 |
| **合计** | **约 3.5–4.5 天** |

前置重构（无论是否做插件都值得）：把 `src/convert.ts` 拆成「数据提取（mscx/API 相关）」与「NMN 生成（纯函数）」两层，让转换核心与数据来源解耦。

## 6. 备选方案对比

| 方案 | 优点 | 缺点 |
| - | - | - |
| A. 现状（网页，手动传文件） | 零开发成本，跨平台 | 多一步导出/拖拽 |
| B. 转换插件 + 网页查看器（推荐） | MuseScore 内一键触发；渲染质量不打折 | 需浏览器；跨进程传递文件 |
| C. 纯插件内渲染 | 体验最完整 | 需重写 NMN 排版层，现实上不可行 |
| D. MuseScore 导出 MusicXML → 第三方工具 | 无需开发 | 依赖外部工具链，简谱质量不可控 |