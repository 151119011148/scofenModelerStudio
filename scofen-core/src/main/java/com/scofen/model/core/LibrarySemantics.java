package com.scofen.model.core;

import com.scofen.model.metamodel.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.UnaryOperator;

/** A frozen module is part of the receiving snapshot, with stable, project-local semantic identities. */
public final class LibrarySemantics {
    public static final String PREFIX="lib-", TAG="scofen.library.";
    public record Module(String id,String source,String baseline,String packageId,String version,int elements,int relationships) {}
    public record Plan(ModelSnapshot snapshot, List<String> removed, List<String> uses) {}
    private LibrarySemantics() {}
    public static boolean reserved(String id) {return id!=null&&id.startsWith(PREFIX);}
    public static String identity(String module,String original) {return PREFIX+module+"-"+UUID.nameUUIDFromBytes(original.getBytes(StandardCharsets.UTF_8));}
    public static List<Module> modules(ModelSnapshot model) {
        return model.elements().stream().filter(e -> e.taggedValues().containsKey(TAG+"moduleRoot")).map(e -> {
            var t=e.taggedValues();String id=t.get(TAG+"moduleRoot");String prefix=PREFIX+id+"-";
            return new Module(id,t.get(TAG+"source"),t.get(TAG+"baseline"),t.get(TAG+"package"),t.get(TAG+"version"),
                    (int)model.elements().stream().filter(x -> x.id().startsWith(prefix)).count(),(int)model.relationships().stream().filter(x -> x.id().startsWith(prefix)).count());
        }).toList();
    }
    public static Plan mount(ModelSnapshot local,ModelSnapshot source,Module module) {
        if(module.id()==null||!module.id().matches("[a-zA-Z0-9-]{1,80}"))throw new ValidationException("无效共享模块标识");
        var index=new LinkedHashMap<String,ModelElement>();source.elements().forEach(e -> index.put(e.id(),e));
        var selected=index.get(module.packageId());if(selected==null||!Set.of("PACKAGE","PROFILE","MODEL_LIBRARY").contains(ElementType.fromAny(selected.type()).map(Enum::name).orElse("")))throw new ValidationException("源版本中不存在共享包或 Profile");
        var children=new HashMap<String,List<String>>();source.elements().forEach(e -> {if(e.ownerId()!=null)children.computeIfAbsent(e.ownerId(),k -> new ArrayList<>()).add(e.id());});
        var inherited=new HashMap<String,List<String>>();source.relationships().stream().filter(r -> Set.of("generalization","extension","interfaceRealization").contains(r.type())).forEach(r -> inherited.computeIfAbsent(r.sourceId(),k -> new ArrayList<>()).add(r.targetId()));
        var stereotypesByName=new HashMap<String,List<String>>();source.elements().stream().filter(s -> ElementType.fromAny(s.type()).orElse(null)==ElementType.STEREOTYPE).forEach(s -> stereotypesByName.computeIfAbsent(s.name(),k -> new ArrayList<>()).add(s.id()));
        var included=new LinkedHashSet<String>();var todo=new ArrayDeque<String>();todo.add(module.packageId());
        while(!todo.isEmpty()) {
            String id=todo.removeFirst();if(id.startsWith("ext-")||!index.containsKey(id)||!included.add(id))continue;
            if(included.size()>20000)throw new ValidationException("共享模块闭包超过 20000 个元素，请拆分共享包");
            todo.addAll(children.getOrDefault(id,List.of()));var e=index.get(id);
            for(var ref:references(e))if(!Objects.equals(ref,e.ownerId())&&index.containsKey(ref)&&!ref.startsWith("ext-"))todo.add(ref);
            e.stereotypes().forEach(name -> todo.addAll(stereotypesByName.getOrDefault(name,List.of())));
            todo.addAll(inherited.getOrDefault(id,List.of()));
        }
        // Keep only the necessary ownership chain; do not pull unrelated siblings into the closure.
        for(String id:List.copyOf(included)) {
            var visited=new HashSet<String>();String owner=index.get(id).ownerId();
            while(owner!=null&&index.containsKey(owner)&&visited.add(owner)&&index.get(owner).ownerId()!=null&&!owner.startsWith("ext-")) {included.add(owner);owner=index.get(owner).ownerId();}
        }
        String prefix=PREFIX+module.id()+"-",rootId=PREFIX+module.id();
        UnaryOperator<String> map=id -> id!=null&&included.contains(id)?identity(module.id(),id):id;
        String localRoot=local.elements().stream().filter(ProjectRoot::isRoot).findFirst().orElseThrow(() -> new ValidationException("项目缺少根包")).id();
        var elements=new ArrayList<ModelElement>();local.elements().stream().filter(e -> !e.id().equals(rootId)&&!e.id().startsWith(prefix)).forEach(elements::add);
        elements.add(ModelElement.of(rootId,"ModelLibrary",selected.name()+" · "+module.version(),localRoot).withTaggedValues(Map.of(TAG+"moduleRoot",module.id(),TAG+"source",module.source(),TAG+"baseline",module.baseline(),TAG+"package",module.packageId(),TAG+"version",module.version())));
        for(String id:included) {var e=index.get(id);var tags=new LinkedHashMap<>(e.taggedValues());tags.keySet().removeIf(k -> k.startsWith(TAG));tags.put(TAG+"module",module.id());tags.put(TAG+"original",id);
            var props=new LinkedHashMap<>(e.properties());ElementType.fromAny(e.type()).ifPresent(type -> {for(var spec:PropertyCatalog.forType(type))if(PropertyCatalog.referencesElement(spec)&&props.containsKey(spec.key()))props.put(spec.key(),remap(props.get(spec.key()),map));});
            elements.add(new ModelElement(map.apply(id),e.type(),e.name(),e.stereotypes().stream().map(map).toList(),included.contains(e.ownerId())?map.apply(e.ownerId()):rootId,e.documentation(),tags,e.xmiId(),props));
        }
        var relationships=new ArrayList<Relationship>();local.relationships().stream().filter(r -> !r.id().startsWith(prefix)).forEach(relationships::add);
        for(var r:source.relationships())if(included.contains(r.sourceId())&&included.contains(r.targetId())) {
            var props=new LinkedHashMap<>(r.properties());RelationshipType.fromAny(r.type()).ifPresent(type -> {for(var spec:PropertyCatalog.forRelationship(type))if(PropertyCatalog.referencesElement(spec)&&props.containsKey(spec.key()))props.put(spec.key(),remap(props.get(spec.key()),map));});
            var tags=new LinkedHashMap<>(r.taggedValues());tags.keySet().removeIf(k -> k.startsWith(TAG)||k.startsWith("style:"));tags.put(TAG+"module",module.id());tags.put(TAG+"original",r.id());
            var previous=local.relationships().stream().filter(x -> x.id().equals(identity(module.id(),r.id()))).findFirst();previous.ifPresent(x -> x.taggedValues().forEach((k,v)->{if(k.startsWith("style:"))tags.put(k,v);}));
            relationships.add(new Relationship(identity(module.id(),r.id()),r.type(),map.apply(r.sourceId()),map.apply(r.targetId()),r.name(),r.documentation(),r.stereotypes().stream().map(map).toList(),included.contains(r.ownerId())?map.apply(r.ownerId()):rootId,tags,props));
        }
        var next=new ModelSnapshot(local.revision(),elements,relationships,local.diagrams(),local.notations());
        var nextIds=new HashSet<String>();elements.forEach(e -> nextIds.add(e.id()));relationships.forEach(e -> nextIds.add(e.id()));
        var removed=new ArrayList<String>();local.elements().stream().filter(e -> (e.id().equals(rootId)||e.id().startsWith(prefix))&&!nextIds.contains(e.id())).forEach(e -> removed.add(e.id()));local.relationships().stream().filter(e -> e.id().startsWith(prefix)&&!nextIds.contains(e.id())).forEach(e -> removed.add(e.id()));
        var migration=migrateProfiles(local,next,module.id());var problems=new ArrayList<>(uses(migration.snapshot(),new HashSet<>(removed)));problems.addAll(migration.uses());
        return new Plan(migration.snapshot(),List.copyOf(removed),List.copyOf(problems));
    }
    public static Plan detach(ModelSnapshot local,String module) {
        String root=PREFIX+module,prefix=root+"-";var removed=new HashSet<String>();local.elements().stream().filter(e -> e.id().equals(root)||e.id().startsWith(prefix)).forEach(e -> removed.add(e.id()));local.relationships().stream().filter(r -> r.id().startsWith(prefix)).forEach(r -> removed.add(r.id()));
        var next=new ModelSnapshot(local.revision(),local.elements().stream().filter(e -> !removed.contains(e.id())).toList(),local.relationships().stream().filter(r -> !removed.contains(r.id())).toList(),local.diagrams(),local.notations());
        var migration=migrateProfiles(local,next,module);var problems=new ArrayList<>(uses(migration.snapshot(),removed));problems.addAll(migration.uses());return new Plan(migration.snapshot(),List.copyOf(removed),List.copyOf(problems));
    }
    /** Legacy local applications use stereotype names; fixed applications may also use identity references. */
    private static Plan migrateProfiles(ModelSnapshot before,ModelSnapshot after,String module){
        String prefix=PREFIX+module+"-";var index=new HashMap<String,ModelElement>();after.elements().forEach(e -> index.put(e.id(),e));
        var definitions=before.elements().stream().filter(e -> e.id().startsWith(prefix)&&ElementType.fromAny(e.type()).orElse(null)==ElementType.STEREOTYPE).toList();var problems=new ArrayList<String>();var migrated=new ArrayList<ModelElement>();
        var oldTagsByOwner=tagDefinitions(before);var newTagsByOwner=tagDefinitions(after);
        for(var local:after.elements()){
            if(reserved(local.id())){migrated.add(local);continue;}var applications=new ArrayList<>(local.stereotypes());var tags=new LinkedHashMap<>(local.taggedValues());
            for(var old:definitions){if(!applications.contains(old.id())&&!applications.contains(old.name()))continue;var next=index.get(old.id());if(next==null){problems.add("构造型 "+old.name()+" 仍被 "+local.name()+" 应用");continue;}
                if(!old.name().equals(next.name())){applications.replaceAll(s -> s.equals(old.name())?next.name():s);}
                var oldTags=oldTagsByOwner.getOrDefault(old.id(),List.of());
                for(var oldTag:oldTags){if(!tags.containsKey(oldTag.name()))continue;var newTag=index.get(oldTag.id());if(newTag==null){problems.add(local.name()+" 的标签 "+oldTag.name()+" 在候选Profile中被删除");continue;}
                    if(!oldTag.name().equals(newTag.name())){if(tags.containsKey(newTag.name())&&!Objects.equals(tags.get(newTag.name()),tags.get(oldTag.name())))problems.add(local.name()+" 的标签重命名发生冲突："+oldTag.name()+" → "+newTag.name());else tags.put(newTag.name(),tags.remove(oldTag.name()));}
                }
                for(var definition:newTagsByOwner.getOrDefault(next.id(),List.of())){String value=tags.get(definition.name()),type=Objects.toString(definition.property(Customization.TAG_TYPE),"STRING").toUpperCase(Locale.ROOT);boolean required="true".equalsIgnoreCase(Objects.toString(definition.property(Customization.TAG_REQUIRED),"false"));if(value==null||value.isBlank()){if(required)problems.add(local.name()+" 缺少候选Profile必填标签："+definition.name());continue;}
                    boolean valid=switch(type){case "BOOLEAN" -> Set.of("true","false").contains(value.toLowerCase(Locale.ROOT));case "INTEGER" -> value.matches("[-+]?\\d+");case "REAL" -> finite(value);case "ENUM" -> Customization.stringList(definition.property(Customization.TAG_OPTIONS)).contains(value);default -> true;};if(!valid)problems.add(local.name()+" 的标签 "+definition.name()+" 不符合候选Profile类型 "+type);
                }
            }
            migrated.add(local.withStereotypes(applications).withTaggedValues(tags));
        }
        return new Plan(new ModelSnapshot(after.revision(),migrated,after.relationships(),after.diagrams(),after.notations()),List.of(),List.copyOf(problems));
    }
    private static boolean finite(String value){try{return Double.isFinite(Double.parseDouble(value));}catch(NumberFormatException e){return false;}}
    private static Map<String,List<ModelElement>> tagDefinitions(ModelSnapshot snapshot){var result=new HashMap<String,List<ModelElement>>();snapshot.elements().stream().filter(e -> e.ownerId()!=null&&ElementType.fromAny(e.type()).orElse(null)==ElementType.TAG_DEFINITION).forEach(e -> result.computeIfAbsent(e.ownerId(),k -> new ArrayList<>()).add(e));return result;}
    public static List<String> references(ModelElement e) {
        var result=new ArrayList<String>();if(e.ownerId()!=null)result.add(e.ownerId());result.addAll(e.stereotypes());
        ElementType.fromAny(e.type()).ifPresent(type -> {for(var spec:PropertyCatalog.forType(type))if(PropertyCatalog.referencesElement(spec))strings(e.property(spec.key()),result);});return result;
    }
    public static List<String> uses(ModelSnapshot model,Set<String> ids) {
        var uses=new LinkedHashSet<String>();if(ids.isEmpty())return List.of();
        for(var e:model.elements())if(references(e).stream().anyMatch(ids::contains))uses.add("元素 "+e.name()+" ["+e.id()+"]");
        for(var r:model.relationships()) {var refs=new ArrayList<>(List.of(r.sourceId(),r.targetId()));if(r.ownerId()!=null)refs.add(r.ownerId());RelationshipType.fromAny(r.type()).ifPresent(type -> {for(var spec:PropertyCatalog.forRelationship(type))if(PropertyCatalog.referencesElement(spec))strings(r.property(spec.key()),refs);});if(refs.stream().anyMatch(ids::contains))uses.add("关系 "+r.displayName()+" ["+r.id()+"]");}
        for(var d:model.diagrams())if(ids.contains(d.ownerId())||d.elementIds().stream().anyMatch(ids::contains)||d.relationshipIds().stream().anyMatch(ids::contains))uses.add("图 "+d.name()+" ["+d.id()+"]");
        for(var n:model.notations())if(ids.contains(n.elementId()))uses.add("图元 "+n.id());return List.copyOf(uses);
    }
    private static void strings(Object value,List<String> to){if(value instanceof String s&&!s.isBlank())to.add(s);else if(value instanceof List<?> list)list.forEach(v -> strings(v,to));}
    private static Object remap(Object value,UnaryOperator<String> map){if(value instanceof String s)return map.apply(s);if(value instanceof List<?> list)return list.stream().map(v -> remap(v,map)).toList();return value;}
}
