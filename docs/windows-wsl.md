# Windows 与 WSL

herdr-bot 在 Windows 使用 named pipe，在 macOS、Linux 和 WSL 使用 Unix socket。应用配置和 bot 数据仍然按 `HERDR_BOT_HOME` 隔离，每个 bot 的 cwd 独立保存，仓库只是工作区的一种来源，不是 bot 的身份。

## Windows

构建桌面包后，`bin/herdr-bot.cmd` 是入口，PowerShell 实际执行 `bin/herdr-bot.ps1`。两者都会设置 `HERDR_BOT_HOME`，参数通过 PowerShell 的 `@args` 原样传递。

```powershell
npm ci --no-audit --no-fund
npm run desktop:package:dir
& .\.build\desktop\win-unpacked\herdr-bot.exe
```

## WSL

WSL 使用 Linux 的 Node 和 shell。建议在 WSL 内重新执行 `npm ci`，不要复用 Windows 的 `node_modules`。Windows 和 WSL 可通过不同的 `HERDR_BOT_HOME` 运行两套 bot，避免共享锁、socket 和 native 依赖。

```bash
export HERDR_BOT_HOME="$HOME/.herdr-bot"
npm ci --no-audit --no-fund
npm run typecheck
npm run desktop:build
```

WSL 当前需要 Node 22.14 或更高版本。桌面包按 Windows 运行时构建，WSL 适合运行 CLI、core 和测试。

## 验证

跨平台 IPC 的最小验证是 `core/test/config.test.ts`、`core/test/control-socket.test.ts` 和 `cli/test/shim.test.ts`。它们覆盖 named pipe 归一化、并发连接关闭、PowerShell shim 和路径处理。
