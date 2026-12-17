package com.scofen.model.web.workspace;

import com.scofen.model.core.CommandExecutor;
import com.scofen.model.core.InMemoryModelRepository;
import com.scofen.model.core.ProjectRoot;
import com.scofen.model.core.ValidationEngine;
import com.scofen.model.metamodel.Diagram;
import com.scofen.model.metamodel.DiagramKind;
import com.scofen.model.metamodel.ExtensionLibrary;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** 示例不是工作空间项目。预览和副本均来自隔离构建的同一版只读模型。 */
final class SampleProjects {
    record Example(String id, String name, String description, String language, List<DiagramKind> diagrams) {}

    static final List<Example> CATALOG = List.of(
            new Example("vehicle", "车载动力系统工程模型", "从整车控制器、电池和驱动电机出发，查看续航需求、验证用例与控制逻辑。",
                    "SysML", List.of(DiagramKind.BDD, DiagramKind.REQ, DiagramKind.PKG, DiagramKind.IBD,
                    DiagramKind.PAR, DiagramKind.UC, DiagramKind.ACT, DiagramKind.SEQ, DiagramKind.STM, DiagramKind.PROFILE)),
            new Example("charging", "充电交互与鉴权", "沿着用户、充电桩和电池管理系统之间的消息，跟踪鉴权与充电会话。",
                    "SysML", List.of(DiagramKind.SEQ, DiagramKind.UC, DiagramKind.ACT)),
            new Example("orders", "订单服务架构", "从订单与订单项的关系，查看服务接口、组件依赖和服务器部署。",
                    "UML", List.of(DiagramKind.CLASS, DiagramKind.COMPONENT, DiagramKind.DEPLOYMENT)));

    private static final class Source {
        static final ModelSnapshot MODEL = build();
        private static ModelSnapshot build() {
            var executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), patch -> {});
            BuiltInModel.populate(executor);
            BuiltInModel.arrangeExamples(executor);
            return executor.snapshot();
        }
    }

    static ModelSnapshot instantiate(Example example, String name) {
        var source = Source.MODEL;
        List<Diagram> diagrams = example.diagrams().stream()
                .map(kind -> source.diagrams().stream().filter(d -> d.kind() == kind).findFirst().orElseThrow())
                .toList();
        Set<String> diagramIds = new HashSet<>();
        Set<String> ids = new HashSet<>(ExtensionLibrary.subtreeIds(source.elements()));
        ids.add(ProjectRoot.ID);
        for (Diagram diagram : diagrams) {
            diagramIds.add(diagram.id());
            ids.addAll(diagram.elementIds());
            if (diagram.ownerId() != null) ids.add(diagram.ownerId());
        }
        // 类图中的操作参数并非独立图形，需随操作一并保留。
        if (example.diagrams().contains(DiagramKind.CLASS)) ids.add("uml-amount");
        int size;
        do {
            size = ids.size();
            for (ModelElement element : source.elements()) {
                if (ids.contains(element.id()) && element.ownerId() != null) ids.add(element.ownerId());
            }
        } while (ids.size() != size);
        var elements = source.elements().stream().filter(e -> ids.contains(e.id())).map(e -> {
            if (ProjectRoot.ID.equals(e.id())) return e.withName(name);
            if (example.language().equals("UML")) {
                if ("pkg-1".equals(e.id())) return e.withName("订单系统");
                if ("pkg-ctrl".equals(e.id())) return e.withName("订单服务");
            }
            return e;
        }).toList();
        return new ModelSnapshot(1, elements,
                source.relationships().stream().filter(r -> ids.contains(r.sourceId()) && ids.contains(r.targetId())).toList(),
                diagrams, source.notations().stream().filter(n -> diagramIds.contains(n.diagramId())).toList());
    }

    private SampleProjects() {}
}
