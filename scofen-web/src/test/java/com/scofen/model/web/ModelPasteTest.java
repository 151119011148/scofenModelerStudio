package com.scofen.model.web;

import com.scofen.model.core.*;
import com.scofen.model.web.api.CommandRequest;
import com.scofen.model.web.api.ModelController;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.*;

class ModelPasteTest {
    private CommandExecutor executor;
    private ModelController controller;
    private final List<Patch> patches = new ArrayList<>();
    private int sequence;

    @BeforeEach void setup() {
        executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), patches::add);
        controller = new ModelController(executor, null, null);
        post("CREATE_ELEMENT", Map.of("id", "root", "type", "Package", "name", "Root"));
        post("CREATE_ELEMENT", Map.of("id", "target", "type", "Package", "name", "Target", "ownerId", "root"));
    }
    private Patch post(String type, Map<String, Object> payload) {
        return controller.commands(new CommandRequest(type, payload, executor.revision(), "paste-" + ++sequence), "session");
    }
    private static Map<String, Object> op(String type, Map<String, Object> payload) {
        return Map.of("type", type, "payload", payload);
    }
    private static Map<String, Object> element(String id, String type, String owner, Map<String, Object> properties) {
        return Map.of("id", id, "type", type, "ownerId", owner, "name", id, "properties", properties);
    }
    private List<Map<String, Object>> clonePackage() {
        return List.of(
            op("CREATE_ELEMENTS", Map.of("elements", List.of(
                element("part-copy", "PartProperty", "a-copy", Map.of("type", "b-copy")),
                element("a-copy", "Block", "package-copy", Map.of()),
                element("b-copy", "Block", "package-copy", Map.of()),
                element("package-copy", "Package", "target", Map.of())
            ))),
            op("CREATE_RELATIONSHIP", Map.of("id", "relation-copy", "type", "association",
                "sourceId", "a-copy", "targetId", "b-copy", "ownerId", "package-copy",
                "taggedValues", Map.of("custom", "metadata"), "properties", Map.of(
                    "route:view-copy", List.of(Map.of("x", 160, "y", 90), Map.of("x", 300, "y", 90)),
                    "style:view-copy", Map.of("stroke", "#123456")))),
            op("CREATE_DIAGRAM", Map.of("id", "view-copy", "kind", "bdd", "name", "View",
                "ownerId", "package-copy", "elementIds", List.of(), "relationshipIds", List.of("relation-copy"))),
            op("SET_DIAGRAM_CONTENT", Map.of("diagramId", "view-copy", "elementIds", List.of("a-copy", "b-copy"),
                "hiddenRelationshipIds", List.of("relation-copy"), "notations", List.of(
                    Map.of("elementId", "a-copy", "x", 20, "y", 30, "width", 140, "height", 120,
                        "style", Map.of("fill", "#123456", "shapeVariant", "database")),
                    Map.of("elementId", "b-copy", "x", 300, "y", 30, "width", 180, "height", 120,
                        "style", Map.of("fontSize", "18"))
                ))),
            op("SET_DIAGRAM_STYLE", Map.of("diagramId", "view-copy", "style", Map.of("frame", "off")))
        );
    }

    @Test void entirePackagePastePublishesOnceAndUndoesAndRedoesWithoutResidue() {
        var before = executor.snapshot();
        long revision = executor.revision();
        int published = patches.size();
        post("PASTE_MODEL", Map.of("operations", clonePackage()));
        assertThat(executor.revision()).isEqualTo(revision + 1);
        assertThat(patches).hasSize(published + 1);
        var clone = executor.snapshot();
        assertThat(clone.elements()).filteredOn(e -> e.id().equals("part-copy"))
                .singleElement().satisfies(e -> assertThat(e.properties()).containsEntry("type", "b-copy"));
        assertThat(clone.diagrams()).singleElement().satisfies(d -> {
            assertThat(d.ownerId()).isEqualTo("package-copy");
            assertThat(d.relationshipIds()).containsExactly("relation-copy");
            assertThat(d.hiddenRelationshipIds()).containsExactly("relation-copy");
            assertThat(d.style()).containsEntry("frame", "off");
        });
        assertThat(clone.relationships()).singleElement().satisfies(r -> {
            assertThat(r.ownerId()).isEqualTo("package-copy");
            assertThat(r.taggedValues()).containsEntry("custom", "metadata");
        });
        assertThat(clone.notations()).filteredOn(n -> n.elementId().equals("a-copy"))
                .singleElement().satisfies(n -> {
                    assertThat(n.width()).isEqualTo(140);
                    assertThat(n.style()).containsEntry("fill", "#123456").containsEntry("shapeVariant", "database");
                });
        executor.undo("session");
        assertThat(executor.snapshot().elements()).isEqualTo(before.elements());
        assertThat(executor.snapshot().diagrams()).isEqualTo(before.diagrams());
        assertThat(executor.snapshot().relationships()).isEqualTo(before.relationships());
        assertThat(executor.snapshot().notations()).isEqualTo(before.notations());
        executor.redo("session");
        assertThat(executor.snapshot().elements()).isEqualTo(clone.elements());
        assertThat(executor.snapshot().diagrams()).isEqualTo(clone.diagrams());
        assertThat(executor.snapshot().notations()).isEqualTo(clone.notations());
    }

    @Test void lateFailureDoesNotLeaveAnyPartOfThePastedPackage() {
        var before = executor.snapshot();
        var operations = new ArrayList<>(clonePackage());
        operations.add(op("SET_DIAGRAM_STYLE", Map.of("diagramId", "view-copy", "style", Map.of("fill", "unsafe(color)"))));
        assertThatThrownBy(() -> post("PASTE_MODEL", Map.of("operations", operations))).isInstanceOf(ValidationException.class);
        assertThat(executor.snapshot()).isEqualTo(before);
    }

    @Test void pasteCannotOverwriteExistingIdsOrBypassContainmentAndReferenceValidation() {
        var before = executor.snapshot();
        for (var rows : List.of(
            List.of(element("root", "Package", "", Map.of())),
            List.of(element("copy", "PartProperty", "target", Map.of())),
            List.of(element("a", "Block", "target", Map.of()), element("field", "PartProperty", "a", Map.of("type", "missing"))),
            List.of(element("cycle-a", "Package", "cycle-b", Map.of()), element("cycle-b", "Package", "cycle-a", Map.of()))
        )) {
            assertThatThrownBy(() -> post("PASTE_MODEL", Map.of("operations", List.of(op("CREATE_ELEMENTS", Map.of("elements", rows))))))
                    .isInstanceOf(ValidationException.class);
            assertThat(executor.snapshot()).isEqualTo(before);
        }
    }

    @Test void destructiveOrMalformedOperationsAreRejected() {
        var before = executor.snapshot();
        for (Object operations : List.of("invalid", List.of("invalid"),
                List.of(op("DELETE_ELEMENT", Map.of("id", "root"))),
                List.of(op("APPLY_PREPARED_SNAPSHOT", Map.of())),
                List.of(op("UPDATE_PROPERTY", Map.of("id", "root", "key", "name", "value", "renamed"))))) {
            assertThatThrownBy(() -> post("PASTE_MODEL", Map.of("operations", operations))).isInstanceOf(ValidationException.class);
            assertThat(executor.snapshot()).isEqualTo(before);
        }
    }

    @Test void frozenCanvasRejectsAnEntirePasteWithoutChangingTheModel() {
        post("CREATE_DIAGRAM", Map.of("id", "frozen", "kind", "bdd", "name", "Frozen", "elementIds", List.of()));
        post("SET_DIAGRAM_STYLE", Map.of("diagramId", "frozen", "style", Map.of("frozen", "on")));
        var before = executor.snapshot();
        assertThatThrownBy(() -> post("PASTE_MODEL", Map.of("operations", List.of(
                op("CREATE_ELEMENTS", Map.of("elements", List.of(element("temporary", "Block", "target", Map.of())))),
                op("SET_DIAGRAM_CONTENT", Map.of("diagramId", "frozen", "elementIds", List.of("temporary")))
        )))).isInstanceOf(ValidationException.class);
        assertThat(executor.snapshot()).isEqualTo(before);
    }
}
