package com.scofen.model.web.project;

import com.scofen.model.core.Change;
import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.Diagram;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.metamodel.Notation;
import com.scofen.model.metamodel.Relationship;
import com.scofen.model.web.auth.AuthService.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Component
public final class PackageEditing {
    private static final String KIND = "package-editing";

    public record Policy(String packageId, String mode, String holder) {}

    private final ProjectAccess access;
    private final ProjectRecords records;

    public PackageEditing(ProjectAccess access, ProjectRecords records) {
        this.access = access;
        this.records = records;
    }

    public List<Policy> policies(String project) {
        return records.list(project, KIND, Policy.class);
    }

    public void change(String project, Principal actor, ModelSnapshot snapshot, String id, String action) {
        var grant = access.grant(project, actor);
        String user = actor.username().toLowerCase(Locale.ROOT);
        boolean packageExists = snapshot.elements().stream().anyMatch(item -> item.id().equals(id)
                && ElementType.fromAny(item.type()).orElse(null) == ElementType.PACKAGE);
        if (!packageExists) throw new ValidationException("只能为项目中的包配置编辑策略");
        var previous = records.find(project, KIND, id, Policy.class).orElse(null);
        switch (action) {
            case "readonly" -> {
                if (!grant.canManage()) deny();
                records.save(project, KIND, id, new Policy(id, "readonly", ""));
            }
            case "lock" -> {
                if (!grant.canEdit() || (previous != null && !user.equals(previous.holder()))) deny();
                records.save(project, KIND, id, new Policy(id, "locked", user));
            }
            case "unlock" -> {
                if (!grant.canManage() && (previous == null || !user.equals(previous.holder()))) deny();
                records.delete(project, KIND, id);
            }
            default -> throw new ValidationException("未知包编辑操作");
        }
    }

    void validate(String project, String session, ModelSnapshot before, ModelSnapshot after, List<Change> changes) {
        var policies = policies(project);
        if (policies.isEmpty()) return;
        int separator = session.indexOf('/');
        String user = separator < 0 ? "" : session.substring(0, separator).toLowerCase(Locale.ROOT);
        Map<String, Policy> restrictions = new HashMap<>();
        for (var policy : policies) {
            if (!user.equals(policy.holder()) || !"locked".equals(policy.mode())) restrictions.put(policy.packageId(), policy);
        }
        if (restrictions.isEmpty()) return;
        var old = new Owners(before);
        var next = new Owners(after);
        for (var change : changes) {
            if (old.conflicts(change.before(), restrictions) || next.conflicts(change.after(), restrictions)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "变更涉及只读包或已被他人锁定的包");
            }
        }
    }

    private static void deny() {
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前用户不能更改此包的编辑状态");
    }

    private static final class Owners {
        private final Map<String, String> parents = new HashMap<>();
        private final Map<String, Diagram> diagrams = new HashMap<>();

        private Owners(ModelSnapshot snapshot) {
            snapshot.elements().forEach(element -> parents.put(element.id(), element.ownerId()));
            snapshot.diagrams().forEach(diagram -> {
                parents.put(diagram.id(), diagram.ownerId());
                diagrams.put(diagram.id(), diagram);
            });
        }

        boolean conflicts(Object object, Map<String, Policy> restrictions) {
            if (object instanceof ModelElement element) return matches(element.id(), restrictions);
            if (object instanceof Diagram diagram) return matches(diagram.id(), restrictions);
            if (object instanceof Relationship relation) {
                return matches(relation.ownerId(), restrictions) || matches(relation.sourceId(), restrictions);
            }
            if (object instanceof Notation notation) {
                return diagrams.containsKey(notation.diagramId()) && matches(notation.diagramId(), restrictions);
            }
            return false;
        }

        private boolean matches(String id, Map<String, Policy> restrictions) {
            var visited = new HashSet<String>();
            for (String candidate = id; candidate != null && visited.add(candidate); candidate = parents.get(candidate)) {
                if (restrictions.containsKey(candidate)) return true;
            }
            return false;
        }
    }
}
