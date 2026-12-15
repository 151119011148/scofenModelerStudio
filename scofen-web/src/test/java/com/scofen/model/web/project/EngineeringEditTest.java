package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class EngineeringEditTest {
    private final List<Patch> published = new ArrayList<>();
    private final CommandExecutor executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), published::add);
    private void seed() {
        executor.repository().load(new ModelSnapshot(3, List.of(ModelElement.of("root", "Package", "Root", null),
                ModelElement.of("a", "Block", "First", "root"), ModelElement.of("b", "Block", "Second", "root")), List.of(), List.of(), List.of()));
    }
    @Test void previewIsReadOnlyAndCommitAndUndoAreAtomic() {
        seed(); var before = executor.snapshot();
        var edits = EngineeringEditController.operations(new EngineeringEditController.Edit(3, UUID.randomUUID().toString(), List.of(
                new EngineeringEditController.Cell("a", "name", "First edited"), new EngineeringEditController.Cell("b", "isAbstract", true))));
        var preview = executor.previewBatch("editor/session", 3, edits);
        assertThat(preview.elements().get(1).name()).isEqualTo("First edited");
        assertThat(executor.snapshot()).isEqualTo(before); assertThat(published).isEmpty();
        executor.executeBatch("editor/session", 3, "batch", edits);
        assertThat(executor.revision()).isEqualTo(4); assertThat(published).hasSize(1);
        executor.undo("editor/session"); assertThat(executor.snapshot().elements()).isEqualTo(before.elements());
    }
    @Test void oneInvalidCellRejectsTheWholeBatchAndPreviewChecksEditPolicies() {
        seed(); var before = executor.snapshot();
        var invalid = EngineeringEditController.operations(new EngineeringEditController.Edit(3, "preview", List.of(
                new EngineeringEditController.Cell("a", "name", "Valid"), new EngineeringEditController.Cell("b", "visibility", "invalid"))));
        assertThatThrownBy(() -> executor.previewBatch("editor/session", 3, invalid)).isInstanceOf(ValidationException.class);
        assertThat(executor.snapshot()).isEqualTo(before);
        executor.setWriteGuard((session, old, next, changes) -> { throw new ValidationException("Locked"); });
        var valid = EngineeringEditController.operations(new EngineeringEditController.Edit(3, "preview", List.of(new EngineeringEditController.Cell("a", "name", "Edited"))));
        assertThatThrownBy(() -> executor.previewBatch("editor/session", 3, valid)).hasMessage("Locked");
        assertThat(executor.snapshot()).isEqualTo(before); assertThat(published).isEmpty();
    }
    @Test void versionConflictKeepsTheDraftFromOverwritingANewerEdit() {
        seed();
        var edits = EngineeringEditController.operations(new EngineeringEditController.Edit(3, "draft", List.of(new EngineeringEditController.Cell("a", "name", "Draft"))));
        executor.execute("other/session", Command.of("RENAME_ELEMENT", 3, "newer", Map.of("id", "a", "name", "Concurrent edit")));
        assertThatThrownBy(() -> executor.previewBatch("editor/session", 3, edits)).isInstanceOf(RevisionConflictException.class);
        assertThat(executor.repository().findElement("a").orElseThrow().name()).isEqualTo("Concurrent edit");
    }
}
