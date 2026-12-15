package com.scofen.model.core;

import com.scofen.model.metamodel.*;
import java.util.*;

/** Shared structural semantics for authoring, validation, refactoring and API clients. */
public final class SemanticModel {
    private final ModelSnapshot model;
    private final Map<String,ModelElement> elements = new LinkedHashMap<>();
    private final Map<String,List<String>> generals = new HashMap<>();
    private final Map<String,List<ModelElement>> children = new HashMap<>();
    private final Map<String,Set<String>> ancestors = new HashMap<>();
    public SemanticModel(ModelSnapshot model) {
        this.model = model;
        model.elements().forEach(e -> { elements.put(e.id(), e); children.computeIfAbsent(Objects.toString(e.ownerId(), ""), k -> new ArrayList<>()).add(e); });
        model.relationships().stream().filter(r -> "generalization".equalsIgnoreCase(r.type()))
                .forEach(r -> generals.computeIfAbsent(r.sourceId(), k -> new ArrayList<>()).add(r.targetId()));
    }
    public static boolean is(ModelElement element, UmlMetaclass metaclass) {
        return element != null && ElementType.fromAny(element.type()).map(t -> PropertyCatalog.metaclassesOf(t).contains(metaclass)).orElse(false);
    }
    public Set<String> ancestors(String id) {
        return ancestors.computeIfAbsent(id, key -> {
            Set<String> result = new LinkedHashSet<>(); Deque<String> pending = new ArrayDeque<>(generals.getOrDefault(key,List.of()));
            while (!pending.isEmpty()) { String next = pending.removeFirst(); if (result.add(next)) pending.addAll(generals.getOrDefault(next,List.of())); }
            return Set.copyOf(result);
        });
    }
    public boolean conforms(String actual, String expected) { return Objects.equals(actual, expected) || actual != null && expected != null && ancestors(actual).contains(expected); }
    public record Member(ModelElement element, String declaredBy, boolean inherited) {}
    /** Redefined members are replaced explicitly; equally named independent features remain distinct. */
    public List<Member> members(String classifier) {
        if (!elements.containsKey(classifier)) throw new ValidationException("分类器不存在");
        Set<String> owners = new LinkedHashSet<>(ancestors(classifier)); owners.add(classifier);
        Map<String,Member> result = new LinkedHashMap<>(); Set<String> replaced = new HashSet<>();
        for (String owner : owners) for (var element : children.getOrDefault(owner,List.of())) {
            if (!is(element,UmlMetaclass.FEATURE)) continue;
            result.put(element.id(),new Member(element, owner, !owner.equals(classifier)));
            for (String key : List.of("redefinedProperty","redefinedOperation","redefinedConnector")) replaced.addAll(refs(element.property(key)));
        }
        replaced.forEach(result::remove); return List.copyOf(result.values());
    }
    public List<ValidationIssue> issues() {
        List<ValidationIssue> issues = new ArrayList<>();
        for (var element : model.elements()) {
            if (element.id().startsWith("ext-")) continue;
            Set<String> path = new HashSet<>();
            for (var owner = element; owner != null && owner.ownerId() != null && !owner.ownerId().isBlank(); owner = elements.get(owner.ownerId())) {
                if (!path.add(owner.id())) { error(issues,"OWNER_CYCLE",element,"所有权存在循环"); break; }
                if (!elements.containsKey(owner.ownerId())) { error(issues,"OWNER_MISSING",element,"拥有者不存在："+owner.ownerId()); break; }
            }
            if (ancestors(element.id()).contains(element.id())) error(issues,"GENERALIZATION_CYCLE",element,"泛化存在循环");
            Object type = element.property("type");
            if (type instanceof String id && !id.isBlank()) {
                var target = elements.get(id);
                if (!is(target,UmlMetaclass.TYPE)) error(issues,"INVALID_TYPE",element,"类型必须指向类型或分类器："+id);
            }
            for (String key : List.of("provided","required")) for (String id : refs(element.property(key)))
                if (!is(elements.get(id),UmlMetaclass.INTERFACE)) error(issues,"INVALID_INTERFACE",element,key+" 必须引用接口："+id);
            for (String key : List.of("redefinedProperty","subsettedProperty","redefinedOperation","redefinedConnector")) for (String id : refs(element.property(key))) {
                var original = elements.get(id);
                if (original == null || id.equals(element.id()) || !is(original, key.equals("redefinedOperation") ? UmlMetaclass.OPERATION : key.equals("redefinedConnector") ? UmlMetaclass.CONNECTOR : UmlMetaclass.PROPERTY)) {
                    error(issues,"INVALID_REDEFINITION",element,key+" 引用的特征无效："+id); continue;
                }
                if (!key.equals("subsettedProperty") && (original.ownerId()==null || !ancestors(Objects.toString(element.ownerId(), "")).contains(original.ownerId())))
                    error(issues,"REDEFINITION_CONTEXT",element,"只能重定义祖先分类器的特征："+id);
                if (Boolean.TRUE.equals(original.property("isLeaf"))) error(issues,"FINAL_REDEFINITION",element,"不可重定义最终特征："+id);
                String actual = reference(element,"type"), expected = reference(original,"type");
                if (actual != null && expected != null && !conforms(actual,expected)) error(issues,"REDEFINITION_TYPE",element,"重定义/子集属性的类型须符合原类型："+id);
                if (bound(element,"lower",1) < bound(original,"lower",1) || bound(element,"upper",1) > bound(original,"upper",1))
                    error(issues,"REDEFINITION_MULTIPLICITY",element,"重定义/子集属性不得放宽多重性："+id);
            }
            if (is(element,UmlMetaclass.MULTIPLICITY_ELEMENT) && bound(element,"lower",1) > bound(element,"upper",1))
                error(issues,"INVALID_MULTIPLICITY",element,"多重性下界不得大于上界");
        }
        for (var relation : model.relationships()) {
            var source = elements.get(relation.sourceId()); var target = elements.get(relation.targetId());
            if (source == null || target == null) continue;
            if ("generalization".equalsIgnoreCase(relation.type()) && (!is(source,UmlMetaclass.CLASSIFIER) || !is(target,UmlMetaclass.CLASSIFIER)))
                relError(issues,"GENERALIZATION_TYPE",relation,"泛化两端必须为分类器");
            if ("generalization".equalsIgnoreCase(relation.type()) && Boolean.TRUE.equals(target.property("isFinalSpecialization")))
                relError(issues,"FINAL_CLASSIFIER",relation,"最终分类器不能被特化");
            if ("interfaceRealization".equals(relation.type()) && (!is(source,UmlMetaclass.BEHAVIORED_CLASSIFIER)||!is(target,UmlMetaclass.INTERFACE)))
                relError(issues,"INTERFACE_REALIZATION",relation,"接口实现必须从带行为分类器指向接口");
            if ("deployment".equals(relation.type()) && (!(is(source,UmlMetaclass.ARTIFACT)||is(source,UmlMetaclass.INSTANCE_SPECIFICATION))||!is(target,UmlMetaclass.DEPLOYMENT_TARGET)))
                relError(issues,"DEPLOYMENT_END",relation,"部署必须从工件/实例指向部署目标");
            if (Set.of("connector","delegation","binding").contains(relation.type())) {
                if (!is(source,UmlMetaclass.CONNECTABLE_ELEMENT) || !is(target,UmlMetaclass.CONNECTABLE_ELEMENT)) {
                    relError(issues,"CONNECTOR_END",relation,"连接器两端必须为可连接特征"); continue;
                }
                if ("binding".equals(relation.type())) {
                    String a = reference(source,"type"), b = reference(target,"type");
                    if (a != null && b != null && !conforms(a,b) && !conforms(b,a)) relError(issues,"BINDING_TYPE",relation,"绑定连接器两端类型不相容");
                }
                if (is(source,UmlMetaclass.PORT) && is(target,UmlMetaclass.PORT)) {
                    for (String required : refs(source.property("required"))) if (!provided(target,required)) relError(issues,"PORT_CONTRACT",relation,"目标端口未提供源端口所需接口："+required);
                    for (String required : refs(target.property("required"))) if (!provided(source,required)) relError(issues,"PORT_CONTRACT",relation,"源端口未提供目标端口所需接口："+required);
                }
            }
        }
        return List.copyOf(issues);
    }
    private boolean provided(ModelElement port, String required) { return refs(port.property("provided")).stream().anyMatch(actual -> conforms(actual,required)); }
    private static double bound(ModelElement e, String key, double fallback) {
        Object value = e.property(key+"Value"); if(value==null) value=e.property(key); if (value == null) return fallback;
        if ("*".equals(value.toString()) || "-1".equals(value.toString())) return Double.POSITIVE_INFINITY;
        try { return Double.parseDouble(value.toString()); } catch (RuntimeException ex) { return fallback; }
    }
    private static String reference(ModelElement element,String key) { return element.property(key) instanceof String id && !id.isBlank() ? id : null; }
    private static List<String> refs(Object raw) { return raw instanceof Collection<?> list ? list.stream().map(String::valueOf).toList() : raw instanceof String s && !s.isBlank() ? List.of(s) : List.of(); }
    private static void error(List<ValidationIssue> issues,String code,ModelElement e,String message) { issues.add(ValidationIssue.error(code,message,"element",e.id(),e.name())); }
    private static void relError(List<ValidationIssue> issues,String code,Relationship r,String message) { issues.add(ValidationIssue.error(code,message,"relationship",r.id(),r.displayName())); }
    /** Existing imported errors can be repaired incrementally; a write may never introduce a new one. */
    public static void assertTransition(ModelSnapshot before, ModelSnapshot after) {
        Set<ValidationIssue> previous = new HashSet<>(new SemanticModel(before).issues());
        var added = new SemanticModel(after).issues().stream().filter(issue -> !previous.contains(issue)).toList();
        if (!added.isEmpty()) throw new ValidationException(added.get(0).code()+": "+added.get(0).message());
    }
}
