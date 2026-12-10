package com.scofen.model.web.project;

import com.scofen.model.core.ValidationException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Maps ReqIF requirements to the existing import preview and stable external-ID workflow. */
final class ReqIfReader {
    private ReqIfReader() {}

    static RequirementImport.FileRows read(InputStream source) throws IOException {
        try {
            var factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            var root = factory.newDocumentBuilder().parse(source).getDocumentElement();
            if (!"REQ-IF".equals(root.getLocalName())) throw new ValidationException("无效的 ReqIF 根节点");
            Map<String, String> definitions = definitions(root);
            Map<String, List<String>> rows = new LinkedHashMap<>();
            var objects = root.getElementsByTagNameNS("*", "SPEC-OBJECT");
            if (objects.getLength() == 0 || objects.getLength() > 1000) {
                throw new ValidationException("ReqIF 需求数量必须在 1 到 1000 之间");
            }
            for (int i = 0; i < objects.getLength(); i++) {
                var object = (Element) objects.item(i);
                String id = object.getAttribute("IDENTIFIER");
                String name = object.getAttribute("LONG-NAME");
                String body = "", status = "";
                for (Element attribute : children(child(object, "VALUES"))) {
                    var references = children(child(attribute, "DEFINITION"));
                    if (references.isEmpty()) continue;
                    String label = definitions.getOrDefault(references.get(0).getTextContent().trim(), "");
                    String value = attribute.hasAttribute("THE-VALUE") ? attribute.getAttribute("THE-VALUE")
                            : text(child(attribute, "THE-VALUE"));
                    if (label.matches(".*(description|正文|描述|需求文本|text).*") && body.isBlank()) body = value;
                    if (label.matches("name|title|reqif.name|名称|标题") && !value.isBlank()) name = value;
                    if (label.matches("status|状态") && !value.isBlank()) status = value;
                }
                if (id.isBlank() || rows.putIfAbsent(id, List.of(id, "", name.isBlank() ? id : name, body, status)) != null) {
                    throw new ValidationException("ReqIF 包含重复或缺失的标识");
                }
            }
            Map<String, String> parents = new LinkedHashMap<>();
            var hierarchies = root.getElementsByTagNameNS("*", "SPEC-HIERARCHY");
            for (int index = 0; index < hierarchies.getLength(); index++) {
                var hierarchy = (Element) hierarchies.item(index);
                String id = objectRef(hierarchy);
                if (!rows.containsKey(id)) throw new ValidationException("ReqIF 层级引用了未定义对象：" + id);
                if (hierarchy.getParentNode().getParentNode() instanceof Element parent
                        && "SPEC-HIERARCHY".equals(parent.getLocalName())) {
                    String owner = objectRef(parent);
                    String existing = parents.putIfAbsent(id, owner);
                    if (existing != null && !existing.equals(owner)) throw new ValidationException("ReqIF 对象属于多个父需求：" + id);
                }
            }
            List<List<String>> ordered = rows.values().stream().map(row -> List.of(
                    row.get(0), parents.getOrDefault(row.get(0), ""), row.get(2), row.get(3), row.get(4))).toList();
            return new RequirementImport.FileRows(List.of("ID", "Parent ID", "Name", "Text", "Status"), ordered);
        } catch (SAXException | ParserConfigurationException ex) {
            throw new ValidationException("无法解析 ReqIF 文件");
        }
    }

    private static Map<String, String> definitions(Element root) {
        var nodes = root.getElementsByTagNameNS("*", "*");
        Map<String, String> result = new LinkedHashMap<>();
        for (int i = 0; i < nodes.getLength(); i++) {
            var element = (Element) nodes.item(i);
            if (element.getLocalName().startsWith("ATTRIBUTE-DEFINITION-") && element.hasAttribute("IDENTIFIER")) {
                result.put(element.getAttribute("IDENTIFIER"), element.getAttribute("LONG-NAME").trim().toLowerCase(Locale.ROOT));
            }
        }
        return result;
    }

    private static String objectRef(Element hierarchy) {
        return text(child(child(hierarchy, "OBJECT"), "SPEC-OBJECT-REF")).trim();
    }

    private static String text(Element element) {
        return element == null ? "" : element.getTextContent();
    }

    private static Element child(Element parent, String name) {
        return children(parent).stream().filter(node -> name.equals(node.getLocalName())).findFirst().orElse(null);
    }

    private static List<Element> children(Element parent) {
        List<Element> result = new ArrayList<>();
        if (parent != null) {
            for (var node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
                if (node instanceof Element element) result.add(element);
            }
        }
        return result;
    }
}
