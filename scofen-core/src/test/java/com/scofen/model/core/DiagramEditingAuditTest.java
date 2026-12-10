package com.scofen.model.core;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DiagramEditingAuditTest {
    private final CommandExecutor executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), patch -> {});

    private void command(String type, Map<String, Object> payload) {
        executor.execute("tester", Command.of(type, executor.revision(), UUID.randomUUID().toString(), payload));
    }

    private void seed() {
        command("CREATE_ELEMENT", Map.of("id", "root", "type", "Package", "name", "Project", "ownerId", ""));
        for (String id : List.of("a", "b")) {
            command("CREATE_ELEMENT", Map.of("id", id, "type", "Block", "name", id, "ownerId", "root"));
        }
        command("CREATE_RELATIONSHIP", Map.of("id", "r", "type", "association", "sourceId", "a", "targetId", "b"));
        for (String id : List.of("d1", "d2")) {
            command("CREATE_DIAGRAM", Map.of("id", id, "kind", "bdd", "name", id,
                    "ownerId", "root", "elementIds", List.of("a", "b")));
        }
    }

    @Test
    void viewOnlyDeletionPreservesOtherViewsAndUndoRestoresExactNotation() {
        seed();
        command("SET_NOTATIONS", Map.of("items", List.of(Map.of("diagramId", "d1", "elementId", "a",
                "x", 300, "y", 130, "width", 214, "height", 76, "style", Map.of("fill", "#abcdef")))));
        var original = executor.repository().findNotation("n-d1-a").orElseThrow();
        long before = executor.revision();
        command("SET_DIAGRAM_CONTENT", Map.of("diagramId", "d1", "elementIds", List.of("b"),
                "hiddenRelationshipIds", List.of("r")));

        assertThat(executor.revision()).isEqualTo(before + 1);
        assertThat(executor.repository().findElement("a")).isPresent();
        assertThat(executor.repository().findRelationship("r")).isPresent();
        assertThat(executor.repository().findDiagram("d2").orElseThrow().elementIds()).containsExactly("a", "b");
        assertThat(executor.repository().findDiagram("d2").orElseThrow().hiddenRelationshipIds()).isEmpty();
        assertThat(executor.repository().findNotation("n-d1-a")).isEmpty();

        executor.undo("tester");
        assertThat(executor.repository().findNotation("n-d1-a")).contains(original);
        assertThat(executor.repository().findDiagram("d1").orElseThrow().hiddenRelationshipIds()).isEmpty();
        executor.redo("tester");
        assertThat(executor.repository().findDiagram("d1").orElseThrow().hiddenRelationshipIds()).containsExactly("r");
    }

    @Test
    void notationInstancesHaveIndependentGeometryAndAreRestoredExactly() {
        seed();
        String id = "instance-" + UUID.randomUUID();
        String other = "instance-" + UUID.randomUUID();
        command("SET_NOTATION_STYLE", Map.of("items", List.of(Map.of("notationId", "n-d1-a",
                "style", Map.of("positionLocked", "on", "fill", "#abcdef")))));
        var primary = executor.repository().findNotation("n-d1-a").orElseThrow();
        for (String instance : List.of(id, other)) {
            command("CREATE_NOTATION_INSTANCE", Map.of("id", instance, "diagramId", "d1", "elementId", "a",
                    "x", instance.equals(id) ? 400 : 800, "y", 140, "width", 214, "height", 76));
        }
        var sibling = executor.repository().findNotation(other).orElseThrow();
        assertThat(sibling.style()).containsEntry("fill", "#abcdef").doesNotContainKey("positionLocked");
        command("MOVE_NOTATION_INSTANCE", Map.of("id", id, "x", 460, "y", 170, "width", 230, "height", 90));
        var moved = executor.repository().findNotation(id).orElseThrow();
        assertThat(moved.x()).isEqualTo(460);
        assertThat(moved.width()).isEqualTo(230);
        assertThat(executor.repository().findNotation(other)).contains(sibling);
        assertThat(executor.repository().findNotation(primary.id())).contains(primary);
        assertThat(executor.repository().findDiagram("d1").orElseThrow().elementIds()).containsExactly("a", "b");

        command("DELETE_NOTATION_INSTANCE", Map.of("id", id));
        assertThat(executor.repository().findNotation(id)).isEmpty();
        assertThat(executor.repository().findRelationship("r")).isPresent();
        executor.undo("tester");
        assertThat(executor.repository().findNotation(id)).contains(moved);

        command("SET_DIAGRAM_CONTENT", Map.of("diagramId", "d1", "elementIds", List.of("b"),
                "hiddenRelationshipIds", List.of()));
        assertThat(executor.repository().findNotation(id)).isEmpty();
        assertThat(executor.repository().findNotation(other)).isEmpty();
        executor.undo("tester");
        assertThat(executor.repository().findNotation(id)).contains(moved);
        assertThat(executor.repository().findNotation(other)).contains(sibling);

        command("REMOVE_FROM_DIAGRAM", Map.of("diagramId", "d1", "elementId", "a"));
        assertThat(executor.repository().findNotation(id)).isEmpty();
        executor.undo("tester");
        assertThat(executor.repository().findNotation(id)).contains(moved);
    }

    @Test
    void frozenDiagramAndLockedNodeRejectWritesAtTheCommandBoundary() {
        seed();
        var move = Map.<String, Object>of("diagramId", "d1", "elementId", "a", "x", 130, "y", 130);
        command("SET_DIAGRAM_STYLE", Map.of("diagramId", "d1", "style", Map.of("frozen", "on")));
        long frozenRevision = executor.revision();
        assertThatThrownBy(() -> command("MOVE_NOTATION", move)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> command("SET_NOTATIONS", Map.of("routes", List.of(
                Map.of("diagramId", "d1", "relationId", "r", "remove", true))))).isInstanceOf(ValidationException.class);
        assertThat(executor.revision()).isEqualTo(frozenRevision);

        executor.undo("tester");
        command("SET_NOTATION_STYLE", Map.of("items", List.of(Map.of(
                "notationId", "n-d1-a", "style", Map.of("positionLocked", "on")))));
        assertThatThrownBy(() -> command("SET_NOTATIONS", Map.of("items", List.of(move))))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> command("ADD_TO_DIAGRAM", move)).isInstanceOf(ValidationException.class);
        executor.undo("tester");
        command("MOVE_NOTATION", move);
        assertThat(executor.repository().findNotation("n-d1-a").orElseThrow().x()).isEqualTo(130);
    }
}
