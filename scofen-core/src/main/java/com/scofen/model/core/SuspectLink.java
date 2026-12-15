package com.scofen.model.core;
import com.scofen.model.metamodel.*;
import java.util.*;
public record SuspectLink(String id,long revision,String relationId,String relationName,String relationType,String sourceId,String targetId,String sourceName,String targetName,String requirementId,String reason) {
    private static final Set<String> TRACE=Set.of("satisfy","verify","deriveReqt","refine","copy","trace","allocate");
    public static List<SuspectLink> detect(ModelSnapshot before,ModelSnapshot after) {
        Map<String,ModelElement> old=new HashMap<>(),next=new HashMap<>();before.elements().forEach(e -> old.put(e.id(),e));after.elements().forEach(e -> next.put(e.id(),e));
        Set<String> changed=new HashSet<>();
        for(var e:before.elements())if(requirement(e)){var n=next.get(e.id());if(n==null||!Objects.equals(e.name(),n.name())||!Objects.equals(e.documentation(),n.documentation())||!Objects.equals(e.ownerId(),n.ownerId())||!Objects.equals(e.taggedValues(),n.taggedValues())||!Objects.equals(e.property("text"),n.property("text"))||!Objects.equals(e.property("id"),n.property("id"))||!Objects.equals(e.property("requirementStatus"),n.property("requirementStatus"))||!Objects.equals(e.property("reqif:attributes"),n.property("reqif:attributes")))changed.add(e.id());}
        Map<String,Relationship> relations=new HashMap<>();after.relationships().forEach(r -> relations.put(r.id(),r));List<SuspectLink> result=new ArrayList<>();
        for(var r:before.relationships())if(TRACE.contains(r.type())){
            var current=relations.get(r.id());boolean relationChanged=current==null||!Objects.equals(r.type(),current.type())||!Objects.equals(r.sourceId(),current.sourceId())||!Objects.equals(r.targetId(),current.targetId());
            for(String req:new LinkedHashSet<>(List.of(r.sourceId(),r.targetId())))if(requirement(old.get(req))&&(relationChanged||changed.contains(req))){
                String key=UUID.nameUUIDFromBytes((r.id()+"\u0000"+req).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
                result.add(new SuspectLink(key,after.revision(),r.id(),r.displayName(),r.type(),r.sourceId(),r.targetId(),name(old,r.sourceId()),name(old,r.targetId()),req,current==null?"追踪关系已删除":relationChanged?"追踪关系的类型或端点改变":"需求关键字段改变"));
            }
        }
        return result;
    }
    private static boolean requirement(ModelElement e){return e!=null&&ElementType.fromAny(e.type()).orElse(null)==ElementType.REQUIREMENT;}
    private static String name(Map<String,ModelElement> values,String id){return values.containsKey(id)?values.get(id).name():id;}
}
