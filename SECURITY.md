# 安全说明 / Security

仅在自己控制的 Mac 上运行。个人版与本仓库的构建标识可能不同；不要同时运行两个副本。若系统无法验证下载的应用，不要关闭 Gatekeeper 或移除隔离标记。未公证的本地 QA 镜像不是公开发行版。

- 默认不读取任何来源；只有勾选并确认后，点核对或开启自动刷新才查询。独立 Google、OpenAI 窗口优先。现有 Chrome 调试连接仅适合了解风险的用户，不要转发调试端口。非受信机器请不要开启网页或桌面自动化。
- 官方页面结构、客户端版本、语言、地区和订阅会影响结果。额度和奖励以各服务商记录为准。不得因安装了客户端就视为授权；请遵守各平台条款。
- 发生意外读数或行为时，退出余光、关闭专用浏览器并在相关官网检查登录与活动记录。若怀疑密钥泄漏，在服务商处撤销并重新签发，勿将其发送给维护者。
- 安全问题通过私密渠道联系维护者；如仓库已开启 GitHub Private Vulnerability Reporting，可用 Security → Report a vulnerability。无安全渠道时先请求私下联系，勿在 Issue 提交敏感信息。普通问题使用故障模板。
- 打包脚本只从明确列出的源码构建，固定 Node.js 版本、SHA-256 与 Apple 开发团队。正式分发必须在可信 Mac 上配置自身 Developer ID Application 和钥匙串中的公证凭据。不要向仓库、聊天或构建日志提交证书、密钥、钥匙串或密码。任何构建或公证失败都不可分发。

Use only trusted Macs. Keep the optional debugging connection local. Do not bypass macOS security checks. Report suspected security issues privately; never post credentials, screenshots or logs. Unsigned or unnotarized QA images must not be distributed as releases.
