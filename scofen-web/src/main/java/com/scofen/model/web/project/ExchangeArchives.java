package com.scofen.model.web.project;

import com.scofen.model.core.LibrarySemantics;
import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.ModelSnapshot;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** Copy immutable files before publishing a cross-project model that refers to them. */
final class ExchangeArchives {
    private ExchangeArchives() {}

    static void copyReferences(ProjectRecords records, String source, String target, ModelSnapshot snapshot) {
        if (source.equals(target)) return;
        var references = new LinkedHashMap<String, Set<String>>();
        for (var element : snapshot.elements()) {
            if (LibrarySemantics.reserved(element.id())) continue;
            String xmi = element.taggedValues().get("xmi:archive");
            reference(references, "exchange-source", xmi);
            var state = ReqIfSynchronization.state(element);
            if (state != null) {
                reference(references, "reqif-source", state.archive());
                for (var attachment : state.attachments()) reference(references, "reqif-source", attachment.archive());
            }
        }
        // Resolve every dependency first. No partially copied set on a missing source.
        var pending = new LinkedHashMap<String, Map<String, Object>>();
        references.forEach((kind, ids) -> ids.forEach(id -> {
            if (records.find(target, kind, id, Map.class).isPresent()) return;
            var value = records.find(source, kind, id, Map.class).orElseThrow(() ->
                    new ValidationException("交换原件缺失，不能创建不完整的副本：" + kind + "/" + id));
            pending.computeIfAbsent(kind, ignored -> new LinkedHashMap<>()).put(id, value);
        }));
        records.atomic(() -> {
            pending.forEach((kind, values) -> values.forEach((id, value) -> records.save(target, kind, id, value)));
            return null;
        });
    }

    private static void reference(Map<String, Set<String>> references, String kind, String id) {
        if (id != null && !id.isBlank()) references.computeIfAbsent(kind, ignored -> new LinkedHashSet<>()).add(id);
    }
}
