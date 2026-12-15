package com.scofen.model.web.project;

import com.scofen.model.core.ValidationException;
import com.scofen.model.metamodel.*;
import com.scofen.model.xmi.ReqIfCodec;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.nio.file.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ExchangeArchivesTest {
    private final ProjectRecords records = new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private ModelSnapshot snapshot() throws Exception {
        var root = ModelElement.of("root", "Package", "工程", null).withTaggedValues(Map.of("xmi:archive", "xmi-original"));
        var original = new ModelSnapshot(0, List.of(root), List.of(), List.of(), List.of());
        var bundle = ReqIfCodec.read("engineering.reqif", Files.readAllBytes(Path.of("../tools/verify/fixtures/engineering.reqif")));
        return ReqIfSynchronization.plan(new ReqIfSynchronization.Input(0,"i","规范","root","engineering.reqif","",Map.of(),true),bundle,original,"reqif-original").snapshot();
    }
    @Test void templateCopiesOnlyReferencedImmutableFilesAndTheyRemainIndependent() throws Exception {
        records.save("source","exchange-source","xmi-original",Map.of("input", "XMI原件"));
        records.save("source","reqif-source","reqif-original",Map.of("content", "附件原件"));
        records.save("source","reqif-source","unused",Map.of("content", "不属于冻结版本"));
        var templates = new ProjectTemplates(records);
        var info = templates.save("source", "含交换来源模板", snapshot());
        templates.copyConfiguration("copy", templates.get("source", info.id()));
        records.delete("source","reqif-source","reqif-original");
        assertThat(records.find("copy","reqif-source","reqif-original",Map.class).orElseThrow()).containsEntry("content","附件原件");
        assertThat(records.find("copy","exchange-source","xmi-original",Map.class)).isPresent();
        assertThat(records.find("copy","reqif-source","unused",Map.class)).isEmpty();
    }
    @Test void mergeRetainsTargetArchivesAndCopiesNewBranchVersions() throws Exception {
        var model = snapshot();
        records.save("target","exchange-source","xmi-original",Map.of("input","父工程原件"));
        records.save("branch","reqif-source","reqif-original",Map.of("content","分支新原件"));
        ExchangeArchives.copyReferences(records,"branch","target",model);
        assertThat(records.find("target","exchange-source","xmi-original",Map.class).orElseThrow()).containsEntry("input","父工程原件");
        assertThat(records.find("target","reqif-source","reqif-original",Map.class)).isPresent();
    }
    @Test void missingSourceBlocksTheCopyBeforePublishingPartialReferences() throws Exception {
        records.save("source","exchange-source","xmi-original",Map.of("input","XMI原件"));
        var model = snapshot();
        assertThatThrownBy(() -> ExchangeArchives.copyReferences(records,"source","copy",model)).isInstanceOf(ValidationException.class).hasMessageContaining("交换原件缺失");
        assertThat(records.list("copy","exchange-source",Map.class)).isEmpty();
    }
}
