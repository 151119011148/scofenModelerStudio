/** One engineering lifecycle uses the same requirements, architecture, reviews and deliveries. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { connect, waitFor } from './cdp-client.mjs'
const APP=process.env.APP_URL??'http://127.0.0.1:18315/scofen/modelerStudio/'
assert(['localhost','127.0.0.1'].includes(new URL(APP).hostname))
const page=await connect(),out=process.env.SCOFEN_SHOTS;assert(out)
let token,project
const request=async(path,body,method=body===undefined?'GET':'POST')=>fetch(APP+'api/'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(project?{'X-Scofen-Project':project}:{}),'X-Scofen-Session':'golden-lifecycle'},...(body===undefined?{}:{body:JSON.stringify(body)})})
const api=async(path,body,method)=>{const response=await request(path,body,method),text=await response.text();assert.equal(response.status,200,path+': '+text.slice(0,1000));return text?JSON.parse(text):null}
const cmd=async(type,payload)=>api('commands',{type,payload,baseRevision:(await api('model')).revision,clientCmdId:randomUUID()})
const check=(label,ok)=>{assert(ok,label);console.log('PASS — '+label)}
try{
 const auth=await api('auth/login',{username:'scofen',password:process.env.SCOFEN_PASSWORD??''});token=auth.token
 const space=(await api('workspaces')).spaces.find(s=>s.kind==='personal').code
 project=(await api('workspaces/projects',{spaceCode:space,name:'需求至交付完整黄金工程'})).id;const parent=project
 const xmi='<xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:uml="http://www.omg.org/spec/UML/20131001"><uml:Model xmi:id="foreignRoot" name="原始架构"><packagedElement xmi:type="uml:Class" xmi:id="externalClass" name="外部控制类"/></uml:Model></xmi:XMI>'
 await api('project/engineering/exchange/xmi',{revision:(await api('model')).revision,requestId:randomUUID(),source:{main:'architecture.uml',files:[{name:'architecture.uml',content:xmi}],aliases:{}},sidecar:'',editableSubset:false,acknowledge:true})
 let model=await api('model');const root=model.elements.find(e=>!e.ownerId).id
 const folder=await mkdtemp(join(out,'lifecycle-')),fixture=await readFile('tools/verify/fixtures/engineering.reqif','utf8'),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64')
 const bundle=async(count)=>{await writeFile(join(folder,'engineering.reqif'),fixture.replace('THE-VALUE="3"','THE-VALUE="'+count+'"'));await writeFile(join(folder,'diagram.png'),png);const file=join(folder,'requirements-'+count+'.reqifz');const zip=spawnSync('jar',['--create','--file',file,'--no-manifest','-C',folder,'engineering.reqif','-C',folder,'diagram.png'],{windowsHide:true});assert.equal(zip.status,0,String(zip.stderr));return (await readFile(file)).toString('base64')}
 const source=(content,revision)=>({revision,requestId:randomUUID(),source:'安全需求来源',ownerId:root,filename:'engineering.reqifz',content,choices:{},acknowledge:true})
 const original=await bundle(3);await api('project/engineering/reqif',source(original,model.revision));model=await api('model')
 const req=model.elements.find(e=>e.taggedValues?.['reqif:external']==='REQ_1'),container=req.taggedValues['reqif:source']
 await cmd('CREATE_ELEMENTS',{elements:[{id:'gold-system',type:'Block',name:'安全控制系统',ownerId:root},{id:'gold-sensor',type:'Block',name:'测量单元类型',ownerId:root},{id:'gold-part',type:'PartProperty',name:'测量单元',ownerId:'gold-system',properties:{type:'gold-sensor'}},{id:'gold-activity',type:'Activity',name:'安全处理活动',ownerId:'gold-system'},{id:'gold-read',type:'Action',name:'读取参数',ownerId:'gold-activity'},{id:'gold-check',type:'Action',name:'校验参数',ownerId:'gold-activity'},{id:'gold-test',type:'TestCase',name:'安全处理验收',ownerId:root}]})
 for(const [id,kind,name,elementIds,ownerId] of [['gold-bdd','bdd','安全系统定义',['gold-system','gold-sensor'],root],['gold-ibd','ibd','安全系统内部结构',['gold-part'],'gold-system'],['gold-act','act','安全处理行为',['gold-read','gold-check'],'gold-activity'],['gold-req','req','安全需求验证',[req.id,'gold-system','gold-test'],root]])await cmd('CREATE_DIAGRAM',{id,kind,name,ownerId,elementIds})
 for(const [id,type,sourceId,targetId,diagramId] of [['gold-satisfy','satisfy','gold-system',req.id,'gold-req'],['gold-verify','verify','gold-test',req.id,'gold-req'],['gold-flow','controlFlow','gold-read','gold-check','gold-act']])await cmd('CREATE_RELATIONSHIP',{id,type,sourceId,targetId,diagramId})
 const query=await api('project/engineering/queries',{id:'',name:'安全需求交付范围',spec:{types:['Requirement'],scopeIds:[container]}},'PUT')
 const template=await api('project/engineering/reports',{id:'',name:'安全工程交付',title:'安全工程交付',queryId:query.id,columns:['name','text','properties.reqif:attributes'],sections:['elements','trace','quality','reviews','evidence','diagrams','changes'],diagrams:['gold-bdd','gold-ibd','gold-act','gold-req'],orientation:'landscape'})
 model=await api('model');await api('project/evidence',{revision:model.revision,requirementId:req.id,testId:'gold-test',result:'pass',source:'同一工程的验收结果'},'PUT')
 const review=await api('project/reviews',{type:'element',id:req.id,text:'核对安全需求与系统及活动',revision:model.revision});await api('project/reviews/'+review.id+'/assign',{username:'scofen'},'PUT');await api('project/reviews/'+review.id,{operation:'approve',text:'安全需求已核对'})
 const initial=await api('project/baselines',{name:'安全工程初始基线',notes:'同一需求、架构、行为、验证、评审与证据',revision:model.revision})
 const branch=await api('project/branches',{baseline:initial.id,name:'安全需求增量分支'});project=branch.id
 check('Branch inherits the frozen query and delivery configuration',(await api('project/engineering/queries')).queries.some(q=>q.id===query.id)&&(await api('project/engineering/reports')).some(t=>t.id===template.id))
 const copied=Buffer.from(await (await request('project/engineering/reqif/sources/'+container+'/attachments/0')).arrayBuffer());check('Branch creation copies the frozen source attachment bytes',copied.equals(png))
 const updated=await bundle(7);await api('project/engineering/reqif',source(updated,(await api('model')).revision));await cmd('UPDATE_DOCUMENTATION',{id:'gold-sensor',documentation:'分支单元设计更新'})
 project=parent;await cmd('UPDATE_DOCUMENTATION',{id:'gold-system',documentation:'父工程并行架构修改'})
 const merge=await api('project/branches/'+branch.id+'/merge');if(merge.conflicts.length)console.error(JSON.stringify(merge.conflicts));check('Disjoint architecture and imported requirement fields merge without a conflict',merge.conflicts.length===0)
 await api('project/branches/merge',{branch:branch.id,targetRevision:merge.targetRevision,branchRevision:merge.branchRevision,choices:{},conflicts:''})
 model=await api('model');check('Merged model retains both architecture changes and typed requirement values',model.elements.find(e=>e.id==='gold-system').documentation==='父工程并行架构修改'&&model.elements.find(e=>e.id==='gold-sensor').documentation==='分支单元设计更新'&&model.elements.find(e=>e.id===req.id).properties['reqif:attributes'].a_count===7)
 const view=await api('project/engineering/reqif/sources/'+container),archive=Buffer.from(await (await request('project/engineering/reqif/sources/'+container+'/original')).arrayBuffer());check('Merge copies the new immutable branch archive byte for byte',archive.equals(Buffer.from(updated,'base64')))
 check('Merged ReqIFz exports real attachments and preserves the source manifest',Buffer.from(await (await request('project/engineering/reqif/sources/'+container+'/attachments/0')).arrayBuffer()).equals(png)&&view.state.attachments.length===1)
 const suspects=await api('project/engineering/history/suspects');check('The same requirement change creates a version-bound trace review item',suspects.some(s=>s.link.relationId==='gold-satisfy'||s.link.relationId==='gold-verify'))
 const saved=await api('project/engineering/templates',{name:'含规范及附件的工程模板',revision:model.revision}),clone=await api('project/engineering/templates/'+saved.id+'/projects',{name:'独立安全工程副本'})
 project=clone.id;check('Template instance independently contains the source attachments',Buffer.from(await (await request('project/engineering/reqif/sources/'+container+'/attachments/0')).arrayBuffer()).equals(png))
 const originals=await api('project/engineering/exchange/sources');check('Template also retains the original standard XMI source',originals.length===1&&(await api('project/engineering/exchange/sources/'+originals[0].id)).input.source.files[0].content===xmi)
 await api('project/engineering/reqif/edit',{revision:(await api('model')).revision,requestId:randomUUID(),container,id:req.id,attribute:'a_count',value:11})
 project=parent;check('Editing the template copy cannot alter the source requirement',(await api('project/engineering/reqif/sources/'+container)).document.objects.find(o=>o.id==='REQ_1').values.a_count===7)
 model=await api('model');await api('project/evidence',{revision:model.revision,requirementId:req.id,testId:'gold-test',result:'pass',source:'增量需求复验通过'},'PUT');const frozen=await api('project/baselines',{name:'安全工程交付基线',notes:'合并后的需求、架构与复验结果',revision:model.revision})
 await api('project/engineering/reqif/edit',{revision:model.revision,requestId:randomUUID(),container,id:req.id,attribute:'a_count',value:13})
 const delivery={baseline:frozen.id,template:template.id,images:[]},preview=await api('project/engineering/reports/preview',delivery)
 check('Frozen delivery uses the same requirement query, four architecture/behavior diagrams and trace graph',preview.total===2&&preview.diagrams.length===4&&preview.relationships>=3)
 for(const format of ['docx','xlsx']){const response=await request('project/engineering/reports/'+format,delivery),bytes=Buffer.from(await response.arrayBuffer());assert.equal(response.status,200);check('The full lifecycle produces real frozen '+format.toUpperCase(),bytes[0]===0x50&&bytes[1]===0x4b&&bytes.length>3000);await writeFile(join(out,'engineering-lifecycle.'+format),bytes)}
 const frozenXml=await (await request('project/engineering/reqif/sources/'+container+'/export?zipped=false&baseline='+frozen.id)).text();check('Frozen ReqIF delivery still contains the approved value after working edits',frozenXml.includes('THE-VALUE="7"')&&!frozenXml.includes('THE-VALUE="13"'))
 await page.goto(APP);await page.evaluate('localStorage.setItem("scofen.modeler.token",'+JSON.stringify(token)+');localStorage.setItem("scofen.modeler.user",'+JSON.stringify(JSON.stringify(auth.user))+')')
 await page.goto(APP+'?project='+parent+'&kind=diagram&object=gold-req');assert(await waitFor(page,'document.querySelectorAll("svg [data-element-id]").length>=3'));await page.screenshot('engineering-lifecycle')
 check('No browser runtime exceptions',page.events.filter(e=>e.startsWith('exception:')).length===0)
}catch(error){console.error(error);await page.screenshot('engineering-lifecycle-failed').catch(()=>{});process.exitCode=1}finally{page.close()}
