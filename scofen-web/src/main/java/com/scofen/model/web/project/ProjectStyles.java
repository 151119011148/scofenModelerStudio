package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import java.util.*;

/** Shared styles remain defaults. They never get written into a notation's local override. */
@Component
final class ProjectStyles {
    static final String KIND = "engineering-style";
    record Definition(String id, String name, String target, String parentId, ModelQuery.Spec scope,
                      Map<String, String> style, Integer priority, Boolean enabled) {
        Definition { priority = priority == null ? 0 : priority; enabled = enabled == null || enabled; }
    }
    record Resolved(long revision, Map<String, Map<String, String>> nodes, Map<String, Map<String, String>> edges,
                    Map<String, Map<String, String>> frames,List<Legend> legends) {}
    record Legend(String id,String name,String target,Map<String,String> style,List<String> members) {}
    private static final Map<String, Set<String>> KEYS = Map.of(
            "node", Set.of("fill", "stroke", "strokeWidth", "strokeDash", "fontColor", "fontSize", "fontWeight", "textAlign", "fillOpacity"),
            "edge", Set.of("lineColor", "lineWidth", "lineDash", "labelFontSize", "fontColor"),
            "frame", Set.of("frameBorder", "frameBorderWidth", "frameKindColor", "frameText", "frameFontSize"));
    private final ProjectRecords records;
    ProjectStyles(ProjectRecords records) { this.records = records; }
    List<Definition> list(String project) {
        return records.list(project, KIND, Definition.class).stream().sorted(Comparator.comparingInt(Definition::priority).thenComparing(Definition::id)).toList();
    }
    synchronized Definition save(String project, Definition input, ModelSnapshot model) {
        if (input == null || !KEYS.containsKey(Objects.toString(input.target(), "")) || input.style() == null || !KEYS.get(input.target()).containsAll(input.style().keySet())) {
            throw new ValidationException("样式类型或属性无效");
        }
        if (input.priority() < -1000 || input.priority() > 1000) throw new ValidationException("样式优先级须在 -1000 至 1000 之间");
        try { NotationStyle.validate(input.style()); } catch (IllegalArgumentException ex) { throw new ValidationException(ex.getMessage()); }
        var saved = new Definition(ProjectQueries.identifier(input.id()), ProjectQueries.name(input.name()), input.target(),
                input.parentId() == null ? "" : input.parentId(), input.scope(), Map.copyOf(input.style()), input.priority(), input.enabled());
        List<Definition> definitions = new ArrayList<>(list(project)); definitions.removeIf(item -> item.id().equals(saved.id())); definitions.add(saved);
        if (definitions.size() > 100) throw new ValidationException("项目样式最多 100 项");
        if (definitions.stream().anyMatch(item -> !item.id().equals(saved.id()) && item.name().equals(saved.name()))) throw new ValidationException("样式名称已存在");
        resolve(model, definitions);
        records.save(project, KIND, saved.id(), saved); return saved;
    }
    void remove(String project, String id) {
        if (list(project).stream().anyMatch(item -> id.equals(item.parentId()))) throw new ValidationException("样式仍被其他样式继承");
        records.delete(project, KIND, ProjectWorkflow.uuid(id));
    }
    Resolved resolve(String project, ModelSnapshot model) { return resolve(model, list(project)); }
    Resolved resolve(ModelSnapshot model, List<Definition> definitions) {
        Map<String, Definition> byId = new HashMap<>(); definitions.forEach(item -> byId.put(item.id(), item));
        Map<String, Map<String, String>> nodes = new LinkedHashMap<>(), edges = new LinkedHashMap<>(), frames = new LinkedHashMap<>();
        List<Legend> legends=new ArrayList<>();
        if (definitions.isEmpty()) return new Resolved(model.revision(), nodes, edges, frames,legends);
        var query = new ModelQuery(model);
        var sorted = definitions.stream().sorted(Comparator.comparingInt(Definition::priority).thenComparing(Definition::id)).toList();
        for (var definition : sorted) {
            var style = inherited(definition, byId, new HashSet<>());
            if (!definition.enabled()) continue;
            var scope = definition.scope() == null ? ModelQuery.Spec.all() : definition.scope();
            if (scope.types() != null && scope.types().stream().anyMatch(value -> value == null || value.isBlank())) throw new ValidationException("样式范围类型不可为空");
            if (definition.target().equals("node")) {
                var members=query.select(scope);for (String id : members) merge(nodes, id, style);
                legends.add(new Legend(definition.id(),definition.name(),definition.target(),Map.copyOf(style),List.copyOf(members)));
                continue;
            }
            if (scope.traverse() != null || scope.setOperation() != null && !scope.setOperation().isBlank()) throw new ValidationException("连线和图框样式目前使用属性条件及包范围，请移除关系遍历和集合运算");
            ModelQuery.validateExpression(scope.where(), 0);
            Set<String> owners = scope.scopeIds() == null || scope.scopeIds().isEmpty() ? null
                    : query.select(new ModelQuery.Spec(null, scope.scopeIds(), null));
            if (definition.target().equals("edge")) for (var relation : model.relationships()) {
                Map<String, Object> properties = new LinkedHashMap<>(relation.properties()); properties.put("sourceId", relation.sourceId()); properties.put("targetId", relation.targetId());
                var element = new ModelElement(relation.id(), relation.type(), relation.name(), relation.stereotypes(), relation.ownerId(), relation.documentation(), relation.taggedValues(), null, properties);
                if (owners != null && !owners.contains(relation.ownerId()) && !owners.contains(relation.sourceId())) continue;
                if (matchesType(scope, relation.type()) && query.matches(element, scope.where())) merge(edges, relation.id(), style);
            }
            if (definition.target().equals("frame")) for (var diagram : model.diagrams()) {
                var element = ModelElement.of(diagram.id(), diagram.kind().code(), diagram.name(), diagram.ownerId()).withProperty("kind", diagram.kind().code());
                if (owners != null && !owners.contains(diagram.ownerId())) continue;
                if (matchesType(scope, diagram.kind().code()) && query.matches(element, scope.where())) merge(frames, diagram.id(), style);
            }
        }
        return new Resolved(model.revision(), nodes, edges, frames,legends);
    }
    private static boolean matchesType(ModelQuery.Spec scope, String type) {
        return scope.types() == null || scope.types().isEmpty() || scope.types().stream().anyMatch(value -> value.replace("_", "").equalsIgnoreCase(type.replace("_", "")));
    }
    private static void merge(Map<String, Map<String, String>> result, String id, Map<String, String> style) {
        var values = new LinkedHashMap<>(result.getOrDefault(id, Map.of())); values.putAll(style); result.put(id, Map.copyOf(values));
    }
    private static Map<String, String> inherited(Definition item, Map<String, Definition> definitions, Set<String> visited) {
        if (!visited.add(item.id()) || visited.size() > 16) throw new ValidationException("样式继承存在循环或超过 16 层");
        Map<String, String> result = new LinkedHashMap<>();
        if (item.parentId() != null && !item.parentId().isBlank()) {
            var parent = definitions.get(item.parentId());
            if (parent == null || !parent.target().equals(item.target())) throw new ValidationException("父样式不存在或类型不同");
            result.putAll(inherited(parent, definitions, visited));
        }
        result.putAll(item.style()); return result;
    }
}
