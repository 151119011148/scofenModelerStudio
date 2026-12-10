import type { ModelElement } from './types'

const xml = (value: string) => value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/\r/g, '&#13;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;')

export function exportReqIf(elements: ModelElement[], name: string): string | null {
  const rows = elements.filter(element => /requirement/i.test(element.type))
  if (!rows.length) return null
  const date = new Date().toISOString()
  const ids = new Map(rows.map(row => [row.id, '_req_' + [...new TextEncoder().encode(row.id)]
    .map(byte => byte.toString(16).padStart(2, '0')).join('')]))
  const groups = new Map<string | null, ModelElement[]>()
  for (const row of rows) {
    const parent = row.ownerId && ids.has(row.ownerId) ? row.ownerId : null
    const group = groups.get(parent) ?? []
    group.push(row)
    groups.set(parent, group)
  }
  const hierarchy = (owner: string | null, visited: Set<string>): string => (groups.get(owner) ?? []).map(row => {
    if (visited.has(row.id)) return ''
    visited.add(row.id)
    const id = ids.get(row.id)
    const nested = hierarchy(row.id, visited)
    return '<SPEC-HIERARCHY IDENTIFIER="_hierarchy' + id + '" LAST-CHANGE="' + date + '">'
      + (nested ? '<CHILDREN>' + nested + '</CHILDREN>' : '')
      + '<OBJECT><SPEC-OBJECT-REF>' + id + '</SPEC-OBJECT-REF></OBJECT></SPEC-HIERARCHY>'
  }).join('')
  const attributes = [['Name', 'name'], ['Text', 'text'], ['Status', 'status']]
  const schema = attributes.map(([label, key]) => '<ATTRIBUTE-DEFINITION-STRING IDENTIFIER="_attr_' + key
    + '" LAST-CHANGE="' + date + '" LONG-NAME="' + label + '"><TYPE><DATATYPE-DEFINITION-STRING-REF>_string'
    + '</DATATYPE-DEFINITION-STRING-REF></TYPE></ATTRIBUTE-DEFINITION-STRING>').join('')
  const objects = rows.map(row => {
    const values = [row.name, String(row.properties?.text ?? row.documentation ?? ''), String(row.properties?.requirementStatus ?? '')]
    return '<SPEC-OBJECT IDENTIFIER="' + ids.get(row.id) + '" LONG-NAME="' + xml(row.name) + '" LAST-CHANGE="' + date
      + '"><VALUES>' + attributes.map(([, key], index) =>
        '<ATTRIBUTE-VALUE-STRING THE-VALUE="' + xml(values[index]) + '"><DEFINITION>'
        + '<ATTRIBUTE-DEFINITION-STRING-REF>_attr_' + key + '</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>').join('')
      + '</VALUES><TYPE><SPEC-OBJECT-TYPE-REF>_requirement</SPEC-OBJECT-TYPE-REF></TYPE></SPEC-OBJECT>'
  }).join('')
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + '<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd"><THE-HEADER><REQ-IF-HEADER IDENTIFIER="_header">'
    + '<CREATION-TIME>' + date + '</CREATION-TIME><REQ-IF-TOOL-ID>Scofen Modeler Studio</REQ-IF-TOOL-ID>'
    + '<REQ-IF-VERSION>1.2</REQ-IF-VERSION><SOURCE-TOOL-ID>Scofen</SOURCE-TOOL-ID><TITLE>' + xml(name) + '</TITLE>'
    + '</REQ-IF-HEADER></THE-HEADER><CORE-CONTENT><REQ-IF-CONTENT><DATATYPES>'
    + '<DATATYPE-DEFINITION-STRING IDENTIFIER="_string" LAST-CHANGE="' + date + '" MAX-LENGTH="200000"/></DATATYPES>'
    + '<SPEC-TYPES><SPEC-OBJECT-TYPE IDENTIFIER="_requirement" LAST-CHANGE="' + date + '" LONG-NAME="Requirement">'
    + '<SPEC-ATTRIBUTES>' + schema + '</SPEC-ATTRIBUTES></SPEC-OBJECT-TYPE><SPECIFICATION-TYPE IDENTIFIER="_spec_type" LAST-CHANGE="' + date
    + '"/></SPEC-TYPES><SPEC-OBJECTS>' + objects + '</SPEC-OBJECTS><SPECIFICATIONS>'
    + '<SPECIFICATION IDENTIFIER="_spec" LAST-CHANGE="' + date + '" LONG-NAME="' + xml(name) + '"><TYPE>'
    + '<SPECIFICATION-TYPE-REF>_spec_type</SPECIFICATION-TYPE-REF></TYPE><CHILDREN>' + hierarchy(null, new Set())
    + '</CHILDREN></SPECIFICATION></SPECIFICATIONS></REQ-IF-CONTENT></CORE-CONTENT></REQ-IF>'
}
