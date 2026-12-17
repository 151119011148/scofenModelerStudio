package com.scofen.model.core;

import com.scofen.model.metamodel.Diagram;
import com.scofen.model.metamodel.DiagramKind;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ExtensionLibrary;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.metamodel.NodeSizeCatalog;
import com.scofen.model.metamodel.Notation;
import com.scofen.model.metamodel.NotationStyle;
import com.scofen.model.metamodel.Relationship;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * 服务端的模型真本（M0 骨架：内存权威层）。
 * 四对象分离、全局 revision、affectedIds、inverse 均在此产生；
 * 下一步接 MySQL 8.4 + Flyway 时替换本实现，Command 协议不变。
 */
public final class InMemoryModelRepository {

    public static final double NODE_WIDTH = 168.0;
    public static final double NODE_HEIGHT = 84.0;

    private static final double GRID_X = 196.0;
    private static final double GRID_Y = 128.0;

    private final Object lock = new Object();
    private long revision;
    private long sequence;
    private final Map<String, ModelElement> elements = new LinkedHashMap<>();
    private final Map<String, Relationship> relationships = new LinkedHashMap<>();
    private final Map<String, Diagram> diagrams = new LinkedHashMap<>();
    private final Map<String, Notation> notations = new LinkedHashMap<>();
    private final Map<NotationKey, String> primaryIds = new LinkedHashMap<>();

    private record NotationKey(String diagramId, String elementId) {
        NotationKey(Notation notation) {
            this(notation.diagramId(), notation.elementId());
        }
    }

    public long revision() {
        synchronized (lock) {
            return revision;
        }
    }

    /**
     * 用持久化层回载的快照整体替换内存态（启动恢复或测试注入）。
     * 替换是原子且同步的，不会与正在进行的 apply 交错。
     */
    public void load(ModelSnapshot snapshot) {
        synchronized (lock) {
            this.revision = snapshot.revision();
            this.sequence = snapshot.revision();
            this.elements.clear();
            snapshot.elements().forEach(element -> elements.put(element.id(), element));
            this.relationships.clear();
            snapshot.relationships().forEach(relation -> relationships.put(relation.id(), relation));
            this.diagrams.clear();
            snapshot.diagrams().forEach(diagram -> diagrams.put(diagram.id(), diagram));
            this.notations.clear();
            primaryIds.clear();
            recoverMovedNotations(snapshot.notations()).forEach(this::putNotation);
        }
    }

    public ModelSnapshot snapshot() {
        synchronized (lock) {
            return new ModelSnapshot(revision,
                    new ArrayList<>(elements.values()),
                    new ArrayList<>(relationships.values()),
                    new ArrayList<>(diagrams.values()),
                    new ArrayList<>(notations.values()));
        }
    }

    public Optional<ModelElement> findElement(String id) {
        synchronized (lock) {
            return Optional.ofNullable(elements.get(id));
        }
    }

    public Optional<Diagram> findDiagram(String id) {
        synchronized (lock) {
            return Optional.ofNullable(diagrams.get(id));
        }
    }

    /** 记法样式命令按 id 定位记法；记法 id 由 diagramId + elementId 生成，前端不自行拼。 */
    public Optional<Notation> findNotation(String id) {
        synchronized (lock) {
            return Optional.ofNullable(notations.get(id));
        }
    }

    /** 关系与元素共用同一命名空间外的 id 空间，属性写入需要按 id 先查元素再查关系。 */
    public Optional<Relationship> findRelationship(String id) {
        synchronized (lock) {
            return Optional.ofNullable(relationships.get(id));
        }
    }

    public List<ModelElement> elements() {
        return snapshot().elements();
    }

    public Collection<Relationship> relationships() {
        return snapshot().relationships();
    }

    public boolean elementExists(String id) {
        return findElement(id).isPresent();
    }

    public List<Diagram> diagramsReferencing(String elementId) {
        return snapshot().diagrams().stream().filter(d -> d.elementIds().contains(elementId)).toList();
    }

    public Patch apply(Command cmd) {
        synchronized (lock) {
            List<Change> changes = new ArrayList<>();
            List<String> affected = new ArrayList<>();
            Command inverse;

            switch (cmd.type()) {
                case CommandExecutor.APPLY_SNAPSHOT -> {
                    ModelSnapshot expected = (ModelSnapshot) cmd.payload().get("before");
                    ModelSnapshot next = (ModelSnapshot) cmd.payload().get("after");
                    ModelSnapshot current = snapshot();
                    if (!expected.elements().equals(current.elements())
                            || !expected.relationships().equals(current.relationships())
                            || !expected.diagrams().equals(current.diagrams())
                            || !expected.notations().equals(current.notations())) {
                        throw new ValidationException("模型在此操作之后已变更，无法直接撤销或重做整批修改");
                    }
                    replaceObjects("element", elements, next.elements(), ModelElement::id, changes);
                    replaceObjects("relationship", relationships, next.relationships(), Relationship::id, changes);
                    replaceObjects("diagram", diagrams, next.diagrams(), Diagram::id, changes);
                    replaceObjects("notation", notations, recoverMovedNotations(next.notations()), Notation::id, changes);
                    primaryIds.clear();
                    notations.values().forEach(this::indexPrimary);
                    changes.forEach(change -> affected.add(change.id()));
                    inverse = CommandExecutor.snapshotCommand(revision, "snapshot:inverse", snapshot(), current);
                }
                case "CREATE_ELEMENT" -> {
                    String id = cmd.str("id");
                    if (elements.containsKey(id)) {
                        throw new ValidationException("Element already exists: " + id);
                    }
                    ModelElement element = new ModelElement(id, cmd.str("type"), cmd.str("name"),
                            cmd.strList("stereotypes"), blankToNull(cmd.str("ownerId")),
                            orEmpty(cmd.str("documentation")), strMap(cmd.payload(), "taggedValues"), blankToNull(cmd.str("xmiId")),
                            objectMap(cmd.payload(), "properties"));                    elements.put(id, element);
                    changes.add(new Change("add", "element", id, null, element));
                    affected.add(id);

                    String diagramId = cmd.str("diagramId");
                    if (hasText(diagramId)) {
                        Diagram before = requireDiagram(diagramId);
                        List<String> refs = new ArrayList<>(before.elementIds());
                        refs.add(id);
                        Diagram after = withRefs(before, refs);
                        diagrams.put(diagramId, after);
                        changes.add(new Change("update", "diagram", diagramId, before, after));
                        affected.add(diagramId);
                        // 拖放落位：命令自带坐标时由服务端一次性写入 Notation，
                        // 避免「CREATE_ELEMENT + MOVE_NOTATION」两条命令引发的 baseRevision 竞态。
                        Notation notation = hasPosition(cmd)
                                ? placedNotation(diagramId, id, before.kind(), element.type(),
                                        cmd.decimal("x"), cmd.decimal("y"))
                                : defaultNotation(diagramId, id, before.kind(), element.type(), refs.size() - 1);
                        Map<String, String> style = NotationStyle.fromPropertyValue(cmd.payload().get("style"));
                        if (!style.isEmpty()) {
                            notation = new Notation(notation.id(), diagramId, id, notation.x(), notation.y(),
                                    notation.width(), notation.height(), NotationStyle.merge(Map.of(), style, false));
                        }
                        putNotation(notation);
                        changes.add(new Change("add", "notation", notation.id(), null, notation));
                        affected.add(notation.id());
                    }
                    inverse = Command.of("DELETE_ELEMENT", revision, id + ":inverse", Map.of("id", id));
                }
                case "RENAME_ELEMENT" -> {
                    String id = cmd.str("id");
                    ModelElement before = requireElement(id);
                    ModelElement after = before.withName(cmd.str("name"));
                    elements.put(id, after);
                    changes.add(new Change("update", "element", id, before, after));
                    affected.add(id);
                    for (Diagram diagram : diagrams.values()) {
                        if (diagram.elementIds().contains(id)) {
                            affected.add(diagram.id());
                        }
                    }
                    inverse = Command.of("RENAME_ELEMENT", revision, id + ":inverse",
                            Map.of("id", id, "name", before.name()));
                }
                case "UPDATE_DOCUMENTATION" -> {
                    String id = cmd.str("id");
                    ModelElement before = requireElement(id);
                    ModelElement after = before.withDocumentation(cmd.str("documentation"));
                    elements.put(id, after);
                    changes.add(new Change("update", "element", id, before, after));
                    affected.add(id);
                    inverse = Command.of("UPDATE_DOCUMENTATION", revision, id + ":inverse",
                            Map.of("id", id, "documentation", orEmpty(before.documentation())));
                }
                case "MOVE_REQUIREMENT" -> {
                    ModelElement before = requireElement(cmd.str("id"));
                    ModelElement after = before.withOwnerId(cmd.str("ownerId"));
                    elements.put(after.id(), after);
                    changes.add(new Change("update", "element", after.id(), before, after));
                    affected.add(after.id());
                    inverse = Command.of("MOVE_REQUIREMENT", revision, after.id() + ":owner:inverse",
                            Map.of("id", after.id(), "ownerId", before.ownerId()));
                }
                case "UPDATE_PROPERTY" -> {
                    String id = cmd.str("id");
                    String key = cmd.str("key");
                    boolean remove = Boolean.TRUE.equals(cmd.payload().get("remove"));
                    Object value = remove ? null : cmd.payload().get("value");

                    // 关系与元素同为模型对象：先按元素 id 找，找不到再按关系 id 找。
                    Relationship relationBefore = relationships.get(id);
                    if (relationBefore != null) {
                        Object oldValue = relationBefore.property(key);
                        Relationship relationAfter = relationBefore.withProperty(key, value);
                        relationships.put(id, relationAfter);
                        changes.add(new Change("update", "relationship", id, relationBefore, relationAfter));
                        affected.add(id);
                        affected.add(relationBefore.sourceId());
                        affected.add(relationBefore.targetId());
                        Map<String, Object> inversePayload = new LinkedHashMap<>();
                        inversePayload.put("id", id);
                        inversePayload.put("key", key);
                        if (oldValue == null) {
                            inversePayload.put("remove", Boolean.TRUE);
                        } else {
                            inversePayload.put("value", oldValue);
                        }
                        inverse = Command.of("UPDATE_PROPERTY", revision, id + ":" + key + ":inverse",
                                inversePayload);
                    } else {
                        ModelElement before = requireElement(id);
                        Object oldValue = before.property(key);
                        ModelElement after = before.withProperty(key, value);
                        elements.put(id, after);
                        changes.add(new Change("update", "element", id, before, after));
                        affected.add(id);
                        if ("name".equals(key)) {
                            for (Diagram diagram : diagrams.values()) {
                                if (diagram.elementIds().contains(id)) {
                                    affected.add(diagram.id());
                                }
                            }
                        }
                        Map<String, Object> inversePayload = new LinkedHashMap<>();
                        inversePayload.put("id", id);
                        inversePayload.put("key", key);
                        if (oldValue == null) {
                            inversePayload.put("remove", Boolean.TRUE);
                        } else {
                            inversePayload.put("value", oldValue);
                        }
                        inverse = Command.of("UPDATE_PROPERTY", revision, id + ":" + key + ":inverse",
                                inversePayload);
                    }
                }
                case "SET_MESSAGE_ORDER" -> {
                    // 序列图时间槽：一批 message 关系的 messageOrder 一次写完。
                    // 一条命令 = 一个 revision = 一个 Patch = 一步撤销，拖动重排才不会被拆成 N 步。
                    List<Map<String, Object>> rows = cmd.mapList("items");
                    List<Map<String, Object>> inverseRows = new ArrayList<>();
                    for (Map<String, Object> row : rows) {
                        String id = str(row, "id");
                        Relationship before = relationships.get(id);
                        if (before == null) {
                            throw new ValidationException("Unknown relationship: " + id);
                        }
                        boolean remove = Boolean.TRUE.equals(row.get("remove"));
                        Object oldValue = before.property("messageOrder");
                        Relationship after = before.withProperty("messageOrder", remove ? null : row.get("order"));
                        relationships.put(id, after);
                        changes.add(new Change("update", "relationship", id, before, after));
                        affected.add(id);
                        affected.add(before.sourceId());
                        affected.add(before.targetId());
                        Map<String, Object> inverseRow = new LinkedHashMap<>();
                        inverseRow.put("id", id);
                        if (oldValue == null) {
                            inverseRow.put("remove", Boolean.TRUE);
                        } else {
                            inverseRow.put("order", oldValue);
                        }
                        inverseRows.add(inverseRow);
                    }
                    inverse = Command.of("SET_MESSAGE_ORDER", revision, "messageOrder:inverse",
                            Map.of("items", inverseRows));
                }
                case "DELETE_ELEMENT" -> {
                    String rootId = cmd.str("id");
                    requireElement(rootId);
                    DeletedSubtree removed = removeSubtree(collectSubtree(rootId), changes, affected);

                    inverse = Command.of("RESTORE_SUBTREE", revision, rootId + ":inverse", Map.of(
                            "rootId", rootId,
                            "elements", removed.elements(),
                            "relationships", removed.relationships(),
                            "notations", removed.notations(),
                            "diagramRefs", removed.diagramRefs()));
                }
                case "CREATE_ELEMENTS" -> {
                    // 批量建元素：通用扩展包等系统内容用它一次落库，
                    // 只推进一次 revision、只广播一个 Patch。
                    List<Map<String, Object>> rows = cmd.mapList("elements");
                    List<String> created = new ArrayList<>();
                    for (Map<String, Object> row : rows) {
                        String id = str(row, "id");
                        if (elements.containsKey(id)) {
                            throw new ValidationException("Element already exists: " + id);
                        }
                        ModelElement element = new ModelElement(id, str(row, "type"), str(row, "name"),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                orEmpty(str(row, "documentation")), strMap(row, "taggedValues"),
                                blankToNull(str(row, "xmiId")), objectMap(row, "properties"));
                        elements.put(id, element);
                        changes.add(new Change("add", "element", id, null, element));
                        affected.add(id);
                        created.add(id);
                    }
                    inverse = Command.of("DELETE_ELEMENTS", revision, "create-elements:inverse",
                            Map.of("ids", List.copyOf(created)));
                }
                case "PASTE_ELEMENTS" -> {
                    // 粘贴 / 副本原子落库：元素、图归属、记法、批内关系一条命令完成，
                    // 逆命令是一条 DELETE_ELEMENTS（级联收回关系 / 记法 / 图归属），撤销一步回到粘贴前。
                    List<String> created = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("elements")) {
                        String id = str(row, "id");
                        ModelElement element = new ModelElement(id, str(row, "type"), str(row, "name"),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                orEmpty(str(row, "documentation")), strMap(row, "taggedValues"),
                                blankToNull(str(row, "xmiId")), objectMap(row, "properties"));
                        elements.put(id, element);
                        changes.add(new Change("add", "element", id, null, element));
                        affected.add(id);
                        created.add(id);
                    }
                    String diagramId = cmd.str("diagramId");
                    List<Map<String, Object>> notationRows = cmd.mapList("notations");
                    if (diagramId != null && !diagramId.isBlank() && !notationRows.isEmpty()) {
                        Diagram before = diagrams.get(diagramId);
                        List<String> refs = new ArrayList<>(before.elementIds());
                        for (Map<String, Object> row : notationRows) {
                            String elementId = str(row, "elementId");
                            if (!refs.contains(elementId)) {
                                refs.add(elementId);
                            }
                        }
                        Diagram after = withRefs(before, List.copyOf(refs));
                        diagrams.put(diagramId, after);
                        changes.add(new Change("update", "diagram", diagramId, before, after));
                        affected.add(diagramId);
                        for (Map<String, Object> row : notationRows) {
                            String elementId = str(row, "elementId");
                            String id = notationId(diagramId, elementId);
                            Notation notation = new Notation(id, diagramId, elementId, dbl(row, "x"), dbl(row, "y"),
                                    dbl(row, "width", NODE_WIDTH), dbl(row, "height", NODE_HEIGHT), Map.of());
                            putNotation(notation);
                            changes.add(new Change("add", "notation", id, null, notation));
                            affected.add(id);
                            affected.add(elementId);
                        }
                    }
                    for (Map<String, Object> row : cmd.mapList("relationships")) {
                        String id = str(row, "id");
                        Relationship relationship = new Relationship(id, str(row, "type"),
                                str(row, "sourceId"), str(row, "targetId"),
                                orEmpty(str(row, "name")), orEmpty(str(row, "documentation")),
                                strList(row, "stereotypes"), null,
                                strMap(row, "taggedValues"), objectMap(row, "properties"));
                        relationships.put(id, relationship);
                        changes.add(new Change("add", "relationship", id, null, relationship));
                        affected.add(id);
                        affected.add(relationship.sourceId());
                        affected.add(relationship.targetId());
                    }
                    inverse = Command.of("DELETE_ELEMENTS", revision, "paste:inverse",
                            Map.of("ids", List.copyOf(created)));
                }
                case "DELETE_ELEMENTS" -> {
                    List<String> ids = cmd.strList("ids");
                    Set<String> explicitRelationships = new LinkedHashSet<>(cmd.strList("relationshipIds"));
                    if (ids.isEmpty() && explicitRelationships.isEmpty()) {
                        throw new ValidationException("DELETE_ELEMENTS requires at least one id");
                    }
                    Set<String> subtree = new LinkedHashSet<>();
                    for (String id : ids) {
                        requireElement(id);
                        subtree.addAll(collectSubtree(id));
                    }
                    for (String id : explicitRelationships) {
                        if (!relationships.containsKey(id)) {
                            throw new ValidationException("Unknown relationship: " + id);
                        }
                    }
                    DeletedSubtree removed = removeSubtree(subtree, explicitRelationships, changes, affected);

                    inverse = Command.of("RESTORE_SUBTREE", revision, "delete-elements:inverse", Map.of(
                            "rootId", ids.isEmpty() ? explicitRelationships.iterator().next() : ids.get(0),
                            "elements", removed.elements(),
                            "relationships", removed.relationships(),
                            "notations", removed.notations(),
                            "diagramRefs", removed.diagramRefs()));
                }
                case "IMPORT_MODEL" -> {
                    // 整包替换：把导入的模型整体写进项目，只推进一次 revision、
                    // 只广播一个 Patch——逐条 CREATE_ELEMENT 会把 revision 顶高、WS 打爆。
                    //
                    // 「保留扩展包」是这里唯一的例外：通用扩展包是每个项目自带的
                    // SysML / UML 元类清单，换进来反而会让它与本项目的元模型版本脱节。
                    Set<String> keepIds = com.scofen.model.metamodel.ExtensionLibrary
                            .subtreeIds(new ArrayList<>(elements.values()));

                    // 被替换掉的内容留档，供逆命令还原。
                    List<Map<String, Object>> previousElements = new ArrayList<>();
                    List<Map<String, Object>> previousRelationships = new ArrayList<>();
                    List<Map<String, Object>> previousDiagrams = new ArrayList<>();
                    List<Map<String, Object>> previousNotations = new ArrayList<>();
                    for (ModelElement element : new ArrayList<>(elements.values())) {
                        if (keepIds.contains(element.id())) {
                            continue;
                        }
                        elements.remove(element.id());
                        previousElements.add(elementToMap(element));
                        changes.add(new Change("remove", "element", element.id(), element, null));
                        affected.add(element.id());
                    }
                    for (Relationship relation : new ArrayList<>(relationships.values())) {
                        relationships.remove(relation.id());
                        previousRelationships.add(relationshipToMap(relation));
                        changes.add(new Change("remove", "relationship", relation.id(), relation, null));
                        affected.add(relation.id());
                    }
                    for (Diagram diagram : new ArrayList<>(diagrams.values())) {
                        diagrams.remove(diagram.id());
                        previousDiagrams.add(diagramToMap(diagram));
                        changes.add(new Change("remove", "diagram", diagram.id(), diagram, null));
                        affected.add(diagram.id());
                    }
                    for (Notation notation : new ArrayList<>(notations.values())) {
                        removeNotation(notation.id());
                        previousNotations.add(notationToMap(notation));
                        changes.add(new Change("remove", "notation", notation.id(), notation, null));
                        affected.add(notation.id());
                    }

                    for (Map<String, Object> row : cmd.mapList("elements")) {
                        String id = str(row, "id");
                        ModelElement element = new ModelElement(id, str(row, "type"), str(row, "name"),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                orEmpty(str(row, "documentation")), strMap(row, "taggedValues"),
                                blankToNull(str(row, "xmiId")), objectMap(row, "properties"));
                        elements.put(id, element);
                        changes.add(new Change("add", "element", id, null, element));
                        affected.add(id);
                    }
                    for (Map<String, Object> row : cmd.mapList("relationships")) {
                        String id = str(row, "id");
                        Relationship relation = new Relationship(id, str(row, "type"),
                                str(row, "sourceId"), str(row, "targetId"),
                                orEmpty(str(row, "name")), orEmpty(str(row, "documentation")),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                strMap(row, "taggedValues"), objectMap(row, "properties"));
                        relationships.put(id, relation);
                        changes.add(new Change("add", "relationship", id, null, relation));
                        affected.add(id);
                        affected.add(relation.sourceId());
                        affected.add(relation.targetId());
                    }
                    for (Map<String, Object> row : cmd.mapList("diagrams")) {
                        String id = str(row, "id");
                        Diagram diagram = new Diagram(id, DiagramKind.fromCode(str(row, "kind")),
                                str(row, "name"), blankToNull(str(row, "ownerId")),
                                strList(row, "elementIds"), strList(row, "relationshipIds"),
                                strMap(row, "style"), blankToNull(str(row, "customTypeId")), strList(row, "hiddenRelationshipIds"));
                        diagrams.put(id, diagram);
                        changes.add(new Change("add", "diagram", id, null, diagram));
                        affected.add(id);
                    }
                    for (Notation notation : importedNotations(cmd.mapList("notations"), null)) {
                        putNotation(notation);
                        changes.add(new Change("add", "notation", notation.id(), null, notation));
                        affected.add(notation.id());
                    }
                    // 逆命令：把替换掉的内容原样写回去。
                    inverse = Command.of("RESTORE_IMPORTED", revision, "import-model:inverse", Map.of(
                            "elements", List.copyOf(previousElements),
                            "relationships", List.copyOf(previousRelationships),
                            "diagrams", List.copyOf(previousDiagrams),
                            "notations", List.copyOf(previousNotations)));
                }
                case "RESTORE_IMPORTED" -> {
                    // 撤销导入：清掉导入进来的内容，把替换掉的旧内容写回。
                    // 扩展包不在其中——它自始至终没有被替换过。
                    // keepIds 必须一次算完：循环里重算会因为元素被逐步移除而缩水，
                    // 结果是扩展包的子元素被误删。
                    Set<String> keepIds = ExtensionLibrary.subtreeIds(new ArrayList<>(elements.values()));
                    for (ModelElement element : new ArrayList<>(elements.values())) {
                        if (keepIds.contains(element.id())) {
                            continue;
                        }
                        elements.remove(element.id());
                        changes.add(new Change("remove", "element", element.id(), element, null));
                        affected.add(element.id());
                    }
                    for (Relationship relation : new ArrayList<>(relationships.values())) {
                        relationships.remove(relation.id());
                        changes.add(new Change("remove", "relationship", relation.id(), relation, null));
                        affected.add(relation.id());
                    }
                    for (Diagram diagram : new ArrayList<>(diagrams.values())) {
                        diagrams.remove(diagram.id());
                        changes.add(new Change("remove", "diagram", diagram.id(), diagram, null));
                        affected.add(diagram.id());
                    }
                    for (Notation notation : new ArrayList<>(notations.values())) {
                        removeNotation(notation.id());
                        changes.add(new Change("remove", "notation", notation.id(), notation, null));
                        affected.add(notation.id());
                    }
                    List<Map<String, Object>> restoredElements = new ArrayList<>();
                    List<Map<String, Object>> restoredRelationships = new ArrayList<>();
                    List<Map<String, Object>> restoredDiagrams = new ArrayList<>();
                    List<Map<String, Object>> restoredNotations = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("elements")) {
                        ModelElement element = new ModelElement(str(row, "id"), str(row, "type"), str(row, "name"),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                orEmpty(str(row, "documentation")), strMap(row, "taggedValues"),
                                blankToNull(str(row, "xmiId")), objectMap(row, "properties"));
                        elements.put(element.id(), element);
                        changes.add(new Change("add", "element", element.id(), null, element));
                        affected.add(element.id());
                        restoredElements.add(elementToMap(element));
                    }
                    for (Map<String, Object> row : cmd.mapList("relationships")) {
                        Relationship relation = new Relationship(str(row, "id"), str(row, "type"),
                                str(row, "sourceId"), str(row, "targetId"),
                                orEmpty(str(row, "name")), orEmpty(str(row, "documentation")),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                strMap(row, "taggedValues"), objectMap(row, "properties"));
                        relationships.put(relation.id(), relation);
                        changes.add(new Change("add", "relationship", relation.id(), null, relation));
                        affected.add(relation.id());
                        restoredRelationships.add(relationshipToMap(relation));
                    }
                    for (Map<String, Object> row : cmd.mapList("diagrams")) {
                        Diagram diagram = new Diagram(str(row, "id"), DiagramKind.fromCode(str(row, "kind")),
                                str(row, "name"), blankToNull(str(row, "ownerId")),
                                strList(row, "elementIds"), strList(row, "relationshipIds"),
                                strMap(row, "style"), blankToNull(str(row, "customTypeId")), strList(row, "hiddenRelationshipIds"));
                        diagrams.put(diagram.id(), diagram);
                        changes.add(new Change("add", "diagram", diagram.id(), null, diagram));
                        affected.add(diagram.id());
                        restoredDiagrams.add(diagramToMap(diagram));
                    }
                    for (Notation notation : importedNotations(cmd.mapList("notations"), null)) {
                        putNotation(notation);
                        changes.add(new Change("add", "notation", notation.id(), null, notation));
                        affected.add(notation.id());
                        restoredNotations.add(notationToMap(notation));
                    }
                    // 再撤销一次就是重新导入：逆命令带回刚恢复出来的旧内容。
                    inverse = Command.of("RESTORE_IMPORTED", revision, "restore-imported:inverse", Map.of(
                            "elements", List.copyOf(restoredElements),
                            "relationships", List.copyOf(restoredRelationships),
                            "diagrams", List.copyOf(restoredDiagrams),
                            "notations", List.copyOf(restoredNotations)));
                }
                case "RESTORE_SUBTREE" -> {
                    List<Map<String, Object>> restoredElements = cmd.mapList("elements");
                    List<Map<String, Object>> restoredRelationships = cmd.mapList("relationships");
                    for (Map<String, Object> row : restoredElements) {
                        ModelElement element = new ModelElement(str(row, "id"), str(row, "type"), str(row, "name"),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                orEmpty(str(row, "documentation")), strMap(row, "taggedValues"),
                                blankToNull(str(row, "xmiId")), objectMap(row, "properties"));
                        elements.put(element.id(), element);
                        changes.add(new Change("add", "element", element.id(), null, element));
                        affected.add(element.id());
                    }
                    for (Map<String, Object> row : restoredRelationships) {
                        Relationship relation = new Relationship(str(row, "id"), str(row, "type"),
                                str(row, "sourceId"), str(row, "targetId"),
                                orEmpty(str(row, "name")), orEmpty(str(row, "documentation")),
                                strList(row, "stereotypes"), blankToNull(str(row, "ownerId")),
                                strMap(row, "taggedValues"), objectMap(row, "properties"));
                        relationships.put(relation.id(), relation);
                        changes.add(new Change("add", "relationship", relation.id(), null, relation));
                        affected.add(relation.id());
                    }
                    for (Map<String, Object> row : cmd.mapList("notations")) {
                        Notation notation = new Notation(str(row, "id"), str(row, "diagramId"),
                                str(row, "elementId"), dbl(row, "x"), dbl(row, "y"),
                                dbl(row, "width", NODE_WIDTH), dbl(row, "height", NODE_HEIGHT),
                                strMap(row, "style"));
                        putNotation(notation);
                        changes.add(new Change("add", "notation", notation.id(), null, notation));
                        affected.add(notation.id());
                    }
                    for (Map<String, Object> row : cmd.mapList("diagramRefs")) {
                        String diagramId = str(row, "diagramId");
                        Diagram before = diagrams.get(diagramId);
                        if (before != null) {
                            Diagram after = withRefs(before, strList(row, "elementIds"));
                            diagrams.put(diagramId, after);
                            changes.add(new Change("update", "diagram", diagramId, before, after));
                            affected.add(diagramId);
                        }
                    }
                    inverse = Command.of("DELETE_ELEMENTS", revision, "restore:" + cmd.str("rootId") + ":inverse", Map.of(
                            "ids", restoredElements.stream().map(row -> str(row, "id")).toList(),
                            "relationshipIds", restoredRelationships.stream().map(row -> str(row, "id")).toList()));
                }
                case "CREATE_NOTATION_INSTANCE", "MOVE_NOTATION_INSTANCE", "DELETE_NOTATION_INSTANCE" -> {
                    String id = cmd.str("id");
                    Notation before = notations.get(id);
                    Notation after = null;
                    if (!cmd.type().equals("DELETE_NOTATION_INSTANCE")) {
                        String diagramId = before == null ? cmd.str("diagramId") : before.diagramId();
                        String elementId = before == null ? cmd.str("elementId") : before.elementId();
                        Map<String, String> style;
                        if (before != null) {
                            style = before.style();
                        } else if (cmd.payload().containsKey("style")) {
                            style = NotationStyle.merge(Map.of(), NotationStyle.fromPropertyValue(cmd.payload().get("style")), true);
                        } else {
                            style = referenceStyle(findPrimaryNotation(diagramId, elementId).orElse(null));
                        }
                        after = new Notation(id, diagramId, elementId, cmd.decimal("x"), cmd.decimal("y"),
                                cmd.decimal("width"), cmd.decimal("height"), style);
                        putNotation(after);
                    } else {
                        removeNotation(id);
                    }
                    changes.add(new Change(before == null ? "add" : after == null ? "remove" : "update", "notation", id, before, after));
                    affected.add(id);
                    affected.add(after == null ? before.diagramId() : after.diagramId());
                    String undo = before == null ? "DELETE_NOTATION_INSTANCE" : after == null ? "CREATE_NOTATION_INSTANCE" : "MOVE_NOTATION_INSTANCE";
                    inverse = Command.of(undo, revision, id + ":inverse", before == null ? Map.of("id", id) : notationToMap(before));
                }
                case "MOVE_NOTATION" -> {
                    String diagramId = cmd.str("diagramId");
                    String elementId = cmd.str("elementId");
                    requireDiagram(diagramId);
                    String notationId = primaryNotationId(diagramId, elementId);
                    Notation before = notations.get(notationId);
                    Notation after = new Notation(notationId, diagramId, elementId,
                            cmd.decimal("x"), cmd.decimal("y"),
                            before == null ? NODE_WIDTH : before.width(),
                            before == null ? NODE_HEIGHT : before.height(),
                            before == null ? Map.of() : before.style());
                    putNotation(after);
                    changes.add(new Change(before == null ? "add" : "update", "notation", notationId, before, after));
                    affected.add(notationId);
                    affected.add(diagramId);
                    affected.add(elementId);
                    inverse = before == null
                            ? Command.of("DELETE_NOTATION", revision, notationId + ":inverse",
                                    Map.of("id", notationId, "diagramId", diagramId))
                            : Command.of("MOVE_NOTATION", revision, notationId + ":inverse",
                                    Map.of("diagramId", diagramId, "elementId", elementId,
                                            "x", before.x(), "y", before.y()));
                }
                case "SET_NOTATIONS" -> {
                    // 自动排布：一次改写一张或全部图的记法坐标。单命令单 revision，
                    // 撤销一步回到排布前，不必按节点数连点撤销。
                    List<Map<String, Object>> inverseItems = new ArrayList<>();
                    List<String> inverseRemove = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("items")) {
                        String diagramId = str(row, "diagramId");
                        String elementId = str(row, "elementId");
                        String id = primaryNotationId(diagramId, elementId);
                        Notation before = notations.get(id);
                        if (before == null) {
                            inverseRemove.add(id);
                        } else {
                            inverseItems.add(notationToMap(before));
                        }
                        // 宽高可选：泳道排布随内容改记法尺寸；未携带则沿用原尺寸（新建用默认）。
                        double width = dbl(row, "width", before == null ? NODE_WIDTH : before.width());
                        double height = dbl(row, "height", before == null ? NODE_HEIGHT : before.height());
                        Map<String, String> style = row.containsKey("style")
                                ? NotationStyle.merge(Map.of(), NotationStyle.fromPropertyValue(row.get("style")), true)
                                : before == null ? Map.of() : before.style();
                        Notation after = new Notation(id, diagramId, elementId, dbl(row, "x"), dbl(row, "y"),
                                width, height, style);
                        putNotation(after);
                        changes.add(new Change(before == null ? "add" : "update", "notation", id, before, after));
                        affected.add(id);
                        affected.add(diagramId);
                        affected.add(elementId);
                    }
                    // 仅出现在逆命令里：正向排布新建的记法，撤销时要删掉。
                    for (String id : cmd.strList("removeIds")) {
                        Notation before = removeNotation(id);
                        if (before == null) {
                            continue;
                        }
                        changes.add(new Change("remove", "notation", id, before, null));
                        inverseItems.add(notationToMap(before));
                        affected.add(id);
                        affected.add(before.diagramId());
                    }
                    List<Map<String, Object>> inverseRoutes = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("routes")) {
                        String diagramId = str(row, "diagramId");
                        String relationId = str(row, "relationId");
                        String key = "autoRoute:" + diagramId;
                        Relationship before = relationships.get(relationId);
                        Object oldPoints = before.property(key);
                        Object points = Boolean.TRUE.equals(row.get("remove")) ? null : row.get("points");
                        if (Objects.equals(oldPoints, points)) {
                            continue;
                        }
                        Relationship after = before.withProperty(key, points);
                        relationships.put(relationId, after);
                        changes.add(new Change("update", "relationship", relationId, before, after));
                        affected.add(relationId);
                        affected.add(diagramId);
                        inverseRoutes.add(oldPoints == null
                                ? Map.of("diagramId", diagramId, "relationId", relationId, "remove", true)
                                : Map.of("diagramId", diagramId, "relationId", relationId, "points", oldPoints));
                    }
                    Map<String, Object> inversePayload = new LinkedHashMap<>();
                    inversePayload.put("items", List.copyOf(inverseItems));
                    inversePayload.put("removeIds", List.copyOf(inverseRemove));
                    inversePayload.put("routes", List.copyOf(inverseRoutes));
                    Map<String, Object> diagramStyle = objectMap(cmd.payload(), "diagramStyle");
                    if (!diagramStyle.isEmpty()) {
                        String diagramId = str(diagramStyle, "diagramId");
                        Diagram before = diagrams.get(diagramId);
                        Diagram after = before.withStyle(NotationStyle.merge(before.style(),
                                NotationStyle.fromPropertyValue(diagramStyle.get("style")),
                                Boolean.TRUE.equals(diagramStyle.get("replace"))));
                        diagrams.put(diagramId, after);
                        changes.add(new Change("update", "diagram", diagramId, before, after));
                        affected.add(diagramId);
                        inversePayload.put("diagramStyle", Map.of("diagramId", diagramId, "style", before.style(), "replace", true));
                    }
                    inverse = Command.of("SET_NOTATIONS", revision, "set-notations:inverse", inversePayload);
                }
                case "SET_NOTATION_STYLE" -> {
                    // 图形样式：一批记法一次写完（一个 revision / 一个 Patch / 一步撤销）。
                    // style 缺省是增量合并；replace=true 整包替换，供撤销与「重置样式」使用。
                    boolean replace = Boolean.TRUE.equals(cmd.payload().get("replace"));
                    List<Map<String, Object>> inverseItems = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("items")) {
                        String id = str(row, "notationId");
                        Notation before = notations.get(id);
                        if (before == null) {
                            throw new ValidationException("Unknown notation: " + id);
                        }
                        Object rawStyle = row.get("style");
                        Map<String, String> patch = rawStyle instanceof Map<?, ?> map
                                ? NotationStyle.normalize(map) : Map.of();
                        Map<String, String> merged = NotationStyle.merge(before.style(), patch, replace);
                        Notation after = new Notation(before.id(), before.diagramId(), before.elementId(),
                                before.x(), before.y(), before.width(), before.height(), merged);
                        putNotation(after);
                        changes.add(new Change("update", "notation", id, before, after));
                        affected.add(id);
                        affected.add(before.diagramId());
                        affected.add(before.elementId());
                        inverseItems.add(Map.of("notationId", id, "style", before.style()));
                    }
                    inverse = Command.of("SET_NOTATION_STYLE", revision, "notation-style:inverse",
                            Map.of("items", List.copyOf(inverseItems), "replace", Boolean.TRUE));
                }
                case "SET_RELATION_STYLE" -> {
                    String diagramId = cmd.str("diagramId");
                    String key = NotationStyle.PROPERTY_PREFIX + diagramId;
                    boolean replace = Boolean.TRUE.equals(cmd.payload().get("replace"));
                    List<Map<String, Object>> inverseItems = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("items")) {
                        String id = str(row, "relationId");
                        Relationship before = relationships.get(id);
                        Map<String, String> previous = NotationStyle.fromPropertyValue(before.property(key));
                        Map<String, String> patch = NotationStyle.fromPropertyValue(row.get("style"));
                        Map<String, String> style = NotationStyle.merge(previous, patch, replace);
                        Relationship after = before.withProperty(key, style.isEmpty() ? null : style);
                        relationships.put(id, after);
                        changes.add(new Change("update", "relationship", id, before, after));
                        affected.add(id);
                        inverseItems.add(Map.of("relationId", id, "style", previous));
                    }
                    affected.add(diagramId);
                    inverse = Command.of("SET_RELATION_STYLE", revision, "relation-style:inverse",
                            Map.of("diagramId", diagramId, "items", List.copyOf(inverseItems), "replace", true));
                }
                case "SET_DIAGRAM_STYLE" -> {
                    String id = cmd.str("diagramId");
                    Diagram before = requireDiagram(id);
                    boolean replace = Boolean.TRUE.equals(cmd.payload().get("replace"));
                    Object rawStyle = cmd.payload().get("style");
                    Map<String, String> patch = rawStyle instanceof Map<?, ?> map
                            ? NotationStyle.normalize(map) : Map.of();
                    Diagram after = before.withStyle(NotationStyle.merge(before.style(), patch, replace));
                    diagrams.put(id, after);
                    changes.add(new Change("update", "diagram", id, before, after));
                    affected.add(id);
                    Map<String, Object> undoStyle = !replace && patch.size() == 1 && patch.containsKey("frozen")
                            ? Map.of("diagramId", id, "style", Map.of("frozen", before.style().getOrDefault("frozen", "")))
                            : Map.of("diagramId", id, "style", before.style(), "replace", Boolean.TRUE);
                    inverse = Command.of("SET_DIAGRAM_STYLE", revision, id + ":style:inverse", undoStyle);
                }
                case "DELETE_NOTATION" -> {
                    String notationId = cmd.str("id");
                    Notation before = removeNotation(notationId);
                    if (before == null) {
                        throw new ValidationException("Unknown notation: " + notationId);
                    }
                    changes.add(new Change("remove", "notation", notationId, before, null));
                    affected.add(notationId);
                    affected.add(before.diagramId());
                    inverse = Command.of("MOVE_NOTATION", revision, notationId + ":inverse",
                            Map.of("diagramId", before.diagramId(), "elementId", before.elementId(),
                                    "x", before.x(), "y", before.y()));
                }
                case "CREATE_RELATIONSHIP" -> {
                    String id = cmd.str("id");
                    Relationship relationship = new Relationship(id, cmd.str("type"),
                            cmd.str("sourceId"), cmd.str("targetId"),
                            orEmpty(cmd.str("name")), orEmpty(cmd.str("documentation")),
                            cmd.strList("stereotypes"), blankToNull(cmd.str("ownerId")),
                            strMap(cmd.payload(), "taggedValues"),
                            objectMap(cmd.payload(), "properties"));
                    relationships.put(id, relationship);
                    changes.add(new Change("add", "relationship", id, null, relationship));
                    affected.add(id);
                    affected.add(relationship.sourceId());
                    affected.add(relationship.targetId());
                    inverse = Command.of("DELETE_RELATIONSHIP", revision, id + ":inverse", Map.of("id", id));
                }
                case "DELETE_RELATIONSHIP" -> {
                    String id = cmd.str("id");
                    Relationship before = relationships.remove(id);
                    if (before == null) {
                        throw new ValidationException("Unknown relationship: " + id);
                    }
                    changes.add(new Change("remove", "relationship", id, before, null));
                    affected.add(id);
                    // 逆命令必须带回关系的完整模型内容（名称/文档/构造型/属性包），否则撤销会丢属性。
                    Map<String, Object> inversePayload = new LinkedHashMap<>();
                    inversePayload.put("id", id);
                    inversePayload.put("type", before.type());
                    inversePayload.put("sourceId", before.sourceId());
                    inversePayload.put("targetId", before.targetId());
                    inversePayload.put("name", orEmpty(before.name()));
                    inversePayload.put("documentation", orEmpty(before.documentation()));
                    inversePayload.put("stereotypes", before.stereotypes());
                    inversePayload.put("taggedValues", before.taggedValues());
                    inversePayload.put("properties", before.properties());
                    inverse = Command.of("CREATE_RELATIONSHIP", revision, id + ":inverse", inversePayload);
                }
                case "CREATE_DIAGRAM" -> {
                    String id = cmd.str("id");
                    DiagramKind kind = DiagramKind.fromCode(cmd.str("kind"));
                    Diagram diagram = new Diagram(id, kind, cmd.str("name"), blankToNull(cmd.str("ownerId")),
                            cmd.strList("elementIds"), cmd.strList("relationshipIds"), Map.of(),
                            blankToNull(cmd.str("customTypeId")), cmd.strList("hiddenRelationshipIds"));
                    diagrams.put(id, diagram);
                    changes.add(new Change("add", "diagram", id, null, diagram));
                    affected.add(id);
                    List<Map<String, Object>> restored = cmd.mapList("notations");
                    if (restored.isEmpty()) {
                        int index = 0;
                        for (String ref : diagram.elementIds()) {
                            ModelElement element = elements.get(ref);
                            String elementType = element == null ? "" : element.type();
                            Notation notation = defaultNotation(id, ref, kind, elementType, index++);
                            putNotation(notation);
                            changes.add(new Change("add", "notation", notation.id(), null, notation));
                            affected.add(notation.id());
                        }
                    } else {
                        for (Notation notation : importedNotations(restored, id)) {
                            putNotation(notation);
                            changes.add(new Change("add", "notation", notation.id(), null, notation));
                            affected.add(notation.id());
                        }
                    }
                    inverse = Command.of("DELETE_DIAGRAM", revision, id + ":inverse", Map.of("id", id));
                }
                case "RENAME_DIAGRAM" -> {
                    String id = cmd.str("id");
                    Diagram before = requireDiagram(id);
                    Diagram after = before.withName(cmd.str("name"));
                    diagrams.put(id, after);
                    changes.add(new Change("update", "diagram", id, before, after));
                    affected.add(id);
                    inverse = Command.of("RENAME_DIAGRAM", revision, id + ":inverse",
                            Map.of("id", id, "name", before.name()));
                }
                case "DELETE_DIAGRAM" -> {
                    String id = cmd.str("id");
                    Diagram before = diagrams.remove(id);
                    if (before == null) {
                        throw new ValidationException("Unknown diagram: " + id);
                    }
                    changes.add(new Change("remove", "diagram", id, before, null));
                    affected.add(id);
                    List<Map<String, Object>> removed = new ArrayList<>();
                    for (String notationId : List.copyOf(notations.keySet())) {
                        Notation notation = notations.get(notationId);
                        if (id.equals(notation.diagramId())) {
                            removeNotation(notationId);
                            removed.add(notationToMap(notation));
                            changes.add(new Change("remove", "notation", notationId, notation, null));
                            affected.add(notationId);
                        }
                    }
                    Map<String, Object> inverseDiagram = new LinkedHashMap<>();
                    inverseDiagram.put("id", id);
                    inverseDiagram.put("kind", before.kind().code());
                    inverseDiagram.put("name", before.name());
                    inverseDiagram.put("elementIds", before.elementIds());
                    inverseDiagram.put("notations", removed);
                    if (before.customTypeId() != null) {
                        inverseDiagram.put("customTypeId", before.customTypeId());
                    }
                    inverse = Command.of("CREATE_DIAGRAM", revision, id + ":inverse", inverseDiagram);
                }
                case "ADD_TO_DIAGRAM" -> {
                    String diagramId = cmd.str("diagramId");
                    String elementId = cmd.str("elementId");
                    Diagram before = diagrams.get(diagramId);
                    if (before == null) {
                        throw new ValidationException("Unknown diagram: " + diagramId);
                    }
                    List<String> refs = new ArrayList<>(before.elementIds());
                    if (!refs.contains(elementId)) {
                        refs.add(elementId);
                    }
                    Diagram after = withRefs(before, List.copyOf(refs));
                    diagrams.put(diagramId, after);
                    changes.add(new Change("update", "diagram", diagramId, before, after));
                    affected.add(diagramId);
                    String notationId = primaryNotationId(diagramId, elementId);
                    Notation current = notations.get(notationId);
                    if (current == null) {
                        ModelElement element = elements.get(elementId);
                        String elementType = element == null ? "" : element.type();
                        Notation notation = hasPosition(cmd)
                                ? placedNotation(diagramId, elementId, before.kind(), elementType,
                                        cmd.decimal("x"), cmd.decimal("y"))
                                : defaultNotation(diagramId, elementId, before.kind(), elementType,
                                        refs.size() - 1);
                        putNotation(notation);
                        changes.add(new Change("add", "notation", notationId, null, notation));
                        affected.add(notationId);
                    } else if (hasPosition(cmd)) {
                        // 已在图中但再次拖入：直接更新坐标，保持「单命令落位」语义。
                        Notation moved = new Notation(notationId, diagramId, elementId,
                                cmd.decimal("x"), cmd.decimal("y"),
                                current.width(), current.height(), current.style());
                        putNotation(moved);
                        changes.add(new Change("update", "notation", notationId, current, moved));
                        affected.add(notationId);
                    }
                    inverse = current != null && before.elementIds().contains(elementId)
                            ? Command.of("MOVE_NOTATION", revision, notationId + ":inverse",
                                    Map.of("diagramId", diagramId, "elementId", elementId, "x", current.x(), "y", current.y()))
                            : Command.of("REMOVE_FROM_DIAGRAM", revision, diagramId + ":inverse",
                                    Map.of("diagramId", diagramId, "elementId", elementId));
                }
                case "SET_DIAGRAM_CONTENT" -> {
                    String diagramId = cmd.str("diagramId");
                    Diagram before = diagrams.get(diagramId);
                    Diagram after = before.withContents(cmd.strList("elementIds"), cmd.strList("hiddenRelationshipIds"));
                    Map<String, Map<String, Object>> requestedNotations = new LinkedHashMap<>();
                    List<Map<String, Object>> requestedInstances = new ArrayList<>();
                    for (Map<String, Object> row : cmd.mapList("notations")) {
                        if (Notation.isInstanceId(str(row, "id"))) requestedInstances.add(row);
                        else requestedNotations.put(str(row, "elementId"), row);
                    }
                    List<Map<String, Object>> removedNotations = new ArrayList<>();
                    Set<String> retained = Set.copyOf(after.elementIds());
                    for (Notation notation : notations.values().stream().filter(item ->
                            diagramId.equals(item.diagramId()) && !retained.contains(item.elementId())).toList()) {
                        removeNotation(notation.id());
                        removedNotations.add(notationToMap(notation));
                        changes.add(new Change("remove", "notation", notation.id(), notation, null));
                        affected.add(notation.id());
                    }
                    Set<String> previous = Set.copyOf(before.elementIds());
                    for (int index = 0; index < after.elementIds().size(); index++) {
                        String elementId = after.elementIds().get(index);
                        if (previous.contains(elementId)) continue;
                        Map<String, Object> row = requestedNotations.get(elementId);
                        String id = row == null ? null : blankToNull(str(row, "id"));
                        if (id == null) id = notationId(diagramId, elementId);
                        Notation notation = row == null
                                ? defaultNotation(diagramId, elementId, before.kind(), elements.get(elementId).type(), index)
                                : new Notation(id, diagramId, elementId, dbl(row, "x"), dbl(row, "y"),
                                        dbl(row, "width"), dbl(row, "height"), strMap(row, "style"));
                        putNotation(notation);
                        changes.add(new Change("add", "notation", id, null, notation));
                        affected.add(id);
                    }
                    for (Map<String, Object> row : requestedInstances) {
                        String id = str(row, "id");
                        Notation notation = new Notation(id, diagramId, str(row, "elementId"), dbl(row, "x"), dbl(row, "y"),
                                dbl(row, "width"), dbl(row, "height"), strMap(row, "style"));
                        putNotation(notation);
                        changes.add(new Change("add", "notation", id, null, notation));
                        affected.add(id);
                    }
                    diagrams.put(diagramId, after);
                    changes.add(new Change("update", "diagram", diagramId, before, after));
                    affected.add(diagramId);
                    inverse = Command.of("SET_DIAGRAM_CONTENT", revision, diagramId + ":inverse", Map.of(
                            "diagramId", diagramId, "elementIds", before.elementIds(),
                            "hiddenRelationshipIds", before.hiddenRelationshipIds(), "notations", removedNotations,
                            "expectedElementIds", after.elementIds(), "expectedHiddenRelationshipIds", after.hiddenRelationshipIds()));
                }
                case "REMOVE_FROM_DIAGRAM" -> {
                    String diagramId = cmd.str("diagramId");
                    String elementId = cmd.str("elementId");
                    Diagram before = diagrams.get(diagramId);
                    if (before == null) {
                        throw new ValidationException("Unknown diagram: " + diagramId);
                    }
                    Diagram after = withRefs(before,
                            before.elementIds().stream().filter(ref -> !ref.equals(elementId)).toList());
                    diagrams.put(diagramId, after);
                    changes.add(new Change("update", "diagram", diagramId, before, after));
                    affected.add(diagramId);
                    List<Map<String, Object>> removedNotations = new ArrayList<>();
                    for (Notation notation : notations.values().stream().filter(item ->
                            diagramId.equals(item.diagramId()) && item.elementId().equals(elementId)).toList()) {
                        removeNotation(notation.id());
                        removedNotations.add(notationToMap(notation));
                        changes.add(new Change("remove", "notation", notation.id(), notation, null));
                        affected.add(notation.id());
                    }
                    inverse = Command.of("SET_DIAGRAM_CONTENT", revision, diagramId + ":inverse", Map.of(
                            "diagramId", diagramId, "elementIds", before.elementIds(),
                            "hiddenRelationshipIds", before.hiddenRelationshipIds(), "notations", removedNotations,
                            "expectedElementIds", after.elementIds(), "expectedHiddenRelationshipIds", after.hiddenRelationshipIds()));
                }
                default -> throw new ValidationException("Unknown command type: " + cmd.type());
            }

            revision++;
            sequence++;
            return new Patch(sequence, revision, List.copyOf(affected), List.copyOf(changes),
                    inverse, "ok", cmd.clientCmdId());
        }
    }

    private static <T> void replaceObjects(String kind, Map<String, T> current, List<T> objects,
            java.util.function.Function<T, String> identify, List<Change> changes) {
        Map<String, T> next = new LinkedHashMap<>();
        objects.forEach(object -> next.put(identify.apply(object), object));
        current.forEach((id, value) -> {
            T replacement = next.get(id);
            if (!java.util.Objects.equals(value, replacement)) {
                changes.add(new Change(replacement == null ? "remove" : "update", kind, id, value, replacement));
            }
        });
        next.forEach((id, value) -> {
            if (!current.containsKey(id)) changes.add(new Change("add", kind, id, null, value));
        });
        current.clear();
        current.putAll(next);
    }

    private ModelElement requireElement(String id) {
        ModelElement element = elements.get(id);
        if (element == null) {
            throw new ValidationException("Unknown element: " + id);
        }
        return element;
    }

    private Diagram requireDiagram(String id) {
        Diagram diagram = diagrams.get(id);
        if (diagram == null) {
            throw new ValidationException("Unknown diagram: " + id);
        }
        return diagram;
    }

    /** 沿 ownerId 收集整棵子树，删除时保证不留下孤儿元素。 */
    private Set<String> collectSubtree(String rootId) {
        Set<String> collected = new LinkedHashSet<>();
        Deque<String> queue = new ArrayDeque<>();
        queue.add(rootId);
        while (!queue.isEmpty()) {
            String current = queue.removeFirst();
            if (!collected.add(current)) {
                continue;
            }
            for (ModelElement element : elements.values()) {
                if (current.equals(element.ownerId())) {
                    queue.addLast(element.id());
                }
            }
        }
        return collected;
    }

    /** 一次删除中被摘掉的模型内容，DELETE_ELEMENT / DELETE_ELEMENTS 共用。 */
    private record DeletedSubtree(List<Map<String, Object>> elements,
                                  List<Map<String, Object>> relationships,
                                  List<Map<String, Object>> notations,
                                  List<Map<String, Object>> diagramRefs) {
    }

    /**
     * 删除一棵子树：连带清理关系、记法与图上的引用。
     *
     * <p>删除是按「所有权」而非「图引用」进行的——元素在图上只是被引用，
     * 因此只把图里的引用摘掉，图本身保留。</p>
     */
    private DeletedSubtree removeSubtree(Set<String> subtree, List<Change> changes, List<String> affected) {
        return removeSubtree(subtree, Set.of(), changes, affected);
    }

    private DeletedSubtree removeSubtree(Set<String> subtree, Set<String> explicitRelationships,
                                         List<Change> changes, List<String> affected) {
        List<Map<String, Object>> removedElements = new ArrayList<>();
        List<Map<String, Object>> removedRelationships = new ArrayList<>();
        List<Map<String, Object>> removedNotations = new ArrayList<>();
        List<Map<String, Object>> diagramRefs = new ArrayList<>();

        for (Diagram diagram : diagrams.values()) {
            if (diagram.elementIds().stream().anyMatch(subtree::contains)) {
                Map<String, Object> ref = new LinkedHashMap<>();
                ref.put("diagramId", diagram.id());
                ref.put("elementIds", List.copyOf(diagram.elementIds()));
                diagramRefs.add(ref);
            }
        }
        for (String id : subtree) {
            ModelElement removed = elements.remove(id);
            if (removed != null) {
                removedElements.add(elementToMap(removed));
                changes.add(new Change("remove", "element", id, removed, null));
                affected.add(id);
            }
        }
        for (String id : List.copyOf(relationships.keySet())) {
            Relationship relation = relationships.get(id);
            if (explicitRelationships.contains(id) || subtree.contains(relation.sourceId()) || subtree.contains(relation.targetId())) {
                relationships.remove(id);
                removedRelationships.add(relationshipToMap(relation));
                changes.add(new Change("remove", "relationship", id, relation, null));
                affected.add(id);
            }
        }
        for (String id : List.copyOf(notations.keySet())) {
            Notation notation = notations.get(id);
            if (subtree.contains(notation.elementId())) {
                removeNotation(id);
                removedNotations.add(notationToMap(notation));
                changes.add(new Change("remove", "notation", id, notation, null));
                affected.add(id);
            }
        }
        for (String diagramId : List.copyOf(diagrams.keySet())) {
            Diagram before = diagrams.get(diagramId);
            if (before.elementIds().stream().noneMatch(subtree::contains)) {
                continue;
            }
            Diagram after = withRefs(before,
                    before.elementIds().stream().filter(ref -> !subtree.contains(ref)).toList());
            diagrams.put(diagramId, after);
            changes.add(new Change("update", "diagram", diagramId, before, after));
            affected.add(diagramId);
        }
        return new DeletedSubtree(removedElements, removedRelationships, removedNotations, diagramRefs);
    }

    private static Diagram withRefs(Diagram diagram, List<String> refs) {
        return diagram.withRefs(refs);
    }

    // 导入和侧车文件保留自己的记法 ID。按图和元素定位主图形，独立引用只按实例 ID 操作。
    Optional<Notation> findPrimaryNotation(String diagramId, String elementId) {
        synchronized (lock) {
            return Optional.ofNullable(notations.get(primaryIds.get(new NotationKey(diagramId, elementId))));
        }
    }

    private String primaryNotationId(String diagramId, String elementId) {
        return primaryIds.getOrDefault(new NotationKey(diagramId, elementId), notationId(diagramId, elementId));
    }

    private void indexPrimary(Notation notation) {
        if (!Notation.isInstanceId(notation.id())) primaryIds.put(new NotationKey(notation), notation.id());
    }

    private void putNotation(Notation notation) {
        Notation previous = notations.get(notation.id());
        if (previous != null && (!previous.diagramId().equals(notation.diagramId())
                || !previous.elementId().equals(notation.elementId()))) {
            throw new ValidationException("Duplicate notation id: " + notation.id());
        }
        notations.put(notation.id(), notation);
        if (previous == null) indexPrimary(notation);
    }

    private Notation removeNotation(String id) {
        Notation previous = notations.remove(id);
        if (previous != null) primaryIds.remove(new NotationKey(previous), id);
        return previous;
    }

    private static List<Notation> importedNotations(List<Map<String, Object>> rows, String diagramId) {
        return recoverMovedNotations(rows.stream().map(row ->
                new Notation(str(row, "id"), diagramId == null ? str(row, "diagramId") : diagramId, str(row, "elementId"),
                        dbl(row, "x"), dbl(row, "y"), dbl(row, "width", NODE_WIDTH),
                        dbl(row, "height", NODE_HEIGHT), strMap(row, "style"))).toList());
    }

    // 旧版拖动会额外写入一个自动生成 ID 的记法。只合并可识别的成对记录，保留原 ID 和外观。
    private static List<Notation> recoverMovedNotations(List<Notation> input) {
        Map<NotationKey, Notation> originals = new LinkedHashMap<>();
        Map<NotationKey, Notation> generated = new LinkedHashMap<>();
        Set<NotationKey> ambiguous = new LinkedHashSet<>();
        for (Notation n : input) {
            if (Notation.isInstanceId(n.id())) continue;
            NotationKey key = new NotationKey(n);
            // 旧命令在已有图形之后追加记录。顺序相反或有多个候选时不猜测哪个位置更新。
            if (n.id().equals(notationId(n.diagramId(), n.elementId()))) {
                if (generated.put(key, n) != null) ambiguous.add(key);
            } else if (generated.containsKey(key) || originals.put(key, n) != null) {
                ambiguous.add(key);
            }
        }
        if (originals.isEmpty() || generated.isEmpty()) return input;
        Map<String, Notation> replacements = new LinkedHashMap<>();
        Set<String> redundant = new LinkedHashSet<>();
        originals.forEach((key, original) -> {
            Notation moved = generated.get(key);
            if (moved == null || ambiguous.contains(key)) return;
            boolean defaultSymbol = moved.style().isEmpty() && moved.width() == NODE_WIDTH && moved.height() == NODE_HEIGHT;
            boolean sameAppearance = moved.style().equals(original.style())
                    && moved.width() == original.width() && moved.height() == original.height();
            if (!defaultSymbol && !sameAppearance) return;
            replacements.put(original.id(), new Notation(original.id(), original.diagramId(), original.elementId(),
                    moved.x(), moved.y(), original.width(), original.height(), original.style()));
            redundant.add(moved.id());
        });
        if (redundant.isEmpty()) return input;
        return input.stream().filter(n -> !redundant.contains(n.id())).map(n -> replacements.getOrDefault(n.id(), n)).toList();
    }

    private static String notationId(String diagramId, String elementId) {
        return "n-" + diagramId + "-" + elementId;
    }

    private static Notation defaultNotation(String diagramId, String elementId, DiagramKind kind,
                                           String elementType, int index) {
        NodeSizeCatalog.Size size = NodeSizeCatalog.of(kind, elementType);
        return new Notation(notationId(diagramId, elementId), diagramId, elementId,
                36 + (index % 3) * GRID_X, 36 + (index / 3) * GRID_Y,
                size.width(), size.height(), Map.of());
    }

    /** 命令是否携带放置坐标：由 ValidationEngine 先做边界校验，这里只负责写入。 */
    private static boolean hasPosition(Command cmd) {
        return cmd.payload().get("x") instanceof Number && cmd.payload().get("y") instanceof Number;
    }

    /** 拖放落点：服务端权威生成记法，前端不再补发 MOVE_NOTATION。 */
    private static Notation placedNotation(String diagramId, String elementId, DiagramKind kind,
                                           String elementType, double x, double y) {
        NodeSizeCatalog.Size size = NodeSizeCatalog.of(kind, elementType);
        return new Notation(notationId(diagramId, elementId), diagramId, elementId,
                x, y, size.width(), size.height(), Map.of());
    }

    private static Map<String, Object> elementToMap(ModelElement element) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", element.id());
        row.put("type", element.type());
        row.put("name", element.name());
        row.put("stereotypes", element.stereotypes());
        row.put("ownerId", orEmpty(element.ownerId()));
        row.put("documentation", orEmpty(element.documentation()));
        row.put("taggedValues", element.taggedValues());
        row.put("xmiId", orEmpty(element.xmiId()));
        row.put("properties", element.properties());
        return row;
    }

    private static Map<String, Object> relationshipToMap(Relationship relation) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", relation.id());
        row.put("type", relation.type());
        row.put("sourceId", relation.sourceId());
        row.put("targetId", relation.targetId());
        row.put("name", orEmpty(relation.name()));
        row.put("documentation", orEmpty(relation.documentation()));
        row.put("stereotypes", relation.stereotypes());
        row.put("ownerId", orEmpty(relation.ownerId()));
        row.put("taggedValues", relation.taggedValues());
        row.put("properties", relation.properties());
        return row;
    }

    private static Map<String, Object> diagramToMap(Diagram diagram) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", diagram.id());
        row.put("kind", diagram.kind().code());
        row.put("name", diagram.name());
        row.put("ownerId", orEmpty(diagram.ownerId()));
        row.put("elementIds", diagram.elementIds());
        row.put("relationshipIds", diagram.relationshipIds());
        row.put("hiddenRelationshipIds", diagram.hiddenRelationshipIds());
        row.put("style", diagram.style());
        row.put("customTypeId", orEmpty(diagram.customTypeId()));
        return row;
    }

    private static Map<String, String> referenceStyle(Notation primary) {
        if (primary == null) return Map.of();
        Map<String, String> style = new LinkedHashMap<>();
        primary.style().forEach((key, value) -> {
            if (key.equals("positionLocked")) return;
            try {
                NotationStyle.validate(Map.of(key, value));
                style.put(key, value);
            } catch (IllegalArgumentException ignored) {
                // Legacy imported styles may contain keys or values that the current renderer does not support.
            }
        });
        return style;
    }

    private static Map<String, Object> notationToMap(Notation notation) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", notation.id());
        row.put("diagramId", notation.diagramId());
        row.put("elementId", notation.elementId());
        row.put("x", notation.x());
        row.put("y", notation.y());
        row.put("width", notation.width());
        row.put("height", notation.height());
        row.put("style", notation.style());
        return row;
    }

    private static String str(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value == null ? null : value.toString();
    }

    @SuppressWarnings("unchecked")
    private static List<String> strList(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().map(String::valueOf).toList();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> strMap(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (!(value instanceof Map<?, ?> map)) {
            return Map.of();
        }
        Map<String, String> result = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            result.put(String.valueOf(entry.getKey()), String.valueOf(entry.getValue()));
        }
        return Map.copyOf(result);
    }

    /** 扩展属性包：删除-撤销（RESTORE_SUBTREE）时完整恢复，不能丢掉用户填的规范属性。 */
    private static Map<String, Object> objectMap(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (!(value instanceof Map<?, ?> map)) {
            return Map.of();
        }
        Map<String, Object> result = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (entry.getValue() != null) {
                result.put(String.valueOf(entry.getKey()), entry.getValue());
            }
        }
        return Map.copyOf(result);
    }

    private static double dbl(Map<String, Object> row, String key) {
        return dbl(row, key, 0.0);
    }

    private static double dbl(Map<String, Object> row, String key, double fallback) {
        Object value = row.get(key);
        return value instanceof Number number ? number.doubleValue() : fallback;
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String blankToNull(String value) {
        return hasText(value) ? value : null;
    }

    private static String orEmpty(String value) {
        return value == null ? "" : value;
    }
}
