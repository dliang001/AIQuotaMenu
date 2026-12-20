# 参与余光 / Contributing to Yuguang

需求和新平台适配先到 Discussions 讨论；普通故障用 Issues，安全问题私下报告，见 [SECURITY.md](SECURITY.md)。欢迎改进解析、翻译和无障碍体验，不需要交出账号或密钥。

1. Fork 后从最新 `main` 建分支，每个 PR 只解决一个问题。检查 Git 作者邮箱，可选择 GitHub 提供的 noreply 地址。
2. 用合成数据补回归测试。不要提交真实截图、账单、昵称、个人路径、浏览器资料、日志、凭据或二进制。仓库默认忽略新文件；需要时只在 `.gitignore` 放行具体源码文件，不要强制添加整个目录。
3. 执行下列检查并说明结果。涉及授权、网络、自动领取或工作流的修改，请列明新增访问、失败时行为及撤销方式。未经授权不查询、不领取；未知余额不等于零。
4. 向 `main` 发 PR，等待维护者审核。提交后新增代码需重新审查。请遵守[行为准则](CODE_OF_CONDUCT.md)。仅提交你有权按 [GPL-3.0-only](LICENSE) 提供的内容。

## 本地检查 / Local checks

Use a clean macOS 14+ development environment with Xcode Command Line Tools and Node.js 22+. Run only reviewed code on a trusted Mac. No live provider accounts are needed.

```sh
node --test test.mjs
./privacy-check.sh
./build.sh
git diff --cached --check
```

## Pull requests

Discuss new integrations in Discussions; use Issues for reproducible bugs and [private reporting](SECURITY.md) for security concerns. Fork, branch from current `main`, and open a focused PR with regression tests. Follow our [code of conduct](CODE_OF_CONDUCT.md). Submit only work you can license under [GPL-3.0-only](LICENSE).

Use synthetic fixtures. Never include real accounts, balances, credentials, personal paths, profiles, screenshots or logs. Check your Git author email. Allowlist new source files individually in `.gitignore`. Document permission, network, reward and workflow changes, including failure and revocation. Keep unknown amounts distinct from zero and new access opt-in.

Maintainers: review workflow and script changes before approving fork runs. Use GitHub-hosted runners with no provider secrets. Review each revision before merging. Passing CI is not permission to publish an installer.
