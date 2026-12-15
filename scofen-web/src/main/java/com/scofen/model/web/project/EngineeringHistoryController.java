package com.scofen.model.web.project;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/history")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringHistoryController {
    public record Decision(String id,long revision,String reason) {}
    record Confirmation(String id,long revision,String reason,String actor,String at) {}
    private final ProjectRequest requests;private final ProjectRecords records;private final com.scofen.model.web.ws.PatchWebSocketHandler sockets;
    public EngineeringHistoryController(ProjectRequest requests,ProjectRecords records,com.scofen.model.web.ws.PatchWebSocketHandler sockets){this.requests=requests;this.records=records;this.sockets=sockets;}
    @GetMapping public Object history(HttpServletRequest request,@RequestParam(defaultValue="")String objectId,@RequestParam(defaultValue="9223372036854775807")long before,@RequestParam(defaultValue="25")int limit){return requests.open(request).runtime().history(objectId,before,limit);}
    @GetMapping("/suspects") public Object suspects(HttpServletRequest request){var c=requests.open(request);return c.runtime().suspects().stream().sorted(Comparator.comparingLong(com.scofen.model.core.SuspectLink::revision).reversed()).map(link -> {var result=new LinkedHashMap<String,Object>();result.put("link",link);result.put("confirmation",records.find(c.project(),"suspect-confirmation",link.id(),Confirmation.class).filter(value -> value.revision()==link.revision()).orElse(null));return result;}).toList();}
    @PostMapping("/suspects/confirm") public Object confirm(HttpServletRequest request,@RequestBody Decision input){var c=requests.open(request);c.review();synchronized(c.runtime()){
        var link=c.runtime().suspects().stream().filter(value -> value.id().equals(input.id())).findFirst().orElseThrow(() -> new com.scofen.model.core.ValidationException("待复核项不存在"));
        if(link.revision()!=input.revision())throw new com.scofen.model.core.ValidationException("关系已有更新，请重新复核");
        if(input.reason()==null||input.reason().trim().length()<3||input.reason().length()>2000)throw new com.scofen.model.core.ValidationException("请填写3至2000字的复核结论");
        var confirmation=new Confirmation(link.id(),link.revision(),input.reason().trim(),c.actor().username(),java.time.Instant.now().toString());records.save(c.project(),"suspect-confirmation",link.id(),confirmation);records.save(c.project(),"suspect-decision",UUID.randomUUID().toString(),confirmation);sockets.projectRecordsChanged(c.project());return confirmation;
    }}
}
