package com.scofen.model.xmi;
import com.scofen.model.metamodel.*;
import org.w3c.dom.*;
import javax.xml.parsers.DocumentBuilderFactory;
import java.util.*;

/** Standard UML ownership and binary relationships, plus an explicit Scofen extension for local fidelity. */
public final class StandardXmiWriter {
    public record Result(ExchangeBundle bundle,ExchangeAudit audit) {}
    public static final String SYSML="http://www.omg.org/spec/SysML/20181001/SysML";
    private final UmlXmiAdapter extensions=new UmlXmiAdapter();
    private final List<ExchangeAudit.Item> audit=new ArrayList<>();
    private final Map<String,Element> nodes=new LinkedHashMap<>();
    private final Map<String,ModelElement> elements=new LinkedHashMap<>();
    private Document doc;private Element root;private boolean sysml;private StandardProfileWriter profiles;private final Set<String> ids=new HashSet<>();
    private String synthetic(String seed){String value=seed;int index=2;while(!ids.add(value))value=seed+"_"+index++;return value;}
    public static Result write(ModelSnapshot model){return new StandardXmiWriter().export(model);}
    private Result export(ModelSnapshot model){try{
        if(model.elements().size()>40000||model.relationships().size()>40000)throw new ExchangeException("交换对象超过40000个，请按包拆分");
        var factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);doc=factory.newDocumentBuilder().newDocument();root=doc.createElementNS(UmlXmiAdapter.NS_XMI,"xmi:XMI");doc.appendChild(root);root.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:version","2.5");root.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:snapshotVersion","1");root.setAttribute("xmlns:uml",UmlXmiAdapter.NS_UML);root.setAttribute("xmlns:sysml",SYSML);
        var documentation=doc.createElementNS(UmlXmiAdapter.NS_XMI,"xmi:Documentation");var exporter=doc.createElementNS(UmlXmiAdapter.NS_XMI,"xmi:exporter");exporter.setTextContent("Scofen Modeler Studio");documentation.appendChild(exporter);root.appendChild(documentation);
        model.elements().forEach(e -> {elements.put(e.id(),e);ids.add(e.id());});model.relationships().forEach(r -> ids.add(r.id()));profiles=new StandardProfileWriter(doc,root,elements,audit,this::synthetic);
        for(var element:model.elements()){
            String nativeType=nativeType(element);var node=doc.createElement(element.ownerId()==null||element.ownerId().isBlank()?"root":"pending");node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",element.id());node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:type","uml:"+nativeType);node.setAttribute("name",element.name());extensions.writeScofen(doc,node,element);nodes.put(element.id(),node);
            for(var spec:PropertyCatalog.forType(ElementType.fromAny(element.type()).orElse(ElementType.CLASS)))if(spec.editable()&&!Set.of("name","id","documentation","stereotypes","taggedValues","ownerId","xmiId").contains(spec.key())&&element.properties().containsKey(spec.key()))writeProperty(node,spec,element.property(spec.key()));
            if(element.documentation()!=null&&!element.documentation().isBlank()){var comment=typed("ownedComment","Comment",synthetic(element.id()+"__doc"));comment.setAttribute("body",element.documentation());node.appendChild(comment);}
            stereotype(element,nativeType);
        }
        for(var element:model.elements()){
            Element node=nodes.get(element.id()),parent=nodes.get(element.ownerId());String role=parent==null?"uml:"+nativeType(element):role(element,elements.get(element.ownerId()));
            node=(Element)doc.renameNode(node,parent==null?UmlXmiAdapter.NS_UML:null,role);nodes.put(element.id(),node);(parent==null?root:parent).appendChild(node);note("preserved",element.id(),element.type(),"UML类型、所有权与已登记元属性；本地扩展另存Scofen命名空间");
        }
        for(var relation:model.relationships())relationship(relation);
        profiles.definitions(nodes);
        if(sysml){var modelRoot=model.elements().stream().filter(e -> e.ownerId()==null||e.ownerId().isBlank()).findFirst();if(modelRoot.isPresent()){var applied=typed("profileApplication","ProfileApplication",synthetic(modelRoot.get().id()+"__sysmlProfile"));var reference=doc.createElement("appliedProfile");reference.setAttribute("href",SYSML+".xmi");applied.appendChild(reference);nodes.get(modelRoot.get().id()).appendChild(applied);note("degraded",modelRoot.get().id(),"SysML-profile","标准Profile URI按引用输出；需在接收工具中解析其已安装的SysML1.6Profile");}}
        var bundle=new ExchangeBundle(ExchangeFormat.XMI_251,extensions.serialize(doc),extensions.sidecarJson(NotationSidecar.of(model.diagrams(),model.notations())),model.diagrams().stream().map(Diagram::kind).toList());
        if(!model.diagrams().isEmpty())note("degraded","","diagram-notation","图形坐标和本地样式保存在.di.json侧车；不能声称外部工具支持Scofen记法");
        return new Result(bundle,new ExchangeAudit("UML 2.5.1 + SysML 1.6 subset",List.of(),audit,model.elements().size(),model.relationships().size(),model.diagrams().size()));
    }catch(ExchangeException e){throw e;}catch(Exception e){throw new ExchangeException("标准XMI导出失败",e);}}
    private String nativeType(ModelElement e){var type=ElementType.fromAny(e.type()).orElse(null);if(type==null){note("degraded",e.id(),e.type(),"未知本地类型按Class表示，原类型在扩展中保留");return "Class";}
        return switch(type){case BLOCK,CONSTRAINT_BLOCK,REQUIREMENT,TEST_CASE,DIAGRAM_TYPE,METACLASS -> "Class";case MODEL_LIBRARY -> "Package";case VALUE_TYPE -> "DataType";case PART,VALUE_PROPERTY,REFERENCE_PROPERTY,FLOW_PROPERTY,CONSTRAINT_PROPERTY,CONSTRAINT_PARAMETER,TAG_DEFINITION -> "Property";case FLOW_PORT -> "Port";case ACTION -> "OpaqueAction";default -> type.umlName();};}
    private String role(ModelElement child,ModelElement parent){String type=nativeType(child),owner=nativeType(parent);if(type.equals("Comment"))return "ownedComment";
        if(Set.of("Package","Model","Profile").contains(owner))return "packagedElement";
        if(type.equals("Property")||type.equals("Port"))return "ownedAttribute";if(type.equals("Operation"))return "ownedOperation";if(type.equals("Reception"))return "ownedReception";if(type.equals("Parameter"))return "ownedParameter";if(type.equals("EnumerationLiteral"))return "ownedLiteral";if(type.equals("Slot"))return "slot";if(type.equals("ConnectorEnd"))return "end";if(type.equals("Connector"))return "ownedConnector";
        if(type.equals("Region"))return "region";if(Set.of("State","FinalState","Pseudostate").contains(type))return "subvertex";if(type.equals("Lifeline"))return "lifeline";
        if(owner.equals("Activity"))return type.equals("ActivityPartition")?"group":"node";
        if(PropertyCatalog.metaclassesOf(ElementType.fromAny(child.type()).orElse(ElementType.CLASS)).contains(UmlMetaclass.BEHAVIOR))return "ownedBehavior";
        if(PropertyCatalog.metaclassesOf(ElementType.fromAny(child.type()).orElse(ElementType.CLASS)).contains(UmlMetaclass.CLASSIFIER))return "nestedClassifier";
        note("degraded",child.id(),"ownership","UML所有权角色未专门映射，使用ownedElement并保留本地扩展");return "ownedElement";
    }
    private void writeProperty(Element node,PropertyCatalog.PropertySpec spec,Object value){if(value==null||spec.key().contains(":"))return;String key=spec.key();
        if(Set.of("extendsMetaclass","appliedStereotype").contains(key)){note("degraded",node.getAttributeNS(UmlXmiAdapter.NS_XMI,"id"),key,"本地元模型引用只保存在Scofen扩展");return;}
        if(PropertyCatalog.referencesElement(spec)){var references=value instanceof Collection<?> list?list.stream().map(String::valueOf).toList():List.of(value.toString());if(references.stream().anyMatch(id -> !elements.containsKey(id))){note("degraded",node.getAttributeNS(UmlXmiAdapter.NS_XMI,"id"),key,"标准投影缺少此引用目标；原值保存在Scofen扩展："+value);return;}}
        if(Set.of("lower","upper","lowerValue","upperValue").contains(key)){if(key.endsWith("Value"))key=key.substring(0,key.length()-5);var literal=typed(key+"Value",key.equals("upper")?"LiteralUnlimitedNatural":"LiteralInteger",synthetic(node.getAttributeNS(UmlXmiAdapter.NS_XMI,"id")+"__"+key));literal.setAttribute("value",value.toString().equals("*")?"-1":value.toString());node.appendChild(literal);return;}
        if(value instanceof Collection<?> values){if(spec.kind()==PropertyCatalog.ValueKind.REFERENCE_LIST)node.setAttribute(key,String.join(" ",values.stream().map(String::valueOf).toList()));else for(Object entry:values){var child=doc.createElement(key);child.setTextContent(String.valueOf(entry));node.appendChild(child);}}
        else if(value instanceof Map<?,?>)note("degraded",node.getAttributeNS(UmlXmiAdapter.NS_XMI,"id"),key,"复杂本地属性仅在Scofen扩展中保存");else node.setAttribute(key,value.toString());
    }
    private void stereotype(ModelElement e,String nativeType){String name=switch(ElementType.fromAny(e.type()).orElse(ElementType.CLASS)){case BLOCK -> "Block";case CONSTRAINT_BLOCK -> "ConstraintBlock";case REQUIREMENT -> "Requirement";case VALUE_TYPE -> "ValueType";case TEST_CASE -> "TestCase";case FLOW_PORT -> "FlowPort";default -> "";};
        if(!name.isBlank()){sysml=true;var app=doc.createElementNS(SYSML,"sysml:"+name);app.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",synthetic(e.id()+"__sysml"));app.setAttribute("base_"+nativeType,e.id());if(name.equals("Requirement")){app.setAttribute("Id",Objects.toString(e.property("id"),e.taggedValues().getOrDefault("id","")));app.setAttribute("Text",Objects.toString(e.property("text"),e.documentation()));}root.appendChild(app);}
        for(String applied:e.stereotypes())if(!applied.equalsIgnoreCase(name)&&!profiles.apply(applied,e.id(),nativeType,e.taggedValues())&&!Set.of("block","requirement","valueType","constraintBlock","testCase","package","model","port","partProperty","valueProperty","referenceProperty").contains(applied))note("degraded",e.id(),"stereotype:"+applied,"自定义构造型在本地扩展中保留；跨工具应用需匹配同名Profile定义和命名空间");
    }
    private void relationship(Relationship relation){var type=RelationshipType.fromAny(relation.type()).orElse(null);if(type==null){note("unsupported",relation.id(),relation.type(),"关系类型未知");return;}String uml=Set.of(RelationshipType.SATISFY,RelationshipType.VERIFY,RelationshipType.DERIVE_REQT,RelationshipType.COPY,RelationshipType.ALLOCATE).contains(type)?"Abstraction":type.metaclass().umlName();Element parent=nodes.get(relation.ownerId());if(parent==null)parent=nodes.values().stream().findFirst().orElse(root);String role="packagedElement";
        if(type==RelationshipType.GENERALIZATION||type==RelationshipType.INTERFACE_REALIZATION||type==RelationshipType.INCLUDE||type==RelationshipType.EXTEND){parent=nodes.getOrDefault(relation.sourceId(),parent);role=switch(type){case GENERALIZATION -> "generalization";case INTERFACE_REALIZATION -> "interfaceRealization";case INCLUDE -> "include";default -> "extend";};}
        else if(Set.of(RelationshipType.CONTROL_FLOW,RelationshipType.OBJECT_FLOW,RelationshipType.TRANSITION,RelationshipType.CONNECTOR,RelationshipType.BINDING,RelationshipType.DELEGATION).contains(type)){String owner=elements.containsKey(relation.sourceId())?elements.get(relation.sourceId()).ownerId():null;if(nodes.containsKey(owner))parent=nodes.get(owner);role=type==RelationshipType.TRANSITION?"transition":Set.of(RelationshipType.CONNECTOR,RelationshipType.BINDING,RelationshipType.DELEGATION).contains(type)?"ownedConnector":"edge";}
        var node=typed(role,uml,relation.id());node.setAttribute("name",Objects.toString(relation.name(),""));node.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:relationType",relation.type());node.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:sourceId",relation.sourceId());node.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:targetId",relation.targetId());if(relation.ownerId()!=null)node.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:ownerId",relation.ownerId());node.setAttributeNS(UmlXmiAdapter.NS_SCOFEN,"scofen:documentation",Objects.toString(relation.documentation(),""));extensions.appendStringList(doc,node,"scofen:stereotypes",relation.stereotypes());extensions.appendStringMap(doc,node,"scofen:taggedValues",relation.taggedValues());extensions.appendValueMap(doc,node,"scofen:properties",relation.properties());parent.appendChild(node);
        switch(type){case INFORMATION_FLOW,ITEM_FLOW -> {node.setAttribute("informationSource",relation.sourceId());node.setAttribute("informationTarget",relation.targetId());}
            case GENERALIZATION -> node.setAttribute("general",relation.targetId());case ASSOCIATION -> {String[] ends={synthetic(relation.id()+"__end0"),synthetic(relation.id()+"__end1")};node.setAttribute("memberEnd",String.join(" ",ends));for(int i=0;i<2;i++){String side=i==0?"source":"target";var end=typed("ownedEnd","Property",ends[i]);end.setAttribute("type",i==0?relation.sourceId():relation.targetId());end.setAttribute("association",relation.id());end.setAttribute("name",Objects.toString(relation.property(side+"Role"),""));node.appendChild(end);String mult=Objects.toString(relation.property(side+"Multiplicity"),"1");String[] parts=mult.split("\\.\\.");for(String bound:List.of("lower","upper")){var literal=typed(bound+"Value",bound.equals("upper")?"LiteralUnlimitedNatural":"LiteralInteger",synthetic(relation.id()+"__"+side+bound));String value=bound.equals("upper")?parts[parts.length-1]:parts.length>1?parts[0]:mult.equals("*")?"0":mult;literal.setAttribute("value",value.equals("*")?"-1":value);end.appendChild(literal);}}}
            case CONNECTOR,BINDING,DELEGATION -> {for(int i=0;i<2;i++){var end=typed("end","ConnectorEnd",synthetic(relation.id()+"__end"+i));end.setAttribute("role",i==0?relation.sourceId():relation.targetId());String part=Objects.toString(relation.property(i==0?"sourcePartWithPort":"targetPartWithPort"),"");if(!part.isBlank())end.setAttribute("partWithPort",part);node.appendChild(end);}}
            case CONTROL_FLOW,OBJECT_FLOW,TRANSITION -> {node.setAttribute("source",relation.sourceId());node.setAttribute("target",relation.targetId());}
            case INTERFACE_REALIZATION -> {node.setAttribute("implementingClassifier",relation.sourceId());node.setAttribute("contract",relation.targetId());}
            case INCLUDE -> node.setAttribute("addition",relation.targetId());case EXTEND -> node.setAttribute("extendedCase",relation.targetId());
            case IMPORT,ACCESS,PACKAGE_MERGE,PROFILE_APPLICATION -> {String key=type==RelationshipType.PACKAGE_MERGE?"mergedPackage":type==RelationshipType.PROFILE_APPLICATION?"appliedProfile":"importedPackage";node.setAttribute(key,relation.targetId());}
            default -> {node.setAttribute("client",relation.sourceId());node.setAttribute("supplier",relation.targetId());}
        }
        if(Set.of(RelationshipType.SATISFY,RelationshipType.VERIFY,RelationshipType.DERIVE_REQT,RelationshipType.COPY,RelationshipType.ALLOCATE,RelationshipType.BINDING,RelationshipType.ITEM_FLOW).contains(type)){sysml=true;String name=Character.toUpperCase(type.code().charAt(0))+type.code().substring(1);if(type==RelationshipType.BINDING)name="BindingConnector";var app=doc.createElementNS(SYSML,"sysml:"+name);app.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",synthetic(relation.id()+"__sysml"));app.setAttribute("base_"+uml,relation.id());root.appendChild(app);}
        for(String applied:relation.stereotypes())profiles.apply(applied,relation.id(),uml,relation.taggedValues());
        note("preserved",relation.id(),relation.type(),"标准二元关系及端点；完整本地数据另存扩展");
    }
    private Element typed(String role,String type,String id){var node=doc.createElement(role);node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:type","uml:"+type);node.setAttributeNS(UmlXmiAdapter.NS_XMI,"xmi:id",id);return node;}
    private void note(String status,String id,String feature,String detail){audit.add(new ExchangeAudit.Item(status,"export",id,feature,detail));}
}
