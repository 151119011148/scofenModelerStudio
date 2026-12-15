package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import java.util.*;

@Component
final class ProjectAuthoring {
    static final String OPTIONS="engineering-options", NUMBERING="engineering-numbering", DEFAULT="engineering-default";
    record Options(Boolean gridVisible,Boolean snapToGrid,Integer gridSize,Boolean showGuides,Integer nudge,Integer nudgeFast) {
        Options {gridVisible=Boolean.TRUE.equals(gridVisible);snapToGrid=Boolean.TRUE.equals(snapToGrid);gridSize=gridSize==null?20:gridSize;showGuides=showGuides==null||showGuides;nudge=nudge==null?1:nudge;nudgeFast=nudgeFast==null?10:nudgeFast;}
    }
    record Numbering(String id,String name,ModelQuery.Spec scope,String property,String prefix,Integer start,Integer padding,Boolean automatic) {
        Numbering {start=start==null?1:start;padding=padding==null?3:padding;automatic=Boolean.TRUE.equals(automatic);}
    }
    record Defaults(String id,String name,ModelQuery.Spec scope,Map<String,Object> properties,Map<String,String> tags) {}
    private final ProjectRecords records;
    ProjectAuthoring(ProjectRecords records){this.records=records;}
    Options options(String project){return records.find(project,OPTIONS,"project",Options.class).orElse(new Options(false,false,20,true,1,10));}
    Options save(String project,Options options){if(options.gridSize()<2||options.gridSize()>200||options.nudge()<1||options.nudge()>100||options.nudgeFast()<1||options.nudgeFast()>1000)throw new ValidationException("网格应为2–200，微调步长1–100，快速步长1–1000");records.save(project,OPTIONS,"project",options);return options;}
    List<Numbering> schemes(String project){return records.list(project,NUMBERING,Numbering.class).stream().sorted(Comparator.comparing(Numbering::name)).toList();}
    List<Defaults> defaults(String project){return records.list(project,DEFAULT,Defaults.class).stream().sorted(Comparator.comparing(Defaults::name)).toList();}
    Numbering save(String project,Numbering input,ModelSnapshot model){
        var item=new Numbering(ProjectQueries.identifier(input.id()),ProjectQueries.name(input.name()),input.scope(),input.property(),Objects.toString(input.prefix(),""),input.start(),input.padding(),input.automatic());
        if(item.start()<0||item.start()>999999999||item.padding()<1||item.padding()>12||item.prefix().length()>60||!item.property().matches("(?:id|name|tag:[A-Za-z0-9_.-]{1,60})"))throw new ValidationException("编号支持需求id、名称或tag:业务号；起始值/宽度/前缀无效");
        if(item.property().equals("name")&&item.automatic())throw new ValidationException("自动编号请使用需求id或业务标签，名称保持用户输入");
        if(item.prefix().codePoints().anyMatch(Character::isISOControl))throw new ValidationException("编号前缀须为单行文本");
        var query=new ModelQuery(model);var ids=query.select(item.scope());
        if(item.property().equals("id")&&(item.scope()==null||item.scope().types()==null||item.scope().types().isEmpty()||item.scope().types().stream().anyMatch(type -> ElementType.fromAny(type).orElse(null)!=ElementType.REQUIREMENT)))throw new ValidationException("需求id方案须明确选择Requirement类型");
        if(item.property().equals("id")&&model.elements().stream().filter(e -> ids.contains(e.id())).anyMatch(e -> ElementType.fromAny(e.type()).orElse(null)!=ElementType.REQUIREMENT))throw new ValidationException("id编号方案的范围只能包含需求");
        if(schemes(project).stream().filter(n -> !n.id().equals(item.id())).count()>=100)throw new ValidationException("编号方案最多100项");
        records.save(project,NUMBERING,item.id(),item);return item;
    }
    Defaults save(String project,Defaults input,ModelSnapshot model){
        if(input.properties()==null||input.tags()==null||input.properties().size()>100||input.tags().size()>100)throw new ValidationException("默认值配置无效");
        for(String key:input.properties().keySet())if(Set.of("id","name","ownerId","type","stereotypes","xmiId").contains(key)||key.startsWith("style:")||key.startsWith("route:"))throw new ValidationException("默认值不可改变标识、名称、类型或所有权");
        if(input.tags().entrySet().stream().anyMatch(e -> e.getKey().length()>100||e.getValue().length()>4000))throw new ValidationException("标签默认值过长");
        var item=new Defaults(ProjectQueries.identifier(input.id()),ProjectQueries.name(input.name()),input.scope(),Map.copyOf(input.properties()),Map.copyOf(input.tags()));
        if(!item.properties().isEmpty()&&(item.scope()==null||item.scope().types()==null||item.scope().types().isEmpty()))throw new ValidationException("属性默认值须明确选择适用元素类型");
        for(String code:item.scope()==null||item.scope().types()==null?List.<String>of():item.scope().types()){
            var kind=ElementType.fromAny(code).orElseThrow(() -> new ValidationException("默认值范围包含未知类型"));
            var candidate=ModelElement.of("default-validation-"+UUID.randomUUID(),kind.umlName(),"Default",null);
            var staged=new InMemoryModelRepository();var entries=new ArrayList<>(model.elements());entries.add(candidate);staged.load(new ModelSnapshot(model.revision(),entries,model.relationships(),model.diagrams(),model.notations()));
            for(var entry:item.properties().entrySet())new ValidationEngine().validate(Command.of("UPDATE_PROPERTY",model.revision(),"default",Map.of("id",candidate.id(),"key",entry.getKey(),"value",entry.getValue())),staged);
        }
        new ModelQuery(model).select(item.scope());if(defaults(project).stream().filter(n -> !n.id().equals(item.id())).count()>=100)throw new ValidationException("默认值策略最多100项");
        records.save(project,DEFAULT,item.id(),item);return item;
    }
    void remove(String project,String kind,String id){if(!Set.of(NUMBERING,DEFAULT).contains(kind))throw new ValidationException("未知配置");records.delete(project,kind,ProjectWorkflow.uuid(id));}
    /** Called under the project's command monitor: generation and the commit share one revision lock. */
    Command prepare(String project,ModelSnapshot model,Command command){
        if(!Set.of("CREATE_ELEMENT","CREATE_ELEMENTS").contains(command.type()))return command;
        var schemes=schemes(project).stream().filter(Numbering::automatic).toList();var defaults=defaults(project);
        if(schemes.isEmpty()&&defaults.isEmpty())return command;
        List<Map<String,Object>> rows=command.type().equals("CREATE_ELEMENT")?List.of(command.payload()):command.mapList("elements");
        var elements=new ArrayList<>(model.elements());var output=new ArrayList<Map<String,Object>>();
        for(var row:rows){
            var values=new LinkedHashMap<>(row);var properties=objectMap(row.get("properties"));var tags=stringMap(row.get("taggedValues"));
            var candidate=new ModelElement(Objects.toString(row.get("id"),""),Objects.toString(row.get("type"),""),Objects.toString(row.get("name"),""),List.of(),Objects.toString(row.get("ownerId"),""),Objects.toString(row.get("documentation"),""),tags,null,properties);
            for(var policy:defaults)if(matches(model,elements,candidate,policy.scope())){policy.properties().forEach(properties::putIfAbsent);policy.tags().forEach(tags::putIfAbsent);}
            Object documentation=properties.remove("documentation");if(documentation!=null&&Objects.toString(values.get("documentation"),"").isBlank())values.put("documentation",documentation);
            candidate=new ModelElement(candidate.id(),candidate.type(),candidate.name(),List.of(),candidate.ownerId(),Objects.toString(values.get("documentation"),""),tags,null,properties);
            for(var scheme:schemes)if(matches(model,elements,candidate,scheme.scope())){
                if(scheme.property().equals("id")&&ElementType.fromAny(candidate.type()).orElse(null)!=ElementType.REQUIREMENT)throw new ValidationException("自动id编号仅适用于需求");
                String existing=value(candidate,scheme.property());
                var scope=new ModelQuery(new ModelSnapshot(model.revision(),elements,model.relationships(),model.diagrams(),model.notations())).select(scheme.scope());
                var used=new HashSet<String>();elements.stream().filter(e -> scope.contains(e.id())).forEach(e -> used.add(value(e,scheme.property())));
                if(!existing.isBlank()){if(used.contains(existing))throw new ValidationException("业务编号重复："+existing);continue;}
                String generated=next(scheme,used,scheme.start());if(scheme.property().startsWith("tag:"))tags.put(scheme.property().substring(4),generated);else properties.put(scheme.property(),generated);
                candidate=new ModelElement(candidate.id(),candidate.type(),candidate.name(),List.of(),candidate.ownerId(),"",tags,null,properties);
            }
            values.put("properties",properties);values.put("taggedValues",tags);output.add(values);elements.add(candidate);
        }
        var payload=new LinkedHashMap<>(command.payload());if(command.type().equals("CREATE_ELEMENT"))payload= new LinkedHashMap<>(output.get(0));else payload.put("elements",output);
        return Command.of(command.type(),command.baseRevision(),command.clientCmdId(),payload);
    }
    List<Command> renumber(String project,String schemeId,ModelSnapshot model,boolean overwrite){
        var scheme=schemes(project).stream().filter(n -> n.id().equals(schemeId)).findFirst().orElseThrow(() -> new ValidationException("编号方案不存在"));
        var ids=new ModelQuery(model).select(scheme.scope());var selected=model.elements().stream().filter(e -> ids.contains(e.id())).sorted(Comparator.comparing(ModelElement::id)).toList();
        Set<String> used=new HashSet<>();if(!overwrite)selected.stream().map(e -> value(e,scheme.property())).filter(s -> !s.isBlank()).forEach(used::add);
        List<Command> result=new ArrayList<>();int counter=scheme.start();
        for(var e:selected){if(!overwrite&&!value(e,scheme.property()).isBlank())continue;String value=next(scheme,used,counter);used.add(value);counter=Integer.parseInt(value.substring(scheme.prefix().length()))+1;
            Map<String,Object> payload=new LinkedHashMap<>();payload.put("id",e.id());if(scheme.property().startsWith("tag:")){var tags=new LinkedHashMap<>(e.taggedValues());tags.put(scheme.property().substring(4),value);payload.put("key","taggedValues");payload.put("value",tags);}else{payload.put("key",scheme.property());payload.put("value",value);}result.add(RequirementImport.command("UPDATE_PROPERTY",payload));}
        return result;
    }
    private static boolean matches(ModelSnapshot model,List<ModelElement> elements,ModelElement candidate,ModelQuery.Spec scope){var all=new ArrayList<>(elements);all.removeIf(e -> e.id().equals(candidate.id()));all.add(candidate);return new ModelQuery(new ModelSnapshot(model.revision(),all,model.relationships(),model.diagrams(),model.notations())).select(scope).contains(candidate.id());}
    private static String value(ModelElement e,String key){return Objects.toString(key.startsWith("tag:")?e.taggedValues().get(key.substring(4)):e.property(key),"");}
    private static String next(Numbering scheme,Set<String> used,int start){int next=start;for(String value:used)if(value.startsWith(scheme.prefix()))try{next=Math.max(next,Integer.parseInt(value.substring(scheme.prefix().length()))+1);}catch(NumberFormatException ignored){}for(;next<=999999999;next++){String value=scheme.prefix()+String.format(Locale.ROOT,"%0"+scheme.padding()+"d",next);if(!used.contains(value))return value;}throw new ValidationException("编号空间已用尽");}
    private static LinkedHashMap<String,Object> objectMap(Object raw){var result=new LinkedHashMap<String,Object>();if(raw instanceof Map<?,?> map)map.forEach((k,v) -> result.put(k.toString(),v));return result;}
    private static LinkedHashMap<String,String> stringMap(Object raw){var result=new LinkedHashMap<String,String>();if(raw instanceof Map<?,?> map)map.forEach((k,v) -> result.put(k.toString(),Objects.toString(v,"")));return result;}
}
