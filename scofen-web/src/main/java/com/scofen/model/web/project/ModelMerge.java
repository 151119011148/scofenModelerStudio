package com.scofen.model.web.project;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.MissingNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.*;

import java.util.*;
import java.util.function.Function;

/** Three-way field merge. JSON pointers identify conflicts even for keys containing dots or slashes. */
final class ModelMerge {
    record Conflict(String key, String type, String id, String field, Object base, Object target, Object branch,
                    boolean basePresent, boolean targetPresent, boolean branchPresent) {}
    record Result(ModelSnapshot snapshot, List<Conflict> conflicts) {}
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final JsonNode MISSING = MissingNode.getInstance();
    private final Map<String, String> choices;
    private final String fallback;
    private final List<Conflict> conflicts = new ArrayList<>();
    private final Set<String> usedChoices = new HashSet<>();

    private ModelMerge(Map<String, String> choices, String fallback) {
        this.choices = choices == null ? Map.of() : choices;
        this.fallback = fallback;
        if (this.choices.size() > 20_000 || this.choices.values().stream().anyMatch(v -> v == null || !Set.of("target", "branch").contains(v))) {
            throw new ValidationException("合并选择无效");
        }
    }

    static Result merge(ModelSnapshot base, ModelSnapshot target, ModelSnapshot branch,
                        Map<String, String> choices, String fallback) {
        var merge = new ModelMerge(choices, fallback);
        var elements = merge.objects("element", base.elements(), target.elements(), branch.elements(), ModelElement::id, ModelElement.class);
        var relations = merge.objects("relationship", base.relationships(), target.relationships(), branch.relationships(), Relationship::id, Relationship.class);
        var diagrams = merge.objects("diagram", base.diagrams(), target.diagrams(), branch.diagrams(), Diagram::id, Diagram.class);
        var notations = merge.objects("notation", base.notations(), target.notations(), branch.notations(), Notation::id, Notation.class);
        if (!merge.usedChoices.containsAll(merge.choices.keySet())) throw new ValidationException("合并选择已过期，请重新预览");
        return new Result(new ModelSnapshot(target.revision(), elements, relations, diagrams, notations, target.comments()), List.copyOf(merge.conflicts));
    }

    private <T> List<T> objects(String type, List<T> base, List<T> target, List<T> branch, Function<T, String> id, Class<T> modelType) {
        Map<String, T> b = indexed(base, id), t = indexed(target, id), s = indexed(branch, id);
        Set<String> keys = new LinkedHashSet<>(t.keySet());
        keys.addAll(s.keySet()); keys.addAll(b.keySet());
        List<T> result = new ArrayList<>();
        for (String key : keys) {
            JsonNode ancestor = node(b.get(key)), current = node(t.get(key)), incoming = node(s.get(key));
            // Concurrent creation under one id is an object conflict; never synthesize an unintended hybrid.
            JsonNode merged = ancestor.isMissingNode() && !equivalent(current,incoming) && !current.isMissingNode() && !incoming.isMissingNode()
                    ? conflict(type, key, "", ancestor, current, incoming)
                    : value(type, key, "", ancestor, current, incoming);
            if (!merged.isMissingNode()) result.add(JSON.convertValue(merged, modelType));
        }
        return List.copyOf(result);
    }

    private JsonNode value(String type, String id, String path, JsonNode base, JsonNode target, JsonNode branch) {
        if (equivalent(branch,base) || equivalent(branch,target)) return target;
        if (equivalent(target,base)) return branch;
        if (target.isObject() && branch.isObject() && (base.isObject() || base.isMissingNode())) {
            ObjectNode result = JSON.createObjectNode();
            Set<String> fields = new TreeSet<>();
            base.fieldNames().forEachRemaining(fields::add); target.fieldNames().forEachRemaining(fields::add); branch.fieldNames().forEachRemaining(fields::add);
            for (String key : fields) {
                JsonNode merged = value(type, id, path + "/" + escape(key), base.path(key), target.path(key), branch.path(key));
                if (!merged.isMissingNode()) result.set(key, merged);
            }
            return result;
        }
        return conflict(type, id, path, base, target, branch);
    }

    private JsonNode conflict(String type, String id, String path, JsonNode base, JsonNode target, JsonNode branch) {
        String key = type + "/" + escape(id) + path;
        conflicts.add(new Conflict(key, type, id, path, plain(base), plain(target), plain(branch),
                !base.isMissingNode(), !target.isMissingNode(), !branch.isMissingNode()));
        String decision = choices.get(key);
        if (decision != null) usedChoices.add(key);
        else decision = fallback;
        return "branch".equals(decision) ? branch : target;
    }

    static String escape(String value) { return value.replace("~", "~0").replace("/", "~1"); }
    // Frozen records deserialize Object-valued numbers independently from live snapshots.
    // IntNode(3) and LongNode(3) describe the same field, including inside atomic arrays.
    private static boolean equivalent(JsonNode a,JsonNode b) {
        if(a.equals(b))return true;
        if(a.isNumber()&&b.isNumber())return a.decimalValue().compareTo(b.decimalValue())==0;
        if(a.isArray()&&b.isArray()&&a.size()==b.size()){
            for(int i=0;i<a.size();i++)if(!equivalent(a.get(i),b.get(i)))return false;
            return true;
        }
        if(a.isObject()&&b.isObject()&&a.size()==b.size()){
            var names=a.fieldNames();while(names.hasNext()){String name=names.next();if(!b.has(name)||!equivalent(a.get(name),b.get(name)))return false;}
            return true;
        }
        return false;
    }
    private static JsonNode node(Object value) { return value == null ? MISSING : JSON.valueToTree(value); }
    private static Object plain(JsonNode node) { return node.isMissingNode() ? null : JSON.convertValue(node, Object.class); }
    private static <T> Map<String, T> indexed(List<T> values, Function<T, String> id) {
        Map<String, T> result = new LinkedHashMap<>();
        for (T value : values) if (result.put(id.apply(value), value) != null) throw new ValidationException("合并对象 ID 重复");
        return result;
    }
}
