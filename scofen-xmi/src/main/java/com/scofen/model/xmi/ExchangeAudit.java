package com.scofen.model.xmi;
import java.util.*;
/** An explicit fidelity ledger; unsupported vendor data must never be advertised as lossless. */
public record ExchangeAudit(String format,List<Source> sources,List<Item> items,int elements,int relationships,int diagrams) {
    public record Source(String name,String exporter,String version,String sha256) {}
    public record Item(String status,String source,String id,String feature,String detail) {}
    public ExchangeAudit {sources=List.copyOf(sources);items=List.copyOf(items);}
    public Map<String,Long> summary(){var result=new LinkedHashMap<String,Long>();for(var item:items)result.merge(item.status(),1L,Long::sum);return result;}
}
