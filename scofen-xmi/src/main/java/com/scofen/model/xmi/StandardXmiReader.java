package com.scofen.model.xmi;

import com.scofen.model.metamodel.*;
import org.w3c.dom.*;
import org.xml.sax.InputSource;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** UML XMI semantic subset, with explicit multi-file resolution and standard stereotype applications. */
public final class StandardXmiReader {
    public record File(String name,String content) {}
    public record Input(String main,List<File> files,Map<String,String> aliases) {}
    public record Result(ModelSnapshot snapshot,ExchangeAudit audit) {}
    private record Entry(String file,String original,String type,Element xml,String parent) {}
    private record Applied(String namespace,String name,Map<String,String> values) {}
    private final Map<String,Entry> entries=new LinkedHashMap<>();
    private final Map<String,String> identities=new LinkedHashMap<>();
    private final Map<String,List<String>> originals=new HashMap<>();
    private final Map<String,List<Applied>> applications=new HashMap<>();
    private final List<ExchangeAudit.Item> audit=new ArrayList<>();
    private final List<ExchangeAudit.Source> sources=new ArrayList<>();
    private final Map<String,String> aliases;
    private final String main;
    private final Map<String,ModelElement> elements=new LinkedHashMap<>();
    private final Map<String,Relationship> relations=new LinkedHashMap<>();
    private static final Set<String> RELATIONS=Set.of("Association","Dependency","Abstraction","Realization","InterfaceRealization","Generalization","Usage","Substitution","InformationFlow","Manifestation","Deployment","Connector","ControlFlow","ObjectFlow","Transition","Include","Extend","PackageImport","PackageMerge","ProfileApplication","Message");
    private static final Map<String,String> INFERRED=Map.ofEntries(Map.entry("packagedElement",""),Map.entry("ownedAttribute","Property"),Map.entry("ownedPort","Port"),Map.entry("ownedOperation","Operation"),Map.entry("ownedParameter","Parameter"),Map.entry("ownedLiteral","EnumerationLiteral"),Map.entry("ownedConnector","Connector"),Map.entry("generalization","Generalization"),Map.entry("interfaceRealization","InterfaceRealization"),Map.entry("profileApplication","ProfileApplication"),Map.entry("packageImport","PackageImport"),Map.entry("packageMerge","PackageMerge"),Map.entry("region","Region"),Map.entry("transition","Transition"),Map.entry("lifeline","Lifeline"),Map.entry("slot","Slot"),Map.entry("end","ConnectorEnd"),Map.entry("ownedComment","Comment"));
    private StandardXmiReader(Input input){main=input.main();aliases=input.aliases()==null?Map.of():Map.copyOf(input.aliases());}
    public static Result read(Input input){
        if(input==null||input.files()==null||input.files().isEmpty()||input.files().size()>32||input.main()==null)throw new ExchangeException("请选择主XMI文件及不超过32个依赖文件");
        if(input.aliases()!=null&&(input.aliases().size()>256||input.aliases().entrySet().stream().anyMatch(e -> e.getKey()==null||e.getKey().isBlank()||e.getKey().length()>2048||e.getValue()==null||e.getValue().length()>180)))throw new ExchangeException("引用别名最多256项，且须映射到上传的文件名");
        long size=input.files().stream().mapToLong(f -> f.content()==null?0:f.content().getBytes(StandardCharsets.UTF_8).length).sum();if(size>16000000)throw new ExchangeException("交换文件总量超过16MB");
        var reader=new StandardXmiReader(input);var documents=new LinkedHashMap<String,Document>();
        for(var file:input.files()){
            if(file.name()==null||!file.name().matches("[\\p{L}\\p{N}_./ -]{1,180}")||file.name().contains("..")||file.name().startsWith("/")||file.content()==null||file.content().isBlank()||documents.containsKey(file.name()))throw new ExchangeException("文件名称无效、重复或内容为空");
            Document doc=parse(file.content());documents.put(file.name(),doc);reader.sources.add(new ExchangeAudit.Source(file.name(),firstText(doc,"exporter"),firstText(doc,"exporterVersion"),sha(file.content())));reader.walk(file.name(),doc.getDocumentElement(),null,false);
        }
        if(!documents.containsKey(input.main()))throw new ExchangeException("主文件不在上传列表中");
        for(var entry:reader.entries.entrySet()){String id=entry.getValue().original();boolean unique=reader.originals.get(id).size()==1;reader.identities.put(entry.getKey(),unique&&!id.startsWith("lib-")&&!id.startsWith("ext-")?id:"xmi-"+UUID.nameUUIDFromBytes(entry.getKey().getBytes(StandardCharsets.UTF_8)));}
        documents.forEach(reader::readApplications);
        reader.entries.forEach(reader::createElement);
        reader.entries.forEach(reader::createRelationship);
        reader.readProperties();reader.readProfileDefinitions();reader.normalizeRoots();
        var snapshot=new ModelSnapshot(0,List.copyOf(reader.elements.values()),List.copyOf(reader.relations.values()),List.of(),List.of());
        return new Result(snapshot,new ExchangeAudit("UML XMI / SysML applications",reader.sources,reader.audit,snapshot.elements().size(),snapshot.relationships().size(),0));
    }
    private void walk(String file,Element node,String parent,boolean excluded){
        if(excluded)return;String local=node.getLocalName();if("Extension".equals(local)&&xmi(node.getNamespaceURI())){note("unsupported",file,attribute(node,"id"),"vendor-extension","厂商布局/配置扩展保留在源文件，当前标准语义导入不转换");return;}
        String id=attribute(node,"id"),type=type(node);String nextParent=parent;
        if(id!=null&&!type.isBlank()){
            String key=file+"#"+id;if(entries.putIfAbsent(key,new Entry(file,id,type,node,parent))!=null)throw new ExchangeException("文件内XMI标识重复："+key);
            originals.computeIfAbsent(id,k -> new ArrayList<>()).add(key);nextParent=key;
        }
        for(var child:children(node))walk(file,child,nextParent,false);
    }
    private void readApplications(String file,Document doc){
        for(var node:all(doc.getDocumentElement())){
            String namespace=Objects.toString(node.getNamespaceURI(),"");if(namespace.isBlank()||uml(namespace)||xmi(namespace)||namespace.equals(UmlXmiAdapter.NS_SCOFEN)||insideExtension(node))continue;
            var attrs=node.getAttributes();List<String> bases=new ArrayList<>();var values=new LinkedHashMap<String,String>();
            for(int i=0;i<attrs.getLength();i++){var attr=attrs.item(i);String key=attr.getLocalName();if(key==null)key=attr.getNodeName();if(key.startsWith("base_"))bases.add(attr.getNodeValue());else if(attr.getNamespaceURI()==null)values.put(key,attr.getNodeValue());}
            for(var child:children(node))if(child.hasAttribute("href")||attribute(child,"idref")!=null)values.put(child.getLocalName(),child.hasAttribute("href")?child.getAttribute("href"):attribute(child,"idref"));else if(children(child).isEmpty())values.put(child.getLocalName(),child.getTextContent());
            for(String base:bases){String target=key(file,base,false);if(target==null){note("degraded",file,attribute(node,"id"),"stereotype-base","构造型基元素未解析："+base);continue;}applications.computeIfAbsent(target,k -> new ArrayList<>()).add(new Applied(namespace,node.getLocalName(),values));}
        }
    }
    private void createElement(String key,Entry entry){
        if(RELATIONS.contains(entry.type())||Set.of("LiteralInteger","LiteralUnlimitedNatural","LiteralBoolean","LiteralReal","LiteralString").contains(entry.type()))return;
        if("ConnectorEnd".equals(entry.type())&&entry.parent()!=null&&"Connector".equals(entries.get(entry.parent()).type()))return;
        if(entry.parent()!=null&&"Association".equals(entries.get(entry.parent()).type()))return;
        if(entry.parent()!=null&&Set.of("Extension","Stereotype").contains(entries.get(entry.parent()).type())&&entry.xml().getAttribute("name").startsWith("base_"))return;
        if(entry.parent()!=null&&!elements.containsKey(entry.parent())){note("unsupported",entry.file(),entry.original(),"ownership","所属元类没有可编辑映射，子对象留在原件，不提升到祖先容器："+entries.get(entry.parent()).type());return;}
        var type=ElementType.fromAny(entry.type()).orElse(null);if(type==null){note("unsupported",entry.file(),entry.original(),entry.type(),"元类没有对应可编辑语义，源文件原样保留");return;}
        if(type==ElementType.PROPERTY&&entry.parent()!=null&&"Stereotype".equals(entries.get(entry.parent()).type()))type=ElementType.TAG_DEFINITION;
        List<Applied> applied=applications.getOrDefault(key,List.of());
        for(var app:applied){var mapped=sysmlType(app);if(mapped!=null)type=mapped;}
        var props=new LinkedHashMap<String,Object>();var tags=new LinkedHashMap<String,String>();var stereotypes=new ArrayList<String>();
        tags.put("xmi:sourceFile",entry.file());tags.put("xmi:sourceId",entry.original());
        for(var app:applied){stereotypes.add(app.name());tags.put("xmi:profile:"+app.name(),app.namespace());app.values().forEach(tags::put);if(type==ElementType.REQUIREMENT){if(app.values().containsKey("Id"))props.put("id",app.values().get("Id"));if(app.values().containsKey("id"))props.put("id",app.values().get("id"));if(app.values().containsKey("Text"))props.put("text",app.values().get("Text"));if(app.values().containsKey("text"))props.put("text",app.values().get("text"));}}
        String owner=semanticParent(entry.parent());elements.put(key,new ModelElement(identities.get(key),type.umlName(),entry.xml().getAttribute("name"),stereotypes,owner,documentation(entry.xml()),tags,entry.original(),props));note("preserved",entry.file(),entry.original(),type.umlName(),"模型元素、所有权及已知构造型应用");
    }
    private void readProfileDefinitions(){
        for(var row:List.copyOf(elements.entrySet())){
            var e=row.getValue();var entry=entries.get(row.getKey());
            if(e.type().equals("Profile")&&entry.xml().hasAttribute("URI"))e=e.withProperty("URI",entry.xml().getAttribute("URI"));
            if(e.type().equals("Stereotype")){
                var bases=children(entry.xml()).stream().map(n -> n.getAttribute("name")).filter(n -> n.startsWith("base_")).map(n -> n.substring(5)).toList();
                if(!bases.isEmpty())e=e.withProperty("custom:baseMetaclasses",bases);
            }
            if(e.type().equals("TagDefinition")){
                var refs=propertyValues(entry.xml(),"type");String raw=refs.isEmpty()?"String":refs.get(0);String resolved=key(entry.file(),raw,false);var definition=resolved==null?null:entries.get(resolved);
                String name=definition==null?raw.substring(Math.max(raw.lastIndexOf('#'),raw.lastIndexOf('/'))+1):definition.xml().getAttribute("name");
                String tagType=switch(name.toLowerCase(Locale.ROOT)){case "boolean" -> "BOOLEAN";case "integer","unlimitednatural" -> "INTEGER";case "real" -> "REAL";default -> definition!=null&&definition.type().equals("Enumeration")?"ENUM":"STRING";};
                e=e.withProperty("type",null).withProperty("custom:tagType",tagType).withProperty("custom:required",String.valueOf(!literal(entry.xml(),"lowerValue","0").equals("0")));
                if(tagType.equals("ENUM"))e=e.withProperty("custom:options",children(definition.xml()).stream().filter(n -> "ownedLiteral".equals(n.getLocalName())).map(n -> n.getAttribute("name")).toList());
                var defaults=children(entry.xml()).stream().filter(n -> "defaultValue".equals(n.getLocalName())).findFirst();if(defaults.isPresent())e=e.withProperty("custom:defaultValue",defaults.get().getAttribute("value"));
                note("preserved",entry.file(),entry.original(),"typed-tag-definition","标准构造型属性映射为有类型标签定义");
            }
            elements.put(row.getKey(),e);
        }
    }
    private void readProperties(){
        for(var row:List.copyOf(elements.entrySet())){
            String key=row.getKey();var e=row.getValue();var entry=entries.get(key);var props=new LinkedHashMap<>(e.properties());var tags=new LinkedHashMap<>(e.taggedValues());
            for(var spec:PropertyCatalog.forType(ElementType.fromAny(e.type()).orElseThrow())){
                if(!spec.editable()||Set.of("name","documentation","stereotypes","taggedValues","id","ownerId","xmiId").contains(spec.key()))continue;
                if((spec.key().startsWith("owned")||Set.of("packagedElement","nestedClassifier","profileApplication").contains(spec.key()))&&!entry.xml().hasAttribute(spec.key()))continue;
                var values=propertyValues(entry.xml(),spec.key());if(values.isEmpty())continue;
                try{if(PropertyCatalog.referencesElement(spec)){
                    var mapped=new ArrayList<String>();for(String value:values)for(String token:value.trim().split("\\s+")){String reference=key(entry.file(),token,true);String id=reference==null?null:identities.get(reference);if(reference!=null&&elements.containsKey(reference))mapped.add(id);else{tags.put("xmi:unresolved:"+spec.key(),value);note("degraded",entry.file(),entry.original(),spec.key(),"引用未载入，保留原始引用供补充依赖："+value);}}
                    if(!mapped.isEmpty())props.put(spec.key(),spec.kind()==PropertyCatalog.ValueKind.REFERENCE_LIST?List.copyOf(mapped):mapped.get(0));
                }else props.put(spec.key(),value(values,spec.kind()));}catch(IllegalArgumentException ex){tags.put("xmi:raw:"+spec.key(),String.join(" ",values));note("degraded",entry.file(),entry.original(),spec.key(),"属性值不能转换为 "+spec.kind());}
            }
            for(String bound:List.of("lower","upper")){var child=children(entry.xml()).stream().filter(n -> (bound+"Value").equals(n.getLocalName())).findFirst();if(child.isPresent()){String raw=child.get().getAttribute("value");if(raw.isBlank())raw="0";props.put(bound,raw.equals("-1")?"*":raw);note("preserved",entry.file(),entry.original(),bound,"多重性值规格转为属性值");}}
            elements.put(key,new ModelElement(e.id(),e.type(),e.name(),e.stereotypes(),semanticParent(entry.parent()),e.documentation(),tags,e.xmiId(),props));
        }
    }
    private void createRelationship(String key,Entry entry){
        if(!RELATIONS.contains(entry.type()))return;String source=null,target=null;Map<String,Object> props=new LinkedHashMap<>();String kind=relationType(entry.type());
        switch(entry.type()){
            case "Generalization" -> {source=entry.parent();target=firstKey(entry,"general");}
            case "InterfaceRealization" -> {source=firstKey(entry,"implementingClassifier");if(source==null)source=entry.parent();target=firstKey(entry,"contract");}
            case "Association" -> {
                var ends=new ArrayList<Element>(children(entry.xml()).stream().filter(n -> "ownedEnd".equals(n.getLocalName())).toList());
                for(String ref:propertyValues(entry.xml(),"memberEnd"))for(String token:ref.split("\\s+")){String found=key(entry.file(),token,false);if(found!=null&&entries.containsKey(found)&&!ends.contains(entries.get(found).xml()))ends.add(entries.get(found).xml());}
                if(ends.size()==2){source=referenceNode(entry.file(),ends.get(0),"type");target=referenceNode(entry.file(),ends.get(1),"type");for(int i=0;i<2;i++){String side=i==0?"source":"target";var end=ends.get(i);if(end.hasAttribute("name"))props.put(side+"Role",end.getAttribute("name"));String lower=literal(end,"lowerValue","1"),upper=literal(end,"upperValue","1");props.put(side+"Multiplicity",lower.equals(upper)?lower:lower+".."+upper);}}
                else note("unsupported",entry.file(),entry.original(),"association-ends","当前只支持二元关联，端数量="+ends.size());
            }
            case "Connector" -> {var ends=children(entry.xml()).stream().filter(n -> "end".equals(n.getLocalName())).toList();if(ends.size()==2){source=referenceNode(entry.file(),ends.get(0),"role");target=referenceNode(entry.file(),ends.get(1),"role");for(int i=0;i<2;i++){var part=referenceNode(entry.file(),ends.get(i),"partWithPort");if(part!=null)props.put(i==0?"sourcePartWithPort":"targetPartWithPort",identities.get(part));}}else note("unsupported",entry.file(),entry.original(),"connector-ends","当前只支持二端连接器");}
            case "ControlFlow","ObjectFlow","Transition" -> {source=firstKey(entry,"source");target=firstKey(entry,"target");}
            case "Include" -> {source=entry.parent();target=firstKey(entry,"addition");}
            case "Extend" -> {source=entry.parent();target=firstKey(entry,"extendedCase");}
            case "PackageImport" -> {source=entry.parent();target=firstKey(entry,"importedPackage");}
            case "PackageMerge" -> {source=entry.parent();target=firstKey(entry,"mergedPackage");}
            case "ProfileApplication" -> {source=entry.parent();target=firstKey(entry,"appliedProfile");}
            case "InformationFlow" -> {source=firstKey(entry,"informationSource");target=firstKey(entry,"informationTarget");}
            default -> {source=firstKey(entry,"client");target=firstKey(entry,"supplier");}
        }
        List<Applied> applied=applications.getOrDefault(key,List.of());for(var app:applied)if(official(app)&&RelationshipType.fromAny(app.name()).isPresent())kind=RelationshipType.fromAny(app.name()).orElseThrow().code();
        if(source==null||target==null||!elements.containsKey(source)||!elements.containsKey(target)){note("degraded",entry.file(),entry.original(),entry.type(),"关系端点缺少已导入的语义对象，暂不创建连线");return;}
        var tags=new LinkedHashMap<String,String>();tags.put("xmi:sourceFile",entry.file());tags.put("xmi:sourceId",entry.original());for(var app:applied){tags.put("xmi:profile:"+app.name(),app.namespace());app.values().forEach(tags::put);}
        var relation=new Relationship(identities.get(key),kind,identities.get(source),identities.get(target),entry.xml().getAttribute("name"),documentation(entry.xml()),applied.stream().map(Applied::name).toList(),semanticParent(entry.parent()),tags,props);relations.put(key,relation);note("preserved",entry.file(),entry.original(),kind,"关系类型、二元端点与端标签");
    }
    private String semanticParent(String parent){var seen=new HashSet<String>();while(parent!=null&&seen.add(parent)){if(elements.containsKey(parent))return elements.get(parent).id();Entry entry=entries.get(parent);parent=entry==null?null:entry.parent();}return null;}
    private void normalizeRoots(){
        var roots=elements.entrySet().stream().filter(e -> e.getValue().ownerId()==null).toList();if(roots.isEmpty())throw new ExchangeException("文件中没有可导入的模型根");
        var root=roots.stream().filter(e -> e.getKey().startsWith(main+"#")).findFirst().orElse(roots.get(0));String rootId=root.getValue().id();elements.put(root.getKey(),com.scofen.model.core.ProjectRoot.coerce(root.getValue()));for(var other:roots)if(!other.getKey().equals(root.getKey()))elements.put(other.getKey(),other.getValue().withOwnerId(rootId));
    }
    private String referenceNode(String file,Element node,String property){var values=propertyValues(node,property);return values.isEmpty()?null:key(file,values.get(0),true);}
    private String firstKey(Entry entry,String property){return referenceNode(entry.file(),entry.xml(),property);}
    private String key(String file,String raw,boolean report){
        if(raw==null||raw.isBlank())return null;String value=raw.trim(),targetFile=file,id=value;int hash=value.lastIndexOf('#');if(hash>=0){id=value.substring(hash+1);String prefix=value.substring(0,hash);if(!prefix.isBlank())targetFile=aliases.getOrDefault(prefix,prefix);}
        String key=targetFile+"#"+id;if(entries.containsKey(key))return key;
        var matches=originals.getOrDefault(id,List.of());if(matches.size()==1&&(hash<0||value.startsWith("local:/")))return matches.get(0);
        if(report)note("degraded",file,id,"external-reference","无法解析引用（不自动访问网络）："+value);return null;
    }
    private static List<String> propertyValues(Element node,String property){var result=new ArrayList<String>();if(node.hasAttribute(property))result.add(node.getAttribute(property));for(var child:children(node))if(property.equals(child.getLocalName())){String ref=attribute(child,"idref");result.add(child.hasAttribute("href")?child.getAttribute("href"):ref!=null?ref:child.hasAttribute("value")?child.getAttribute("value"):child.getTextContent().trim());}return result;}
    private static Object value(List<String> values,PropertyCatalog.ValueKind kind){String first=values.get(0);return switch(kind){case BOOLEAN -> {if(!Set.of("true","false").contains(first))throw new IllegalArgumentException();yield Boolean.valueOf(first);}case INTEGER -> Long.valueOf(first);case REAL -> {double number=Double.parseDouble(first);if(!Double.isFinite(number))throw new IllegalArgumentException();yield number;}case UNLIMITED_NATURAL -> first.equals("-1")?"*":first;case STRING_LIST -> List.copyOf(values);default -> first;};}
    private static String literal(Element node,String tag,String fallback){return children(node).stream().filter(e -> tag.equals(e.getLocalName())).findFirst().map(e -> {String value=e.getAttribute("value");return value.equals("-1")?"*":value.isBlank()?"0":value;}).orElse(fallback);}
    private static String documentation(Element node){return String.join("\n",children(node).stream().filter(e -> "ownedComment".equals(e.getLocalName())).map(e -> e.hasAttribute("body")?e.getAttribute("body"):children(e).stream().filter(c -> "body".equals(c.getLocalName())).map(Element::getTextContent).findFirst().orElse("")).filter(s -> !s.isBlank()).toList());}
    private static boolean official(Applied app){return app.namespace().contains("omg.org/spec/SysML/")||app.namespace().matches("https?://www\\.magicdraw\\.com/spec/Customization/.+");}
    private static ElementType sysmlType(Applied app){return official(app)?ElementType.fromAny(app.name()).orElse(null):null;}
    private static String relationType(String type){return switch(type){case "PackageImport" -> "import";case "ProfileApplication" -> "profileApplication";case "PackageMerge" -> "packageMerge";default -> Character.toLowerCase(type.charAt(0))+type.substring(1);};}
    private void note(String status,String source,String id,String feature,String detail){
        if(audit.size()<49999)audit.add(new ExchangeAudit.Item(status,source,Objects.toString(id,""),feature,detail));
        else if(audit.size()==49999)audit.add(new ExchangeAudit.Item("degraded",source,"","audit-limit","转换明细达到50000项上限；后续明细未展开，请拆分工程并保留全部原件"));
    }
    private static String type(Element node){String type=attribute(node,"type");if(type!=null)return type.substring(type.lastIndexOf(':')+1);if(uml(Objects.toString(node.getNamespaceURI(),"")))return node.getLocalName();return INFERRED.getOrDefault(node.getLocalName(),"");}
    private static boolean uml(String namespace){return namespace.contains("omg.org/spec/UML/")||namespace.matches("https?://www\\.eclipse\\.org/uml2/.+/UML");}
    private static boolean xmi(String namespace){return namespace!=null&&(namespace.contains("omg.org/spec/XMI/")||namespace.contains("schema.omg.org/spec/XMI/"));}
    private static String attribute(Element node,String local){for(int i=0;i<node.getAttributes().getLength();i++){var attribute=node.getAttributes().item(i);if(local.equals(attribute.getLocalName())&&xmi(attribute.getNamespaceURI()))return attribute.getNodeValue();}return null;}
    private static boolean insideExtension(Element node){for(Node p=node;p instanceof Element e;p=p.getParentNode())if("Extension".equals(e.getLocalName())&&xmi(e.getNamespaceURI()))return true;return false;}
    private static List<Element> children(Element node){var result=new ArrayList<Element>();for(Node child=node.getFirstChild();child!=null;child=child.getNextSibling())if(child instanceof Element e)result.add(e);return result;}
    private static List<Element> all(Element root){var result=new ArrayList<Element>();var queue=new ArrayDeque<Element>();queue.add(root);while(!queue.isEmpty()){var element=queue.removeFirst();result.add(element);queue.addAll(children(element));}return result;}
    private static String firstText(Document doc,String name){var nodes=doc.getElementsByTagNameNS("*",name);return nodes.getLength()==0?"":nodes.item(0).getTextContent().trim();}
    private static String sha(String text){try{return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
    private static Document parse(String text){try{var factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING,true);factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA,"");return factory.newDocumentBuilder().parse(new InputSource(new StringReader(text)));}catch(Exception e){throw new ExchangeException("不能读取XMI XML："+e.getMessage(),e);}}
}
