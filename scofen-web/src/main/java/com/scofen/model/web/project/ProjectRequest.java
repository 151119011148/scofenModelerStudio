package com.scofen.model.web.project;

import com.scofen.model.core.CommandExecutor;
import com.scofen.model.web.auth.AuthController;
import com.scofen.model.web.auth.AuthService.Principal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Project authorization must precede resolving model data or reading project metadata. */
@Component
public final class ProjectRequest {
    public record Context(String project, Principal actor, ProjectAccess.Grant grant, String session, CommandExecutor runtime) {
        public void edit() { require(grant.canEdit()); }
        public void manage() { require(grant.canManage()); }
        public void export() { require(grant.canExport()); }
        public void review() { require(grant.canReview()); }
    }
    private final ProjectAccess access;
    private final ProjectRegistry registry;
    public ProjectRequest(ProjectAccess access, ProjectRegistry registry) { this.access = access; this.registry = registry; }
    public Context open(HttpServletRequest request) {
        String project = ProjectAccess.projectId(request.getHeader(ProjectAccess.HEADER));
        var actor = (Principal) request.getAttribute(AuthController.PRINCIPAL_ATTRIBUTE);
        var grant = access.grant(project, actor);
        require(grant.canView());
        return new Context(project, actor, grant, ProjectAccess.session(actor, request.getHeader("X-Scofen-Session")), registry.resolve(project));
    }
    private static void require(boolean allowed) {
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前项目角色不允许此操作");
    }
}
