package com.scofen.model.core;

import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ModelQueryTest {
    private final ModelElement root = ModelElement.of("root", "Package", "Project", null);
    private final ModelElement pkg = ModelElement.of("pkg", "Package", "Subsystem", "root");
    private final ModelElement first = ModelElement.of("a", "Block", "Drive A", "pkg").withProperty("priority", 2).withTaggedValues(Map.of("status", "ready"));
    private final ModelElement second = ModelElement.of("b", "Block", "Drive B", "root").withProperty("priority", 4);
    private final ModelElement port = ModelElement.of("port", "Port", "Input", "a");
    private ModelSnapshot snapshot() {
        return new ModelSnapshot(7, List.of(root, pkg, first, second, port, ModelElement.of("ext-p", "Block", "System", "root")),
                List.of(Relationship.of("r1", "dependency", "a", "b"), Relationship.of("r2", "dependency", "b", "a")), List.of(), List.of());
    }
    private ModelQuery.Expression expr(String op, String field, Object value) { return new ModelQuery.Expression(op, field, value, null); }
    @Test void scopedTypedConditionsKeepModelOwnershipAndSystemElementsSeparate() {
        var query = new ModelQuery.Spec(List.of("BLOCK"), List.of("pkg"), new ModelQuery.Expression("and", null, null,
                List.of(expr("gte", "priority", 2), expr("eq", "taggedValues.status", "ready"))));
        assertThat(new ModelQuery(snapshot()).run(query, 100).ids()).containsExactly("a");
        assertThat(new ModelQuery(snapshot()).run(ModelQuery.Spec.all(), 100).ids()).doesNotContain("ext-p");
        assertThat(first.ownerId()).isEqualTo("pkg");
    }
    @Test void relationTraversalTerminatesCyclesAndRespectsDepthAndDirection() {
        var query = new ModelQuery.Spec(null, null, expr("eq", "id", "a"), new ModelQuery.Traversal("out", List.of("dependency"), 8, false), null, null, false);
        assertThat(new ModelQuery(snapshot()).run(query, 100).ids()).containsExactly("b");
    }
    @Test void setOperationsAreDeterministic() {
        var left = new ModelQuery.Spec(List.of("Block"), null, null, null, "difference",
                List.of(new ModelQuery.Spec(null, null, expr("eq", "id", "b"))), false);
        assertThat(new ModelQuery(snapshot()).run(left, 100).ids()).containsExactly("a");
    }
    @Test void missingNumericAndCollectionConditionsWork() {
        var engine = new ModelQuery(snapshot());
        assertThat(engine.matches(port, expr("missing", "properties.type", null))).isTrue();
        assertThat(engine.matches(first, expr("lt", "properties.priority", 3))).isTrue();
        assertThat(engine.matches(first, expr("contains", "name", "DRIVE"))).isTrue();
        assertThat(engine.matches(first, expr("eq", "incomingCount", 1))).isTrue();
    }
    @Test void limitsReportTruncationInsteadOfPretendingResultsAreComplete() {
        var result = new ModelQuery(snapshot()).run(ModelQuery.Spec.all(), 2);
        assertThat(result.ids()).hasSize(2); assertThat(result.total()).isEqualTo(5); assertThat(result.truncated()).isTrue();
        assertThat(result.revision()).isEqualTo(7);
    }
    @Test void invalidExpressionsFailEvenOnAnEmptyModelOrShortCircuitedBranch() {
        assertThatThrownBy(() -> new ModelQuery(new ModelSnapshot(0, null, null, null, null)).run(
                new ModelQuery.Spec(null, null, expr("eval", "name", "alert(1)")), 100)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> new ModelQuery(snapshot()).run(new ModelQuery.Spec(null, List.of("missing"), null), 100)).isInstanceOf(ValidationException.class);
    }
    @Test void excessiveNestingIsRejected() {
        ModelQuery.Expression e = expr("exists", "name", null);
        for (int i = 0; i < 18; i++) e = new ModelQuery.Expression("not", null, null, List.of(e));
        var query = new ModelQuery.Spec(null, null, e);
        assertThatThrownBy(() -> new ModelQuery(snapshot()).run(query, 10)).isInstanceOf(ValidationException.class);
    }
}
