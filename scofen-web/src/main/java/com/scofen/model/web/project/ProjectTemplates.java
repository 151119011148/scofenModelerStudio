package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.*;
@Component
final class ProjectTemplates {
    static final String KIND="engineering-template";
    record Template(String id,String name,int version,String sourceProject,long sourceRevision,String at,ModelSnapshot snapshot,Map<String,Object> configuration) {}
    record Info(String id,String name,int version,String sourceProject,long sourceRevision,String at,int elements,int diagrams) {}
    private final ProjectRecords records;
    ProjectTemplates(ProjectRecords records){this.records=records;}
    List<Info> list(String project){return records.list(project,KIND,Template.class).stream().map(t -> new Info(t.id(),t.name(),t.version(),t.sourceProject(),t.sourceRevision(),t.at(),t.snapshot().elements().size(),t.snapshot().diagrams().size())).sorted(Comparator.comparing(Info::name).thenComparing(Info::version).reversed()).toList();}
    Template get(String project,String id){return records.find(project,KIND,ProjectWorkflow.uuid(id),Template.class).orElseThrow(() -> new ValidationException("模板版本不存在"));}
    synchronized Info save(String project,String name,ModelSnapshot snapshot){
        String title=ProjectQueries.name(name);var issues=new ValidationEngine().validateFull(snapshot).stream().filter(i -> ValidationIssue.ERROR.equals(i.severity())).toList();
        if(!issues.isEmpty())throw new ValidationException("请先修复模型错误再保存模板："+issues.get(0).message());
        var previous=list(project);if(previous.size()>=100)throw new ValidationException("每个项目最多保存100个模板版本");
        int version=previous.stream().filter(t -> t.name().equals(title)).mapToInt(Info::version).max().orElse(0)+1;
        var template=new Template(UUID.randomUUID().toString(),title,version,project,snapshot.revision(),Instant.now().toString(),snapshot,ProjectConfigurationSnapshot.capture(records,project));
        records.save(project,KIND,template.id(),template);return new Info(template.id(),title,version,project,snapshot.revision(),template.at(),snapshot.elements().size(),snapshot.diagrams().size());
    }
    void copyConfiguration(String target,Template template){
        for(String kind:ProjectConfigurationSnapshot.KINDS){Object raw=template.configuration().get(kind);if(!(raw instanceof List<?> list))continue;
            for(Object item:list)if(item instanceof Map<?,?> values){String id=kind.equals(ProjectAuthoring.OPTIONS)||kind.equals("engineering-review-policy")?"project":Objects.toString(values.get("id"),"");if(!id.isBlank())records.save(target,kind,id,values);}
        }
        records.save(target,"template-origin","project",Map.of("templateId",template.id(),"name",template.name(),"version",template.version(),"sourceProject",template.sourceProject(),"sourceRevision",template.sourceRevision()));
    }
    static ModelSnapshot instantiate(Template template,String name,long revision){
        var roots=template.snapshot().elements().stream().filter(e -> e.ownerId()==null||e.ownerId().isBlank()).toList();
        if(roots.size()!=1)throw new ValidationException("模板须有且仅有一个项目根");
        var model=template.snapshot();var elements=model.elements().stream().map(e -> e.id().equals(roots.get(0).id())?e.withName(name):e).toList();
        return new ModelSnapshot(revision,elements,model.relationships(),model.diagrams(),model.notations(),List.of());
    }
}
