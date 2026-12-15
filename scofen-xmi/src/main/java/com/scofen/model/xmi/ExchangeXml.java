package com.scofen.model.xmi;

import org.w3c.dom.*;
import org.xml.sax.InputSource;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.*;
import java.util.*;

final class ExchangeXml {
    static Document parse(String source){try{
        var factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING,true);factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA,"");factory.setAttribute("jdk.xml.maxElementDepth",256);return factory.newDocumentBuilder().parse(new InputSource(new StringReader(source)));
    }catch(Exception e){throw new ExchangeException("不能解析交换XML："+e.getMessage(),e);}}
    static Document create(){try{var factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);return factory.newDocumentBuilder().newDocument();}catch(Exception e){throw new ExchangeException("不能创建交换XML",e);}}
    static String serialize(Node node){try{var factory=TransformerFactory.newInstance();factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING,true);factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET,"");var transformer=factory.newTransformer();transformer.setOutputProperty("omit-xml-declaration",node instanceof Document?"no":"yes");transformer.setOutputProperty("encoding","UTF-8");var text=new StringWriter();transformer.transform(new DOMSource(node),new StreamResult(text));return text.toString();}catch(Exception e){throw new ExchangeException("不能写入交换XML",e);}}
    static List<Element> children(Element parent){var list=new ArrayList<Element>();if(parent!=null)for(Node node=parent.getFirstChild();node!=null;node=node.getNextSibling())if(node instanceof Element e)list.add(e);return list;}
    static Element child(Element parent,String name){return children(parent).stream().filter(e -> name.equals(e.getLocalName())).findFirst().orElse(null);}
    static String text(Element e){return e==null?"":e.getTextContent().trim();}
    static List<Element> descendants(Element root,String name){var list=new ArrayList<Element>();var nodes=root.getElementsByTagNameNS("*",name);for(int i=0;i<nodes.getLength();i++)list.add((Element)nodes.item(i));return list;}
    static String reference(Element parent,String wrapper){return text(children(child(parent,wrapper)).stream().findFirst().orElse(null));}
}
