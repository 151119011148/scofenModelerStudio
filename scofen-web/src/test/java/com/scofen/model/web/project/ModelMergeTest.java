package com.scofen.model.web.project;

import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ModelMergeTest {
    @Test void frozenIntegerAndLiveLongDoNotInventConflictsIncludingInsideArrays() {
        var base=ModelElement.of("requirement","Requirement","规范","root").withProperty("reqif:attributes",Map.of("count",3)).withProperty("reqif:document",List.of(Map.of("count",3)));
        var target=base.withDocumentation("父工程修改").withProperty("reqif:attributes",Map.of("count",3L)).withProperty("reqif:document",List.of(Map.of("count",3L)));
        var branch=base.withProperty("reqif:attributes",Map.of("count",7L)).withProperty("reqif:document",List.of(Map.of("count",7L)));
        var result=ModelMerge.merge(model(base),model(target),model(branch),Map.of(),"");
        assertThat(result.conflicts()).isEmpty();
        var merged=result.snapshot().elements().get(0);assertThat(merged.documentation()).isEqualTo("父工程修改");
        assertThat(((Number)((Map<?,?>)merged.property("reqif:attributes")).get("count")).longValue()).isEqualTo(7L);
        // Numeric value changes are still genuine conflicts, independent of the JVM number class.
        assertThat(ModelMerge.merge(model(base),model(target.withProperty("reqif:attributes",Map.of("count",9L))),model(branch),Map.of(),"").conflicts()).anyMatch(c -> c.field().endsWith("/count"));
    }
    private final ModelElement block = ModelElement.of("block", "Block", "Baseline", "root");
    private ModelSnapshot model(ModelElement... elements) { return new ModelSnapshot(1, List.of(elements), List.of(), List.of(), List.of()); }

    @Test void independentFieldsAndNestedPropertiesMergeWithoutConflict() {
        var base = block.withProperty("taggedValues", Map.of("a", "0", "b", "0"));
        var target = base.withName("Renamed").withTaggedValues(Map.of("a", "target", "b", "0"));
        var branch = base.withDocumentation("New documentation").withTaggedValues(Map.of("a", "0", "b", "branch"));
        var result = ModelMerge.merge(model(base), model(target), model(branch), Map.of(), "");
        assertThat(result.conflicts()).isEmpty();
        var merged = result.snapshot().elements().get(0);
        assertThat(merged.name()).isEqualTo("Renamed");
        assertThat(merged.documentation()).isEqualTo("New documentation");
        assertThat(merged.taggedValues()).containsEntry("a", "target").containsEntry("b", "branch");
    }

    @Test void everyFieldCanChooseItsOwnSideWithoutLosingOtherEdits() {
        var target = block.withName("Target").withDocumentation("Target document").withProperty("isAbstract", true);
        var branch = block.withName("Branch").withDocumentation("Branch document").withProperty("visibility", "public");
        var preview = ModelMerge.merge(model(block), model(target), model(branch), Map.of(), "");
        assertThat(preview.conflicts()).extracting(ModelMerge.Conflict::field).containsExactly("/documentation", "/name");
        var result = ModelMerge.merge(model(block), model(target), model(branch),
                Map.of("element/block/name", "branch", "element/block/documentation", "target"), "");
        var merged = result.snapshot().elements().get(0);
        assertThat(merged.name()).isEqualTo("Branch");
        assertThat(merged.documentation()).isEqualTo("Target document");
        assertThat(merged.properties()).containsEntry("isAbstract", true).containsEntry("visibility", "public");
    }

    @Test void deleteVersusEditHasOneExplicitObjectConflict() {
        var preview = ModelMerge.merge(model(block), model(), model(block.withName("Edited")), Map.of(), "");
        assertThat(preview.conflicts()).hasSize(1);
        assertThat(preview.conflicts().get(0).targetPresent()).isFalse();
        assertThat(preview.snapshot().elements()).isEmpty();
        var result = ModelMerge.merge(model(block), model(), model(block.withName("Edited")), Map.of("element/block", "branch"), "");
        assertThat(result.snapshot().elements()).extracting(ModelElement::name).containsExactly("Edited");
    }

    @Test void concurrentCreatesDoNotSilentlyCombineDifferentObjects() {
        var result = ModelMerge.merge(model(), model(block), model(block.withName("Unrelated creation")), Map.of(), "");
        assertThat(result.conflicts()).hasSize(1);
        assertThat(result.conflicts().get(0).field()).isEmpty();
    }

    @Test void propertyRemovalAndChangeUseEscapedConflictKeys() {
        var base = block.withProperty("style:d/a", Map.of("fill", "#ffffff"));
        var target = block;
        var branch = block.withProperty("style:d/a", Map.of("fill", "#000000"));
        var preview = ModelMerge.merge(model(base), model(target), model(branch), Map.of(), "");
        String key = preview.conflicts().get(0).key();
        assertThat(key).isEqualTo("element/block/properties/style:d~1a");
        assertThat(ModelMerge.merge(model(base), model(target), model(branch), Map.of(key, "target"), "").snapshot()
                .elements().get(0).properties()).doesNotContainKey("style:d/a");
    }

    @Test void notationGeometryAndStyleChangesMergeAndAppearInStructuredDiff() {
        var base = new Notation("n", "d", "block", 10, 20, 100, 80, Map.of("fill", "#ffffff"));
        var moved = new Notation("n", "d", "block", 60, 20, 100, 80, base.style());
        var styled = new Notation("n", "d", "block", 10, 20, 100, 80, Map.of("fill", "#000000"));
        var a = new ModelSnapshot(1, List.of(block), List.of(), List.of(), List.of(base));
        var b = new ModelSnapshot(2, List.of(block), List.of(), List.of(), List.of(moved));
        var c = new ModelSnapshot(3, List.of(block), List.of(), List.of(), List.of(styled));
        var result = ModelMerge.merge(a, b, c, Map.of(), "");
        assertThat(result.conflicts()).isEmpty();
        assertThat(result.snapshot().notations().get(0).x()).isEqualTo(60);
        assertThat(result.snapshot().notations().get(0).style()).containsEntry("fill", "#000000");
        assertThat(ProjectAnalysis.diff(a, result.snapshot())).extracting(ProjectAnalysis.Difference::field).containsExactly("style", "x");
    }

    @Test void unchangedBranchNeverResurrectsDeletedTargetObjects() {
        assertThat(ModelMerge.merge(model(block), model(), model(block), Map.of(), "").snapshot().elements()).isEmpty();
    }

    @Test void staleAndInvalidChoicesAreRejected() {
        assertThatThrownBy(() -> ModelMerge.merge(model(block), model(block), model(block), Map.of("element/stale", "branch"), ""))
                .isInstanceOf(ValidationException.class).hasMessageContaining("过期");
        assertThatThrownBy(() -> ModelMerge.merge(model(block), model(block), model(block), Map.of("element/block", "custom"), ""))
                .isInstanceOf(ValidationException.class);
    }
}
