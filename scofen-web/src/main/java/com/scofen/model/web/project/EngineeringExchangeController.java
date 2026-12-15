package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.api.ExchangeController;
import com.scofen.model.web.rbac.*;
import com.scofen.model.xmi.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/project/engineering/exchange")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringExchangeController {
    public record Input(long revision,String requestId,StandardXmiReader.Input source,String sidecar,boolean editableSubset,boolean acknowledge) {}
    public record Archive(String id,String at,String actor,Input input,ExchangeAudit audit) {}
    private record Prepared(String id,ModelSnapshot snapshot,ExchangeAudit audit,List<String> blocked) {}
    private final ProjectRequest requests;private final ProjectRecords records;private final ProjectWorkflow workflow;
    public EngineeringExchangeController(ProjectRequest requests,ProjectRecords records,ProjectWorkflow workflow){this.requests=requests;this.records=records;this.workflow=workflow;}
    @PostMapping("/xmi/preview") @RequiresPermission(Permission.MODEL_IMPORT)
    public Object preview(HttpServletRequest request,@RequestBody Input input){var c=requests.open(request);c.edit();synchronized(c.runtime()){
        var prepared=prepare(input,c.runtime().snapshot());var blocked=new ArrayList<>(prepared.blocked());
        if(blocked.isEmpty())try{c.runtime().previewBatch(c.session(),input.revision(),List.of(command(prepared)));}catch(RuntimeException e){blocked.add(e.getMessage());}
        return Map.of("revision",c.runtime().snapshot().revision(),"archiveId",prepared.id(),"audit",prepared.audit(),"summary",prepared.audit().summary(),"blocked",blocked,"elements",prepared.snapshot().elements().size(),"relationships",prepared.snapshot().relationships().size(),"diagrams",prepared.snapshot().diagrams().size(),"changes",ProjectAnalysis.diff(c.runtime().snapshot(),prepared.snapshot()));
    }}
    @PostMapping("/xmi") @RequiresPermission(Permission.MODEL_IMPORT)
    public Object apply(HttpServletRequest request,@RequestBody Input input){var c=requests.open(request);c.edit();synchronized(c.runtime()){
        var prepared=prepare(input,c.runtime().snapshot());if(!prepared.blocked().isEmpty())throw new ValidationException("导入仍有阻断问题："+String.join("；",prepared.blocked().stream().limit(10).toList()));
        if(!input.acknowledge()&&prepared.audit().items().stream().anyMatch(i -> !i.status().equals("preserved")))throw new ValidationException("请先检查并确认转换差异报告");
        String receipt="exchange-"+ProjectWorkflow.uuid(input.requestId());
        // Source artifacts are immutable and content addressed. A rejected model transaction can
        // leave an unreferenced archive, never a partially imported model or overwritten source.
        if(records.find(c.project(),"exchange-source",prepared.id(),Archive.class).isEmpty()){
            if(records.list(c.project(),"exchange-source",Archive.class).size()>=10)throw new ValidationException("已保存10份原始交换包，请创建新项目继续导入");
            records.save(c.project(),"exchange-source",prepared.id(),new Archive(prepared.id(),Instant.now().toString(),c.actor().username(),input,prepared.audit()));
        }
        return c.runtime().executeBatch(c.session(),input.revision(),receipt,List.of(command(prepared)),"XMI导入 · 原件 "+prepared.id());
    }}
    @GetMapping("/sources") public Object sources(HttpServletRequest request){var c=requests.open(request);return records.list(c.project(),"exchange-source",Archive.class).stream().map(a -> Map.of("id",a.id(),"at",a.at(),"actor",a.actor(),"sources",a.audit().sources(),"summary",a.audit().summary())).toList();}
    @GetMapping("/sources/{id}") @RequiresPermission(Permission.MODEL_EXPORT)
    public Object source(HttpServletRequest request,@PathVariable String id){var c=requests.open(request);c.export();return records.find(c.project(),"exchange-source",id,Archive.class).orElseThrow(() -> new ValidationException("找不到交换原件"));}
    @GetMapping("/xmi") @RequiresPermission(Permission.MODEL_EXPORT)
    public Object export(HttpServletRequest request,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);c.export();var model=baseline.isBlank()?c.runtime().snapshot():workflow.baseline(c.project(),baseline).snapshot();var result=StandardXmiWriter.write(ExchangeController.stripExtension(model));return Map.of("revision",model.revision(),"semantic",result.bundle().semantic(),"sidecar",result.bundle().notationSidecar(),"audit",result.audit(),"summary",result.audit().summary());}
    private Prepared prepare(Input input,ModelSnapshot current){
        if(input==null||input.source()==null)throw new ValidationException("缺少XMI交换包");
        var result=StandardXmiReader.read(input.source());
        // A Scofen artifact carries complete local semantics alongside its standard projection.
        String main=input.source().files().stream().filter(f -> f.name().equals(input.source().main())).findFirst().orElseThrow().content();
        boolean local=main.contains(UmlXmiAdapter.NS_SCOFEN)&&main.contains("snapshotVersion");
        if(local){var model=new UmlXmiAdapter().importModel(new ExchangeBundle(ExchangeFormat.XMI_251,main,input.sidecar(),List.of()));result=new StandardXmiReader.Result(model,new ExchangeAudit("Scofen XMI + standard UML projection",result.audit().sources(),List.of(new ExchangeAudit.Item("preserved",input.source().main(),"","local-extension","恢复Scofen语义扩展及布局侧车；标准投影差异见导出报告")),model.elements().size(),model.relationships().size(),model.diagrams().size()));}
        else if(input.sidecar()!=null&&!input.sidecar().isBlank())result=new StandardXmiReader.Result(UmlXmiAdapter.withSidecar(result.snapshot(),input.sidecar()),result.audit());
        if(input.editableSubset())result=XmiPreparation.editable(result);
        var model=ExchangeController.remapRoot(ExchangeController.stripExtension(result.snapshot()),ExchangeController.localRootId(current));
        model=ProjectRoot.normalize(model);if(model.diagrams().isEmpty())model=ServerRelayout.relayout(model);
        String id=sha(SnapshotCodec.toJsonObject(List.of(input.source(),Objects.toString(input.sidecar(),""),input.editableSubset())));
        var tagged=new ArrayList<ModelElement>();for(var e:model.elements()){if(ProjectRoot.isRoot(e)){var tags=new LinkedHashMap<>(e.taggedValues());tags.put("xmi:archive",id);e=e.withTaggedValues(tags);}tagged.add(e);}model=new ModelSnapshot(0,tagged,model.relationships(),model.diagrams(),model.notations());
        var blocked=new ValidationEngine().validateFull(model).stream().filter(i -> i.severity().equals("error")).map(i -> i.code()+" · "+i.targetName()+" · "+i.message()).toList();return new Prepared(id,model,result.audit(),blocked);
    }
    private static Command command(Prepared prepared){return RequirementImport.command("IMPORT_MODEL",ExchangeController.importPayload(prepared.snapshot(),new ModelSnapshot(0,List.of(),List.of(),List.of(),List.of())));}
    private static String sha(String value){try{return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException(e);}}
}
