package com.scofen.model.web.project;
import com.scofen.model.web.rbac.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
@RestController
@RequestMapping("/api/project/engineering/reports")
@RequiresPermission(Permission.MODEL_VIEW)
public final class EngineeringReportController {
    private final ProjectRequest requests;private final ProjectReports reports;
    public EngineeringReportController(ProjectRequest requests,ProjectReports reports){this.requests=requests;this.reports=reports;}
    @GetMapping public Object list(HttpServletRequest request,@RequestParam(required=false)String baseline){var c=requests.open(request);return baseline==null?reports.list(c.project()):reports.frozen(c.project(),baseline);}
    @PostMapping public Object save(HttpServletRequest request,@RequestBody ProjectReports.Template input){var c=requests.open(request);c.manage();return reports.save(c.project(),input,c.runtime().snapshot());}
    @PostMapping("/preview") public Object preview(HttpServletRequest request,@RequestBody ProjectReports.Export input){var c=requests.open(request);c.export();var data=reports.data(c.project(),input,base(request));return Map.of("baseline",data.baseline().info(),"template",data.template(),"rows",data.rows().stream().limit(100).toList(),"total",data.rows().size(),"diagrams",data.diagrams(),"relationships",data.relations().size(),"metrics",data.metrics());}
    @PostMapping("/{format}") @RequiresPermission(Permission.MODEL_EXPORT)
    public ResponseEntity<byte[]> export(HttpServletRequest request,@PathVariable String format,@RequestBody ProjectReports.Export input){var c=requests.open(request);c.export();if(!Set.of("docx","xlsx").contains(format))throw new com.scofen.model.core.ValidationException("请选择 DOCX 或 XLSX");var data=reports.data(c.project(),input,base(request));byte[] bytes=format.equals("docx")?reports.docx(data,input.images()):reports.xlsx(data);return ResponseEntity.ok().contentType(MediaType.parseMediaType(format.equals("docx")?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(data.template().title()+"-rev"+data.baseline().info().revision()+"."+format,StandardCharsets.UTF_8).build().toString()).body(bytes);}
    private static String base(HttpServletRequest request){return request.getRequestURL().toString().split("/api/project/")[0]+"/";}
}
