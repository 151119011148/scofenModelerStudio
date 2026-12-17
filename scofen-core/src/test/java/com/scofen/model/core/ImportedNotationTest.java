package com.scofen.model.core;

import com.scofen.model.metamodel.ModelSnapshot;
import com.scofen.model.metamodel.Notation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImportedNotationTest {
    private final CommandExecutor executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), patch -> {});
    private final Notation original = new Notation("uc--a", "uc", "a", 870, 130, 330, 130,
            Map.of("fill", "#E8F1FB", "stroke", "#496982", "fontSize", "14", "fontColor", "#172B3A"));
    private final Notation moved = new Notation("uc--a", "uc", "a", 776, 290, 330, 130, original.style());
    private final Notation instance = new Notation("instance-" + UUID.randomUUID(), "uc", "a", 40, 50, 90, 80, Map.of());
    private final Notation other = new Notation("other-id", "other", "a", 10, 20, 110, 70, Map.of("fill", "#ff0000"));
    private final Map<String, Object> position = Map.of("diagramId", "uc", "elementId", "a", "x", 776, "y", 290);

    private Patch command(String type, Map<String, Object> payload) {
        return executor.execute("tester", Command.of(type, executor.revision(), UUID.randomUUID().toString(), payload));
    }

    @BeforeEach
    void seed() {
        command("CREATE_ELEMENT", Map.of("id", "root", "type", "Package", "name", "Project", "ownerId", ""));
        command("CREATE_ELEMENT", Map.of("id", "a", "type", "UseCase", "name", "Use case", "ownerId", "root"));
        for (String id : List.of("uc", "other")) {
            command("CREATE_DIAGRAM", Map.of("id", id, "kind", "uc", "name", id, "ownerId", "root", "elementIds", List.of("a")));
        }
        load(instance, original, other);
    }

    private void load(Notation... notations) {
        ModelSnapshot s = executor.snapshot();
        executor.repository().load(new ModelSnapshot(s.revision(), s.elements(), s.relationships(), s.diagrams(), List.of(notations)));
    }

    @Test
    void dragIsOneUpdateWithStableIdEvenWhenAnotherViewAndInstanceExist() {
        Patch patch = command("MOVE_NOTATION", position);
        assertThat(patch.changes()).containsExactly(new Change("update", "notation", original.id(), original, moved));
        assertThat(executor.snapshot().notations()).containsExactly(instance, moved, other);
        executor.undo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(instance, original, other);
        executor.redo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(instance, moved, other);
    }

    @Test
    void batchMoveAndResizePreserveStylesAndUndoRestoresBothViews() {
        command("SET_NOTATIONS", Map.of("items", List.of(position,
                Map.of("diagramId", "other", "elementId", "a", "x", 120, "y", 130, "width", 300))));
        assertThat(executor.snapshot().notations()).containsExactly(instance, moved,
                new Notation("other-id", "other", "a", 120, 130, 300, 70, other.style()));
        executor.undo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(instance, original, other);
    }

    @Test
    void droppingExistingElementAgainAndUndoDoesNotRemoveItsSymbol() {
        command("ADD_TO_DIAGRAM", position);
        assertThat(executor.snapshot().notations()).containsExactly(instance, moved, other);
        executor.undo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(instance, original, other);
    }

    @Test
    void fixedImportedNodeCannotBeMovedAndReferenceInheritsItsAppearance() {
        load(new Notation("custom", "uc", "a", 40, 50, 100, 80, Map.of("positionLocked", "on", "fill", "#abcdef")));
        assertThatThrownBy(() -> command("MOVE_NOTATION", position)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> command("SET_NOTATIONS", Map.of("items", List.of(position)))).isInstanceOf(ValidationException.class);
        command("CREATE_NOTATION_INSTANCE", Map.of("id", instance.id(), "diagramId", "uc", "elementId", "a",
                "x", 40, "y", 50, "width", 90, "height", 80));
        assertThat(executor.repository().findNotation(instance.id()).orElseThrow().style()).isEqualTo(Map.of("fill", "#abcdef"));
    }

    @Test
    void loadRecoversPreviouslyMovedSymbolsWithoutTouchingIndependentInstances() {
        Notation fallback = new Notation("n-uc-a", "uc", "a", 776, 290, 168, 84, Map.of());
        Notation layout = new Notation("n-other-a", "other", "a", 30, 50, 110, 70, other.style());
        load(original, other, instance, fallback, layout);
        assertThat(executor.snapshot().notations()).containsExactly(moved,
                new Notation("other-id", "other", "a", 30, 50, 110, 70, other.style()), instance);
        executor.repository().load(executor.snapshot());
        command("MOVE_NOTATION", Map.of("diagramId", "uc", "elementId", "a", "x", 870, "y", 130));
        assertThat(executor.snapshot().notations()).hasSize(3).contains(original, instance);
    }

    @Test
    void undoSymbolRemovalRestoresOriginalIdsForSubsequentDragging() {
        command("REMOVE_FROM_DIAGRAM", Map.of("diagramId", "uc", "elementId", "a"));
        assertThat(executor.snapshot().notations()).containsExactly(other);
        executor.undo("tester");
        assertThat(executor.snapshot().notations()).containsExactlyInAnyOrder(original, instance, other);
        command("MOVE_NOTATION", position);
        assertThat(executor.snapshot().notations()).containsExactlyInAnyOrder(moved, instance, other);
    }

    @Test
    void importingOldDragRecordsProducesOneSymbolInPatchAndRedo() {
        var patch = command("IMPORT_MODEL", Map.of(
                "elements", List.of(Map.of("id", "root", "type", "Package", "name", "Root"),
                        Map.of("id", "a", "type", "UseCase", "name", "Imported", "ownerId", "root")),
                "diagrams", List.of(Map.of("id", "uc", "name", "Diagram", "kind", "uc",
                        "ownerId", "root", "elementIds", List.of("a"))),
                "notations", List.of(
                        Map.of("id", original.id(), "elementId", "a", "diagramId", "uc",
                                "x", 870, "y", 130, "width", 330, "height", 130, "style", original.style()),
                        Map.of("id", "n-uc-a", "elementId", "a", "diagramId", "uc",
                                "x", 776, "y", 290, "width", 168, "height", 84))));
        assertThat(patch.changes()).filteredOn(c -> c.op().equals("add") && c.objectType().equals("notation"))
                .containsExactly(new Change("add", "notation", original.id(), null, moved));
        assertThat(executor.snapshot().notations()).containsExactly(moved);
        executor.undo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(instance, original, other);
        executor.redo("tester");
        assertThat(executor.snapshot().notations()).containsExactly(moved);
    }

    @Test
    void loadDoesNotMergeUnrelatedStylesOrAmbiguousCustomSymbols() {
        Notation custom = new Notation("custom", "uc", "a", 100, 120, 200, 80, Map.of());
        Notation styled = new Notation("n-uc-a", "uc", "a", 120, 130, 168, 84, Map.of("fill", "#ff0000"));
        load(original, styled);
        assertThat(executor.snapshot().notations()).containsExactly(original, styled);
        Notation fallback = new Notation("n-uc-a", "uc", "a", 120, 130, 168, 84, Map.of());
        load(original, custom, fallback);
        assertThat(executor.snapshot().notations()).containsExactly(original, custom, fallback);
        load(fallback, original);
        assertThat(executor.snapshot().notations()).containsExactly(fallback, original);
    }
}
