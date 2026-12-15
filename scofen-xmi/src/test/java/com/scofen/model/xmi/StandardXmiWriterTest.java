package com.scofen.model.xmi;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class StandardXmiWriterTest {
    @org.junit.jupiter.api.Test void userProfileHasStandardExtensionsTypedTagsAndQualifiedApplications(){
        var root=ModelElement.of("root","Package","工程",null);var profile=ModelElement.of("profile","Profile","Engineering","root").withProperty("URI","urn:test:engineering");
        var stereotype=ModelElement.of("stereo","Stereotype","SafetyItem","profile");
        var tag=ModelElement.of("tag","TagDefinition","severity","stereo").withProperty("custom:tagType","ENUM").withProperty("custom:options",List.of("低","高")).withProperty("custom:required","true");
        var element=ModelElement.of("class","Class","Controller","root").withStereotypes(List.of("SafetyItem")).withTaggedValues(Map.of("severity","高"));
        var written=StandardXmiWriter.write(new ModelSnapshot(0,List.of(root,profile,stereotype,tag,element),List.of(),List.of(),List.of()));
        assertThat(written.bundle().semantic()).contains("uml:ExtensionEnd","base_Class","urn:test:engineering","severity=\"高\"");
        var read=StandardXmiReader.read(new StandardXmiReader.Input("model.xmi",List.of(new StandardXmiReader.File("model.xmi",written.bundle().semantic())),Map.of()));
        assertThat(read.snapshot().elements()).anyMatch(e -> e.id().equals("class")&&e.stereotypes().contains("SafetyItem")&&e.taggedValues().get("severity").equals("高"));
        assertThat(read.snapshot().elements()).anyMatch(e -> e.id().equals("tag")&&e.type().equals("TagDefinition")&&"ENUM".equals(e.property("custom:tagType"))&&List.of("低","高").equals(e.property("custom:options"))&&"true".equals(e.property("custom:required")));
    }
    ModelSnapshot model(){return new ModelSnapshot(17,List.of(ModelElement.of("root","Package","Project",null),ModelElement.of("a","Block","A","root"),ModelElement.of("b","Class","B","root"),ModelElement.of("p","Property","part","a").withProperty("type","b").withProperty("upper","*"),ModelElement.of("inner","Model","Nested model","root")),List.of(Relationship.of("g","generalization","a","b"),Relationship.of("assoc","association","a","b").withProperty("sourceRole","source").withProperty("targetMultiplicity","0..*")),List.of(new Diagram("d",DiagramKind.BDD,"Diagram","root",List.of("a","b"),List.of("g","assoc"))),List.of(new Notation("n-d-a","d","a",20,30,200,80,Map.of("fill","#ABCDEF"))));}
    @Test void standardOwnershipAndBinaryRelationsAreReadableWithoutScofenExtensions(){
        var result=StandardXmiWriter.write(model());String xml=result.bundle().semantic();assertThat(xml).contains("packagedElement").contains("ownedAttribute").contains("memberEnd=").contains("general=\"b\"").contains("base_Class=\"a\"").contains("sysml:Block");
        var read=StandardXmiReader.read(new StandardXmiReader.Input("model.xmi",List.of(new StandardXmiReader.File("model.xmi",xml)),Map.of()));assertThat(read.snapshot().elements()).anyMatch(e -> e.id().equals("a")&&e.type().equals("Block"));assertThat(read.snapshot().elements()).anyMatch(e -> e.id().equals("p")&&e.property("type").equals("b"));assertThat(read.snapshot().relationships()).anyMatch(r -> r.id().equals("g")&&r.type().equals("generalization"));assertThat(read.snapshot().relationships()).anyMatch(r -> r.id().equals("assoc")&&r.sourceId().equals("a")&&r.targetId().equals("b"));
    }
    @Test void localExtensionAndSidecarPreservePropertiesStylesAndNestedModelRoot(){
        var original=model();var written=StandardXmiWriter.write(original);var read=new UmlXmiAdapter().importModel(written.bundle());assertThat(read.elements()).hasSameSizeAs(original.elements());assertThat(read.elements()).anyMatch(e -> e.id().equals("root")&&e.type().equals("Package"));assertThat(read.elements()).anyMatch(e -> e.id().equals("p")&&e.properties().equals(original.elements().get(3).properties()));assertThat(read.relationships()).containsExactlyInAnyOrderElementsOf(original.relationships());assertThat(read.notations()).containsExactlyElementsOf(original.notations());assertThat(read.diagrams()).containsExactlyElementsOf(original.diagrams());assertThat(written.audit().items()).anyMatch(i -> i.feature().equals("diagram-notation")&&i.status().equals("degraded"));
    }
}
