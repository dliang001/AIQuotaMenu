# AIQuotaMenu · AI 剩余额度

macOS 菜单栏应用，使用 SwiftUI 和 Node.js。分开显示网页用量、CLI 额度、API 余额和赠金，并提供会员权益和签到入口。各数据源依赖用户自己的登录状态和服务商实际提供的信息。

## 构建与运行

需要 macOS 14 或更新版本、Xcode Command Line Tools、Node.js 22 或更新版本。没有 npm 依赖。

```sh
node --test test.mjs
./build.sh
open build/AIQuotaMenu.app
```

安装到当前用户的 Applications 目录：先退出运行中的同名应用，再运行 `./build.sh --install`。构建使用 ad-hoc 签名，未公证。若已有相同名称但标识符不同的应用，安装脚本会停止，不覆盖旧版。

## 数据与隐私

- 本仓库仅含源代码、构建脚本、清单和合成测试数据。克隆不会获得任何服务的登录状态。测试不需要真实账号。
- 网页额度通过本机回环接口上的 Chrome 调试会话读取。仅在信任的电脑和专用浏览器资料中启用，切勿公开调试端口、转发至其他设备或共享会话。可在设置中关闭网页读取。
- CLI 部分按需调用本机已安装和登录的客户端。部分余额适配器会在运行时读取本机对应服务的凭据，向该服务的官方域名请求用量。配置文件不得放在仓库内。
- 额度查询与签到操作分开。自动签到需要逐项启用；涉及付费、绑定、条款或资格确认的权益需在官网处理。
- 不要提交账号、日志、截图、浏览器数据、真实账单、构建产物或运行输出。验收模式可生成含个人信息的本地文件，请勿分享。`.gitignore` 默认仅允许已列出的源码文件，新增文件前请单独审查。

## 1.7 · 账号与 Google 权益

- 「来源」和「API」可选择 Google、OpenAI 对应的 Chrome 资料。只显示已连接且打开相应官网的资料，资料序号不是账号数量。选择仅在内存中保留。切换时清除同组旧结果；无法核对时不把其他资料的余额补进来。
- 「领取 → Google 权益」显示当前 Google One 账号菜单可见的登录项数量，不代表所有设备、浏览器或历史账号。打开所需账号的官方页面再刷新，按网站公开的数字账号槽区分；未暴露账号槽、要求重新验证或重定向到默认账号时，不保证能读取其他账号。不要在同一会话切换账号后继续沿用旧窗口，请点「重新核对」。CLI、桌面签到仍使用各自客户端的当前账号，不与浏览器共享选择。
- 开启自动刷新时，每 15 分钟核对权益；进入权益页时，超过 60 秒的数据会触发按需更新。手动「重新核对」同步查询 Google One、开发者计划、AI Studio、Cloud 和 Gemini 网页。开发者批次与 Cloud 入账日分别呈现，不按系统月份生成新余额。
- 从会员页实时读取可见的官方权益链接。Google Store 返还和 Play Points 需另查详情页的可用领取按钮；仅列在会员页不表示尚未领取。仅打开官方页面，不自动确认、购买、绑定或入会。只展示公开账号数和选择序号，不显示邮箱片段。请勿发布本地验收目录或账号数据。

## 读取范围

- Codex：本机 `codex app-server --stdio`，只读 `account/read` 与 `account/rateLimits/read`，按返回分钟数识别窗口，每周窗口标为「每周共享」，仅同一账号下与网页方案共用；不同账号或套餐不合并。另列服务端明确赠送的 Codex 限额重置券数量及有效期，不表示每月必然发放。
- Antigravity：`agy usage --json` 的剩余比例和重置时间。
- API 页：赠金按账单实际批次列「剩余 / 获赠」、已用、原始到期日。月赠是发放类型，到期日不是下次发放日，不按自然月补齐。不同有效批次单独展示，不跨币种或产品合并。只读取账单，不领取、绑定、充值、切换组织或消费重置券。
- Gemini API：从 Chrome 中的 Google Cloud 结算账号 → 赠金明细读取 `Google Developer Program…CREDIT_TYPE_MONTHLY`。不计入以往的年度、Gemini 专项和试用赠金，Google One AI 点数也不混入。这是共享开发者赠金，并非都由 Gemini 消耗。并行从 AI Studio Billing 单独读取 eligible GCP credits，不把计费上限、成本、预付余额或年度额度相加。若有多个账号，请在相同 Chrome 中仅打开所需账号的一张「Credits」页，再点 API 页的刷新。
- OpenAI API：[API Platform Credit grants](https://platform.openai.com/settings/organization/billing/credit-grants)。支持 Received / State / Balance / Expires 及 Chrome 机翻的「已接收 / 州 / 平衡 / 过期」。仅显示已识别的赠金行，停用行不推算已用或可用总额。无来源列时不能断言每笔都是 ChatGPT 月赠。优先读取新页；如新页要求验证或登录而已有唯一、可解析的账单页，则标记为「账单快照」，不代表实时余额。已取消旧登录标志对全局刷新的永久拦截。新页不通时，先在已打开的账单页手动刷新确认，再刷新本工具；不替用户重新加载。可通过「查订阅」检查当前 ChatGPT 的权益与组织，不假定网页、API 和 CLI 是同一账号。API 项目密钥、Codex 周限额和重置券不能替代这份账单。浏览器读取关闭时两项 API 赠金均停用。
- DeepSeek：从本机已有的 `~/.hermes/.env` 取 `DEEPSEEK_API_KEY`，只向 `https://api.deepseek.com/user/balance` 请求余额。密钥不写入新文件。
- Gemini 与 Claude 网页：Chrome 的短时隐藏用量页。关闭本程序创建的隐藏页，不导航或刷新用户已有标签，不传出 Cookie。网页展示的总额度无法换算成图片/视频次数。Claude 网页用量解析取决于登录和网页结构，未登录时只报状态。
- 在「来源」页单独查看各入口的读取状态和刷新按钮。自动识别仅适用于已支持的产品：按精确名称检查 `/Applications`、`~/Applications` 的 WorkBuddy、Kimi、MiniMax 客户端和已知 CLI 路径，并识别 9222 Chrome 内相关站点标签。发现应用不代表有订阅、已登录或余额可读。找不到这三家的客户端或标签时，不自动向相应网站发请求。网页登录必须在该浏览器资料中完成；若没有 9222，按钮会退回系统浏览器，但登录不一定能被此插件读取。不开调试端口、不接管其他 Chrome 用户资料、不复制桌面应用的登录凭据。
- Grok 网页与 Grok CLI 分别核对，同一账号统一计费时两者不能相加。网页使用独立的 Chrome 隐藏页读取 `https://grok.com/dashboard/billing` 的每周套餐用量与产品明细。Imagine 合计展示生图和视频已用占比，不是图片或视频剩余次数。Grok 账单或 Gemini 用量页若明确给出分别的生图、视频余量则分项展示；没有单列时不推算。匿名状态不等于额度归零；Grok Bot、X 和 Grok 网页不是彼此的余额凭证。
- ChatGPT 网页：用 Chrome 9222 的短时隐藏页读取 `https://chatgpt.com/settings/usage`，不是只看聊天页告警。解析「用量」的 Plan limits 与当前方案（支持中、英文页面）、每周剩余百分比和页面给出的重置倒计时；若页面列出 5 小时窗口也单独列出。显示明确的额外网页点数余额。不改用户当前标签页、不发送聊天消息、不点击消费或重置。若用量页要求登录或验证，只报状态不沿用旧数值。
- WorkBuddy：在已登录的 `www.workbuddy.cn/profile/plans-usage` 页面内只读查询套餐积分，按 credits 包求和，不再叠加赠送分组。Kimi 和 MiniMax 国内站：检查各自控制台，只有「已用」「剩余」方向明确的百分比才会展示。网页仅测到登录状态时，不能宣称已读到额度。MiniMax 的 Coding Plan 不是 MiniMax Design 创作余额。
- Claude Code：仅查 `claude auth status`，订阅用量以 Claude 网页为准。Grok CLI：`grok agent stdio` 的 `_x.ai/billing` 查询订阅用量和重置时间，不用 `grok usage` 的会话消耗替代。Kimi Code：只使用有效 CLI 登录态向 `https://api.kimi.com/coding/v1/usages` 读取，过期不自行续期。CLI 登录后是否返回数值取决于服务端和版本。「复制登录命令」仅复制文字，不运行。

不发送推理/生图请求，不自动充值或切换账号。常规刷新约 5 分钟、网页约 15 分钟；打开菜单时对超过 90 秒的有效非网页数据及 Grok 账单按需刷新。Grok 两端上次失败（非限流）后，间隔 12 秒重新打开菜单即可按需重查，平时约 5 分钟重试；CLI 授权文件更新后也会在下次自动检查时重试，仅查询文件修改时间。其他未登录/凭据过期的来源约 30 分钟检查一次。点击 ↻ 可手动重查。手动模式仍在启动时查一次。一般失败不沿用数值；已打开页快照除外，须看时效标记。界面只驻内存，除偏好选项外不存历史。验收模式单独输出本地截图和状态检查文件。

## 多个 Chrome 资料

- 多个 Chrome 资料可同时连接 9222，但默认新页可能属于最近活动的另一个资料。OpenAI 以唯一的 Platform 账单窗口为参考，Google 优先 Cloud 结算/控制台，其次 AI Studio 与 One；两个同等级账单窗口属于不同资料时不猜测。ChatGPT 网页跟随 Platform 的**浏览器资料**，不把另一窗口的 Plus 与 Pro 混合，也不据此断言站内账号相同。
- 手动「↻」或「重新核对」允许短暂激活对应 Chrome 窗口，在打开任何网址前核对临时页所属资料，之后切回原先的来源窗口；不会切换站内账号。CLI 同样可用 `node quota.mjs --align openaiAPI chatgpt geminiAPI googleBenefits gemini`。常规自动刷新不切窗口：不匹配时提示分窗核对；资料不匹配不会沿用其他账号的旧数据。重启不保留账单历史。保持每个账号所需的账单窗口打开。
- OpenAI 「API 净余额」直接取 Billing Overview → API credit balance（可为负），不是礼品卡 Wallet balance。单列 Credit grants 明细及 ChatGPT Billing 已关联且 Active 的订阅面额。无法识别任一项不以另一项或 0 替代。

## 领取与权益

- **领取 → Google 权益**：AI Studio、开发者计划、Google One 会员权益与 AI 点数明细按官方页面分别读取。网页读取开启时启动检查；自动模式下，账单约每 15 分钟、权益约每 15 分钟更新，也可点「重新核对」。每月批次名称和 Cloud 的入账日/截止日属于不同字段。开发者卡只显示官网列出的实际批次，不按自然月推断漏发，也不把余额当作可重复领取。未检测到按钮不表示没有资格。AI 备用点数不等于 Flow 可生成次数。未读到会员版本、算力或专属用量时不填营销数字。
- 发现明确可用的月赠按钮时显示「去领取」；有资格条件的活动如 Google Play Points 仅引导看条款。「提醒」需手动开启，按本次进程内的权益标题去重。按钮在已连接的 Chrome 打开官方页面，**不替用户提交、选择结算账号、加入计划、充值、激活、同意条款或兑换**。完成后点「重新核对」，以官方状态及余额为准。关闭网页读取时不检查 Google。
- **领取 → 签到与活动**：WorkBuddy、MiniMax Code、ZCode 独立开关，检查状态与领取操作分开；自动默认关闭。未登录、客户端被占用、需手动完成任务、无明确领取结果时不视为成功。
- 只验收账单与权益可用 `open -g ~/Applications/AIQuotaMenu.app --args --verify-grants`（先退出旧实例），不触发桌面签到检查。`node quota.mjs googleBenefits geminiAPI openaiAPI chatgpt` 检查只读来源。`benefits.mjs` 和 `profiles.mjs` 须与其他模块一起打包。
