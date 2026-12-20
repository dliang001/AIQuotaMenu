# 余光 · 隐私与权限 / Privacy

**适用版本 2.0 Beta 2 · macOS**

界面语言仅保存在本机。切换不提交授权、不发起额度查询或领取，不使用在线翻译。清除本地设置也会清除语言偏好。

余光无自建账号系统、遥测或中转服务器。全新安装和从 1.x 升级均不默认查询。只授权需要的来源；更改授权后回到手动刷新。选择自动会定期访问相应来源，手动模式暂停新检查；已发出的请求可能完成。设置 → 隐私与来源可随时更改。已经运行的任务结束前不能保存变更。

| 授权范围 | 应用会做什么 |
|---|---|
| Google、OpenAI 独立窗口 | 点击添加后启动专用 Google Chrome，在官方网站自行登录。仅通过本机管道访问所选用量、订阅或权益页面。网页登录不保证 API 或结算账户也登录。Chrome 会保存会话。|
| 现有 Chrome（高级，默认关闭） | 连接本机 127.0.0.1:9222，查看标签元数据以定位资料，打开临时页面。调试接口具备广泛读取和控制权限，不是只读沙盒。不要暴露或转发端口，不要使用日常浏览资料。已有独立选择时不自动改用共享连接。|
| Agent / API | 调用所选本机 CLI。DeepSeek 读取 `~/.hermes/.env` 中的对应密钥，仅用于 `api.deepseek.com` 的余额请求；Kimi Code 读取该 CLI 已保存的令牌，仅用于 `api.kimi.com` 的用量请求。余光不另存凭据。第三方客户端可能使用自己的代理、网络和日志设置。|
| 桌面签到 | 允许为检查而启动指定客户端，临时使用本机调试连接。应用已在运行时跳过，不接管现有窗口。授权检查不等于同意领取；手动领取或另行打开自动领取后，才尝试点击当前客户端账号的指定按钮。第三方界面变化可能影响识别；结果以官方记录为准。|

**本机存储**：昵称、资料编号、选择和开关存于 macOS 用户偏好；余光建立的 Chrome 资料在 `~/Library/Application Support/AIQuotaMenu/Accounts/`。额度结果保存在进程内存。通知可能在通知中心或锁屏显示。独立窗口只用于查询，不用于日常浏览。登录、付款和条款确认请自行在官网处理。

**清除**：设置 → 隐私与来源 → 底部「清除本地账号与设置」。先退出独立窗口，等待查询结束。确认后，登记的独立资料移至废纸篓；请自行检查并清空废纸篓以永久删除。不触碰其他浏览器、第三方凭据、第三方云端数据、系统备份或手动导出的文件。卸载前先执行清除。开发者验收命令会在本地生成可能含个人信息的截图和 JSON，切勿分享。

**报告问题**：只提供版本、系统、来源名称和去标识化的复现步骤。不要发送密码、令牌、Cookie、验证码、账号截图或调试记录。参见 [安全说明](SECURITY.md)。

## English

The interface language is stored on this Mac and cleared with local settings. Switching never grants access, triggers quota checks or claims, or uses online translation.

No app-operated backend, analytics or credential relay. A clean install or 1.x upgrade starts with no authorized sources. Choose sources explicitly; changes switch to manual refresh. Queries use official sites, local clients and their configured connections. DeepSeek and Kimi Code use existing local credentials for their respective providers. Browser sessions persist locally in separate Chrome profiles. Connecting to an existing local debugging session is optional and privileged; never expose that port or use your everyday profile. Desktop checks may launch the selected app with a temporary loopback debugging port. Claiming is a separate action, off by default. Pending requests can finish. Clear local profiles and preferences under Settings → Privacy & Sources after closing dedicated windows. Profiles move to Trash; empty it yourself after review. External credentials, cloud data, backups and user-created diagnostics are not deleted. Do not share sensitive screenshots or logs.
