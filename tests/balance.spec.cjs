const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const runtime = path.join(require('node:os').homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const { chromium } = require(require.resolve('playwright', {paths:[__dirname,runtime]}));
const source = name => fs.readFileSync(path.join(__dirname, '../app/src/main/assets/' + name + '.js'), 'utf8');
const quota = source('balance');
const check = '(function(url,click,phase){return ' + source('checkin') + '(url,"",click,' + source('direct') + ',phase);})';
const flow = 'https://ai.chatflowsai.com/custom/daily-checkin';
const minds = 'https://openminds.one/custom/claim';
const free = 'https://freegg.app/dashboard/';
const agent = 'https://agentrouter.org/console/topup';
const tests = ['https://xingchiapi.com/dashboard','https://apikey.casa/redeem','https://sub.omniai.cc/custom/daily-checkin'];
let browser, page;
before(async () => {
  browser = await chromium.launch({channel:'chrome',headless:true});
  page = await browser.newPage({serviceWorkers:'block'});
  await page.context().setOffline(true);
  await page.clock.setFixedTime(new Date('2026-12-12T05:00:00Z'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/assets/index-test.js') {
      return route.fulfill({contentType:'application/javascript',body:
        'export const f={defaults:{baseURL:"/api/v1"},interceptors:{},get:async path=>({data:await window.get(path)})};'});
    }
    const embed = url.href === flow ? '/checkin/' : url.href === minds ? '/claim/' : '';
    const content = embed ? '<iframe class="custom-embed-frame" src="' + embed + '"></iframe>' :
      url.pathname === '/checkin/' ?
        '<div id="statusBadge">可签到</div><div id="period">2026-12-12</div><div id="balance">366.57</div>' +
        '<button id="btn" onclick="parent.clicks++">签到领取 50 额度</button><span id="msg"></span>' :
        '<script type="module" src="/assets/index-test.js"></script>';
    return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><body>' + content});
  });
});
after(async () => { await browser?.close(); });
async function fixture(url, results = []) {
  await page.goto(url);
  await page.evaluate(({url,flow,results}) => {
    window.calls = []; window.clicks = 0;
    window.get = async (path, method = 'GET') => {
      window.calls.push([method,path]);
      const item = results.shift();
      if (item && item.error) throw item.error;
      return item;
    };
    const frame = document.querySelector('iframe');
    if (frame) frame.contentWindow.api = url === flow ?
      async (path,opts = {}) => {
        const value = await window.get(path,opts.method || 'GET');
        const status = value && value.http || 200;
        return { res:{ status }, data:{ code:status === 200 ? 0 : status, data:value } };
      } : (method,path) => window.get(path,method);
  },{url,flow,results});
}
const read = (url, fresh=false) => page.evaluate(quota + '(...' + JSON.stringify([url,fresh]) + ')');
const inspect = (phase='run') => page.evaluate(check + '(...' + JSON.stringify([flow,phase==='run'||phase==='click',phase]) + ')');
const log = () => page.evaluate(() => [window.calls,window.clicks]);
async function poll(call) {
  for (let n = 0; n < 40; n++) {
    const result = await call();
    if (result !== 'wait') return result;
    await page.waitForTimeout(12);
  }
  return 'wait';
}
const current = { period_key:'2026-12-12', can_checkin:true, balance:366.57 };
const claimed = { ...current, can_checkin:false, checked_in_at:'2026-12-12T05:00:00Z', balance:416.57 };
test('ChatflowsAI 从内嵌面板提交一次签到，重新读取真实余额而非本次奖励', async () => {
  await fixture(flow,[current,{amount:50},claimed]);
  assert.equal(await poll(() => inspect()), 'api:reserve');
  assert.equal(await inspect('issue'), 'wait');
  assert.equal(await poll(() => inspect('check')), 'api:done');
  assert.deepEqual(await poll(() => read(flow,true)), {total:416.57,unit:'$'});
  assert.deepEqual(await log(),[[['GET','/api/checkin/status'],['POST','/api/checkin'],['GET','/api/checkin/status']],0]);
});
test('ChatflowsAI 已签或遇到冲突时只核对本轮状态，不重复提交', async () => {
  await fixture(flow,[claimed]);
  assert.equal(await poll(() => inspect()), 'api:done');
  assert.deepEqual(await log(),[[['GET','/api/checkin/status']],0]);
  await fixture(flow,[current,{http:409},claimed]);
  assert.equal(await poll(() => inspect()), 'api:reserve');
  await inspect('issue');
  assert.equal(await poll(() => inspect('check')), 'api:done');
  assert.equal((await log())[0].filter(([m])=>m==='POST').length,1);
});
test('页面回退仅允许匹配本轮周期、可签到状态及带金额的领取按钮', async () => {
  await fixture(flow);
  const frame = page.frames()[1];
  await frame.evaluate(() => { delete window.api; });
  await frame.evaluate(() => { document.querySelector('#period').textContent='2026-12-11'; });
  assert.equal(await poll(()=>inspect()),'wait');
  await frame.evaluate(() => {
    document.querySelector('#period').textContent='2026-12-12';
    document.querySelector('#btn').textContent='购买 50 额度';
  });
  assert.equal(await inspect(),'wait');
  await frame.evaluate(() => { document.querySelector('#btn').textContent='签到领取 50 额度'; });
  assert.equal(await inspect(),'web:reserve');
  assert.deepEqual(await log(),[[],0]);
  assert.equal(await inspect('click'),'clicked');
  await frame.evaluate(() => { document.querySelector('#statusBadge').textContent='本轮已签到'; });
  assert.equal(await inspect('watch'),'done');
  assert.deepEqual(await log(),[[],1]);
});
test('ChatflowsAI 只查余额时不签到，验证码和跨域面板停止', async () => {
  await fixture(flow,[current]);
  assert.deepEqual(await poll(()=>read(flow)), {total:366.57,unit:'$'});
  assert.deepEqual(await log(),[[['GET','/api/checkin/status']],0]);
  await page.frames()[1].evaluate(() => document.body.insertAdjacentHTML('beforeend','<input autocomplete="one-time-code">'));
  assert.equal(await read(flow),'verify');
  assert.equal(await inspect(),'verify');
  await page.frames()[1].goto('https://example.test/checkin/');
  assert.equal(await read(flow),'wait');
  assert.equal(await inspect(),'wait');
});
test('星驰、casa、OmniAI 仅读取站点余额，忽略奖励金额、空值和无关字段', async () => {
  for (const url of tests) {
    await fixture(url,[{balance:0,amount:9000,email:'fixture'}]);
    assert.deepEqual(await poll(()=>read(url)),{total:0,unit:'$'});
    assert.deepEqual(await log(),[[['GET','/auth/me']],0]);
    await fixture(url,[{balance:null,amount:9000}]);
    assert.equal(await poll(()=>read(url,true)),'wait');
  }
});
test('OpenMinds 分开每日、永久余额，忽略待领取奖励', async () => {
  await fixture(minds,[{balance:120.5,bonus_left:20.5,available:100,rewards:{usd:30}}]);
  assert.deepEqual(await poll(()=>read(minds)),{total:120.5,unit:'$',permanent:20.5});
  assert.deepEqual(await log(),[[['GET','status']],0]);
});
test('freegg 和 AgentRouter 只读余额标签旁的金额，不把别的金额计入', async () => {
  for (const [url,label] of [[free,'Credit remaining'],[agent,'当前余额'],['https://ps.air-outer.com/console/topup','当前余额']]) {
    await fixture(url);
    await page.evaluate(text => {
      document.body.innerHTML='<div>今日消耗</div><div>$560</div><div><span>'+text+'</span><div>$1,234.50</div></div>';
    },label);
    assert.deepEqual(await read(url),{total:1234.5,unit:'$'});
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend','<input type="password">'));
    assert.equal(await read(url),'login');
    assert.deepEqual(await log(),[[],0]);
  }
});
// The freegg overview puts a health indicator beside the label. The amount
// occupies its own row, just before a second grid of unrelated metrics.
function freeCard(value, status = '正常', title = '剩余额度') {
  return '<section><div style="display:flex;justify-content:space-between">' +
    '<span>' + title + '</span><span style="display:flex"><span aria-hidden="true"></span><span>' +
    status + '</span></span></div><div class="amount">' + value + '</div>' +
    '<div><div><span>近 24 小时消耗</span><div>$82.70</div></div>' +
    '<div><span>可用时长</span><div>7 天</div></div></div></section>';
}
async function freeOverview(html) {
  await fixture(free + 'overview');
  await page.evaluate(content => {
    document.body.innerHTML = '<h3>用量概览</h3><div>历史消耗</div><div>$899</div>' +
      content + '<button onclick="window.clicks++">钱包</button>';
  }, html);
}
test('freegg 概览从标题与状态的下一行取余额，单查和访问后刷新都可读', async () => {
  await freeOverview(freeCard('$1,234.50'));
  assert.deepEqual(await read(free), {total:1234.5,unit:'$'});
  assert.deepEqual(await read(free,true), {total:1234.5,unit:'$'});
  assert.deepEqual(await log(), [[],0]);
});
test('freegg 正常、余额偏低和耗尽时仍使用金额行，保留零和小数', async () => {
  for (const [label, status, value, total, unit] of [
    ['剩余额度','余额偏低','$0.0025',0.0025,'$'],
    ['剩余额度','余额已耗尽','$0',0,'$'],
    ['剩餘額度','正常','CN¥1,208.10',1208.1,'¥'],
    ['Credit remaining','Healthy','US$1,300',1300,'$'],
    ['Credit remaining','Low balance','¥0.20',0.2,'¥'],
    ['Credit remaining','Balance depleted','-$1.10',-1.1,'$'],
    ['剩余额度','正常','12.3k',12300,'额度']
  ]) {
    await freeOverview(freeCard(value, status, label));
    assert.deepEqual(await read(free), {total,unit}, status);
  }
});
test('freegg 余额仍在加载或内容冲突时不采集附近的消费、奖励和隐藏数字', async () => {
  for (const content of [
    freeCard('—'), freeCard(''), freeCard('￥4<br>奖励 $8'), freeCard('上次消耗 $80'),
    freeCard('$0').replace('class="amount"','class="animate-pulse"'),
    freeCard('$20').replace('<section>','<section aria-busy="true">'),
    '<div hidden>' + freeCard('$19') + '</div>', freeCard('$40') + freeCard('$41'),
    freeCard('$80','近 24 小时消耗')
  ]) {
    await freeOverview(content);
    assert.equal(await read(free),'wait');
  }
  await page.evaluate(() => { document.querySelector('section span span:last-child').textContent='正常'; });
  assert.deepEqual(await read(free),{total:80,unit:'$'});
  await page.evaluate(() => { history.replaceState(null,'','/dashboard/models'); });
  assert.equal(await read(free),'wait');
  assert.deepEqual(await log(), [[],0]);
});
test('备用域名控制台重定向可读，换域和登录页不会沿用旧余额', async () => {
  const url = 'https://ps.air-outer.com/console/topup';
  await fixture(url);
  await page.evaluate(() => {
    history.replaceState(null,'','/console');
    document.body.innerHTML='<span>当前余额</span><div>$0.00</div>';
  });
  assert.deepEqual(await read(url),{total:0,unit:'$'});
  assert.equal(await read(agent),'login');
  await page.evaluate(()=>document.body.insertAdjacentHTML('afterbegin','<button>使用 邮箱或用户名 登录</button>'));
  assert.equal(await read(url),'login');
  assert.deepEqual(await log(),[[],0]);
});
test('余额端拒绝不受支持的地址、过期登录和不明确数字', async () => {
  await fixture(tests[0],[{error:{status:401}}]);
  assert.equal(await poll(()=>read(tests[0])), 'login');
  await fixture('https://example.test/dashboard');
  assert.equal(await read(tests[0]), 'login');
  assert.equal(await read(page.url()), 'wait');
  await fixture(agent);
  await page.evaluate(() => { document.body.innerHTML='<div>当前余额</div><div>使用 5 次领取 $8</div>'; });
  assert.equal(await read(agent),'wait');
});

test('余额行同时展示两个金额、隐藏旧值或骨架屏时，不采集错误余额', async () => {
  for (const url of [agent,'https://anyrouter.top/profile']) {
    await fixture(url);
    for (const html of [
      '<div>当前余额</div><div>$1<br>$300</div>',
      '<div style="opacity:0"><div>当前余额</div><div>$20</div></div>',
      '<div>当前余额</div><div><strong style="opacity:0">$31</strong></div>',
      '<div>当前余额</div><div><span aria-hidden="true">$31</span></div>',
      '<div>当前余额</div><div><span class="animate-pulse">$0</span></div>',
      '<div class="skeleton"><div>当前余额</div><div>$0</div></div>'
    ]) {
      await page.evaluate(html => {document.body.innerHTML=html;},html);
      assert.equal(await read(url),'wait',html);
    }
    await page.evaluate(()=>{document.body.innerHTML='<div>当前余额</div><div>$0.00</div>';});
    assert.deepEqual(await read(url),{total:0,unit:'$'});
    await page.evaluate(()=>{document.body.innerHTML='<div>当前余额</div><div><i aria-hidden="true"></i><strong>3.75</strong> usd</div>';});
    assert.deepEqual(await read(url),{total:3.75,unit:'$'});
  }
});
test('接口无读数时，页眉中不可见或加载中的金额不能覆盖上次余额', async () => {
  const url = tests[0];
  await fixture(url,[{}]);
  await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<header><span>$8</span></header>'));
  assert.deepEqual(await poll(()=>read(url)),{total:8,unit:'$'});
  for (const html of ['<header style="opacity:0"><span>$12</span></header>',
    '<header><strong aria-busy="true">$12</strong></header>',
    '<header><button><span class="skeleton">$12</span></button></header>']) {
    await page.evaluate(body => {document.body.innerHTML=body;},html);
    assert.equal(await read(url),'wait');
  }
  await page.evaluate(()=>{document.body.innerHTML='<header><span>$12</span></header>';});
  assert.deepEqual(await poll(()=>read(url)),{total:12,unit:'$'});
  assert.deepEqual(await log(),[[['GET','/auth/me']],0]);
});
test('AnyRouter 只读个人页当前余额，排除签到奖励和总用量', async () => {
  const url = 'https://anyrouter.top/profile';
  await fixture(url);
  await page.evaluate(() => {
    document.body.innerHTML = '<div><div><div>当前余额</div></div><div>$75</div><div>剩余配额</div></div>' +
      '<div>总用量</div><div>$10</div><button onclick="window.clicks++">立即签到</button><div>今天 +$2</div>';
  });
  assert.deepEqual(await read(url), {total:75,unit:'$'});
  assert.deepEqual(await log(), [[],0]);
  await page.evaluate(() => { document.body.innerHTML += '<div>当前余额</div><div>$10</div>'; });
  assert.equal(await read(url),'wait');
});
