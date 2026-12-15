package com.scofen.model.web.project;
import com.scofen.model.web.rbac.*;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/authoring")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringAuthoringController {
    public record Renumber(long revision,String requestId,String schemeId,Boolean overwrite) {}
    private final ProjectRequest requests;private final ProjectAuthoring authoring;private final PatchWebSocketHandler sockets;
    public EngineeringAuthoringController(ProjectRequest requests,ProjectAuthoring authoring,PatchWebSocketHandler sockets){this.requests=requests;this.authoring=authoring;this.sockets=sockets;}
    @GetMapping public Object catalog(HttpServletRequest request){var c=requests.open(request);return Map.of("options",authoring.options(c.project()),"numbering",authoring.schemes(c.project()),"defaults",authoring.defaults(c.project()));}
    @PutMapping("/options") public Object options(HttpServletRequest request,@RequestBody ProjectAuthoring.Options input){var c=requests.open(request);c.manage();var result=authoring.save(c.project(),input);sockets.projectRecordsChanged(c.project());return result;}
    @PutMapping("/numbering") public Object numbering(HttpServletRequest request,@RequestBody ProjectAuthoring.Numbering input){var c=requests.open(request);c.manage();synchronized(c.runtime()){var result=authoring.save(c.project(),input,c.runtime().snapshot());sockets.projectRecordsChanged(c.project());return result;}}
    @PutMapping("/defaults") public Object defaults(HttpServletRequest request,@RequestBody ProjectAuthoring.Defaults input){var c=requests.open(request);c.manage();synchronized(c.runtime()){var result=authoring.save(c.project(),input,c.runtime().snapshot());sockets.projectRecordsChanged(c.project());return result;}}
    @DeleteMapping("/{kind}/{id}") public void remove(HttpServletRequest request,@PathVariable String kind,@PathVariable String id){var c=requests.open(request);c.manage();authoring.remove(c.project(),"engineering-"+(kind.equals("defaults")?"default":kind),id);sockets.projectRecordsChanged(c.project());}
    @PostMapping("/renumber/preview") public Object preview(HttpServletRequest request,@RequestBody Renumber input){var c=requests.open(request);c.edit();synchronized(c.runtime()){var before=c.runtime().snapshot();var after=c.runtime().previewBatch(c.session(),input.revision(),authoring.renumber(c.project(),input.schemeId(),before,Boolean.TRUE.equals(input.overwrite())));return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}}
    @PostMapping("/renumber") public Object renumber(HttpServletRequest request,@RequestBody Renumber input){var c=requests.open(request);c.edit();synchronized(c.runtime()){return c.runtime().executeBatch(c.session(),input.revision(),"renumber-"+ProjectWorkflow.uuid(input.requestId()),authoring.renumber(c.project(),input.schemeId(),c.runtime().snapshot(),Boolean.TRUE.equals(input.overwrite())));}}
}
