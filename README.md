# MuseScore-Jianpu-Translator

将 MuseScore 乐谱（`.mscz` / `.mscx`）在线转换为**简谱**的网页工具。

简谱的解析与渲染采用 [Sparks NMN](https://github.com/yezhiyi9670/sparks-notation-1) 内核（Apache-2.0）。转换结果以 Sparks NMN 文本表示，可在页面中手动微调后重新渲染，实现「自动转换 + 人工修正」的工作流。

## 功能

- 浏览器端完成全部转换与渲染，**无需上传文件、无后端**
- 支持 `.mscz`（zip 包，JSZip 解包）、`.mscx`、`.zip`，支持拖拽导入
- 自动生成：调号/拍号/拍速、标题作者、旋律线、符杠分组、三连音、延音线、多谱表多声部
- 左侧 NMN 代码可编辑，「渲染简谱」即时重渲染；可下载 `.nmn.txt` 源文件
- 内置示例乐谱一键载入

## 快速开始

```bash
npm install
npm run dev      # 开发模式，默认 http://localhost:8528
npm run build    # 构建到 dist/（纯静态，可直接部署）
npm run preview  # 预览构建结果
```

页面操作：选择或拖入乐谱文件（或点击示例按钮）→ 自动转换并渲染 → 需要时编辑左侧 NMN 代码后重新渲染。

首次渲染需加载简谱字体（约 28MB，来自 `public/core-resources/font/`），本地环境瞬间完成。

## 项目结构

```
index.html       页面骨架
src/
  main.ts        页面逻辑：文件读取、字体加载、调用内核渲染
  mscz.ts        .mscz/.mscx 文件读取（JSZip 解包）
  convert.ts     MuseScore XML → Sparks NMN 转换器（核心，纯函数无 DOM 依赖）
  style.css      样式
vendor/
  core/          Sparks NMN 内核源码（上游仓库副本，未编译，由 Vite 直接编译）
  util/          内核依赖的工具库源码
public/
  core-resources/font/          简谱渲染所需字体（上游 static-resources）
  examples/测试谱.mscx           示例：F 大调练习（含三连音、十六分、连线）
  examples/Czerny-Der-feste-Anschlag.mscx   示例：Czerny 钢琴练习曲（双谱表、多声部）
docs/
  musescore-plugin-feasibility.md   做成 MuseScore 插件的可行性评估
.devtest/        Node 端转换/校验脚本（jsdom + NMN 内核解析 + 逐小节拍数核算）
```

> `vendor/` 与字体为上游仓库（Apache-2.0）源码副本，上游更新后可重新复制覆盖。

## 转换规则

| MuseScore | Sparks NMN |
| - | - |
| `KeySig concertKey`（升降号数，五度圈） | `P: 1=F …`（每个升号 +7 半音求主音） |
| `TimeSig` | `4/4` 拍号 |
| `Tempo`（兼容 4.4+ 新格式：每秒四分音符数） | `qpm=…` |
| metaTag 标题/副标题/作曲/作词/编曲 | `Dt:` `Ds:` `Da[…]:` |
| 音高（相对调主音） | `1`–`7`，升降音加 `#`/`b`/`=` 前缀 |
| 八度 | 主音 Do 锚定在中央 C 所在八度（C4–B4）：高八度带加 `e`，低八度带加 `d`，可叠加 |
| 全/二分/附点等时值 | `1`、`1 -`、`1.`、`1. -.`、`1 - - -` 等 |
| 八分/十六分/三十二分音符 | 括号分组：`(12)`、`((1234))`、`(((……)))`，按时值与拍位对齐分组 |
| 三连音等连音符 | `T(123)`（时值按 actual/normal 比例折算） |
| 延音线（Tie） | 相邻被连音符合并为一个时值 |
| 休止符 | `0` |
| 多谱表（如钢琴大谱表） | 同碎片内多行 `N["曲名 序号"]:` |
| 结尾 | `\|\|\|` 终止线 |

### 转换细节

- **多声部**：一小节内有多声部时，选择事件数最多的声部作为输出线（旋律/节奏骨架），持续和声声部忽略
- **和弦**：简化为最高音（NMN 为单旋律模型，每个音位仅一个音高；同时发声由多声部行表达）
- **多谱表乐器**：每个 Staff 输出一行 `N["曲名 序号"]:`，渲染时上下对齐
- **Ottava（8va 等）**：忽略——mscx 中的 pitch 已是实际音高，简谱以八度点如实记写
- **时值校验**：小节时值与拍号不符时给出警告并自动补休止符

## 已知限制

- 歌词（Lyrics）、力度、演奏技法、反复跳越记号（Volta）等未转换
- 连线（Slur）未映射（NMN 的 `~`/`^` 语义为延音/联合连音线，与五线谱 phrase slur 不同）
- 曲中换拍、换调暂不支持（仅取第一处调号拍号）
- 小调调号按大调首调记谱（以 6 为主音的记法需人工调整）
- 八度锚定采用「Do 位于 C4–B4」约定（简谱对 Do 的八度位置无强制规定），整体移位可手动改 NMN 代码中的 `e`/`d` 后缀
- 无调号的乐谱按 C 调记谱，临时变音记号逐一保留（可读性差时可手动改代码头部调号并相应调整数字）

## 开发与测试

```bash
# Node 端无头测试（.devtest/）：转换 → NMN 内核解析 → 逐小节拍数核算
npx esbuild .devtest/verify.ts --bundle --format=cjs --platform=node --outfile=.devtest/verify.cjs
SCORE=public/examples/测试谱.mscx node -e "…见 .devtest/run-*.cjs"
```

`.devtest/` 下的脚本会：调用 `convert.ts` 生成 NMN → 用 Sparks NMN 内核解析检查语法错误 → 逐小节核算拍数是否等于拍号要求。修改转换逻辑后建议跑一遍。

## 相关文档

- [MuseScore 插件可行性评估](docs/musescore-plugin-feasibility.md)：将本工具做成 MuseScore 插件的方案分析（结论：转换器可做插件，渲染器受 DOM 依赖限制不可行，推荐混合架构）

## 开发方式

本项目采用「鞭程」（Vibe Coding）方式开发：由作者提出想法、提供既有编码与实验素材，基于本地部署的大语言模型（Qwen4 35B A3B）完成代码实现与迭代。

## 示例乐谱版权说明

`public/examples/` 中的两份测试谱（《测试谱》与《Czerny 指法练习》）均由本项目作者亲自打谱录入；两份乐谱均不存在版权问题，可随本项目自由分发。

## 参考与致谢

- [Sparks NMN](https://github.com/yezhiyi9670/sparks-notation-1)（yezhiyi9670）：简谱文本格式与渲染内核，Apache-2.0
- [MuseScore](https://musescore.org)：乐谱文件格式