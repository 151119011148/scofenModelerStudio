package com.scofen.model.web.project;

import com.scofen.model.core.Command;
import com.scofen.model.core.ValidationException;
import com.scofen.model.web.rbac.Permission;
import com.scofen.model.web.rbac.RequiresPermission;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/project/engineering/edits")
@RequiresPermission(Permission.MODEL_EDIT)
public final class EngineeringEditController {
    public record Cell(String id, String key, Object value) {}
    public record Edit(long revision, String requestId, List<Cell> cells) {}
    private final ProjectRequest requests;
    public EngineeringEditController(ProjectRequest requests) { this.requests = requests; }
    static List<Command> operations(Edit input) {
        if (input == null || input.cells() == null || input.cells().isEmpty() || input.cells().size() > 20_000) throw new ValidationException("请选择 1 至 20000 个待修改属性");
        List<Command> result = new ArrayList<>();
        for (var cell : input.cells()) {
            if (cell == null || cell.id() == null || cell.key() == null || cell.key().isBlank()) throw new ValidationException("待修改的对象或属性无效");
            if (cell.key().equals("ownerId")) throw new ValidationException("所有权请使用受控重构");
            Map<String, Object> payload = new LinkedHashMap<>(); payload.put("id", cell.id()); payload.put("key", cell.key());
            if (cell.value() == null) payload.put("remove", true); else payload.put("value", cell.value());
            result.add(RequirementImport.command("UPDATE_PROPERTY", payload));
        }
        return List.copyOf(result);
    }
    @PostMapping("/preview") public Object preview(HttpServletRequest request, @RequestBody Edit input) {
        var context = requests.open(request); context.edit();
        synchronized (context.runtime()) {
            var before = context.runtime().snapshot();
            var after = context.runtime().previewBatch(context.session(), input.revision(), operations(input));
            return Map.of("revision", before.revision(), "changes", ProjectAnalysis.diff(before, after));
        }
    }
    @PostMapping public Object apply(HttpServletRequest request, @RequestBody Edit input) {
        var context = requests.open(request); context.edit();
        return context.runtime().executeBatch(context.session(), input.revision(), "property-sheet-" + ProjectWorkflow.uuid(input.requestId()), operations(input));
    }
}
