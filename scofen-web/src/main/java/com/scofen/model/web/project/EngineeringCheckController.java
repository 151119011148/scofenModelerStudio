package com.scofen.model.web.project;

import com.scofen.model.web.rbac.Permission;
import com.scofen.model.web.rbac.RequiresPermission;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/project/engineering")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringCheckController {
    record Suppress(String ruleId, String elementId, String reason) {}
    record Repair(String ruleId, List<String> elementIds, long revision, String requestId, boolean preview) {}
    private final ProjectRequest requests;
    private final ProjectChecks checks;
    private final PatchWebSocketHandler sockets;
    private final ProjectWorkflow workflow;
    public EngineeringCheckController(ProjectRequest requests, ProjectChecks checks, PatchWebSocketHandler sockets, ProjectWorkflow workflow) {
        this.requests = requests; this.checks = checks; this.sockets = sockets; this.workflow = workflow;
    }
    @GetMapping("/checks") public Object catalog(HttpServletRequest request) {
        var context = requests.open(request);
        return Map.of("rules", checks.rules(context.project()), "metrics", checks.metrics(context.project()));
    }
    @PutMapping("/rules") public Object save(HttpServletRequest request, @RequestBody ProjectChecks.Rule input) {
        var context = requests.open(request); context.manage();
        var saved = checks.save(context.project(), input, context.runtime().snapshot()); sockets.projectRecordsChanged(context.project()); return saved;
    }
    @DeleteMapping("/rules/{id}") public void removeRule(HttpServletRequest request, @PathVariable String id) {
        var context = requests.open(request); context.manage(); checks.removeRule(context.project(), id); sockets.projectRecordsChanged(context.project());
    }
    @GetMapping("/rules/check") public Object check(HttpServletRequest request) {
        var context = requests.open(request); return checks.check(context.project(), context.runtime().snapshot());
    }
    @PutMapping("/suppressions") public Object suppress(HttpServletRequest request, @RequestBody Suppress input) {
        var context = requests.open(request); context.manage();
        return checks.suppress(context.project(), context.runtime().snapshot(), input.ruleId(), input.elementId(), input.reason(), context.actor().username());
    }
    @DeleteMapping("/suppressions") public void unsuppress(HttpServletRequest request, @RequestParam String ruleId, @RequestParam String elementId) {
        var context = requests.open(request); context.manage(); checks.unsuppress(context.project(), ruleId, elementId);
    }
    @PostMapping("/rules/repair") public Object repair(HttpServletRequest request, @RequestBody Repair input) {
        var context = requests.open(request); context.edit();
        synchronized (context.runtime()) {
            var model = context.runtime().snapshot(); ProjectWorkflow.checkRevision(model, input.revision());
            var commands = checks.repair(context.project(), model, input.ruleId(), input.elementIds());
            if (input.preview()) {
                var staged = new com.scofen.model.core.InMemoryModelRepository(); staged.load(model);
                var validator = new com.scofen.model.core.ValidationEngine();
                for (var command : commands) { validator.validate(command, staged); staged.apply(command); }
                return Map.of("revision", model.revision(), "changes", ProjectAnalysis.diff(model, staged.snapshot()));
            }
            return Map.of("revision", context.runtime().executeBatch(context.session(), input.revision(), "rule-fix-" + ProjectWorkflow.uuid(input.requestId()), commands).revision());
        }
    }
    @PutMapping("/metrics") public Object saveMetric(HttpServletRequest request, @RequestBody ProjectChecks.Metric input) {
        var context = requests.open(request); context.edit();
        var saved = checks.save(context.project(), input, context.runtime().snapshot()); sockets.projectRecordsChanged(context.project()); return saved;
    }
    @DeleteMapping("/metrics/{id}") public void removeMetric(HttpServletRequest request, @PathVariable String id) {
        var context = requests.open(request); context.edit(); checks.removeMetric(context.project(), id); sockets.projectRecordsChanged(context.project());
    }
    @GetMapping("/metrics/result") public Object metrics(HttpServletRequest request, @RequestParam(defaultValue = "") String baseline) {
        var context = requests.open(request); var model = context.runtime().snapshot();
        if (!baseline.isBlank()) {
            var version = workflow.baseline(context.project(), baseline);
            return Map.of("revision", version.snapshot().revision(), "values", checks.evaluate(version.snapshot(),
                    ProjectConfigurationSnapshot.values(version.configuration(), ProjectChecks.METRIC, ProjectChecks.Metric.class)));
        }
        return Map.of("revision", model.revision(), "values", checks.evaluate(model, checks.metrics(context.project())));
    }
}
