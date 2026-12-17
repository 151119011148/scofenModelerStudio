package com.scofen.model.core;

import com.scofen.model.metamodel.ContainmentRules;
import com.scofen.model.metamodel.Customization;
import com.scofen.model.metamodel.Diagram;
import com.scofen.model.metamodel.DiagramKind;
import com.scofen.model.metamodel.EffectiveDiagramSpec;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ExtensionLibrary;
import com.scofen.model.metamodel.MetamodelRegistry;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.metamodel.Notation;
import com.scofen.model.metamodel.NotationStyle;
import com.scofen.model.metamodel.PropertyCatalog;
import com.scofen.model.metamodel.Relationship;
import com.scofen.model.metamodel.RelationshipType;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.Objects;
import java.util.Set;

/**
 * 服务端规则引擎。命名唯一性用规范化字符串比较，
 * 对应 MySQL 8.4 默认 utf8mb4_0900_ai_ci 不区分大小写/重音，不能只靠 UNIQUE 约束。
 *
 * <p>新建元素必须同时满足：类型在元模型注册表内、父元素存在且包含关系合规、
 * 同命名空间命名唯一、名称格式合法、若加入图则该图允许此类型。</p>
 */
public final class ValidationEngine {

    private static final Pattern MULTIPLICITY = Pattern.compile("(0|[1-9][0-9]{0,8})(?:\\.\\.(0|[1-9][0-9]{0,8}|\\*))?");

    private static void assertAssociationEnd(String key, Object value) {
        if ("sourceMultiplicity".equals(key) || "targetMultiplicity".equals(key)) {
            if (!(value instanceof String text)) {
                throw new ValidationException("基数必须为文本");
            }
            if ("*".equals(text)) return;
            var match = MULTIPLICITY.matcher(text);
            if (!match.matches() || (match.group(2) != null && !"*".equals(match.group(2))
                    && Integer.parseInt(match.group(1)) > Integer.parseInt(match.group(2)))) {
                throw new ValidationException("请输入有效基数，例如 1、0..1、0..*、1..* 或 2..5");
            }
        } else if (("sourceRole".equals(key) || "targetRole".equals(key))
                && (!(value instanceof String text) || text.isBlank()
                    || text.length() > 80 || text.codePoints().anyMatch(Character::isISOControl))) {
            throw new ValidationException("关联角色需为不超过 80 字的单行文本");
        }
    }

    private static final String SCHEDULE_DATES = "schedule:dates";
    public static final String REQUIREMENT_IMPORT_BASE = "import:baseline";

    private static void assertRequirementImportBase(ElementType type, Object value) {
        if (type != ElementType.REQUIREMENT || !(value instanceof Map<?, ?> values)
                || !Set.of("name", "text", "requirementStatus", "ownerId").equals(values.keySet())
                || values.values().stream().anyMatch(item -> !(item instanceof String text) || text.length() > 10000)) {
            throw new ValidationException("无效的需求同步版本");
        }
    }

    private static void assertScheduleDates(ElementType type, Object value) {
        if ((type != ElementType.PACKAGE && type != ElementType.INSTANCE_SPECIFICATION)
                || !(value instanceof Map<?, ?> dates)
                || !(dates.get("startDate") instanceof String start)
                || !(dates.get("endDate") instanceof String end)
                || !start.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")
                || !end.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            throw new ValidationException("排期需要有效的开始和结束日期（YYYY-MM-DD）");
        }
        try {
            LocalDate first = LocalDate.parse(start);
            LocalDate last = LocalDate.parse(end);
            Object actualStart = dates.get("actualStart"), actualEnd = dates.get("actualEnd");
            if (actualStart != null || actualEnd != null) {
                if (!(actualStart instanceof String actualFirst) || !(actualEnd instanceof String actualLast)
                        || !actualFirst.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || !actualLast.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
                    throw new ValidationException("实际日期须同时填写开始和结束日期");
                }
                LocalDate actualFrom = LocalDate.parse(actualFirst), actualTo = LocalDate.parse(actualLast);
                if (actualFrom.getYear() == 0 || actualFrom.isAfter(actualTo)
                        || (type == ElementType.INSTANCE_SPECIFICATION && !actualFrom.equals(actualTo))) {
                    throw new ValidationException("实际结束日期须不早于实际开始日期，里程碑必须是单日");
                }
            }
            if (first.getYear() == 0 || first.isAfter(last)
                    || (type == ElementType.INSTANCE_SPECIFICATION && !first.equals(last))) {
                throw new ValidationException("任务结束日期不得早于开始日期，里程碑必须是单日");
            }
        } catch (DateTimeParseException ex) {
            throw new ValidationException("排期包含无效日期");
        }
    }

    /**
     * 记号坐标的文档范围与节点尺寸：服务端下发，前端拖拽用同一组常量做边界约束。
     *
     * <p>这是「文档」而非「视口」：视口是 canvas.width/height，文档范围要能容纳
     * 自动排布展开后的多列分层布局，否则四十个节点的图会被钳回左上角叠成一团。
     * 10000×10000 对齐华望画布口径：内容外扩留白后基本不再触界，排布无需折行。</p>
     */
    public static final double CANVAS_MAX_X = 10000.0;
    public static final double CANVAS_MAX_Y = 10000.0;
    /** 单条批量命令的记法上限：一次排布全部图表也远不到这里，主要用于挡住异常载荷。 */
    public static final int NOTATION_BATCH_MAX = 5000;
    public static final double NODE_WIDTH = InMemoryModelRepository.NODE_WIDTH;
    public static final double NODE_HEIGHT = InMemoryModelRepository.NODE_HEIGHT;

    /**
     * 结构上「同一对端点只应存在一条」的关系：泛化、包含、剖面应用。
     * 重复创建既无 UML 语义，也会让树与画布出现多条重合线（用户报的「多个泛化关系模型」）。
     */
    private static final Set<RelationshipType> SINGLE_VALUED_RELATIONSHIPS = Set.of(
            RelationshipType.GENERALIZATION, RelationshipType.CONTAINMENT,
            RelationshipType.PROFILE_APPLICATION);

    /** 不能作为图宿主（ownerId）的叶子/成员类型：图只能挂在包、块、交互等命名空间或分类器上。 */
    private static final Set<ElementType> NON_NAMESPACE_HOSTS = Set.of(
            ElementType.STEREOTYPE, ElementType.METACLASS, ElementType.TAG_DEFINITION,
            ElementType.DIAGRAM_TYPE, ElementType.PROPERTY, ElementType.VALUE_PROPERTY,
            ElementType.REFERENCE_PROPERTY, ElementType.FLOW_PROPERTY, ElementType.OPERATION,
            ElementType.RECEPTION, ElementType.PARAMETER, ElementType.PORT, ElementType.FLOW_PORT,
            ElementType.SLOT, ElementType.ENUMERATION_LITERAL, ElementType.CONSTRAINT_PARAMETER,
            ElementType.COMMENT);

    public void validate(Command cmd, InMemoryModelRepository repository) {
        switch (cmd.type()) {
            case "CREATE_ELEMENT", "CREATE_RELATIONSHIP", "PASTE_ELEMENTS" -> {
                String diagramId = cmd.str("diagramId");
                if (diagramId != null && !diagramId.isBlank()) assertDiagramUnfrozen(repository, diagramId);
            }
            case "SET_DIAGRAM_CONTENT", "ADD_TO_DIAGRAM", "REMOVE_FROM_DIAGRAM", "MOVE_NOTATION" -> {
                assertDiagramUnfrozen(repository, cmd.str("diagramId"));
                if (cmd.type().equals("ADD_TO_DIAGRAM") && cmd.payload().containsKey("x")) {
                    assertPositionUnlocked(repository, cmd.str("diagramId"), cmd.str("elementId"));
                }
            }
            case "DELETE_NOTATION" -> {
                String id = cmd.str("id");
                if (id != null) repository.findNotation(id).ifPresent(notation ->
                        assertDiagramUnfrozen(repository, notation.diagramId()));
            }
            case "UPDATE_PROPERTY" -> {
                String key = cmd.str("key");
                if (key != null && (key.startsWith("route:") || key.startsWith("style:"))) {
                    assertDiagramUnfrozen(repository, key.substring(key.indexOf(':') + 1));
                }
            }
            default -> { }
        }
        switch (cmd.type()) {
            case "CREATE_ELEMENT" -> {
                require(cmd.str("id"), "id");
                require(cmd.str("type"), "type");
                require(cmd.str("name"), "name");
                ElementType child = ElementType.fromAny(cmd.str("type"))
                        .orElseThrow(() -> new ValidationException("Unknown element type: " + cmd.str("type")));
                assertNameFormat(cmd.str("name"));
                assertContainment(repository, cmd.str("ownerId"), child);
                assertNameIsUnique(repository, cmd.str("ownerId"), cmd.str("name"), null);
                assertOptionalPosition(cmd);
                // 建元素时即可带上规范元属性（如「扩展的元类」），引用目标必须已存在。
                Map<String, Object> properties = cmdObjectMap(cmd, "properties");
                if (!properties.isEmpty()) {
                    ModelElement element = new ModelElement(cmd.str("id"), cmd.str("type"), cmd.str("name"),
                            cmd.strList("stereotypes"), blankToNull(cmd.str("ownerId")),
                            orEmpty(cmd.str("documentation")), Map.of(), blankToNull(cmd.str("xmiId")),
                            properties);
                    assertElementProperties(repository, Map.of(), element);
                }
                String diagramId = cmd.str("diagramId");
                if (diagramId != null && !diagramId.isBlank()) {
                    Diagram diagram = repository.findDiagram(diagramId)
                            .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                    assertDiagramAllows(diagram, child, repository);
                    if (cmd.payload().containsKey("style")) {
                        assertStylePatch(cmd.payload().get("style"));
                    }
                }
            }
            case "RENAME_ELEMENT" -> {
                require(cmd.str("id"), "id");
                require(cmd.str("name"), "name");
                assertNameFormat(cmd.str("name"));
                ModelElement current = repository.findElement(cmd.str("id"))
                        .orElseThrow(() -> new ValidationException("Unknown element: " + cmd.str("id")));
                assertNameIsUnique(repository, current.ownerId(), cmd.str("name"), current.id());
            }
            case "MOVE_REQUIREMENT" -> {
                ModelElement requirement = repository.findElement(cmd.str("id"))
                        .filter(element -> ElementType.fromAny(element.type()).orElse(null) == ElementType.REQUIREMENT)
                        .orElseThrow(() -> new ValidationException("找不到需求"));
                String owner = cmd.str("ownerId");
                require(owner, "ownerId");
                assertContainment(repository, owner, ElementType.REQUIREMENT);
                Set<String> visited = new LinkedHashSet<>();
                for (String cursor = owner; cursor != null;) {
                    if (!visited.add(cursor) || requirement.id().equals(cursor)) {
                        throw new ValidationException("需求层级存在循环");
                    }
                    cursor = repository.findElement(cursor).map(ModelElement::ownerId).orElse(null);
                }
                assertNameIsUnique(repository, owner, requirement.name(), requirement.id());
            }
            case "UPDATE_DOCUMENTATION" -> {
                require(cmd.str("id"), "id");
                if (!repository.elementExists(cmd.str("id"))) {
                    throw new ValidationException("Unknown element: " + cmd.str("id"));
                }
            }
            case "UPDATE_PROPERTY" -> {
                require(cmd.str("id"), "id");
                require(cmd.str("key"), "key");
                String targetId = cmd.str("id");
                String key = cmd.str("key");
                boolean remove = Boolean.TRUE.equals(cmd.payload().get("remove"));
                Object value = cmd.payload().get("value");

                // 视图层走线注解 route:<diagramId>：按图保存的折线拐点，属表示层而非 UML 语义，
                // 不进元类属性清单校验；只校验坐标形状，保证落库数据可被前端安全读回。
                if (key.startsWith("route:")) {
                    if (repository.findElement(targetId).isEmpty()
                            && repository.findRelationship(targetId).isEmpty()) {
                        throw new ValidationException("Unknown model object: " + targetId);
                    }
                    if (!remove) {
                        assertRouteValue(value);
                    }
                    return;
                }
                // 连线样式 style:<diagramId>：同样是表示层注解，按图挂在关系 properties 上，
                // 不进元类属性清单；值必须是白名单键值对象，避免任意字符串塞进 SVG 属性。
                if (NotationStyle.isStyleProperty(key)) {
                    if (repository.findElement(targetId).isEmpty()
                            && repository.findRelationship(targetId).isEmpty()) {
                        throw new ValidationException("Unknown model object: " + targetId);
                    }
                    if (!remove) {
                        assertStylePatch(value);
                    }
                    return;
                }
                if (REQUIREMENT_IMPORT_BASE.equals(key)) {
                    var element = repository.findElement(targetId)
                            .orElseThrow(() -> new ValidationException("需求不存在: " + targetId));
                    if (!remove) assertRequirementImportBase(ElementType.fromAny(element.type()).orElse(null), value);
                    return;
                }
                if (SCHEDULE_DATES.equals(key)) {
                    ModelElement owner = repository.findElement(targetId)
                            .orElseThrow(() -> new ValidationException("Unknown model object: " + targetId));
                    if (!remove) {
                        assertScheduleDates(ElementType.fromAny(owner.type()).orElse(null), value);
                    }
                    return;
                }

                // 用户定制属性 custom:*：自定义图类型 / 标签定义的声明，属表示层之外的
                // 「元模型扩展」，不进 UML 规范清单，但键与值都必须过 Customization 白名单。
                if (Customization.isCustomKey(key)) {
                    ModelElement owner = repository.findElement(targetId)
                            .orElseThrow(() -> new ValidationException("Unknown model object: " + targetId));
                    // 元素的 type 存的是创建时的原始字符串（可能是枚举名，也可能是 umlName），
                    // 因此按 ElementType.fromAny 归一后再比。
                    ElementType ownerType = ElementType.fromAny(owner.type()).orElse(null);
                    assertCustomProperty(ownerType, key, value, remove);
                    return;
                }

                ModelElement element = repository.findElement(targetId).orElse(null);
                if (element != null) {
                    ElementType type = ElementType.fromAny(element.type())
                            .orElseThrow(() -> new ValidationException("Unknown element type: " + element.type()));
                    PropertyCatalog.PropertySpec spec = PropertyCatalog.find(type, key);
                    if (spec == null) {
                        throw new ValidationException("属性不在 " + type.umlName() + " 的 UML/SysML 规范清单中: " + key);
                    }
                    if (!spec.editable()) {
                        throw new ValidationException("计算属性 / 派生属性不可修改（UML 规范只读）: " + key);
                    }
                    assertPropertyValue(repository, spec, value, remove);
                    if ("name".equals(key) && !remove) {
                        assertNameFormat(String.valueOf(value));
                        assertNameIsUnique(repository, element.ownerId(), String.valueOf(value), element.id());
                    }
                    return;
                }

                // 关系同样是模型对象：属性窗口按关系类型的元类链校验，端点与标识只读。
                Relationship relationship = repository.findRelationship(targetId)
                        .orElseThrow(() -> new ValidationException("Unknown model object: " + targetId));
                RelationshipType relType = RelationshipType.fromAny(relationship.type())
                        .orElseThrow(() -> new ValidationException(
                                "Unknown relationship type: " + relationship.type()));
                PropertyCatalog.PropertySpec relSpec = PropertyCatalog.find(relType, key);
                if (relSpec == null) {
                    throw new ValidationException("属性不在关系 «" + relType.code()
                            + "» 的 UML/SysML 规范清单中: " + key);
                }
                if (!relSpec.editable()) {
                    throw new ValidationException("计算属性 / 派生属性不可修改（UML 规范只读）: " + key);
                }
                assertPropertyValue(repository, relSpec, value, remove);
                if (!remove) assertAssociationEnd(key, value);
                if ("name".equals(key) && !remove) {
                    assertNameFormat(String.valueOf(value));
                }
            }
            case "DELETE_ELEMENT" -> {
                require(cmd.str("id"), "id");
                ModelElement target = repository.findElement(cmd.str("id"))
                        .orElseThrow(() -> new ValidationException("Unknown element: " + cmd.str("id")));
                if (isProjectRoot(target)) {
                    throw new ValidationException(
                            "项目根节点不可删除：项目根 Package 是模型树的唯一顶层节点；"
                                    + "如需清空项目请删除其下的子元素。");
                }
                assertNotExtensionRoot(target);
            }
            case "DELETE_ELEMENTS" -> {
                List<String> ids = cmd.strList("ids");
                List<String> relationshipIds = cmd.strList("relationshipIds");
                if (ids.isEmpty() && relationshipIds.isEmpty()) {
                    throw new ValidationException("Missing ids or relationshipIds");
                }
                for (String id : ids) {
                    ModelElement target = repository.findElement(id)
                            .orElseThrow(() -> new ValidationException("Unknown element: " + id));
                    // 与单条 DELETE_ELEMENT 保持同一套保护，避免批量通道绕过拒删根。
                    if (isProjectRoot(target)) {
                        throw new ValidationException("项目根节点不可删除");
                    }
                    assertNotExtensionRoot(target);
                }
                for (String id : relationshipIds) {
                    if (repository.findRelationship(id).isEmpty()) {
                        throw new ValidationException("Unknown relationship: " + id);
                    }
                }
            }
            case "CREATE_ELEMENTS" -> {
                // 批量建元素：通用扩展包等系统内容走这条通道。
                // 校验要「批内可见」——同一批里的父元素与被引用的元类尚未落库，
                // 因此包含关系与命名唯一性都必须把待建元素一并算进去。
                List<Map<String, Object>> rows = cmd.mapList("elements");
                if (rows.isEmpty()) {
                    throw new ValidationException("Missing required field: elements");
                }
                Map<String, ModelElement> pending = new LinkedHashMap<>();
                for (Map<String, Object> row : rows) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    if (pending.containsKey(id) || repository.elementExists(id)) {
                        throw new ValidationException("Element already exists: " + id);
                    }
                    String typeName = rowString(row, "type");
                    require(typeName, "type");
                    String name = rowString(row, "name");
                    require(name, "name");
                    ElementType child = ElementType.fromAny(typeName)
                            .orElseThrow(() -> new ValidationException("Unknown element type: " + typeName));
                    assertNameFormat(name);
                    ModelElement element = new ModelElement(id, typeName, name,
                            rowStringList(row, "stereotypes"), blankToNull(rowString(row, "ownerId")),
                            rowString(row, "documentation") == null ? "" : rowString(row, "documentation"),
                            rowStringMap(row, "taggedValues"), blankToNull(rowString(row, "xmiId")),
                            rowObjectMap(row, "properties"));
                    pending.put(id, element);
                }
                for (ModelElement element : pending.values()) {
                    assertContainment(repository, pending, element.ownerId(), ElementType.fromAny(element.type()).orElseThrow());
                    assertNameIsUnique(repository, pending, element.ownerId(), element.name(), element.id());
                    assertElementProperties(repository, pending, element);
                    Set<String> ancestors = new HashSet<>();
                    String owner = element.id();
                    while (owner != null) {
                        if (!ancestors.add(owner)) throw new ValidationException("Containment cycle is not allowed");
                        ModelElement parent = pending.get(owner);
                        owner = parent != null ? parent.ownerId() : repository.findElement(owner).map(ModelElement::ownerId).orElse(null);
                    }
                }
            }
            case "PASTE_ELEMENTS" -> {
                // 粘贴 / 副本：元素 + 批内关系 + 记法一条命令落库，一个 revision、一步撤销。
                // 元素沿用 CREATE_ELEMENTS 的「批内可见」校验；记法额外校验目标图的类型白名单与坐标。
                List<Map<String, Object>> rows = cmd.mapList("elements");
                if (rows.isEmpty()) {
                    throw new ValidationException("Missing required field: elements");
                }
                String pasteDiagramId = cmd.str("diagramId");
                Diagram pasteDiagram = null;
                if (pasteDiagramId != null && !pasteDiagramId.isBlank()) {
                    pasteDiagram = repository.findDiagram(pasteDiagramId)
                            .orElseThrow(() -> new ValidationException("Unknown diagram: " + pasteDiagramId));
                }
                Map<String, ModelElement> pending = new LinkedHashMap<>();
                for (Map<String, Object> row : rows) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    if (pending.containsKey(id) || repository.elementExists(id)) {
                        throw new ValidationException("Element already exists: " + id);
                    }
                    String typeName = rowString(row, "type");
                    require(typeName, "type");
                    String name = rowString(row, "name");
                    require(name, "name");
                    ElementType child = ElementType.fromAny(typeName)
                            .orElseThrow(() -> new ValidationException("Unknown element type: " + typeName));
                    assertNameFormat(name);
                    assertContainment(repository, pending, rowString(row, "ownerId"), child);
                    assertNameIsUnique(repository, pending, rowString(row, "ownerId"), name, null);
                    ModelElement element = new ModelElement(id, typeName, name,
                            rowStringList(row, "stereotypes"), blankToNull(rowString(row, "ownerId")),
                            rowString(row, "documentation") == null ? "" : rowString(row, "documentation"),
                            rowStringMap(row, "taggedValues"), blankToNull(rowString(row, "xmiId")),
                            rowObjectMap(row, "properties"));
                    assertElementProperties(repository, pending, element);
                    pending.put(id, element);
                }
                Set<String> notated = new LinkedHashSet<>();
                for (Map<String, Object> row : cmd.mapList("notations")) {
                    String elementId = rowString(row, "elementId");
                    require(elementId, "elementId");
                    ModelElement element = pending.get(elementId);
                    if (element == null) {
                        throw new ValidationException("Pasted notation references unknown element: " + elementId);
                    }
                    if (!notated.add(elementId)) {
                        throw new ValidationException("Duplicate notation in paste: " + elementId);
                    }
                    if (pasteDiagram == null) {
                        throw new ValidationException("Pasted notation requires diagramId");
                    }
                    assertDiagramAllows(pasteDiagram.kind(), ElementType.fromAny(element.type()).orElseThrow());
                    assertPosition(rowDecimal(row, "x"), rowDecimal(row, "y"));
                    assertOptionalSize(row, "width");
                    assertOptionalSize(row, "height");
                }
                Set<String> pasteRelationIds = new LinkedHashSet<>();
                for (Map<String, Object> row : cmd.mapList("relationships")) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    if (!pasteRelationIds.add(id) || repository.findRelationship(id).isPresent()) {
                        throw new ValidationException("Relationship already exists: " + id);
                    }
                    String type = rowString(row, "type");
                    require(type, "type");
                    RelationshipType relType = RelationshipType.fromAny(type)
                            .orElseThrow(() -> new ValidationException("Unknown relationship type: " + type));
                    String source = rowString(row, "sourceId");
                    String target = rowString(row, "targetId");
                    require(source, "sourceId");
                    require(target, "targetId");
                    if (!pending.containsKey(source) && !repository.elementExists(source)) {
                        throw new ValidationException("Relationship endpoint missing: " + source);
                    }
                    if (!pending.containsKey(target) && !repository.elementExists(target)) {
                        throw new ValidationException("Relationship endpoint missing: " + target);
                    }
                    if (pasteDiagram != null && !MetamodelRegistry.allowsRelationship(pasteDiagram.kind(), relType)) {
                        throw new ValidationException("Relationship «" + relType.code()
                                + "» is not allowed on " + pasteDiagram.kind().label());
                    }
                }
            }
            case "IMPORT_MODEL" -> {
                // 整包替换：一次性导入整套模型，元素、关系、图与记号只产生一个
                // revision 与一个 Patch。逐条 CREATE_ELEMENT 会把 revision 顶高、
                // WS 广播打爆，因此单独开这条通道。
                //
                // 校验的关键在于「校验的是替换后的世界」：旧内容会被整体清掉，
                // 因此命名唯一性与包含关系不能拿旧内容来比——否则导入自己导出的
                // 文件会因为「同名旧元素还在库里」而被误判为重名。
                List<Map<String, Object>> rows = cmd.mapList("elements");
                if (rows.isEmpty()) {
                    throw new ValidationException("Missing required field: elements");
                }
                // 扩展包保留在项目里，因此它既参与命名唯一性，也算「已存在」。
                Set<String> keepIds = ExtensionLibrary.subtreeIds(repository.elements());
                Map<String, ModelElement> pending = new LinkedHashMap<>();
                // 第一遍：只建索引与基本格式检查。包含关系、命名唯一性与引用存在性
                // 都要看整批，因此放到第二遍——否则「父元素排在子元素后面」
                // 这种合法的树形顺序会被误判成「所有者不存在」。
                for (Map<String, Object> row : rows) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    String typeName = rowString(row, "type");
                    require(typeName, "type");
                    String name = rowString(row, "name");
                    require(name, "name");
                    ElementType.fromAny(typeName)
                            .orElseThrow(() -> new ValidationException("Unknown element type: " + typeName));
                    if (pending.containsKey(id)) {
                        throw new ValidationException("Duplicate element id in import: " + id);
                    }
                    assertNameFormat(name);
                    pending.put(id, new ModelElement(id, typeName, name,
                            rowStringList(row, "stereotypes"), blankToNull(rowString(row, "ownerId")),
                            rowString(row, "documentation") == null ? "" : rowString(row, "documentation"),
                            rowStringMap(row, "taggedValues"), blankToNull(rowString(row, "xmiId")),
                            rowObjectMap(row, "properties")));
                }
                // 第二遍：在「替换后的世界」里做关系性校验。
                for (ModelElement element : pending.values()) {
                    ElementType child = ElementType.fromAny(element.type()).orElseThrow();
                    // 包含关系：父元素要么在本批，要么是保留下来的扩展包成员。
                    assertImportContainment(repository, pending, keepIds, element.ownerId(), child, element.id());
                    assertImportNameIsUnique(repository, pending, keepIds,
                            element.ownerId(), element.name(), element.id());
                    assertImportProperties(pending, keepIds, element);
                }
                for (Map<String, Object> row : cmd.mapList("relationships")) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    String type = rowString(row, "type");
                    require(type, "type");
                    RelationshipType.fromAny(type)
                            .orElseThrow(() -> new ValidationException("Unknown relationship type: " + type));
                    String source = rowString(row, "sourceId");
                    String target = rowString(row, "targetId");
                    require(source, "sourceId");
                    require(target, "targetId");
                    // 端点必须存在于替换后的世界：本批元素或保留下来的扩展包成员。
                    if (!pending.containsKey(source) && !keepIds.contains(source)) {
                        throw new ValidationException("Relationship endpoint missing: " + source);
                    }
                    if (!pending.containsKey(target) && !keepIds.contains(target)) {
                        throw new ValidationException("Relationship endpoint missing: " + target);
                    }
                }
                Set<String> diagramIds = new LinkedHashSet<>();
                for (Map<String, Object> row : cmd.mapList("diagrams")) {
                    String id = rowString(row, "id");
                    require(id, "id");
                    require(rowString(row, "name"), "name");
                    DiagramKind kind;
                    try {
                        kind = DiagramKind.fromCode(rowString(row, "kind"));
                    } catch (IllegalArgumentException ex) {
                        throw new ValidationException("Unknown diagram kind: " + rowString(row, "kind"));
                    }
                    if (!diagramIds.add(id)) {
                        throw new ValidationException("Duplicate diagram id in import: " + id);
                    }
                    for (String ref : rowStringList(row, "elementIds")) {
                        ModelElement element = pending.get(ref);
                        if (element == null && keepIds.contains(ref)) {
                            element = repository.findElement(ref).orElse(null);
                        }
                        if (element == null) {
                            throw new ValidationException("Diagram references missing element: " + ref);
                        }
                        ElementType.fromAny(element.type()).ifPresent(type -> assertDiagramAllows(kind, type));
                    }
                }
                for (Map<String, Object> row : cmd.mapList("notations")) {
                    String diagramId = rowString(row, "diagramId");
                    String elementId = rowString(row, "elementId");
                    require(diagramId, "diagramId");
                    require(elementId, "elementId");
                    if (!diagramIds.contains(diagramId)) {
                        throw new ValidationException("Unknown diagram: " + diagramId);
                    }
                    if (!pending.containsKey(elementId) && !keepIds.contains(elementId)) {
                        throw new ValidationException("Unknown element: " + elementId);
                    }
                }
            }
            case "RESTORE_IMPORTED" -> {
                // 撤销导入：校验还原出来的内容自身是否合法。
                if (cmd.mapList("elements").isEmpty()) {
                    throw new ValidationException("Nothing to restore");
                }
            }
            case "RESTORE_SUBTREE" -> {
                require(cmd.str("rootId"), "rootId");
                if (cmd.mapList("elements").isEmpty() && cmd.mapList("relationships").isEmpty()) {
                    throw new ValidationException("Nothing to restore");
                }
            }
            case "CREATE_NOTATION_INSTANCE" -> {
                String diagramId = cmd.str("diagramId"), elementId = cmd.str("elementId"), id = cmd.str("id");
                require(diagramId, "diagramId");
                require(elementId, "elementId");
                var diagram = repository.findDiagram(diagramId).orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                var element = repository.findElement(elementId).orElseThrow(() -> new ValidationException("Unknown element: " + elementId));
                assertDiagramUnfrozen(repository, diagramId);
                if (!Notation.isInstanceId(id) || repository.findNotation(id).isPresent()
                        || !diagram.elementIds().contains(elementId)
                        || List.of("seq", "act", "stm").contains(diagram.kind().code())
                        || diagram.custom()) {
                    throw new ValidationException("此图或图元不支持新增独立记法");
                }
                if (ElementType.fromAny(element.type()).map(type -> type == ElementType.PORT || type == ElementType.FLOW_PORT).orElse(false)) {
                    throw new ValidationException("依附端口不支持新增独立记法");
                }
                assertInstanceGeometry(cmd);
                if (cmd.payload().containsKey("style")) assertStylePatch(cmd.payload().get("style"));
            }
            case "MOVE_NOTATION_INSTANCE", "DELETE_NOTATION_INSTANCE" -> {
                String id = cmd.str("id");
                if (!Notation.isInstanceId(id)) throw new ValidationException("无效的记法标识");
                var notation = repository.findNotation(id).orElseThrow(() -> new ValidationException("Unknown notation: " + id));
                assertDiagramUnfrozen(repository, notation.diagramId());
                if (cmd.type().equals("MOVE_NOTATION_INSTANCE")) {
                    if ("on".equals(notation.style().get("positionLocked"))) throw new ValidationException("图元位置已固定");
                    assertInstanceGeometry(cmd);
                }
            }
            case "MOVE_NOTATION" -> {
                String diagramId = cmd.str("diagramId");
                String elementId = cmd.str("elementId");
                require(diagramId, "diagramId");
                require(elementId, "elementId");
                Diagram diagram = repository.findDiagram(diagramId)
                        .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                if (!diagram.elementIds().contains(elementId)) {
                    throw new ValidationException("Element " + elementId + " is not on diagram " + diagramId);
                }
                assertPositionUnlocked(repository, diagramId, elementId);
                double x = cmd.decimal("x");
                double y = cmd.decimal("y");
                assertPosition(x, y);
            }
            case "SET_NOTATIONS" -> assertSetNotations(cmd, repository);
            case "SET_NOTATION_STYLE" -> {
                // 图形样式：一次命令改一批记法（多选批量应用 / 预设 / 重置都是一个 revision）。
                List<Map<String, Object>> items = cmd.mapList("items");
                if (items.isEmpty()) {
                    throw new ValidationException("Missing required field: items");
                }
                if (items.size() > NOTATION_BATCH_MAX) {
                    throw new ValidationException("Too many notations in one command: " + items.size());
                }
                Set<String> seen = new HashSet<>();
                for (Map<String, Object> row : items) {
                    String id = rowString(row, "notationId");
                    require(id, "notationId");
                    if (!seen.add(id)) {
                        throw new ValidationException("Duplicate notation in batch: " + id);
                    }
                    if (repository.findNotation(id).isEmpty()) {
                        throw new ValidationException("Unknown notation: " + id);
                    }
                    assertDiagramUnfrozen(repository, repository.findNotation(id).orElseThrow().diagramId());
                    assertStylePatch(row.get("style"));
                }
            }
            case "SET_RELATION_STYLE" -> {
                String diagramId = cmd.str("diagramId");
                require(diagramId, "diagramId");
                repository.findDiagram(diagramId)
                        .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                assertDiagramUnfrozen(repository, diagramId);
                if (!(cmd.payload().get("items") instanceof List<?> items)
                        || items.isEmpty() || items.size() > NOTATION_BATCH_MAX) {
                    throw new ValidationException("Invalid relationship style batch size");
                }
                Set<String> seen = new HashSet<>();
                for (Object item : items) {
                    if (!(item instanceof Map<?, ?> row) || !(row.get("relationId") instanceof String id)
                            || !seen.add(id) || repository.findRelationship(id).isEmpty()) {
                        throw new ValidationException("Invalid or duplicate relationship in style batch");
                    }
                    assertStylePatch(row.get("style"));
                }
            }
            case "SET_DIAGRAM_STYLE" -> {
                var styles = NotationStyle.fromPropertyValue(cmd.payload().get("style"));
                if (!(styles.size() == 1 && styles.containsKey("frozen") && !Boolean.TRUE.equals(cmd.payload().get("replace")))) {
                    assertDiagramUnfrozen(repository, cmd.str("diagramId"));
                }
                // 图框样式按图保存：开关、边框色、标题都是这张图的表示层状态。
                String diagramId = cmd.str("diagramId");
                require(diagramId, "diagramId");
                repository.findDiagram(diagramId)
                        .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                assertStylePatch(cmd.payload().get("style"));
            }
            case "DELETE_NOTATION" -> require(cmd.str("id"), "id");
            case "CREATE_RELATIONSHIP" -> {
                require(cmd.str("id"), "id");
                require(cmd.str("type"), "type");
                String source = cmd.str("sourceId");
                String target = cmd.str("targetId");
                if (!repository.elementExists(source) || !repository.elementExists(target)) {
                    throw new ValidationException("Relationship endpoints must exist: " + source + " -> " + target);
                }
                RelationshipType relType = RelationshipType.fromAny(cmd.str("type"))
                        .orElseThrow(() -> new ValidationException(
                                "Unknown relationship type: " + cmd.str("type")));
                cmdObjectMap(cmd, "properties").forEach(ValidationEngine::assertAssociationEnd);
                // 带上 diagramId 时按图规范校验：组件工具箱只显示当前图允许的关系，服务端不信任前端过滤。
                String diagramId = cmd.str("diagramId");
                if (diagramId != null && !diagramId.isBlank()) {
                    Diagram diagram = repository.findDiagram(diagramId)
                            .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                    EffectiveDiagramSpec spec = EffectiveDiagramSpec.of(diagram, repository::findElement);
                    if (!spec.allows(relType)) {
                        throw new ValidationException("Relationship «" + relType.code()
                                + "» is not allowed on " + spec.label());
                    }
                }
                if ("generalization".equals(cmd.str("type"))
                        && createsCycle(target, source, repository.relationships())) {
                    throw new ValidationException("Generalization cycle is not allowed");
                }
                // 单值关系去重：前端防重入之外的服务端兜底，避免同源同目标堆出多条重合线。
                if (SINGLE_VALUED_RELATIONSHIPS.contains(relType)) {
                    boolean duplicate = repository.relationships().stream().anyMatch(relation ->
                            relation.type() != null && relation.type().equalsIgnoreCase(relType.code())
                                    && source.equals(relation.sourceId())
                                    && target.equals(relation.targetId()));
                    if (duplicate) {
                        throw new ValidationException("Relationship already exists: «" + relType.code()
                                + "» " + source + " -> " + target);
                    }
                }
            }
            case "DELETE_RELATIONSHIP", "DELETE_DIAGRAM" -> require(cmd.str("id"), "id");
            /*
             * 序列图时间槽顺序：一批消息的 messageOrder 一次写完（拖动重排不能拆成 N 条命令）。
             * 只接受 message 关系；序号必须是整数，重复由前端负责归一化，服务端只管值域。
             */
            case "SET_MESSAGE_ORDER" -> {
                List<Map<String, Object>> rows = cmd.mapList("items");
                if (rows.isEmpty()) {
                    throw new ValidationException("Missing required field: items");
                }
                for (Map<String, Object> row : rows) {
                    String id = rowString(row, "id");
                    Relationship relationship = repository.findRelationship(id)
                            .orElseThrow(() -> new ValidationException("Unknown relationship: " + id));
                    RelationshipType relType = RelationshipType.fromAny(relationship.type())
                            .orElseThrow(() -> new ValidationException(
                                    "Unknown relationship type: " + relationship.type()));
                    if (relType != RelationshipType.MESSAGE) {
                        throw new ValidationException("只有 «message» 关系有时间槽顺序: " + id);
                    }
                    if (Boolean.TRUE.equals(row.get("remove"))) {
                        continue;
                    }
                    Object order = row.get("order");
                    if (!(order instanceof Number number) || number.doubleValue() != Math.rint(number.doubleValue())) {
                        throw new ValidationException("消息顺序必须是整数: " + order);
                    }
                }
            }
            case "RENAME_DIAGRAM" -> {
                require(cmd.str("id"), "id");
                require(cmd.str("name"), "name");
                if (repository.findDiagram(cmd.str("id")).isEmpty()) {
                    throw new ValidationException("Unknown diagram: " + cmd.str("id"));
                }
            }
            case "CREATE_DIAGRAM" -> {
                require(cmd.str("id"), "id");
                if (repository.findDiagram(cmd.str("id")).isPresent()) {
                    throw new ValidationException("Diagram already exists: " + cmd.str("id"));
                }
                require(cmd.str("name"), "name");
                require(cmd.str("kind"), "kind");
                DiagramKind kind;
                try {
                    kind = DiagramKind.fromCode(cmd.str("kind"));
                } catch (IllegalArgumentException ex) {
                    throw new ValidationException("Unknown diagram kind: " + cmd.str("kind"));
                }
                // 图的宿主必须是命名空间/分类器：选着构造型、元类、属性就新建图时，
                // 图会挂到这些叶子元素下，随后工具箱创建的元素也跟着挂过去，
                // 表现为「自定义元模型重复出现在新建图下」。
                String hostId = blankToNull(cmd.str("ownerId"));
                if (hostId != null) {
                    ModelElement host = repository.findElement(hostId)
                            .orElseThrow(() -> new ValidationException("Unknown diagram owner: " + hostId));
                    ElementType hostType = ElementType.fromAny(host.type()).orElse(null);
                    if (hostType == null || NON_NAMESPACE_HOSTS.contains(hostType)) {
                        throw new ValidationException("Diagram owner must be a namespace or classifier: "
                                + hostType + " (" + hostId + ")");
                    }
                }
                String customTypeId = blankToNull(cmd.str("customTypeId"));
                if (customTypeId != null) {
                    ModelElement definition = repository.findElement(customTypeId)
                            .orElseThrow(() -> new ValidationException("Unknown diagram type: " + customTypeId));
                    if (ElementType.fromAny(definition.type()).orElse(null) != ElementType.DIAGRAM_TYPE) {
                        throw new ValidationException("不是图类型定义元素: " + customTypeId);
                    }
                }
                for (String ref : cmd.strList("elementIds")) {
                    ModelElement element = repository.findElement(ref)
                            .orElseThrow(() -> new ValidationException("Diagram references missing element: " + ref));
                    ElementType.fromAny(element.type()).ifPresent(type -> assertDiagramAllows(kind, type));
                }
                for (String ref : java.util.stream.Stream.concat(cmd.strList("relationshipIds").stream(),
                        cmd.strList("hiddenRelationshipIds").stream()).toList()) {
                    if (repository.findRelationship(ref).isEmpty()) {
                        throw new ValidationException("Diagram references missing relationship: " + ref);
                    }
                }
            }
            case "ADD_TO_DIAGRAM" -> {
                String diagramId = cmd.str("diagramId");
                String elementId = cmd.str("elementId");
                Diagram diagram = repository.findDiagram(diagramId)
                        .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                ModelElement element = repository.findElement(elementId)
                        .orElseThrow(() -> new ValidationException("Unknown element: " + elementId));
                ElementType.fromAny(element.type()).ifPresent(type -> assertDiagramAllows(diagram, type, repository));
                assertOptionalPosition(cmd);
            }
            case "SET_DIAGRAM_CONTENT" -> {
                String diagramId = cmd.str("diagramId");
                Diagram diagram = repository.findDiagram(diagramId)
                        .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
                if ((cmd.payload().containsKey("expectedElementIds") && !cmd.strList("expectedElementIds").equals(diagram.elementIds()))
                        || (cmd.payload().containsKey("expectedHiddenRelationshipIds")
                        && !cmd.strList("expectedHiddenRelationshipIds").equals(diagram.hiddenRelationshipIds()))) {
                    throw new ValidationException("图表内容已被其他操作修改，请重新选择");
                }
                List<String> refs = cmd.strList("elementIds");
                List<String> hidden = cmd.strList("hiddenRelationshipIds");
                Set<String> elements = new HashSet<>(refs);
                if (elements.size() != refs.size() || new HashSet<>(hidden).size() != hidden.size()) {
                    throw new ValidationException("Duplicate diagram member");
                }
                Set<String> existing = Set.copyOf(diagram.elementIds());
                for (String id : refs) {
                    if (existing.contains(id)) continue;
                    var element = repository.findElement(id)
                            .orElseThrow(() -> new ValidationException("Unknown element: " + id));
                    ElementType.fromAny(element.type()).ifPresent(type -> assertDiagramAllows(diagram, type, repository));
                }
                for (String id : hidden) {
                    if (!diagram.hiddenRelationshipIds().contains(id) && repository.findRelationship(id).isEmpty()) {
                        throw new ValidationException("Unknown relationship: " + id);
                    }
                }
                Set<String> placed = new HashSet<>();
                for (Map<String, Object> row : cmd.mapList("notations")) {
                    String id = rowString(row, "elementId");
                    String notationId = rowString(row, "id");
                    boolean instance = Notation.isInstanceId(notationId);
                    if (!elements.contains(id) || existing.contains(id) || !placed.add(instance ? notationId : id)
                            || (notationId != null && repository.findNotation(notationId).isPresent())) {
                        throw new ValidationException("Invalid diagram notation: " + id);
                    }
                    assertPosition(rowDecimal(row, "x"), rowDecimal(row, "y"));
                    if (!Double.isFinite(rowDecimal(row, "width")) || !Double.isFinite(rowDecimal(row, "height"))
                            || rowDecimal(row, "width") <= 0 || rowDecimal(row, "height") <= 0) {
                        throw new ValidationException("Invalid notation size");
                    }
                    assertStylePatch(row.get("style"));
                }
            }
            case "REMOVE_FROM_DIAGRAM" -> require(cmd.str("diagramId"), "diagramId");
            default -> throw new ValidationException("Unknown command type: " + cmd.type());
        }
    }

    /** 只按 affectedIds 涉及的分组做增量校验，结果随 Patch 广播。 */
    public String validateIncremental(ModelSnapshot snapshot, List<String> affectedIds) {
        List<String> issues = new ArrayList<>();
        Set<String> elementIds = new HashSet<>();
        for (ModelElement element : snapshot.elements()) {
            elementIds.add(element.id());
        }
        Set<String> diagramIds = new HashSet<>();
        for (Diagram diagram : snapshot.diagrams()) {
            diagramIds.add(diagram.id());
            for (String ref : diagram.elementIds()) {
                if (!elementIds.contains(ref)) {
                    issues.add("diagram " + diagram.id() + " references missing element " + ref);
                }
            }
        }
        for (Notation notation : snapshot.notations()) {
            if (!elementIds.contains(notation.elementId())
                    && (affectedIds.contains(notation.elementId()) || affectedIds.contains(notation.id()))) {
                issues.add("notation " + notation.id() + " has dangling element");
            }
            if (!diagramIds.contains(notation.diagramId()) && affectedIds.contains(notation.id())) {
                issues.add("notation " + notation.id() + " has dangling diagram");
            }
        }
        for (Relationship relationship : snapshot.relationships()) {
            if (!elementIds.contains(relationship.sourceId()) && affectedIds.contains(relationship.sourceId())) {
                issues.add("relationship " + relationship.id() + " has dangling source");
            }
            if (!elementIds.contains(relationship.targetId()) && affectedIds.contains(relationship.targetId())) {
                issues.add("relationship " + relationship.id() + " has dangling target");
            }
        }
        for (ModelElement element : snapshot.elements()) {
            if (!affectedIds.contains(element.id())) {
                continue;
            }
            for (ModelElement other : snapshot.elements()) {
                if (!element.id().equals(other.id())
                        && normalizeOwner(element.ownerId()).equals(normalizeOwner(other.ownerId()))
                        && normalize(element.name()).equals(normalize(other.name()))) {
                    issues.add("duplicate name in namespace " + normalizeOwner(element.ownerId())
                            + ": " + element.name());
                    break;
                }
            }
        }
        return issues.isEmpty() ? "ok" : String.join("; ", issues);
    }

    /**
     * 全量校验：结构完整性（ERROR）+ 需求追溯覆盖（WARNING），供校验问题面板与覆盖矩阵共用。
     *
     * <p>结构 ERROR 与 {@link #validateIncremental} 同源，但不按 affectedIds 过滤，一次扫完整快照；
     * 命名唯一性用规范化字符串分组，避免 O(n²)。系统提供的通用扩展包子树不计入重名与需求覆盖——
     * 那是元模型内容，不是用户模型质量问题。</p>
     *
     * <p>追溯 WARNING：需求未被 satisfy（无满足元素）或未被 verify（无验证）。方向沿用 SysML 约定——
     * satisfy/verify 的 source 是满足/验证元素、target 是需求；同时承认 satisfiedBy/verifiedBy 元属性
     * 与 TestCase.verifies 两种等价建模，任一成立即视为已覆盖。</p>
     */
    public List<ValidationIssue> validateFull(ModelSnapshot snapshot) {
        List<ValidationIssue> issues = new ArrayList<>(new SemanticModel(snapshot).issues());
        Set<String> extensionIds = ExtensionLibrary.subtreeIds(snapshot.elements());

        Map<String, ModelElement> elementById = new LinkedHashMap<>();
        for (ModelElement element : snapshot.elements()) {
            elementById.put(element.id(), element);
        }
        Set<String> elementIds = elementById.keySet();
        Map<String, Diagram> diagramById = new LinkedHashMap<>();
        for (Diagram diagram : snapshot.diagrams()) {
            diagramById.put(diagram.id(), diagram);
        }
        Set<String> diagramIds = diagramById.keySet();

        // 图引用了不存在的元素：定位到图本身，点击即开图。
        for (Diagram diagram : snapshot.diagrams()) {
            for (String ref : diagram.elementIds()) {
                if (!elementIds.contains(ref)) {
                    issues.add(ValidationIssue.error("DANGLING_DIAGRAM_ELEMENT",
                            "图「" + diagram.name() + "」引用了不存在的元素 " + ref,
                            "diagram", diagram.id(), diagram.name()));
                }
            }
        }
        // 记法悬空：指向不存在的元素或图，定位到所属图。
        for (Notation notation : snapshot.notations()) {
            Diagram owner = diagramById.get(notation.diagramId());
            String locateId = owner != null ? owner.id() : notation.diagramId();
            String locateName = owner != null ? owner.name() : notation.diagramId();
            if (!elementIds.contains(notation.elementId())) {
                issues.add(ValidationIssue.error("DANGLING_NOTATION_ELEMENT",
                        "记法 " + notation.id() + " 指向不存在的元素 " + notation.elementId(),
                        "diagram", locateId, locateName));
            }
            if (!diagramIds.contains(notation.diagramId())) {
                issues.add(ValidationIssue.error("DANGLING_NOTATION_DIAGRAM",
                        "记法 " + notation.id() + " 指向不存在的图 " + notation.diagramId(),
                        "diagram", locateId, locateName));
            }
        }
        // 关系端点悬空：定位到仍存在的另一端元素，便于直接跳转。
        for (Relationship relationship : snapshot.relationships()) {
            if (!elementIds.contains(relationship.sourceId())) {
                ModelElement anchor = elementById.get(relationship.targetId());
                issues.add(ValidationIssue.error("DANGLING_REL_SOURCE",
                        "关系「" + relationship.displayName() + "」的源端不存在 " + relationship.sourceId(),
                        "element",
                        anchor != null ? anchor.id() : relationship.id(),
                        anchor != null ? anchor.name() : relationship.displayName()));
            }
            if (!elementIds.contains(relationship.targetId())) {
                ModelElement anchor = elementById.get(relationship.sourceId());
                issues.add(ValidationIssue.error("DANGLING_REL_TARGET",
                        "关系「" + relationship.displayName() + "」的目标端不存在 " + relationship.targetId(),
                        "element",
                        anchor != null ? anchor.id() : relationship.id(),
                        anchor != null ? anchor.name() : relationship.displayName()));
            }
        }
        // 同命名空间重名（跳过系统扩展包）：按规范化 owner+name 分组，组内 >1 即逐个报。
        Map<String, List<ModelElement>> byNamespaceName = new LinkedHashMap<>();
        for (ModelElement element : snapshot.elements()) {
            if (extensionIds.contains(element.id())) {
                continue;
            }
            String key = normalizeOwner(element.ownerId()) + "\u0000" + normalize(element.name());
            byNamespaceName.computeIfAbsent(key, k -> new ArrayList<>()).add(element);
        }
        for (List<ModelElement> group : byNamespaceName.values()) {
            if (group.size() < 2) {
                continue;
            }
            for (ModelElement element : group) {
                issues.add(ValidationIssue.error("DUPLICATE_NAME",
                        "同命名空间内重名：" + element.name(),
                        "element", element.id(), element.name()));
            }
        }

        // 需求追溯覆盖：与覆盖矩阵同源，未满足 / 未验证各报一条 WARNING。
        for (RequirementCoverage coverage : requirementCoverage(snapshot)) {
            if (!coverage.satisfied()) {
                issues.add(ValidationIssue.warning("REQ_NOT_SATISFIED",
                        "需求「" + coverage.name() + "」尚未被任何元素满足（satisfy）",
                        "element", coverage.id(), coverage.name()));
            }
            if (!coverage.verified()) {
                issues.add(ValidationIssue.warning("REQ_NOT_VERIFIED",
                        "需求「" + coverage.name() + "」尚未被验证（verify / TestCase）",
                        "element", coverage.id(), coverage.name()));
            }
        }
        return issues;
    }

    /**
     * 需求覆盖明细：每条需求的 satisfy / verify 覆盖来源元素，供覆盖矩阵渲染。
     *
     * <p>方向沿用 SysML 约定——satisfy/verify 的 source 是满足/验证元素、target 是需求；
     * 同时承认 satisfiedBy/verifiedBy 元属性与 TestCase.verifies 两种等价建模，按 id 去重合并。
     * 系统扩展包子树不含需求实例，跳过。与 {@link #validateFull} 的追溯 WARNING 共用这一份计算。</p>
     */
    public List<RequirementCoverage> requirementCoverage(ModelSnapshot snapshot) {
        Set<String> extensionIds = ExtensionLibrary.subtreeIds(snapshot.elements());
        Map<String, ModelElement> elementById = new LinkedHashMap<>();
        for (ModelElement element : snapshot.elements()) {
            elementById.put(element.id(), element);
        }
        Map<String, Set<String>> satisfySources = new LinkedHashMap<>();
        Map<String, Set<String>> verifySources = new LinkedHashMap<>();
        for (Relationship relationship : snapshot.relationships()) {
            RelationshipType type = RelationshipType.fromAny(relationship.type()).orElse(null);
            if (type == RelationshipType.SATISFY) {
                satisfySources.computeIfAbsent(relationship.targetId(), k -> new LinkedHashSet<>())
                        .add(relationship.sourceId());
            } else if (type == RelationshipType.VERIFY) {
                verifySources.computeIfAbsent(relationship.targetId(), k -> new LinkedHashSet<>())
                        .add(relationship.sourceId());
            }
        }
        for (ModelElement element : snapshot.elements()) {
            if (ElementType.fromAny(element.type()).orElse(null) == ElementType.TEST_CASE) {
                for (String reqId : referenceValues(element.properties().get("verifies"))) {
                    verifySources.computeIfAbsent(reqId, k -> new LinkedHashSet<>()).add(element.id());
                }
            }
        }
        List<RequirementCoverage> result = new ArrayList<>();
        for (ModelElement element : snapshot.elements()) {
            if (extensionIds.contains(element.id())
                    || ElementType.fromAny(element.type()).orElse(null) != ElementType.REQUIREMENT) {
                continue;
            }
            Set<String> satisfiedBy = new LinkedHashSet<>(satisfySources.getOrDefault(element.id(), Set.of()));
            satisfiedBy.addAll(referenceValues(element.properties().get("satisfiedBy")));
            Set<String> verifiedBy = new LinkedHashSet<>(verifySources.getOrDefault(element.id(), Set.of()));
            verifiedBy.addAll(referenceValues(element.properties().get("verifiedBy")));
            result.add(new RequirementCoverage(element.id(), element.name(),
                    !satisfiedBy.isEmpty(), !verifiedBy.isEmpty(),
                    toCoverageRefs(satisfiedBy, elementById), toCoverageRefs(verifiedBy, elementById)));
        }
        return result;
    }

    private static List<RequirementCoverage.CoverageRef> toCoverageRefs(
            Set<String> ids, Map<String, ModelElement> byId) {
        List<RequirementCoverage.CoverageRef> refs = new ArrayList<>();
        for (String id : ids) {
            ModelElement element = byId.get(id);
            refs.add(new RequirementCoverage.CoverageRef(id, element != null ? element.name() : id));
        }
        return refs;
    }

/** 所有权规则：根节点只能是顶层容器；非根节点必须挂在允许包含该类型的父元素下。 */
    private void assertContainment(InMemoryModelRepository repository, String ownerId, ElementType child) {
        assertContainment(repository, Map.of(), ownerId, child);
    }

    /**
     * 所有权规则（含批内元素）。
     *
     * <p>{@code pending} 是同一条批量命令里尚未落库的元素：通用扩展包的子包与元类
     * 都在同一批里创建，父元素此时还不在仓储中，必须一并纳入判断。</p>
     */
    private void assertContainment(InMemoryModelRepository repository, Map<String, ModelElement> pending,
                                  String ownerId, ElementType child) {
        if (ownerId == null || ownerId.isBlank()) {
            if (!ContainmentRules.isRootAllowed(child)) {
                throw new ValidationException("Root element must be one of "
                        + ContainmentRules.ROOT_TYPES + "; got " + child);
            }
            // 项目根固定是 Package：Model 必须作为子元素建在根下，不能另起一个顶层节点，
            // 否则模型树会冒出第二个「看起来像项目根」的 Model。
            if (child == ElementType.MODEL) {
                throw new ValidationException(
                        "Model 必须建在项目根 Package 下，不能作为顶层元素");
            }
            return;
        }
        ModelElement parent = pending.get(ownerId);
        if (parent == null) {
            parent = repository.findElement(ownerId)
                    .orElseThrow(() -> {
                        if (repository.findDiagram(ownerId).isPresent()) {
                            throw new ValidationException(
                                    "Containment violation (SysML 规范): 不能在「图」下创建模型元素；"
                                            + "元素必须挂在包/块等模型元素下，图仅通过引用承载元素。");
                        }
                        throw new ValidationException("Owner element not found: " + ownerId);
                    });
        }
        ModelElement owner = parent;
        ElementType parentType = ElementType.fromAny(owner.type())
                .orElseThrow(() -> new ValidationException("Unknown owner element type: " + owner.type()));
        if (!ContainmentRules.allows(parentType, child)) {
            throw new ValidationException("Containment rule violation: " + parentType.label()
                    + " (" + parentType + ") cannot own " + child.label() + " (" + child + ")");
        }
    }

    /**
     * 项目根判定：id 固定为 {@code model-root} 的顶层元素。
     *
     * <p>按 id 而不是「所有顶层元素」判定：外部 XMI 常带多个顶层 Package，
     * 它们不该被当成项目根，否则拒删保护与单根语义会误伤合法模型。
     * 项目根的类型固定是 Package（见 {@link ProjectRoot}），存量快照里曾是 Model，
     * 回载时由 {@code ProjectRoot.normalize} 归一。</p>
     */
    private static boolean isProjectRoot(ModelElement element) {
        return ProjectRoot.isRoot(element) && ProjectRoot.ID.equals(element.id());
    }

    /**
     * 导入时的包含关系校验：在「替换后的世界」里判断。
     *
     * <p>与普通建元素的差别只有一处：父元素可以来自保留的扩展包子树，
     * 也可以来自本批；而库里那些即将被清掉的旧元素不算数。</p>
     */
    private void assertImportContainment(InMemoryModelRepository repository, Map<String, ModelElement> pending,
                                         Set<String> keepIds, String ownerId, ElementType child, String selfId) {
        if (ownerId == null || ownerId.isBlank()) {
            if (!ContainmentRules.isRootAllowed(child)) {
                throw new ValidationException("Root element must be one of "
                        + ContainmentRules.ROOT_TYPES + "; got " + child);
            }
            // 项目根固定是 Package：导入文件里的顶层 Model 一律不收。
            // 外部 XMI 的单一根会先被 ProjectRoot.normalize 归一成 Package，
            // 能走到这里的说明是额外的顶层 Model，收进来会破坏单根语义。
            if (child == ElementType.MODEL) {
                throw new ValidationException(
                        "Model 必须建在项目根 Package 下，不能作为顶层元素");
            }
            return;
        }
        ModelElement found = pending.get(ownerId);
        if (found == null && keepIds.contains(ownerId)) {
            found = repository.findElement(ownerId).orElse(null);
        }
        if (found == null) {
            throw new ValidationException("Owner element not found: " + ownerId);
        }
        final ModelElement parent = found;
        ElementType parentType = ElementType.fromAny(parent.type())
                .orElseThrow(() -> new ValidationException("Unknown owner element type: " + parent.type()));
        if (!ContainmentRules.allows(parentType, child)) {
            throw new ValidationException("Containment rule violation: " + parentType.label()
                    + " (" + parentType + ") cannot own " + child.label() + " (" + child + ")");
        }
    }

    /**
     * 导入时的命名唯一性：在「替换后的世界」里判断。
     *
     * <p>只与本批元素和保留的扩展包元素比较——库里即将被清掉的旧元素不算数，
     * 否则导入自己导出的文件会被误判为重名。</p>
     */
    private void assertImportNameIsUnique(InMemoryModelRepository repository, Map<String, ModelElement> pending,
                                           Set<String> keepIds, String ownerId, String name, String selfId) {
        String owner = normalizeOwner(ownerId);
        String normalized = normalize(name);
        for (ModelElement element : repository.elements()) {
            if (!keepIds.contains(element.id()) || Objects.equals(element.id(), selfId)) {
                continue;
            }
            if (normalizeOwner(element.ownerId()).equals(owner)
                    && normalize(element.name()).equals(normalized)) {
                throw new ValidationException("Duplicate element name in namespace " + owner + ": " + name);
            }
        }
        for (ModelElement element : pending.values()) {
            if (Objects.equals(element.id(), selfId)) {
                continue;
            }
            if (normalizeOwner(element.ownerId()).equals(owner)
                    && normalize(element.name()).equals(normalized)) {
                throw new ValidationException("Duplicate element name in namespace " + owner + ": " + name);
            }
        }
    }

    /**
     * 导入时的引用型属性校验：目标必须在本批或保留的扩展包里。
     *
     * <p>与 {@link #assertElementProperties} 的差别在于不查仓储——
     * 仓储里的旧元素马上要被清掉，引用它们等于留下悬空引用。</p>
     */
    private void assertImportProperties(Map<String, ModelElement> pending, Set<String> keepIds,
                                        ModelElement element) {
        ElementType type = ElementType.fromAny(element.type()).orElse(null);
        if (type == null) {
            return;
        }
        for (Map.Entry<String, Object> entry : element.properties().entrySet()) {
            PropertyCatalog.PropertySpec spec = PropertyCatalog.find(type, entry.getKey());
            if (spec == null || !PropertyCatalog.referencesElement(spec)) {
                continue;
            }
            for (String reference : referenceValues(entry.getValue())) {
                if (!pending.containsKey(reference) && !keepIds.contains(reference)) {
                    throw new ValidationException("引用的元素不存在: " + entry.getKey() + " → " + reference);
                }
            }
        }
    }

    /**
     * 通用扩展包是每个项目的公共内容，不允许整包删除。
     *
     * <p>删掉扩展包等于抽掉全项目的元类与构造型，所有「扩展的元类」引用都会悬空。
     * 包内的元类、构造型仍可自行增删。</p>
     */
    private static void assertNotExtensionRoot(ModelElement element) {
        if (ExtensionLibrary.isRoot(element.id())) {
            throw new ValidationException(
                    "通用扩展包不可删除：SysML / UML 的元类、构造型与标准库随项目提供，"
                            + "如需裁剪请删除包内的具体元类、构造型或类型。");
        }
    }

    /**
     * CREATE_ELEMENT / ADD_TO_DIAGRAM 可携带 x、y（拖放落点）。
     * 未提供时走默认格点布局；提供时必须与 MOVE_NOTATION 使用同一套画布边界。
     */
    private void assertOptionalPosition(Command cmd) {
        if (cmd.payload().get("x") == null && cmd.payload().get("y") == null) {
            return;
        }
        assertPosition(cmd.decimal("x"), cmd.decimal("y"));
    }

    /** 记号落点的统一边界：MOVE_NOTATION、SET_NOTATIONS、拖放创建走同一条规则。 */
    private static void assertPosition(double x, double y) {
        if (!Double.isFinite(x) || !Double.isFinite(y)
                || x < 0 || y < 0 || x > CANVAS_MAX_X || y > CANVAS_MAX_Y) {
            throw new ValidationException("Notation position out of canvas: " + x + "," + y);
        }
    }

    /**
     * SET_NOTATIONS：自动排布的批量落点。
     *
     * <p>逐节点发 MOVE_NOTATION 会把一次排布炸成几十条 revision、几十步撤销，
     * 所以整批走一条命令；批内每个落点仍按单条移动的同一套规则校验。</p>
     */
    private static void assertInstanceGeometry(Command cmd) {
        double x = cmd.decimal("x"), y = cmd.decimal("y");
        double width = cmd.decimal("width"), height = cmd.decimal("height");
        assertPosition(x, y);
        if (!Double.isFinite(width) || !Double.isFinite(height) || width <= 0 || height <= 0
                || x + width > CANVAS_MAX_X || y + height > CANVAS_MAX_Y) {
            throw new ValidationException("独立记法超出画布边界");
        }
    }

    private static void assertDiagramUnfrozen(InMemoryModelRepository repository, String diagramId) {
        if (diagramId == null) return;
        repository.findDiagram(diagramId).filter(diagram -> "on".equals(diagram.style().get("frozen"))).ifPresent(diagram -> {
            throw new ValidationException("图面已冻结: " + diagram.name());
        });
    }

    private static void assertPositionUnlocked(InMemoryModelRepository repository, String diagramId, String elementId) {
        repository.findPrimaryNotation(diagramId, elementId)
                .filter(notation -> "on".equals(notation.style().get("positionLocked"))).ifPresent(notation -> {
                    throw new ValidationException("图元位置已固定: " + elementId);
                });
    }

    private static void assertSetNotations(Command cmd, InMemoryModelRepository repository) {
        List<Map<String, Object>> items = cmd.mapList("items");
        List<Map<String, Object>> routes = cmd.mapList("routes");
        Object layout = cmd.payload().get("diagramStyle");
        if (layout != null) {
            if (!(layout instanceof Map<?, ?> patch) || !(patch.get("diagramId") instanceof String diagramId)) {
                throw new ValidationException("Missing diagram id for layout style");
            }
            repository.findDiagram(diagramId)
                    .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
            assertDiagramUnfrozen(repository, diagramId);
            assertStylePatch(patch.get("style"));
        }
        if (items.isEmpty() && routes.isEmpty() && cmd.strList("removeIds").isEmpty() && layout == null) {
            throw new ValidationException("Nothing to lay out");
        }
        if (items.size() > NOTATION_BATCH_MAX) {
            throw new ValidationException("Too many notations in one command: " + items.size()
                    + " > " + NOTATION_BATCH_MAX);
        }
        Set<String> seen = new HashSet<>();
        for (Map<String, Object> row : items) {
            String diagramId = rowString(row, "diagramId");
            String elementId = rowString(row, "elementId");
            require(diagramId, "diagramId");
            require(elementId, "elementId");
            assertDiagramUnfrozen(repository, diagramId);
            assertPositionUnlocked(repository, diagramId, elementId);
            if (!seen.add(diagramId + "/" + elementId)) {
                throw new ValidationException("Duplicate notation in batch: " + diagramId + "/" + elementId);
            }
            Diagram diagram = repository.findDiagram(diagramId)
                    .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
            if (!diagram.elementIds().contains(elementId)) {
                throw new ValidationException("Element " + elementId + " is not on diagram " + diagramId);
            }
            assertPosition(rowDecimal(row, "x"), rowDecimal(row, "y"));
            assertOptionalSize(row, "width");
            assertOptionalSize(row, "height");
            if (row.containsKey("style")) assertStylePatch(row.get("style"));
        }
        if (routes.size() > NOTATION_BATCH_MAX) {
            throw new ValidationException("Too many routes in one command: " + routes.size());
        }
        for (String id : cmd.strList("removeIds")) repository.findNotation(id).ifPresent(notation ->
                assertDiagramUnfrozen(repository, notation.diagramId()));
        Set<List<String>> seenRoutes = new HashSet<>();
        for (Map<String, Object> row : routes) {
            String diagramId = rowString(row, "diagramId");
            String relationId = rowString(row, "relationId");
            require(diagramId, "diagramId");
            require(relationId, "relationId");
            assertDiagramUnfrozen(repository, diagramId);
            if (!seenRoutes.add(List.of(diagramId, relationId))) {
                throw new ValidationException("Duplicate route in batch: " + relationId);
            }
            Diagram diagram = repository.findDiagram(diagramId)
                    .orElseThrow(() -> new ValidationException("Unknown diagram: " + diagramId));
            var relation = repository.findRelationship(relationId)
                    .orElseThrow(() -> new ValidationException("Unknown relationship: " + relationId));
            if (!diagram.elementIds().contains(relation.sourceId())
                    || !diagram.elementIds().contains(relation.targetId())) {
                throw new ValidationException("Relationship " + relationId + " is not on diagram " + diagramId);
            }
            if (!Boolean.TRUE.equals(row.get("remove"))) {
                assertLayoutRoute(row.get("points"));
            }
        }
    }

    private static void assertLayoutRoute(Object value) {
        if (!(value instanceof List<?> points) || points.size() < 2 || points.size() > 256) {
            throw new ValidationException("Invalid automatic route");
        }
        for (Object item : points) {
            if (!(item instanceof Map<?, ?> point)
                    || !(point.get("x") instanceof Number x)
                    || !(point.get("y") instanceof Number y)) {
                throw new ValidationException("Invalid automatic route point");
            }
            assertPosition(x.doubleValue(), y.doubleValue());
        }
    }

    /** 可选宽高（泳道排布随内容改记法尺寸）：携带时必须是有限正数，缺省则沿用原尺寸。 */
    private static void assertOptionalSize(Map<String, Object> row, String key) {
        if (!row.containsKey(key)) {
            return;
        }
        double value = rowDecimal(row, key);
        if (!Double.isFinite(value) || value <= 0) {
            throw new ValidationException("Notation " + key + " must be positive and finite: " + value);
        }
    }

    /** 规范图校验（无自定义上下文的批量/导入路径）。 */
    private void assertDiagramAllows(DiagramKind kind, ElementType type) {
        if (!MetamodelRegistry.allows(kind, type)) {
            throw new ValidationException("Element type " + type
                    + " is not allowed on " + kind.label());
        }
    }

    /** 校验元素能否进入某张图：自定义图按「有效规范」判，其余等价规范图校验。 */
    private void assertDiagramAllows(Diagram diagram, ElementType type, InMemoryModelRepository repository) {
        EffectiveDiagramSpec spec = EffectiveDiagramSpec.of(diagram, repository::findElement);
        if (!spec.allows(type)) {
            throw new ValidationException("Element type " + type
                    + " is not allowed on " + spec.label());
        }
    }

    /**
     * 通用属性写入的值类型校验：与 PropertyCatalog 声明的 ValueKind 一致。
     *
     * <p>引用型属性额外要求被引用的元素真实存在——界面上引用以「缩略图 + 名称」呈现，
     * 指向不存在的 id 只会显示成「未引用的元素」，属于脏数据。</p>
     */
    private void assertPropertyValue(InMemoryModelRepository repository,
            PropertyCatalog.PropertySpec spec, Object value, boolean remove) {
        if (remove) {
            return;
        }
        if (value == null) {
            throw new ValidationException("Missing property value: " + spec.key());
        }
        if ("taggedValues".equals(spec.key())) {
            if (!(value instanceof Map<?, ?>)) {
                throw new ValidationException("taggedValues 必须是 JSON 对象");
            }
            return;
        }
        switch (spec.kind()) {
            case BOOLEAN -> {
                if (!(value instanceof Boolean)) {
                    throw new ValidationException("Boolean property expects true/false: " + spec.key());
                }
            }
            case INTEGER, REAL -> {
                if (!(value instanceof Number)) {
                    throw new ValidationException("Numeric property expects a number: " + spec.key());
                }
            }
            case UNLIMITED_NATURAL -> {
                if (!(value instanceof Number) && !"*".equals(String.valueOf(value))) {
                    throw new ValidationException("UnlimitedNatural expects a number or '*': " + spec.key());
                }
            }
            case ENUM -> {
                if (!spec.options().contains(String.valueOf(value))) {
                    throw new ValidationException("Invalid enumeration value for " + spec.key()
                            + ": " + value + " (allowed: " + spec.options() + ")");
                }
            }
            case REFERENCE_LIST -> {
                if (!(value instanceof List<?>)) {
                    throw new ValidationException("List property expects an array: " + spec.key());
                }
                for (Object item : (List<?>) value) {
                    assertReferenceExists(repository, spec, item);
                }
            }
            case STRING_LIST -> {
                if (!(value instanceof List<?>)) {
                    throw new ValidationException("List property expects an array: " + spec.key());
                }
            }
            case REFERENCE -> {
                if (!(value instanceof String || value instanceof Number || value instanceof Boolean)) {
                    throw new ValidationException("Text property expects a scalar: " + spec.key());
                }
                assertReferenceExists(repository, spec, value);
            }
            case STRING, TEXT -> {
                if (!(value instanceof String || value instanceof Number || value instanceof Boolean)) {
                    throw new ValidationException("Text property expects a scalar: " + spec.key());
                }
            }
        }
    }

    /** 引用型属性的目标元素必须存在于当前模型，否则拒绝写入。 */
    private void assertReferenceExists(InMemoryModelRepository repository,
            PropertyCatalog.PropertySpec spec, Object value) {
        if (!PropertyCatalog.referencesElement(spec)) {
            // 少数引用型属性指向的是元模型或表达式文本，不做存在性校验。
            return;
        }
        String id = String.valueOf(value).trim();
        if (id.isEmpty()) {
            throw new ValidationException("引用属性不能为空: " + spec.key());
        }
        if (!repository.elementExists(id)) {
            throw new ValidationException("引用的元素不存在: " + spec.key() + " → " + id);
        }
    }

    private void assertNameFormat(String name) {
        if (name.length() > 120) {
            throw new ValidationException("Element name is too long (max 120 characters)");
        }
        for (int i = 0; i < name.length(); i++) {
            if (Character.isISOControl(name.charAt(i))) {
                throw new ValidationException("Element name must not contain control characters");
            }
        }
    }

    private void assertNameIsUnique(InMemoryModelRepository repository, String ownerId, String name, String selfId) {
        assertNameIsUnique(repository, Map.of(), ownerId, name, selfId);
    }

    /** 同命名空间命名唯一（含批内元素）：批量建元素时同批重名也要挡住。 */
    private void assertNameIsUnique(InMemoryModelRepository repository, Map<String, ModelElement> pending,
                                    String ownerId, String name, String selfId) {
        String owner = normalizeOwner(ownerId);
        String normalized = normalize(name);
        for (ModelElement element : repository.elements()) {
            if (Objects.equals(element.id(), selfId)) {
                continue;
            }
            if (normalizeOwner(element.ownerId()).equals(owner) && normalize(element.name()).equals(normalized)) {
                throw new ValidationException("Duplicate element name in namespace " + owner + ": " + name);
            }
        }
        for (ModelElement element : pending.values()) {
            if (Objects.equals(element.id(), selfId)) {
                continue;
            }
            if (normalizeOwner(element.ownerId()).equals(owner) && normalize(element.name()).equals(normalized)) {
                throw new ValidationException("Duplicate element name in namespace " + owner + ": " + name);
            }
        }
    }

    /**
     * 批量建元素时的属性值校验：引用型属性指向的元素必须已存在或同批创建。
     *
     * <p>通用扩展包里的元类通过「扩展的元类」互相引用，这些目标往往就在同一批里，
     * 因此存在性判断必须把批内元素算进去。</p>
     */
    private void assertElementProperties(InMemoryModelRepository repository,
                                          Map<String, ModelElement> pending, ModelElement element) {
        ElementType type = ElementType.fromAny(element.type()).orElse(null);
        if (type == null) {
            return;
        }
        for (Map.Entry<String, Object> entry : element.properties().entrySet()) {
            if (REQUIREMENT_IMPORT_BASE.equals(entry.getKey())) {
                assertRequirementImportBase(type, entry.getValue());
                continue;
            }
            if (SCHEDULE_DATES.equals(entry.getKey())) {
                assertScheduleDates(type, entry.getValue());
                continue;
            }
            // 定制属性走 Customization 白名单：批量创建（预置扩展图播种）同样受控，
            // 否则可以绕过 UPDATE_PROPERTY 往模型里塞非法基底 / 未知元素类型。
            if (Customization.isCustomKey(entry.getKey())) {
                assertCustomProperty(type, entry.getKey(), entry.getValue(), false);
                continue;
            }
            PropertyCatalog.PropertySpec spec = PropertyCatalog.find(type, entry.getKey());
            if (spec == null || !PropertyCatalog.referencesElement(spec)) {
                continue;
            }
            for (String reference : referenceValues(entry.getValue())) {
                if (!repository.elementExists(reference) && !pending.containsKey(reference)) {
                    throw new ValidationException("引用的元素不存在: " + entry.getKey() + " → " + reference);
                }
            }
        }
    }

    /**
     * 定制属性（{@code custom:*}）的落库前校验：目标元素必须是图类型定义或标签定义，
     * 键与值都要过 {@link Customization} 白名单。
     */
    private static void assertCustomProperty(ElementType ownerType, String key, Object value, boolean remove) {
        boolean customization = ownerType == ElementType.DIAGRAM_TYPE
                || ownerType == ElementType.TAG_DEFINITION;
        if (!customization) {
            throw new ValidationException("定制属性只能写在图类型或标签定义上: " + key);
        }
        try {
            Customization.validate(key, value, remove);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException(ex.getMessage());
        }
    }

    /** 引用型属性值可能是单个 id，也可能是一组 id。 */
    private static List<String> referenceValues(Object value) {
        if (value instanceof List<?> list) {
            return list.stream().map(String::valueOf)
                    .map(String::trim).filter(item -> !item.isEmpty()).toList();
        }
        if (value == null) {
            return List.of();
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? List.of() : List.of(text);
    }

    /**
     * 样式补丁：必须是键值对象；非空值全部过 {@link NotationStyle} 白名单与取值校验。
     * 空串 / null 是「删除该键」的标记，不进入校验也不落库。
     */
    private static void assertStylePatch(Object raw) {
        if (!(raw instanceof Map<?, ?> map)) {
            throw new ValidationException("样式必须是键值对象");
        }
        Map<String, String> effective = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : NotationStyle.normalize(map).entrySet()) {
            if (!entry.getValue().isEmpty()) {
                effective.put(entry.getKey(), entry.getValue());
            }
        }
        try {
            NotationStyle.validate(effective);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("样式不合法: " + ex.getMessage());
        }
    }

    /** 走线注解值必须是 ≥2 个 {x,y} 数字拐点，杜绝非法坐标落库后前端读回崩溃。 */
    private static void assertRouteValue(Object value) {
        if (!(value instanceof List<?> rows) || rows.size() < 2) {
            throw new ValidationException("走线至少需要两个拐点");
        }
        for (Object row : rows) {
            if (!(row instanceof Map<?, ?> point)) {
                throw new ValidationException("走线拐点必须是 {x,y} 对象");
            }
            if (!(point.get("x") instanceof Number) || !(point.get("y") instanceof Number)) {
                throw new ValidationException("走线拐点坐标必须是数字");
            }
        }
    }

    private boolean createsCycle(String start, String target, Collection<Relationship> existing) {
        Map<String, List<String>> parents = new HashMap<>();
        for (Relationship relationship : existing) {
            if ("generalization".equals(relationship.type())) {
                parents.computeIfAbsent(relationship.sourceId(), key -> new ArrayList<>()).add(relationship.targetId());
            }
        }
        return reaches(start, target, parents, new HashSet<>());
    }

    private boolean reaches(String node, String target, Map<String, List<String>> parents, Set<String> seen) {
        if (node.equals(target)) {
            return true;
        }
        if (!seen.add(node)) {
            return false;
        }
        for (String parent : parents.getOrDefault(node, List.of())) {
            if (reaches(parent, target, parents, seen)) {
                return true;
            }
        }
        return false;
    }

    private static String normalizeOwner(String ownerId) {
        return ownerId == null ? "" : ownerId.trim();
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static void require(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new ValidationException("Missing required field: " + field);
        }
    }

    /* ── 批量命令的元素行读取（CREATE_ELEMENTS 的 payload 是一组元素行） ── */

    /** 命令 payload 里的对象型字段（CREATE_ELEMENT 的规范元属性包）。 */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> cmdObjectMap(Command cmd, String key) {
        Object value = cmd.payload().get(key);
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

    private static String orEmpty(String value) {
        return value == null ? "" : value;
    }

    private static String rowString(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value == null ? null : value.toString();
    }

    private static double rowDecimal(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        try {
            return Double.parseDouble(String.valueOf(value));
        } catch (RuntimeException ex) {
            throw new ValidationException("Invalid numeric field: " + key);
        }
    }

    private static List<String> rowStringList(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        return list.stream().map(String::valueOf).toList();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> rowStringMap(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (!(value instanceof Map<?, ?> map)) {
            return Map.of();
        }
        Map<String, String> result = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            result.put(String.valueOf(entry.getKey()), String.valueOf(entry.getValue()));
        }
        return result;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> rowObjectMap(Map<String, Object> row, String key) {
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

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
