package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/structure")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringStructureController {
    public record Refactor(long revision,String requestId,ModelRefactoring.Request operation) {}
    public record Create(long revision,String requestId,String id,String parentId,String type,String name,String mode,String diagramId,String relationType) {}
    private final ProjectRequest requests;
    public EngineeringStructureController(ProjectRequest requests) {this.requests=requests;}
    @GetMapping("/members/{id}") public Object members(HttpServletRequest request,@PathVariable String id) {var c=requests.open(request);return new SemanticModel(c.runtime().snapshot()).members(id);}
    @GetMapping("/port-interfaces/{id}") public Object portInterfaces(HttpServletRequest request,@PathVariable String id){var c=requests.open(request);var model=c.runtime().snapshot();var value=new SemanticModel(model).portContract(id);return Map.of("revision",model.revision(),"provided",value.provided(),"required",value.required());}
    @PostMapping("/preview") public Object preview(HttpServletRequest request,@RequestBody Refactor input) {
        var c=requests.open(request);c.edit();synchronized(c.runtime()) {var before=c.runtime().snapshot();var after=ModelRefactoring.plan(before,input.operation());c.runtime().previewSnapshot(c.session(),input.revision(),after);return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}
    }
    @PostMapping public Object apply(HttpServletRequest request,@RequestBody Refactor input) {
        var c=requests.open(request);c.edit();return c.runtime().transformSnapshot(c.session(),input.revision(),"refactor-"+ProjectWorkflow.uuid(input.requestId()),before -> ModelRefactoring.plan(before,input.operation()));
    }
    static List<Command> creation(com.scofen.model.metamodel.ModelSnapshot model,Create input) {
        var parent=model.elements().stream().filter(e -> e.id().equals(input.parentId())).findFirst().orElseThrow(() -> new ValidationException("请选择创建上下文"));
        boolean child="child".equals(input.mode());
        if(!child&&!"related".equals(input.mode()))throw new ValidationException("未知智能创建方式");
        var payload=new LinkedHashMap<String,Object>();payload.put("id",ProjectWorkflow.uuid(input.id()));payload.put("type",input.type());payload.put("name",input.name());payload.put("ownerId",Objects.toString(child?parent.id():parent.ownerId(),""));
        if(input.diagramId()!=null&&!input.diagramId().isBlank()){payload.put("diagramId",input.diagramId());payload.put("x",160);payload.put("y",160);}
        var result=new ArrayList<Command>();result.add(RequirementImport.command("CREATE_ELEMENT",payload));
        if(!child) {var relation=new LinkedHashMap<String,Object>();relation.put("id",input.id()+"-relation");relation.put("type",input.relationType());relation.put("sourceId",parent.id());relation.put("targetId",input.id());if(input.diagramId()!=null&&!input.diagramId().isBlank())relation.put("diagramId",input.diagramId());result.add(RequirementImport.command("CREATE_RELATIONSHIP",relation));}
        return result;
    }
    @PostMapping("/create/preview") public Object previewCreation(HttpServletRequest request,@RequestBody Create input) {
        var c=requests.open(request);c.edit();synchronized(c.runtime()){var before=c.runtime().snapshot();var after=c.runtime().previewBatch(c.session(),input.revision(),creation(before,input));return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}
    }
    @PostMapping("/create") public Object create(HttpServletRequest request,@RequestBody Create input) {
        var c=requests.open(request);c.edit();synchronized(c.runtime()){return c.runtime().executeBatch(c.session(),input.revision(),"smart-create-"+ProjectWorkflow.uuid(input.requestId()),creation(c.runtime().snapshot(),input));}
    }
}
