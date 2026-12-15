package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/project/engineering/modules")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringLibraryController {
    public record Input(long revision,String requestId,String module,String source,String baseline,String packageId,String operation) {}
    private final ProjectRequest requests;private final ProjectWorkflow workflow;private final ProjectAccess access;
    public EngineeringLibraryController(ProjectRequest requests,ProjectWorkflow workflow,ProjectAccess access){this.requests=requests;this.workflow=workflow;this.access=access;}
    @GetMapping public Object list(HttpServletRequest request){var c=requests.open(request);return LibrarySemantics.modules(c.runtime().snapshot());}
    private LibrarySemantics.Plan plan(ProjectRequest.Context c,Input input,ModelSnapshot model){
        if(input.module()==null||!input.module().matches("[a-zA-Z0-9-]{1,80}"))throw new ValidationException("无效模块标识");
        var previous=LibrarySemantics.modules(model).stream().filter(m -> m.id().equals(input.module())).findFirst();
        if("detach".equals(input.operation())) {if(previous.isEmpty())throw new ValidationException("共享模块已移除");return LibrarySemantics.detach(model,input.module());}
        if(!"mount".equals(input.operation()))throw new ValidationException("未知共享模块操作");
        if(c.project().equals(input.source()))throw new ValidationException("不能将本项目作为自己的共享依赖");
        if(!access.grant(input.source(),c.actor()).canView())throw new ValidationException("当前账号不能读取源项目，无法切换共享版本");
        if(previous.isPresent()&&(!previous.get().source().equals(input.source())||!previous.get().packageId().equals(input.packageId())))throw new ValidationException("版本切换必须保留原项目和包");
        var source=workflow.baseline(input.source(),input.baseline());
        return LibrarySemantics.mount(model,source.snapshot(),new LibrarySemantics.Module(input.module(),input.source(),input.baseline(),input.packageId(),source.info().name(),0,0));
    }
    @PostMapping("/preview") public Object preview(HttpServletRequest request,@RequestBody Input input){var c=requests.open(request);c.edit();synchronized(c.runtime()){
        var before=c.runtime().snapshot();var plan=plan(c,input,before);var errors=new ArrayList<String>(plan.uses());
        if(errors.isEmpty())try{LibraryProtection.changing(input.module(),() -> c.runtime().previewSnapshot(c.session(),input.revision(),plan.snapshot()));}catch(RuntimeException e){errors.add(e.getMessage());}
        return Map.of("revision",before.revision(),"changes",ProjectAnalysis.diff(before,plan.snapshot()),"blocked",errors,"removed",plan.removed(),"affected",affected(before,plan.snapshot(),input.module()));
    }}
    @PostMapping public Object apply(HttpServletRequest request,@RequestBody Input input){var c=requests.open(request);c.edit();return LibraryProtection.changing(input.module(),() -> c.runtime().transformSnapshot(c.session(),input.revision(),"library-"+ProjectWorkflow.uuid(input.requestId()),before -> {
        var plan=plan(c,input,before);if(!plan.uses().isEmpty())throw new ValidationException("版本切换会使本地引用失效："+String.join("；",plan.uses().stream().limit(12).toList()));return plan.snapshot();
    }));}
    private static List<String> affected(ModelSnapshot before,ModelSnapshot after,String module){
        var changed=new HashSet<String>();var old=new HashMap<String,ModelElement>();before.elements().forEach(e -> old.put(e.id(),e));after.elements().stream().filter(e -> e.id().startsWith("lib-"+module+"-")&&!e.equals(old.get(e.id()))).forEach(e -> changed.add(e.id()));
        return LibrarySemantics.uses(new ModelSnapshot(before.revision(),before.elements().stream().filter(e -> !LibrarySemantics.reserved(e.id())).toList(),before.relationships().stream().filter(r -> !LibrarySemantics.reserved(r.id())).toList(),before.diagrams(),before.notations()),changed);
    }
    record Node(String key,String source,String baseline,String label,boolean readable) {}
    record Edge(String from,String to,String packageId) {}
    @GetMapping("/dependencies") public Object dependencies(HttpServletRequest request){var c=requests.open(request);var nodes=new LinkedHashMap<String,Node>();var edges=new ArrayList<Edge>();var problems=new LinkedHashSet<String>();String root=c.project()+"@current";nodes.put(root,new Node(root,c.project(),"","当前项目",true));
        visit(c,root,c.runtime().snapshot(),nodes,edges,problems,new LinkedHashSet<>(Set.of(c.project())),0);
        return Map.of("nodes",nodes.values(),"edges",edges,"problems",problems);
    }
    private void visit(ProjectRequest.Context c,String from,ModelSnapshot model,Map<String,Node> nodes,List<Edge> edges,Set<String> problems,Set<String> path,int depth){
        if(depth>=16||nodes.size()>200){problems.add("依赖闭包超过 16 层或 200 个版本，请拆分模块");return;}
        for(var module:LibrarySemantics.modules(model)){
            String key=module.source()+"@"+module.baseline();edges.add(new Edge(from,key,module.packageId()));
            boolean readable=access.grant(module.source(),c.actor()).canView();if(!readable){nodes.putIfAbsent(key,new Node(key,module.source(),module.baseline(),"不可访问的固定依赖",false));problems.add("无法读取依赖 "+key);continue;}
            if(path.contains(module.source()))problems.add("检测到项目循环依赖："+String.join(" → ",path)+" → "+module.source());
            if(nodes.containsKey(key))continue;
            try{var baseline=workflow.baseline(module.source(),module.baseline());nodes.put(key,new Node(key,module.source(),module.baseline(),baseline.info().name(),true));var next=new LinkedHashSet<>(path);next.add(module.source());visit(c,key,baseline.snapshot(),nodes,edges,problems,next,depth+1);}
            catch(RuntimeException e){nodes.put(key,new Node(key,module.source(),module.baseline(),"固定版本不可用",true));problems.add("找不到依赖版本 "+key);}
        }
    }
}
