# AStudio 真实连接问题排查记录（2026-12-19）

## 现象
AStudio 侧出现“接力码读取失败/知阶阅读器未启动或 MCP 未连接”。

## 核查结果
- 阅读器服务接口：`GET http://127.0.0.1:17635/api/status` 返回 `app=knowledge-ladder`、`direct=true`。
- AStudio 本机配置：`C:\Users\lenovo\AppData\Local\Programs\AStudio Data\runtime\acode-home\config.toml` 已指向 `D:\CodexProjects\KnowledgeLadder\mcp.mjs`。
- MCP 工具清单含 `ladder_read_current` 和 `ladder_return_current`。
- 重启阅读器并建立新授权后，实际调用 `ladder_read_current` 成功读取选区，`ladder_return_current` 返回 `ok=true`，阅读器显示讲解卡片。

## 修复
`mcp.mjs` 增加了阅读器健康检查和自动拉起：当 MCP 调用时发现 17635 服务未运行，会尝试启动同目录 `server.mjs`，并返回明确的“请重新授权选区”提示；所有 54 项测试和本机 preflight 通过。

## 正确操作
1. 双击 `D:\CodexProjects\KnowledgeLadder\双击启动知阶.cmd`。
2. 在 AStudio 新建对话/重连 knowledge-ladder（必须看到 `ladder_read_current`）。
3. 在阅读器选中原句，点击“精讲这句”→“授权本次精讲”。
4. 在 AStudio 发送：`请用知阶精讲当前选区并回传阅读器。`
5. 若工具列表仍只有 `ladder_read`，完全退出并重启 AStudio，再新建对话。

## 证据边界
以上是本机 MCP 进程与阅读器的真实链路验证；最终提交时，AStudio 原生 `/init`、工具轨迹或 Spark-X2.6 返回仍需单独截图/录屏，不能用本机测试替代。
