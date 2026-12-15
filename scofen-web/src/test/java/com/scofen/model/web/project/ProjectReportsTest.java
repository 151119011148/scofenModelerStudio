package com.scofen.model.web.project;
import com.scofen.model.core.*;
import com.scofen.model.metamodel.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.ss.usermodel.CellType;
import java.io.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class ProjectReportsTest {
    @Test void engineeringDeliveryExcludesTheWholeBuiltinMetamodelButKeepsUserProfiles() {
        var elements=new ArrayList<>(model().elements());elements.add(ModelElement.of(ExtensionLibrary.UML_PROFILE_ID,"Profile","内置UML","root"));elements.add(ModelElement.of("mc-CLASS","Metaclass","内置Class",ExtensionLibrary.UML_PROFILE_ID));elements.add(ModelElement.of("my-profile","Profile","领域Profile","root"));elements.add(ModelElement.of("my-stereotype","Stereotype","领域构造型","my-profile"));
        var snapshot=new ModelSnapshot(17,elements,List.of(),model().diagrams(),List.of());String id=UUID.randomUUID().toString();records.save("p","baseline",id,new ProjectWorkflow.Baseline(new ProjectWorkflow.BaselineInfo(id,"冻结工程",17,"author","2026-12-15T00:00:00Z","",""),snapshot,List.of(),List.of(),Map.of()));
        var data=reports.data("p",new ProjectReports.Export(id,"acceptance",List.of()),"http://localhost/");
        assertThat(data.rows()).extracting(ProjectReports.Row::id).containsExactly("root","block","my-profile","my-stereotype");
    }
    final ProjectRecords records=new ProjectRecords(new StaticListableBeanFactory().getBeanProvider(JdbcTemplate.class));
    final ProjectWorkflow workflow=new ProjectWorkflow(records);final ProjectReports reports=new ProjectReports(records,workflow,new ProjectStyles(records),new ProjectChecks(records));
    ModelSnapshot model(){return new ModelSnapshot(17,List.of(ModelElement.of("root","Package","中文项目",null),ModelElement.of("block","Block","安全控制器","root").withProperty("isAbstract",true).withTaggedValues(Map.of("score","42"))),List.of(),List.of(new Diagram("d",DiagramKind.BDD,"中文架构图","root",List.of("block"),List.of())),List.of());}
    ProjectWorkflow.Baseline baseline(){var template=reports.save("p",new ProjectReports.Template("","中文验收模板","中文验收交付","",List.of("name","isAbstract","taggedValues.score"),List.of("elements","diagrams","quality"),List.of("d"),"portrait"),model());
        var config=ProjectConfigurationSnapshot.capture(records,"p");var b=new ProjectWorkflow.Baseline(new ProjectWorkflow.BaselineInfo(UUID.randomUUID().toString(),"冻结验收",17,"author","2026-12-15T00:00:00Z","",""),model(),List.of(),List.of(),config);records.save("p","baseline",b.info().id(),b);return b;}
    @Test void templateAndQueryAreFrozenAndWorkbookPreservesTypedCellsAndVersionLinks()throws Exception {
        var baseline=baseline();var template=reports.frozen("p",baseline.info().id()).stream().filter(t -> t.name().equals("中文验收模板")).findFirst().orElseThrow();
        reports.save("p",new ProjectReports.Template(template.id(),"后来改名","不应污染基线","",List.of("documentation"),List.of("elements"),List.of(),"landscape"),model());
        var data=reports.data("p",new ProjectReports.Export(baseline.info().id(),template.id(),List.of()),"http://localhost/modeler/");assertThat(data.template().title()).isEqualTo("中文验收交付");
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(reports.xlsx(data)))){var row=book.getSheet("模型对象").getRow(2);assertThat(row.getCell(0).getStringCellValue()).isEqualTo("安全控制器");assertThat(row.getCell(1).getCellType()).isEqualTo(CellType.BOOLEAN);assertThat(row.getCell(1).getBooleanCellValue()).isTrue();assertThat(row.getCell(3).getHyperlink().getAddress()).contains("baseline="+baseline.info().id()).contains("object=block");assertThat(book.getSheet("模型对象").getPaneInformation().isFreezePane()).isTrue();}
    }
    @Test void docxContainsRealHeadingsTocLinksAndEmbeddedPng()throws Exception {
        var baseline=baseline();var data=reports.data("p",new ProjectReports.Export(baseline.info().id(),"acceptance",List.of()),"http://localhost/modeler/");var image=new java.awt.image.BufferedImage(32,20,java.awt.image.BufferedImage.TYPE_INT_RGB);var bytes=new ByteArrayOutputStream();javax.imageio.ImageIO.write(image,"png",bytes);
        try(var doc=new XWPFDocument(new ByteArrayInputStream(reports.docx(data,List.of(new ProjectReports.Image("d",Base64.getEncoder().encodeToString(bytes.toByteArray()))))))){assertThat(doc.getAllPictures()).hasSize(1);assertThat(doc.getDocument().xmlText()).contains("TOC").contains("Heading1").contains("安全控制器").contains("中文架构图");assertThat(doc.getHyperlinks()).anyMatch(link -> link.getURL().contains("baseline="+baseline.info().id()));}
        assertThatThrownBy(() -> reports.docx(data,List.of(new ProjectReports.Image("missing","bad")))).isInstanceOf(ValidationException.class);
    }
    @Test void workbookNeverInterpretsModelTextAsAnExcelFormula()throws Exception {
        var baseline=baseline();var data=reports.data("p",new ProjectReports.Export(baseline.info().id(),"acceptance",List.of()),"http://localhost/");var rows=List.of(new ProjectReports.Row("id","=HYPERLINK()",List.of("=HYPERLINK(\"bad\")","+1","@SUM(1)","-2"),Map.of()));var modified=new ProjectReports.Data(data.baseline(),data.template(),rows,data.diagrams(),data.relations(),data.metrics(),data.rules(),data.changes(),data.baseUrl());
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(reports.xlsx(modified)))){assertThat(book.getSheet("模型对象").getRow(1).getCell(0).getCellType()).isEqualTo(CellType.STRING);}
    }
}
