# 余光 · Yuguang

[English](README.en.md) · [快速开始](#快速开始) · [支持平台](#支持平台) · [开发路线图](#开发路线图) · [更新记录](CHANGELOG.md)

![余光：在 Mac 菜单栏查看 AI 额度（示意数据）](docs/images/banner.png)

[![Yuguang CI](https://github.com/dliang001/AIQuotaMenu/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dliang001/AIQuotaMenu/actions/workflows/ci.yml) [![macOS 14+](https://img.shields.io/badge/macOS-14%2B-0B4F4A)](https://support.apple.com/109033) [![GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-0B7064)](LICENSE) [![GitHub Stars](https://img.shields.io/github/stars/dliang001/AIQuotaMenu?style=flat&color=D9A02B)](https://github.com/dliang001/AIQuotaMenu/stargazers)

**在 Mac 菜单栏查看 AI 还剩多少额度、何时重置，以及哪些赠金即将到期。** 订阅限额、API 赠金和会员权益分开显示，同一份共享额度不会重复累加。

> **2.0 Beta 2 · 源码版**　尚无经过 Apple 公证的官方安装包。首次启动默认不查询任何来源；你可以只开启一个服务，手动刷新。无需注册余光账号，需使用自己的服务商账号。

## 快速开始

准备 **macOS 14+、Xcode Command Line Tools、Node.js 22+**。在终端用 `xcode-select -p` 和 `node -v` 检查环境。无需 `npm install`。如需网页功能，请将 Google Chrome 安装在 `/Applications`。

```sh
git clone https://github.com/dliang001/AIQuotaMenu.git
cd AIQuotaMenu
node --test test.mjs && ./privacy-check.sh && ./build.sh && open build/AIQuotaMenu.app
```

成功后，点击屏幕顶部菜单栏的仪表图标，**不会出现独立的 Dock 主窗口**。想长期保留应用，可先退出余光，再运行 `./build.sh --install` 安装到 `~/Applications`。若检测到同名但标识符不同的应用，脚本会停止，不会覆盖。不要关闭 Gatekeeper。

### 第一次查看额度

例如只看 Codex：先在自己的 Mac 上登录官方 Codex CLI，在「隐私与来源」只勾选 Codex 并确认，按 **⌘R**，再打开 **Agent** 查看。无需登录 Chrome。

**切换语言**：在首次授权页或菜单栏仪表图标 → 齿轮里选择「简体中文」或「English」。立即生效，重启保留。未选择时，系统首选语言为中文则显示简体中文，其他语言显示英文。切换不改变账号、授权和刷新模式，不翻译昵称、第三方网页或未识别的原始消息。

1. 启动后点菜单栏的仪表图标。在「隐私与来源」勾选需要的项目，再点「允许所选来源」。新装及 1.x 升级均不默认查询。未授权可直接退出。
2. 在「来源」添加 Google 或 OpenAI 独立账号，在专用 Chrome 窗口自行登录。自动模式下，连接就绪或检测到登录返回后会核对所选账号；手动模式点「核对」。默认不接管现有 Chrome。
3. 按 ⌘R 刷新获准的额度，或在隐私页勾选「自动同步所选额度」。签到独立于额度同步：总览只提示，只有点「领取 → 签到与活动」里的单项按钮才会启动相应客户端。
4. 齿轮 →「隐私与来源」可更改授权及同步模式。取消所有勾选后点「撤销全部授权」，或在底部二次确认「清除本地账号与设置」。不继承 v1 的授权。

## 界面预览

下图用模拟数据在原生面板中渲染。同一行读的是**剩余量**，不是已用量。例如 8% 表示接近用尽；灰色旧读数不代表零。点击图片可放大。

| 简体中文 | English |
|:--:|:--:|
| ![余光：Codex、Grok 与 Antigravity 的剩余额度示例](docs/images/agent-zh.png) | ![Yuguang showing sample remaining limits and reset times](docs/images/agent-en.png) |

## 支持平台

| 来源 | 可查看或操作 | 接入与边界 |
|---|---|---|
| ChatGPT、Gemini 网页 | 方案、页面提供的额度与重置提示 | 独立 Chrome 登录；不推算未公开的生图或视频次数 |
| Codex、Antigravity、Grok CLI | 各自用量窗口、重置时间；Codex 赠送的重置券 | 安装并登录相应 CLI；重置券不是 API 余额 |
| Claude Code | 登录状态 | 不提供剩余额度 |
| OpenAI API | 账单中的有效赠金、余额和到期日 | 单独授权账单页；订阅权益不代表已入账 |
| Gemini API | Google Cloud 开发者月赠与 AI Studio 可用抵扣 | 两个视角可能共享余额，不相加 |
| Google 会员权益 | Google One、开发者计划和 AI Studio 的权益与入口 | 去官网核实资格；打开链接不等于已领取 |
| DeepSeek、Kimi Code | 官方返回的余额或用量 | 逐项授权使用本机已有凭据，见[隐私说明](PRIVACY.md) |
| Claude、Grok、Kimi、WorkBuddy、MiniMax 网页 | 已登录网页可见的信息 | 高级选项：现有 Chrome 本机调试连接，仅限可信专用资料 |
| WorkBuddy、MiniMax Code、ZCode | 前两者提供当日签到提示和一键签到；ZCode 可单项检查活动 | 实验功能；不会定时启动客户端。已在运行的客户端不会被接管 |

**没有数字？** 先确认对应来源已获授权、账号和账单组织正确，再到官网检查是否需要验证。不同地区、套餐和页面版本可能返回不同信息。未登录、未读到和余额为零是三种不同状态。

## 开发路线图

以下是计划方向，不是已发布功能或交付日期。

- **安装**：完成 Developer ID 签名、公证和不同 Mac 架构的安装验证，再提供官方下载。
- **多账号**：补充多个 Google 结算账号、跨资料切换和旧读数隔离的回归测试。
- **活动**：逐项验证签到前后回执，区分已领取、资格不足和状态未知。

## 参与社区

[讨论需求](https://github.com/dliang001/AIQuotaMenu/discussions) · [报告故障](https://github.com/dliang001/AIQuotaMenu/issues/new/choose) · [贡献指南](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [私下报告漏洞](https://github.com/dliang001/AIQuotaMenu/security/advisories/new)

欢迎 Fork 后提交 PR。请只用虚构数据复现问题，不要贴真实截图、账单、会话或密钥。外部工作流须经批准，合并前需通过敏感信息扫描和 macOS 构建测试。详见[安全说明](SECURITY.md)。

**[GPL-3.0-only](LICENSE)**：允许商业使用。分发受 GPL 约束的二进制时，须按第 6 条提供相应源代码。第三方组件保留各自许可。

## 进阶说明

<details>
<summary>隐私、额度分色、刷新策略、账号选择与各平台读取规则</summary>

## 数据与隐私

- 示例图片及测试使用合成数据。克隆不会获得任何服务的登录状态。测试不需要真实账号。
- 现有 Chrome 通过本机回环调试会话读取，手动添加的账号则使用独立管道。仅在信任的电脑和专用浏览器资料中启用，切勿公开调试端口、转发至其他设备或共享会话。可在隐私页分别关闭网页来源。
- CLI 部分按需调用本机已安装和登录的客户端。部分余额适配器会在运行时读取本机对应服务的凭据，向该服务的官方域名请求用量。配置文件不得放在仓库内。
- 启动、唤醒、打开菜单、切换分栏和自动同步都不触发桌面签到。涉及付费、绑定、条款或资格确认的权益需在官网处理。
- 不要提交账号、日志、截图、浏览器数据、真实账单、构建产物或运行输出。验收模式可生成含个人信息的本地文件，请勿分享。`.gitignore` 默认仅允许已列出的源码文件，新增文件前请单独审查。

## 界面 · 余光 / 剩余额度分色

- 按展示的剩余百分比分四档：青绿 80–100%、蓝色 50–79%、琥珀 20–49%、红色低于 20%。数字与进度条同色；紧张和耗尽分别加警示标志，悬停或用旁白可读状态。明暗模式各自配色。
- 不同服务的百分比条等宽，不因缺少重置时间而伸长。赠金只对账单提供的剩余比例分色。快照及旧读数降为灰色；过期待核实不显示为零。已用明细、次数、点数和无总额的账户余额不套用比例。
- 每项额度旁标注重置日或到期日。确切时间显示为本机日期和时间，纯日期保留网页给出的时区；倒计时按读取时刻换算并标为「预计重置」。只给时间就注明日期未知，未提供时明确标注，不用续费日、其他额度或默认周期补齐。

## 使用 · 刷新模式和独立账号

- 顶部「自动 / 手动」会记住选择，也可在隐私页修改。手动模式不因启动、唤醒、打开菜单或切换分栏而查询；已发出的请求可能继续完成。点 ↻ 或按 ⌘R 查未暂停的额度，点「核对」查一组。更改来源时可以保留自动同步，撤销全部额度来源会关闭自动同步。
- **顶部双人图标 → 来源 → Gemini / Google 或 ChatGPT / OpenAI → ＋ 添加账号**。需要标准安装位置的 Google Chrome。新窗口中自行登录对应官网；自动模式会在检测到登录返回后核对一次，未识别时可点「核对」。每个账号单独添加，可用铅笔设置本机昵称（如「工作」或「个人」，不要填写登录信息）。网页登录不保证 API 账单、开发者权益已登录；需要时点相应的「打开网页」在同一独立窗口核对，完成后再刷新。
- 每组只刷新选中的一个账号，切换时清除旧结果；两组互不影响，CLI 和桌面签到不随之切换。建议每个独立窗口只登录同一身份。选择「现有 Chrome」可回到原有连接；该连接能看到的资料或账号数量不代表整台电脑的登录总数。
- 独立窗口通过本地管道通信，无需打开 9222，不导入原浏览器 Cookie；登录状态由 Chrome 保存在 `~/Library/Application Support/AIQuotaMenu/Accounts/` 下。资料编号、昵称与选择在本机偏好中。请勿共享这些目录或偏好。请勿在独立窗口处理无关工作；点 × 或退出应用会关闭该独立浏览器。下次启动默认不打开浏览器。仅在自动模式并另行允许「后台复用独立登录」时，才用无窗口 Chrome 读取已选的现有资料。主动关闭后，本次运行不再自行启动该账号。读取失败不回退到其他账号。需要删除时，先关闭独立浏览器，点废纸篓并确认；资料移至废纸篓，永久清理需自行清空，不注销官网账号。

## 现有 Chrome 连接和 Google 权益

- 「来源」和「API」可选择 Google、OpenAI 对应的 Chrome 资料。只显示已连接且打开相应官网的资料，资料序号不是账号数量。现有 Chrome 的资料和账号槽选择仅在内存中保留。切换时清除同组旧结果；无法核对时不把其他资料的余额补进来。
- 「领取 → Google 权益」显示当前 Google One 账号菜单可见的登录项数量，不代表所有设备、浏览器或历史账号。打开所需账号的官方页面再刷新，按网站公开的数字账号槽区分；未暴露账号槽、要求重新验证或重定向到默认账号时，不保证能读取其他账号。不要在同一会话切换账号后继续沿用旧窗口，请点「重新核对」。CLI、桌面签到仍使用各自客户端的当前账号，不与浏览器共享选择。
- 开启自动刷新时，每 15 分钟核对权益；进入权益页时，超过 60 秒的有效数据会触发按需更新，暂停或退避中的来源除外。手动「重新核对」只查询获准的 Google 来源。若只授权 Google 权益，不会附带读取 Cloud 账单或 Gemini 网页额度。开发者批次与 Cloud 入账日分别呈现，不按系统月份生成新余额。
- 从会员页实时读取可见的官方权益链接。Google Store 返还和 Play Points 需另查详情页的可用领取按钮；仅列在会员页不表示尚未领取。仅打开官方页面，不自动确认、购买、绑定或入会。只展示公开账号数和选择序号，不显示邮箱片段。请勿发布本地验收目录或账号数据。

## 读取范围

- Codex：本机 `codex app-server --stdio`，只读 `account/read` 与 `account/rateLimits/read`，按返回分钟数识别窗口，每周窗口标为「每周共享」，仅同一账号下与网页方案共用；不同账号或套餐不合并。另列服务端明确赠送的 Codex 限额重置券数量及有效期，不表示每月必然发放。
- Antigravity：`agy usage --json` 的剩余比例和重置时间。
- API 页：赠金按账单实际批次列「剩余 / 获赠」、已用、原始到期日。月赠是发放类型，到期日不是下次发放日，不按自然月补齐。不同有效批次单独展示，不跨币种或产品合并。只读取账单，不领取、绑定、充值、切换组织或消费重置券。
- Gemini API：从 Chrome 中的 Google Cloud 结算账号 → 赠金明细读取 `Google Developer Program…CREDIT_TYPE_MONTHLY`。不计入以往的年度、Gemini 专项和试用赠金，Google One AI 点数也不混入。这是共享开发者赠金，并非都由 Gemini 消耗。并行从 AI Studio Billing 单独读取 eligible GCP credits，不把计费上限、成本、预付余额或年度额度相加。若有多个账号，请在相同 Chrome 中仅打开所需账号的一张「Credits」页，再点 API 页的刷新。
- OpenAI API：[API Platform Credit grants](https://platform.openai.com/settings/organization/billing/credit-grants)。支持 Received / State / Balance / Expires 及 Chrome 机翻的「已接收 / 州 / 平衡 / 过期」。仅显示已识别的赠金行，停用行不推算已用或可用总额。无来源列时不能断言每笔都是 ChatGPT 月赠。优先读取新页；如新页要求验证或登录而已有唯一、可解析的账单页，则标记为「账单快照」，不代表实时余额。遇到验证时暂停这个来源的自动刷新，不影响其他平台。新页不通时，先在已打开的账单页手动刷新确认，再刷新本工具；不替用户重新加载。可通过「查订阅」检查当前 ChatGPT 的权益与组织，不假定网页、API 和 CLI 是同一账号。API 项目密钥、Codex 周限额和重置券不能替代这份账单。两个账单来源可单独授权。
- DeepSeek：从本机已有的 `~/.hermes/.env` 取 `DEEPSEEK_API_KEY`，只向 `https://api.deepseek.com/user/balance` 请求余额。密钥不写入新文件。
- Gemini 与 Claude 网页：Chrome 的短时隐藏用量页。关闭本程序创建的隐藏页，不导航或刷新用户已有标签，不传出 Cookie。网页展示的总额度无法换算成图片/视频次数。Claude 网页用量解析取决于登录和网页结构，未登录时只报状态。
- 在「来源」页单独查看各入口的读取状态和刷新按钮。自动识别仅适用于已支持的产品：按精确名称检查 `/Applications`、`~/Applications` 的 WorkBuddy、Kimi、MiniMax 客户端和已知 CLI 路径，并识别 9222 Chrome 内相关站点标签。发现应用不代表有订阅、已登录或余额可读。找不到这三家的客户端或标签时，不自动向相应网站发请求。网页登录必须在该浏览器资料中完成；若没有 9222，按钮会退回系统浏览器，但登录不一定能被此插件读取。独立账号不开放调试端口，不接管其他 Chrome 用户资料、不复制桌面应用的登录凭据。
- Grok 网页与 Grok CLI 分别核对，同一账号统一计费时两者不能相加。网页使用独立的 Chrome 隐藏页读取 `https://grok.com/dashboard/billing` 的每周套餐用量、对应的重置日与产品明细。订阅续费日、月消费上限重置日不是周额度重置日。Imagine 合计展示生图和视频已用占比，不是图片或视频剩余次数。Grok 账单或 Gemini 用量页若明确给出分别的生图、视频余量则分项展示；没有单列时不推算。匿名状态不等于额度归零；Grok Bot、X 和 Grok 网页不是彼此的余额凭证。
- ChatGPT 网页：用所选 Chrome 的短时隐藏页读取 `https://chatgpt.com/settings/usage`，不是只看聊天页告警。解析「用量」的 Plan limits 与当前方案（支持中、英文页面）、每周剩余百分比和页面给出的重置倒计时；若页面列出 5 小时窗口也单独列出。显示明确的额外网页点数余额。不改用户当前标签页、不发送聊天消息、不点击消费或重置。若用量页要求登录或验证，只报状态不沿用旧数值。
- WorkBuddy：在已登录的 `www.workbuddy.cn/profile/plans-usage` 页面内只读查询套餐积分，按 credits 包求和，不再叠加赠送分组。Kimi 和 MiniMax 国内站：检查各自控制台，只有「已用」「剩余」方向明确的百分比才会展示。网页仅测到登录状态时，不能宣称已读到额度。MiniMax 的 Coding Plan 不是 MiniMax Design 创作余额。
- Claude Code：仅查 `claude auth status`，订阅用量以 Claude 网页为准。Grok CLI：`grok agent stdio` 的 `_x.ai/billing` 查询订阅用量和重置时间，不用 `grok usage` 的会话消耗替代。Kimi Code：只使用有效 CLI 登录态向 `https://api.kimi.com/coding/v1/usages` 读取，过期不自行续期。CLI 登录后是否返回数值取决于服务端和版本。「复制登录命令」仅复制文字，不运行。

不发送推理/生图请求，不充值、不切换站内账号。自动模式下常规来源约 5 分钟、网页约 15 分钟刷新；打开菜单时按需更新超过 90 秒的有效读数。跨越已知截止时间会提前核对一次。暂时错误逐步延长重试间隔，限流至少等待 30 分钟。遇到登录或验证要求只暂停该来源，重启、唤醒和切换面板均不自动重试。全局刷新也跳过已暂停的来源。完成验证后点对应行的「核对」或单项刷新；检测到独立窗口登录返回或 Grok CLI 授权文件更新（仅检查修改时间）也可恢复。余额不存历史；本机仅记录暂停来源及时间、设置和当日签到确认时间。

## 多个 Chrome 资料

- 多个 Chrome 资料可同时连接 9222，但默认新页可能属于最近活动的另一个资料。OpenAI 以唯一的 Platform 账单窗口为参考，Google 优先 Cloud 结算/控制台，其次 AI Studio 与 One；两个同等级账单窗口属于不同资料时不猜测。ChatGPT 网页跟随 Platform 的**浏览器资料**，不把另一窗口的 Plus 与 Pro 混合，也不据此断言站内账号相同。
- 手动「↻」或「重新核对」允许短暂激活对应 Chrome 窗口，在打开任何网址前核对临时页所属资料，之后切回原先的来源窗口；不会切换站内账号。CLI 同样可用 `node quota.mjs --align openaiAPI chatgpt geminiAPI googleBenefits gemini`。自动刷新优先直接定位匹配的浏览器资料并核实隐藏页归属，不切窗口；不匹配时提示分窗核对，资料不匹配不会沿用其他账号的旧数据。重启不保留账单历史。保持每个账号所需的账单窗口打开。
- OpenAI 「API 净余额」直接取 Billing Overview → API credit balance（可为负），不是礼品卡 Wallet balance。单列 Credit grants 明细及 ChatGPT Billing 已关联且 Active 的订阅面额。无法识别任一项不以另一项或 0 替代。

## 领取与权益

- **领取 → Google 权益**：AI Studio、开发者计划、Google One 会员权益与 AI 点数明细按官方页面分别读取。仅在授权相应来源且打开自动模式时启动定时检查；自动模式下，账单约每 15 分钟、权益约每 15 分钟更新，也可点「重新核对」。每月批次名称和 Cloud 的入账日/截止日属于不同字段。开发者卡只显示官网列出的实际批次，不按自然月推断漏发，也不把余额当作可重复领取。未检测到按钮不表示没有资格。AI 备用点数不等于 Flow 可生成次数。未读到会员版本、算力或专属用量时不填营销数字。
- 发现明确可用的月赠按钮时显示「去领取」；有资格条件的活动如 Google Play Points 仅引导看条款。「提醒」需手动开启，按本次进程内的权益标题去重。按钮在已连接的 Chrome 打开官方页面，**不替用户提交、选择结算账号、加入计划、充值、激活、同意条款或兑换**。完成后点「重新核对」，以官方状态及余额为准。关闭网页读取时不检查 Google。
- **领取 → 签到与活动**：只有点击某一项的「检查」「一键签到」或「领取」才可能打开该客户端。WorkBuddy、MiniMax Code 会先查状态，只有明确且唯一的免费签到按钮才会尝试点击；ZCode 活动需先检查再选择是否领取。不接管运行中的客户端。只凭明确回执显示已签到；「今日未签到」表示发现可签入口，「今日签到未确认」表示未查到回执，两者都不会触发重试。确认按本机自然日和客户端记录，不代表同一客户端中切换后的其他账号。旧版自动领取开关不再生效。
- 本地开发者验收（勿分享输出）：`--verify-layout` 本次启动强制手动模式，避免验收时自动查询或签到，不改已保存的刷新偏好。仅在已授权且自动模式开启时才会在启动时读取账单；可用 `open -g ~/Applications/AIQuotaMenu.app --args --verify-grants`（先退出旧实例），不触发桌面签到检查。`node quota.mjs googleBenefits geminiAPI openaiAPI chatgpt` 检查只读来源。`deadlines.mjs`、`benefits.mjs` 和 `profiles.mjs` 须与其他模块一起打包。

独立运行命令行脚本时，必须显式指定来源或动作；命令行参数不继承图形界面的授权设置。不要在不可信电脑运行，勿发布输出。

</details>

<details>
<summary>维护者打包与公证</summary>

`./package.sh --local` 在构建机上获取固定版本 Node.js 官方归档，验证 SHA-256 和签名，把运行时与许可打入本机架构的 DMG。已下载的官方归档可用 `NODE_ARCHIVE` 指定。无需给内测者安装开发工具；网页登录仍需 Chrome。镜像名称带 `local-only` 即未公证，不建议用作正式发行包，请勿绕过系统验证。

正式打包 `./package.sh --release` 只接受开发者自行配置的 `DEVELOPER_ID` 签名身份和 `NOTARY_PROFILE` 钥匙串配置名，执行签名、公证、装订和系统验收；失败即停止。不上传到 GitHub，不提交证书或密钥。两种架构须分别构建与实测。

</details>
