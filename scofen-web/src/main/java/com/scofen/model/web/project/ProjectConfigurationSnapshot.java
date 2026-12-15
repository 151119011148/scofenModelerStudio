package com.scofen.model.web.project;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;

/** Freeze analysis and presentation configuration with model baselines, not just the live model. */
final class ProjectConfigurationSnapshot {
    static final List<String> KINDS = List.of("view", "validation-suite", ProjectQueries.QUERY, ProjectQueries.COLLECTION,
            ProjectChecks.RULE, ProjectChecks.SUPPRESSION, ProjectChecks.METRIC, "engineering-style", "engineering-options",
            "engineering-numbering", "engineering-default", "engineering-macro", "engineering-profile", "library-reference", "engineering-report", "engineering-review-policy");
    private static final ObjectMapper JSON = new ObjectMapper();
    static Map<String, Object> capture(ProjectRecords records, String project) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (String kind : KINDS) result.put(kind, records.list(project, kind, Map.class));
        return result;
    }
    static <T> List<T> values(Map<String, Object> configuration, String kind, Class<T> type) {
        Object raw = configuration.get(kind);
        if (!(raw instanceof List<?> list)) return List.of();
        return list.stream().map(value -> JSON.convertValue(value, type)).toList();
    }
    static void copy(ProjectRecords records,String target,Map<String,Object> configuration) {
        records.atomic(() -> {
            for(String kind:KINDS){Object raw=configuration.get(kind);if(!(raw instanceof List<?> list))continue;
                for(Object item:list)if(item instanceof Map<?,?> values){
                    String id=kind.equals(ProjectAuthoring.OPTIONS)||kind.equals("engineering-review-policy")?"project":Objects.toString(values.get("id"),"");
                    if(!id.isBlank())records.save(target,kind,id,values);
                }
            }
            return null;
        });
    }
}
