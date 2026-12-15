package com.scofen.model.web.project;

import com.scofen.model.core.ModelQuery;
import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.ModelSnapshot;
import org.springframework.stereotype.Component;
import java.util.*;

@Component
final class ProjectQueries {
    static final String QUERY = "engineering-query", COLLECTION = "engineering-collection";
    record Definition(String id, String name, ModelQuery.Spec spec) {}
    record Collection(String id, String name, String queryId, List<String> staticIds) {}
    record Members(Collection definition, ModelQuery.Result result, List<String> missingStaticIds) {}
    private final ProjectRecords records;
    ProjectQueries(ProjectRecords records) { this.records = records; }
    List<Definition> queries(String project) {
        return records.list(project, QUERY, Definition.class).stream().sorted(Comparator.comparing(Definition::name)).toList();
    }
    List<Collection> collections(String project) {
        return records.list(project, COLLECTION, Collection.class).stream().sorted(Comparator.comparing(Collection::name)).toList();
    }
    Definition save(String project, Definition input, ModelSnapshot snapshot) {
        if (input == null || input.spec() == null) throw new ValidationException("请定义查询条件");
        new ModelQuery(snapshot).run(input.spec(), 1);
        var saved = new Definition(identifier(input.id()), name(input.name()), input.spec());
        if (queries(project).stream().anyMatch(item -> !item.id().equals(saved.id()) && item.name().equals(saved.name()))) throw new ValidationException("查询名称已存在");
        records.save(project, QUERY, saved.id(), saved);
        return saved;
    }
    Collection save(String project, Collection input, ModelSnapshot snapshot) {
        if (input == null || input.staticIds() != null && input.staticIds().size() > 20_000) throw new ValidationException("智能包内容无效");
        String query = input.queryId() == null ? "" : input.queryId();
        if (!query.isBlank()) get(project, query);
        var byId = new HashSet<>(snapshot.elements().stream().map(element -> element.id()).toList());
        var ids = input.staticIds() == null ? List.<String>of() : input.staticIds().stream().distinct().toList();
        if (!byId.containsAll(ids)) throw new ValidationException("智能包中包含不存在的模型对象");
        var saved = new Collection(identifier(input.id()), name(input.name()), query, ids);
        if (collections(project).stream().anyMatch(item -> !item.id().equals(saved.id()) && item.name().equals(saved.name()))) throw new ValidationException("智能包名称已存在");
        records.save(project, COLLECTION, saved.id(), saved);
        return saved;
    }
    Members members(String project, String id, ModelSnapshot snapshot, int limit) {
        var collection = records.find(project, COLLECTION, ProjectWorkflow.uuid(id), Collection.class)
                .orElseThrow(() -> new ValidationException("智能包不存在"));
        if (limit < 1 || limit > 20_000) throw new ValidationException("返回条数无效");
        Set<String> existing = new HashSet<>(snapshot.elements().stream().map(element -> element.id()).toList());
        Set<String> ids = new LinkedHashSet<>(collection.staticIds().stream().filter(existing::contains).toList());
        if (!collection.queryId().isBlank()) ids.addAll(new ModelQuery(snapshot).select(get(project, collection.queryId()).spec()));
        return new Members(collection, new ModelQuery.Result(snapshot.revision(), ids.stream().limit(limit).toList(), ids.size(), ids.size() > limit),
                collection.staticIds().stream().filter(item -> !existing.contains(item)).toList());
    }
    Definition get(String project, String id) {
        return records.find(project, QUERY, ProjectWorkflow.uuid(id), Definition.class).orElseThrow(() -> new ValidationException("查询不存在"));
    }
    void removeQuery(String project, String id) {
        if (collections(project).stream().anyMatch(item -> id.equals(item.queryId()))) throw new ValidationException("查询仍被智能包使用，请先修改智能包");
        records.delete(project, QUERY, ProjectWorkflow.uuid(id));
    }
    void removeCollection(String project, String id) { records.delete(project, COLLECTION, ProjectWorkflow.uuid(id)); }
    static String identifier(String id) { return id == null || id.isBlank() ? UUID.randomUUID().toString() : ProjectWorkflow.uuid(id); }
    static String name(String name) {
        if (name == null || name.trim().isEmpty() || name.length() > 120) throw new ValidationException("名称长度须为 1 至 120 字");
        return name.trim();
    }
}
