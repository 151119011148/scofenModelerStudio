package com.scofen.model.web.project;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

/** User rules and metrics execute the same query representation as saved views. */
@Component
final class ProjectChecks {
    static final String RULE = "engineering-rule", SUPPRESSION = "engineering-suppression", METRIC = "engineering-metric";
    record Fix(String property, Object value) {}
    record Rule(String id, String name, ModelQuery.Spec scope, ModelQuery.Expression assertion,
                String severity, String message, boolean enabled, Fix fix) {}
    record Suppression(String ruleId, String elementId, String reason, String actor, String at, String fingerprint) {}
    record Finding(String ruleId, ValidationIssue issue, String fingerprint, Suppression suppression, Fix fix) {}
    record Report(long revision, List<Finding> findings) {}
    record Metric(String id, String name, ModelQuery.Spec scope, String operation, String field, Double minimum, Double maximum) {}
    record MetricValue(String id, String name, Double value, int samples, int missing, boolean withinLimits) {}
    private static final ObjectMapper JSON = new ObjectMapper().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);
    private final ProjectRecords records;
    ProjectChecks(ProjectRecords records) { this.records = records; }

    List<Rule> rules(String project) { return records.list(project, RULE, Rule.class).stream().sorted(Comparator.comparing(Rule::name)).toList(); }
    List<Metric> metrics(String project) { return records.list(project, METRIC, Metric.class).stream().sorted(Comparator.comparing(Metric::name)).toList(); }
    Rule save(String project, Rule input, ModelSnapshot model) {
        if (input == null || input.assertion() == null || !Set.of("info", "warning", "error").contains(Objects.toString(input.severity(), ""))) throw new ValidationException("请指定规则条件和严重度");
        if (input.message() == null || input.message().isBlank() || input.message().length() > 1000) throw new ValidationException("请填写规则说明（最多 1000 字）");
        if (rules(project).size() >= 100 && (input.id() == null || input.id().isBlank())) throw new ValidationException("规则数量已达 100 项，请合并重复规则");
        ModelQuery.validateExpression(input.assertion(), 0);
        new ModelQuery(model).run(input.scope(), 1);
        if (input.fix() != null && (input.fix().property() == null || input.fix().property().startsWith("route:")
                || input.fix().property().startsWith("style:") || Set.of("id", "type", "ownerId", "stereotypes", "taggedValues").contains(input.fix().property()))) {
            throw new ValidationException("规则修复只能修改可编辑的普通模型属性");
        }
        var saved = new Rule(ProjectQueries.identifier(input.id()), ProjectQueries.name(input.name()), input.scope(), input.assertion(),
                input.severity(), input.message().trim(), input.enabled(), input.fix());
        records.save(project, RULE, saved.id(), saved); return saved;
    }
    void removeRule(String project, String id) { records.delete(project, RULE, ProjectWorkflow.uuid(id)); }
    Report check(String project, ModelSnapshot model) { return check(project, model, rules(project), true); }
    Report check(String project, ModelSnapshot model, List<Rule> rules, boolean suppressed) {
        return check(model,rules,suppressed?records.list(project,SUPPRESSION,Suppression.class):List.of());
    }
    Report check(ModelSnapshot model,List<Rule> rules,List<Suppression> suppressions) {
        var query = new ModelQuery(model);
        Map<String, ModelElement> byId = new HashMap<>(); model.elements().forEach(e -> byId.put(e.id(), e));
        Map<String, Suppression> ignores = new HashMap<>();
        suppressions.forEach(item -> ignores.put(key(item.ruleId(), item.elementId()), item));
        List<Finding> findings = new ArrayList<>();
        for (var rule : rules) if (rule.enabled()) {
            ModelQuery.validateExpression(rule.assertion(), 0);
            for (String id : query.select(rule.scope())) {
                var element = byId.get(id);
                if (!query.matches(element, rule.assertion())) {
                    String fingerprint = fingerprint(rule, element);
                    var suppression = ignores.get(key(rule.id(), id));
                    if (suppression != null && !suppression.fingerprint().equals(fingerprint)) suppression = null;
                    findings.add(new Finding(rule.id(), new ValidationIssue(rule.severity(), "CUSTOM_" + rule.id(), rule.message(), "element", id, element.name()), fingerprint, suppression, rule.fix()));
                    if (findings.size() > 20_000) throw new ValidationException("规则问题超过 20000 项，请缩小规则范围");
                }
            }
        }
        return new Report(model.revision(), List.copyOf(findings));
    }
    Suppression suppress(String project, ModelSnapshot model, String ruleId, String elementId, String reason, String actor) {
        if (reason == null || reason.trim().length() < 3 || reason.length() > 2000) throw new ValidationException("请填写 3 至 2000 字的抑制理由");
        var finding = check(project, model).findings().stream().filter(item -> item.ruleId().equals(ruleId) && item.issue().targetId().equals(elementId))
                .findFirst().orElseThrow(() -> new ValidationException("问题已变化，请重新校验"));
        var saved = new Suppression(ruleId, elementId, reason.trim(), actor, Instant.now().toString(), finding.fingerprint());
        records.save(project, SUPPRESSION, key(ruleId, elementId), saved); return saved;
    }
    void unsuppress(String project, String ruleId, String elementId) { records.delete(project, SUPPRESSION, key(ProjectWorkflow.uuid(ruleId), elementId)); }
    List<Command> repair(String project, ModelSnapshot model, String ruleId, List<String> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 1000) throw new ValidationException("请选择 1 至 1000 个修复对象");
        var allowed = new HashSet<>(ids);
        var findings = check(project, model).findings().stream().filter(item -> item.ruleId().equals(ruleId) && allowed.contains(item.issue().targetId())).toList();
        if (findings.size() != allowed.size() || findings.stream().anyMatch(item -> item.fix() == null)) throw new ValidationException("规则不支持修复或问题已变化");
        return findings.stream().map(item -> {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("id", item.issue().targetId()); payload.put("key", item.fix().property());
            if (item.fix().value() == null) payload.put("remove", true); else payload.put("value", item.fix().value());
            return RequirementImport.command("UPDATE_PROPERTY", payload);
        }).toList();
    }
    Metric save(String project, Metric input, ModelSnapshot model) {
        if (input == null || !Set.of("count", "sum", "avg", "min", "max").contains(Objects.toString(input.operation(), ""))) throw new ValidationException("请选择统计方式");
        if (!input.operation().equals("count") && (input.field() == null || input.field().isBlank())) throw new ValidationException("请选择数值属性");
        if (input.minimum() != null && !Double.isFinite(input.minimum()) || input.maximum() != null && !Double.isFinite(input.maximum())
                || input.minimum() != null && input.maximum() != null && input.minimum() > input.maximum()) throw new ValidationException("指标阈值无效");
        new ModelQuery(model).run(input.scope(), 1);
        var saved = new Metric(ProjectQueries.identifier(input.id()), ProjectQueries.name(input.name()), input.scope(), input.operation(), input.field(), input.minimum(), input.maximum());
        records.save(project, METRIC, saved.id(), saved); return saved;
    }
    void removeMetric(String project, String id) { records.delete(project, METRIC, ProjectWorkflow.uuid(id)); }
    List<MetricValue> evaluate(ModelSnapshot model, List<Metric> metrics) {
        var query = new ModelQuery(model);
        Map<String, ModelElement> byId = new HashMap<>(); model.elements().forEach(e -> byId.put(e.id(), e));
        return metrics.stream().map(metric -> {
            var ids = query.select(metric.scope());
            List<Double> numbers = new ArrayList<>();
            if (!metric.operation().equals("count")) for (String id : ids) {
                Object raw = query.field(byId.get(id), metric.field());
                try { double number = Double.parseDouble(String.valueOf(raw)); if (Double.isFinite(number)) numbers.add(number); } catch (NumberFormatException ignored) { }
            }
            Double value;
            if (metric.operation().equals("count")) value = (double) ids.size();
            else if (numbers.isEmpty()) value = null;
            else value = switch (metric.operation()) {
                case "sum" -> numbers.stream().mapToDouble(Double::doubleValue).sum();
                case "avg" -> numbers.stream().mapToDouble(Double::doubleValue).average().orElseThrow();
                case "min" -> Collections.min(numbers); case "max" -> Collections.max(numbers);
                default -> throw new ValidationException("未知指标方式");
            };
            if (value != null && !Double.isFinite(value)) value = null;
            return new MetricValue(metric.id(), metric.name(), value, ids.size(), metric.operation().equals("count") ? 0 : ids.size() - numbers.size(),
                    value != null && (metric.minimum() == null || value >= metric.minimum()) && (metric.maximum() == null || value <= metric.maximum()));
        }).toList();
    }
    private static String key(String rule, String element) { return fingerprint(rule, element); }
    private static String fingerprint(Object first, Object second) {
        try {
            byte[] bytes = JSON.writeValueAsString(List.of(first, second)).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception ex) { throw new IllegalStateException("无法计算规则版本", ex); }
    }
}
