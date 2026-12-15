# Scofen Modeler Studio 与 MagicDraw：产品能力差距及实施路线图

评估日期：2026-12-15。Scofen 基线为已发布的 main 提交 `f4532404f6719c03c157490600ddd9e6ec8107e7`。本报告按用户确认的“整体产品能力”展开，复制粘贴计入已完成能力，不重复安排开发。

**结论与范围**

Scofen 已有模型编辑、图表、需求导入、追溯、评审、基线和协作的基础。下一步应优先提升模型语义、可配置分析、共享模型复用、精细合并和互操作交付。图种入口数量、元类目录数量、界面按钮数量均不能直接代表与 MagicDraw 的完成度。

对标以 MagicDraw 2022x 用户文档为主，个别专题使用同系列 Refresh1/Refresh2 文档。用户最初提供的 [Copying elements and symbols](https://docs.nomagic.com/spaces/MD2022x/pages/90390981/Copying%2Belements%2Band%2Bsymbols) 属于开发接口说明；本次产品能力范围依据 [User Guide](https://docs.nomagic.com/spaces/MD2022x/pages/90391981/User%2BGuide) 扩展。

SysML、团队服务、仿真与外部需求同步在 No Magic 产品体系中涉及 SysML Plugin、Teamwork Cloud/Cameo Collaborator、Cameo Simulation Toolkit、Cameo DataHub 等组件；本报告分别标明相关能力，避免把整套生态能力全部算作 MagicDraw 单机基础版。

本次完成的是官方文档专题检索与固定版本源码审查，结合仓库已有测试判断能力边界；未运行 MagicDraw 客户端做逐操作对照，也未重新执行所有 Scofen 场景测试。部分官方网页正文无法直连，相关依据来自官网搜索索引中可检索的内容。未取得充分证据的行为按“待验证”处理，不认定已达到同等能力。

状态口径：**已具备**表示有功能实现及入口；**需增强**表示基础已有、文档所述完整工作流尚未覆盖；**待实现**表示本次基线中未找到完整实现；**待验证**表示需真实样本、多人或规模测试才能作结论。下述优先级和工期为本项目的规划建议。

**已经具备的能力：保留并继续回归**

| 能力 | 当前实现与边界 | 代码依据 |
| --- | --- | --- |
| 模型与表示分离 | ModelElement、Relationship、Diagram、Notation；命令写入、版本检查、撤销重做 | [类型模型](../frontend/src/types.ts)、[CommandExecutor](../scofen-core/src/main/java/com/scofen/model/core/CommandExecutor.java) |
| 基本编辑 | 元素/包/子元素及图复制，画布多选、独立副本和引用图形；重命名、删除、定位、拖动、尺寸调整、自动排布、对齐等距 | [复制说明](model-clipboard.md)、[App](../frontend/src/App.tsx)、[shapeResize](../frontend/src/shapeResize.ts) |
| SysML 图表基础 | 九类 SysML 图及 Profile 图；自定义图类型、预置扩展图、三种泳道、序列消息、图框和样式 | [DiagramKind](../scofen-metamodel/src/main/java/com/scofen/model/metamodel/DiagramKind.java)、[swimlanes](../frontend/src/swimlanes.ts)、[sequenceLayout](../frontend/src/sequenceLayout.ts) |
| 表格与矩阵 | 需求表、通用表、通用/满足/验证矩阵；具名视图、包范围、筛选、批量建删关系；矩阵已有分页 | [TableView](../frontend/src/TableView.tsx)、[表格回归](../tools/verify/table-matrix-e2e.mjs) |
| 需求录入与追溯 | Excel/CSV/ReqIF 导入、预览、层级、按外部标识更新；多级追溯、满足/验证覆盖、人工测试证据、需求变更影响入口 | [RequirementImport](../scofen-web/src/main/java/com/scofen/model/web/project/RequirementImport.java)、[ProjectAnalysis](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectAnalysis.java) |
| 协作与评审 | 项目成员权限、项目隔离的 WebSocket、包锁/只读、对象链接、批注回复、解决/重开、指派及结论 | [ProjectAccess](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectAccess.java)、[PackageEditing](../scofen-web/src/main/java/com/scofen/model/web/project/PackageEditing.java)、[ProjectPanel](../frontend/src/ProjectPanel.tsx) |
| 版本与复用基础 | 命名基线、版本差异、受控恢复、基线分支、三方合并基础；共享库按基线引用、版本切换预览、元素追溯 | [ProjectBranches](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectBranches.java)、[ProjectLibraries](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectLibraries.java) |
| 输出与运行基础 | XMI+侧车、自有快照、SVG/PNG、批量图归档、CSV、HTML 报告/打印；活动/状态图单步运行、参数表达式求值、甘特图 | [ExchangeController](../scofen-web/src/main/java/com/scofen/model/web/api/ExchangeController.java)、[report](../frontend/src/report.ts)、[diagramArchive](../frontend/src/diagramArchive.ts)、[DiagramSimulation](../frontend/src/DiagramSimulation.tsx)、[parametricSolver](../frontend/src/parametricSolver.ts)、[GanttView](../frontend/src/GanttView.tsx) |

旧的 [华望/飞书差距报告](huawang-feishu-gap-and-roadmap.md) 使用 2026-11-26 基线，其中成员权限、需求导入、评审、基线等“未实现”判断已不适用于当前版本。本次不照搬旧清单。

**整体产品对比**

| 领域 | MagicDraw 文档中的能力参照 | Scofen 当前状态 | 尚需完成的部分 |
| --- | --- | --- | --- |
| 1. 模型语义 | 图、模型元素及关系由统一模型承载；重构应联动相关数据。[Refactoring](https://docs.nomagic.com/spaces/MD2022xR2/pages/122987232/Refactoring) | 需增强：有类型目录、包含规则、属性与引用校验 | 按场景证明属性继承、重定义、端口类型、连接器、实例/槽、行为宿主等语义；建立支持边界，不能以目录中有类型视为语义已完整 |
| 2. UML 图种 | 官方列出 Class、Component、Deployment、Object、Communication、Composite Structure 等图种。[UML diagrams](https://docs.nomagic.com/spaces/MD2022xR2/pages/122985406/UML%2Bdiagrams) | 需增强：当前规范图枚举为 SysML 九图+Profile；BDD 等可画部分 UML 元素 | 补独立的类图、组件图、部署图规格及编辑场景，再评估对象图、通信图、复合结构图等；自定义图的标题与白名单不能替代专用语义 |
| 3. SysML 工程建模 | SysML Plugin 包含专门规格、分析和校验，并有实例化向导等能力。[SysML Plugin](https://docs.nomagic.com/spaces/SYSMLP2022xR2/overview)、[2022x news](https://docs.nomagic.com/spaces/SYSMLP2022x/pages/95723837/2022x%2BVersion%2BNews) | 需增强：九图、属性编辑、追溯和参数图基础已有 | 用真实用例验收 BDD→IBD 的类型/实例联动、端口接口一致性、实例生成、分配和重定义；SysML 版本升级需要单独迁移计划 |
| 4. 模型重构 | 类型转换、替换、提取、关系反向、流拆分/合并等。[Refactoring](https://docs.nomagic.com/spaces/MD2022xR2/pages/122987232/Refactoring) | 需增强：可通过属性等入口修改部分关系/归属；缺专门的重构流程 | 受控 Convert/Replace/Extract，变更前影响预览，相关引用/图形/关系同步，原子撤销 |
| 5. 图形编辑效率 | 上下文智能工具、隔间显隐、自动尺寸和标签复位。[Smart manipulation](https://docs.nomagic.com/spaces/MD2022x/pages/90396519/Smart%2Bmanipulation) | 需增强：拖动缩放、手工路由/端点、自动布局、对齐已有 | 上下文快速创建并连接、可配置隔间、同尺寸、参考线、网格吸附和统一项目选项；保留现有样式与手工路由 |
| 6. 样式与动态图例 | 项目级符号样式；图例可根据属性条件动态装饰图和表。[Project options](https://docs.nomagic.com/spaces/MD2022xR2/pages/122985181/Setting%2Bproject%2Boptions)、[Legends](https://docs.nomagic.com/spaces/MD2022x/pages/90396328/Legends) | 需增强：Notation/关系/图框样式、预设以及按类型/构造型的图例过滤已有 | 具名共享样式、默认继承、条件图例、优先级、跨表图复用；现有类型图例不是可编排的规则图例 |
| 7. 表格与批量编辑 | 表格支持属性列、单元格编辑、外部数据粘贴及多格式输出。[Basic tasks in tables](https://docs.nomagic.com/spaces/MD2022x/pages/90396842/Basic%2Btasks%2Bin%2Btables) | 需增强：已有需求专用字段及通用表，视图可保存 | 任意元属性列、引用/枚举列编辑、连续单元格选择、Excel 矩形粘贴、批量修改前预览与整体撤销 |
| 8. 查询与智能集合 | 结构化查询和 Smart Package；集合成员与 UML 所有权不同。[Creating new operations](https://docs.nomagic.com/spaces/MD2022x/pages/90392774/Creating%2Bnew%2Boperations)、[Smart Package](https://docs.nomagic.com/spaces/MD2022x/pages/90392108/Smart%2BPackage) | 待实现通用层：已有名称/类型搜索、包范围和固定筛选 | 可保存的组合条件、关系遍历、反向引用、集合运算；可复用的智能包供树、表、矩阵、规则、报告共同使用 |
| 9. 规则校验 | 规则可定义可执行条件，OCL 是一种支持的语言。[Defining Constraint condition](https://docs.nomagic.com/spaces/MD2022x/pages/90392722/Defining%2BConstraint%2Bcondition) | 需增强：结构与覆盖规则、范围校验、无类型端口严重度已有 | 用户定义的规则/规则集、可执行条件、解释与定位、抑制理由、自动修复；先交付受限表达式，完整 OCL 另行评估 |
| 10. 追溯与变更闭环 | 关系图/矩阵、推导关系、Suspect Links 追踪相关需求变化。[Traceability](https://docs.nomagic.com/spaces/MD2022x/pages/90393255/Traceability)、[Suspect Links](https://docs.nomagic.com/spaces/MD2022x/pages/90392600/Suspect%2BLinks) | 需增强：多级路径、矩阵、覆盖和单个需求影响已有 | 可配置关系规则、疑似失效关系状态、确认人/原因/版本；删除对象从旧基线关系继续分析，形成待处理闭环 |
| 11. 度量分析 | 表格可承载 Metric Table 等分析结果。[Generic table tool](https://docs.nomagic.com/spaces/MD2022x/pages/90394907/Generic%2Btable%2Btool) | 需增强：有统计、覆盖和测试证据 | 可定义度量、按基线比较的趋势、指标阈值、图表和发布门槛；区分“建了 verify 关系”与“测试确实通过” |
| 12. 共享模型与项目组合 | 项目可分解、引用、分别版本化并按需加载。[Project partitioning](https://docs.nomagic.com/spaces/MD2022x/pages/90395416/Project%2Bpartitioning) | 需增强：共享库按基线浏览、差异预览、追溯已有 | 让共享元素进入只读语义解析域，能作为属性/端口的类型并显示于本地图；依赖闭包、版本兼容、卸载影响分析 |
| 13. Profile 与领域定制 | Profile/插件有版本和兼容性要求；自定义图有专门配置。[Standard profiles](https://docs.nomagic.com/spaces/MD2022x/pages/90395415/Working%2Bwith%2Bstandard%2Bprofiles)、[Creating new diagram type](https://docs.nomagic.com/spaces/MD2022x/pages/90391318/Creating%2Bnew%2Bdiagram%2Btype) | 需增强：Profile、构造型、基础类型标签、自定义图白名单已有 | Profile 打包发布、依赖声明、版本升级和迁移；引用型/集合型标签、领域表单和图形扩展；不把“图模板”视为完整领域语言 |
| 14. 编号与项目模板 | 元素编号有前缀、方案及递归重编号；项目可从模板建立。[Element Numbering](https://docs.nomagic.com/spaces/MD2022x/pages/90395776/Element%2BNumbering%2Bdialog)、[Creating a new project](https://docs.nomagic.com/spaces/MD2022x/pages/90395384/Creating%2Ba%2Bnew%2Bproject) | 需增强：业务 ID、预置图类型与新项目已有 | 项目/包/类型级编号策略、并发唯一性、已有编号保护；目录+库+视图+规则+报告组成完整项目模板 |
| 15. 比较、合并与历史 | 项目比较包括属性与图差异，并可生成差异报告。[Comparing projects](https://docs.nomagic.com/spaces/MD2022x/pages/90393199/Comparing%2Bprojects) | 需增强：基线差异、视觉图对比和三方合并已有 | 字段级自动合并、逐项冲突选择；把坐标/尺寸/记法样式纳入结构化差异；对象历史、作者与变更理由 |
| 16. 多人协作和评审 | 团队功能涉及模型/图/样式等编辑锁及配套协作服务。[Locking model for editing](https://docs.nomagic.com/spaces/MD2022xR2/pages/122989192/Locking%2Bmodel%2Bfor%2Bediting) | 需增强：权限、项目订阅、包锁和评审基础已具备 | 细粒度锁与会话离线处理、冲突时保留草稿、审批流、消息中心、通知及完整审计；先验证真实并发正确性 |
| 17. 模型交换与迁移 | 有多种 XMI/外部工具格式导入；各格式并不保证无损。[Importing data](https://docs.nomagic.com/spaces/MD2022xR2/pages/122985031/Importing%2Bdata%2Bfrom%2Bother%2BUML%2Btools%2Band%2Bformats) | 需增强/待验证：本工具 XMI+自有扩展+侧车已实现；枚举中有 mdzip/mdxml 名称不代表适配器已实现 | MagicDraw→Scofen→MagicDraw 真实往返、标准 Profile 应用与跨文件引用；丢失项报告、导入预览/增量合并；ReqIF 丰富属性/关系/附件 |
| 18. 报告与成果交付 | Report Wizard 支持可复用模板、DOCX/XLSX 等格式和项目数据绑定。[Generating Reports](https://docs.nomagic.com/spaces/MD2022x/pages/90394124/Generating%2BReports%2Bfrom%2BReport%2BWizard) | 需增强：HTML/打印、预设报告、单图与批量图导出已有 | 模板设计、DOCX/XLSX、企业页眉目录、受控基线数据、差异及证据章节；固定版本报告应可重复生成 |
| 19. API、宏与自动化 | OpenAPI 与 Macro Engine 可操作/转换模型，宏可被创建和录制。[Macro Engine](https://docs.nomagic.com/spaces/MD2022x/pages/90391531/Introducing%2BMacro%2BEngine) | 需增强：已有 HTTP 命令和业务 API | 稳定公开协议、SDK、版本兼容、自动化权限、批处理预览/事务、事件订阅和受限脚本；内部 API 不等于可交付的扩展平台 |
| 20. 运行与仿真 | Simulation Toolkit 分别提供活动、状态机、交互和参数执行引擎。[Key features](https://docs.nomagic.com/spaces/CST2022x/pages/95732017/Key%2Bfeatures) | 需增强：已有手工单步与参数求值；不是完整执行引擎 | 并发 token、数据/事件、层次状态、交互运行、断点和执行证据；参数联立求解、单位换算、结果持久化 |
| 21. 代码工程及外部工具 | Code Engineering 有代码生成/逆向/往返；DataHub 有需求同步。[Code Engineering](https://docs.nomagic.com/spaces/MD2022xR1/pages/100212705/Code%2BEngineering)、[DataHub](https://docs.nomagic.com/spaces/CDH2022x/pages/90389543/Understanding%2BDataHub%2Buser%2Binterface) | 待实现完整链路：本次未发现代码生成/逆向或 ALM 双向同步实现 | 按业务选择 Java/C++/DDL 等一条路线；DOORS/其他 ALM、PLM 或仿真工具连接器单独立项，明确冲突与删除同步规则 |
| 22. 大模型 | 官方文档单独讨论分解、缓存、查询与校验范围的性能。[Large models](https://docs.nomagic.com/spaces/MD2022x/pages/90390948/Guidelines%2Bfor%2BWorking%2Bwith%2BLarge%2BModels) | 待验证：有路由 Worker、矩阵分页；仍以项目全量快照为基础 | 真实规模基准、按需加载、增量订阅/校验、查询索引、后台导出；以实测给出支持上限 |

**从源码确认的关键边界**

这些边界会影响实施顺序，应优先于新增菜单入口处理。

1. **共享库当前主要解决浏览和追溯。** `ProjectLibraries.Content` 返回库中的元素，版本链接与元素追溯单独存储；当前本地模型引用校验与图形显示没有通用的外部元素解析域。应先设计“项目+基线+元素”的稳定引用标识，再把库对象用于类型选择、校验和图形显示。[ProjectLibraries](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectLibraries.java)、[ValidationEngine](../scofen-core/src/main/java/com/scofen/model/core/ValidationEngine.java)

2. **分支合并已有三方祖先比较，但冲突粒度是整个对象。** 同一对象在两侧发生不同字段修改也可能被认定为冲突；界面目前采用一项选择决定冲突对象整体偏向目标或分支。需要字段级合并和逐个冲突选择。[ProjectBranches](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectBranches.java)、[ProjectPanel](../frontend/src/ProjectPanel.tsx)

3. **图形对比已有，结构化差异仍需补记法。** `DiagramComparison` 使用 Notation 渲染比较场景；`ProjectAnalysis.diff` 当前比较元素、关系和图元数据，没有把 Notation 作为独立差异条目。纯移动/缩放/记法样式变化应能在差异表和报告中解释。[DiagramComparison](../frontend/src/DiagramComparison.tsx)、[ProjectAnalysis](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectAnalysis.java)

4. **规则设置不是通用规则编程。** `ProjectRuleSuite.Settings` 只有 structure、coverage、untypedPort 等固定配置。属性里可填写约束文本，不意味着该文本已经参加可执行校验。[ProjectRuleSuite](../scofen-web/src/main/java/com/scofen/model/web/project/ProjectRuleSuite.java)

5. **现有运行面板明确暂停于并发节点。** `DiagramSimulation` 基于 ControlFlow/Transition 手动选路，遇到 fork/join 暂停；参数求值也不等于完整约束求解。应保留“单步检查”的产品定位，新增执行引擎时另设运行结果模型。[DiagramSimulation](../frontend/src/DiagramSimulation.tsx)、[parametricSolver](../frontend/src/parametricSolver.ts)

6. **自有往返与跨工具往返需要分别验收。** 当前 `ExchangeController` 使用 `UmlXmiAdapter`，保留 `scofen:` 扩展及布局侧车；`ExchangeFormat` 的名称清单不能证明已经支持 Cameo 原生文件。真实外部导入及再次导出的语义保真应独立验证。[ExchangeController](../scofen-web/src/main/java/com/scofen/model/web/api/ExchangeController.java)、[UmlXmiAdapter](../scofen-xmi/src/main/java/com/scofen/model/xmi/UmlXmiAdapter.java)、[ExchangeFormat](../scofen-xmi/src/main/java/com/scofen/model/xmi/ExchangeFormat.java)

7. **ReqIF 已有基础能力，完整交换仍有范围限制。** 当前导出主要表达需求名称、正文、状态和需求层级，不能据此认定类型化属性、跨需求关系、富文本附件等均已无损支持。[reqif](../frontend/src/reqif.ts)、[ReqIfReader](../scofen-web/src/main/java/com/scofen/model/web/project/ReqIfReader.java)

**待办清单：32 项候选工作**

P0：优先形成可靠工程闭环；P1：提升建模效率和复用深度；P2：专项能力，根据客户场景投入。每项的“状态”描述当前基线，不表示整项完全缺失。

| 编号 | 优先级 / 状态 | 工作项与首版边界 | 验收结果 | 主要依赖 |
| --- | --- | --- | --- | --- |
| G01 | P0 / 待建设验收体系 | 能力矩阵、20 个黄金工程用例、语义/表示/交换分层回归；建立已支持/拒绝/降级清单 | 同一模型从树、图、表、基线和导出读取一致；每个用例有输入、预期与回归记录 | 无 |
| G02 | P0 / 需增强 | 先补 BDD/IBD 重点语义：类型、端口、连接器、所有权、重定义与引用一致性 | 错误端口/类型连接被拒绝；修改定义后所有相关视图一致；继承/重定义有明确行为 | G01 |
| G03 | P1 / 需增强 | 独立类图、组件图、部署图：专用规格、工具箱、记法、关系与交换映射 | 每图完成建模、修改、撤销、刷新、导出往返；不是只换图名称 | G01、G02 |
| G04 | P2 / 待实现专用场景 | 对象、通信、复合结构、交互概览等剩余 UML 专用编辑器，逐图立项 | 每张图单独定义语义用例与支持边界，达标后开放入口 | G03 |
| G05 | P0 / 需增强 | 受控重构：先做替换、类型转换和移入其他容器；后做提取及流拆分 | 变更前列出影响，引用/关系/图形同步，一步撤销，无悬空对象 | G02 |
| G06 | P0 / 需增强 | 通用属性列、批量属性编辑与矩形单元格粘贴；文字/数值/枚举/引用统一校验 | 100 行数据能预览错误；失败无部分写入；一次撤销恢复整批 | G01、现有命令事务 |
| G07 | P1 / 需增强 | 智能创建并连接、隔间显隐、标签复位、按内容自动尺寸 | 选中图形可直接创建合法邻接对象；隔间设置按图保存，不改模型数据 | G02 |
| G08 | P0 / 需增强 | 项目级具名样式、类型默认样式、局部覆盖、条件图例；先支持状态/严重度规则 | 修改共享样式按规则更新；局部覆盖保留；图/表/报告配色一致 | G01；复杂条件后依赖 G12 |
| G09 | P1 / 需增强 | 项目级网格、吸附、参考线、等宽等高和快捷键选项 | 不同缩放下移动量正确；导出不包含交互辅助线；用户可开关 | G01 |
| G10 | P1 / 待实现策略层 | 元素编号方案、前缀、范围、自动编号、批量重编号、默认值策略 | 多人同时创建不重号；已有业务号不被意外覆盖；重编号可预览撤销 | G21 的并发约束 |
| G11 | P1 / 待实现完整模板 | 项目模板包：目录、库引用、视图、规则、图表和报告配置 | 从模板创建两个相互独立的项目；模板版本和来源可查 | G08、G14、G18 |
| G12 | P0 / 待实现通用层 | 受限结构化查询：属性条件、AND/OR、关系遍历、集合与范围；前后端共用查询定义 | 同一查询在搜索、表格、矩阵和报告得到同一批对象；有超时/范围控制 | G01、G02 |
| G13 | P1 / 待实现 | 智能包/书签集合：静态加入+查询得到的动态成员，独立于所有权 | 修改对象属性后按明确刷新策略更新成员；不改变 UML ownerId；可作为矩阵范围 | G12 |
| G14 | P0 / 需增强 | 可配置规则与规则集；首版使用受限表达式，提供级别、作用域、说明、定位和发布门槛 | 用户创建“端口必须指定接口类型”等规则；规则版本随基线；有解释和修复入口 | G02、G12 |
| G15 | P1 / 需增强 | Suspect Links：跟踪需求关键字段变化、关系失效、确认/清除记录 | 需求变化触发待复核项；按版本确认并留理由；对象删除仍能看旧关系影响 | G14、G19、G20 |
| G16 | P1 / 需增强 | 自定义指标表、覆盖趋势与阈值 | 对同一基线重复计算一致；关系覆盖、测试结果、缺证据分别统计 | G12、G14 |
| G17 | P0 / 需增强 | 共享库语义引用：首版只读、固定基线，供类型引用/图形显示/校验使用 | 项目 A 的端口使用库 B 类型；升级 B 前可预览影响；未升级 A 保持旧版本语义 | G02、稳定外部引用标识 |
| G18 | P1 / 需增强 | 项目依赖图、Profile 版本与依赖包发布、缺失引用诊断、升级迁移 | 缺库/循环依赖/不兼容 Profile 可解释；升级不静默丢失标签和类型 | G17 |
| G19 | P0 / 需增强 | 字段级三方合并、逐条冲突处理、Notation 差异条目 | 两人修改同对象不同字段自动合并；同字段冲突逐项选择；移动/缩放/样式差异可查 | G01、统一差异模型 |
| G20 | P1 / 需增强 | 元素/关系/图形历史和持久审计：操作者、时间、字段、原因与关联评审 | 从对象看到变更链；基线和回滚有完整来源；权限过滤一致 | G19、持久化变更记录 |
| G21 | P0 / 需增强/待验证 | 并发正确性：包锁竞争、图编辑范围、版本冲突、草稿恢复和断线重连；先补可靠性再细化锁 | 两人并发操作不覆盖；被拒绝编辑不丢草稿；撤权、离线、重连均有自动化用例 | G01 |
| G22 | P1 / 需增强 | 评审待办与消息、审批状态、通知和处理期限；不重做现有批注功能 | 提交→指派→修订→复核→发布可追踪；可从通知定位对象及评审版本 | G20、G21 |
| G23 | P0 / 需增强/待验证 | 标准 XMI/Profile 互操作；先支持约定的 UML/SysML 子集、跨文件引用、丢失项报告 | MagicDraw→Scofen→MagicDraw 真实样本往返；输出逐项保真/降级/不支持报告 | G01、G02；早期先做技术验证 |
| G24 | P1 / 需增强 | ReqIF 类型化属性、关系、富文本/附件、稳定外部 ID 与增量同步预览 | 同一样本导入导出不丢约定字段；再次导入识别更新、删除和冲突 | G06、G23 的交换契约 |
| G25 | P0 / 需增强 | 可配置交付模板；先 DOCX 需求/架构报告及 XLSX 表格，固定基线输入 | 目录、章节、图、表、差异、证据来自同一基线；当前项目继续修改不改变旧报告 | G01、G19 |
| G26 | P1 / 需增强 | 选区图像、批量分页/图册、输出尺度和可追溯链接；复用现有 SVG/PNG/图归档 | 大图分页可读；中文字体、图标、线型和链接在约定输出格式正确 | G08、G25 |
| G27 | P1 / 需增强 | 版本化公开 API、SDK、服务账号、事务批处理、事件钩子和受限宏/模型转换基础 | 文档与示例可独立运行；批量变更可预览和撤销；越权/超时不产生半批数据 | G12、G14、G20 |
| G28 | P2 / 需增强为执行引擎 | 行为仿真专项：活动 token/对象流、层次状态/事件、交互、断点和结果模型 | 并发分支汇合、带数据守卫、层次状态与事件顺序有确定结果；结果可绑定基线 | G02、G14、执行语义技术验证 |
| G29 | P2 / 需增强为求解平台 | 参数求解专项：单位量纲/换算、联立约束、求解器接口和结果保存 | 单位不兼容被识别；选定联立方程样例可解；输入、求解器和结果可追溯 | G02、G18、G28 的结果契约 |
| G30 | P2 / 待实现 | 代码工程：按客户场景先选 Java/C++/DDL 一种，含生成、逆向和更新预览 | 一份模型与一份源码双向变更后按支持范围合并；手写代码受到保护 | G03、G23、G27 |
| G31 | P0 / 待验证并增强 | 大模型基准与改造：先建 1 万元素/300 图/20 会话目标负载，分析全量快照、查询、校验、布局和导出 | 在约定机器与网络上给出打开/搜索/编辑/布局 P95 和峰值内存；先达试点指标，再扩规模 | G01；与各里程碑持续执行 |
| G32 | P2 / 待验证后专项 | 领域语言与工具连接器分别拆子项目：UAF/DoDAF 完整语义、DOORS/ALM、PLM、FMU 等按需求选择 | 每个子项目都有范围、映射、冲突/删除策略与真实工具验收；模板和甘特图不算领域标准完整支持 | G18、G23、G27；需客户样本 |

**实施顺序与里程碑**

建议按两名研发、一名测试、产品/建模专家定期参与估算；以下为粗排，起算点是正式投入日。每阶段结束发布可验收版本，复盘后再锁定下一阶段。完整 32 项并不全部包含在首轮工期内。

| 阶段 | 预计时长 | 本阶段重点 | 可评审交付与通过条件 |
| --- | --- | --- | --- |
| M0：基线与风险验证 | 1 周 | G01、G31 基准；G23 交换技术验证；明确 G02/G17 的语义与引用契约 | 20 个黄金用例目录、能力状态矩阵、真实外部样本初次导入报告、性能基线。至少拿到一个客户工程模型和一个 MagicDraw 导出样本 |
| M1：编辑与显示一致性 | 2–3 周 | G06、G08 的首版；G02 首批语义检查；G05 变更预览框架 | 批量编辑原子提交、共享样式/局部覆盖、类型与引用校验；自动布局只改预定表示字段。树/图/表/刷新/撤销/导出一致 |
| M2：查询与质量规则 | 3–4 周 | G12、G14 首版；G13 基础；G15 原型 | 统一查询条件可被视图和规则复用；用户能定义规则并定位问题；需求变化能产生待复核项。首期不承诺完整 OCL |
| M3：复用与协作版本 | 3–4 周 | G17 只读语义引用、G19 字段合并、G21 可靠性；G20 必要变更记录 | 跨项目类型引用锁定版本；不同字段并发自动合并；同字段冲突逐项处理；断线和撤权不导致覆盖或草稿丢失 |
| M4：交换与成果交付 | 3–4 周 | G23 约定子集、G25 两类模板；G24 的高频字段 | 完成约定子集的真实跨工具往返和丢失项报告；从固定基线生成 DOCX/XLSX；扩展格式以样本结果决定 |
| M5：专用 UML 图与收敛 | 3–5 周 | G03 首批类/组件/部署场景；G05 首批重构；G31 全链路回归 | 选定 UML 工程用例完成端到端；重构不破坏引用；完成试点并发布能力支持清单和规模上限 |

上述首轮为约 **15–21 周**，交付的是选定 P0 能力与部分 P1 的可用子集，不表示全部达到 MagicDraw 对等水平。若仅一名研发，应先按 M0→M1→M2 交付，再据实际速度重排；不把新增人手简单当作工期等比例缩短。

G04、G28、G29、G30、G32 属于后续专项。仿真、代码工程、完整领域语言分别先做约两周的技术验证与范围确认，再估算正式研发。大模型改造、跨工具适配和 Profile 兼容性的不确定性最高，M0 的样本结果可能调整后续顺序。

首轮之外的 G07/G09/G10/G11/G16/G18/G22/G26/G27 等，应按试点频率插入迭代或另排增强版本，不为凑齐菜单一次铺开。

**建议最先落实的五件事**

1. 固定当前已发布版本的能力矩阵与黄金样例，保护复制粘贴、泳道、缩放、路由和布局样式这些已交付功能。
2. 先用一个真实 MagicDraw 项目做交换验证，输出实际丢失项；尽早判断当前模型表达与 XMI 映射需要改到什么程度。
3. 补统一的批量属性编辑与样式规则，使树、图、表和交付件的显示及写入保持一致。
4. 建立查询/规则共用基础，随后做智能集合、质量检查和需求变更复核，避免每个页面另写一套筛选和推导。
5. 把共享库升级为可用于类型引用的模型复用，并同时补字段级合并和并发场景验收。

**统一验收与验收数据**

每个新增能力至少覆盖：合法/非法模型、单人/双人冲突、撤销重做、刷新/重启持久化、只读/撤权、基线对比、输出结果与中文显示。带数据迁移的功能先用旧版本快照回载验证；跨工具功能必须保留工具版本、输入、输出、映射与丢失项。

性能目标为项目验收目标，不是当前能力声明。M0 在固定硬件和网络条件下确定首个目标集，建议从 1 万元素、300 张图、20 在线会话开始，记录项目打开、属性保存、搜索、矩阵、布局和报告的 P95。路由 Worker 或矩阵分页已经存在，但不能替代整项目规模测试。

需求、架构和验证样例应使用同一组对象：先在需求表导入，建立 BDD/IBD 与行为，再建立满足/验证关系，记录测试证据，评审批注并发布基线，随后修改需求、分析影响、创建分支合并，最后生成报告和跨工具交换。用这一条工程链路验证产品能力，避免每个入口独立演示都成功、组合后却不能使用。

**建议建立的工作包**

| 工作包 | 核心负责人职责 | 交付物 |
| --- | --- | --- |
| 模型内核与交换 | 元模型语义、外部引用、差异合并、迁移与 XMI | 语义契约、命令/API、往返测试及丢失项报告 |
| 编辑工作台与查询 | 图表编辑、属性表、样式、查询与规则交互 | 可用界面、快捷操作、同源视图和导出 |
| 质量与工程样例 | 自动化回归、建模语义用例、多人/性能测试 | 黄金样例、验收记录、支持矩阵与发布门槛 |
| 产品与领域专家 | 场景排序、支持边界、模板和客户样本 | 迭代需求、验收标准、使用说明与试点反馈 |

本报告仅新增分析与计划文档；没有将候选项视为已获准开始开发，也没有修改或发布产品代码。
