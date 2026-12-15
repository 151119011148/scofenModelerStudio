package com.scofen.model.core;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class AuditRecordTest {
    @Test void typedReqIfBusinessValuesTriggerReviewButSyncMetadataDoesNot(){
        var before=seed();var attributes=new ModelSnapshot(1,before.elements().stream().map(e -> e.id().equals("r")?e.withProperty("reqif:attributes",Map.of("criticality",5)):e).toList(),before.relationships(),List.of(),List.of());assertThat(SuspectLink.detect(before,attributes)).hasSize(1);
        var metadata=new ModelSnapshot(1,before.elements().stream().map(e -> e.id().equals("r")?e.withProperty("reqif:baseline",Map.of("version",2)):e).toList(),before.relationships(),List.of(),List.of());assertThat(SuspectLink.detect(before,metadata)).isEmpty();
    }
    @Test void durableReceiptPreventsDuplicateWritesAfterRuntimeRestart() {
        class Store implements PersistenceService {ModelSnapshot snapshot;AuditRecord record;public boolean isEnabled(){return true;}public String projectId(){return "p";}public Optional<ModelSnapshot> loadLatest(){return Optional.ofNullable(snapshot);}public void save(ModelSnapshot model){snapshot=model;}public void save(ModelSnapshot model,AuditRecord audit){snapshot=model;record=audit;}public Optional<AuditRecord> commandRecord(String session,String id){return record!=null&&record.session().equals(session)&&record.requestId().equals(id)?Optional.of(record):Optional.empty();}}
        var store=new Store();var first=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});first.repository().load(seed());first.setPersistence(store);first.execute("alice/session",command(0,"retry","Updated"));
        var restarted=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});restarted.repository().load(store.loadLatest().orElseThrow());restarted.setPersistence(store);
        var replay=restarted.execute("alice/session",command(0,"retry","Updated"));assertThat(replay.revision()).isEqualTo(1);assertThat(restarted.revision()).isEqualTo(1);assertThat(restarted.receipt("alice/session","retry").getAsLong()).isEqualTo(1);assertThat(restarted.receipt("other/session","retry")).isEmpty();
    }
    private ModelSnapshot seed(){return new ModelSnapshot(0,List.of(ModelElement.of("root","Package","Project",null),ModelElement.of("r","Requirement","Safety","root"),ModelElement.of("b","Block","Controller","root")),List.of(Relationship.of("s","satisfy","b","r")),List.of(),List.of());}
    private Command command(long revision,String id,String text){return Command.of("UPDATE_DOCUMENTATION",revision,id,Map.of("id","r","documentation",text));}
    @Test void auditAndSuspectLinksFollowIdempotencyUndoAndDeletedRelations() {
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});executor.repository().load(seed());
        var command=command(0,"text","Changed safety requirement");executor.execute("alice/session",command);executor.execute("alice/session",command);
        assertThat(executor.history("r",Long.MAX_VALUE,25)).hasSize(1);assertThat(executor.history("s",Long.MAX_VALUE,25)).hasSize(1);
        var audit=executor.history("r",Long.MAX_VALUE,25).get(0);assertThat(audit.actor()).isEqualTo("alice");assertThat(audit.changes().get(0).before()).isInstanceOf(ModelElement.class);
        assertThat(executor.suspects()).singleElement().satisfies(link -> {assertThat(link.revision()).isEqualTo(1);assertThat(link.targetName()).isEqualTo("Safety");});
        executor.undo("alice/session");assertThat(executor.history("r",Long.MAX_VALUE,25)).hasSize(2);assertThat(executor.suspects().get(0).revision()).isEqualTo(2);
        executor.execute("alice/session",Command.of("DELETE_RELATIONSHIP",2,"delete",Map.of("id","s")));
        assertThat(executor.suspects().get(0).reason()).contains("删除");assertThat(executor.suspects().get(0).sourceName()).isEqualTo("Controller");
    }
    @Test void nonSemanticPresentationChangesDoNotMarkRequirementLinksSuspect() {
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});executor.repository().load(seed());
        executor.execute("s",Command.of("CREATE_DIAGRAM",0,"diagram",Map.of("id","d","kind","req","name","Requirements","ownerId","root","elementIds",List.of("r","b"))));
        executor.execute("s",Command.of("SET_DIAGRAM_STYLE",1,"style",Map.of("diagramId","d","style",Map.of("frameText","#123456"))));
        assertThat(executor.suspects()).isEmpty();
    }
    @Test void persistenceFailureRollsBackModelAndDoesNotCreateAnAuditOrBroadcast() {
        var published=new ArrayList<Patch>();var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),published::add);executor.repository().load(seed());
        executor.setPersistence(new PersistenceService(){public boolean isEnabled(){return true;}public String projectId(){return "p";}public Optional<ModelSnapshot> loadLatest(){return Optional.empty();}public void save(ModelSnapshot snapshot){throw new IllegalStateException("disk failure");}});
        assertThatThrownBy(() -> executor.execute("s",command(0,"fail","Changed"))).hasMessage("disk failure");assertThat(executor.snapshot()).isEqualTo(seed());assertThat(published).isEmpty();
        executor.setPersistence(new NoopPersistenceService());assertThat(executor.history("",Long.MAX_VALUE,25)).isEmpty();assertThat(executor.suspects()).isEmpty();
    }
}
