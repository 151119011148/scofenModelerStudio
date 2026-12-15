# 真实外部交换样本

样本来自 [NIST Discrete Event Logistics Systems](https://github.com/usnistgov/DiscreteEventLogisticsSystems)。其说明列出MagicDraw/SysML工程、依赖的模型库以及可供其他工具导入的XML模型。样本许可允许使用、修改及分发，要求保留完整声明并致谢NIST；本仓库保留 [原始许可](../tools/verify/fixtures/nist/LICENSE.md)。项目使用不代表NIST推荐或认可本产品。

固定提交：`7b09a59fc7e900177524f06f8a42dcc3d3c1aced`。使用 [下载与校验脚本](../tools/verify/fetch-exchange-corpus.ps1)获取原始数据；不依赖master后续变化。

| 文件 | SHA-256 |
| --- | --- |
| CommodityFlowNetwork.xml | 0BFE4B59F2C985C8B1C1C84F6C4E73EE9122537519384DE34173AEFEC263DB87 |
| DiscreteEventLogisticsSystems.xml | C6D4F068230681162A3215EF59E010653A7D024BB68B3F77AB5D174A554B525A |

README说明模型最初创建于MagicDraw18.5SP1/SysML1.4。下载的CommodityFlowNetwork.xml自身导出头记录MagicDraw UML19.0 v9，验证记录以文件头为准。

2026-12-15首次用原适配器读取真实样本的基线：CommodityFlowNetwork读取242个元素、0关系、0图；DiscreteEventLogisticsSystems读取1546个元素、0关系、0图。类型出现错误的引用ID和大量Block回退，不能据此认定已支持真实工程。这一结果用于驱动G23修复，并非通过验收。

G23后续记录需分别保留：输入工具/文件版本，原始对象与跨文件引用统计，导入映射及降级/不支持项，Scofen内往返的支持子集，以及由MagicDraw客户端重新打开导出文件的结果。目前尚无MagicDraw客户端读回结果，不能将本产品自己的导出再导入等同于跨工具往返。
