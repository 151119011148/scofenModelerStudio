package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.util.*;
@RestController
@RequestMapping("/api/v1")
@RequiresPermission(Permission.MODEL_VIEW)
public final class PublicModelApi {
    public record Operation(String type,Map<String,Object> payload) {}
    public record Transaction(long revision,String requestId,List<Operation> commands,String reason) {}
    private final ProjectRequest requests;
    public PublicModelApi(ProjectRequest requests){this.requests=requests;}
    static List<Command> operations(Transaction input,Set<String> permissions){
        if(input==null||input.commands()==null||input.commands().isEmpty()||input.commands().size()>20000)throw new ValidationException("事务须包含1至20000个命令");
        List<Command> result=new ArrayList<>();
        for(var operation:input.commands()){
            String type=operation.type();if(type==null||type.startsWith("RESTORE_")||Set.of("IMPORT_MODEL","APPLY_PREPARED_SNAPSHOT","PASTE_MODEL").contains(type))throw new ValidationException("公共事务不接受内部或嵌套命令");
            if(type.startsWith("DELETE_")&&!type.equals("DELETE_NOTATION_INSTANCE")&&!permissions.contains(Permission.MODEL_DELETE.code()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"缺少模型删除权限");
            result.add(Command.of(type,0,UUID.randomUUID().toString(),operation.payload()));
        }
        return result;
    }
    @GetMapping("/model") public Object model(HttpServletRequest request){return requests.open(request).runtime().snapshot();}
    @PostMapping("/query") public Object query(HttpServletRequest request,@RequestBody ModelQuery.Spec spec,@RequestParam(defaultValue="20000")int limit){var c=requests.open(request);return new ModelQuery(c.runtime().snapshot()).run(spec,limit);}
    @PostMapping("/transactions/preview") @RequiresPermission(Permission.MODEL_EDIT)
    public Object preview(HttpServletRequest request,@RequestBody Transaction input){var c=requests.open(request);c.edit();synchronized(c.runtime()){var before=c.runtime().snapshot();var after=c.runtime().previewBatch(c.session(),input.revision(),operations(input,c.actor().permissions()));return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}}
    @PostMapping("/transactions") @RequiresPermission(Permission.MODEL_EDIT)
    public Object apply(HttpServletRequest request,@RequestBody Transaction input){var c=requests.open(request);c.edit();return c.runtime().executeBatch(c.session(),input.revision(),"public-v1-"+ProjectWorkflow.uuid(input.requestId()),operations(input,c.actor().permissions()),input.reason());}
    @GetMapping("/events") public Object events(HttpServletRequest request){requests.open(request);return Map.of("transport","websocket","path",request.getContextPath()+"/ws/patches","events",List.of("connected","patch","project-records"),"reconnect","Reload /api/v1/model after reconnect; compare revisions before applying drafts.");}
    @GetMapping("/receipts") public Object receipt(HttpServletRequest request,@RequestParam String session,@RequestParam String requestId){var c=requests.open(request);if(!session.matches("[A-Za-z0-9_.-]{1,100}")||requestId.length()>200)throw new ValidationException("命令回执标识无效");String actorSession=ProjectAccess.session(c.actor(),session);var result=c.runtime().receipt(actorSession,requestId);if(result.isEmpty()&&requestId.matches("[a-fA-F0-9-]{36}"))for(String prefix:List.of("public-v1-","macro-","property-sheet-","renumber-","rule-fix-","refactor-","smart-create-","library-","exchange-","reqif-","reqif-edit-")){result=c.runtime().receipt(actorSession,prefix+requestId);if(result.isPresent())break;}return result.isPresent()?Map.of("committed",true,"revision",result.getAsLong()):Map.of("committed",false);}
    @GetMapping("/telemetry") public Object telemetry(HttpServletRequest request){var c=requests.open(request);var model=c.runtime().snapshot();var runtime=Runtime.getRuntime();return Map.of("revision",model.revision(),"elements",model.elements().size(),"relationships",model.relationships().size(),"diagrams",model.diagrams().size(),"heapUsedBytes",runtime.totalMemory()-runtime.freeMemory(),"heapMaxBytes",runtime.maxMemory(),"processors",runtime.availableProcessors());}
    @GetMapping("/openapi.json") public Object specification(HttpServletRequest request){requests.open(request);return Map.of("openapi","3.1.0","info",Map.of("title","Scofen Modeler public API","version","1.0.0"),"servers",List.of(Map.of("url",request.getContextPath()+"/api/v1")),"security",List.of(Map.of("bearerAuth",List.of())),"components",Map.of("securitySchemes",Map.of("bearerAuth",Map.of("type","http","scheme","bearer"))),"paths",Map.of("/model",Map.of("get",Map.of("summary","Project snapshot","responses",Map.of("200",Map.of("description","ModelSnapshot")))) ,"/query",Map.of("post",Map.of("summary","Bounded declarative model query","responses",Map.of("200",Map.of("description","revision, ids, total, truncated")))) ,"/transactions/preview",Map.of("post",Map.of("summary","Validate and preview an atomic transaction","responses",Map.of("200",Map.of("description","revision and field differences")) ,"requestBody",Map.of("required",true,"content",Map.of("application/json",Map.of("schema",Map.of("type","object")))))) ,"/transactions",Map.of("post",Map.of("summary","Commit one revision and one undo entry","responses",Map.of("200",Map.of("description","Patch"),"409",Map.of("description","Revision conflict; re-preview"))))) );}
}
