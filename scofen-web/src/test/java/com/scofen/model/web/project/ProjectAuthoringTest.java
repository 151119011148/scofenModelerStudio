package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;
class ProjectAuthoringTest {
    private final ProjectRecords records=new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private final ProjectAuthoring authoring=new ProjectAuthoring(records);
    private final ModelQuery.Spec blocks=new ModelQuery.Spec(List.of("Block"),null,null);
    private CommandExecutor executor(){var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),patch -> {});executor.repository().load(new ModelSnapshot(0,List.of(ModelElement.of("root","Package","Project",null)),List.of(),List.of(),List.of()));executor.setPreparation((model,command) -> authoring.prepare("p",model,command));return executor;}
    private Command create(long revision,String id,Map<String,Object> properties){return Command.of("CREATE_ELEMENT",revision,"create-"+id,Map.of("id",id,"ownerId","root","type","Block","name",id,"properties",properties));}
    @Test void concurrentCreationAllocatesUniqueNumbersInTheSameTransaction() throws Exception {
        var executor=executor();authoring.save("p",new ProjectAuthoring.Numbering("","Business code",blocks,"tag:code","SYS-",1,4,true),executor.snapshot());
        var pool=Executors.newFixedThreadPool(20);try{var tasks=new ArrayList<Future<?>>();for(int i=0;i<20;i++){String id="b"+i;tasks.add(pool.submit(() -> {for(int retry=0;retry<100;retry++)try{executor.execute(id,create(executor.revision(),id,Map.of()));return;}catch(RevisionConflictException conflict){}throw new AssertionError("CAS starvation");}));}for(var task:tasks)task.get(10,TimeUnit.SECONDS);}finally{pool.shutdownNow();}
        var codes=executor.snapshot().elements().stream().filter(e -> e.type().equals("Block")).map(e -> e.taggedValues().get("code")).toList();
        assertThat(codes).hasSize(20).doesNotHaveDuplicates().contains("SYS-0001","SYS-0020");assertThat(executor.revision()).isEqualTo(20);
    }
    @Test void defaultsRespectExplicitValuesAndPreviewDoesNotReserveNumbers() {
        var executor=executor();authoring.save("p",new ProjectAuthoring.Numbering("","Codes",blocks,"tag:code","B-",1,3,true),executor.snapshot());
        authoring.save("p",new ProjectAuthoring.Defaults("","Abstract blocks",blocks,Map.of("isAbstract",true,"documentation","Defined by project defaults"),Map.of("team","Platform")),executor.snapshot());
        var command=create(0,"a",Map.of("isAbstract",false));var preview=executor.previewBatch("s",0,List.of(command));
        assertThat(preview.elements().get(1).taggedValues()).containsEntry("code","B-001");assertThat(executor.revision()).isZero();
        executor.execute("s",command);var element=executor.snapshot().elements().get(1);assertThat(element.property("isAbstract")).isEqualTo(false);assertThat(element.documentation()).isEqualTo("Defined by project defaults");
        assertThat(element.taggedValues()).containsEntry("team","Platform").containsEntry("code","B-001");
        executor.execute("s",command);assertThat(executor.revision()).isEqualTo(1);
    }
    @Test void renumberPreservesExistingIdsUnlessExplicitlyIncludedAndOneUndoRestoresAll() {
        var executor=executor();executor.execute("s",create(0,"a",Map.of()));executor.execute("s",create(1,"b",Map.of()));
        var scheme=authoring.save("p",new ProjectAuthoring.Numbering("","Codes",blocks,"tag:code","M-",1,3,false),executor.snapshot());var original=executor.snapshot();
        var operations=authoring.renumber("p",scheme.id(),original,false);executor.executeBatch("s",2,"number",operations);
        assertThat(executor.snapshot().elements().get(1).taggedValues()).containsEntry("code","M-001");assertThat(authoring.renumber("p",scheme.id(),executor.snapshot(),false)).isEmpty();
        executor.undo("s");assertThat(executor.snapshot().elements()).isEqualTo(original.elements());
    }
    @Test void invalidDefaultsAndOptionsAreRejectedAtConfigurationTime() {
        var executor=executor();assertThatThrownBy(() -> authoring.save("p",new ProjectAuthoring.Options(true,true,0,true,1,10))).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> authoring.save("p",new ProjectAuthoring.Defaults("","Bad",blocks,Map.of("isAbstract","bad"),Map.of()),executor.snapshot())).isInstanceOf(ValidationException.class);
        assertThat(authoring.defaults("p")).isEmpty();
    }
    @Test void templateVersionsFreezeConfigurationAndIndependentModels() {
        var executor=executor();executor.execute("s",create(0,"a",Map.of()));authoring.save("p",new ProjectAuthoring.Options(true,false,30,true,2,20));
        var templates=new ProjectTemplates(records);var saved=templates.save("p","Starter",executor.snapshot());authoring.save("p",new ProjectAuthoring.Options(false,false,10,true,1,10));
        templates.copyConfiguration("clone",templates.get("p",saved.id()));assertThat(authoring.options("clone").gridSize()).isEqualTo(30);
        var clone=ProjectTemplates.instantiate(templates.get("p",saved.id()),"Independent",0);assertThat(clone.elements().get(0).name()).isEqualTo("Independent");assertThat(executor.snapshot().elements().get(0).name()).isEqualTo("Project");
        assertThat(templates.save("p","Starter",executor.snapshot()).version()).isEqualTo(2);
    }
}
