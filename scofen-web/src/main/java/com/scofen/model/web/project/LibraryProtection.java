package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import java.util.*;
import java.util.function.Supplier;

/** Internal capability, never derived from a user-supplied command or session string. */
final class LibraryProtection {
    private static final ThreadLocal<String> permitted=new ThreadLocal<>();
    static <T> T changing(String module,Supplier<T> action) {String old=permitted.get();try{permitted.set(module);return action.get();}finally{if(old==null)permitted.remove();else permitted.set(old);}}
    static void validate(List<Change> changes) {
        for(var change:changes) {
            Object old=change.before(),next=change.after();String id=old instanceof ModelElement e?e.id():old instanceof Relationship r?r.id():next instanceof ModelElement e?e.id():next instanceof Relationship r?r.id():"";
            boolean reserved=LibrarySemantics.reserved(id)||hasOrigin(old)||hasOrigin(next);if(!reserved)continue;
            String allowed=permitted.get();if(allowed!=null&&(allowed.equals("*")||id.equals("lib-"+allowed)||id.startsWith("lib-"+allowed+"-")))continue;
            if(old instanceof Relationship a&&next instanceof Relationship b&&withoutPresentation(a).equals(withoutPresentation(b)))continue;
            throw new ValidationException("共享库语义只读；请在共享模型库中预览并切换版本。图形位置和局部样式可单独调整");
        }
    }
    private static boolean hasOrigin(Object value){return value instanceof ModelElement e&&e.taggedValues().keySet().stream().anyMatch(k -> k.startsWith(LibrarySemantics.TAG))||value instanceof Relationship r&&r.taggedValues().keySet().stream().anyMatch(k -> k.startsWith(LibrarySemantics.TAG));}
    private static Relationship withoutPresentation(Relationship r){var tags=new LinkedHashMap<>(r.taggedValues());tags.keySet().removeIf(k -> k.startsWith("style:"));return r.withTaggedValues(tags);}
}
