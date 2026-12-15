package com.scofen.model.web.project;

import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.rbac.*;
import com.scofen.model.xmi.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/project/engineering/reqif")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringReqIfController {
    public record Archive(String id,String filename,String content,String actor,String at) {}
    public record Edit(long revision,String requestId,String container,String id,String attribute,Object value) {}
    private record Prepared(String hash,ReqIfCodec.Bundle bundle,ReqIfSynchronization.Plan plan) {}
    private final ProjectRequest requests;private final ProjectRecords records;private final ProjectWorkflow workflow;
    public EngineeringReqIfController(ProjectRequest requests,ProjectRecords records,ProjectWorkflow workflow){this.requests=requests;this.records=records;this.workflow=workflow;}
    @PostMapping("/preview") @RequiresPermission(Permission.MODEL_IMPORT)
    public Object preview(HttpServletRequest request,@RequestBody ReqIfSynchronization.Input input){var c=requests.open(request);c.edit();synchronized(c.runtime()){
        var p=prepare(input,c.runtime().snapshot());var errors=new ArrayList<>(p.plan().blocked());if(errors.isEmpty())try{c.runtime().previewSnapshot(c.session(),input.revision(),p.plan().snapshot());}catch(RuntimeException e){errors.add(e.getMessage());}
        return Map.of("revision",c.runtime().snapshot().revision(),"container",p.plan().container(),"conflicts",p.plan().conflicts(),"changes",p.plan().changes(),"blocked",errors,"audit",p.plan().audit(),"objects",p.bundle().document().objects().size(),"relations",p.bundle().document().relations().size(),"attachments",p.bundle().attachments().stream().map(a -> Map.of("name",a.name(),"mediaType",a.mediaType(),"sha256",a.sha256())).toList());
    }}
    @PostMapping @RequiresPermission(Permission.MODEL_IMPORT)
    public Object apply(HttpServletRequest request,@RequestBody ReqIfSynchronization.Input input){var c=requests.open(request);c.edit();return c.runtime().transformSnapshot(c.session(),input.revision(),"reqif-"+ProjectWorkflow.uuid(input.requestId()),before -> {
        var p=prepare(input,before);if(!input.acknowledge())throw new ValidationException("请先检查并确认ReqIF同步预览");if(!p.plan().blocked().isEmpty())throw new ValidationException("ReqIF同步被阻断："+String.join("；",p.plan().blocked().stream().limit(10).toList()));
        c.runtime().previewSnapshot(c.session(),input.revision(),p.plan().snapshot());
        if(records.find(c.project(),"reqif-source",p.hash(),Archive.class).isEmpty()){if(records.list(c.project(),"reqif-source",Archive.class).size()>=10)throw new ValidationException("本项目已保存10个ReqIF源版本，请新建来源项目继续交换");records.save(c.project(),"reqif-source",p.hash(),new Archive(p.hash(),input.filename(),input.content(),c.actor().username(),Instant.now().toString()));}
        return p.plan().snapshot();
    });}
    private static Prepared prepare(ReqIfSynchronization.Input input,ModelSnapshot model){if(input==null||input.content()==null||input.content().length()>43_000_000||input.filename()==null||!input.filename().toLowerCase(Locale.ROOT).matches(".*\\.reqifz?"))throw new ValidationException("请选择不超过32MB的ReqIF/ReqIFz文件");byte[] bytes;try{bytes=Base64.getDecoder().decode(input.content());}catch(RuntimeException e){throw new ValidationException("交换文件编码无效");}String hash=ReqIfCodec.sha(bytes);var bundle=ReqIfCodec.read(input.filename(),bytes);return new Prepared(hash,bundle,ReqIfSynchronization.plan(input,bundle,model,hash));}
    @GetMapping("/sources") public Object sources(HttpServletRequest request,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);var model=snapshot(c,baseline);return model.elements().stream().filter(e -> e.property(ReqIfSynchronization.STATE)!=null).map(e -> {var state=ReqIfSynchronization.state(e);return Map.of("id",e.id(),"name",e.name(),"source",state.source(),"archive",state.archive(),"objects",ReqIfSynchronization.resolved(state,model).objects().size());}).toList();}
    @GetMapping("/sources/{id}") public Object view(HttpServletRequest request,@PathVariable String id,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);var model=snapshot(c,baseline);var state=state(model,id);return Map.of("revision",model.revision(),"state",state,"document",ReqIfSynchronization.resolved(state,model),"ids",model.elements().stream().filter(e -> id.equals(e.taggedValues().get(ReqIfSynchronization.SOURCE))).collect(java.util.stream.Collectors.toMap(e -> e.taggedValues().get(ReqIfSynchronization.EXTERNAL),ModelElement::id)));}
    @GetMapping("/sources/{id}/original") @RequiresPermission(Permission.MODEL_EXPORT)
    public ResponseEntity<byte[]> original(HttpServletRequest request,@PathVariable String id,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);c.export();var state=state(snapshot(c,baseline),id);var archive=archive(c.project(),state.archive());return file(Base64.getDecoder().decode(archive.content()),archive.filename().toLowerCase(Locale.ROOT).endsWith(".reqifz")?"original.reqifz":"original.reqif","application/octet-stream");}
    @GetMapping("/sources/{id}/export") @RequiresPermission(Permission.MODEL_EXPORT)
    public ResponseEntity<byte[]> export(HttpServletRequest request,@PathVariable String id,@RequestParam(defaultValue="") String baseline,@RequestParam(defaultValue="true") boolean zipped){var c=requests.open(request);c.export();var model=snapshot(c,baseline);var state=state(model,id);String xml=ReqIfWriter.write(ReqIfSynchronization.resolved(state,model));if(!zipped)return file(xml.getBytes(StandardCharsets.UTF_8),"requirements.reqif","application/xml");return file(ReqIfCodec.zip(state.sourceName(),xml,attachments(c.project(),state)),"requirements.reqifz","application/zip");}
    @GetMapping("/sources/{id}/attachments/{index}") @RequiresPermission(Permission.MODEL_EXPORT)
    public ResponseEntity<byte[]> attachment(HttpServletRequest request,@PathVariable String id,@PathVariable int index,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);c.export();var state=state(snapshot(c,baseline),id);var files=attachments(c.project(),state);if(index<0||index>=files.size())throw new ValidationException("附件不存在");var file=files.get(index);return file(Base64.getDecoder().decode(file.content()),"attachment-"+index,"application/octet-stream");}
    @GetMapping("/sources/{id}/images")
    public Object images(HttpServletRequest request,@PathVariable String id,@RequestParam(defaultValue="") String baseline){var c=requests.open(request);var state=state(snapshot(c,baseline),id);var result=new LinkedHashMap<String,String>();long total=0;
        for(var file:attachments(c.project(),state))if(Set.of("image/png","image/jpeg").contains(file.mediaType())){byte[] bytes=Base64.getDecoder().decode(file.content());if(bytes.length>4_000_000||total+bytes.length>8_000_000)continue;
            try(var stream=javax.imageio.ImageIO.createImageInputStream(new java.io.ByteArrayInputStream(bytes))){var readers=javax.imageio.ImageIO.getImageReaders(stream);if(!readers.hasNext())continue;var reader=readers.next();try{reader.setInput(stream);int width=reader.getWidth(0),height=reader.getHeight(0);if(width<=0||height<=0||width>4000||height>4000||(long)width*height>16_000_000)continue;result.put(file.name(),"data:"+file.mediaType()+";base64,"+file.content());total+=bytes.length;}finally{reader.dispose();}}
            catch(java.io.IOException ignored){}
        }return result;
    }
    @PostMapping("/edit/preview") @RequiresPermission(Permission.MODEL_EDIT)
    public Object previewEdit(HttpServletRequest request,@RequestBody Edit input){var c=requests.open(request);c.edit();synchronized(c.runtime()){var before=c.runtime().snapshot();var after=edit(input,before);c.runtime().previewSnapshot(c.session(),input.revision(),after);return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,after));}}
    @PostMapping("/edit") @RequiresPermission(Permission.MODEL_EDIT)
    public Object edit(HttpServletRequest request,@RequestBody Edit input){var c=requests.open(request);c.edit();return c.runtime().transformSnapshot(c.session(),input.revision(),"reqif-edit-"+ProjectWorkflow.uuid(input.requestId()),before -> edit(input,before));}
    static ModelSnapshot edit(Edit input,ModelSnapshot model){
        var state=state(model,input.container());var element=model.elements().stream().filter(e -> e.id().equals(input.id())&&input.container().equals(e.taggedValues().get(ReqIfSynchronization.SOURCE))).findFirst().orElseThrow(() -> new ValidationException("需求不属于所选来源"));
        var definition=state.document().attributes().get(input.attribute());if(definition==null||state.document().types().stream().filter(t -> t.id().equals(element.property(ReqIfSynchronization.TYPE))).noneMatch(t -> t.attributes().contains(definition)))throw new ValidationException("属性定义不属于此需求类型");Object value=input.value();
        if(definition.kind().equals("XHTML")&&value!=null)value=ReqIfCodec.safeXhtml(value.toString(),new ArrayList<>());ReqIfCodec.validate(definition,state.document().dataTypesById().get(definition.datatype()),value);
        var attrs=new LinkedHashMap<>(ReqIfSynchronization.map(element.property(ReqIfSynchronization.ATTRIBUTES)));if(value==null)attrs.remove(input.attribute());else attrs.put(input.attribute(),value);var next=element.withProperty(ReqIfSynchronization.ATTRIBUTES,attrs);
        if(Objects.equals(ReqIfSynchronization.namedAttribute(state.document(),Objects.toString(element.property(ReqIfSynchronization.TYPE),""),"name"),definition)){String name=Objects.toString(value,element.taggedValues().get(ReqIfSynchronization.EXTERNAL));if(name.isBlank()||name.length()>120||name.chars().anyMatch(Character::isISOControl))throw new ValidationException("模型名称须为1至120字单行文本");next=next.withName(name);}
        if(Objects.equals(ReqIfSynchronization.namedAttribute(state.document(),Objects.toString(element.property(ReqIfSynchronization.TYPE),""),"text"),definition))next=next.withProperty("text",ReqIfSynchronization.plain(Objects.toString(value,"")));
        var updated=next;var after=new ModelSnapshot(model.revision(),model.elements().stream().map(e -> e.id().equals(updated.id())?updated:e).toList(),model.relationships(),model.diagrams(),model.notations());var errors=new ValidationEngine().validateFull(after).stream().filter(i -> i.severity().equals("error")).toList();if(!errors.isEmpty())throw new ValidationException(errors.get(0).message());return after;
    }
    private ModelSnapshot snapshot(ProjectRequest.Context c,String baseline){return baseline.isBlank()?c.runtime().snapshot():workflow.baseline(c.project(),baseline).snapshot();}
    private static ReqIfSynchronization.State state(ModelSnapshot model,String id){return model.elements().stream().filter(e -> e.id().equals(id)).map(ReqIfSynchronization::state).filter(Objects::nonNull).findFirst().orElseThrow(() -> new ValidationException("找不到ReqIF来源"));}
    private Archive archive(String project,String id){return records.find(project,"reqif-source",id,Archive.class).orElseThrow(() -> new ValidationException("不可变原件缺失，附件不能导出"));}
    private List<ReqIfCodec.Attachment> attachments(String project,ReqIfSynchronization.State state){var bundles=new HashMap<String,ReqIfCodec.Bundle>();var result=new ArrayList<ReqIfCodec.Attachment>();for(var ref:state.attachments()){var bundle=bundles.computeIfAbsent(ref.archive(),id -> {var raw=archive(project,id);return ReqIfCodec.read(raw.filename(),Base64.getDecoder().decode(raw.content()));});result.add(bundle.attachments().stream().filter(a -> a.name().equals(ref.name())&&a.sha256().equals(ref.sha256())).findFirst().orElseThrow(() -> new ValidationException("附件散列不匹配")));}return result;}
    private static ResponseEntity<byte[]> file(byte[] bytes,String name,String type){return ResponseEntity.ok().contentType(MediaType.parseMediaType(type)).header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+name+"\"").body(bytes);}
}
