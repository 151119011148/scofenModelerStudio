package com.scofen.model.web.workspace;

import com.scofen.model.core.CommandExecutor;
import com.scofen.model.core.InMemoryModelRepository;
import com.scofen.model.core.ValidationEngine;
import com.scofen.model.web.auth.AuthService.Principal;
import com.scofen.model.web.config.RepositoryConfiguration;
import com.scofen.model.web.persistence.NoopPersistenceServiceFactory;
import com.scofen.model.web.persistence.PersistenceServiceFactory;
import com.scofen.model.web.project.ProjectAccess;
import com.scofen.model.web.project.ProjectRecords;
import com.scofen.model.web.project.ProjectRegistry;
import com.scofen.model.web.rbac.BuiltinRoles;
import com.scofen.model.web.ws.PatchBroker;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Set;

import static com.scofen.model.web.workspace.WorkspaceDirectory.CURRENT_PROJECT_ID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class RetiredSampleTest {
    private final PatchWebSocketHandler sockets = new PatchWebSocketHandler();
    private final PatchBroker broker = new PatchBroker(sockets);
    private final CommandExecutor primary = new CommandExecutor(
            new InMemoryModelRepository(), new ValidationEngine(), broker);

    private WorkspaceDirectory existingDirectory() {
        var store = mock(ProjectDirectoryStore.class);
        when(store.enabled()).thenReturn(true);
        when(store.loadAll()).thenReturn(List.of(
                new ProjectDirectoryStore.ProjectRow("private", "Private", "", "other", "personal", "", true),
                new ProjectDirectoryStore.ProjectRow("mine", "Mine", "", "owner", "personal", "", true)));
        return new WorkspaceDirectory(store);
    }

    @Test
    void startupDoesNotSeedMissingSampleOrExposeItsExecutor() throws Exception {
        var directory = existingDirectory();
        var factory = mock(PersistenceServiceFactory.class);
        new RepositoryConfiguration().sampleModel(primary, factory, directory).run(null);
        var registry = new ProjectRegistry(primary, broker, directory, factory);
        assertThat(primary.revision()).isZero();
        for (String id : List.of(CURRENT_PROJECT_ID, "")) {
            assertThat(registry.isOpened(id)).isFalse();
            assertThat(registry.peek(id)).isNull();
            assertThatThrownBy(() -> registry.resolve(id))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            e -> assertThat(e.getStatusCode().value()).isEqualTo(404));
        }
        verifyNoInteractions(factory);
    }

    @Test
    void staleWorkspaceOpensOnlyAnAccessibleProject() {
        var directory = existingDirectory();
        var registry = new ProjectRegistry(primary, broker, directory, new NoopPersistenceServiceFactory());
        var controller = new WorkspaceController(directory, primary);
        controller.setProjectRegistry(registry);
        var records = new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
        controller.setProjectAccess(new ProjectAccess(directory, records), sockets);
        var owner = new Principal("owner", "Owner", false, Set.of(), BuiltinRoles.EDITOR_PERMISSIONS);
        var visitor = new Principal("visitor", "Visitor", false, Set.of(), BuiltinRoles.VIEWER_PERMISSIONS);
        assertThat(controller.directory(CURRENT_PROJECT_ID, owner))
                .containsEntry("currentProjectId", "mine").containsEntry("currentProjectName", "Mine");
        assertThat(controller.directory("", visitor)).containsEntry("currentProjectId", "");
        assertThat(registry.isOpened("private")).isFalse();
    }
}
