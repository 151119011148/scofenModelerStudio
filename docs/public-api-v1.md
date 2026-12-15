# Scofen Modeler 公共 API v1

入口为部署根地址后的 `/api/v1`，例如 `http://localhost:18315/scofen/modelerStudio/api/v1`。JSON 采用 UTF-8。每次请求都带 `Authorization: Bearer <token>`、`X-Scofen-Project` 和稳定的 `X-Scofen-Session`。

从项目工作区的“工程工具 → 自动化与草稿恢复”创建项目服务账号，按需要授权查看、编辑、导出、删除，有效期为 1–365 天。凭据只显示一次，服务端仅保存 SHA-256 摘要。服务账号不能管理项目或审签；撤销后 HTTP 和 WebSocket 都停止访问。也可使用普通账号 `/api/auth/login` 返回的短期令牌。

| 路径 | 方法 | 内容 |
| --- | --- | --- |
| `/openapi.json` | GET | 机器可读的 API 目录 |
| `/model` | GET | 版本一致的模型快照 |
| `/query?limit=20000` | POST | 组合条件、包范围、遍历及集合查询 |
| `/transactions/preview` | POST | 权限、锁、版本、类型和整批修改预览 |
| `/transactions` | POST | 一次版本递增、一次撤销的事务 |
| `/receipts?session=…&requestId=…` | GET | 当前账号原会话的提交回执 |
| `/events` | GET | 项目事件通道说明 |
| `/macros` | GET / PUT | 查询/保存受限模型转换 |
| `/macros/{id}/preview` | POST | 转换预览 |
| `/macros/{id}/execute` | POST | 执行固定版本的转换 |

普通建模命令见 `Command` / `ValidationEngine`，内部恢复、快照替换、导入和嵌套粘贴命令不开放给事务 API。删除操作另需 `model.delete`。最多 20000 个命令，事务准备最多10秒，任一失败或准备超时均不写入。服务账号只能使用其项目和权限范围。

事务必须包含 `revision`、UUID `requestId` 和 `commands: [{type,payload}]`，可附 `reason`。预览后发生并发修改将返回 409，调用者保留草稿、读取最新模型后重新预览。网络响应不明时先查提交回执；重试同一事务时保持原 `requestId` 和会话。数据库模式的模型、审计和回执在同一事务落库；内存模式重启会清空数据。

SDK 位于 [modeler-client.mjs](../frontend/public/sdk/modeler-client.mjs)，无需安装依赖。以下示例可在 Node.js 22+ 运行，凭据从环境变量传入：

```javascript
import { ModelerClient } from './frontend/public/sdk/modeler-client.mjs'

const client = new ModelerClient({
  baseUrl: process.env.SCOFEN_URL,
  project: process.env.SCOFEN_PROJECT,
  token: process.env.SCOFEN_TOKEN,
})
const model = await client.model()
const blocks = await client.query({ types: ['Block'], where: { op: 'exists', field: 'name' } })
if (blocks.ids.length) {
  const tx = client.transaction(model.revision, [
    { type: 'UPDATE_DOCUMENTATION', payload: { id: blocks.ids[0], documentation: '由受限自动化更新' } },
  ], '更新接口说明')
  const preview = await client.preview(tx)
  console.log(preview.changes)
  // 审核预览后执行：await client.commit(tx)
}
const stop = client.watch(event => console.log(event.type, event.revision), {
  onReconnect: async () => { const current = await client.model(); console.log('重新同步', current.revision) },
})
setTimeout(stop, 10000)
```

查询、转换和事务均受版本及工作量约束，不执行 JavaScript、Shell 或任意服务器代码。转换使用赋值步骤及 `{{name}}`、`{{id}}`、`{{index}}`、`{{tag:键}}` 变量，最多25个步骤；保存和执行都绑定转换版本。模型更新时不会自动运行转换。

事件为 `connected`、`patch`、`project-records`。`patch` 是失效/版本通知，客户端需要重新读取快照；重连后必须重新同步，不应凭通知缺口推断对象未变化。权限被撤销的通道以1008关闭。
