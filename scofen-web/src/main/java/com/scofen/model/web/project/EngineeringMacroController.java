package com.scofen.model.web.project;
import com.scofen.model.web.rbac.*;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping({"/api/project/engineering/macros","/api/v1/macros"})
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringMacroController {
    public record Execute(long revision,String requestId,long version,String reason) {}
    private final ProjectRequest requests;private final ProjectMacros macros;private final PatchWebSocketHandler sockets;
    public EngineeringMacroController(ProjectRequest requests,ProjectMacros macros,PatchWebSocketHandler sockets){this.requests=requests;this.macros=macros;this.sockets=sockets;}
    @GetMapping public Object list(HttpServletRequest request){return macros.list(requests.open(request).project());}
    @PutMapping public Object save(HttpServletRequest request,@RequestBody ProjectMacros.Macro input){var c=requests.open(request);c.manage();var saved=macros.save(c.project(),input,c.runtime().snapshot());sockets.projectRecordsChanged(c.project());return saved;}
    @DeleteMapping("/{id}")public void remove(HttpServletRequest request,@PathVariable String id){var c=requests.open(request);c.manage();macros.remove(c.project(),id);sockets.projectRecordsChanged(c.project());}
    @PostMapping("/{id}/preview")public Object preview(HttpServletRequest request,@PathVariable String id,@RequestBody Execute input){var c=requests.open(request);c.edit();synchronized(c.runtime()){var before=c.runtime().snapshot();var after=c.runtime().previewBatch(c.session(),input.revision(),macros.operations(c.project(),id,input.version(),before));return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}}
    @PostMapping("/{id}/execute")public Object execute(HttpServletRequest request,@PathVariable String id,@RequestBody Execute input){var c=requests.open(request);c.edit();synchronized(c.runtime()){return c.runtime().executeBatch(c.session(),input.revision(),"macro-"+ProjectWorkflow.uuid(input.requestId()),macros.operations(c.project(),id,input.version(),c.runtime().snapshot()),input.reason());}}
}
