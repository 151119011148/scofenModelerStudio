package com.scofen.model.web.project;

import com.scofen.model.web.rbac.*;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/project/engineering/styles")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringStyleController {
    private final ProjectRequest requests;
    private final ProjectStyles styles;
    private final PatchWebSocketHandler sockets;
    public EngineeringStyleController(ProjectRequest requests, ProjectStyles styles, PatchWebSocketHandler sockets) { this.requests = requests; this.styles = styles; this.sockets = sockets; }
    @GetMapping public Object list(HttpServletRequest request) { return styles.list(requests.open(request).project()); }
    @GetMapping("/resolved") public Object resolve(HttpServletRequest request) {
        var context = requests.open(request); return styles.resolve(context.project(), context.runtime().snapshot());
    }
    @PutMapping public Object save(HttpServletRequest request, @RequestBody ProjectStyles.Definition definition) {
        var context = requests.open(request); context.manage();
        var result = styles.save(context.project(), definition, context.runtime().snapshot()); sockets.projectRecordsChanged(context.project()); return result;
    }
    @DeleteMapping("/{id}") public void remove(HttpServletRequest request, @PathVariable String id) {
        var context = requests.open(request); context.manage(); styles.remove(context.project(), id); sockets.projectRecordsChanged(context.project());
    }
}
