package com.scofen.model.core;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class SemanticModelTest {
    @Test void editableTypeAndConjugationDeterminePortCompatibility(){
        var root=ModelElement.of("root","Package","Project",null);var block=ModelElement.of("block","Block","Controller","root");var api=ModelElement.of("api","Interface","Command API","root");var other=ModelElement.of("other","Interface","Other API","root");
        var caller=ModelElement.of("caller","Port","Caller","block").withProperty("type","api").withProperty("isConjugated",true);var provider=ModelElement.of("provider","Port","Provider","block").withProperty("type","api");
        var elements=List.of(root,block,api,other,caller,provider);var relations=List.of(Relationship.of("connector","connector","caller","provider"));var semantic=new SemanticModel(model(elements,relations));assertThat(semantic.portContract("caller").required()).containsExactly("api");assertThat(semantic.portContract("provider").provided()).containsExactly("api");assertThat(semantic.issues()).isEmpty();
        assertThat(new ModelQuery(model(elements,relations)).field(caller,"properties.required")).isEqualTo(List.of("api"));
        var bad=elements.stream().map(e -> e.id().equals("provider")?e.withProperty("type","other"):e).toList();assertThat(new SemanticModel(model(bad,relations)).issues()).extracting(ValidationIssue::code).contains("PORT_CONTRACT");
    }
    @Test void instanceSlotsAndPortUsagesAreCheckedAgainstTheDefiningClassifier(){
        var block=ModelElement.of("b","Block","B",null);var other=ModelElement.of("c","Block","C",null);var feature=ModelElement.of("f","Property","F","b");var port=ModelElement.of("port","Port","Port","b");var part=ModelElement.of("part","Property","Part","c").withProperty("type","b");
        var instance=ModelElement.of("i","InstanceSpecification","I",null).withProperty("classifier",List.of("b"));var slot=ModelElement.of("s","Slot","Slot","i").withProperty("definingFeature","f");var end=ModelElement.of("end","ConnectorEnd","End",null).withProperty("role","port").withProperty("partWithPort","part");
        var valid=List.of(block,other,feature,port,part,instance,slot,end);assertThat(new SemanticModel(model(valid,List.of())).issues()).isEmpty();
        var invalid=valid.stream().map(e -> e.id().equals("part")?e.withProperty("type","c"):e.id().equals("i")?e.withProperty("classifier",List.of("c")):e).toList();assertThat(new SemanticModel(model(invalid,List.of())).issues()).extracting(ValidationIssue::code).contains("SLOT_FEATURE","CONNECTOR_PART_CONTEXT");
    }
    @Test void anExistingImportedErrorDoesNotTurnIntoANewErrorWhenOnlyItsLabelChanges(){
        var bad=ModelElement.of("bad","Property","Original",null).withProperty("type","bad");assertThatCode(() -> SemanticModel.assertTransition(model(List.of(bad),List.of()),model(List.of(bad.withName("Renamed")),List.of()))).doesNotThrowAnyException();
    }
    private ModelSnapshot model(List<ModelElement> elements, List<Relationship> relations) { return new ModelSnapshot(0,elements,relations,List.of(),List.of()); }
    @Test void inheritedMembersAreLiveAndExplicitRedefinitionReplacesOriginal() {
        var base = ModelElement.of("base","Block","Base",null);
        var child = ModelElement.of("child","Block","Child",null);
        var member = ModelElement.of("p","Property","value","base");
        var redefine = ModelElement.of("q","Property","new value","child").withProperty("redefinedProperty",List.of("p"));
        var relations = List.of(Relationship.of("g","generalization","child","base"));
        assertThat(new SemanticModel(model(List.of(base,child,member),relations)).members("child")).extracting(m -> m.element().name()).containsExactly("value");
        var effective = new SemanticModel(model(List.of(base,child,member,redefine),relations));
        assertThat(effective.members("child")).extracting(m -> m.element().id()).containsExactly("q");
        assertThat(effective.issues()).isEmpty();
    }
    @Test void typeMustBeATypeAndInvalidWriteRollsBackEvenWithoutPersistence() {
        var executor = new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(), p -> {});
        executor.repository().load(model(List.of(ModelElement.of("b","Block","B",null),ModelElement.of("p","Property","p","b")),List.of()));
        assertThatThrownBy(() -> executor.execute("test",Command.of("UPDATE_PROPERTY",0,"bad",Map.of("id","p","key","type","value","p"))))
                .isInstanceOf(ValidationException.class).hasMessageContaining("INVALID_TYPE");
        assertThat(executor.revision()).isZero(); assertThat(executor.snapshot().elements().get(1).property("type")).isNull();
    }
    @Test void portContractsAndBindingTypesAreValidated() {
        var a=ModelElement.of("a","Port","A",null).withProperty("required",List.of("i"));
        var b=ModelElement.of("b","Port","B",null);
        var i=ModelElement.of("i","Interface","I",null);
        var r=List.of(Relationship.of("c","connector","a","b"));
        assertThat(new SemanticModel(model(List.of(a,b,i),r)).issues()).extracting(ValidationIssue::code).contains("PORT_CONTRACT");
        assertThat(new SemanticModel(model(List.of(a,b.withProperty("provided",List.of("i")),i),r)).issues()).isEmpty();
    }
    @Test void redefinitionCannotRelaxMultiplicityOrChangeToAnUnrelatedType() {
        var base=ModelElement.of("b","Block","B",null); var child=ModelElement.of("c","Block","C",null);
        var a=ModelElement.of("a","Property","A","b").withProperty("type","b");
        var d=ModelElement.of("d","Property","D","c").withProperty("type","i").withProperty("upper","*").withProperty("redefinedProperty",List.of("a"));
        var i=ModelElement.of("i","Interface","I",null);
        assertThat(new SemanticModel(model(List.of(base,child,a,d,i),List.of(Relationship.of("g","generalization","c","b")))).issues())
                .extracting(ValidationIssue::code).contains("REDEFINITION_TYPE","REDEFINITION_MULTIPLICITY");
    }
}
