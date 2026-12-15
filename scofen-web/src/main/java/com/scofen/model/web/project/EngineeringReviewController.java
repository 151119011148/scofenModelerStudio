package com.scofen.model.web.project;
import com.scofen.model.core.ValidationException;
import com.scofen.model.web.rbac.*;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/reviews")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringReviewController {
    public record Transition(long version,String operation,String text) {}
    public record Schedule(long version,String dueDate,String priority) {}
    public record Read(long version) {}
    private final ProjectRequest requests;private final ProjectWorkflow workflow;private final ProjectRecords records;private final PatchWebSocketHandler sockets;
    public EngineeringReviewController(ProjectRequest requests,ProjectWorkflow workflow,ProjectRecords records,PatchWebSocketHandler sockets){this.requests=requests;this.workflow=workflow;this.records=records;this.sockets=sockets;}
    private static String readId(String username,String id){return UUID.nameUUIDFromBytes((username.toLowerCase(Locale.ROOT)+"\u0000"+id).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();}
    @GetMapping public Object catalog(HttpServletRequest request){var c=requests.open(request);var today=java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai"));
        var reviews=workflow.reviews(c.project()).stream().map(review -> {
            boolean mine=c.actor().username().equalsIgnoreCase(review.assignee());boolean participant=mine||review.messages().stream().anyMatch(m -> c.actor().username().equalsIgnoreCase(m.author()));
            var read=records.find(c.project(),"notification-read",readId(c.actor().username(),review.id()),Map.class).orElse(Map.of());
            long version=read.get("version") instanceof Number n?n.longValue():-1;
            boolean overdue=!review.dueDate().isBlank()&&review.status().equals("open")&&java.time.LocalDate.parse(review.dueDate()).isBefore(today);
            return Map.of("review",review,"mine",mine,"unread",participant&&!c.actor().username().equalsIgnoreCase(review.updatedBy())&&version<review.version(),"overdue",overdue);
        }).toList();
        return Map.of("reviews",reviews,"policy",records.find(c.project(),"engineering-review-policy","project",Map.class).orElse(Map.of("requireApproval",false)));
    }
    @PostMapping("/{id}") public Object transition(HttpServletRequest request,@PathVariable String id,@RequestBody Transition input){var c=requests.open(request);c.review();synchronized(c.runtime()){var result=workflow.updateReview(c.project(),id,c.actor(),input.operation(),input.text(),c.runtime().revision(),input.version());sockets.projectRecordsChanged(c.project());return result;}}
    @PutMapping("/{id}/schedule") public Object schedule(HttpServletRequest request,@PathVariable String id,@RequestBody Schedule input){var c=requests.open(request);c.manage();var result=workflow.schedule(c.project(),id,c.actor(),input.dueDate(),input.priority(),input.version());sockets.projectRecordsChanged(c.project());return result;}
    @PostMapping("/{id}/read") public void read(HttpServletRequest request,@PathVariable String id,@RequestBody Read input){var c=requests.open(request);if(workflow.reviews(c.project()).stream().noneMatch(r -> r.id().equals(id)))throw new ValidationException("评审不存在");records.save(c.project(),"notification-read",readId(c.actor().username(),id),Map.of("version",input.version()));}
    @PutMapping("/policy") public Object policy(HttpServletRequest request,@RequestBody Map<String,Boolean> input){var c=requests.open(request);c.manage();var policy=Map.of("requireApproval",Boolean.TRUE.equals(input.get("requireApproval")));records.save(c.project(),"engineering-review-policy","project",policy);sockets.projectRecordsChanged(c.project());return policy;}
}
