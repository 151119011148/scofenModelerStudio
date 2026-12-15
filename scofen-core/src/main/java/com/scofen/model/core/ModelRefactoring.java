package com.scofen.model.core;

import com.scofen.model.metamodel.*;
import java.util.*;

/** Plans are deterministic and only become durable through the normal snapshot transaction. */
public final class ModelRefactoring {
    public record Request(String operation, List<String> ids, String targetId, String type, String name, String newId) {}
    public static ModelSnapshot plan(ModelSnapshot before, Request request) {
        if (request == null || request.ids() == null || request.ids().isEmpty() || request.ids().size() > 2000) throw new ValidationException("请选择 1 至 2000 个对象");
        var elements = new LinkedHashMap<String,ModelElement>(); before.elements().forEach(e -> elements.put(e.id(),e));
        var relations = new LinkedHashMap<String,Relationship>(); before.relationships().forEach(r -> relations.put(r.id(),r));
        var diagrams = new ArrayList<>(before.diagrams()); var notations = new ArrayList<>(before.notations());
        var ids = new LinkedHashSet<>(request.ids());
        if (ids.stream().anyMatch(id -> id.startsWith("ext-"))) throw new ValidationException("系统扩展包不可重构");
        if ("split-flow".equals(request.operation())) {
            if (ids.size()!=1) throw new ValidationException("请选择一条控制流或对象流");
            var flow = relations.get(ids.iterator().next());
            if (flow==null || !Set.of("controlFlow","objectFlow").contains(flow.type())) throw new ValidationException("仅支持拆分控制流和对象流");
            String id = newId(request.newId(),elements,relations);
            var source = elements.get(flow.sourceId());
            ElementType type = ElementType.fromAny(request.type()).orElseThrow(() -> new ValidationException("中间节点类型无效"));
            if (flow.type().equals("controlFlow") && !Set.of(ElementType.ACTION,ElementType.OPAQUE_ACTION,ElementType.DECISION_NODE,ElementType.MERGE_NODE,ElementType.FORK_NODE,ElementType.JOIN_NODE).contains(type)
                    || flow.type().equals("objectFlow") && !Set.of(ElementType.OBJECT_NODE,ElementType.CENTRAL_BUFFER_NODE,ElementType.DATA_STORE_NODE).contains(type)) throw new ValidationException("中间节点与流类型不相容");
            elements.put(id,ModelElement.of(id,type.umlName(),name(request.name()),source.ownerId()));
            Map<String,Object> properties = new LinkedHashMap<>(flow.properties()); properties.keySet().removeIf(k -> k.startsWith("route:")||k.startsWith("autoRoute:"));
            var first = new Relationship(id+"-in",flow.type(),flow.sourceId(),id,flow.name(),flow.documentation(),flow.stereotypes(),flow.ownerId(),flow.taggedValues(),properties);
            var second = new Relationship(id+"-out",flow.type(),id,flow.targetId(),"","",flow.stereotypes(),flow.ownerId(),Map.of(),Map.of());
            relations.remove(flow.id()); relations.put(first.id(),first); relations.put(second.id(),second);
            for (int i=0;i<diagrams.size();i++) {
                var d=diagrams.get(i); if (!d.relationshipIds().contains(flow.id()) && !(d.elementIds().contains(flow.sourceId())&&d.elementIds().contains(flow.targetId()))) continue;
                var refs=new ArrayList<>(d.elementIds()); refs.add(id); var links=new ArrayList<>(d.relationshipIds()); links.remove(flow.id()); links.add(first.id()); links.add(second.id());
                diagrams.set(i,new Diagram(d.id(),d.kind(),d.name(),d.ownerId(),refs,links,d.style(),d.customTypeId(),d.hiddenRelationshipIds().stream().filter(r -> !r.equals(flow.id())).toList()));
                var a=notations.stream().filter(n -> n.diagramId().equals(d.id())&&n.elementId().equals(flow.sourceId())).findFirst().orElse(null);
                var b=notations.stream().filter(n -> n.diagramId().equals(d.id())&&n.elementId().equals(flow.targetId())).findFirst().orElse(null);
                notations.add(new Notation("n-"+d.id()+"-"+id,d.id(),id,a==null||b==null?100:(a.x()+b.x())/2,a==null||b==null?100:(a.y()+b.y())/2,180,80,Map.of()));
            }
        } else {
            for (String id : ids) if (!elements.containsKey(id) || elements.get(id).ownerId()==null) throw new ValidationException("项目根或不存在的对象不可重构");
            switch (Objects.toString(request.operation(),"")) {
                case "move" -> {
                    var target=required(elements,request.targetId());
                    for (String id:ids) if (!ids.contains(elements.get(id).ownerId())) elements.put(id,elements.get(id).withOwnerId(target.id()));
                }
                case "convert" -> {
                    ElementType type=ElementType.fromAny(request.type()).orElseThrow(() -> new ValidationException("转换类型不存在"));
                    for (String id:ids) { var e=elements.get(id); Map<String,Object> values=new LinkedHashMap<>();
                        e.properties().forEach((key,value) -> { if (PropertyCatalog.isEditable(type,key)) values.put(key,value); });
                        elements.put(id,new ModelElement(id,type.umlName(),e.name(),e.stereotypes().stream().filter(s -> ElementType.fromAny(e.type()).map(t -> !s.equals(t.stereotype())).orElse(true)).toList(),e.ownerId(),e.documentation(),e.taggedValues(),e.xmiId(),values));
                    }
                }
                case "extract" -> {
                    String id=newId(request.newId(),elements,relations); String owner=elements.get(ids.iterator().next()).ownerId();
                    if (ids.stream().anyMatch(key -> !Objects.equals(owner,elements.get(key).ownerId()))) throw new ValidationException("提取对象须具有相同拥有者");
                    ElementType type=ElementType.fromAny(request.type()).orElseThrow(() -> new ValidationException("提取容器类型无效"));
                    if (!Set.of(ElementType.PACKAGE,ElementType.BLOCK,ElementType.COMPONENT,ElementType.CLASS,ElementType.ACTIVITY).contains(type)) throw new ValidationException("请选择包、块、组件、类或活动容器");
                    elements.put(id,ModelElement.of(id,type.umlName(),name(request.name()),owner)); ids.forEach(key -> elements.put(key,elements.get(key).withOwnerId(id)));
                }
                case "replace" -> {
                    if (ids.size()!=1) throw new ValidationException("一次替换一个对象");
                    String old=ids.iterator().next(); var target=required(elements,request.targetId());
                    if (old.equals(target.id())) throw new ValidationException("替换目标须为其他对象");
                    var original=elements.get(old);
                    if (!Objects.equals(original.type(),target.type())) throw new ValidationException("替换目标须具有相同元类型；类型转换请单独预览");
                    elements.remove(old);
                    elements.replaceAll((key,e) -> {
                        var next=Objects.equals(e.ownerId(),old)?e.withOwnerId(target.id()):e;
                        ElementType kind=ElementType.fromAny(e.type()).orElse(null);
                        if (kind!=null) for (var spec:PropertyCatalog.forType(kind)) if (PropertyCatalog.referencesElement(spec)) next=next.withProperty(spec.key(),remap(next.property(spec.key()),old,target.id()));
                        return next;
                    });
                    relations.replaceAll((key,r) -> {
                        Map<String,Object> values=new LinkedHashMap<>(r.properties());
                        RelationshipType.fromAny(r.type()).ifPresent(kind -> { for (var spec:PropertyCatalog.forRelationship(kind)) if (PropertyCatalog.referencesElement(spec)) { Object raw=values.get(spec.key()); if(raw!=null) values.put(spec.key(),remap(raw,old,target.id())); } });
                        return new Relationship(r.id(),r.type(),swap(r.sourceId(),old,target.id()),swap(r.targetId(),old,target.id()),r.name(),r.documentation(),r.stereotypes(),swap(r.ownerId(),old,target.id()),r.taggedValues(),values);
                    });
                    for(int i=0;i<diagrams.size();i++) {var d=diagrams.get(i); diagrams.set(i,new Diagram(d.id(),d.kind(),d.name(),swap(d.ownerId(),old,target.id()),d.elementIds().stream().map(key -> swap(key,old,target.id())).distinct().toList(),d.relationshipIds(),d.style(),swap(d.customTypeId(),old,target.id()),d.hiddenRelationshipIds()));}
                    Set<String> present=new HashSet<>(); notations.stream().filter(n -> n.elementId().equals(target.id())).forEach(n -> present.add(n.diagramId()));
                    notations.removeIf(n -> n.elementId().equals(old)&&present.contains(n.diagramId()));
                    notations.replaceAll(n -> n.elementId().equals(old)?new Notation("n-"+n.diagramId()+"-"+target.id(),n.diagramId(),target.id(),n.x(),n.y(),n.width(),n.height(),n.style()):n);
                }
                default -> throw new ValidationException("未知重构操作");
            }
        }
        var after=new ModelSnapshot(before.revision(),List.copyOf(elements.values()),List.copyOf(relations.values()),diagrams,notations,before.comments());
        var previous=new HashMap<String,ModelElement>(); before.elements().forEach(e -> previous.put(e.id(),e));
        for(var e:after.elements()) {
            var old=previous.get(e.id());
            if (e.equals(old) && Objects.equals(previous.get(e.ownerId()),elements.get(e.ownerId()))) continue;
            ElementType kind=ElementType.fromAny(e.type()).orElseThrow(() -> new ValidationException("未知元素类型"));
            var owner=elements.get(e.ownerId());
            if(owner==null || !ContainmentRules.allows(ElementType.fromAny(owner.type()).orElse(null),kind)) throw new ValidationException("拥有者不能包含此类型："+e.name());
            for(var d:diagrams) if(d.elementIds().contains(e.id())&&!EffectiveDiagramSpec.of(d,id -> Optional.ofNullable(elements.get(id))).allows(kind)) throw new ValidationException("图「"+d.name()+"」不能显示转换后的类型，请先移除图形");
        }
        Set<ValidationIssue> existing=new HashSet<>(new ValidationEngine().validateFull(before));
        var errors=new ValidationEngine().validateFull(after).stream().filter(v -> ValidationIssue.ERROR.equals(v.severity())&&!existing.contains(v)).toList();
        if(!errors.isEmpty()) throw new ValidationException(errors.get(0).message());
        return after;
    }
    private static ModelElement required(Map<String,ModelElement> values,String id) {var e=values.get(id);if(e==null)throw new ValidationException("目标元素不存在");return e;}
    private static String newId(String id,Map<String,ModelElement> elements,Map<String,Relationship> relations) { if(id==null||!id.matches("[A-Za-z0-9_-]{1,120}")||elements.containsKey(id)||relations.containsKey(id)||relations.containsKey(id+"-in")||relations.containsKey(id+"-out"))throw new ValidationException("新对象标识无效或已存在"); return id; }
    private static String name(String raw) {if(raw==null||raw.isBlank()||raw.length()>120||raw.codePoints().anyMatch(Character::isISOControl))throw new ValidationException("请输入不超过120字的单行名称");return raw.trim();}
    private static String swap(String value,String from,String to) {return Objects.equals(value,from)?to:value;}
    private static Object remap(Object value,String from,String to) {return value instanceof String s?swap(s,from,to):value instanceof List<?> list?list.stream().map(v -> remap(v,from,to)).distinct().toList():value;}
}
