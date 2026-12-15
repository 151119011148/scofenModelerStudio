package com.scofen.model.xmi;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class ServerRelayoutTest {
    @Test void largeSemanticImportGetsDistinctPositionsPagedViewsAndVisibleRelationships(){
        var elements=new ArrayList<ModelElement>();elements.add(ModelElement.of("root","Package","工程",null));for(int i=0;i<600;i++)elements.add(ModelElement.of("c"+i,"Class","Class "+i,"root"));var edges=List.of(Relationship.of("general","generalization","c0","c1"));
        var result=ServerRelayout.relayout(new ModelSnapshot(0,elements,edges,List.of(),List.of()));var primary=MetamodelRegistry.primaryKind(ElementType.CLASS).orElseThrow();assertThat(result.diagrams().stream().filter(d -> d.kind()==primary)).hasSize(3);assertThat(result.diagrams()).anyMatch(d -> d.relationshipIds().contains("general"));
        for(var diagram:result.diagrams()){var rows=result.notations().stream().filter(n -> n.diagramId().equals(diagram.id())).toList();assertThat(rows.stream().map(n -> n.x()+":"+n.y()).distinct().count()).isEqualTo(rows.size());assertThat(rows).allMatch(n -> n.x()>=0&&n.y()>=0&&n.x()+n.width()<=10000&&n.y()+n.height()<=10000);}
    }
}
