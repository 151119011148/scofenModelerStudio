package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.xmi.*;
import org.junit.jupiter.api.Test;
import java.nio.file.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ReqIfSynchronizationTest {
    private String fixture()throws Exception{return Files.readString(Path.of("../tools/verify/fixtures/engineering.reqif"));}
    private ReqIfCodec.Bundle bundle(String xml){return ReqIfCodec.read("engineering.reqif",xml.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
    private ModelSnapshot root(){return new ModelSnapshot(0,List.of(ModelElement.of("root","Package","工程",null)),List.of(),List.of(),List.of());}
    private ReqIfSynchronization.Input input(long revision,Map<String,String> choices){return new ReqIfSynchronization.Input(revision,UUID.randomUUID().toString(),"外部规范","root","engineering.reqif","",choices,true);}
    @Test void importIsOneUndoableChangeWithStableIdsAndRepeatedViews()throws Exception{
        var source=bundle(fixture());var plan=ReqIfSynchronization.plan(input(0,Map.of()),source,root(),"hash");assertThat(plan.blocked()).isEmpty();assertThat(plan.conflicts()).isEmpty();
        var runtime=new CommandExecutor(new InMemoryModelRepository(),new ValidationEngine(),p -> {});runtime.repository().load(root());runtime.transformSnapshot("u/s",0,"import",before -> plan.snapshot());assertThat(runtime.snapshot().relationships()).hasSize(1);
        var state=ReqIfSynchronization.state(runtime.snapshot().elements().stream().filter(e -> e.id().equals(plan.container())).findFirst().orElseThrow());var out=ReqIfSynchronization.resolved(state,runtime.snapshot());assertThat(out.objects()).hasSize(2);assertThat(out.relations().get(0).source()).isEqualTo("REQ_2");assertThat(out.specifications()).hasSize(2);assertThat(out.objects().get(0).values().get("a_text").toString()).contains("strong","diagram.png");
        var again=ReqIfSynchronization.plan(input(1,Map.of()),source,runtime.snapshot(),"hash");assertThat(again.conflicts()).isEmpty();assertThat(again.changes()).isEmpty();assertThat(again.snapshot().elements()).hasSameSizeAs(runtime.snapshot().elements());runtime.undo("u/s");assertThat(runtime.snapshot().elements()).containsExactlyElementsOf(root().elements());
    }
    @Test void changedAttributeConflictsAreResolvedIndividuallyAndUnrelatedLocalEditsStay()throws Exception{
        var source=bundle(fixture());var initial=ReqIfSynchronization.plan(input(0,Map.of()),source,root(),"hash");String id=ReqIfSynchronization.stable("外部规范","REQ_1");
        var changed=EngineeringReqIfController.edit(new EngineeringReqIfController.Edit(0,"edit",initial.container(),id,"a_count",9),initial.snapshot());changed=EngineeringReqIfController.edit(new EngineeringReqIfController.Edit(0,"edit2",initial.container(),id,"a_mass",32.5d),changed);
        var incoming=bundle(fixture().replace("THE-VALUE=\"3\"","THE-VALUE=\"7\""));var conflict=ReqIfSynchronization.plan(input(0,Map.of()),incoming,changed,"hash2");assertThat(conflict.conflicts()).hasSize(1);assertThat(conflict.conflicts().get(0).field()).isEqualTo("attr:a_count");assertThat(conflict.blocked()).isNotEmpty();
        var resolved=ReqIfSynchronization.plan(input(0,Map.of(id+"|attr:a_count","incoming")),incoming,changed,"hash2");assertThat(resolved.blocked()).isEmpty();var requirement=resolved.snapshot().elements().stream().filter(e -> e.id().equals(id)).findFirst().orElseThrow();assertThat(ReqIfSynchronization.map(requirement.property(ReqIfSynchronization.ATTRIBUTES))).containsEntry("a_count",7L).containsEntry("a_mass",32.5d);
        var root=resolved.snapshot().elements().stream().filter(e -> e.id().equals(initial.container())).findFirst().orElseThrow();var reloaded=SnapshotCodec.fromJson(SnapshotCodec.toJson(resolved.snapshot()));assertThat(ReqIfSynchronization.state(reloaded.elements().stream().filter(e -> e.id().equals(root.id())).findFirst().orElseThrow()).document().datatypes()).hasSize(7);
    }
    @Test void incomingDeletionRequiresChoiceAndCannotEraseExternalTraces()throws Exception{
        var initial=ReqIfSynchronization.plan(input(0,Map.of()),bundle(fixture()),root(),"hash");var doc=bundle(fixture()).document();var less=new ReqIfDocument(doc.title(),doc.created(),doc.tool(),doc.datatypes(),doc.types(),List.of(doc.objects().get(0)),List.of(),List.of(),List.of());var source=bundle(ReqIfWriter.write(less));String id=ReqIfSynchronization.stable("外部规范","REQ_2"),link=ReqIfSynchronization.stable("外部规范","$relation:LINK_1");
        var pending=ReqIfSynchronization.plan(input(0,Map.of()),source,initial.snapshot(),"hash2");assertThat(pending.conflicts()).anyMatch(c -> c.id().equals(id)&&c.field().equals("$deleted"));assertThat(pending.blocked()).isNotEmpty();
        var deleted=ReqIfSynchronization.plan(input(0,Map.of(id+"|$deleted","delete",link+"|$deleted","delete")),source,initial.snapshot(),"hash2");assertThat(deleted.blocked()).isEmpty();assertThat(deleted.snapshot().elements()).noneMatch(e -> e.id().equals(id));assertThat(deleted.snapshot().relationships()).isEmpty();
        var extra=new ArrayList<>(initial.snapshot().elements());extra.add(ModelElement.of("external","Requirement","外部需求","root"));var links=new ArrayList<>(initial.snapshot().relationships());links.add(Relationship.of("external-link","trace","external",id));var external=new ModelSnapshot(0,extra,links,List.of(),List.of());
        var blocked=ReqIfSynchronization.plan(input(0,Map.of(id+"|$deleted","delete",link+"|$deleted","delete")),source,external,"hash2");assertThat(blocked.blocked()).anyMatch(v -> v.contains("来源外引用"));
    }
    @Test void typedEditorRejectsInvalidValuesBeforeAnyModelChange()throws Exception{
        var plan=ReqIfSynchronization.plan(input(0,Map.of()),bundle(fixture()),root(),"hash");String id=ReqIfSynchronization.stable("外部规范","REQ_1");assertThatThrownBy(() -> EngineeringReqIfController.edit(new EngineeringReqIfController.Edit(0,"bad",plan.container(),id,"a_count","not a number"),plan.snapshot())).isInstanceOf(ExchangeException.class);
        assertThatThrownBy(() -> EngineeringReqIfController.edit(new EngineeringReqIfController.Edit(0,"bad",plan.container(),id,"a_priority",List.of("unknown")),plan.snapshot())).isInstanceOf(ExchangeException.class);
    }
}
