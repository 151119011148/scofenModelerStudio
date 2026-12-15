package com.scofen.model.xmi;

import com.scofen.model.metamodel.*;
import org.w3c.dom.*;
import java.util.*;
import java.util.function.Function;

/** Standard Profile definitions, primitive/enumerated tag types and qualified applications. */
final class StandardProfileWriter {
    private final Document doc;private final Element root;private final Map<String,ModelElement> elements;
    private final Map<String,ModelElement> stereotypes=new LinkedHashMap<>();private final Map<String,String> namespaces=new LinkedHashMap<>();
    private final Map<String,Set<String>> bases=new LinkedHashMap<>();private final Set<String> ambiguous=new HashSet<>();private final List<ExchangeAudit.Item> audit;private final Function<String,String> ids;
    StandardProfileWriter(Document doc,Element root,Map<String,ModelElement> elements,List<ExchangeAudit.Item> audit,Function<String,String> ids){
        this.doc=doc;this.root=root;this.elements=elements;this.audit=audit;this.ids=ids;
        for(var e:elements.values())if(e.type().equals("Stereotype")){
            var profile=profile(e);if(profile==null||!xmlName(e.name()))continue;
            if(stereotypes.containsKey(e.name())||ambiguous.contains(e.name())){note(e.id(),"ambiguous-profile","多个Profile具有同名构造型；按ID应用才能无歧义交换");stereotypes.remove(e.name());ambiguous.add(e.name());}else stereotypes.put(e.name(),e);
            stereotypes.put(e.id(),e);String namespace=Objects.toString(profile.property("URI"),"urn:scofen:profile:"+profile.id());namespaces.putIfAbsent(profile.id(),namespace);
            var configured=e.property("custom:baseMetaclasses");if(configured instanceof Collection<?> list)for(Object value:list)bases.computeIfAbsent(e.id(),k -> new LinkedHashSet<>()).add(value.toString());
        }
    }
    private ModelElement profile(ModelElement e){var seen=new HashSet<String>();while(e!=null&&seen.add(e.id())){if(e.type().equals("Profile"))return e;e=elements.get(e.ownerId());}return null;}
    boolean apply(String applied,String objectId,String metaclass,Map<String,String> tags){
        var stereotype=stereotypes.get(applied);if(stereotype==null)return false;var profile=profile(stereotype);String namespace=namespaces.get(profile.id());
        if(!xmlName(stereotype.name()))return false;
        bases.computeIfAbsent(stereotype.id(),k -> new LinkedHashSet<>()).add(metaclass);
        String prefix="p"+new ArrayList<>(namespaces.keySet()).indexOf(profile.id());root.setAttribute("xmlns:"+prefix,namespace);
        var application=doc.createElementNS(namespace,prefix+":"+stereotype.name());application.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",ids.apply(objectId+"__"+stereotype.id()));application.setAttribute("base_"+metaclass,objectId);
        for(var definition:elements.values())if(definition.type().equals("TagDefinition")&&Objects.equals(definition.ownerId(),stereotype.id())){
            if(xmlName(definition.name())){String value=tags.get(definition.name());if(value!=null)application.setAttribute(definition.name(),value);}else note(definition.id(),"tag-name","标签名称不能作为XML名称，值仅保存在本地扩展");
        }
        root.appendChild(application);return true;
    }
    void definitions(Map<String,Element> nodes){
        for(var profileId:namespaces.keySet()){
            Element profile=nodes.get(profileId);if(profile==null)continue;profile.setAttribute("URI",namespaces.get(profileId));
            // Application is local to this exchange artifact; external tools may install the Profile.
            var model=elements.values().stream().filter(e -> e.ownerId()==null||e.ownerId().isBlank()).findFirst();if(model.isPresent()&&!model.get().id().equals(profileId)){
                var app=typed("profileApplication","ProfileApplication",ids.apply(profileId+"__application"));app.setAttribute("appliedProfile",profileId);nodes.get(model.get().id()).appendChild(app);
            }
        }
        for(var stereotype:new LinkedHashSet<>(stereotypes.values())){
            Element node=nodes.get(stereotype.id());var profile=profile(stereotype);if(node==null||profile==null)continue;
            Set<String> metaclasses=bases.getOrDefault(stereotype.id(),Set.of());if(metaclasses.isEmpty()){note(stereotype.id(),"profile-base","未指定扩展元类且没有应用样本，构造型定义未生成Extension");continue;}
            for(String metaclass:metaclasses){if(!xmlName(metaclass))continue;
                String extensionId=ids.apply(stereotype.id()+"__extends_"+metaclass),baseId=ids.apply(stereotype.id()+"__base_"+metaclass),endId=ids.apply(stereotype.id()+"__extension_"+metaclass);
                var base=typed("ownedAttribute","Property",baseId);base.setAttribute("name","base_"+metaclass);base.setAttribute("association",extensionId);var type=doc.createElement("type");type.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:type","uml:Class");type.setAttribute("href",UmlXmiAdapter.NS_UML+"/UML.xmi#"+metaclass);base.appendChild(type);node.appendChild(base);
                var extension=typed("packagedElement","Extension",extensionId);extension.setAttribute("name",metaclass+"_"+stereotype.name());extension.setAttribute("memberEnd",endId+" "+baseId);
                var end=typed("ownedEnd","ExtensionEnd",endId);end.setAttribute("name","extension_"+stereotype.name());end.setAttribute("type",stereotype.id());end.setAttribute("association",extensionId);end.setAttribute("aggregation","composite");
                var lower=typed("lowerValue","LiteralInteger",ids.apply(endId+"__lower"));lower.setAttribute("value","0");end.appendChild(lower);extension.appendChild(end);nodes.get(profile.id()).appendChild(extension);
            }
        }
        for(var definition:elements.values())if(definition.type().equals("TagDefinition")){
            var node=nodes.get(definition.id());var stereotype=elements.get(definition.ownerId());if(node==null||stereotype==null||profile(stereotype)==null)continue;
            String kind=Objects.toString(definition.property(Customization.TAG_TYPE),"STRING").toUpperCase(Locale.ROOT);String primitive=switch(kind){case "BOOLEAN" -> "Boolean";case "INTEGER" -> "Integer";case "REAL" -> "Real";default -> "String";};
            if(kind.equals("ENUM")){
                String enumId=ids.apply(definition.id()+"__enum");var enumeration=typed("packagedElement","Enumeration",enumId);enumeration.setAttribute("name",stereotype.name()+"_"+definition.name()+"_Values");Object options=definition.property(Customization.TAG_OPTIONS);if(options instanceof Collection<?> values)for(var value:values){var literal=typed("ownedLiteral","EnumerationLiteral",ids.apply(enumId+"_literal"));literal.setAttribute("name",String.valueOf(value));enumeration.appendChild(literal);}nodes.get(profile(stereotype).id()).appendChild(enumeration);node.setAttribute("type",enumId);
            }else{var type=doc.createElement("type");type.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:type","uml:PrimitiveType");type.setAttribute("href",UmlXmiAdapter.NS_UML+"/PrimitiveTypes.xmi#"+primitive);node.appendChild(type);}
            boolean required=Boolean.parseBoolean(Objects.toString(definition.property(Customization.TAG_REQUIRED),"false"));var lower=typed("lowerValue","LiteralInteger",ids.apply(definition.id()+"__required"));lower.setAttribute("value",required?"1":"0");node.appendChild(lower);
            Object value=definition.property(Customization.TAG_DEFAULT);if(value!=null){var literal=typed("defaultValue","Literal"+primitive,ids.apply(definition.id()+"__default"));literal.setAttribute("value",value.toString());node.appendChild(literal);}
            audit.add(new ExchangeAudit.Item("preserved","export",definition.id(),"typed-tag-definition","标准Profile标签类型、枚举、必填和默认值"));
        }
    }
    private Element typed(String role,String type,String id){var node=doc.createElement(role);node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:type","uml:"+type);node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",id);return node;}
    private void note(String id,String feature,String detail){audit.add(new ExchangeAudit.Item("degraded","export",id,feature,detail));}
    private static boolean xmlName(String name){return name!=null&&name.matches("[\\p{L}_][\\p{L}\\p{N}_.-]*");}
}
