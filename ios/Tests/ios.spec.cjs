const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = path.join(require('os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const pw = require(require.resolve('playwright',{paths:[__dirname,runtime]}));
const root = path.resolve(__dirname,'../..');
const shared = f => fs.readFileSync(path.join(root,'app/src/main/assets',f),'utf8');
const ios = f => fs.readFileSync(path.join(root,'ios/Web',f),'utf8');
const driver = ios('ios.js'), art = shared('art.js'), app = shared('dashboard.js');
const html = shared('index.html')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+shared('style.css')+'\n'+ios('ios.css')+'</style>')
  .replace(/<script defer src="(?:art|dashboard|studio).js"><\/script>/g,'');
let browser;
before(async()=>{
  browser = process.env.SQ_WEBKIT ? await pw.webkit.launch() : await pw.chromium.launch({channel:'chrome'});
});
after(async()=>browser?.close());

async function open(t,width=390,seed={}) {
  const p=await browser.newPage({viewport:{width,height:735},isMobile:true,hasTouch:true});
  t.after(()=>p.close());
  await p.context().setOffline(true);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  p.setDefaultTimeout(3500);
  await p.setContent(html);
  // Same closure and storage as SQController. Drive polls with a deterministic clock.
  await p.evaluate(() => {
    window.out=[];
    window.webkit={messageHandlers:{shiqian:{postMessage:m=>window.out.push(m)}}};
    window.setInterval=(fn,ms)=>{ if(ms===320) window.tick=fn; };
  });
  await p.evaluate(driver+'('+JSON.stringify(seed)+',function(localStorage){\n'+art+'\n'+app+'\n'+shared('studio.js')+'\n});');
  return p;
}
const events = (p,...items)=>p.evaluate(items=>items.forEach(x=>x==='tick'?window.tick():window.iosEvent(x)),items);
const calls = (p,op)=>p.evaluate(op=>window.out.filter(x=>x.op===op),op);
const answer = (r,value)=>({op:'reply',id:r.id,ticket:r.ticket,value});
const loaded = id=>({op:'loaded',id,balanceURL:true});

test('iOS：本地首页正常加载，宽度 320 也可查看额度，单独刷新保留 0 余额',async t=>{
  const p=await open(t,320);
  assert.equal(await p.locator('.item').count(),8);
  await p.click('#balances');
  await p.click('[aria-label="刷新额度freegg"]');
  const [job]=await calls(p,'open');
  assert.equal(job.mode,'balance');
  await events(p,loaded(job.id),'tick');
  const [read]=await calls(p,'read');
  assert.equal(read.balance,true);
  await events(p,answer(read,{total:0,unit:'$',other:'discard'}));
  assert.equal(await p.locator('.balance-value').nth(4).innerText(),'$0.00');
  assert.equal(await p.getByRole('button',{name:/打开freegg额度页.*\$0\.00/}).count(),1);
  const saved=(await calls(p,'save')).at(-1).value;
  assert.doesNotMatch(saved,/discard/);
  assert.equal(JSON.parse(saved).history.length,0);
  const restored=await open(t,390,{saved});
  assert.match(await restored.locator('.quota-caption').innerText(),/\$0.00/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),320);
});
test('iOS：从七站升级时新增 AnyRouter，独立查额不改签到进度',async t=>{
  const first=await open(t);
  const old=JSON.parse((await calls(first,'save')).filter(s=>s.key==='shiqian.v1').at(-1).value);
  old.sites=old.sites.filter(s=>s.name!=='AnyRouter');
  delete old.anyMigrated;
  const p=await open(t,320,{saved:JSON.stringify(old)});
  await p.click('#balances');
  await p.click('[aria-label="刷新额度AnyRouter"]');
  const [job]=await calls(p,'open');
  assert.equal(job.url,'https://anyrouter.top/profile');
  assert.equal(job.mode,'balance');
  await events(p,loaded(job.id),'tick');
  const [read]=await calls(p,'read');
  assert.equal(read.balance,true);
  await events(p,answer(read,{total:12.25,unit:'$'}));
  const saved=JSON.parse((await calls(p,'save')).at(-1).value);
  assert.equal(saved.sites.length,8);
  assert.equal(saved.sites.find(s=>s.url===job.url).balance.total,12.25);
  assert.equal(saved.history.length,0);
  assert.equal(await p.locator('#count').innerText(),'0');
});
test('iOS：移除重加未收到回执的站点，重启后只发核对指令', async t => {
  const p = await open(t);
  await p.click('#batch');
  const [{id}] = await calls(p, 'open');
  await events(p, loaded(id), 'tick');
  const [request] = await calls(p, 'read');
  await events(p, answer(request, 'api:reserve'));
  const marker = (await calls(p, 'save')).at(-1);
  await events(p, {op:'saved',ok:true,serial:marker.serial});
  assert.equal((await calls(p, 'read')).at(-1).phase, 'issue');
  await p.click('#cancel');
  await p.getByLabel('管理星驰公益').click();
  await p.getByText('移除站点').click();
  await p.getByText('确认移除').click();
  await p.click('#add');
  await p.locator('.template').filter({hasText:'星驰公益'}).click();
  const saved = (await calls(p, 'save')).filter(m => m.key === 'shiqian.v1').at(-1).value;
  const next = await open(t, 320, {saved});
  await next.locator('.item').filter({hasText:'星驰公益'}).locator('.identity').click();
  const [job] = await calls(next, 'open');
  await events(next, loaded(job.id), {op:'check',id:job.id}, 'tick');
  const [first] = await calls(next, 'read');
  assert.equal(first.phase, 'check');
  await events(next, answer(first, 'api:reserve'), 'tick');
  const reads = await calls(next, 'read');
  assert.deepEqual(reads.map(r => r.phase), ['check','check']);
  await events(next, answer(reads.at(-1), 'api:done'), 'tick');
  assert.equal((await calls(next,'read')).at(-1).balance, true);
  assert.equal(await next.textContent('#count'), '1');
});

test('iOS：只重试失败额度仅打开匹配页面，限流与待登录的站点不参与', async t => {
  const p = await open(t, 320);
  await p.click('#balances');
  for (const [name, result] of [['星驰公益','network'], ['casa','limited'], ['OmniAI','login']]) {
    await p.getByLabel('刷新额度' + name, {exact:true}).click();
    const {id} = (await calls(p,'open')).at(-1);
    if (result === 'network') await events(p, {op:'network',id});
    else {
      await events(p, loaded(id), 'tick');
      await events(p, answer((await calls(p,'read')).at(-1), result));
    }
  }
  await p.getByRole('button', {name:'待处理 2'}).click();
  assert.equal(await p.locator('.balance-item:visible').count(),2);
  await p.getByRole('button', {name:'可重试 1'}).click();
  assert.equal(await p.locator('.balance-item:visible').count(),1);
  assert.equal(await p.getByRole('button',{name:/星驰公益.*连接失败/}).count(),1);
  assert.equal((await calls(p,'open')).length,3);
  await p.getByRole('button', {name:'只重试失败 · 1'}).click();
  const jobs = await calls(p,'open');
  assert.equal(jobs.length, 4);
  assert.equal(jobs.at(-1).url, jobs[0].url);
  assert.ok(jobs.every(r => r.mode === 'balance'));
  await events(p, loaded(jobs.at(-1).id), 'tick');
  const reads = await calls(p,'read');
  assert.ok(reads.every(r => r.balance));
  await events(p, answer(reads.at(-1), {total:0,unit:'$'}));
  assert.equal(await p.locator('.balance-value').first().textContent(),'$0.00');
  assert.equal(await p.getByText(/只重试失败/).count(), 0);
  assert.equal((await calls(p,'login')).length, 0);
  assert.equal(await p.textContent('#count'), '0');
});

test('iOS：本机写入待确认记录后只提交一次，先确认签到再查额',async t=>{
  const p=await open(t);
  await p.click('#batch');
  const jobs=await calls(p,'open');
  assert.equal(jobs.length,3);
  const id=jobs[0].id;
  await events(p,loaded(id),'tick');
  const [r]=await calls(p,'read');
  assert.equal(r.phase,'run');
  await events(p,answer(r,'api:reserve'),'tick','tick');
  assert.equal((await calls(p,'read')).length,1);
  const last=(await calls(p,'save')).at(-1);
  assert.ok(JSON.parse(last.value).sites[0].submittedDay);
  const ack={op:'saved',ok:true,serial:last.serial};
  await events(p,ack,ack,'tick');
  const issue=(await calls(p,'read')).at(-1);
  assert.equal(issue.phase,'issue');
  await events(p,answer(issue,'wait'),'tick');
  const query=(await calls(p,'read')).at(-1);
  assert.equal(query.phase,'check');
  await events(p,answer(query,'api:done'),'tick');
  assert.equal(await p.locator('#count').textContent(),'1');
  const quota=(await calls(p,'read')).at(-1);
  assert.ok(quota.balance && quota.fresh);
  await events(p,answer(quota,{total:321,unit:'$'}),'tick');
  assert.equal((await calls(p,'read')).filter(x=>x.phase==='issue').length,1);
  assert.match(await p.locator('.quota-caption').first().innerText(),/\$321/);
});
test('iOS：存储失败、后台、取消、页面跳转及迟到回调不会重新提交',async t=>{
  for (const operation of ['fail','background','cancel','navigate']) {
    const p=await open(t);
    await p.click('#batch');
    const id=(await calls(p,'open'))[0].id;
    await events(p,loaded(id),'tick');
    const [r]=await calls(p,'read');
    await events(p,answer(r,'api:reserve'));
    const serial=(await calls(p,'save')).at(-1).serial;
    if(operation==='cancel')await p.click('#cancel');
    if(operation==='background')await events(p,{op:'foreground',active:false});
    if(operation==='navigate')await events(p,{op:'load',id});
    await events(p,{op:'saved',serial,ok:operation!=='fail'},answer(r,'api:done'),loaded(id),'tick');
    assert.equal((await calls(p,'read')).filter(x=>x.phase==='issue').length,0);
    assert.equal(await p.locator('#count').textContent(),'0');
  }
});
test('iOS：网页按钮同样等存储回执，跳转、切后台、失败与重复回执不再点击',async t=>{
  for (const operation of ['success','fail','navigate','background','cancel']) {
    const p=await open(t);
    await p.click('#batch');
    const id=(await calls(p,'open'))[0].id;
    await events(p,loaded(id),'tick');
    const [r]=await calls(p,'read');
    await events(p,answer(r,'web:reserve'),'tick');
    const save=(await calls(p,'save')).at(-1);
    assert.equal(JSON.parse(save.value).sites[0].via,'web');
    assert.equal((await calls(p,'read')).length,1);
    if (operation==='cancel') await p.click('#cancel');
    if (operation==='navigate') await events(p,{op:'load',id},loaded(id));
    if (operation==='background') await events(p,{op:'foreground',active:false},{op:'foreground',active:true});
    const ack={op:'saved',ok:operation!=='fail',serial:save.serial};
    await events(p,ack,ack,'tick');
    const clicks=(await calls(p,'read')).filter(x=>x.phase==='click');
    assert.equal(clicks.length,operation==='success'?1:0,operation);
    if (clicks.length) {
      await events(p,answer(clicks[0],'clicked'),ack,'tick');
      const watch=(await calls(p,'read')).at(-1);
      assert.equal(watch.phase,'watch');
      await events(p,answer(watch,'done'),'tick');
      assert.equal(await p.locator('#count').innerText(),'1');
      assert.equal((await calls(p,'read')).filter(x=>x.phase==='click').length,1);
    }
  }
});
test('iOS：验证码继续排队，查额不触发重登，备用域名只发送明确绑定的页面',async t=>{
  const page='https://ps.air-outer.com/login';
  const seed={account:{state:'ready',page},saved:JSON.stringify({sites:[
    {name:'AgentRouter',url:page,label:''},{name:'AR',url:'https://agentrouter.org/login',label:''},
    {name:'freegg',url:'https://freegg.app/dashboard/',label:''}
  ],history:[],flowMigrated:true,anyMigrated:true})};
  const p=await open(t,390,seed);
  await p.click('#balances');
  await p.getByText('刷新全部额度').click();
  assert.equal((await calls(p,'login')).length,0);
  await p.click('#cancel');await p.click('#close');
  await p.click('#batch');
  const [login]=await calls(p,'login');
  assert.equal(login.url,page);
  assert.equal((await calls(p,'login')).length,1);
  assert.deepEqual(Object.keys(login).sort(),['id','op','url']);
  await events(p,{op:'agentResult',id:login.id,status:'verify',account:{page,state:'used'}});
  const last=(await calls(p,'open')).at(-1);
  await events(p,loaded(last.id),'tick');
  const r=(await calls(p,'read')).at(-1);
  await events(p,answer(r,'login'));
  await p.locator('#sheetTitle').getByText('签到结果').or(p.getByRole('heading',{name:'签到结果'})).first().waitFor();
  assert.match(await p.locator('#body').innerText(),/需验证/);
});
test('预览：不连接外网即可体验失败查额重试、模拟模型对比和定向重试', async t => {
  const p = await browser.newPage({viewport:{width:1360,height:900}});
  t.after(() => p.close());
  p.setDefaultTimeout(6000);
  const requests = [], errors = [];
  p.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
  p.on('pageerror', e => errors.push(e.message));
  await p.context().setOffline(true);
  await p.setContent(fs.readFileSync(path.join(root,'dist/Shiqian-iOS-preview.html'),'utf8'));
  const f = p.frameLocator('iframe');
  await p.locator('[data-act=balance]').click();
  await f.locator('.balance-item').first().waitFor();
  assert.equal(await f.getByText('只重试失败 · 1').count(), 1);
  await f.getByRole('button',{name:'可重试 1',exact:true}).click();
  assert.equal(await f.locator('.balance-item:visible').count(),1);
  await f.getByText('只重试失败 · 1').click();
  await f.getByText('已读 8', {exact:true}).waitFor();
  assert.equal(await f.locator('.balance-value').first().textContent(), '$1,156.80');
  assert.equal(await f.locator('.balance-value').nth(1).textContent(), '$305.00');
  await p.locator('[data-act=ai]').click();
  await f.getByText(/离线示例/).click();
  await f.getByText('一键测试 · 6 次请求').click();
  await f.getByText('仅失败 · 1').waitFor();
  await f.getByLabel('结果排序').selectOption('fast');
  assert.match(await f.locator('details summary').first().innerText(), /demo-fast/);
  assert.match(await f.locator('.ai-summary').innerText(), /成功 5.*失败 1/);
  assert.ok(await f.getByText('名称不一致 · 2').isVisible());
  await f.getByText('仅失败 · 1').click();
  await f.getByText('重试失败 · 1 次').click();
  await f.locator('details[open] pre').first().waitFor();
  assert.match(await f.locator('details[open]').innerText(), /demo-reasoning.*[\s\S]*模拟回复/);
  assert.equal(await f.locator('#count').textContent(), '2');
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
});

test('预览：离线完成八站，依次处理两项手动操作，展示所有余额',async t=>{
  const p=await browser.newPage({viewport:{width:1360,height:900}});
  t.after(()=>p.close());
  await p.context().setOffline(true);
  await p.setContent(fs.readFileSync(path.join(root,'dist/Shiqian-iOS-preview.html'),'utf8'));
  const f=p.frameLocator('iframe');
  await p.locator('[data-act=batch]').click();
  await f.getByText(/依次处理登录/).click({timeout:8000});
  await f.getByText('模拟完成验证').click({timeout:5000});
  await f.getByText('模拟完成重登').click({timeout:5000});
  await f.locator('#close').click({timeout:4000});
  assert.equal(await f.locator('#count').textContent(),'8');
  await p.locator('[data-act=balance]').click();
  await f.getByText('刷新全部额度').click();
  await f.locator('.balance-item').first().waitFor({timeout:6000});
  assert.equal(await f.locator('.balance-value').count(),8);
  assert.equal(await f.locator('.balance-value').nth(4).textContent(),'$18.54');
  assert.equal(await f.locator('.balance-item').filter({hasText:'AnyRouter'}).locator('.balance-value').innerText(),'$15.25');
});

test('iOS：按域名管理手动档案，额度核对前不写进档案，重开保留',async t=>{
  const p=await open(t);
  await p.click('.agent-profiles');
  await p.getByText('添加账号',{exact:true}).click();
  await p.getByLabel('账号昵称').fill('本机档案');
  await p.getByRole('button',{name:'保存账号'}).click();
  await p.locator('#body').getByText('查额度',{exact:true}).click();
  const [task]=await calls(p,'open');
  assert.equal(task.url,'https://agentrouter.org/login');
  assert.equal(task.mode,'balanceView');
  assert.match(task.name,/本机档案/);
  await events(p,loaded(task.id),'tick');
  const [read]=await calls(p,'read');
  await events(p,answer(read,{total:15.8,unit:'$'}));
  const state=async()=>JSON.parse((await calls(p,'save')).filter(m=>m.key==='shiqian.studio.v1').at(-1).value);
  assert.equal((await state()).profiles[0].balance,undefined);
  await p.getByText('确认保存到此账号').click();
  const profile=(await state()).profiles[0];
  assert.equal(profile.balance.total,15.8);
  const restored=await open(t,390,{studio:JSON.stringify(await state())});
  await restored.click('.agent-profiles');
  assert.match(await restored.locator('#body').innerText(),/本机档案[\s\S]*15\.80/);
});
test('iOS：密钥输入仅请求原生窗口，拉模型、选协议、并发、回执、历史和取消分开处理',async t=>{
  const p=await open(t,390);
  const click=label=>p.locator('#body').getByRole('button',{name:label,exact:true}).click();
  await p.click('#aiCenter');
  await click('新建测试配置');
  await p.getByLabel('配置名称').fill('测试组');
  await p.getByLabel('HTTPS Base URL').fill('https://example.invalid/test');
  await p.getByLabel('接口协议').selectOption('responses');
  await click('保存配置');
  await click('设置 API Key');
  const [set]=await calls(p,'aiSet');
  assert.equal(set.base,'https://example.invalid/test/v1');
  assert.deepEqual(Object.keys(set).sort(),['base','id','op']);
  await events(p,{...set,op:'aiKey'});
  await click('拉取模型');
  const [fetch]=await calls(p,'aiRequest');
  assert.equal(fetch.spec.type,'models');
  await events(p,{op:'aiResult',seq:fetch.spec.seq,result:{models:['m1','m2']}});
  await click('全选');await click('完成选择');await click('一键测试 · 4 次请求');
  const requests=await calls(p,'aiRequest');
  assert.equal(requests.length,3);
  const spec=requests[1].spec;
  assert.equal(spec.type,'responses');assert.equal(spec.prompt,'hello');
  assert.equal(spec.id,set.id);
  assert.equal(spec.key,undefined);
  await events(p,{op:'aiResult',seq:spec.seq,result:{answer:'ok',http:200}});
  const [write]=await calls(p,'aiHistory');
  assert.equal(write.action,'add');assert.equal(write.entry.answer,'ok');
  await events(p,{op:'aiRecords',seq:write.seq,ok:true});
  await click('停止');
  assert.equal((await calls(p,'aiCancel')).length,1);
  await events(p,{op:'aiResult',seq:requests[2].spec.seq,result:{answer:'too late'}});
  assert.equal((await calls(p,'aiHistory')).length,1);
  assert.equal((await calls(p,'open')).length,0);
});
test('iOS：检查独立发布渠道，外部按钮不接受任意链接和 APK',async t=>{
  const p=await open(t);
  await p.click('#updates');
  assert.equal((await calls(p,'iosCheck')).length,1);
  await events(p,{op:'release',tag:'ios-v1.4.1-beta.1',message:'测试版'});
  await p.click('#updateBanner');
  assert.deepEqual(await calls(p,'iosRelease'),[{op:'iosRelease'}]);
  assert.equal(await p.evaluate(()=>typeof window.Shiqian.updateApp),'undefined');
});
