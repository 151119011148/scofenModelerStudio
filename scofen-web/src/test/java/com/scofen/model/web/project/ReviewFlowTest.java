package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.auth.AuthService.Principal;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class ReviewFlowTest {
    private final ProjectRecords records=new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    private final ProjectWorkflow workflow=new ProjectWorkflow(records);
    private final Principal author=new Principal("author","Author",false,Set.of(),Set.of());
    private final Principal reviewer=new Principal("reviewer","Reviewer",false,Set.of(),Set.of());
    private ModelSnapshot model(long revision){return new ModelSnapshot(revision,List.of(ModelElement.of("root","Package","Project",null),ModelElement.of("b","Block","Block","root")),List.of(),List.of(),List.of());}
    @Test void approvalBindsToSubmittedModelVersionAndPolicyControlsPublication() {
        records.save("p","engineering-review-policy","project",Map.of("requireApproval",true));
        assertThatThrownBy(() -> workflow.publish("p",model(0),author,"No review","")).isInstanceOf(ValidationException.class);
        var review=workflow.review("p",model(0),author,"element","b","Review structure");review=workflow.assign("p",review.id(),author,reviewer.username());
        review=workflow.updateReview("p",review.id(),reviewer,"startReview","Start review",0,review.version());
        assertThat(review.phase()).isEqualTo("in-review");String id=review.id();Long stale=review.version();
        assertThatThrownBy(() -> workflow.updateReview("p",id,reviewer,"approve","Approved",1,stale)).hasMessageContaining("模型已变化");
        review=workflow.updateReview("p",id,reviewer,"requestChanges","Please clarify",0,review.version());
        review=workflow.updateReview("p",id,author,"resubmit","Clarified in current version",1,review.version());assertThat(review.revision()).isEqualTo(1);
        review=workflow.updateReview("p",id,reviewer,"approve","Verified current version",1,review.version());
        assertThat(review.phase()).isEqualTo("approved");assertThat(review.events()).hasSize(5);
        var baseline=workflow.publish("p",model(1),author,"Approved baseline","");assertThat(workflow.baseline("p",baseline.id()).reviews().get(0).phase()).isEqualTo("approved");
        assertThatThrownBy(() -> workflow.publish("p",model(2),author,"Stale approval","")).hasMessageContaining("当前模型版本");
    }
    @Test void reviewVersionAndAssigneeProtectDecisionsAndDeadlines() {
        var review=workflow.review("p",model(0),author,"element","b","Review");review=workflow.assign("p",review.id(),author,"reviewer");
        var scheduled=workflow.schedule("p",review.id(),author,"2026-12-20","high",review.version());assertThat(scheduled.dueDate()).isEqualTo("2026-12-20");
        String id=review.id();long previous=review.version();assertThatThrownBy(() -> workflow.schedule("p",id,author,"2026-12-21","normal",previous)).hasMessageContaining("已有更新");
        assertThatThrownBy(() -> workflow.updateReview("p",id,author,"approve","Approved",0,scheduled.version())).hasMessageContaining("评审人");
        assertThatThrownBy(() -> workflow.updateReview("p",id,author,"resolve","",0,scheduled.version())).hasMessageContaining("已指派");
    }
}
