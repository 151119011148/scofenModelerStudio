package com.scofen.model.web.workspace;

import com.scofen.model.core.ProjectRoot;
import com.scofen.model.core.SnapshotCodec;
import com.scofen.model.metamodel.Diagram;
import com.scofen.model.metamodel.DiagramKind;
import com.scofen.model.metamodel.ModelSnapshot;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.GZIPInputStream;

/** 示例只读取随服务发布的固定快照，不访问原工程、用户目录或编辑历史。 */
final class SampleProjects {
    record Example(String id, String name, String description, String language, List<DiagramKind> diagrams) {}

    record Template(Example info, ModelSnapshot model) {
        ModelSnapshot copy(String name) {
            var elements = model.elements().stream()
                    .map(e -> ProjectRoot.ID.equals(e.id()) ? e.withName(name) : e)
                    .toList();
            return new ModelSnapshot(1, elements, model.relationships(), model.diagrams(), model.notations());
        }
    }

    static final List<Template> CATALOG = List.of(
            load("saas", "从业务领域划分出发，查看身份与组织、商品与权益、交易与履约等领域的需求、用例、流程和接口设计。"),
            load("civil615", "查看民机平台从客户端到应用服务、建模服务和数据层的技术架构。副本包含系统上下文、需求分解等 10 张空白模板图。"));

    private static Template load(String id, String description) {
        String path = "/examples/" + id + ".json.gz";
        try (var resource = SampleProjects.class.getResourceAsStream(path)) {
            if (resource == null) throw new IllegalStateException("缺少示例模型 " + id);
            try (var input = new GZIPInputStream(resource)) {
                var model = SnapshotCodec.fromJson(new String(input.readAllBytes(), StandardCharsets.UTF_8));
                var root = model.elements().stream().filter(e -> ProjectRoot.ID.equals(e.id())).findFirst().orElseThrow();
                var kinds = model.diagrams().stream().map(Diagram::kind).toList();
                return new Template(new Example(id, root.name(), description, "SysML", kinds), model);
            }
        } catch (IOException ex) {
            throw new UncheckedIOException("无法读取示例模型 " + id, ex);
        }
    }

    private SampleProjects() {}
}
