# M0–M5 / P0、P1 黄金工程验收

范围固定为路线图的27项。自动化输入均在新建的隔离项目中运行，不写生产项目。主入口为 `tools/verify/run-engineering-suite.cjs`，数据库与重启入口为 `tools/verify/run-engineering-database.ps1`。它们记录实际失败，不把接口存在算作验收通过。

| 编号 | 工程输入与预期 | 自动化证据 |
| --- | --- | --- |
| 01 | 新建分层包、类型与属性，树、属性表、图与刷新读取同一对象 | engineering-structure-e2e、engineering-analysis-e2e |
| 02 | BDD定义与IBD类型引用；库类型固定版本，源项目更新不影响已挂载模型 | SemanticModelTest、engineering-library-e2e、engineering-lifecycle-e2e |
| 03 | 编辑端口类型与共轭可推导接口；不合法连接器/部署整批拒绝且版本不变 | SemanticModelTest、model-semantics.test、engineering-uml-e2e |
| 04 | 继承成员、重定义、实例/槽、行为宿主在修改后仍满足引用契约 | SemanticModelTest、ValidationFullTest |
| 05 | Convert/Replace/Move/Extract与流拆分预览影响，引用与表示联动，一步撤销 | ModelRefactoringTest、engineering-structure-e2e |
| 06 | 元素、包、子元素、图和画布复制；独立与引用粘贴、权限拒绝、刷新保留 | ModelPasteTest、model-clipboard.test、model-clipboard-e2e |
| 07 | 矩形TSV、引用和枚举编辑，非法单元格不产生半批修改，整体撤销 | EngineeringEditTest、model-sheet.test、engineering-analysis-e2e |
| 08 | 默认/条件样式与局部覆盖；普通排布保留样式、隔间和手工设置 | ProjectStylesTest、engineering-structure-e2e |
| 09 | 条件图例定位与图/表/冻结报告使用相同条件；内容尺寸及标签复位只改表示 | engineering-structure-e2e、engineering-delivery-e2e |
| 10 | 组合条件、遍历和集合查询供搜索、表、矩阵、规则和报告复用 | ModelQueryTest、ProjectChecksTest、engineering-analysis-e2e |
| 11 | 动态集合随版本重算；加入智能包不改变对象所有权 | ProjectChecksTest、engineering-analysis-e2e |
| 12 | 用户规则定位、抑制理由、修复预览与撤销，发布门槛和固定配置 | ProjectChecksTest、engineering-analysis-e2e |
| 13 | 修改同一需求产生关系待复核，确认绑定事件版本，新变化使旧确认失效 | AuditRecordTest、engineering-workflow-e2e、engineering-lifecycle-e2e |
| 14 | 共享类型/Profile依赖、升级/回退、本地样式；在用删除及不兼容标签迁移阻断 | LibrarySemanticsTest、LibraryProtectionTest、engineering-library-e2e |
| 15 | 三方按字段合并与删除冲突，Notation差异；持久化数值类型差异不制造冲突 | ModelMergeTest、engineering-analysis-e2e、engineering-lifecycle-e2e |
| 16 | 20通道/写入者CAS重试、包锁、撤权与重连；普通和工程请求离线草稿可预览恢复 | ProjectWorkflowTest、engineering-workflow-e2e、engineering-scale-benchmark |
| 17 | 对象审计、评审状态机/待办、基线与回执；真实MySQL进程重启和事务失败恢复 | EngineeringPersistenceExternalTest、engineering-restart-e2e、engineering-workflow-e2e |
| 18 | 独立类/组件/部署图完成创建、修改、撤销、刷新和语义/记法交换 | engineering-uml-e2e |
| 19 | 真实MagicDraw输入、多文件/Profile/转换清单；ReqIF类型、富文本、关系、附件及增量删除/冲突 | StandardXmiReaderTest、StandardXmiWriterTest、ReqIfCodecTest、ReqIfSynchronizationTest、engineering-exchange-e2e |
| 20 | 同一需求贯穿架构、行为、满足/验证、证据、评审、分支合并、模板和固定基线交付 | engineering-lifecycle-e2e、engineering-delivery-e2e、engineering-scale-benchmark |

表中测试名对应 `tools/verify` 脚本及各模块 `src/test` 文件。完整支持边界见 [交换契约](exchange-contract.md)、[API契约](public-api-v1.md) 和 [共享库与交付](engineering-delivery-and-libraries.md)。语义拒绝由内核统一执行，转换降级必须在导入预览/报告中可见，不能作为无损互操作声明。

`engineering-lifecycle-e2e.mjs` 使用同一组ReqIF需求建立BDD、IBD、活动图、满足与验证关系，记录实际验证证据和审签，发布基线，分支导入新来源并合并父工程修改，再创建含原件的模板副本，最后输出DOCX/XLSX与冻结ReqIF。它另外验证父工程、分支、副本的不可变原件与附件独立保存。

**外部验收界限**：真实MagicDraw导出文件的Scofen导入已纳入HTTP回归；当前机器未安装MagicDraw/Cameo，因此“再用MagicDraw客户端打开输出”尚未验收。独立Schema校验和本工具往返均不能替代这项证据。

**性能记录**：内存和MySQL测试分别保留环境、代码版本、样本数、P50/P95、CAS重试和采样堆内存。1万元素/300普通图/20会话、单张500节点图、80×80分页矩阵、固定基线Office输出是不同的负载。少量图形与输出样本属于探索性结果，不构成生产SLA。
