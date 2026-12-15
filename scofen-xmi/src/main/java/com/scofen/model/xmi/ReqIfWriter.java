package com.scofen.model.xmi;

import org.w3c.dom.*;
import java.time.Instant;
import java.util.*;
import static com.scofen.model.xmi.ReqIfDocument.*;

/** Writes the supported ReqIF contract; IDs and typed values remain stable across exchanges. */
public final class ReqIfWriter {
    private final Document doc=ExchangeXml.create();private final Map<String,Attribute> attributes;private final Map<String,Datatype> dataTypes;private final String now=Instant.now().toString();
    private ReqIfWriter(ReqIfDocument input){attributes=input.attributes();dataTypes=input.dataTypesById();}
    public static String write(ReqIfDocument input){return new ReqIfWriter(input).document(input);}
    private String document(ReqIfDocument input){
        var root=doc.createElementNS(ReqIfCodec.NS,"REQ-IF");root.setAttribute("xmlns:xhtml",ReqIfCodec.XHTML);doc.appendChild(root);var header=node(node(root,"THE-HEADER"),"REQ-IF-HEADER");header.setAttribute("IDENTIFIER","_scofen_header_"+UUID.randomUUID());
        text(header,"CREATION-TIME",now);text(header,"REQ-IF-TOOL-ID","Scofen Modeler Studio");text(header,"REQ-IF-VERSION","1.0");text(header,"SOURCE-TOOL-ID","Scofen");text(header,"TITLE",input.title());
        var content=node(node(root,"CORE-CONTENT"),"REQ-IF-CONTENT");var data=node(content,"DATATYPES");
        for(var datatype:input.datatypes()){
            var entry=identified(data,"DATATYPE-DEFINITION-"+datatype.kind(),datatype.id(),datatype.name(),now);attr(entry,"MIN",datatype.minimum());attr(entry,"MAX",datatype.maximum());if(datatype.maxLength()!=null)entry.setAttribute("MAX-LENGTH",datatype.maxLength().toString());if(datatype.accuracy()!=null)entry.setAttribute("ACCURACY",datatype.accuracy().toString());
            if(datatype.kind().equals("ENUMERATION")){var values=node(entry,"SPECIFIED-VALUES");for(var value:datatype.values()){var option=identified(values,"ENUM-VALUE",value.id(),value.name(),now);var embedded=node(node(option,"PROPERTIES"),"EMBEDDED-VALUE");embedded.setAttribute("KEY",value.key().isBlank()?"0":value.key());embedded.setAttribute("OTHER-CONTENT",value.other());}}
        }
        var types=node(content,"SPEC-TYPES");for(var type:input.types()){
            var entry=identified(types,type.kind(),type.id(),type.name(),now);if(!type.attributes().isEmpty()){var definitions=node(entry,"SPEC-ATTRIBUTES");for(var definition:type.attributes()){
                var attribute=identified(definitions,"ATTRIBUTE-DEFINITION-"+definition.kind(),definition.id(),definition.name(),now);if(definition.kind().equals("ENUMERATION"))attribute.setAttribute("MULTI-VALUED",Boolean.toString(definition.multiple()));
                if(definition.defaultValue()!=null)value(node(attribute,"DEFAULT-VALUE"),definition,definition.defaultValue(),true);ref(attribute,"TYPE","DATATYPE-DEFINITION-"+definition.kind()+"-REF",definition.datatype());
            }}
        }
        var objects=node(content,"SPEC-OBJECTS");for(var object:input.objects()){var entry=identified(objects,"SPEC-OBJECT",object.id(),object.name(),object.changed());values(entry,object.values());ref(entry,"TYPE","SPEC-OBJECT-TYPE-REF",object.type());}
        if(!input.relations().isEmpty()){var relations=node(content,"SPEC-RELATIONS");for(var relation:input.relations()){var entry=identified(relations,"SPEC-RELATION",relation.id(),relation.name(),relation.changed());values(entry,relation.values());ref(entry,"TYPE","SPEC-RELATION-TYPE-REF",relation.type());ref(entry,"SOURCE","SPEC-OBJECT-REF",relation.source());ref(entry,"TARGET","SPEC-OBJECT-REF",relation.target());}}
        var specifications=node(content,"SPECIFICATIONS");for(var specification:input.specifications()){var entry=identified(specifications,"SPECIFICATION",specification.id(),specification.name(),specification.changed());values(entry,specification.values());ref(entry,"TYPE","SPECIFICATION-TYPE-REF",specification.type());hierarchies(entry,specification.children());}
        return ExchangeXml.serialize(doc);
    }
    private void hierarchies(Element parent,List<Hierarchy> rows){if(rows.isEmpty())return;var children=node(parent,"CHILDREN");for(var row:rows){var entry=identified(children,"SPEC-HIERARCHY",row.id(),"",now);if(row.tableInternal())entry.setAttribute("IS-TABLE-INTERNAL","true");hierarchies(entry,row.children());ref(entry,"OBJECT","SPEC-OBJECT-REF",row.object());}}
    private void values(Element parent,Map<String,Object> values){if(values.isEmpty())return;var list=node(parent,"VALUES");values.forEach((id,value) -> {var attribute=attributes.get(id);if(attribute==null)throw new ExchangeException("输出属性定义缺失："+id);value(list,attribute,value,true);});}
    private void value(Element parent,Attribute attribute,Object value,boolean withDefinition){
        ReqIfCodec.validate(attribute,dataTypes.get(attribute.datatype()),value);if(value==null)return;var entry=node(parent,"ATTRIBUTE-VALUE-"+attribute.kind());
        if(withDefinition)ref(entry,"DEFINITION","ATTRIBUTE-DEFINITION-"+attribute.kind()+"-REF",attribute.id());
        if(attribute.kind().equals("XHTML")){String safe=ReqIfCodec.safeXhtml(value.toString(),new ArrayList<>());node(entry,"THE-VALUE").appendChild(doc.importNode(ExchangeXml.parse(safe).getDocumentElement(),true));}
        else if(attribute.kind().equals("ENUMERATION")){var options=node(entry,"VALUES");for(Object option:(List<?>)value)text(options,"ENUM-VALUE-REF",option.toString());}
        else entry.setAttribute("THE-VALUE",value.toString());
    }
    private void ref(Element parent,String name,String kind,String value){text(node(parent,name),kind,value);}
    private Element identified(Element parent,String name,String id,String label,String changed){var entry=node(parent,name);entry.setAttribute("IDENTIFIER",id);entry.setAttribute("LAST-CHANGE",changed==null||changed.isBlank()?now:changed);attr(entry,"LONG-NAME",label);return entry;}
    private Element node(Element parent,String name){var entry=doc.createElementNS(ReqIfCodec.NS,name);parent.appendChild(entry);return entry;}
    private void text(Element parent,String name,String text){node(parent,name).setTextContent(Objects.toString(text,""));}
    private static void attr(Element e,String key,String value){if(value!=null&&!value.isBlank())e.setAttribute(key,value);}
}
