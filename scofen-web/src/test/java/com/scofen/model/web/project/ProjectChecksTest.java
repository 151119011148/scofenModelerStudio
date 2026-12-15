package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.auth.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ProjectChecksTest {
    private final ProjectRecords records = new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private final ProjectQueries queries = new ProjectQueries(records);
    private final ProjectChecks checks = new ProjectChecks(records);
    private final ProjectWorkflow workflow = new ProjectWorkflow(records);
    private final ModelElement port = ModelElement.of("port", "Port", "Input", "block");
    private final ModelQuery.Spec ports = new ModelQuery.Spec(List.of("Port"), null, null);
    private ModelSnapshot model(ModelElement selectedPort) {
        return new ModelSnapshot(3, List.of(ModelElement.of("root", "Package", "Project", null),
                ModelElement.of("block", "Block", "System", "root"), selectedPort), List.of(), List.of(), List.of());
    }
    private ProjectChecks.Rule rule() {
        return checks.save("p", new ProjectChecks.Rule("", "Port name", ports,
                new ModelQuery.Expression("contains", "name", "Ready", null), "error", "Name must contain Ready", true,
                new ProjectChecks.Fix("name", "Ready input")), model(port));
    }

    @Test void dynamicCollectionAndStaticBookmarksNeverChangeOwnership() {
        var saved = queries.save("p", new ProjectQueries.Definition("", "Ports", ports), model(port));
        var group = queries.save("p", new ProjectQueries.Collection("", "Bookmarks", saved.id(), List.of("block")), model(port));
        assertThat(queries.members("p", group.id(), model(port), 100).result().ids()).containsExactly("block", "port");
        assertThat(port.ownerId()).isEqualTo("block");
        assertThatThrownBy(() -> queries.removeQuery("p", saved.id())).isInstanceOf(ValidationException.class);
        assertThat(queries.queries("other")).isEmpty();
    }

    @Test void ruleFailurePreventsBaselinePublicationAndSuppressionIsBoundToRuleAndObjectContent() {
        var rule = rule();
        var principal = new AuthService.Principal("owner", "Owner", false, Set.of(), Set.of());
        assertThat(checks.check("p", model(port)).findings()).hasSize(1);
        assertThatThrownBy(() -> workflow.publish("p", model(port), principal, "Rejected", ""))
                .isInstanceOf(ValidationException.class).hasMessageContaining("自定义规则");
        checks.suppress("p", model(port), rule.id(), port.id(), "Accepted for prototype", "owner");
        var baseline = workflow.publish("p", model(port), principal, "Accepted", "");
        assertThat(workflow.baseline("p", baseline.id()).configuration()).containsKey(ProjectChecks.RULE);
        assertThat(checks.check("p", model(port)).findings().get(0).suppression()).isNotNull();
        assertThat(checks.check("p", model(port.withName("Changed"))).findings().get(0).suppression()).isNull();
        assertThatThrownBy(() -> checks.suppress("p", model(port), rule.id(), port.id(), "ok", "owner")).isInstanceOf(ValidationException.class);
    }

    @Test void ruleRepairUsesNormalAtomicCommandsAndUndo() {
        var saved = rule();
        var executor = new CommandExecutor(new InMemoryModelRepository(), new ValidationEngine(), patch -> {});
        executor.repository().load(model(port));
        var commands = checks.repair("p", executor.snapshot(), saved.id(), List.of("port"));
        executor.executeBatch("owner/session", 3, "repair", commands);
        assertThat(executor.revision()).isEqualTo(4);
        assertThat(checks.check("p", executor.snapshot()).findings()).isEmpty();
        executor.undo("owner/session");
        assertThat(executor.repository().findElement("port").orElseThrow().name()).isEqualTo("Input");
    }

    @Test void baselineMetricsUseFrozenDefinitionsAfterLiveDefinitionChanges() {
        var first = checks.save("p", new ProjectChecks.Metric("", "Port count", ports, "count", "", 0d, 2d), model(port));
        var principal = new AuthService.Principal("owner", "Owner", false, Set.of(), Set.of());
        var baseline = workflow.baseline("p", workflow.publish("p", model(port), principal, "v1", "").id());
        checks.save("p", new ProjectChecks.Metric(first.id(), "Live blocks", new ModelQuery.Spec(List.of("Block"), null, null), "count", "", 5d, null), model(port));
        var frozen = ProjectConfigurationSnapshot.values(baseline.configuration(), ProjectChecks.METRIC, ProjectChecks.Metric.class);
        assertThat(checks.evaluate(baseline.snapshot(), frozen).get(0).name()).isEqualTo("Port count");
        assertThat(checks.evaluate(baseline.snapshot(), frozen).get(0).withinLimits()).isTrue();
        assertThat(checks.evaluate(model(port), checks.metrics("p")).get(0).withinLimits()).isFalse();
    }

    @Test void metricReportsMissingValuesAndNeverProducesNaN() {
        var metric = new ProjectChecks.Metric("m", "Mass", ports, "avg", "properties.mass", null, null);
        var empty = checks.evaluate(model(port), List.of(metric)).get(0);
        assertThat(empty.value()).isNull(); assertThat(empty.missing()).isEqualTo(1);
        assertThat(checks.evaluate(model(port.withProperty("mass", 12.5)), List.of(metric)).get(0).value()).isEqualTo(12.5);
    }
}
