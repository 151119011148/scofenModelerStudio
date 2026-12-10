package com.scofen.model.web.project;

import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Component
final class ProjectLibraries {
    private static final String KIND = "library-reference";

    record Source(String id, String name, List<ProjectWorkflow.BaselineInfo> versions) {}
    record PackageOption(String id, String name) {}
    record Link(String id, String source, String baseline, String packageId) {}
    record Content(Link link, String name, String version, List<ModelElement> elements) {}
    record Usage(String projectId, String name, String baseline) {}

    private final ProjectRecords records;
    private final ProjectAccess access;
    private final ProjectWorkflow workflow;
    private final WorkspaceDirectory directory;

    ProjectLibraries(ProjectRecords records, ProjectAccess access, ProjectWorkflow workflow, WorkspaceDirectory directory) {
        this.records = records;
        this.access = access;
        this.workflow = workflow;
        this.directory = directory;
    }

    List<Source> sources(String project, Principal principal) {
        return directory.spaces().stream().flatMap(space -> directory.projects(space.code()).stream())
                .filter(source -> !project.equals(source.id()) && access.grant(source.id(), principal).canView())
                .map(source -> new Source(source.id(), source.name(), workflow.baselineList(source.id())))
                .filter(source -> !source.versions().isEmpty()).toList();
    }

    List<PackageOption> packages(String source, String version, Principal user) {
        requireSource(source, user);
        return workflow.baseline(source, version).snapshot().elements().stream().filter(ProjectLibraries::isPackage)
                .map(item -> new PackageOption(item.id(), item.name())).toList();
    }

    List<Link> links(String project, Principal user) {
        return records.list(project, KIND, Link.class).stream().filter(link -> access.grant(link.source(), user).canView()).toList();
    }

    synchronized Link save(String project, Link input, Principal user) {
        if (project.equals(input.source())) throw new ValidationException("请选择另一个项目的共享包");
        if (packages(input.source(), input.baseline(), user).stream().noneMatch(item -> item.id().equals(input.packageId()))) {
            throw new ValidationException("该版本中找不到可引用的模型包");
        }
        String id = input.id() == null || input.id().isBlank() ? UUID.randomUUID().toString() : input.id();
        if (input.id() != null && !input.id().isBlank()) {
            var previous = records.find(project, KIND, id, Link.class)
                    .orElseThrow(() -> new ValidationException("此引用不属于当前项目"));
            if (!previous.source().equals(input.source()) || !previous.packageId().equals(input.packageId())) {
                throw new ValidationException("切换版本时请保留原项目和包");
            }
        }
        var result = new Link(id, input.source(), input.baseline(), input.packageId());
        records.save(project, KIND, id, result);
        return result;
    }

    Content open(String project, String id, Principal user) {
        var link = records.find(project, KIND, id, Link.class).orElseThrow(() -> new ValidationException("未找到共享包引用"));
        requireSource(link.source(), user);
        var baseline = workflow.baseline(link.source(), link.baseline());
        var elements = baseline.snapshot().elements();
        String name = elements.stream().filter(item -> item.id().equals(link.packageId())).map(ModelElement::name).findFirst()
                .orElseThrow(() -> new ValidationException("该版本中找不到引用包"));
        var included = packageIds(elements, link.packageId());
        return new Content(link, name, baseline.info().name(), elements.stream().filter(item -> included.contains(item.id())).toList());
    }

    List<Usage> usages(String source, String packageId, Principal principal) {
        requireSource(source, principal);
        return directory.spaces().stream().flatMap(space -> directory.projects(space.code()).stream())
                .filter(project -> !project.id().equals(source) && access.grant(project.id(), principal).canView())
                .flatMap(project -> records.list(project.id(), KIND, Link.class).stream()
                        .filter(link -> link.source().equals(source) && link.packageId().equals(packageId))
                        .map(link -> new Usage(project.id(), project.name(), link.baseline()))).toList();
    }

    List<ProjectAnalysis.Difference> preview(String project, String id, String candidate, Principal principal) {
        var saved = open(project, id, principal);
        var original = workflow.baseline(saved.link().source(), saved.link().baseline()).snapshot();
        var next = workflow.baseline(saved.link().source(), candidate).snapshot();
        Set<String> previousIds = packageIds(original.elements(), saved.link().packageId());
        Set<String> nextIds = packageIds(next.elements(), saved.link().packageId());
        return ProjectAnalysis.diff(packageSlice(original, previousIds), packageSlice(next, nextIds));
    }

    private static com.scofen.model.metamodel.ModelSnapshot packageSlice(com.scofen.model.metamodel.ModelSnapshot model, Set<String> ids) {
        return new com.scofen.model.metamodel.ModelSnapshot(model.revision(),
                model.elements().stream().filter(item -> ids.contains(item.id())).toList(),
                model.relationships().stream().filter(item -> ids.contains(item.sourceId()) || ids.contains(item.targetId())).toList(),
                model.diagrams().stream().filter(item -> ids.contains(item.ownerId())).toList(), List.of());
    }

    private static Set<String> packageIds(List<ModelElement> elements, String packageId) {
        Set<String> included = new HashSet<>();
        if (elements.stream().noneMatch(item -> item.id().equals(packageId))) return included;
        included.add(packageId);
        boolean next;
        do {
            next = false;
            for (var element : elements) if (included.contains(element.ownerId())) next |= included.add(element.id());
        } while (next);
        return included;
    }

    void detach(String project, String id) {
        records.delete(project, KIND, id);
    }

    private void requireSource(String source, Principal user) {
        if (source == null || !access.grant(source, user).canView()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "找不到可读的源项目");
        }
    }

    private static boolean isPackage(ModelElement item) {
        return ElementType.fromAny(item.type()).orElse(null) == ElementType.PACKAGE && !item.id().startsWith("ext-");
    }
}
