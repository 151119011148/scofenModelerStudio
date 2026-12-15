package com.scofen.model.web.api;

import com.scofen.model.core.Command;
import com.scofen.model.core.CommandExecutor;
import com.scofen.model.core.Patch;
import com.scofen.model.core.ProjectRoot;
import com.scofen.model.core.ValidationEngine;
import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.ContainmentRules;
import com.scofen.model.metamodel.DiagramKind;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ExtensionLibrary;
import com.scofen.model.metamodel.MetamodelRegistry;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.metamodel.NodeSizeCatalog;
import com.scofen.model.metamodel.NotationStyle;
import com.scofen.model.metamodel.PropertyCatalog;
import com.scofen.model.metamodel.RelationshipType;
import com.scofen.model.web.persistence.PersistenceServiceFactory;
import com.scofen.model.web.rbac.Permission;
import com.scofen.model.web.rbac.RequiresPermission;
import com.scofen.model.web.project.ProjectRegistry;
import com.scofen.model.web.project.ProjectAccess;
import com.scofen.model.web.project.ProjectAnalysis;
import com.scofen.model.web.project.ProjectWorkflow;
import com.scofen.model.web.auth.AuthController;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.ws.PatchBroker;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class ModelController {

    public static final String PRODUCT_NAME = "Scofen Modeler Studio";
    public static final String TAGLINE = "One model. Ten views.";

    private final CommandExecutor executor;
    private final PatchBroker broker;
    private final PersistenceServiceFactory persistenceFactory;
    /** 单元测试可直接构造本类；Spring 运行时注入多项目路由。 */
    private ProjectRegistry projects;
    private ProjectAccess access;
    private ProjectWorkflow workflow;

    public ModelController(CommandExecutor executor, PatchBroker broker,
                           PersistenceServiceFactory persistenceFactory) {
        this.executor = executor;
        this.broker = broker;
        this.persistenceFactory = persistenceFactory;
    }

    @Autowired
    public void setProjectRegistry(ProjectRegistry projects) {
        this.projects = projects;
    }

    @Autowired
    void setProjectWorkflow(ProjectAccess access, ProjectWorkflow workflow) {
        this.access = access;
        this.workflow = workflow;
    }

    private CommandExecutor forProject(String projectId) {
        return projects == null ? executor : projects.resolve(projectId);
    }

    public Map<String, Object> health(String sessionId) {
        return health(sessionId, "");
    }

    @GetMapping("/health")
    public Map<String, Object> healthHttp(
            @RequestHeader(value = "X-Scofen-Session", defaultValue = "default") String sessionId,
            @RequestHeader(value = ProjectAccess.HEADER, defaultValue = "") String projectId,
            @RequestAttribute(value = AuthController.PRINCIPAL_ATTRIBUTE, required = false) Principal principal) {
        if (access == null || !access.grant(ProjectAccess.projectId(projectId), principal).canView()) {
            return Map.of("status", "UP", "product", PRODUCT_NAME);
        }
        return health(ProjectAccess.session(principal, sessionId), projectId);
    }

    public Map<String, Object> health(String sessionId, String projectId) {
        CommandExecutor current = forProject(projectId);
        return Map.of(
                "status", "UP",
                "product", PRODUCT_NAME,
                "tagline", TAGLINE,
                "revision", current.revision(),
                "diagramKinds", MetamodelRegistry.diagramCount(),
                "onlineSessions", broker.sessionCount(),
                "persistence", persistenceFactory.enabled()
                        ? "MySQL 8.x (write-through)" : "in-memory (M0)",
                "undoDepth", current.undoDepth(sessionId),
                "redoDepth", current.redoDepth(sessionId));
    }

    public ModelSnapshot model() {
        return model("");
    }

    @GetMapping("/model")
    @RequiresPermission(Permission.MODEL_VIEW)
    public ModelSnapshot model(
            @RequestHeader(value = "X-Scofen-Project", defaultValue = "") String projectId) {
        return forProject(projectId).snapshot();
    }

    public Map<String, Object> validation() {
        return validation("");
    }

    /**
     * 全量校验报告：结构 ERROR + 需求追溯 WARNING，附按严重度计数。
     * 前端校验问题面板与需求覆盖矩阵共用这一份服务端权威结果，不在浏览器里重算规则。
     */
    @GetMapping("/validation")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> validation(
            @RequestHeader(value = "X-Scofen-Project", defaultValue = "") String projectId) {
        return ProjectAnalysis.coverage(forProject(projectId).snapshot(),
                workflow == null ? List.of() : workflow.evidence(ProjectAccess.projectId(projectId)));
    }

    @GetMapping("/metamodel/diagrams")
    @RequiresPermission(Permission.MODEL_VIEW)
    public List<Map<String, Object>> diagrams() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (DiagramKind kind : DiagramKind.values()) {
            MetamodelRegistry.DiagramSpec spec = MetamodelRegistry.spec(kind);
            result.add(Map.of(
                    "code", kind.code(),
                    "label", kind.label(),
                    "labelEn", kind.labelEn(),
                    "layout", spec.layout(),
                    "elementTypes", spec.elements().size(),
                    "allowedTypes", spec.elements().stream().map(ElementType::name).sorted().toList(),
                    "allowedRelationships", spec.relationships().stream()
                            .map(RelationshipType::code).sorted().toList(),
                    "validationGroup", spec.validationGroup()));
        }
        return result;
    }

    /**
     * 用户定制目录：自定义图类型（按项目快照实时计算）与定制属性字典。
     *
     * <p>参照 MagicDraw / M-Design 的 Custom Diagram 与 Profile 定制。自定义图类型以
     * DiagramType 元素存在于项目里，这里把每条定义解析成与规范图同构的 DiagramSpec
     * （允许集合 = 基底规范 ∩ 用户白名单），前端工具箱与新建图对话框直接用它，
     * 与服务端校验共用 EffectiveDiagramSpec，杜绝「界面能画但服务端拒绝」。</p>
     */
    @GetMapping("/metamodel/customization")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> customization(
            @RequestHeader(value = "X-Scofen-Project", defaultValue = "") String projectId) {
        ModelSnapshot snapshot = forProject(projectId).snapshot();
        List<Map<String, Object>> diagramTypes = new ArrayList<>();
        for (com.scofen.model.metamodel.ModelElement definition : snapshot.elements()) {
            if (ElementType.fromAny(definition.type()).orElse(null) != ElementType.DIAGRAM_TYPE) {
                continue;
            }
            String customId = definition.id();
            com.scofen.model.metamodel.Diagram probe = com.scofen.model.metamodel.Diagram.of(
                    "probe", DiagramKind.PKG, "", "", List.of(), customId);
            com.scofen.model.metamodel.EffectiveDiagramSpec spec =
                    com.scofen.model.metamodel.EffectiveDiagramSpec.of(probe,
                            id -> snapshot.elements().stream().filter(e -> e.id().equals(id)).findFirst());
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", customId);
            row.put("code", customId);
            row.put("name", definition.name());
            row.put("label", definition.name());
            row.put("labelEn", spec.labelEn());
            row.put("baseKind", spec.baseKind().code());
            row.put("layout", spec.layout());
            row.put("validationGroup", spec.validationGroup());
            row.put("allowedTypes", spec.elements().stream().map(ElementType::name).sorted().toList());
            row.put("allowedRelationships", spec.relationships().stream()
                    .map(RelationshipType::code).sorted().toList());
            row.put("elementTypes", spec.elements().size());
            row.put("custom", Boolean.TRUE);
            // 预置图库里的定义与用户手建的完全同构，只有归属不同：前端要据此分开展示，
            // 否则「新建图类型」的编号会被预置模板顶高、定制面板也永远等不到空态。
            row.put("preset", com.scofen.model.metamodel.DiagramTypeLibrary.LIBRARY_PACKAGE_ID
                    .equals(definition.ownerId()) || com.scofen.model.metamodel.ExtensionLibrary.ownsId(definition.id()));
            row.put("frameTitle", com.scofen.model.metamodel.EffectiveDiagramSpec.frameTitleTemplate(definition));
            diagramTypes.add(row);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("diagramTypes", diagramTypes);
        result.put("keyLabels", com.scofen.model.metamodel.Customization.keyLabels());
        result.put("tagTypes", com.scofen.model.metamodel.Customization.tagTypes());
        result.put("prefix", com.scofen.model.metamodel.Customization.PREFIX);
        result.put("presets", presetRows(snapshot));
        result.put("presetPackage", Map.of(
                "id", com.scofen.model.metamodel.DiagramTypeLibrary.LIBRARY_PACKAGE_ID,
                "name", com.scofen.model.metamodel.DiagramTypeLibrary.LIBRARY_PACKAGE_NAME));
        return result;
    }

    /**
     * 预置扩展图模板清单：随产品附带的一批 MBSE 图模板（对标 MagicDraw 的图种类库）。
     *
     * <p>每条都带 {@code installed} 标记——已落库为模型元素的说明项目里已经有了，
     * 「载入预置扩展图」按钮据此只补缺失的那些。</p>
     */
    private static List<Map<String, Object>> presetRows(ModelSnapshot snapshot) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (com.scofen.model.metamodel.DiagramTypeLibrary.Preset preset
                : com.scofen.model.metamodel.DiagramTypeLibrary.presets()) {
            boolean installed = snapshot.elements().stream().anyMatch(e -> e.id().equals(preset.id()));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", preset.id());
            row.put("name", preset.name());
            row.put("label", preset.name());
            row.put("labelEn", preset.labelEn());
            row.put("baseKind", preset.baseKind());
            row.put("allowedTypes", preset.allowedTypes());
            row.put("allowedRelationships", preset.allowedRels());
            row.put("frameTitle", "{图种}");
            row.put("documentation", preset.documentation());
            row.put("installed", installed);
            rows.add(row);
        }
        return rows;
    }

    /** 关系类型目录：组件工具箱「关系」分组与新建关系弹窗共用，前端不硬编码类型清单。 */
    @GetMapping("/metamodel/relationships")
    @RequiresPermission(Permission.MODEL_VIEW)
    public List<Map<String, Object>> relationships() {
        List<Map<String, Object>> result = new ArrayList<>();
        for (RelationshipType type : RelationshipType.values()) {
            result.add(Map.of(
                    "code", type.code(),
                    "label", type.label(),
                    "labelEn", type.labelEn(),
                    "stereotype", type.stereotype(),
                    "family", type.family(),
                    "directed", type.directed(),
                    // 规范元类与出处：关系不只是画布上的一条线，界面上可显示它归属于哪个元类。
                    "metaclass", type.metaclass().name(),
                    "metaclassName", type.metaclass().umlName(),
                    "spec", type.spec(),
                    "stereotypeRelationship", type.stereotypeRelationship()));
        }
        return result;
    }

    /**
     * 图形样式字典：节点 / 连线 / 图框三处共用的键、取值区间与枚举由服务端下发，
     * 样式面板据此构造控件——界面能给出的每个键都必然能被写入命令接受。
     */
    @GetMapping("/metamodel/styles")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> styles() {
        Map<String, Object> numbers = new LinkedHashMap<>();
        NotationStyle.NUMBER_KEYS.forEach((key, range) -> numbers.put(key, List.of(range[0], range[1])));
        Map<String, Object> enums = new LinkedHashMap<>();
        NotationStyle.ENUM_KEYS.forEach((key, values) -> enums.put(key, new ArrayList<>(new TreeSet<>(values))));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("keys", NotationStyle.keys());
        result.put("colors", new ArrayList<>(new TreeSet<>(NotationStyle.COLOR_KEYS)));
        result.put("numbers", numbers);
        result.put("enums", enums);
        result.put("text", List.of(NotationStyle.FRAME_TITLE));
        result.put("maxTitle", NotationStyle.FRAME_TITLE_MAX);
        return result;
    }

    /**
     * UML 2.5.1 / SysML 1.6 元属性全集：档位定义、元类继承链、每种元素类型的完整属性表。
     * 前端不得硬编码属性清单，按 types[type].properties 渲染属性窗口。
     */
    @GetMapping("/metamodel/properties")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> properties() {
        return PropertyCatalog.describe();
    }

    /**
     * 通用扩展包清单 + 只读元素定义：SysML / UML 的元类与构造型由元模型层提供。
     *
     * <p>扩展包与项目模型是「隔离 + 内嵌」的关系：这里下发的 {@code elements} 取自静态
     * 元模型目录，不读项目快照、也不随项目 revision 变化；界面只在模型树里内嵌一个
     * 可显示/隐藏的虚拟分组来浏览它，不把它计入项目元素数、不参与项目筛选与命令。
     * 项目快照里物化的同名元素仅用于让引用型属性（扩展的元类 / 构造型）可定位。</p>
     */
    @GetMapping("/metamodel/extension")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> extension() {
        List<Map<String, Object>> packages = new ArrayList<>();
        for (ExtensionLibrary.PackageInfo info : ExtensionLibrary.packages()) {
            packages.add(Map.of(
                    "id", info.id(),
                    "parentId", info.parentId() == null ? "" : info.parentId(),
                    "kind", info.kind(),
                    "name", info.name(),
                    "label", info.label(),
                    "labelEn", info.labelEn(),
                    "metaclassCount", info.metaclassCount(),
                    "stereotypeCount", info.stereotypeCount(),
                    "relationshipCount", info.relationshipCount()));
        }
        // 静态只读定义：与项目快照隔离，界面据此内嵌渲染扩展包树。
        List<Map<String, Object>> elements = new ArrayList<>();
        for (ExtensionLibrary.Definition definition : ExtensionLibrary.definitions(ProjectRoot.ID)) {
            Map<String, Object> element = new LinkedHashMap<>();
            element.put("id", definition.id());
            element.put("type", definition.type());
            element.put("name", definition.name());
            element.put("ownerId", definition.ownerId());
            element.put("documentation", definition.documentation());
            element.put("stereotypes", definition.stereotypes());
            element.put("properties", definition.properties());
            element.put("taggedValues", Map.of());
            element.put("xmiId", null);
            elements.add(element);
        }
        return Map.of("packages", packages, "elements", elements);
    }

    /** 元模型包含规则下发给前端：右键菜单只列出规范允许的父子组合。 */
    @GetMapping("/metamodel/containment")
    @RequiresPermission(Permission.MODEL_VIEW)
    public Map<String, Object> containment() {        List<Map<String, Object>> rules = new ArrayList<>();
        for (ElementType parent : ElementType.values()) {
            rules.add(Map.of(
                    "parent", parent.name(),
                    "parentLabel", parent.label(),
                    "parentLabelEn", parent.labelEn(),
                    "children", ContainmentRules.childrenOf(parent).stream().map(this::typeInfo).toList()));
        }
        List<Map<String, Object>> types = new ArrayList<>();
        for (ElementType type : ElementType.values()) {
            types.add(typeInfo(type));
        }
        return Map.of(
                "rootTypes", ContainmentRules.ROOT_TYPES.stream().map(ElementType::name).toList(),
                "rules", rules,
                "types", types,
                "canvas", Map.of("maxX", ValidationEngine.CANVAS_MAX_X,
                        "maxY", ValidationEngine.CANVAS_MAX_Y,
                        "width", 640.0, "height", 420.0),
                "node", Map.of("width", ValidationEngine.NODE_WIDTH,
                        "height", ValidationEngine.NODE_HEIGHT),
                // 按「图种:元素类型」偏离全局默认的尺寸（目前只有扩展图）。
                "nodeSizes", NodeSizeCatalog.deviations());
    }

    private Map<String, Object> typeInfo(ElementType type) {
        return Map.of(
                "code", type.name(),
                "uml", type.umlName(),
                "label", type.label(),
                "labelEn", type.labelEn(),
                "stereotype", type.stereotype(),
                // 类型档次：ADVANCED 收在工具箱「更多规范类型」里，默认不铺开。
                "tier", type.tier().name());
    }

    public Patch commands(CommandRequest request, String sessionId) {
        return commands(request, sessionId, "");
    }

    @PostMapping("/commands")
    @RequiresPermission(Permission.MODEL_EDIT)
    public Patch commandsHttp(@RequestBody CommandRequest request,
                          @RequestHeader(value = "X-Scofen-Session", defaultValue = "default") String sessionId,
                          @RequestHeader(value = ProjectAccess.HEADER, defaultValue = "") String projectId,
                          @RequestAttribute(AuthController.PRINCIPAL_ATTRIBUTE) Principal principal) {
        String command = java.util.Objects.toString(request.type(), "");
        if (command.startsWith("RESTORE_") || command.equals("IMPORT_MODEL")
                || (command.startsWith("DELETE_") && !command.equals("DELETE_NOTATION_INSTANCE")
                    && !principal.hasPermission(Permission.MODEL_DELETE.code()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前角色不能执行此命令");
        }
        return commands(request, ProjectAccess.session(principal, sessionId), projectId);
    }

    public Patch commands(CommandRequest request, String sessionId, String projectId) {
        String clientCmdId = request.clientCmdId() == null || request.clientCmdId().isBlank()
                ? UUID.randomUUID().toString()
                : request.clientCmdId();
        // 载荷缺失按校验失败处理：Command 内部 Map.copyOf(null) 会抛 NPE 变成 500，
        // 客户端拿到的应是可诊断的 400，而不是「服务器内部错误」。
        Map<String, Object> payload = request.payload() == null ? Map.of() : request.payload();
        Command command = new Command(request.type(), payload, request.baseRevision(), clientCmdId);
        CommandExecutor runtime = forProject(projectId);
        if ("PASTE_MODEL".equals(command.type())) {
            if (!(payload.get("operations") instanceof List<?> rows) || rows.isEmpty() || rows.size() > 20_000) {
                throw new ValidationException("无效的模型粘贴内容");
            }
            var allowed = java.util.Set.of("CREATE_ELEMENTS", "CREATE_RELATIONSHIP", "CREATE_DIAGRAM",
                    "SET_DIAGRAM_CONTENT", "SET_DIAGRAM_STYLE", "CREATE_NOTATION_INSTANCE", "UPDATE_PROPERTY");
            List<Command> operations = new ArrayList<>();
            for (var item : rows) {
                if (!(item instanceof Map<?, ?> row) || !(row.get("type") instanceof String type) || !allowed.contains(type)
                        || !(row.get("payload") instanceof Map<?, ?> nested)) {
                    throw new ValidationException("模型粘贴包含不支持的操作");
                }
                Map<String, Object> body = new LinkedHashMap<>();
                nested.forEach((key, value) -> body.put(String.valueOf(key), value));
                if (type.equals("UPDATE_PROPERTY") && (!(body.get("key") instanceof String key)
                        || !(key.startsWith("route:") || key.startsWith("style:")))) {
                    throw new ValidationException("引用粘贴只允许复制图上的连线表示");
                }
                operations.add(Command.of(type, 0, clientCmdId + ":" + operations.size(), body));
            }
            return runtime.executeBatch(sessionId, command.baseRevision(), clientCmdId, operations);
        }
        if ("SET_ASSOCIATION_ENDS".equals(command.type())) {
            return runtime.executeBatch(sessionId, command.baseRevision(), clientCmdId, associationUpdates(payload, runtime.snapshot()));
        }
        if ("SET_COMMON_PROPERTY".equals(command.type())) {
            String key = command.str("key");
            var ids = command.strList("ids");
            if (key == null || !List.of("documentation", "visibility").contains(key)
                    || ids.size() < 2 || ids.size() > 100 || new java.util.HashSet<>(ids).size() != ids.size()
                    || !(payload.get("value") instanceof String value)) {
                throw new ValidationException("请选择可批量编辑的共有属性");
            }
            return runtime.executeBatch(sessionId, command.baseRevision(), clientCmdId, ids.stream().map(id ->
                    Command.of("UPDATE_PROPERTY", 0, id + ":" + key, Map.of("id", id, "key", key, "value", value))).toList());
        }
        return runtime.execute(sessionId, command);
    }

    private static List<Command> associationUpdates(Map<String, Object> payload, ModelSnapshot model) {
        if (!(payload.get("items") instanceof List<?> rows) || rows.isEmpty() || rows.size() > 100) {
            throw new ValidationException("请提供 1 到 100 条关联");
        }
        var associations = model.relationships().stream()
                .filter(relation -> RelationshipType.fromAny(relation.type()).orElse(null) == RelationshipType.ASSOCIATION)
                .map(relation -> relation.id()).collect(java.util.stream.Collectors.toSet());
        List<Command> updates = new ArrayList<>();
        for (Object row : rows) {
            if (!(row instanceof Map<?, ?> item)
                    || !(item.get("id") instanceof String id) || !associations.remove(id)
                    || !(item.get("name") instanceof String)
                    || !(item.get("sourceMultiplicity") instanceof String)
                    || !(item.get("targetMultiplicity") instanceof String)) {
                throw new ValidationException("关联需要 ID、名称和两端基数");
            }
            for (String key : List.of("sourceMultiplicity", "targetMultiplicity", "sourceRole", "targetRole", "name")) {
                if (item.containsKey(key)) {
                    Object value = item.get(key);
                    if (!(value instanceof String text)) throw new ValidationException("关联属性必须为文本");
                    updates.add(Command.of("UPDATE_PROPERTY", 0, id + ":" + key, text.isBlank() && key.endsWith("Role")
                            ? Map.of("id", id, "key", key, "remove", true) : Map.of("id", id, "key", key, "value", text)));
                }
            }
        }
        return updates;
    }

    public Patch undo(String sessionId) {
        return undo(sessionId, "");
    }

    @PostMapping("/commands/undo")
    @RequiresPermission(Permission.MODEL_EDIT)
    public Patch undoHttp(@RequestHeader(value = "X-Scofen-Session", defaultValue = "default") String sessionId,
                      @RequestHeader(value = ProjectAccess.HEADER, defaultValue = "") String projectId,
                      @RequestAttribute(AuthController.PRINCIPAL_ATTRIBUTE) Principal principal) {
        return undo(ProjectAccess.session(principal, sessionId), projectId);
    }

    public Patch undo(String sessionId, String projectId) {
        return forProject(projectId).undo(sessionId);
    }

    public Patch redo(String sessionId) {
        return redo(sessionId, "");
    }

    @PostMapping("/commands/redo")
    @RequiresPermission(Permission.MODEL_EDIT)
    public Patch redoHttp(@RequestHeader(value = "X-Scofen-Session", defaultValue = "default") String sessionId,
                      @RequestHeader(value = ProjectAccess.HEADER, defaultValue = "") String projectId,
                      @RequestAttribute(AuthController.PRINCIPAL_ATTRIBUTE) Principal principal) {
        return redo(ProjectAccess.session(principal, sessionId), projectId);
    }

    public Patch redo(String sessionId, String projectId) {
        return forProject(projectId).redo(sessionId);
    }

    public Map<String, Object> exportModel() {
        return exportModel("");
    }

    @GetMapping("/export/scofen.json")
    @RequiresPermission(Permission.MODEL_EXPORT)
    public Map<String, Object> exportModel(
            @RequestHeader(value = "X-Scofen-Project", defaultValue = "") String projectId) {
        return Map.of(
                "format", "scofen.json",
                "version", "1.0",
                "lossless", Boolean.TRUE,
                "snapshot", forProject(projectId).snapshot());
    }
}
