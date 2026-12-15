package com.scofen.model.core;

import com.scofen.model.metamodel.*;
import java.math.BigDecimal;
import java.util.*;

/** Bounded declarative model queries shared by views, collections, rules, metrics and reports. No executable scripts. */
public final class ModelQuery {
    public record Expression(String op, String field, Object value, List<Expression> args) {}
    public record Traversal(String direction, List<String> types, Integer depth, Boolean includeSeeds) {
        public Traversal { depth = depth == null ? 1 : depth; includeSeeds = Boolean.TRUE.equals(includeSeeds); }
    }
    public record Spec(List<String> types, List<String> scopeIds, Expression where, Traversal traverse,
                       String setOperation, List<Spec> operands, Boolean includeSystem) {
        public Spec { includeSystem = Boolean.TRUE.equals(includeSystem); }
        public Spec(List<String> types, List<String> scopes, Expression where) { this(types, scopes, where, null, null, null, false); }
        public static Spec all() { return new Spec(null, null, null); }
    }
    public record Result(long revision, List<String> ids, int total, boolean truncated) {}
    private final ModelSnapshot snapshot;
    private final Map<String, ModelElement> elements = new LinkedHashMap<>();
    private final Map<String, List<String>> children = new HashMap<>();
    private final Map<String, List<Relationship>> incoming = new HashMap<>(), outgoing = new HashMap<>();
    private final long deadline = System.nanoTime() + 1_000_000_000L;
    private int remaining = 2_000_000;
    private SemanticModel semantics;

    public ModelQuery(ModelSnapshot snapshot) {
        this.snapshot = snapshot;
        for (var element : snapshot.elements()) {
            elements.put(element.id(), element);
            if (element.ownerId() != null) children.computeIfAbsent(element.ownerId(), unused -> new ArrayList<>()).add(element.id());
        }
        for (var relation : snapshot.relationships()) {
            outgoing.computeIfAbsent(relation.sourceId(), unused -> new ArrayList<>()).add(relation);
            incoming.computeIfAbsent(relation.targetId(), unused -> new ArrayList<>()).add(relation);
        }
    }

    public Result run(Spec spec, int limit) {
        if (limit < 1 || limit > 20_000) throw new ValidationException("查询返回条数须在 1 至 20000 之间");
        var ids = select(spec == null ? Spec.all() : spec, 0);
        return new Result(snapshot.revision(), ids.stream().limit(limit).toList(), ids.size(), ids.size() > limit);
    }

    public Set<String> select(Spec spec) { return Collections.unmodifiableSet(select(spec == null ? Spec.all() : spec, 0)); }

    private LinkedHashSet<String> select(Spec spec, int depth) {
        if (spec == null || depth > 8) throw new ValidationException("查询集合嵌套超过 8 层");
        tick();
        validateExpression(spec.where(), 0);
        Set<String> scopes = spec.scopeIds() == null || spec.scopeIds().isEmpty() ? null : descendants(spec.scopeIds());
        var types = normalized(spec.types());
        LinkedHashSet<String> result = new LinkedHashSet<>();
        for (var element : elements.values()) {
            tick();
            if ((!spec.includeSystem() && element.id().startsWith("ext-")) || scopes != null && !scopes.contains(element.id())) continue;
            if (!types.isEmpty() && !types.contains(normalize(element.type()))) continue;
            if (matches(element, spec.where(), 0)) result.add(element.id());
        }
        if (spec.setOperation() != null && !spec.setOperation().isBlank()) {
            if (!Set.of("union", "intersect", "difference").contains(spec.setOperation())) throw new ValidationException("未知集合运算");
            if (spec.operands() == null || spec.operands().isEmpty() || spec.operands().size() > 16) throw new ValidationException("集合运算需要 1 至 16 个子查询");
            // The left operand is this query's selection. Empty selection is meaningful.
            for (var operand : spec.operands()) {
                var selected = select(operand, depth + 1);
                switch (spec.setOperation()) {
                    case "union" -> result.addAll(selected);
                    case "intersect" -> result.retainAll(selected);
                    case "difference" -> result.removeAll(selected);
                }
            }
        } else if (spec.operands() != null && !spec.operands().isEmpty()) throw new ValidationException("子查询需要指定集合运算");
        if (spec.traverse() != null) result = traverse(result, spec.traverse());
        return result;
    }

    private Set<String> descendants(List<String> roots) {
        if (roots.size() > 1000) throw new ValidationException("查询范围过多");
        Set<String> found = new LinkedHashSet<>();
        ArrayDeque<String> pending = new ArrayDeque<>();
        for (String id : roots) {
            if (!elements.containsKey(id)) throw new ValidationException("查询范围不存在：" + id);
            pending.add(id);
        }
        while (!pending.isEmpty()) {
            tick();
            String id = pending.remove();
            if (found.add(id)) pending.addAll(children.getOrDefault(id, List.of()));
        }
        return found;
    }

    private LinkedHashSet<String> traverse(Set<String> seeds, Traversal traversal) {
        if (!Set.of("in", "out", "both").contains(Objects.toString(traversal.direction(), "")) || traversal.depth() < 1 || traversal.depth() > 12) {
            throw new ValidationException("关系遍历方向须为 in/out/both，深度为 1 至 12");
        }
        Set<String> types = normalized(traversal.types());
        Set<String> visited = new HashSet<>(seeds);
        var result = new LinkedHashSet<String>();
        if (traversal.includeSeeds()) result.addAll(seeds);
        Set<String> layer = seeds;
        for (int depth = 0; depth < traversal.depth() && !layer.isEmpty(); depth++) {
            Set<String> next = new LinkedHashSet<>();
            for (String id : layer) {
                tick();
                var edges = new ArrayList<Relationship>();
                if (!traversal.direction().equals("in")) edges.addAll(outgoing.getOrDefault(id, List.of()));
                if (!traversal.direction().equals("out")) edges.addAll(incoming.getOrDefault(id, List.of()));
                for (var edge : edges) {
                    tick();
                    if (!types.isEmpty() && !types.contains(normalize(edge.type()))) continue;
                    String other = edge.sourceId().equals(id) ? edge.targetId() : edge.sourceId();
                    if (elements.containsKey(other) && visited.add(other)) { result.add(other); next.add(other); }
                }
            }
            layer = next;
        }
        return result;
    }

    public boolean matches(ModelElement element, Expression expression) { return matches(element, expression, 0); }

    public static void validateExpression(Expression expression, int depth) {
        if (expression == null) return;
        if (depth > 16) throw new ValidationException("条件嵌套超过 16 层");
        String op = Objects.toString(expression.op(), "");
        var args = expression.args() == null ? List.<Expression>of() : expression.args();
        if (args.size() > 64) throw new ValidationException("条件数量过多");
        if (Set.of("and", "or", "not").contains(op)) {
            if (args.isEmpty() || op.equals("not") && args.size() != 1 || args.stream().anyMatch(Objects::isNull)) throw new ValidationException("逻辑条件参数无效");
            args.forEach(arg -> validateExpression(arg, depth + 1));
            return;
        }
        if (!Set.of("eq", "ne", "exists", "missing", "contains", "in", "gt", "gte", "lt", "lte").contains(op)
                || expression.field() == null || expression.field().isBlank() || expression.field().length() > 256 || !args.isEmpty()) {
            throw new ValidationException("条件运算或属性无效");
        }
        if (op.equals("in") && (!(expression.value() instanceof List<?> list) || list.size() > 1000)) throw new ValidationException("in 条件需要不超过 1000 项的数组");
        if (Set.of("gt", "gte", "lt", "lte").contains(op) && number(expression.value()) == null) throw new ValidationException("比较条件需要数字");
        if (expression.value() instanceof String text && text.length() > 20_000) throw new ValidationException("条件文字过长");
    }

    private boolean matches(ModelElement element, Expression expression, int depth) {
        if (expression == null) return true;
        tick();
        if (depth > 16) throw new ValidationException("条件嵌套超过 16 层");
        String op = Objects.toString(expression.op(), "");
        var args = expression.args() == null ? List.<Expression>of() : expression.args();
        if (args.size() > 64) throw new ValidationException("条件数量过多");
        if (Set.of("and", "or", "not").contains(op)) {
            if (args.isEmpty() || op.equals("not") && args.size() != 1) throw new ValidationException("逻辑条件的参数无效");
            // Evaluate all children so invalid conditions cannot be hidden by short circuiting.
            List<Boolean> values = args.stream().map(arg -> {
                if (arg == null) throw new ValidationException("条件不可为空");
                return matches(element, arg, depth + 1);
            }).toList();
            return op.equals("not") ? !values.get(0) : op.equals("and") ? values.stream().allMatch(Boolean::booleanValue) : values.stream().anyMatch(Boolean::booleanValue);
        }
        Object actual = field(element, expression.field()), expected = expression.value();
        return switch (op) {
            case "eq" -> equal(actual, expected);
            case "ne" -> !equal(actual, expected);
            case "exists" -> actual != null && (!(actual instanceof String text) || !text.isBlank())
                    && (!(actual instanceof Collection<?> list) || !list.isEmpty());
            case "missing" -> actual == null || actual instanceof String text && text.isBlank() || actual instanceof Collection<?> list && list.isEmpty();
            case "contains" -> actual instanceof Collection<?> list ? list.stream().anyMatch(item -> equal(item, expected))
                    : actual != null && String.valueOf(actual).toLowerCase(Locale.ROOT).contains(Objects.toString(expected, "").toLowerCase(Locale.ROOT));
            case "in" -> {
                if (!(expected instanceof List<?> list) || list.size() > 1000) throw new ValidationException("in 条件需要不超过 1000 项的数组");
                yield list.stream().anyMatch(item -> equal(actual, item));
            }
            case "gt", "gte", "lt", "lte" -> {
                BigDecimal a = number(actual), b = number(expected);
                if (b == null) throw new ValidationException("比较条件需要数字");
                int compared = a == null ? 0 : a.compareTo(b);
                yield a != null && switch (op) { case "gt" -> compared > 0; case "gte" -> compared >= 0; case "lt" -> compared < 0; default -> compared <= 0; };
            }
            default -> throw new ValidationException("未知条件运算：" + op);
        };
    }

    public Object field(ModelElement element, String path) {
        if (path == null || path.isBlank() || path.length() > 256) throw new ValidationException("请选择有效的属性");
        if(SemanticModel.is(element,UmlMetaclass.PORT)&&Set.of("provided","required","properties.provided","properties.required").contains(path)){
            if(semantics==null)semantics=new SemanticModel(snapshot);var contract=semantics.portContract(element.id());return path.endsWith("provided")?contract.provided():contract.required();
        }
        String[] parts = path.split("\\.", -1);
        if (parts.length > 8) throw new ValidationException("属性路径过深");
        Object value = switch (parts[0]) {
            case "id" -> element.id(); case "name" -> element.name(); case "type" -> element.type();
            case "ownerId" -> element.ownerId(); case "documentation" -> element.documentation();
            case "stereotypes" -> element.stereotypes(); case "taggedValues" -> element.taggedValues();
            case "properties" -> element.properties(); case "xmiId" -> element.xmiId();
            case "incomingCount" -> incoming.getOrDefault(element.id(), List.of()).size();
            case "outgoingCount" -> outgoing.getOrDefault(element.id(), List.of()).size();
            default -> element.properties().get(parts[0]);
        };
        for (int index = 1; index < parts.length; index++) value = value instanceof Map<?, ?> map ? map.get(parts[index]) : null;
        return value;
    }

    private void tick() {
        if (--remaining < 0 || (remaining & 511) == 0 && System.nanoTime() > deadline) throw new ValidationException("查询超过计算限额，请缩小范围");
    }
    private static boolean equal(Object a, Object b) {
        if (a instanceof Number && b instanceof Number) return number(a) != null && number(b) != null && number(a).compareTo(number(b)) == 0;
        return Objects.equals(a, b);
    }
    private static BigDecimal number(Object value) {
        if (!(value instanceof Number) && !(value instanceof String)) return null;
        try { return new BigDecimal(value.toString()); } catch (NumberFormatException ex) { return null; }
    }
    private static String normalize(String value) { return value == null ? "" : value.replace("_", "").toLowerCase(Locale.ROOT); }
    private static Set<String> normalized(List<String> values) {
        if (values == null) return Set.of();
        if (values.size() > 1000 || values.stream().anyMatch(Objects::isNull)) throw new ValidationException("查询类型数量或内容无效");
        return values.stream().map(ModelQuery::normalize).collect(java.util.stream.Collectors.toSet());
    }
}
