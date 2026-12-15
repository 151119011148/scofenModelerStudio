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
    private final Map<String,PortContract> ports=new HashMap<>();
    public record PortContract(List<String> provided,List<String> required) {}
    /** UML Port contracts derive from the type and conjugation, not writable derived properties. */
    public PortContract portContract(String id){return ports.computeIfAbsent(id,key -> {
        var port=elements.get(key);if(!is(port,UmlMetaclass.PORT))throw new ValidationException("对象不是端口");
        var provided=new LinkedHashSet<String>();var required=new LinkedHashSet<String>();String typeId=reference(port,"type");var type=elements.get(typeId);
        if(is(type,UmlMetaclass.INTERFACE))provided.add(typeId);
        else if(is(type,UmlMetaclass.CLASSIFIER)){
            var owners=new HashSet<>(ancestors(typeId));owners.add(typeId);
            for(var relation:model.relationships())if(owners.contains(relation.sourceId())&&is(elements.get(relation.targetId()),UmlMetaclass.INTERFACE)){
                if(relation.type().equals("interfaceRealization"))provided.add(relation.targetId());
                else if(relation.type().equals("usage"))required.add(relation.targetId());
            }
        }
        if(Boolean.TRUE.equals(port.property("isConjugated"))){var swap=provided;provided=required;required=swap;}
        // Historical exchange files can carry these derived sets explicitly. Retain their declared
        // contracts while new authoring uses type/conjugation and keeps the properties read-only.
        provided.addAll(refs(port.property("provided")));required.addAll(refs(port.property("required")));
        return new PortContract(List.copyOf(provided),List.copyOf(required));
    });}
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
                else if(is(element,UmlMetaclass.PORT)&&!is(target,UmlMetaclass.CLASSIFIER))error(issues,"PORT_TYPE",element,"端口类型必须为分类器："+id);
            }
            if(is(element,UmlMetaclass.INSTANCE_SPECIFICATION))for(String classifier:refs(element.property("classifier")))if(!is(elements.get(classifier),UmlMetaclass.CLASSIFIER))error(issues,"INSTANCE_CLASSIFIER",element,"实例的分类器引用无效："+classifier);
            if(is(element,UmlMetaclass.SLOT)&&reference(element,"definingFeature")!=null){
                String feature=reference(element,"definingFeature");var owner=elements.get(element.ownerId());
                if(!is(owner,UmlMetaclass.INSTANCE_SPECIFICATION))error(issues,"SLOT_OWNER",element,"槽必须属于实例规格");
                else {Set<String> features=new HashSet<>();for(String classifier:refs(owner.property("classifier")))if(elements.containsKey(classifier))members(classifier).forEach(m -> features.add(m.element().id()));if(!features.contains(feature)||!is(elements.get(feature),UmlMetaclass.STRUCTURAL_FEATURE))error(issues,"SLOT_FEATURE",element,"槽的定义特征不属于实例的分类器："+feature);}
            }
            if(is(element,UmlMetaclass.CONNECTOR_END)){
                String role=reference(element,"role"),part=reference(element,"partWithPort");var endpoint=elements.get(role);
                if(role!=null&&!is(endpoint,UmlMetaclass.CONNECTABLE_ELEMENT))error(issues,"CONNECTOR_ROLE",element,"连接器端的角色必须为可连接特征："+role);
                if(part!=null){var property=elements.get(part);String classifier=property==null?null:reference(property,"type");if(!is(property,UmlMetaclass.PROPERTY)||!is(elements.get(classifier),UmlMetaclass.CLASSIFIER)||endpoint==null||endpoint.ownerId()==null||!(Objects.equals(endpoint.ownerId(),classifier)||ancestors(Objects.toString(classifier,"")).contains(endpoint.ownerId())))error(issues,"CONNECTOR_PART_CONTEXT",element,"带端口部件的类型不拥有此端口或继承特征："+part);}
            }
            if(is(element,UmlMetaclass.BEHAVIOR)&&reference(element,"specification")!=null){var specification=elements.get(reference(element,"specification"));if(!is(specification,UmlMetaclass.BEHAVIORAL_FEATURE)||!(Objects.equals(element.ownerId(),specification.ownerId())||ancestors(Objects.toString(element.ownerId(),"")).contains(specification.ownerId())))error(issues,"BEHAVIOR_CONTEXT",element,"行为规格必须属于当前分类器或祖先分类器");}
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
                    for (String required : portContract(source.id()).required()) if (!provided(target,required)) relError(issues,"PORT_CONTRACT",relation,"目标端口未提供源端口所需接口："+required);
                    for (String required : portContract(target.id()).required()) if (!provided(source,required)) relError(issues,"PORT_CONTRACT",relation,"源端口未提供目标端口所需接口："+required);
                }
            }
        }
        return List.copyOf(issues);
    }
    private boolean provided(ModelElement port, String required) { return portContract(port.id()).provided().stream().anyMatch(actual -> conforms(actual,required)); }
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
        Set<String> previous = new HashSet<>(new SemanticModel(before).issues().stream().map(SemanticModel::identity).toList());
        var added = new SemanticModel(after).issues().stream().filter(issue -> !previous.contains(identity(issue))).toList();
        if (!added.isEmpty()) throw new ValidationException(added.get(0).code()+": "+added.get(0).message());
    }
    private static String identity(ValidationIssue issue){return issue.code()+"\u0000"+issue.targetType()+"\u0000"+issue.targetId()+"\u0000"+issue.message();}
}
