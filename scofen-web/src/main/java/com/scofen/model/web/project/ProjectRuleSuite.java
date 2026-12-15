package com.scofen.model.web.project;

import com.scofen.model.core.ValidationEngine;
import com.scofen.model.core.ValidationException;
import com.scofen.model.core.ValidationIssue;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Component
final class ProjectRuleSuite {
    static final String KIND = "validation-suite";
    record Settings(boolean structure, boolean coverage, String untypedPort) {}
    record Report(long revision, String scope, List<ValidationIssue> issues) {}

    private final ProjectRecords records;

    ProjectRuleSuite(ProjectRecords records) { this.records = records; }

    Settings settings(String project) {
        return records.find(project, KIND, "default", Settings.class)
                .orElse(new Settings(true, true, "warning"));
    }

    Settings save(String project, Settings input) {
        if (input.untypedPort() == null || !Set.of("off", "info", "warning", "error").contains(input.untypedPort())) {
            throw new ValidationException("请选择有效的端口规则严重度");
        }
        records.save(project, KIND, "default", input);
        return input;
    }

    Report validate(String project, ModelSnapshot snapshot, String scope) {
        var settings = settings(project);
        Set<String> scoped = null;
        if (scope != null && !scope.isBlank()) {
            scoped = new HashSet<>();
            for (var diagram : snapshot.diagrams()) {
                if (diagram.id().equals(scope)) {
                    scoped.add(scope);
                    scoped.addAll(diagram.elementIds());
                }
            }
            if (snapshot.elements().stream().anyMatch(element -> element.id().equals(scope))) {
                scoped.add(scope);
                boolean added;
                do {
                    added = false;
                    for (var element : snapshot.elements()) {
                        if (scoped.contains(element.ownerId())) added |= scoped.add(element.id());
                    }
                } while (added);
                for (var diagram : snapshot.diagrams()) if (scoped.contains(diagram.ownerId())) scoped.add(diagram.id());
            }
            if (scoped.isEmpty()) throw new ValidationException("校验范围不在当前项目中");
        }
        List<ValidationIssue> issues = new ArrayList<>();
        var engine = new ValidationEngine();
        for (var issue : engine.validateFull(snapshot)) {
            boolean coverage = issue.code().startsWith("REQ_");
            if ((coverage ? settings.coverage() : settings.structure()) && (scoped == null || scoped.contains(issue.targetId()))) {
                issues.add(issue);
            }
        }
        if (!settings.untypedPort().equals("off")) {
            for (ModelElement element : snapshot.elements()) {
                ElementType type = ElementType.fromAny(element.type()).orElse(null);
                if ((type == ElementType.PORT || type == ElementType.FLOW_PORT)
                        && (scoped == null || scoped.contains(element.id()))
                        && (element.property("type") == null || element.property("type").toString().isBlank())) {
                    issues.add(new ValidationIssue(settings.untypedPort(), "UNTYPED_PORT",
                            "端口需要指定类型", "element", element.id(), element.name()));
                }
            }
        }
        for (var finding : new ProjectChecks(records).check(project, snapshot).findings()) {
            if (finding.suppression() == null && (scoped == null || scoped.contains(finding.issue().targetId()))) issues.add(finding.issue());
        }
        return new Report(snapshot.revision(), scope, List.copyOf(issues));
    }
}
