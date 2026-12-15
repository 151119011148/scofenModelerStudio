package com.scofen.model.core;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class ModelRefactoringTest {
    private final ModelElement root=ModelElement.of("root","Package","Project",null);
    private final ModelElement a=ModelElement.of("a","Class","A","root");
    private final ModelElement b=ModelElement.of("b","Class","B","root");
    private final ModelElement p=ModelElement.of("p","Property","value","a").withProperty("type","b");
    private ModelSnapshot model() {return new ModelSnapshot(5,List.of(root,a,b,p),List.of(Relationship.of("r","association","a","b")),List.of(Diagram.of("d",DiagramKind.CLASS,"Classes","root",List.of("a","b","p"))),List.of(new Notation("n-d-a","d","a",100,100,220,100,Map.of("fill","#123456"))));}
    private ModelRefactoring.Request request(String op,List<String> ids,String target,String type) {return new ModelRefactoring.Request(op,ids,target,type,"Extracted","new");}
    @Test void movePreservesIdsTypesStylesAndCanBeUndoneInOneStep() {
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(), patch -> {});executor.repository().load(model());
        var result=ModelRefactoring.plan(model(),request("move",List.of("p"),"b",null));
        assertThat(result.elements().get(3).ownerId()).isEqualTo("b");assertThat(result.notations()).isEqualTo(model().notations());
        executor.transformSnapshot("s",5,"move",before -> result);executor.undo("s");assertThat(executor.snapshot().elements()).isEqualTo(model().elements());
    }
    @Test void convertPreservesIdentityAndReportsIncompatiblePropertiesAsDifferences() {
        var result=ModelRefactoring.plan(model(),request("convert",List.of("a"),null,"DataType"));
        assertThat(result.elements().get(1).type()).isEqualTo("DataType");assertThat(result.notations()).isEqualTo(model().notations());
    }
    @Test void replaceRemapsRelationsTypedReferencesChildrenAndNotation() {
        var result=ModelRefactoring.plan(model(),request("replace",List.of("a"),"b",null));
        assertThat(result.elements()).extracting(ModelElement::id).doesNotContain("a");
        assertThat(result.elements().stream().filter(e -> e.id().equals("p")).findFirst().orElseThrow().ownerId()).isEqualTo("b");
        assertThat(result.relationships().get(0).sourceId()).isEqualTo("b");assertThat(result.notations().get(0).elementId()).isEqualTo("b");
        assertThat(result.notations().get(0).style()).containsEntry("fill","#123456");
    }
    @Test void extractionBuildsAContainerWithoutDuplicatingSelectedMembers() {
        var result=ModelRefactoring.plan(model(),request("extract",List.of("a","b"),null,"Package"));
        assertThat(result.elements()).hasSize(5);assertThat(result.elements().get(1).ownerId()).isEqualTo("new");assertThat(result.relationships()).isEqualTo(model().relationships());
    }
    @Test void movingIntoDescendantAndConversionWithIllegalChildrenFailBeforeAnyWrite() {
        assertThatThrownBy(() -> ModelRefactoring.plan(model(),request("move",List.of("a"),"p",null))).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> ModelRefactoring.plan(model(),request("convert",List.of("a"),null,"PrimitiveType"))).isInstanceOf(ValidationException.class);
    }
    @Test void flowSplitPreservesGuardAndAddsOneIntermediateNodeToEveryAffectedDiagram() {
        var activity=ModelElement.of("act","Activity","Activity","root");
        var first=ModelElement.of("first","Action","First","act");var last=ModelElement.of("last","Action","Last","act");
        var model=new ModelSnapshot(2,List.of(root,activity,first,last),List.of(Relationship.of("flow","controlFlow","first","last").withProperty("guard","ready")),List.of(Diagram.of("act-d",DiagramKind.ACT,"Activity","act",List.of("first","last"))),List.of());
        var result=ModelRefactoring.plan(model,request("split-flow",List.of("flow"),null,"Action"));
        assertThat(result.relationships()).hasSize(2);assertThat(result.relationships().get(0).property("guard")).isEqualTo("ready");
        assertThat(result.diagrams().get(0).elementIds()).contains("new");assertThat(result.notations().get(0).id()).isEqualTo("n-act-d-new");
    }
    @Test void staleVersionAndLockedPackageRejectBeforeSnapshotCommit() {
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(), patch -> {});executor.repository().load(model());
        var proposed=ModelRefactoring.plan(model(),request("move",List.of("p"),"b",null));
        executor.setWriteGuard((session,before,after,changes) -> {throw new ValidationException("Locked");});
        assertThatThrownBy(() -> executor.previewSnapshot("s",5,proposed)).hasMessage("Locked");
        assertThatThrownBy(() -> executor.restoreSnapshot("s",4,"stale",proposed)).isInstanceOf(RevisionConflictException.class);
        assertThat(executor.snapshot()).isEqualTo(model());
    }
}
