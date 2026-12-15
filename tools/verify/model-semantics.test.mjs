import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
const require=createRequire(new URL('../../frontend/package.json',import.meta.url)),{build}=require('esbuild')
const output=await build({entryPoints:[fileURLToPath(new URL('../../frontend/src/modelSheet.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'node'})
const {sheetValue}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'))
const e=(id,type,properties={})=>({id,type,name:id,properties,stereotypes:[],taggedValues:{}})
test('Property sheets derive Port contracts from editable interface type and conjugation',()=>{
 const caller=e('caller','Port',{type:'api',isConjugated:true}),provider=e('provider','Port',{type:'api'}),model={revision:0,elements:[e('api','Interface'),caller,provider],relationships:[],diagrams:[],notations:[]}
 assert.deepEqual(sheetValue(caller,'required',model),['api']);assert.deepEqual(sheetValue(caller,'provided',model),[]);assert.deepEqual(sheetValue(provider,'provided',model),['api']);assert.equal(provider.properties.provided,undefined)
})
test('Inherited classifier realizations and usages contribute to the live contract',()=>{
 const port=e('port','Port',{type:'child'}),model={revision:0,elements:[e('api','Interface'),e('other','Interface'),e('base','Component'),e('child','Component'),port],relationships:[{type:'generalization',sourceId:'child',targetId:'base'},{type:'interfaceRealization',sourceId:'base',targetId:'api'},{type:'usage',sourceId:'base',targetId:'other'}],diagrams:[],notations:[]}
 assert.deepEqual(sheetValue(port,'provided',model),['api']);assert.deepEqual(sheetValue(port,'required',model),['other'])
 const updated={...model,revision:1,elements:model.elements.map(e=>e.id==='port'?{...e,properties:{...e.properties,isConjugated:true}}:e)}
 assert.deepEqual(sheetValue(updated.elements.at(-1),'provided',updated),['other']);assert.deepEqual(sheetValue(updated.elements.at(-1),'required',updated),['api'])
})
