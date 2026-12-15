package com.scofen.model.web.project;

import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.ElementType;
import com.scofen.model.metamodel.ModelElement;
import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Component
final class ProjectLibraries {
    private static final String KIND = "library-reference";
    private static final String TRACE = "library-element-trace";

    record Source(String id, String name, List<ProjectWorkflow.BaselineInfo> versions) {}
    record PackageOption(String id, String name) {}
    record Link(String id, String source, String baseline, String packageId) {}
    record Content(Link link, String name, String version, List<ModelElement> elements) {}
    record Usage(String projectId, String name, String baseline) {}
    record TraceInput(String linkId, String expectedBaseline, String localElementId, String libraryElementId) {}
    record ElementTrace(String id, String source, String baseline, String localElementId, String libraryElementId) {}
    record TraceView(ElementTrace trace, String localName, String libraryName, String versionName, boolean localMissing) {}
    private record VersionKey(String source, String baseline) {}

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

    synchronized TraceView trace(String project, TraceInput input, ModelSnapshot local, Principal user) {
        var localElement = local.elements().stream()
                .filter(element -> element.id().equals(input.localElementId()) && !element.id().startsWith("ext-"))
                .findFirst().orElseThrow(() -> new ValidationException("当前项目中找不到可追溯的元素"));
        var library = open(project, input.linkId(), user);
        if (!library.link().baseline().equals(input.expectedBaseline())) {
            throw new ValidationException("共享包版本已更新，请重新打开共享包");
        }
        var target = library.elements().stream().filter(element -> element.id().equals(input.libraryElementId()))
                .findFirst().orElseThrow(() -> new ValidationException("当前共享包中找不到要追溯的元素"));
        var existing = records.list(project, TRACE, ElementTrace.class).stream()
                .filter(trace -> trace.source().equals(library.link().source()) && trace.baseline().equals(library.link().baseline())
                        && trace.localElementId().equals(localElement.id()) && trace.libraryElementId().equals(target.id()))
                .findFirst();
        var trace = existing.orElseGet(() -> {
            var created = new ElementTrace(UUID.randomUUID().toString(), library.link().source(), library.link().baseline(),
                    localElement.id(), target.id());
            records.save(project, TRACE, created.id(), created);
            return created;
        });
        return new TraceView(trace, localElement.name(), target.name(), library.version(), false);
    }

    List<TraceView> traces(String project, ModelSnapshot local, Principal user) {
        var names = new HashMap<String, String>();
        local.elements().forEach(element -> names.put(element.id(), element.name()));
        var versions = new HashMap<VersionKey, ProjectWorkflow.Baseline>();
        return records.list(project, TRACE, ElementTrace.class).stream()
                .filter(trace -> access.grant(trace.source(), user).canView())
                .flatMap(trace -> {
                    var version = versions.computeIfAbsent(new VersionKey(trace.source(), trace.baseline()),
                            key -> workflow.baseline(key.source(), key.baseline()));
                    String localName = names.get(trace.localElementId());
                    return version.snapshot().elements().stream()
                            .filter(item -> item.id().equals(trace.libraryElementId()))
                            .findFirst().stream().map(target -> new TraceView(trace, localName, target.name(),
                                    version.info().name(), localName == null));
                }).sorted(java.util.Comparator.comparing((TraceView item) -> item.localName() == null ? "" : item.localName())
                        .thenComparing(TraceView::libraryName).thenComparing(item -> item.trace().id())).toList();
    }

    synchronized void removeTrace(String project, String id) {
        records.delete(project, TRACE, id);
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
        return ElementType.fromAny(item.type()).map(type -> Set.of(ElementType.PACKAGE,ElementType.PROFILE,ElementType.MODEL_LIBRARY).contains(type)).orElse(false) && !item.id().startsWith("ext-")&&!item.id().startsWith("lib-");
    }
}
