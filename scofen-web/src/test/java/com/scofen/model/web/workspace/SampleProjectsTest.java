package com.scofen.model.web.workspace;

import com.scofen.model.core.Command;
import com.scofen.model.core.CommandExecutor;
import com.scofen.model.core.InMemoryModelRepository;
import com.scofen.model.core.PersistenceService;
import com.scofen.model.core.ValidationEngine;
import com.scofen.model.core.ValidationIssue;
import com.scofen.model.web.auth.AuthController;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.persistence.NoopPersistenceServiceFactory;
import com.scofen.model.web.persistence.PersistenceServiceFactory;
import com.scofen.model.web.project.ProjectAccess;
import com.scofen.model.web.project.ProjectRecords;
import com.scofen.model.web.project.ProjectRegistry;
import com.scofen.model.web.rbac.BuiltinRoles;
import com.scofen.model.web.rbac.PermissionInterceptor;
import com.scofen.model.web.ws.PatchBroker;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class SampleProjectsTest {
    private final WorkspaceDirectory directory = new WorkspaceDirectory(new NoopProjectDirectoryStore());
    private final PatchWebSocketHandler sockets = new PatchWebSocketHandler();
    private final PatchBroker broker = new PatchBroker(sockets);
    private final CommandExecutor primary = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), broker);
    private final ProjectRegistry projects = new ProjectRegistry(primary, broker, directory, new NoopPersistenceServiceFactory());
    private final WorkspaceController controller = new WorkspaceController(directory, primary);
    private final Principal owner = new Principal("alice", "Alice", false, Set.of(), BuiltinRoles.EDITOR_PERMISSIONS);

    SampleProjectsTest() {
        controller.setProjectRegistry(projects);
        var records = new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
        controller.setProjectAccess(new ProjectAccess(directory, records), sockets);
    }

    @Test
    void viewerCanOpenExamplesButCannotCreateCopies() throws Exception {
        var actor = new Principal("reader", "Reader", false, Set.of(), BuiltinRoles.VIEWER_PERMISSIONS);
        var request = new MockHttpServletRequest();
        request.setAttribute(AuthController.PRINCIPAL_ATTRIBUTE, actor);
        var response = new MockHttpServletResponse();
        var guard = new PermissionInterceptor(null);
        assertThat(guard.preHandle(request, response, new HandlerMethod(controller, "examples"))).isTrue();
        assertThat(guard.preHandle(request, response, new HandlerMethod(controller, "previewExample", String.class))).isTrue();
        assertThat(guard.preHandle(request, response,
                new HandlerMethod(controller, "copyExample", String.class, Map.class, Principal.class))).isFalse();
        assertThat(response.getStatus()).isEqualTo(403);
    }

    @Test
    void examplesAreValidAndNeverWrittenWhenBrowsing() {
        assertThat(controller.examples()).extracting(SampleProjects.Example::id).containsExactly("saas", "civil615");
        assertThat(controller.examples()).extracting(SampleProjects.Example::name)
                .containsExactly("SaaS 商业化平台技术方案 · MBSE 重建模", "615民机平台架构示例");
        for (var sample : controller.examples()) {
            var preview = controller.previewExample(sample.id());
            assertThat(preview.diagrams()).extracting(d -> d.kind()).containsExactlyElementsOf(sample.diagrams());
            assertThat(preview.diagrams().get(0).elementIds()).isNotEmpty();
            assertThat(preview.revision()).isEqualTo(1);
            assertThat(preview.comments()).isEmpty();
            assertThat(preview.notations()).extracting(n -> List.of(n.diagramId(), n.elementId())).doesNotHaveDuplicates();
            assertThat(new ValidationEngine().validateFull(preview))
                    .filteredOn(i -> ValidationIssue.ERROR.equals(i.severity())).isEmpty();
        }
        for (String id : List.of("vehicle", "orders", "charging", "project-vehicle", "project-unknown")) {
            assertThatThrownBy(() -> controller.previewExample(id))
                    .isInstanceOfSatisfying(ResponseStatusException.class, ex -> assertThat(ex.getStatusCode().value()).isEqualTo(404));
            assertThatThrownBy(() -> controller.copyExample(id, Map.of("name", "No"), owner))
                    .isInstanceOfSatisfying(ResponseStatusException.class, ex -> assertThat(ex.getStatusCode().value()).isEqualTo(404));
        }
        assertThat(controller.directory("", owner)).containsEntry("currentProjectId", "");
        assertThat(primary.revision()).isZero();
    }

    @Test
    void copiesOpenWithTheirOwnRootAndHaveIndependentEditsAndLifetime() {
        var input = Map.<String, Object>of("name", "练习项目", "spaceCode", "team");
        String id = (String) controller.copyExample("saas", input, owner).get("id");
        assertThat(directory.findProject(id).orElseThrow().owner()).isEqualTo("alice");
        assertThat(controller.directory(id, owner)).containsEntry("currentProjectName", "练习项目");
        assertThatThrownBy(() -> controller.copyExample("saas", input, owner)).isInstanceOf(ResponseStatusException.class);
        assertThat(directory.projects("team")).hasSize(1);
        var runtime = projects.resolve(id);
        runtime.execute("test", Command.of("RENAME_ELEMENT", runtime.revision(), "rename",
                Map.of("id", "md-e2", "name", "已修改")));
        assertThat(controller.previewExample("saas").elements()).noneMatch(e -> e.name().equals("已修改"));
        var second = controller.copyExample("saas", Map.of("name", "练习项目"), owner);
        var copy = projects.resolve((String) second.get("id")).snapshot();
        assertThat(copy.elements()).noneMatch(e -> e.name().equals("已修改"));
        assertThat(copy.diagrams()).hasSize(69);
        assertThat(copy.elements()).hasSize(3238);
        assertThat(copy.relationships()).hasSize(1259);
        assertThat(copy.notations()).hasSize(1016).isEqualTo(controller.previewExample("saas").notations());
        assertThat(copy.diagrams()).isEqualTo(controller.previewExample("saas").diagrams());
        controller.deleteProject(id, owner);
        assertThat(projects.isOpened(id)).isFalse();
        assertThat(directory.projects("team")).isEmpty();
        assertThat(controller.directory(id, owner)).containsEntry("currentProjectId", second.get("id"));
    }

    @Test
    void onlyTheCompleteCopyIsSavedAndReopensWithItsLayout() {
        var factory = mock(PersistenceServiceFactory.class);
        var persistence = mock(PersistenceService.class);
        when(factory.forProject(anyString())).thenReturn(persistence);
        when(persistence.isEnabled()).thenReturn(true);
        var writer = new ProjectRegistry(primary, broker, directory, factory);
        controller.setProjectRegistry(writer);
        var created = controller.copyExample("civil615", Map.of("name", "民机架构练习"), owner);
        String id = (String) created.get("id");
        var saved = writer.resolve(id).snapshot();
        verify(factory, only()).forProject(id);
        verify(persistence).save(saved);
        when(persistence.loadLatest()).thenReturn(Optional.of(saved));
        var reloaded = new ProjectRegistry(primary, broker, directory, factory);
        assertThat(reloaded.resolve(id).snapshot()).isEqualTo(saved);
        assertThat(saved.diagrams()).hasSize(11);
        assertThat(saved.diagrams()).filteredOn(d -> d.elementIds().isEmpty()).hasSize(10);
        assertThat(saved.diagrams()).isEqualTo(controller.previewExample("civil615").diagrams());
        assertThat(saved.elements()).hasSize(580);
        assertThat(saved.relationships()).hasSize(4);
        assertThat(saved.notations()).hasSize(73);
        assertThat(saved.notations()).isNotEmpty();
        assertThat(saved.elements()).anyMatch(e -> e.name().equals("民机架构练习"));
    }

    @Test
    void emptyDatabaseStaysEmptyAndFailedInitializationRemovesTheDirectoryRow() {
        var store = mock(ProjectDirectoryStore.class);
        when(store.enabled()).thenReturn(true);
        when(store.loadAll()).thenReturn(List.of());
        var empty = new WorkspaceDirectory(store);
        verify(store, never()).save(any());
        assertThatThrownBy(() -> empty.addProject("personal", "失败", "", "alice", p -> {
            throw new IllegalStateException("failed save");
        })).isInstanceOf(IllegalStateException.class);
        verify(store).delete(startsWith("project-"));
        assertThat(empty.projects("personal")).isEmpty();
    }
}
