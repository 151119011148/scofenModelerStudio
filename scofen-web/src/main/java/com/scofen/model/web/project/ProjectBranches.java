package com.scofen.model.web.project;

import com.scofen.model.core.ValidationEngine;
import com.scofen.model.core.ValidationException;
import com.scofen.model.core.ValidationIssue;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

@Component
final class ProjectBranches {
    private static final String KIND = "model-branch";

    record Branch(String id, String name, String baseline) {}
    record Create(String baseline, String name) {}
    record Merge(String branch, long targetRevision, long branchRevision, String conflicts) {}
    record Conflict(String type, String id, Object target, Object branch) {}
    record Plan(long targetRevision, long branchRevision, List<ProjectAnalysis.Difference> changes,
                List<Conflict> conflicts) {}
    private record Merged(ModelSnapshot snapshot, List<Conflict> conflicts) {}

    private final ProjectRecords records;
    private final ProjectRegistry projects;
    private final ProjectWorkflow workflow;
    private final WorkspaceDirectory directory;
    private final ProjectAccess access;

    ProjectBranches(ProjectRecords records, ProjectRegistry projects, ProjectWorkflow workflow,
                    WorkspaceDirectory directory, ProjectAccess access) {
        this.records = records;
        this.projects = projects;
        this.workflow = workflow;
        this.directory = directory;
        this.access = access;
    }

    List<Branch> list(String project, Principal principal) {
        return records.list(project, KIND, Branch.class).stream()
                .filter(branch -> access.grant(branch.id(), principal).canView()).toList();
    }

    Branch create(String project, Principal actor, Create input) {
        String name = Objects.toString(input.name(), "").trim();
        if (name.isEmpty() || name.length() > 80) throw new ValidationException("请输入长度在 1 到 80 之间的分支名称");
        var baseline = workflow.baseline(project, input.baseline());
        var entry = directory.addProject(WorkspaceDirectory.PERSONAL, name, "模型分支 · " + baseline.info().name(), actor.username());
        var branch = new Branch(entry.id(), name, baseline.info().id());
        try {
            var runtime = projects.resolve(entry.id());
            runtime.restoreSnapshot(ProjectAccess.session(actor, "branch-create"), runtime.revision(),
                    UUID.randomUUID().toString(), baseline.snapshot());
            records.save(project, KIND, entry.id(), branch);
        } catch (RuntimeException ex) {
            directory.removeProject(entry.id());
            projects.remove(entry.id());
            throw ex;
        }
        return branch;
    }

    Plan preview(String project, Principal actor, String branchId) {
        var branch = readableBranch(project, actor, branchId);
        var target = projects.resolve(project).snapshot();
        var source = projects.resolve(branch.id()).snapshot();
        var result = prepare(workflow.baseline(project, branch.baseline()).snapshot(), target, source, false);
        return new Plan(target.revision(), source.revision(), ProjectAnalysis.diff(target, result.snapshot()), result.conflicts());
    }

    long merge(String project, Principal actor, String session, Merge request) {
        var branch = readableBranch(project, actor, request.branch());
        var source = projects.resolve(branch.id()).snapshot();
        var runtime = projects.resolve(project);
        synchronized (runtime) {
            var target = runtime.snapshot();
            if (source.revision() != request.branchRevision() || target.revision() != request.targetRevision()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "模型版本已变化，请重新预览合并");
            }
            var result = prepare(workflow.baseline(project, branch.baseline()).snapshot(), target, source, "branch".equals(request.conflicts()));
            if (!result.conflicts().isEmpty() && !List.of("branch", "target").contains(Objects.toString(request.conflicts(), ""))) {
                throw new ValidationException("请选择如何处理冲突对象");
            }
            var errors = new ValidationEngine().validateFull(result.snapshot()).stream()
                    .filter(issue -> issue.severity().equals(ValidationIssue.ERROR)).toList();
            if (!errors.isEmpty()) throw new ValidationException("合并结果存在结构错误：" + errors.get(0).message());
            return runtime.restoreSnapshot(session, target.revision(), UUID.randomUUID().toString(), result.snapshot()).revision();
        }
    }

    private Branch readableBranch(String project, Principal actor, String id) {
        if (!access.grant(id, actor).canView()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "找不到可读的模型分支");
        return records.find(project, KIND, id, Branch.class)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "找不到可读的模型分支"));
    }

    private static Merged prepare(ModelSnapshot base, ModelSnapshot target, ModelSnapshot source, boolean preferBranch) {
        List<Conflict> conflicts = new ArrayList<>();
        var elements = mergeObjects("element", base.elements(), target.elements(), source.elements(), item -> item.id(), preferBranch, conflicts);
        var relations = mergeObjects("relationship", base.relationships(), target.relationships(), source.relationships(), item -> item.id(), preferBranch, conflicts);
        var diagrams = mergeObjects("diagram", base.diagrams(), target.diagrams(), source.diagrams(), item -> item.id(), preferBranch, conflicts);
        var notations = mergeObjects("notation", base.notations(), target.notations(), source.notations(), item -> item.id(), preferBranch, conflicts);
        return new Merged(new ModelSnapshot(target.revision(), elements, relations, diagrams, notations, target.comments()), List.copyOf(conflicts));
    }

    private static <T> List<T> mergeObjects(String type, List<T> base, List<T> target, List<T> source,
                                            Function<T, String> id, boolean preferBranch, List<Conflict> conflicts) {
        Map<String, T> ancestors = indexed(base, id);
        Map<String, T> targetValues = indexed(target, id);
        Map<String, T> sourceValues = indexed(source, id);
        Map<String, T> result = new LinkedHashMap<>(targetValues);
        for (String key : java.util.stream.Stream.concat(ancestors.keySet().stream(), sourceValues.keySet().stream()).distinct().toList()) {
            T old = ancestors.get(key), branch = sourceValues.get(key), current = targetValues.get(key);
            if (Objects.equals(old, branch) || Objects.equals(current, branch)) continue;
            if (!Objects.equals(old, current)) {
                conflicts.add(new Conflict(type, key, current, branch));
                if (!preferBranch) continue;
            }
            if (branch == null) result.remove(key);
            else result.put(key, branch);
        }
        return List.copyOf(result.values());
    }

    private static <T> Map<String, T> indexed(List<T> items, Function<T, String> id) {
        Map<String, T> values = new LinkedHashMap<>();
        for (T item : items) values.put(id.apply(item), item);
        return values;
    }
}
