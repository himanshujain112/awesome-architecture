import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { zhCases } from '../.vitepress/data/catalog.ts'

const read=name=>fs.readFileSync(new URL('../.preview-v2/'+name,import.meta.url),'utf8')
const [scenarios,reader,app]=['scenarios.js','reader.js','app.js'].map(read)
// Keep these regression fixtures stable even when more cases join the catalog.
const knownSlugs=['stararena-ticketing','patchdesk-saas','documind-rag','syncroom-collaboration','feedstream-content','codepilot-agent']
const original=zhCases.filter(item=>knownSlugs.includes(item.link.split('/')[2]))
assert.equal(original.length,knownSlugs.length)
const bySlug=slug=>original.find(item=>item.link.split('/')[2]===slug)
const inserted={text:'07 · NewCase:新增阅读案例',link:'/cases/new-case/README'}
const reordered=['syncroom-collaboration','patchdesk-saas','codepilot-agent','stararena-ticketing','feedstream-content','documind-rag'].map(bySlug)
const withInsertion=[reordered[0],inserted,...reordered.slice(1)]
const expected=[
 ['stararena-ticketing','#case/0/1/queue','#case/0/1/','100 万人抢 2 万张票，怎么保护锁座服务？'],
 ['patchdesk-saas','#case/1/1/outbox','#case/1/1/','邮件发得慢，需要把工单系统拆成微服务吗？'],
 ['documind-rag','#case/2/1/mix','#case/2/1/','公司文档搜得到，为什么合同编号总是查不准？'],
 ['syncroom-collaboration','#read/cases/syncroom-collaboration','#read/cases/syncroom-collaboration','协同编辑时，怎样让离线修改安全合并？'],
 ['feedstream-content','#read/cases/feedstream-content','#read/cases/feedstream-content','大 V 发布内容，应该推给所有粉丝吗？'],
 ['codepilot-agent','#read/cases/codepilot-agent','#read/cases/codepilot-agent','编码 Agent 应该在哪些操作前等待审批？'],
 ['new-case','#read/cases/new-case','#read/cases/new-case','新增阅读案例']
]
const caseSlug=item=>item.link.split('/')[2]
const rows=html=>html.match(/<a class="caseRow"[\s\S]*?<\/a>/g)||[]

const stub=new Proxy(function(){},{
 get:(_,key)=>key===Symbol.toPrimitive?()=>0:key===Symbol.iterator?[][key].bind([]):stub,
 set:()=>true,
 apply:()=>stub
})

function harness(cases){
 const elements={main:{innerHTML:''},'.results':{innerHTML:''},'#query':{value:''}}
 const selectors=s=>s==='#board'?null:elements[s]||stub
 const paths=[]
 const groups=[Array.from({length:40},(_,i)=>({text:'Chapter '+(i+1),link:'/tutorial/'+(i+1)}))]
 const location={protocol:'https:',href:'https://example.test/awesome-architecture/',hash:'#cases'}
 const context=vm.createContext({
  catalog:{cases,groups,templates:[],topics:[],supplements:[]},
  icons:new Proxy({},{get:(_,key)=>String(key)}),
  document:{querySelector:selectors,querySelectorAll:()=>[],documentElement:{dataset:{}},body:stub,head:stub,createElement:()=>stub,addEventListener(){},title:''},
  window:{scrollTo(){},addEventListener(){},innerHeight:900},
  matchMedia:()=>({matches:false,addEventListener(){}}),localStorage:stub,sessionStorage:stub,history:stub,
  ResizeObserver:class{observe(){}disconnect(){}},location,URL,AbortController,contentDB:null,
  fetch:()=>new Promise(()=>{}),console:{error(){}},
  innerHeight:900,scrollY:0
 })
 vm.runInContext(scenarios,context)
 vm.runInContext(reader,context)
 vm.runInContext(app,context)
 // Observe the actual render() route's comment path without contacting a third-party service.
 context.recordCommentPath=path=>paths.push(path)
 vm.runInContext('mountComments=recordCommentPath',context)
 const navigate=hash=>{location.hash=hash;vm.runInContext('render()',context);return elements.main.innerHTML}
 const query=value=>{elements['#query'].value=value;vm.runInContext('results()',context);return elements['.results'].innerHTML}
 return {navigate,query,paths}
}

for(const [label,cases] of [['original catalog',original],['reordered catalog',reordered],['reordered catalog with new reading-only entry',withInsertion]]){
 test(label+' keeps list destinations, questions and labels matched to the case',()=>{
  const {navigate}=harness(cases)
  const html=rows(navigate('#cases'))
  assert.equal(html.length,cases.length)
  cases.forEach((item,i)=>{
   const slug=caseSlug(item)
   const [,destination,,question]=expected.find(row=>row[0]===slug)
   assert.ok(html[i].includes('href="'+destination+'"'),slug+' list destination')
   assert.ok(html[i].includes('<h3>'+question+'</h3>'),slug+' list question')
   assert.ok(html[i].includes('<span class="type">'+(destination.startsWith('#case/')?'交互推演':'阅读案例')+'</span>'),slug+' list badge')
  })
 })
 test(label+' keeps global search destinations matched to the case',()=>{
  const {query}=harness(cases)
  for(const item of cases){
   const slug=caseSlug(item)
   const [,,destination]=expected.find(row=>row[0]===slug)
   const search=query(item.text.split('· ')[1].split(':')[0])
   assert.ok(search.includes('href="'+destination+'"'),slug+' search destination')
  }
 })
 test(label+' keeps the reader intro matched to the case',()=>{
  const {navigate}=harness(cases)
  for(const [slug,destination] of expected.filter(row=>cases.some(item=>caseSlug(item)===row[0]))){
   const html=navigate('#read/cases/'+slug)
   if(destination.startsWith('#case/')){
    assert.ok(html.includes('class="labLink" href="'+destination+'"'),slug+' reader intro')
   }else assert.doesNotMatch(html,/class="labLink"/,slug+' has no scenario')
  }
 })
 test(label+' preserves saved numeric scenario links and their article and comments',()=>{
  const {navigate,paths}=harness(cases)
  for(const [slug,destination] of expected.filter(row=>row[1].startsWith('#case/'))){
   const lab=navigate(destination)
   assert.ok(lab.includes('href="#read/cases/'+slug+'">阅读案例原文'),slug+' scenario original article')
   assert.equal(paths.at(-1),'/cases/'+slug+'/README',slug+' scenario comments')
  }
 })
}
