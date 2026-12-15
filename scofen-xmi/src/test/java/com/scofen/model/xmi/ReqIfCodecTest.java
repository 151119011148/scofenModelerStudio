package com.scofen.model.xmi;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import javax.xml.XMLConstants;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.SchemaFactory;
import org.w3c.dom.ls.*;
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class ReqIfCodecTest {
    static Path fixture(){return Path.of("../tools/verify/fixtures/engineering.reqif");}
    @Test void sevenTypesRelationsRepeatedHierarchyAndRichTextSurviveExchange()throws Exception{
        var read=ReqIfCodec.read("engineering.reqif",Files.readAllBytes(fixture()));var doc=read.document();assertThat(doc.datatypes()).hasSize(7);assertThat(doc.specifications()).hasSize(2);assertThat(doc.objects().get(0).values()).containsEntry("a_count",3L).containsEntry("a_mass",12.5d).containsEntry("a_enabled",true).containsEntry("a_priority",List.of("enum_low","enum_high"));assertThat(doc.objects().get(0).values().get("a_text").toString()).contains("strong","diagram.png","加粗");assertThat(doc.relations().get(0).values()).containsEntry("a_confirmed",false);
        var output=ReqIfWriter.write(doc);var back=ReqIfCodec.readXml(output);assertThat(back.objects()).containsExactlyElementsOf(doc.objects());assertThat(back.relations()).containsExactlyElementsOf(doc.relations());assertThat(back.specifications().get(0).children().get(0).children().get(0).object()).isEqualTo("REQ_2");assertThat(back.types().get(0).attributes().get(7).defaultValue()).isEqualTo("默认备注");
    }
    @Test void archivesPreserveAttachmentBytesAndNeverExtractPaths()throws Exception{
        byte[] bytes=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=");var file=new ReqIfCodec.Attachment("diagram.png","image/png",ReqIfCodec.sha(bytes),Base64.getEncoder().encodeToString(bytes));var archive=ReqIfCodec.zip("engineering.reqif",Files.readString(fixture()),List.of(file));var read=ReqIfCodec.read("test.reqifz",archive);assertThat(read.attachments()).containsExactly(file);assertThat(read.document().audit()).noneMatch(i -> i.feature().equals("attachment"));
        assertThatThrownBy(() -> ReqIfCodec.zip("../bad.reqif","",List.of())).isInstanceOf(ExchangeException.class);assertThatThrownBy(() -> ReqIfCodec.readXml("<!DOCTYPE x [<!ENTITY z SYSTEM 'file:///secret'>]><REQ-IF/>" )).isInstanceOf(ExchangeException.class);
    }
    @Test void unsafeRichTextIsRemovedAndInvalidTypedValuesAreRejected()throws Exception{
        String source=Files.readString(fixture()).replace("<xhtml:strong>","<xhtml:script>window.bad=true</xhtml:script><xhtml:strong onclick=\"bad()\">");var read=ReqIfCodec.readXml(source);assertThat(read.objects().get(0).values().get("a_text").toString()).doesNotContain("script","onclick","window.bad");assertThat(read.audit()).anyMatch(i -> i.feature().startsWith("xhtml-"));
        assertThatThrownBy(() -> ReqIfCodec.readXml(source.replace("THE-VALUE=\"3\"","THE-VALUE=\"1001\""))).isInstanceOf(ExchangeException.class);assertThatThrownBy(() -> ReqIfCodec.readXml(source.replace("<ENUM-VALUE-REF>enum_low</ENUM-VALUE-REF>","<ENUM-VALUE-REF>missing</ENUM-VALUE-REF>"))).isInstanceOf(ExchangeException.class);
    }
    @Test @EnabledIfEnvironmentVariable(named="SCOFEN_REQIF_SCHEMAS",matches=".+") void outputValidatesAgainstIndependentOmgSchemaCachedFromEclipseRmf()throws Exception{
        var folder=Path.of(System.getenv("SCOFEN_REQIF_SCHEMAS")).toAbsolutePath();var factory=SchemaFactory.newInstance(XMLConstants.W3C_XML_SCHEMA_NS_URI);factory.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD,"");factory.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA,"");
        factory.setResourceResolver((type,namespace,publicId,systemId,base) -> {String name=systemId.substring(systemId.lastIndexOf('/')+1);Path path=folder.resolve(name);if(!path.getParent().equals(folder)||!Files.isRegularFile(path))throw new IllegalStateException("Uncached schema: "+systemId);try{var input=new SimpleInput();input.setSystemId(path.toUri().toString());input.setByteStream(Files.newInputStream(path));return input;}catch(IOException e){throw new UncheckedIOException(e);}});
        var schema=factory.newSchema(folder.resolve("reqif.xsd").toFile());schema.newValidator().validate(new StreamSource(fixture().toFile()));String xml=ReqIfWriter.write(ReqIfCodec.readXml(Files.readString(fixture())));schema.newValidator().validate(new StreamSource(new StringReader(xml)));
    }
    private static class SimpleInput implements LSInput {
        private InputStream bytes;private String system;public Reader getCharacterStream(){return null;}public void setCharacterStream(Reader r){}public InputStream getByteStream(){return bytes;}public void setByteStream(InputStream v){bytes=v;}public String getStringData(){return null;}public void setStringData(String v){}public String getSystemId(){return system;}public void setSystemId(String v){system=v;}public String getPublicId(){return null;}public void setPublicId(String v){}public String getBaseURI(){return system;}public void setBaseURI(String v){}public String getEncoding(){return StandardCharsets.UTF_8.name();}public void setEncoding(String v){}public boolean getCertifiedText(){return false;}public void setCertifiedText(boolean v){}
    }
}
