package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.project.*;
import com.scofen.model.web.persistence.MysqlPersistenceService;
import com.scofen.model.web.auth.AuthService;
import com.scofen.model.web.auth.ProjectServiceTokens;
import com.scofen.model.web.rbac.BuiltinRoles;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="SCOFEN_TEST_MYSQL_URL",matches=".+")
class EngineeringPersistenceExternalTest {
    private JdbcTemplate jdbc(){var source=new DriverManagerDataSource();source.setDriverClassName("com.mysql.cj.jdbc.Driver");source.setUrl(System.getenv("SCOFEN_TEST_MYSQL_URL"));source.setUsername(Objects.toString(System.getenv("SCOFEN_TEST_MYSQL_USERNAME"),"root"));source.setPassword(Objects.toString(System.getenv("SCOFEN_TEST_MYSQL_PASSWORD"),""));return new JdbcTemplate(source);}
    private ModelSnapshot model(){return new ModelSnapshot(0,List.of(ModelElement.of("root","Package","工程",null),ModelElement.of("r","Requirement","中文需求","root"),ModelElement.of("b","Block","实现模块","root")),List.of(Relationship.of("trace","satisfy","b","r")),List.of(),List.of());}
    private CommandExecutor runtime(MysqlPersistenceService service,ModelSnapshot model,AtomicInteger broadcasts){var repo=new InMemoryModelRepository();repo.load(model);return new CommandExecutor(repo,new ValidationEngine(),patch -> broadcasts.incrementAndGet(),new UndoStack(),service);}
    @Test void historySuspectsAndIdempotentReceiptSurviveNewRuntimeAndSnapshotRetention(){
        String project="qa-history-"+UUID.randomUUID();var persistence=new MysqlPersistenceService(jdbc(),project,1);persistence.save(model());var first=runtime(persistence,model(),new AtomicInteger());
        first.executeBatch("author/session",0,"public-v1-stable",List.of(Command.of("UPDATE_PROPERTY",0,"one",Map.of("id","r","key","text","value","需求已更新"))),"需求评审后的修订");
        var independent=new MysqlPersistenceService(jdbc(),project,1);var reloaded=runtime(independent,independent.loadLatest().orElseThrow(),new AtomicInteger());assertThat(reloaded.revision()).isEqualTo(1);assertThat(reloaded.history("r",Long.MAX_VALUE,20)).hasSize(1);assertThat(reloaded.history("r",Long.MAX_VALUE,20).get(0).actor()).isEqualTo("author");assertThat(reloaded.history("r",Long.MAX_VALUE,20).get(0).reason()).isEqualTo("需求评审后的修订");assertThat(independent.suspects()).isNotEmpty();assertThat(reloaded.receipt("author/session","public-v1-stable")).hasValue(1);
        reloaded.execute("author/session",Command.of("RENAME_ELEMENT",1,"later",Map.of("id","b","name","后续修改")));assertThat(reloaded.executeBatch("author/session",0,"public-v1-stable",List.of())).extracting(Patch::revision).isEqualTo(1L);assertThat(independent.loadLatest().orElseThrow().revision()).isEqualTo(2);assertThat(independent.commandRecord("author/session","public-v1-stable")).isPresent();
    }
    @Test void sqlFailureRollsBackModelAuditReceiptMemoryAndNotificationsTogether(){
        String project="qa-rollback-"+UUID.randomUUID();var sql=jdbc();var persistence=new MysqlPersistenceService(sql,project,10);persistence.save(model());
        sql.update("INSERT INTO scofen_project_record(project_id,kind,record_id,payload) VALUES (?,'model-audit',?,'{}')",project,String.format(Locale.ROOT,"%020d",1));var broadcasts=new AtomicInteger();var runtime=runtime(persistence,model(),broadcasts);
        assertThatThrownBy(() -> runtime.execute("author/session",Command.of("RENAME_ELEMENT",0,"failed",Map.of("id","b","name","不得落库")))).isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
        assertThat(runtime.snapshot()).isEqualTo(model());assertThat(broadcasts.get()).isZero();assertThat(persistence.loadLatest().orElseThrow()).isEqualTo(model());assertThat(persistence.commandRecord("author/session","failed")).isEmpty();assertThat(sql.queryForObject("SELECT revision FROM scofen_project WHERE id=?",Long.class,project)).isZero();assertThatThrownBy(() -> runtime.undo("author/session")).hasMessageContaining("Nothing to undo");
    }
    @Test void versionedProjectRecordsAndCredentialRevocationSurviveRecreation(){
        String project="qa-record-"+UUID.randomUUID();var sql=jdbc();new MysqlPersistenceService(sql,project,10).save(model());var factory=new StaticListableBeanFactory();factory.addBean("jdbc",sql);var records=new ProjectRecords(factory.getBeanProvider(JdbcTemplate.class));records.save(project,"exchange-source","original",Map.of("sha","abc","files",List.of(Map.of("name","中文.uml","content","<model/>"))));
        var owner=new AuthService.Principal("owner","Owner",false,Set.of("editor"),BuiltinRoles.EDITOR_PERMISSIONS);var tokens=new ProjectServiceTokens(records);var issued=tokens.create(project,owner,new ProjectServiceTokens.Input("测试集成",Set.of("model.view"),1));var recreated=new ProjectRecords(factory.getBeanProvider(JdbcTemplate.class));assertThat(recreated.find(project,"exchange-source","original",Map.class)).isPresent();assertThat(new ProjectServiceTokens(recreated).authenticate(project,issued.token())).isNotNull();new ProjectServiceTokens(recreated).revoke(project,issued.account().id());assertThat(new ProjectServiceTokens(records).authenticate(project,issued.token())).isNull();
        assertThatThrownBy(() -> records.atomic(() -> {records.save(project,"test","partial",Map.of("value",1));throw new ValidationException("rollback");})).isInstanceOf(ValidationException.class);assertThat(recreated.find(project,"test","partial",Map.class)).isEmpty();
    }
}
