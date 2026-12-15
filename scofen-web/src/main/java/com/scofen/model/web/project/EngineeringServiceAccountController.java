package com.scofen.model.web.project;
import com.scofen.model.web.auth.ProjectServiceTokens;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/project/engineering/service-accounts")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringServiceAccountController {
    private final ProjectRequest requests;private final ProjectServiceTokens tokens;private final com.scofen.model.web.ws.PatchWebSocketHandler sockets;
    public EngineeringServiceAccountController(ProjectRequest requests,ProjectServiceTokens tokens,com.scofen.model.web.ws.PatchWebSocketHandler sockets){this.requests=requests;this.tokens=tokens;this.sockets=sockets;}
    @GetMapping public Object list(HttpServletRequest request){var c=requests.open(request);c.manage();return tokens.list(c.project());}
    @PostMapping public Object create(HttpServletRequest request,@RequestBody ProjectServiceTokens.Input input){var c=requests.open(request);c.manage();return tokens.create(c.project(),c.actor(),input);}
    @DeleteMapping("/{id}")public void revoke(HttpServletRequest request,@PathVariable String id){var c=requests.open(request);c.manage();tokens.revoke(c.project(),id);sockets.projectRecordsChanged(c.project());}
}
