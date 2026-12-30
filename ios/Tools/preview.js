// Offline demonstration only. Never copied into Shiqian.app.
(function demo(mount, app) {
  const tasks = new Map();
  const logs=new Map();
  let aiSession=0, busyOnce=true;
  const sample = {
    id:'offline-demo', name:'离线示例 · 三个模型', account:'', base:'https://demo.invalid/v1',
    type:'chat', timeout:60, limit:2, manual:[], fetched:Date.now(),
    models:['demo-fast','demo-reasoning','demo-mini'], selected:['demo-fast','demo-reasoning','demo-mini'],
    prompts:[{name:'问候',text:'你好',on:true},{name:'加法',text:'3 + 5 等于几？',on:true}]
  };
  let saved = '', account = {}, verified = false;
  const amounts = { '星驰公益':1156.8, casa:320, OmniAI:496.2, OpenMinds:200, freegg:18.54,
                    AgentRouter:42.8, ChatflowsAI:366.57, AnyRouter:15.25 };
  const emit = (op,id,more={}) => window.iosEvent({op,id,...more});
  const later = (cb,time=60) => setTimeout(cb,time);
  const overlay = document.createElement('div');
  overlay.className='demo';
  overlay.hidden=true;
  document.body.append(overlay);
  function dismiss(){ overlay.hidden=true; overlay.replaceChildren(); }
  function show(title,text,button,yes,no) {
    overlay.replaceChildren();
    const box=document.createElement('article');
    for(const [tag,txt,handler] of [['small','拾签  ·  离线演示'],['h2',title],['p',text],['button',button,yes],['button','返回',no]]) {
      const el=document.createElement(tag);
      el.textContent=txt;
      if(tag==='button'){el.onclick=()=>{dismiss();if(handler)handler()}; if(handler===yes)el.className='primary'}
      box.append(el);
    }
    overlay.append(box);overlay.hidden=false;
  }
  function receive(m) {
    const {op,id}=m;
    if(op==='save'){if(m.key==='shiqian.v1')saved=m.value;later(()=>emit('saved',id,{serial:m.serial,ok:true}),5)}
    if(op==='iosCheck')emit('release',id,{message:'离线演示 · 已是最新测试版',tag:'ios-v1.4.1-beta.1'});
    if(op==='iosRelease')show('iOS 测试版','真机版会打开拾签的 GitHub 测试版发布页。','知道了',()=>{});
    if(op==='aiSet')show('模拟设置密钥','演示不会收集密钥，也不会连接服务。','使用模拟密钥',()=>emit('aiKey',id,{base:m.base}));
    if(op==='aiForget')emit('aiKey',id,{base:''});
    if(op==='aiCancel')aiSession++;
    if(op==='aiRequest') {
      const {seq,type,model}=m.spec, session=aiSession;
      const example=m.spec.id===sample.id;
      const ms=example && model==='demo-fast'?120:example && model==='demo-reasoning'?680:320;
      let result;
      if(type==='models')result={models:sample.models};
      else if(example && model==='demo-reasoning' && busyOnce) {
        busyOnce=false;
        result={error:'模拟服务繁忙，点「重试失败」再次体验。',ms,http:503};
      } else {
        const returned=example && model==='demo-mini'?'demo-mini-v2':model;
        result={returned,answer:'这是一条模拟回复，未发送请求。',ms,http:200,usage:{total_tokens:16}};
      }
      later(()=>{if(session===aiSession)emit('aiResult',null,{seq,result})},ms);
    }
    if(op==='aiHistory') {
      const items=logs.get(id)||[];
      if(m.action==='add')items.unshift(m.entry);
      if(m.action==='clear')items.length=0;
      logs.set(id,items.slice(0,100));
      later(()=>emit('aiRecords',null,{seq:m.seq,items:logs.get(id),ok:true}),10);
    }
    if(op==='forget')account={};
    if(op==='configure') {
      const enabled=account.page===m.page;
      show('自动重登设置',new URL(m.page).hostname+' · 演示中使用虚拟账号，无需输入密码。',
        enabled?'模拟关闭':'模拟开启',()=>{
          account=enabled ? {} : {page:m.page,state:'ready'};
          emit('changed',id,{page:m.page,account});
        });
    }
    if(op==='cancel'){tasks.clear();dismiss()}
    if(op==='close'){if(tasks.get(id)?.manual)dismiss(); tasks.delete(id)}
    if(op==='login')later(()=>emit('agentResult',id,{status:'loggedIn',account:{...account,state:'used'}}),450);
    if(op==='open') {
      const t={...m,name:new URL(m.url).hostname.match(/^(agentrouter\.org|ps\.air-outer\.com)$/)?'AgentRouter':m.name,manual:!['auto','batch','balance'].includes(m.mode)};
      tasks.set(id,t);
      const ready=()=>emit('loaded',id,{balanceURL:Object.hasOwn(amounts,t.name)});
      if(!t.manual)later(ready);
      else {
        const agent=t.name==='AgentRouter' && m.mode!=='balanceView';
        const button=m.mode==='balanceView'?'刷新模拟额度':agent?'模拟完成重登':t.name==='OmniAI'?'模拟完成验证':'模拟完成签到';
        show(m.name,new URL(m.url).host+' · 真机版会在这里打开站点网页。',button,()=>{
          if(agent)return emit('manual',id);
          if(t.name==='OmniAI')verified=true;
          ready();emit('check',id);
        },()=>emit('skip',id));
      }
    }
    if(op==='reveal'){
      const t=tasks.get(id);
      if(t){t.manual=true;show(t.name,'正在模拟检查站点。','继续',()=>{},()=>emit('skip',id));}
    }
    if(op==='read') {
      const t=tasks.get(id);
      if(!t)return;
      let value;
      if(m.balance)value={total:amounts[t.name]??0,unit:'$',...(t.name==='OpenMinds'?{permanent:20}:{})};
      else if(t.name==='freegg')value='visited';
      else if(t.name==='AnyRouter')value=m.phase==='run'?'web:reserve':m.phase==='click'?'clicked':'done';
      else if(t.name==='OmniAI'&&!verified)value='verify';
      else if(m.phase==='run')value='api:reserve';
      else value='api:done';
      later(()=>{if(tasks.has(id))emit('reply',id,{value,ticket:m.ticket})},110);
    }
  }
  mount({studio:JSON.stringify({profiles:[],configs:[sample]}),aiKeys:{[sample.id]:sample.base}},app,receive);
  window.previewAction = function(action) {
    if(!overlay.hidden||!document.querySelector('#running').hidden)return;
    window.closeSheet();
    const key={ai:'aiCenter',balance:'balances',history:'history',batch:'batch',results:'results'}[action];
    if(key)document.getElementById(key).click();
  };
})
