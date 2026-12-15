package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.auth.*;
import com.scofen.model.web.rbac.BuiltinRoles;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class AutomationTest {
    private final ProjectRecords records=new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private final ProjectMacros macros=new ProjectMacros(records);
    private ModelSnapshot model(){return new ModelSnapshot(0,List.of(ModelElement.of("root","Package","Project",null),ModelElement.of("a","Block","A","root"),ModelElement.of("b","Block","B","root")),List.of(),List.of(),List.of());}
    @Test void boundedDeclarativeTransformationPreviewsCommitsAndUndoesAsOneChange() {
        var saved=macros.save("p",new ProjectMacros.Macro("","Add codes",new ModelQuery.Spec(List.of("Block"),null,null),List.of(new ProjectMacros.Step("tag","code","SYS-{{index}}"),new ProjectMacros.Step("set","documentation","{{name}} / {{tag:code}}")),0L),model());
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});executor.repository().load(model());var operations=macros.operations("p",saved.id(),saved.version(),model());
        var preview=executor.previewBatch("a/s",0,operations);assertThat(executor.snapshot()).isEqualTo(model());assertThat(preview.elements().get(1).documentation()).isEqualTo("A / SYS-1");
        executor.executeBatch("a/s",0,"macro",operations,"Set model codes");assertThat(executor.revision()).isEqualTo(1);assertThat(executor.history("",Long.MAX_VALUE,25).get(0).reason()).isEqualTo("Set model codes");
        executor.undo("a/s");assertThat(executor.snapshot().elements()).isEqualTo(model().elements());
    }
    @Test void invalidPropertyOrStaleDefinitionProducesNoPartialWrites() {
        var saved=macros.save("p",new ProjectMacros.Macro("","Invalid",new ModelQuery.Spec(List.of("Block"),null,null),List.of(new ProjectMacros.Step("tag","code","safe"),new ProjectMacros.Step("set","not-a-property","unsafe")),0L),model());
        assertThatThrownBy(() -> macros.operations("p",saved.id(),saved.version(),model())).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> macros.operations("p",saved.id(),0,model())).hasMessageContaining("已有更新");
        assertThatThrownBy(() -> PublicModelApi.operations(new PublicModelApi.Transaction(0,"id",List.of(new PublicModelApi.Operation("DELETE_ELEMENT",Map.of("id","a"))),""),Set.of("model.view","model.edit"))).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> PublicModelApi.operations(new PublicModelApi.Transaction(0,"id",List.of(new PublicModelApi.Operation("APPLY_PREPARED_SNAPSHOT",Map.of())),""),Set.of("model.edit"))).isInstanceOf(ValidationException.class);
    }
    @Test void serviceCredentialsAreProjectScopedRevocableAndCannotManageOrApprove() {
        var directory=new WorkspaceDirectory();var access=new ProjectAccess(directory,records);var project=directory.addProject(WorkspaceDirectory.PERSONAL,"Service project","","owner");
        var owner=new AuthService.Principal("owner","Owner",false,Set.of("editor"),BuiltinRoles.EDITOR_PERMISSIONS);var tokens=new ProjectServiceTokens(records);
        var issued=tokens.create(project.id(),owner,new ProjectServiceTokens.Input("Integration",Set.of("model.view","model.edit"),30));
        var principal=tokens.authenticate(project.id(),issued.token());assertThat(principal).isNotNull();assertThat(tokens.authenticate("another-project",issued.token())).isNull();
        var grant=access.grant(project.id(),principal);assertThat(grant.canView()).isTrue();assertThat(grant.canEdit()).isTrue();assertThat(grant.canManage()).isFalse();assertThat(grant.canReview()).isFalse();
        assertThat(tokens.list(project.id())).hasSize(1);assertThat(records.list(project.id(),"service-token",Map.class).toString().contains(issued.token())).isFalse();
        tokens.revoke(project.id(),issued.account().id());assertThat(tokens.authenticate(project.id(),issued.token())).isNull();assertThat(access.grant(project.id(),principal).canView()).isFalse();
    }
    @Test void metadataTransactionsRollBackEveryWriteOnFailure() {
        assertThatThrownBy(() -> records.atomic(() -> {records.save("p","test","one",Map.of("name","One"));throw new ValidationException("Stop");})).hasMessage("Stop");
        assertThat(records.list("p","test",Map.class)).isEmpty();
    }
}
