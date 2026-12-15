package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import java.util.*;
@Component
final class ProjectMacros {
    static final String KIND="engineering-macro";
    record Step(String action,String key,Object value) {}
    record Macro(String id,String name,ModelQuery.Spec scope,List<Step> steps,Long version) {Macro{version=version==null?0:version;}}
    private final ProjectRecords records;
    ProjectMacros(ProjectRecords records){this.records=records;}
    List<Macro> list(String project){return records.list(project,KIND,Macro.class).stream().sorted(Comparator.comparing(Macro::name)).toList();}
    synchronized Macro save(String project,Macro input,ModelSnapshot model){
        if(input==null||input.steps()==null||input.steps().isEmpty()||input.steps().size()>25)throw new ValidationException("转换须定义1至25个步骤");
        for(var step:input.steps())if(step==null||!Set.of("set","tag").contains(step.action())||step.key()==null||step.key().isBlank()||step.key().length()>100||Set.of("ownerId","xmiId").contains(step.key())||step.key().contains(":"))throw new ValidationException("转换仅支持元属性和标签赋值，不能更改所有权或图形走线");
        String id=ProjectQueries.identifier(input.id());var previous=records.find(project,KIND,id,Macro.class).orElse(null);
        if(previous!=null&&!previous.version().equals(input.version()))throw new ValidationException("转换定义已有更新，请重新读取");
        if(previous==null&&list(project).size()>=100)throw new ValidationException("项目转换最多100项");new ModelQuery(model).select(input.scope());
        var saved=new Macro(id,ProjectQueries.name(input.name()),input.scope(),List.copyOf(input.steps()),previous==null?1:previous.version()+1);records.save(project,KIND,id,saved);return saved;
    }
    void remove(String project,String id){records.delete(project,KIND,ProjectWorkflow.uuid(id));}
    List<Command> operations(String project,String id,long version,ModelSnapshot model){
        var macro=records.find(project,KIND,ProjectWorkflow.uuid(id),Macro.class).orElseThrow(() -> new ValidationException("模型转换不存在"));if(macro.version()!=version)throw new ValidationException("转换定义已有更新，请重新预览");
        var ids=new ModelQuery(model).select(macro.scope());if((long)ids.size()*macro.steps().size()>20000)throw new ValidationException("转换超过20000个修改，请缩小查询范围");
        List<Command> commands=new ArrayList<>();int index=0;
        for(var element:model.elements())if(ids.contains(element.id())){index++;var current=element;
            for(var step:macro.steps()){
                Object value=step.value() instanceof String text?expand(text,current,index):step.value();String key=step.key();
                if(step.action().equals("tag")){var tags=new LinkedHashMap<>(current.taggedValues());if(value==null)tags.remove(key);else tags.put(key,value.toString());value=tags;key="taggedValues";}
                else {var kind=ElementType.fromAny(current.type()).orElseThrow(() -> new ValidationException("未知类型"));var spec=PropertyCatalog.find(kind,key);if(spec==null||!spec.editable())throw new ValidationException("转换属性不支持或只读："+current.name()+" · "+key);value=coerce(value,spec);}
                Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",current.id());payload.put("key",key);if(value==null)payload.put("remove",true);else payload.put("value",value);
                commands.add(RequirementImport.command("UPDATE_PROPERTY",payload));current=current.withProperty(key,value);
            }
        }
        return commands;
    }
    private static String expand(String text,ModelElement e,int index){
        var matcher=java.util.regex.Pattern.compile("\\{\\{([^{}]{1,100})}}").matcher(text);var result=new StringBuffer();
        while(matcher.find()){String key=matcher.group(1);Object value=switch(key){case "name" -> e.name();case "id" -> e.id();case "index" -> index;default -> key.startsWith("tag:")?e.taggedValues().get(key.substring(4)):null;};if(value==null)throw new ValidationException("未知或缺值的转换变量："+key);matcher.appendReplacement(result,java.util.regex.Matcher.quoteReplacement(value.toString()));}matcher.appendTail(result);return result.toString();
    }
    private static Object coerce(Object value,PropertyCatalog.PropertySpec spec){
        if(!(value instanceof String text))return value;
        try{return switch(spec.kind()){
            case BOOLEAN -> text.equalsIgnoreCase("true")?true:text.equalsIgnoreCase("false")?false:value;
            case INTEGER -> Long.parseLong(text);
            case REAL -> Double.parseDouble(text);
            case UNLIMITED_NATURAL -> text.equals("*")?"*":Long.parseLong(text);
            case REFERENCE_LIST,STRING_LIST -> text.startsWith("[")?new com.fasterxml.jackson.databind.ObjectMapper().readValue(text,List.class):Arrays.stream(text.split(",")).map(String::trim).filter(s -> !s.isBlank()).toList();
            default -> value;
        };}catch(Exception ex){throw new ValidationException("转换属性值格式不正确："+spec.label());}
    }
}
