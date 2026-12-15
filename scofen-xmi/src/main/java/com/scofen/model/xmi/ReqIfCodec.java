package com.scofen.model.xmi;

import org.w3c.dom.*;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import static com.scofen.model.xmi.ExchangeXml.*;
import static com.scofen.model.xmi.ReqIfDocument.*;

/** Bounded ReqIF/ReqIFz reader. No dependency URL, attachment, stylesheet or script is executed. */
public final class ReqIfCodec {
    public static final String NS="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd",XHTML="http://www.w3.org/1999/xhtml";
    public record Attachment(String name,String mediaType,String sha256,String content) {}
    public record Bundle(ReqIfDocument document,List<Attachment> attachments,String original,String sourceName) {}
    private static final Set<String> KINDS=Set.of("BOOLEAN","DATE","ENUMERATION","INTEGER","REAL","STRING","XHTML");
    public static Bundle read(String name,byte[] bytes){
        if(bytes==null||bytes.length==0||bytes.length>32_000_000)throw new ExchangeException("ReqIF交换包须为1至32MB");
        String xmlName=name;byte[] xml=bytes;var attachments=new ArrayList<Attachment>();
        if(name.toLowerCase(Locale.ROOT).endsWith(".reqifz")){
            xml=null;long total=0;var paths=new HashSet<String>();int count=0;
            try(var zip=new ZipInputStream(new ByteArrayInputStream(bytes),StandardCharsets.UTF_8)){
                for(ZipEntry entry;(entry=zip.getNextEntry())!=null;){if(++count>200)throw new ExchangeException("ReqIFz最多200个文件");String path=safePath(entry.getName());if(!paths.add(path))throw new ExchangeException("压缩包内路径重复："+path);if(entry.isDirectory())continue;
                    byte[] content=zip.readNBytes(16_000_001);total+=content.length;if(content.length>16_000_000||total>32_000_000)throw new ExchangeException("解压后超过单文件16MB/总量32MB");
                    if(path.toLowerCase(Locale.ROOT).endsWith(".reqif")){if(xml!=null)throw new ExchangeException("首版交换包只允许一个主ReqIF文件");xml=content;xmlName=path;}
                    else attachments.add(new Attachment(path,media(path,content),sha(content),Base64.getEncoder().encodeToString(content)));
                }
            }catch(IOException e){throw new ExchangeException("不能读取ReqIFz",e);}if(xml==null)throw new ExchangeException("压缩包内没有ReqIF文件");
        }
        if(xml.length>16_000_000)throw new ExchangeException("ReqIF XML超过16MB");String source=new String(xml,StandardCharsets.UTF_8).replaceFirst("^\\uFEFF","");var document=readXml(source);var ledger=new ArrayList<>(document.audit());
        Set<String> paths=new HashSet<>();attachments.forEach(a -> paths.add(a.name()));String folder=xmlName.contains("/")?xmlName.substring(0,xmlName.lastIndexOf('/')+1):"";
        var definitions=document.attributes();for(var object:document.objects())for(var row:object.values().entrySet())if(definitions.get(row.getKey()).kind().equals("XHTML")&&row.getValue() instanceof String text){
            var dom=parse("<wrapper>"+text+"</wrapper>");for(var node:descendants(dom.getDocumentElement(),"object")){String data=node.getAttribute("data");if(!data.isBlank()&&!paths.contains(folder+data))ledger.add(new ExchangeAudit.Item("degraded",xmlName,object.id(),"attachment","附件未提供："+data));}
        }
        document=new ReqIfDocument(document.title(),document.created(),document.tool(),document.datatypes(),document.types(),document.objects(),document.relations(),document.specifications(),ledger);
        return new Bundle(document,List.copyOf(attachments),source,xmlName);
    }
    public static ReqIfDocument readXml(String xml){
        if(xml.getBytes(StandardCharsets.UTF_8).length>16_000_000)throw new ExchangeException("ReqIF XML超过16MB");var root=parse(xml).getDocumentElement();if(!"REQ-IF".equals(root.getLocalName())||!NS.equals(root.getNamespaceURI()))throw new ExchangeException("无效的ReqIF命名空间/根节点");
        var ledger=new ArrayList<ExchangeAudit.Item>();var ids=new HashSet<String>();for(var node:descendants(root,"*"))if(node.hasAttribute("IDENTIFIER")){String id=node.getAttribute("IDENTIFIER");if(!id.matches("[\\p{L}_][\\p{L}\\p{N}_.-]{0,199}")||!ids.add(id))throw new ExchangeException("ReqIF标识无效或重复："+id);}
        var content=child(child(root,"CORE-CONTENT"),"REQ-IF-CONTENT");if(content==null)throw new ExchangeException("缺少ReqIF内容");
        var data=new ArrayList<Datatype>();for(var node:children(child(content,"DATATYPES"))){String kind=suffix(node,"DATATYPE-DEFINITION-");var values=new ArrayList<EnumValue>();for(var value:children(child(node,"SPECIFIED-VALUES"))){var embedded=child(child(value,"PROPERTIES"),"EMBEDDED-VALUE");values.add(new EnumValue(id(value),value.getAttribute("LONG-NAME"),embedded==null?"0":embedded.getAttribute("KEY"),embedded==null?"":embedded.getAttribute("OTHER-CONTENT")));}data.add(new Datatype(id(node),kind,node.getAttribute("LONG-NAME"),node.getAttribute("MIN"),node.getAttribute("MAX"),integer(node,"MAX-LENGTH"),integer(node,"ACCURACY"),values));}
        Map<String,Datatype> datatypes=new LinkedHashMap<>();data.forEach(d -> datatypes.put(d.id(),d));
        var types=new ArrayList<SpecType>();for(var node:children(child(content,"SPEC-TYPES"))){String kind=node.getLocalName();if(!Set.of("SPEC-OBJECT-TYPE","SPEC-RELATION-TYPE","SPECIFICATION-TYPE").contains(kind)){ledger.add(note("unsupported",id(node),kind,"类型不属于首版映射，保留在原件"));continue;}var attrs=new ArrayList<Attribute>();for(var attr:children(child(node,"SPEC-ATTRIBUTES"))){String valueKind=suffix(attr,"ATTRIBUTE-DEFINITION-");String datatype=reference(attr,"TYPE");if(!datatypes.containsKey(datatype)||!datatypes.get(datatype).kind().equals(valueKind))throw new ExchangeException("属性定义的数据类型缺失或类型不一致："+id(attr));Object defaultValue=null;var defaults=children(child(attr,"DEFAULT-VALUE"));if(!defaults.isEmpty())defaultValue=readValue(defaults.get(0),valueKind,datatypes.get(datatype),ledger);attrs.add(new Attribute(id(attr),attr.getAttribute("LONG-NAME"),valueKind,datatype,Boolean.parseBoolean(attr.getAttribute("MULTI-VALUED")),defaultValue));}types.add(new SpecType(id(node),kind,node.getAttribute("LONG-NAME"),attrs));}
        Map<String,SpecType> typeMap=new LinkedHashMap<>();types.forEach(t -> typeMap.put(t.id(),t));
        var objects=new ArrayList<Item>();for(var node:children(child(content,"SPEC-OBJECTS"))){String type=reference(node,"TYPE");objects.add(new Item(id(node),type,node.getAttribute("LONG-NAME"),node.getAttribute("LAST-CHANGE"),readValues(node,typeMap.get(type),"SPEC-OBJECT-TYPE",datatypes,ledger)));}
        if(objects.size()>5000)throw new ExchangeException("单次交换最多5000条需求");var objectIds=new HashSet<String>();objects.forEach(o -> objectIds.add(o.id()));
        var relations=new ArrayList<Link>();for(var node:children(child(content,"SPEC-RELATIONS"))){String source=reference(node,"SOURCE"),target=reference(node,"TARGET"),type=reference(node,"TYPE");if(!objectIds.contains(source)||!objectIds.contains(target))throw new ExchangeException("ReqIF关系端点缺失："+id(node));relations.add(new Link(id(node),type,node.getAttribute("LONG-NAME"),source,target,node.getAttribute("LAST-CHANGE"),readValues(node,typeMap.get(type),"SPEC-RELATION-TYPE",datatypes,ledger)));}
        if(relations.size()>10000||types.size()>1000)throw new ExchangeException("关系或类型数量超过10000/1000");
        var specs=new ArrayList<Specification>();for(var node:children(child(content,"SPECIFICATIONS"))){String type=reference(node,"TYPE");specs.add(new Specification(id(node),type,node.getAttribute("LONG-NAME"),node.getAttribute("LAST-CHANGE"),readValues(node,typeMap.get(type),"SPECIFICATION-TYPE",datatypes,ledger),hierarchies(node,objectIds,0)));}
        if(child(content,"SPEC-RELATION-GROUPS")!=null)ledger.add(note("unsupported","","relation-groups","关系分组保留在原件；关系本体仍导入"));if(child(root,"TOOL-EXTENSIONS")!=null)ledger.add(note("unsupported","","tool-extensions","厂商扩展保留在原件"));
        var header=child(child(root,"THE-HEADER"),"REQ-IF-HEADER");ledger.add(note("preserved","","ReqIF","七类属性、定义、关系和需求视图已解析"));return new ReqIfDocument(text(child(header,"TITLE")),text(child(header,"CREATION-TIME")),text(child(header,"SOURCE-TOOL-ID")),data,types,objects,relations,specs,ledger);
    }
    private static List<Hierarchy> hierarchies(Element parent,Set<String> objects,int depth){if(depth>64)throw new ExchangeException("ReqIF层级超过64层");var rows=new ArrayList<Hierarchy>();for(var node:children(child(parent,"CHILDREN"))){String object=reference(node,"OBJECT");if(!objects.contains(object))throw new ExchangeException("层级引用缺失对象："+object);rows.add(new Hierarchy(id(node),object,Boolean.parseBoolean(node.getAttribute("IS-TABLE-INTERNAL")),hierarchies(node,objects,depth+1)));}return rows;}
    private static Map<String,Object> readValues(Element node,SpecType type,String expected,Map<String,Datatype> datatypes,List<ExchangeAudit.Item> ledger){
        if(type==null||!type.kind().equals(expected))throw new ExchangeException("对象的类型缺失或不兼容："+id(node));var definitions=new LinkedHashMap<String,Attribute>();type.attributes().forEach(a -> definitions.put(a.id(),a));var result=new LinkedHashMap<String,Object>();
        for(var value:children(child(node,"VALUES"))){String definition=reference(value,"DEFINITION");var attribute=definitions.get(definition);if(attribute==null||!value.getLocalName().equals("ATTRIBUTE-VALUE-"+attribute.kind()))throw new ExchangeException("属性值的定义或类型不匹配："+definition);if(result.containsKey(definition))throw new ExchangeException("属性值重复："+definition);Object parsed=readValue(value,attribute.kind(),datatypes.get(attribute.datatype()),ledger);validate(attribute,datatypes.get(attribute.datatype()),parsed);result.put(definition,parsed);}return Map.copyOf(result);
    }
    private static Object readValue(Element node,String kind,Datatype datatype,List<ExchangeAudit.Item> ledger){
        String raw=node.getAttribute("THE-VALUE");try{return switch(kind){
            case "BOOLEAN" -> {if(!Set.of("true","false","0","1").contains(raw))throw new IllegalArgumentException();yield raw.equals("true")||raw.equals("1");}
            case "INTEGER" -> Long.parseLong(raw);case "REAL" -> {double value=Double.parseDouble(raw);if(!Double.isFinite(value))throw new IllegalArgumentException();yield value;}
            case "ENUMERATION" -> children(child(node,"VALUES")).stream().map(ExchangeXml::text).toList();
            case "DATE" -> {try{OffsetDateTime.parse(raw);}catch(Exception e){LocalDateTime.parse(raw);}yield raw;}
            case "XHTML" -> {var values=children(child(node,"THE-VALUE"));yield safeXhtml(values.isEmpty()?"<div xmlns=\""+XHTML+"\"/>":serialize(values.get(0)),ledger);}
            default -> raw;
        };}catch(RuntimeException e){throw new ExchangeException("ReqIF "+kind+" 属性值无效："+raw.substring(0,Math.min(raw.length(),80)),e);}
    }
    public static void validate(Attribute attribute,Datatype datatype,Object value){
        if(value==null)return;if(datatype==null)throw new ExchangeException("缺少数据类型");boolean valid=switch(attribute.kind()){
            case "BOOLEAN" -> value instanceof Boolean;case "INTEGER" -> value instanceof Number n&&Double.isFinite(n.doubleValue())&&new BigDecimal(n.toString()).stripTrailingZeros().scale()<=0;
            case "REAL" -> value instanceof Number n&&Double.isFinite(n.doubleValue());case "ENUMERATION" -> value instanceof List<?> list&&(attribute.multiple()||list.size()<=1)&&list.stream().allMatch(v -> datatype.values().stream().anyMatch(e -> e.id().equals(v)));
            default -> value instanceof String;
        };if(!valid)throw new ExchangeException("属性值不符合 "+attribute.name()+" 的 "+attribute.kind()+" 类型/枚举范围");
        if(value instanceof Number n){var number=new BigDecimal(n.toString());if(!datatype.minimum().isBlank()&&number.compareTo(new BigDecimal(datatype.minimum()))<0||!datatype.maximum().isBlank()&&number.compareTo(new BigDecimal(datatype.maximum()))>0)throw new ExchangeException("属性超出数值范围："+attribute.name());}
        if(value instanceof String text){if(text.length()>200000||datatype.maxLength()!=null&&text.length()>datatype.maxLength())throw new ExchangeException("属性文本超过长度限制："+attribute.name());if(attribute.kind().equals("DATE")){try{OffsetDateTime.parse(text);}catch(Exception e){try{LocalDateTime.parse(text);}catch(Exception failure){throw new ExchangeException("日期格式无效："+attribute.name());}}}}
    }
    public static String safeXhtml(String source,List<ExchangeAudit.Item> ledger){var doc=parse(source);var root=doc.getDocumentElement();sanitize(root,ledger);if(!XHTML.equals(root.getNamespaceURI())||!Set.of("div","p").contains(root.getLocalName()))throw new ExchangeException("富文本根须为XHTML div或p");return serialize(root);}
    private static void sanitize(Element node,List<ExchangeAudit.Item> ledger){
        var attributes=node.getAttributes();for(int i=attributes.getLength()-1;i>=0;i--){var attr=attributes.item(i);String name=Objects.toString(attr.getLocalName(),attr.getNodeName());boolean safe=Set.of("id","class","title","colspan","rowspan","width","height","type","alt","data","href","name","headers","scope").contains(name)||"http://www.w3.org/2000/xmlns/".equals(attr.getNamespaceURI());if(Set.of("data","href").contains(name)){try{safePath(attr.getNodeValue());}catch(RuntimeException e){safe=false;}}if(!safe){node.removeAttributeNode((Attr)attr);ledger.add(note("degraded","","xhtml-attribute","移除不安全/不支持属性："+name));}}
        for(var child:children(node)){
            if(!XHTML.equals(child.getNamespaceURI())||!Set.of("div","p","span","b","strong","i","em","u","s","strike","br","sub","sup","pre","code","blockquote","ul","ol","li","table","thead","tbody","tfoot","tr","td","th","caption","colgroup","col","a","object","h1","h2","h3","h4","h5","h6").contains(child.getLocalName())){node.removeChild(child);ledger.add(note("degraded","","xhtml-element","移除不安全/不支持的富文本节点："+child.getTagName()));}else sanitize(child,ledger);
        }
    }
    public static byte[] zip(String name,String xml,List<Attachment> attachments){try{var bytes=new ByteArrayOutputStream();try(var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)){Set<String> names=new HashSet<>();put(zip,safePath(name),xml.getBytes(StandardCharsets.UTF_8),names);for(var attachment:attachments)put(zip,safePath(attachment.name()),Base64.getDecoder().decode(attachment.content()),names);}return bytes.toByteArray();}catch(IOException e){throw new ExchangeException("不能生成ReqIFz",e);}}
    private static void put(ZipOutputStream zip,String name,byte[] bytes,Set<String> names)throws IOException{if(!names.add(name))throw new ExchangeException("压缩包路径重复："+name);var entry=new ZipEntry(name);entry.setTime(0);zip.putNextEntry(entry);zip.write(bytes);zip.closeEntry();}
    public static String safePath(String path){if(path==null||path.isBlank()||path.length()>240||path.startsWith("/")||path.contains("\\")||path.contains(":")||path.contains("%")||Arrays.asList(path.split("/",-1)).contains("..")||path.chars().anyMatch(c -> c<32))throw new ExchangeException("不安全的附件路径："+path);return path;}
    private static String media(String path,byte[] bytes){if(bytes.length>8&&Arrays.equals(Arrays.copyOf(bytes,8),new byte[]{(byte)137,80,78,71,13,10,26,10}))return "image/png";if(bytes.length>3&&(bytes[0]&255)==255&&(bytes[1]&255)==216&&(bytes[2]&255)==255)return "image/jpeg";if(path.toLowerCase(Locale.ROOT).endsWith(".pdf"))return "application/pdf";return "application/octet-stream";}
    public static String sha(byte[] bytes){try{return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));}catch(Exception e){throw new IllegalStateException(e);}}
    private static String suffix(Element e,String prefix){String value=e.getLocalName();if(!value.startsWith(prefix)||!KINDS.contains(value.substring(prefix.length())))throw new ExchangeException("不支持的ReqIF类型："+value);return value.substring(prefix.length());}
    private static Integer integer(Element e,String key){return e.hasAttribute(key)?Integer.valueOf(e.getAttribute(key)):null;}
    private static String id(Element e){if(!e.hasAttribute("IDENTIFIER")||e.getAttribute("IDENTIFIER").isBlank())throw new ExchangeException("ReqIF对象缺少标识");return e.getAttribute("IDENTIFIER");}
    private static ExchangeAudit.Item note(String status,String id,String feature,String detail){return new ExchangeAudit.Item(status,"ReqIF",id,feature,detail);}
}
