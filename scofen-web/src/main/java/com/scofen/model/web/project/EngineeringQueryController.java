package com.scofen.model.web.project;

import com.scofen.model.core.ModelQuery;
import com.scofen.model.web.rbac.Permission;
import com.scofen.model.web.rbac.RequiresPermission;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/project/engineering")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringQueryController {
    private final ProjectRequest requests;
    private final ProjectQueries queries;
    private final PatchWebSocketHandler sockets;
    public EngineeringQueryController(ProjectRequest requests, ProjectQueries queries, PatchWebSocketHandler sockets) {
        this.requests = requests; this.queries = queries; this.sockets = sockets;
    }
    @GetMapping("/queries")
    public Object catalog(HttpServletRequest request) {
        var context = requests.open(request);
        return Map.of("queries", queries.queries(context.project()), "collections", queries.collections(context.project()));
    }
    @PostMapping("/query")
    public ModelQuery.Result query(HttpServletRequest request, @RequestBody ModelQuery.Spec query,
                                   @RequestParam(defaultValue = "1000") int limit) {
        return new ModelQuery(requests.open(request).runtime().snapshot()).run(query, limit);
    }
    @GetMapping("/queries/{id}/result")
    public ModelQuery.Result savedQuery(HttpServletRequest request, @PathVariable String id, @RequestParam(defaultValue = "1000") int limit) {
        var context = requests.open(request);
        return new ModelQuery(context.runtime().snapshot()).run(queries.get(context.project(), id).spec(), limit);
    }
    @PutMapping("/queries")
    public Object save(HttpServletRequest request, @RequestBody ProjectQueries.Definition definition) {
        var context = requests.open(request); context.edit();
        var saved = queries.save(context.project(), definition, context.runtime().snapshot());
        sockets.projectRecordsChanged(context.project()); return saved;
    }
    @DeleteMapping("/queries/{id}")
    public void remove(HttpServletRequest request, @PathVariable String id) {
        var context = requests.open(request); context.edit(); queries.removeQuery(context.project(), id); sockets.projectRecordsChanged(context.project());
    }
    @PutMapping("/collections")
    public Object collection(HttpServletRequest request, @RequestBody ProjectQueries.Collection definition) {
        var context = requests.open(request); context.edit();
        var saved = queries.save(context.project(), definition, context.runtime().snapshot());
        sockets.projectRecordsChanged(context.project()); return saved;
    }
    @GetMapping("/collections/{id}/members")
    public Object members(HttpServletRequest request, @PathVariable String id, @RequestParam(defaultValue = "1000") int limit) {
        var context = requests.open(request); return queries.members(context.project(), id, context.runtime().snapshot(), limit);
    }
    @DeleteMapping("/collections/{id}")
    public void removeCollection(HttpServletRequest request, @PathVariable String id) {
        var context = requests.open(request); context.edit(); queries.removeCollection(context.project(), id); sockets.projectRecordsChanged(context.project());
    }
}
