package com.scofen.model.xmi;

import java.util.*;

/** ReqIF exchange contract. Attributes are typed values, hierarchy is a view rather than UML ownership. */
public record ReqIfDocument(String title,String created,String tool,List<Datatype> datatypes,List<SpecType> types,List<Item> objects,List<Link> relations,List<Specification> specifications,List<ExchangeAudit.Item> audit) {
    public record EnumValue(String id,String name,String key,String other) {}
    public record Datatype(String id,String kind,String name,String minimum,String maximum,Integer maxLength,Integer accuracy,List<EnumValue> values) {}
    public record Attribute(String id,String name,String kind,String datatype,boolean multiple,Object defaultValue) {}
    public record SpecType(String id,String kind,String name,List<Attribute> attributes) {}
    public record Item(String id,String type,String name,String changed,Map<String,Object> values) {}
    public record Link(String id,String type,String name,String source,String target,String changed,Map<String,Object> values) {}
    public record Hierarchy(String id,String object,boolean tableInternal,List<Hierarchy> children) {}
    public record Specification(String id,String type,String name,String changed,Map<String,Object> values,List<Hierarchy> children) {}
    public ReqIfDocument {datatypes=List.copyOf(datatypes);types=List.copyOf(types);objects=List.copyOf(objects);relations=List.copyOf(relations);specifications=List.copyOf(specifications);audit=List.copyOf(audit);}
    public Map<String,Attribute> attributes(){var result=new LinkedHashMap<String,Attribute>();types.forEach(t -> t.attributes().forEach(a -> result.put(a.id(),a)));return result;}
    public Map<String,Datatype> dataTypesById(){var result=new LinkedHashMap<String,Datatype>();datatypes.forEach(t -> result.put(t.id(),t));return result;}
}
