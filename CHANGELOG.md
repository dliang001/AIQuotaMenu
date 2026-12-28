# 变更记录 / Changelog

## 未发布 / Unreleased

- 自动同步仅访问授权来源，登录或验证受阻时按来源暂停并记住状态。独立账号可单独允许后台复用。 / Auto sync pauses challenged sources individually and supports opt-in reuse of dedicated sessions.
- 区分重置、预计重置和到期，修复 Grok 周额度日期缺失。 / Quota deadlines distinguish resets, estimates and expiry, including the Grok weekly reset.
- 桌面签到改为当日提示和单项操作；旧定时领取规则失效。 / Desktop check-ins use daily reminders and explicit actions. Legacy scheduled claims no longer run.

## 2026-12-20 · 开源与社区 / Open source and community

本次为仓库与文档更新，应用仍为 2.0 Beta 2，没有发布新安装包。

- 采用 [GPL-3.0-only](LICENSE)，构建时附带许可文本。新增贡献指南、行为准则、PR 模板、讨论区及私密漏洞报告入口。
- 保护主分支，要求通过敏感信息扫描与 macOS 构建测试，外部贡献的工作流需先审批。
- 更新中英文首页，增加横幅、徽章、模拟数据界面、安装步骤、平台对照表和开发计划。

Repository update only; no new installer or app version. Adopted GPL-3.0-only and bundled the licence in builds. Added contribution guidance, conduct rules, a PR template, Discussions and private reporting. Protected `main` with required secret scanning and macOS checks. Both guides now include native screenshots with synthetic data, setup steps, a support matrix and a roadmap.

## 2.0 Beta 2 · 简体中文 / English

- 首次授权页和齿轮菜单可以即时切换语言。选择保存在本机，不重置账号、权限、刷新模式或已读取的额度。清除设置后恢复系统默认选择。
- Switch languages from onboarding or the gear menu. Quota panels, settings, hints, accessibility labels and new notifications update without restarting. No online translation. Original provider content may still appear in its own language.

## 2.0 Beta 1 · 内测候选

- 新装或从 1.x 升级默认无授权。来源、自动刷新、自动签到分开，旧自动授权不继承。请重新勾选所需服务，无需删除已登记的独立登录资料。
- 专用 Chrome 是默认网页方式；现有调试连接为高级选项。关闭来源时清掉相应读数。新增撤销全部与二次确认清理。
- 桌面活动检查不再接管已运行的客户端，临时端口校验本机独占监听和子进程归属。只请求自己启动的进程退出；不按进程名、端口或搜索到的 PID 强制结束程序。
- 无参数的查询与奖励脚本不再默认遍历所有平台。收紧按钮识别，无法确认的领取结果不视为已到账。
- 提供本机架构的独立 DMG 构建和签名公证流程。测试镜像不等于已公证发行版。

## 1.9

余光面板、剩余百分比四档颜色、深浅外观与过期标识。

## 1.8

加入手动刷新和独立的 Google、OpenAI 多账号资料。
