package com.scofen.model.web.project;
import com.scofen.model.web.rbac.*;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/templates")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringTemplateController {
    public record Save(String name,long revision) {}
    public record Create(String name) {}
    private final ProjectRequest requests;private final ProjectTemplates templates;private final ProjectRegistry projects;private final WorkspaceDirectory directory;private final ProjectRecords records;
    public EngineeringTemplateController(ProjectRequest requests,ProjectTemplates templates,ProjectRegistry projects,WorkspaceDirectory directory,ProjectRecords records){this.requests=requests;this.templates=templates;this.projects=projects;this.directory=directory;this.records=records;}
    @GetMapping public Object list(HttpServletRequest request){return templates.list(requests.open(request).project());}
    @GetMapping("/origin") public Object origin(HttpServletRequest request){return records.find(requests.open(request).project(),"template-origin","project",Map.class).orElse(Map.of());}
    @PostMapping public Object save(HttpServletRequest request,@RequestBody Save input){var c=requests.open(request);c.manage();synchronized(c.runtime()){var model=c.runtime().snapshot();if(model.revision()!=input.revision())throw new com.scofen.model.core.RevisionConflictException(input.revision(),model.revision());return templates.save(c.project(),input.name(),model);}}
    @GetMapping("/{id}") public Object get(HttpServletRequest request,@PathVariable String id){var c=requests.open(request);c.export();return templates.get(c.project(),id);}
    @PostMapping("/{id}/projects") @RequiresPermission(Permission.PROJECT_CREATE)
    public Object create(HttpServletRequest request,@PathVariable String id,@RequestBody Create input){
        var c=requests.open(request);var template=templates.get(c.project(),id);
        var project=directory.addProject(WorkspaceDirectory.PERSONAL,input.name(),"模板："+template.name()+" v"+template.version(),c.actor().username());
        try {var runtime=projects.resolve(project.id());synchronized(runtime){templates.copyConfiguration(project.id(),template);LibraryProtection.changing("*",() -> runtime.restoreSnapshot(c.session(),runtime.revision(),UUID.randomUUID().toString(),ProjectTemplates.instantiate(template,project.name(),runtime.revision())));}return Map.of("id",project.id(),"name",project.name(),"templateId",template.id(),"version",template.version());}
        catch(RuntimeException ex){projects.remove(project.id());directory.removeProject(project.id());records.forget(project.id());throw ex;}
    }
}
