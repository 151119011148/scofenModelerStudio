package com.scofen.model.core;
import java.util.List;
public record AuditRecord(long revision,long baseRevision,String actor,String session,String at,String command,String requestId,String reason,List<String> affectedIds,List<Change> changes,List<SuspectLink> suspects) {
    public AuditRecord {suspects=suspects==null?List.of():List.copyOf(suspects);}
}
