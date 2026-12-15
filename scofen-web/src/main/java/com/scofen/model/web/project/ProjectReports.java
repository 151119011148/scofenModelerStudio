package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.springframework.stereotype.Component;
import org.apache.poi.xwpf.usermodel.*;
import org.apache.poi.xssf.usermodel.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.util.Units;
import java.io.*;
import java.util.*;

/** Report content and template definitions are resolved exclusively from one immutable baseline. */
@Component
final class ProjectReports {
    static final String KIND="engineering-report";
    record Template(String id,String name,String title,String queryId,List<String> columns,List<String> sections,List<String> diagrams,String orientation) {}
    record Image(String diagramId,String png) {}
    record Export(String baseline,String template,List<Image> images) {}
    record Row(String id,String name,List<Object> values,Map<String,String> style) {}
    record Data(ProjectWorkflow.Baseline baseline,Template template,List<Row> rows,List<Diagram> diagrams,List<Relationship> relations,List<ProjectChecks.MetricValue> metrics,ProjectChecks.Report rules,List<ProjectAnalysis.Difference> changes,String baseUrl) {}
    static final Set<String> SECTIONS=Set.of("elements","trace","quality","reviews","evidence","diagrams","changes");
    private final ProjectRecords records;private final ProjectWorkflow workflow;private final ProjectStyles styles;private final ProjectChecks checks;
    ProjectReports(ProjectRecords records,ProjectWorkflow workflow,ProjectStyles styles,ProjectChecks checks){this.records=records;this.workflow=workflow;this.styles=styles;this.checks=checks;}
    static List<Template> builtins(){return List.of(new Template("acceptance","验收与追溯","模型验收交付", "",List.of("name","type","properties.id","documentation"),List.of("elements","trace","quality","reviews","evidence","diagrams","changes"),List.of(),"portrait"),new Template("architecture","架构设计","架构设计交付","",List.of("name","type","ownerId","documentation"),List.of("elements","trace","diagrams","changes"),List.of(),"landscape"));}
    List<Template> list(String project){return records.list(project,KIND,Template.class);}
    Template save(String project,Template input,ModelSnapshot model){
        if(input==null||input.columns()==null||input.columns().isEmpty()||input.columns().size()>30||input.sections()==null||!SECTIONS.containsAll(input.sections())||input.sections().isEmpty()||input.diagrams()==null||input.diagrams().size()>40||!Set.of("portrait","landscape").contains(Objects.toString(input.orientation(),"")))throw new ValidationException("请选择有效的报告列、章节、方向和不超过40张图");
        if(input.columns().stream().anyMatch(c -> c==null||!c.matches("[A-Za-z_$][A-Za-z0-9_.$:-]{0,119}")))throw new ValidationException("报告列应为模型字段或 properties / taggedValues 路径");
        String query=Objects.toString(input.queryId(),"");if(!query.isBlank())records.find(project,ProjectQueries.QUERY,query,ProjectQueries.Definition.class).orElseThrow(() -> new ValidationException("查询不存在"));
        if(input.diagrams().stream().anyMatch(id -> model.diagrams().stream().noneMatch(d -> d.id().equals(id))))throw new ValidationException("报告包含不存在的图");
        var value=new Template(ProjectQueries.identifier(input.id()),ProjectQueries.name(input.name()),ProjectQueries.name(input.title()),query,List.copyOf(input.columns()),input.sections().stream().distinct().toList(),input.diagrams().stream().distinct().toList(),input.orientation());records.save(project,KIND,value.id(),value);return value;
    }
    List<Template> frozen(String project,String baseline){var result=new ArrayList<>(builtins());result.addAll(ProjectConfigurationSnapshot.values(workflow.baseline(project,baseline).configuration(),KIND,Template.class));return result;}
    Data data(String project,Export input,String baseUrl){
        var baseline=workflow.baseline(project,input.baseline());var template=frozen(project,input.baseline()).stream().filter(t -> t.id().equals(input.template())).findFirst().orElseThrow(() -> new ValidationException("该基线中没有此报告模板，请保存模板后重新发布基线"));var model=baseline.snapshot();
        ModelQuery.Spec query=ModelQuery.Spec.all();if(!template.queryId().isBlank())query=ProjectConfigurationSnapshot.values(baseline.configuration(),ProjectQueries.QUERY,ProjectQueries.Definition.class).stream().filter(q -> q.id().equals(template.queryId())).findFirst().orElseThrow(() -> new ValidationException("冻结模板引用的查询不存在")).spec();
        var ids=new LinkedHashSet<>(new ModelQuery(model).select(query));ids.removeAll(ExtensionLibrary.subtreeIds(model.elements()));if(ids.size()>20000)throw new ValidationException("报告超过20000个模型对象，请缩小查询范围");
        var resolved=styles.resolve(model,ProjectConfigurationSnapshot.values(baseline.configuration(),ProjectStyles.KIND,ProjectStyles.Definition.class));
        var fields=new ModelQuery(model);
        var rows=model.elements().stream().filter(e -> ids.contains(e.id())).map(e -> new Row(e.id(),e.name(),template.columns().stream().map(c -> SemanticModel.is(e,UmlMetaclass.PORT)&&Set.of("provided","required","properties.provided","properties.required").contains(c)?fields.field(e,c):field(e,c)).toList(),resolved.nodes().getOrDefault(e.id(),Map.of()))).toList();
        var diagrams=model.diagrams().stream().filter(d -> template.diagrams().isEmpty()?d.elementIds().stream().anyMatch(ids::contains):template.diagrams().contains(d.id())).toList();if(diagrams.size()>40)throw new ValidationException("报告超过40张图，请在模板中指定图表范围");
        var relations=model.relationships().stream().filter(r -> ids.contains(r.sourceId())||ids.contains(r.targetId())).toList();
        var metrics=checks.evaluate(model,ProjectConfigurationSnapshot.values(baseline.configuration(),ProjectChecks.METRIC,ProjectChecks.Metric.class));
        var rules=checks.check(model,ProjectConfigurationSnapshot.values(baseline.configuration(),ProjectChecks.RULE,ProjectChecks.Rule.class),ProjectConfigurationSnapshot.values(baseline.configuration(),ProjectChecks.SUPPRESSION,ProjectChecks.Suppression.class));
        var changes=baseline.info().comparedTo()==null||baseline.info().comparedTo().isBlank()?List.<ProjectAnalysis.Difference>of():ProjectAnalysis.diff(workflow.baseline(project,baseline.info().comparedTo()).snapshot(),model);
        return new Data(baseline,template,rows,diagrams,relations,metrics,rules,changes,baseUrl+"?project="+enc(project)+"&baseline="+enc(baseline.info().id()));
    }
    static Object field(ModelElement e,String column){Object value=switch(column){case "id" -> e.id();case "name" -> e.name();case "type","$type" -> e.type();case "ownerId","$ownerId" -> e.ownerId();case "documentation" -> e.documentation();default -> null;};if(value!=null)return value;
        if(column.startsWith("properties."))value=e.property(column.substring(11));else if(column.startsWith("taggedValues."))value=e.taggedValues().get(column.substring(13));else value=e.property(column);return value==null?"":value;
    }
    private static String enc(String text){return java.net.URLEncoder.encode(text,java.nio.charset.StandardCharsets.UTF_8);}
    static String text(Object value){String s=value instanceof Collection<?> c?String.join(", ",c.stream().map(String::valueOf).toList()):Objects.toString(value,"");return s.length()>30000?s.substring(0,30000)+"…":s;}
    static String link(Data data,String kind,String id){return data.baseUrl()+"&kind="+kind+"&object="+enc(id);}
    private static void heading(XWPFDocument doc,String text,int level){var p=doc.createParagraph();p.setStyle("Heading"+level);var run=p.createRun();run.setText(text);run.setFontFamily("Microsoft YaHei");run.setFontSize(level==1?18:14);run.setBold(true);}
    private static void paragraph(XWPFDocument doc,String value){var run=doc.createParagraph().createRun();run.setFontFamily("Microsoft YaHei");run.setFontSize(10);run.setText(text(value));}
    private static XWPFTable table(XWPFDocument doc,List<String> headers,List<List<String>> values){var table=doc.createTable(1,headers.size());for(int c=0;c<headers.size();c++){table.getRow(0).getCell(c).setText(headers.get(c));table.getRow(0).getCell(c).setColor("E6EDF5");}table.getRow(0).setRepeatHeader(true);for(var row:values){var target=table.createRow();for(int c=0;c<headers.size();c++)target.getCell(c).setText(c<row.size()?text(row.get(c)):"");}return table;}
    byte[] docx(Data data,List<Image> supplied) {
        var images=images(data,supplied);
        try(var doc=new XWPFDocument();var out=new ByteArrayOutputStream()){
            doc.getProperties().getCoreProperties().setTitle(data.template().title());doc.getProperties().getCoreProperties().setDescription("Frozen baseline "+data.baseline().info().id()+" / revision "+data.baseline().info().revision());
            var page=doc.getDocument().getBody().addNewSectPr().addNewPgSz();boolean landscape=data.template().orientation().equals("landscape");page.setW(landscape?16838:11906);page.setH(landscape?11906:16838);
            heading(doc,data.template().title(),1);paragraph(doc,data.baseline().info().name()+" · rev "+data.baseline().info().revision()+" · "+data.baseline().info().at());paragraph(doc,"发布人："+data.baseline().info().author()+"；固定基线："+data.baseline().info().id());paragraph(doc,"模板："+data.template().name()+"；查询、规则、度量和共享样式来自该基线。当前工作模型的修改不参与交付。");
            heading(doc,"目录",1);doc.createParagraph().getCTP().addNewFldSimple().setInstr("TOC \\o \"1-2\" \\h \\z \\u");doc.enforceUpdateFields();
            if(data.template().sections().contains("elements")){heading(doc,"模型对象与属性",1);var grid=table(doc,data.template().columns(),data.rows().stream().map(r -> r.values().stream().map(ProjectReports::text).toList()).toList());for(int i=0;i<data.rows().size();i++){var row=data.rows().get(i);for(var cell:grid.getRow(i+1).getTableCells()){String fill=row.style().get("fill"),color=row.style().get("fontColor");if(fill!=null&&fill.matches("#[0-9A-Fa-f]{6}"))cell.setColor(fill.substring(1));if(color!=null&&color.matches("#[0-9A-Fa-f]{6}"))for(var p:cell.getParagraphs())for(var run:p.getRuns())run.setColor(color.substring(1));}var p=doc.createParagraph();var run=p.createHyperlinkRun(link(data,"element",row.id()));run.setText(row.name()+" · "+row.id());run.setColor("2368B0");}}
            if(data.template().sections().contains("trace")){heading(doc,"关系与追溯",1);table(doc,List.of("关系","类型","源","目标"),data.relations().stream().map(r -> List.of(r.displayName(),r.type(),r.sourceId(),r.targetId())).toList());}
            if(data.template().sections().contains("quality")){heading(doc,"规则与度量",1);table(doc,List.of("度量","值","缺值","阈值通过"),data.metrics().stream().map(m -> List.of(m.name(),text(m.value()),""+m.missing(),""+m.withinLimits())).toList());table(doc,List.of("严重度","对象","说明","抑制理由"),data.rules().findings().stream().map(f -> List.of(f.issue().severity(),f.issue().targetName(),f.issue().message(),f.suppression()==null?"":f.suppression().reason())).toList());}
            if(data.template().sections().contains("reviews")){heading(doc,"评审与结论",1);table(doc,List.of("对象","阶段","指派","决定","消息"),data.baseline().reviews().stream().map(r -> List.of(r.target().label(),r.phase(),Objects.toString(r.assignee(),""),Objects.toString(r.decision(),""),String.join("\n",r.messages().stream().map(m -> m.authorName()+": "+m.text()).toList()))).toList());}
            if(data.template().sections().contains("evidence")){heading(doc,"测试证据",1);table(doc,List.of("需求","测试","结果","证据来源","执行版本"),data.baseline().evidence().stream().map(e -> List.of(e.requirementId(),e.testId(),e.result(),e.source(),""+e.revision())).toList());}
            if(data.template().sections().contains("changes")){heading(doc,"相对发布基线的差异",1);table(doc,List.of("对象","字段","原值","新值"),data.changes().stream().map(d -> List.of(d.label(),d.field(),text(d.before()),text(d.after()))).toList());}
            if(data.template().sections().contains("diagrams")){heading(doc,"模型图册",1);for(var diagram:data.diagrams()){
                heading(doc,diagram.name(),2);var p=doc.createParagraph();p.createHyperlinkRun(link(data,"diagram",diagram.id())).setText(diagram.id()+" · 固定基线图");byte[] bytes=images.get(diagram.id());if(bytes==null){paragraph(doc,"未附图像，可通过固定基线链接打开图表。");continue;}
                var image=javax.imageio.ImageIO.read(new ByteArrayInputStream(bytes));double scale=Math.min((landscape?700.0:480)/image.getWidth(),620.0/image.getHeight());doc.createParagraph().createRun().addPicture(new ByteArrayInputStream(bytes),Document.PICTURE_TYPE_PNG,diagram.id()+".png",Units.toEMU(image.getWidth()*scale),Units.toEMU(image.getHeight()*scale));
            }}
            for(var table:doc.getTables())for(var row:table.getRows())for(var cell:row.getTableCells())for(var p:cell.getParagraphs())for(var run:p.getRuns()){run.setFontFamily("Microsoft YaHei");run.setFontFamily("Microsoft YaHei",XWPFRun.FontCharRange.eastAsia);run.setFontSize(10);}
            doc.write(out);return out.toByteArray();
        }catch(Exception e){throw new ValidationException("DOCX 生成失败："+e.getMessage());}
    }
    byte[] xlsx(Data data){try(var book=new XSSFWorkbook();var out=new ByteArrayOutputStream()){
        sheet(book,"交付来源",List.of("字段","值"),List.of(List.of("报告",data.template().title()),List.of("基线",data.baseline().info().id()),List.of("版本",data.baseline().info().revision()),List.of("发布名称",data.baseline().info().name()),List.of("发布时刻",data.baseline().info().at()),List.of("模板",data.template().name()),List.of("来源链接",data.baseUrl())));
        var elements=sheet(book,"模型对象",concat(data.template().columns(),"固定基线链接"),data.rows().stream().map(r -> {var values=new ArrayList<Object>(r.values());values.add(link(data,"element",r.id()));return values;}).toList());
        var styleCache=new HashMap<Map<String,String>,CellStyle>();for(int r=0;r<data.rows().size();r++){var row=data.rows().get(r);if(row.style().isEmpty())continue;var style=styleCache.computeIfAbsent(row.style(),s -> {var st=book.createCellStyle();st.setWrapText(true);String fill=s.get("fill");if(fill!=null&&fill.matches("#[0-9A-Fa-f]{6}")){((XSSFCellStyle)st).setFillForegroundColor(new XSSFColor(java.awt.Color.decode(fill),null));st.setFillPattern(FillPatternType.SOLID_FOREGROUND);}var font=book.createFont();font.setFontName("Microsoft YaHei");font.setFontHeightInPoints((short)11);String color=s.get("fontColor");if(color!=null&&color.matches("#[0-9A-Fa-f]{6}"))font.setColor(new XSSFColor(java.awt.Color.decode(color),null));st.setFont(font);return st;});for(var cell:elements.getRow(r+1))cell.setCellStyle(style);}
        if(data.template().sections().contains("trace"))sheet(book,"追溯关系",List.of("ID","类型","源","目标","名称"),data.relations().stream().map(r -> List.of(r.id(),r.type(),r.sourceId(),r.targetId(),r.displayName())).toList());
        if(data.template().sections().contains("quality")){sheet(book,"度量",List.of("名称","值","样本","缺值","阈值通过"),data.metrics().stream().map(m -> List.of(m.name(),m.value()==null?"":m.value(),m.samples(),m.missing(),m.withinLimits())).toList());sheet(book,"规则问题",List.of("规则","对象","严重度","消息","抑制理由"),data.rules().findings().stream().map(f -> List.of(f.ruleId(),f.issue().targetId(),f.issue().severity(),f.issue().message(),f.suppression()==null?"":f.suppression().reason())).toList());}
        if(data.template().sections().contains("evidence"))sheet(book,"测试证据",List.of("需求","测试","结果","来源","执行版本"),data.baseline().evidence().stream().map(e -> List.of(e.requirementId(),e.testId(),e.result(),e.source(),e.revision())).toList());
        if(data.template().sections().contains("reviews"))sheet(book,"评审结论",List.of("ID","对象","阶段","指派","结论"),data.baseline().reviews().stream().map(r -> List.of(r.id(),r.target().id(),r.phase(),Objects.toString(r.assignee(),""),Objects.toString(r.decision(),""))).toList());
        if(data.template().sections().contains("changes"))sheet(book,"基线差异",List.of("对象","字段","原值","新值"),data.changes().stream().map(d -> List.of(d.label(),d.field(),text(d.before()),text(d.after()))).toList());
        if(data.template().sections().contains("diagrams"))sheet(book,"图册索引",List.of("图","图种","图元数","固定基线链接"),data.diagrams().stream().map(d -> List.of(d.name(),d.kind().code(),d.elementIds().size(),link(data,"diagram",d.id()))).toList());book.write(out);return out.toByteArray();
    }catch(Exception e){throw new ValidationException("XLSX 生成失败："+e.getMessage());}}
    private static List<String> concat(List<String> columns,String extra){var result=new ArrayList<>(columns);result.add(extra);return result;}
    private static XSSFSheet sheet(XSSFWorkbook book,String name,List<String> columns,List<? extends List<?>> rows){var sheet=book.createSheet(name);sheet.createFreezePane(0,1);var head=book.createCellStyle();head.setFillForegroundColor(IndexedColors.PALE_BLUE.getIndex());head.setFillPattern(FillPatternType.SOLID_FOREGROUND);var font=book.createFont();font.setBold(true);font.setFontName("Microsoft YaHei");head.setFont(font);var header=sheet.createRow(0);for(int c=0;c<columns.size();c++){header.createCell(c).setCellValue(columns.get(c));header.getCell(c).setCellStyle(head);sheet.setColumnWidth(c,Math.min(80,c==0?32:45)*256);}
        for(int r=0;r<rows.size();r++){var row=sheet.createRow(r+1);for(int c=0;c<rows.get(r).size();c++){var cell=row.createCell(c);Object value=rows.get(r).get(c);if(value instanceof Number n&&Double.isFinite(n.doubleValue()))cell.setCellValue(n.doubleValue());else if(value instanceof Boolean b)cell.setCellValue(b);else cell.setCellValue(text(value));String s=text(value);if(s.startsWith("http://")||s.startsWith("https://")){var link=book.getCreationHelper().createHyperlink(HyperlinkType.URL);link.setAddress(s);cell.setHyperlink(link);}}}sheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0,rows.size(),0,columns.size()-1));return sheet;
    }
    private static Map<String,byte[]> images(Data data,List<Image> input){var result=new HashMap<String,byte[]>();int total=0;if(input==null)return result;if(input.size()>40)throw new ValidationException("报告图片最多40张");for(var image:input){if(image.png()==null||image.png().length()>5500000||data.diagrams().stream().noneMatch(d -> d.id().equals(image.diagramId())))throw new ValidationException("报告图片范围或大小无效");try{byte[] bytes=Base64.getDecoder().decode(image.png());total+=bytes.length;if(total>25000000)throw new ValidationException("报告图片总量超过25MB");try(var stream=javax.imageio.ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))){var readers=javax.imageio.ImageIO.getImageReaders(stream);if(!readers.hasNext())throw new ValidationException("无法识别报告 PNG 图片");var reader=readers.next();try{reader.setInput(stream);if(!reader.getFormatName().equalsIgnoreCase("png")||(long)reader.getWidth(0)*reader.getHeight(0)>16000000)throw new ValidationException("报告图片格式或像素超过限制");}finally{reader.dispose();}}if(result.put(image.diagramId(),bytes)!=null)throw new ValidationException("报告图片重复");}catch(IOException|IllegalArgumentException e){throw new ValidationException("无效报告图片");}}return result;}
}
