package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ProjectStylesTest {
    private final ProjectRecords records = new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private final ProjectStyles styles = new ProjectStyles(records);
    private final ModelSnapshot model = new ModelSnapshot(4, List.of(ModelElement.of("p", "Package", "Project", null),
            ModelElement.of("a", "Block", "System", "p"), ModelElement.of("b", "Block", "Target", "p")),
            List.of(Relationship.of("r", "dependency", "a", "b")),
            List.of(Diagram.of("d", DiagramKind.BDD, "Structure", "p", List.of("a", "b"))), List.of());
    private ProjectStyles.Definition style(String name, String target, String parent, Map<String,String> values, int priority) {
        return styles.save("p", new ProjectStyles.Definition("", name, target, parent, ModelQuery.Spec.all(), values, priority, true), model);
    }
    @Test void inheritsWithoutChangingCanonicalNotationsAndHigherPriorityWins() {
        var parent = style("Base", "node", "", Map.of("fill", "#123456", "fontSize", "16"), 0);
        style("Child", "node", parent.id(), Map.of("fill", "#abcdef"), 10);
        assertThat(styles.resolve("p", model).nodes().get("a")).containsEntry("fill", "#abcdef").containsEntry("fontSize", "16");
        assertThat(model.notations()).isEmpty();
        assertThat(styles.resolve("other", model).nodes()).isEmpty();
        assertThatThrownBy(() -> styles.remove("p", parent.id())).isInstanceOf(ValidationException.class);
    }
    @Test void resolvesConditionsOnNodesEdgesAndFrames() {
        var condition = new ModelQuery.Spec(List.of("Block"), null, new ModelQuery.Expression("eq", "name", "System", null));
        styles.save("p", new ProjectStyles.Definition("", "Only System", "node", "", condition, Map.of("fontColor", "#112233"), 0, true), model);
        style("Edges", "edge", "", Map.of("lineColor", "#223344"), 0);
        style("Frames", "frame", "", Map.of("frameFontSize", "18"), 0);
        var result = styles.resolve("p", model);
        assertThat(result.nodes()).containsOnlyKeys("a");
        assertThat(result.edges().get("r")).containsEntry("lineColor", "#223344");
        assertThat(result.frames().get("d")).containsEntry("frameFontSize", "18");
    }
    @Test void frozenConfigurationRemainsIndependentOfLaterEdits() {
        var definition = style("Base", "node", "", Map.of("fill", "#123456"), 0);
        var frozen = ProjectConfigurationSnapshot.capture(records, "p");
        styles.save("p", new ProjectStyles.Definition(definition.id(), "Base", "node", "", null, Map.of("fill", "#abcdef"), 0, true), model);
        assertThat(styles.resolve(model, ProjectConfigurationSnapshot.values(frozen, ProjectStyles.KIND, ProjectStyles.Definition.class)).nodes().get("a"))
                .containsEntry("fill", "#123456");
    }
    @Test void rejectsCyclesUnsafeValuesAndInvalidParentsAtomically() {
        var parent = style("Base", "node", "", Map.of("fontSize", "16"), 0);
        var child = style("Child", "node", parent.id(), Map.of("fontWeight", "bold"), 1);
        assertThatThrownBy(() -> styles.save("p", new ProjectStyles.Definition(parent.id(), "Base", "node", child.id(), null, Map.of(), 0, true), model)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> style("Unsafe", "node", "", Map.of("fill", "url(http://invalid)"), 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> style("Bad parent", "edge", parent.id(), Map.of(), 0)).isInstanceOf(ValidationException.class);
        assertThat(styles.list("p")).hasSize(2);
    }
}
