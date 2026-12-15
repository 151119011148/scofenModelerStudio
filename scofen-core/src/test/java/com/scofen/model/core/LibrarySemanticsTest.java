package com.scofen.model.core;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class LibrarySemanticsTest {
    @Test void legacyNameApplicationsAndTagRenamesMigrateExplicitlyAndIncompatibleValuesBlock(){
        var elements=List.of(ModelElement.of("root","Package","Root",null),ModelElement.of("p","Profile","Domain","root"),ModelElement.of("s","Stereotype","Safety","p"),ModelElement.of("tag","TagDefinition","Level","s").withProperty(Customization.TAG_TYPE,"STRING"));
        var source=new ModelSnapshot(1,elements,List.of(),List.of(),List.of());var module=new LibrarySemantics.Module("profile","source","v1","p","v1",0,0);var mounted=LibrarySemantics.mount(local(),source,module).snapshot();
        var applied=new ModelSnapshot(2,mounted.elements().stream().map(e -> e.id().equals("system")?e.withStereotypes(List.of("Safety")).withTaggedValues(Map.of("Level","D")):e).toList(),List.of(),List.of(),List.of());
        var renamed=new ModelSnapshot(3,elements.stream().map(e -> e.id().equals("s")?e.withName("SafetyCritical"):e.id().equals("tag")?e.withName("ASIL"):e).toList(),List.of(),List.of(),List.of());var plan=LibrarySemantics.mount(applied,renamed,module);assertThat(plan.uses()).isEmpty();assertThat(plan.snapshot().elements()).anyMatch(e -> e.id().equals("system")&&e.stereotypes().equals(List.of("SafetyCritical"))&&e.taggedValues().equals(Map.of("ASIL","D")));
        var incompatible=new ModelSnapshot(4,renamed.elements().stream().map(e -> e.id().equals("tag")?e.withProperty(Customization.TAG_TYPE,"INTEGER"):e).toList(),List.of(),List.of(),List.of());assertThat(LibrarySemantics.mount(applied,incompatible,module).uses()).anyMatch(s -> s.contains("INTEGER"));assertThat(LibrarySemantics.detach(applied,"profile").uses()).anyMatch(s -> s.contains("Safety"));
    }
    ModelSnapshot local(){return new ModelSnapshot(0,List.of(ModelElement.of("local-root","Package","Consumer",null),ModelElement.of("system","Block","System","local-root"),ModelElement.of("part","Property","part","system")),List.of(),List.of(),List.of());}
    ModelSnapshot source(){return new ModelSnapshot(17,List.of(ModelElement.of("root","Package","Library",null),ModelElement.of("pkg","Package","Shared","root"),ModelElement.of("t","Block","Type","pkg"),ModelElement.of("value","Property","value","t").withProperty("type","external"),ModelElement.of("external","DataType","External type","root"),ModelElement.of("unrelated","Block","Unrelated","root")),List.of(),List.of(),List.of());}
    LibrarySemantics.Module module(String baseline){return new LibrarySemantics.Module("module-a","source",baseline,"pkg",baseline,0,0);}
    @Test void fixedClosureRemapsTypesWithoutImportingSiblingsAndSupportsLocalTypeUse(){
        var plan=LibrarySemantics.mount(local(),source(),module("v1"));var next=plan.snapshot();assertThat(plan.uses()).isEmpty();assertThat(next.elements()).noneMatch(e -> "Unrelated".equals(e.name()));
        var value=next.elements().stream().filter(e -> e.name().equals("value")).findFirst().orElseThrow();assertThat(value.property("type")).isEqualTo(LibrarySemantics.identity("module-a","external"));
        var type=LibrarySemantics.identity("module-a","t");var elements=next.elements().stream().map(e -> e.id().equals("part")?e.withProperty("type",type):e).toList();
        SemanticModel.assertTransition(local(),new ModelSnapshot(0,elements,next.relationships(),List.of(),List.of()));assertThat(LibrarySemantics.modules(next).get(0).baseline()).isEqualTo("v1");
    }
    @Test void upgradeKeepsIdentityAndLocalReferencesWhileRemovalIdentifiesUsers(){
        var v1=LibrarySemantics.mount(local(),source(),module("v1")).snapshot();var type=LibrarySemantics.identity("module-a","t");
        var consumer=new ModelSnapshot(1,v1.elements().stream().map(e -> e.id().equals("part")?e.withProperty("type",type):e).toList(),List.of(),List.of(),List.of());
        var v2source=new ModelSnapshot(18,source().elements().stream().map(e -> e.id().equals("t")?e.withName("Updated type"):e).toList(),List.of(),List.of(),List.of());
        var v2=LibrarySemantics.mount(consumer,v2source,module("v2"));assertThat(v2.uses()).isEmpty();assertThat(v2.snapshot().elements()).anyMatch(e -> e.id().equals(type)&&e.name().equals("Updated type"));assertThat(v2.snapshot().elements()).anyMatch(e -> e.id().equals("part")&&type.equals(e.property("type")));
        var removed=LibrarySemantics.detach(consumer,"module-a");assertThat(removed.uses()).anyMatch(s -> s.contains("part"));assertThat(consumer.elements()).hasSameSizeAs(v1.elements());
        var rollback=LibrarySemantics.mount(v2.snapshot(),source(),module("v1"));assertThat(rollback.snapshot().elements()).anyMatch(e -> e.id().equals(type)&&e.name().equals("Type"));
    }
    @Test void profileUpgradeRetainsLocalApplicationsAndTagsButBlocksDeletingUsedStereotype(){
        var profile=new ModelSnapshot(1,List.of(ModelElement.of("root","Package","Root",null),ModelElement.of("p","Profile","Domain","root"),ModelElement.of("s","Stereotype","Safety","p")),List.of(),List.of(),List.of());
        var module=new LibrarySemantics.Module("profile","source","v1","p","v1",0,0);var mounted=LibrarySemantics.mount(local(),profile,module).snapshot();String stereotype=LibrarySemantics.identity("profile","s");
        var applied=new ModelSnapshot(2,mounted.elements().stream().map(e -> e.id().equals("system")?e.withStereotypes(List.of(stereotype)).withTaggedValues(Map.of("ASIL","D")):e).toList(),List.of(),List.of(),List.of());
        var changed=new ModelSnapshot(3,profile.elements().stream().map(e -> e.id().equals("s")?e.withName("SafetyCritical"):e).toList(),List.of(),List.of(),List.of());
        var upgrade=LibrarySemantics.mount(applied,changed,new LibrarySemantics.Module("profile","source","v2","p","v2",0,0));assertThat(upgrade.uses()).isEmpty();assertThat(upgrade.snapshot().elements()).anyMatch(e -> e.id().equals("system")&&e.stereotypes().equals(List.of(stereotype))&&e.taggedValues().get("ASIL").equals("D"));
        assertThat(LibrarySemantics.detach(applied,"profile").uses()).anyMatch(s -> s.contains("System"));
    }
}
