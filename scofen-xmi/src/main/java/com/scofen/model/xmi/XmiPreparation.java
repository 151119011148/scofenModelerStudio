package com.scofen.model.xmi;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import java.util.*;

/** Explicit, reviewable conversion to the editable subset. Never used by strict import implicitly. */
public final class XmiPreparation {
    private XmiPreparation() {}
    public static StandardXmiReader.Result editable(StandardXmiReader.Result input) {
        var ledger=new ArrayList<>(input.audit().items());
        var elements=new ArrayList<ModelElement>();
        var names=new HashMap<String,Set<String>>();
        for(var element:input.snapshot().elements()) {
            String original=Objects.toString(element.name(),"");
            String display=original.replaceAll("[\\p{Cntrl}]"," ").trim();
            if(display.isBlank())display="未命名 "+element.type();
            if(display.length()>105)display=display.substring(0,105);
            var used=names.computeIfAbsent(Objects.toString(element.ownerId(),""),k -> new HashSet<>());
            String base=display;int suffix=2;
            while(!used.add(java.text.Normalizer.normalize(display,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT)))display=base+" ("+suffix+++")";
            if(!display.equals(original)) {
                var tags=new LinkedHashMap<>(element.taggedValues());tags.put("xmi:originalName",original);
                element=element.withName(display).withTaggedValues(tags);
                ledger.add(item(element,"display-name","原名称/匿名状态保留在 xmi:originalName；编辑名称转换为："+display));
            }
            elements.add(element);
        }
        ModelSnapshot model=new ModelSnapshot(0,elements,input.snapshot().relationships(),input.snapshot().diagrams(),input.snapshot().notations());
        // These features depend on contexts not represented by the editable subset. Every omitted
        // value remains in provenance and the source archive; unrelated errors remain blocking.
        for(int pass=0;pass<3;pass++) {
            var changes=new LinkedHashMap<String,Set<String>>();
            for(var issue:new ValidationEngine().validateFull(model)) {
                String property=switch(issue.code()) {
                    case "REDEFINITION_CONTEXT","REDEFINITION_MULTIPLICITY","REDEFINITION_TYPE" -> "redefinedProperty";
                    case "BEHAVIOR_CONTEXT" -> "specification";
                    default -> "";
                };
                if(!property.isEmpty())changes.computeIfAbsent(issue.targetId(),k -> new LinkedHashSet<>()).addAll(property.equals("redefinedProperty")?List.of("redefinedProperty","subsettedProperty","redefinedOperation","redefinedConnector"):List.of(property));
            }
            if(changes.isEmpty())break;
            var next=new ArrayList<ModelElement>();
            for(var element:model.elements()) {
                for(String property:changes.getOrDefault(element.id(),Set.of())) {
                    Object value=element.property(property);if(value==null)continue;
                    var tags=new LinkedHashMap<>(element.taggedValues());tags.put("xmi:unconverted:"+property,SnapshotCodec.toJsonObject(value));
                    ledger.add(item(element,property,"当前可编辑语义不接受此上下文；原值保留，未建立该引用："+value));
                    element=element.withProperty(property,null).withTaggedValues(tags);
                }
                next.add(element);
            }
            model=new ModelSnapshot(0,next,model.relationships(),model.diagrams(),model.notations());
        }
        return new StandardXmiReader.Result(model,new ExchangeAudit(input.audit().format(),input.audit().sources(),ledger,model.elements().size(),model.relationships().size(),model.diagrams().size()));
    }
    private static ExchangeAudit.Item item(ModelElement e,String feature,String detail){return new ExchangeAudit.Item("degraded",e.taggedValues().getOrDefault("xmi:sourceFile",""),e.id(),feature,detail);}
}
