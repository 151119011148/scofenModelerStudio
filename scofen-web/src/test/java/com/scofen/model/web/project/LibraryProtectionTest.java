package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class LibraryProtectionTest {
    @Test void noCommandSessionCanForgeLibraryMutationAndFailedWritesRollBack(){
        var model=new ModelSnapshot(0,List.of(ModelElement.of("root","Package","P",null),ModelElement.of("lib-module-a","Block","Type","root")),List.of(),List.of(),List.of());
        var executor=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),p -> {});executor.repository().load(model);executor.setWriteGuard((session,before,after,changes) -> LibraryProtection.validate(changes));
        assertThatThrownBy(() -> executor.execute("admin/@library:module",Command.of("RENAME_ELEMENT",0,"x",Map.of("id","lib-module-a","name","Forged")))).hasMessageContaining("共享库语义只读");assertThat(executor.snapshot()).isEqualTo(model);
        LibraryProtection.changing("module",() -> executor.execute("admin/normal",Command.of("RENAME_ELEMENT",0,"valid",Map.of("id","lib-module-a","name","Authorized"))));assertThat(executor.revision()).isEqualTo(1);
        assertThatThrownBy(() -> executor.execute("admin/normal",Command.of("RENAME_ELEMENT",1,"again",Map.of("id","lib-module-a","name","Forged")))).hasMessageContaining("共享库语义只读");
    }
}
