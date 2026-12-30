const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const path = require('node:path');
const { homedir } = require('node:os');
const runtime = path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const { chromium } = require(require.resolve('playwright', { paths: [__dirname, runtime] }));
const source = path.resolve(__dirname, '../app/src/main/assets');
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome', headless: true }); });
after(async () => { await browser?.close(); });

async function dashboard(t, width = 390) {
  const page = await browser.newPage({ viewport: { width, height: 820 }, isMobile: true, hasTouch: true });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host !== 'appassets.androidplatform.net' || !/^\/(index.html|art.js|style.css|dashboard.js|studio.js)$/.test(url.pathname)) {
      return route.abort();
    }
    return route.fulfill({ path: path.join(source, url.pathname) });
  });
  await page.context().setOffline(true);
  await page.addInitScript(() => {
    window.requests = [];
    window.pending = [];
    window.Shiqian = {
      start(payload) {
        const task = JSON.parse(payload);
        window.requests.push(task);
        window.pending.push(task.id);
      },
      cancel: () => { window.pending = []; },
      reveal: id => { window.revealed = id; }
    };
  });
  await page.clock.setFixedTime(new Date('2026-12-12T15:59:00Z'));
  await page.goto('https://appassets.androidplatform.net/index.html');
  return page;
}
const reply = (page, result, id) => page.evaluate(({ result, id }) => {
  const request = id ?? window.pending[0];
  window.pending = window.pending.filter(n => n !== request);
  window.siteResult(request, result);
}, { result, id });
const calls = page => page.evaluate(() => window.requests);
const midnight = page => page.clock.setFixedTime(new Date('2026-12-12T16:01:00Z'));
const foreground = page => page.evaluate(() => window.onForeground());

const alternate = 'https://ps.air-outer.com/login';
const original = 'https://agentrouter.org/login';

const studioData = page => page.evaluate(() => JSON.parse(localStorage.getItem('shiqian.studio.v1')));
const press = (page, name) => page.locator('#body').getByRole('button', { name, exact: true }).click({ timeout: 4000 });
const aiCalls = page => page.evaluate(() => window.aiCalls);
const respond = (page, index, result) => page.evaluate(([i, r]) => Studio.receive(aiCalls[i].seq, r), [index, result]);
async function setupAi(page) {
  await page.addInitScript(() => {
    window.aiCalls = [];
    Object.assign(window.Shiqian, {
      hasAiKey: (id, base) => sessionStorage.getItem(id) === base,
      setAiKey(id, base) { sessionStorage.setItem(id, base); Studio.keyChanged(id); },
      forgetAiKey(id) { sessionStorage.removeItem(id); return true; },
      aiRequest(payload) { aiCalls.push(JSON.parse(payload)); },
      stopAi() { window.aiStopped = true; }
    });
  });
  await page.reload();
  await page.click('#aiCenter');
  await press(page, '新建测试配置');
  await page.getByLabel('配置名称').fill('测试配置一');
  await page.getByLabel('HTTPS Base URL').fill('https://example.invalid/proxy/');
  await press(page, '保存配置');
  await press(page, '设置 API Key');
}

async function updateDashboard(t) {
  const page = await dashboard(t, 320);
  await page.addInitScript(() => {
    window.updateCalls = [];
    window.Shiqian.updateApp = action => updateCalls.push(action);
  });
  await page.reload();
  await page.evaluate(() => {
    window.upgrade = { current: '1.4.1', state: 'idle', supported: true, enabled: true, allowed: true };
    updateStatus(upgrade);
  });
  return page;
}

test('版本更新只显示纯文本，关闭弹层不打断下载，空闲才允许自动安装', async t => {
  const page = await updateDashboard(t);
  await page.click('#updates');
  assert.ok((await page.textContent('#body')).includes('sstxww/shiqian'));
  await press(page, '检查更新');
  await page.evaluate(() => updateStatus({ ...upgrade, state: 'downloading', progress: 52 }));
  assert.equal(await page.locator('progress').evaluate(e => e.value), 52);
  await page.click('#close');
  await page.evaluate(() => updateStatus({ ...upgrade, version: '1.5.0', state: 'ready', notes: '<img src=x>更新' }));
  assert.equal(await page.isVisible('#shade'), false);
  await page.click('#updateBanner');
  assert.equal(await page.locator('#body img').count(), 0);
  assert.match(await page.textContent('#body'), /<img src=x>/);
  await page.evaluate(() => installWhenIdle());
  assert.deepEqual(await page.evaluate(() => updateCalls), ['startup', 'check']);
  await press(page, '安装 v1.5.0');
  await page.evaluate(() => {
    closeSheet(); scrollTo(0, 0);
    job = {}; installWhenIdle(); job = null;
    installWhenIdle();
  });
  assert.deepEqual(await page.evaluate(() => updateCalls), ['startup', 'check', 'install', 'idleInstall']);
});

test('自动安装需选择开启，旧系统仅提供确认安装，检查失败可重试', async t => {
  const page = await updateDashboard(t);
  await page.click('#updates');
  assert.equal(await page.getByLabel('允许自动安装').isChecked(), false);
  await page.getByLabel('允许自动安装').check();
  await page.evaluate(() => updateStatus({ ...upgrade, supported: false, state: 'error', message: '请求失败' }));
  assert.equal(await page.getByLabel('允许自动安装').count(), 0);
  assert.match(await page.textContent('#body'), /请求失败/);
  await page.getByLabel('自动检查并下载新版').uncheck();
  await press(page, '检查更新');
  assert.deepEqual(await page.evaluate(() => updateCalls), ['startup', 'automatic', 'disable', 'check']);
});

test('多账号只由本人重登，分开记录登录与余额，关联配置按账号过滤', async t => {
  const page = await dashboard(t, 320);
  await page.click('.agent-profiles');
  for (const method of ['GitHub', 'LinuxDO', '邮箱 / 用户名']) {
    await press(page, '添加账号');
    await page.getByLabel('账号昵称').fill(method + ' 用户');
    await page.getByLabel('登录方式').selectOption(method);
    await press(page, '保存账号');
  }
  const cards = page.locator('#body .studio-card');
  await cards.nth(1).getByText('去重登').click();
  const [request] = await calls(page);
  assert.equal(request.url, original);
  assert.equal(request.autoLogin, false);
  assert.match(request.name, /LinuxDO/);
  await reply(page, 'relogin');
  await cards.nth(0).getByText('查额度').click();
  await page.evaluate(() => siteResult(pending.shift(), 'balance', '', { total: 29, unit: '$' }));
  await press(page, '不关联');
  await cards.nth(1).getByText('查额度').click();
  await page.evaluate(() => siteResult(pending.shift(), 'balance', '', { total: 30, unit: '$' }));
  await press(page, '确认保存到此账号');
  const { profiles } = await studioData(page);
  assert.equal(profiles[0].balance, undefined);
  assert.equal(profiles[1].balance.total, 30);
  assert.equal(profiles[1].status, 'relogin');
  assert.ok(profiles[1].lastLogin);
  assert.equal(profiles[0].lastLogin, undefined);
  await cards.nth(1).getByText('AI 测试').click();
  await press(page, '新建测试配置');
  await press(page, '保存配置');
  assert.equal((await studioData(page)).configs[0].account, profiles[1].id);
  assert.equal(await page.evaluate(() => $('body').scrollWidth <= $('body').clientWidth), true);
  await page.reload();
  await page.click('.agent-profiles');
  await cards.nth(0).getByText('AI 测试').click();
  assert.equal(await page.locator('.config-entry').count(), 0);
  assert.equal((await calls(page)).length, 0);
});

const rejectNextStudioWrite = page => rejectNextWrite(page, 'shiqian.studio.v1');
async function rejectNextWrite(page, store='shiqian.v1') {
  await page.evaluate(store => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === store) {
        Storage.prototype.setItem = original;
        throw new DOMException('full', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  }, store);
}

test('额度朗读包含上次读数、明细与错误，隐藏后不在控件名称里暴露金额', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    saveBalance(data.sites[0], { total:0, unit:'$' });
    saveBalance(data.sites[3], { total:19.25, permanent:7.5, unit:'$' });
    saveBalance(data.sites[3], null, 'network');
  });
  await page.click('#balances');
  const opened = pattern => page.getByRole('button', { name: pattern });
  assert.equal(await opened(/星驰公益.*23:59.*\$0\.00/).count(), 1);
  assert.equal(await opened(/OpenMinds.*连接失败.*上次.*23:59.*\$19\.25.*每日 \$11\.75.*永久 \$7\.50/).count(), 1);
  assert.equal(await opened(/casa.*尚未刷新/).count(), 1);
  await press(page, '隐藏金额');
  assert.equal(await opened(/OpenMinds.*连接失败.*金额已隐藏/).count(), 1);
  assert.equal(await opened(/\$|每日 11|永久 7/).count(), 0);
  await opened(/打开OpenMinds额度页/).click();
  assert.equal((await calls(page)).at(-1).mode, 'balanceView');
});

test('账号额度朗读区分窗口、已确认金额和待核对状态', async t => {
  const page = await separateWallets(t);
  await page.click('.agent-profiles');
  await linkWallet(page, 0, 30);
  await page.click('#close');
  await page.click('#balances');
  const entries = page.locator('.profile-wallet');
  assert.equal(await entries.getByRole('button', {name:/账号额度 A.*\$30\.00/}).count(), 1);
  assert.equal(await entries.getByRole('button', {name:/账号额度 B.*点此登录并核对账号/}).count(), 1);
  await press(page, '隐藏金额');
  assert.equal(await entries.getByRole('button', {name:/账号额度 A.*金额已隐藏/}).count(), 1);
  assert.equal(await entries.getByRole('button', {name:/\$30/}).count(), 0);
});

test('主面板保存失败时不误报首开开关已生效，也不把更改带到下一次写入', async t => {
  const page = await dashboard(t);
  await rejectNextWrite(page);
  await page.click('#auto');
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.equal(await page.isChecked('#auto'), false);
  await page.click('#balances');
  await press(page, '隐藏金额');
  await page.reload();
  assert.equal(await page.isChecked('#auto'), false);
  await page.click('#auto');
  await rejectNextWrite(page);
  await page.click('#auto');
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.equal(await page.isChecked('#auto'), true);
  await page.click('#auto');
  await page.reload();
  assert.equal(await page.isChecked('#auto'), false);
});

test('主面板隐藏金额后，显示操作保存失败不能暴露原余额', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => saveBalance(data.sites[0], {total:1234.5,unit:'$'}));
  await page.click('#balances');
  await press(page,'隐藏金额');
  await rejectNextWrite(page);
  await press(page,'显示金额');
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.doesNotMatch(await page.textContent('body'), /1,234\.50/);
  assert.equal(await page.getByRole('button',{name:'显示金额'}).count(), 1);
  await page.click('#close');
  await page.click('#auto');
  await page.reload();
  assert.equal(await page.locator('.quota-caption').count(), 0);
  await page.click('#balances');
  await press(page,'显示金额');
  assert.equal(await page.locator('.balance-value').first().textContent(), '$1,234.50');
});

test('主面板首开日期保存失败时不自动发起任务，写入恢复后只运行一次', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => { data.sites[0].joined=true; persist(); });
  await page.click('#auto');
  await midnight(page);
  await rejectNextWrite(page);
  await foreground(page);
  assert.equal((await calls(page)).length,0);
  assert.match(await page.textContent('#toast'), /未保存/);
  await foreground(page);
  assert.equal((await calls(page)).length,1);
  await reply(page,'network');
  await page.click('#close');
  await page.reload();
  await foreground(page);
  assert.equal((await calls(page)).length,0);
});

test('主面板隐藏操作写入失败时立即遮住金额，提醒偏好未保存', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => saveBalance(data.sites[0], { total:891.23, unit:'$' }));
  await page.click('#balances');
  await rejectNextWrite(page);
  await press(page, '隐藏金额');
  assert.match(await page.textContent('#toast'), /已隐藏.*未保存/);
  assert.doesNotMatch(await page.textContent('body'), /891\.23/);
  assert.equal(await page.getByRole('button',{name:/891\.23/}).count(), 0);
});

test('站点保存失败保留表单，再次保存只增加一次，取消编辑不污染后续写入', async t => {
  const page = await dashboard(t);
  await page.click('#add');
  await page.getByLabel('站点名称').fill('初稿');
  await page.getByLabel('签到页地址').fill('https://local.invalid/first');
  await rejectNextWrite(page);
  await press(page,'保存');
  assert.equal(await page.textContent('#total'), '8');
  assert.equal(await page.getByLabel('站点名称').inputValue({ timeout:1500 }), '初稿');
  await page.getByLabel('站点名称').fill('定稿');
  await press(page, '保存');
  assert.equal(await page.textContent('#total'), '9');
  await page.getByLabel('管理定稿').click();
  await press(page,'编辑站点');
  await page.getByLabel('站点名称').fill('未保存');
  await page.getByLabel('签到页地址').fill('https://local.invalid/changed');
  await rejectNextWrite(page);
  await press(page,'保存');
  assert.equal(await page.isVisible('#shade'), true);
  await page.click('#close');
  await page.click('#auto');
  await page.reload();
  assert.deepEqual(await page.evaluate(() => data.sites.slice(8).map(s=>[s.name,s.url])),
    [['定稿','https://local.invalid/first']]);
});

test('站点保存失败不丢原站待确认状态，移除和重新添加可在原弹窗重试', async t => {
  const page = await dashboard(t);
  await page.locator('.identity').first().click();
  assert.equal(await page.evaluate(() => siteSubmitted(pending[0],'web')), true);
  await page.reload();
  await page.getByLabel('管理星驰公益').click();
  await press(page,'移除站点');
  await rejectNextWrite(page);
  await press(page, '确认移除');
  assert.equal(await page.textContent('#total'), '8');
  assert.equal(await page.evaluate(()=>awaitingReceipt(data.sites[0]) && !data.pendingUntil), true);
  await press(page,'确认移除');
  assert.equal(await page.textContent('#total'),'7');
  await page.click('#add');
  await rejectNextWrite(page);
  await page.locator('.template').click();
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.equal(await page.textContent('#total'),'7');
  await page.locator('.template').click();
  await page.reload();
  await page.locator('.identity').last().click();
  assert.equal((await calls(page))[0].checkOnly, true);
});

test('站点保存失败不提前清除重登设置，原生删除被拒时保留原站点', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.getByLabel('管理AgentRouter').click();
  await press(page,'选择 AgentRouter 地址');
  await page.getByText('ps.air-outer.com',{exact:true}).click();
  await rejectNextWrite(page);
  await press(page, '确认切换');
  assert.equal(await page.evaluate(()=>enrollment), 'ready');
  assert.match(await page.textContent('#toast'), /未保存/);
  const siteUrls = () => page.evaluate(()=>[data.sites[5].url,JSON.parse(localStorage.getItem('shiqian.v1')).sites[5].url]);
  assert.deepEqual(await siteUrls(), [original,original]);
  await page.evaluate(()=>{window.forget=Shiqian.forgetAgent; Shiqian.forgetAgent=()=>false;});
  await press(page, '确认切换');
  assert.match(await page.textContent('#toast'), /删除自动重登信息失败/);
  assert.deepEqual(await siteUrls(), [original,original]);
  await page.evaluate(()=>{Shiqian.forgetAgent=window.forget;});
  await press(page, '确认切换');
  assert.equal(await page.evaluate(()=>enrollment), 'off');
  assert.deepEqual(await siteUrls(), [alternate,alternate]);
});

test('站点保存失败时手动记录和撤销均不改变首页计数或历史，重试没有重复', async t => {
  const page = await dashboard(t);
  await page.getByLabel('管理星驰公益').click();
  await press(page,'手动记录今日已签');
  await rejectNextWrite(page);
  await press(page,'确认已签');
  const check = async n => {
    assert.equal(await page.textContent('#count'), String(n));
    assert.equal(await page.evaluate(()=>data.history.length), n);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('shiqian.v1')).history.length),n);
  };
  await check(0);
  await press(page,'确认已签');
  await check(1);
  await page.getByLabel('管理星驰公益').click();
  await rejectNextWrite(page);
  await press(page,'撤销今天的手动记录');
  await check(1);
  await press(page,'撤销今天的手动记录');
  await page.reload();
  await check(0);
});

test('档案删除保存失败时保留独立窗口和 AI 关联，重试成功后只清理一次', async t => {
  const page = await separateWallets(t);
  const initial = await studioData(page);
  initial.configs = [{id:'c'.repeat(32),name:'关联',account:initial.profiles[0].id}];
  await page.evaluate(s=>localStorage.setItem('shiqian.studio.v1',JSON.stringify(s)), initial);
  await page.reload();
  await page.click('.agent-profiles');
  await page.locator('.studio-card').first().getByText('编辑',{exact:true}).click();
  await press(page,'删除账号记录');
  await rejectNextStudioWrite(page);
  await press(page,'确认');
  assert.deepEqual(await page.evaluate(()=>retired),[]);
  assert.deepEqual(await studioData(page),initial);
  await press(page, '确认');
  assert.deepEqual(await page.evaluate(()=>retired),[{url:original,id:initial.profiles[0].webId}]);
  const saved = await studioData(page);
  assert.equal(saved.configs[0].account,'');
  assert.deepEqual(saved.profiles.map(p=>p.name),['B']);
});

test('额度状态筛选只改变可见项目，保留隐藏设置，一次重试后回到完整列表', async t => {
  const page = await dashboard(t, 320);
  await page.evaluate(() => {
    saveBalance(data.sites[0],{total:0,unit:'$'});
    saveBalance(data.sites[1],null,'network');
    saveBalance(data.sites[2],null,'verify');
    saveBalance(data.sites[3],null,'limited');
    persist();
  });
  await page.click('#balances');
  const visible = () => page.locator('.balance-item:visible .balance-line strong:first-child').allTextContents();
  const active = () => page.locator('.balance-summary [aria-pressed=true]').textContent();
  assert.equal(await page.getByRole('group',{name:'按额度状态筛选'}).count(),1);
  assert.equal(await active(),'全部 8');
  const summaryTop = async () => (await page.locator('.balance-summary').boundingBox()).y;
  const top = await summaryTop();
  await press(page,'已读 1');
  assert.deepEqual(await visible(),['星驰公益']);
  assert.ok(Math.abs((await summaryTop()) - top) < 1, '筛选后按钮保持原位');
  assert.equal(await page.getByText('只重试失败 · 1').isVisible(),false);
  await press(page,'未查 4');
  assert.deepEqual(await visible(),['freegg','AgentRouter','ChatflowsAI','AnyRouter']);
  await press(page,'待处理 2');
  assert.deepEqual(await visible(),['OmniAI','OpenMinds']);
  await press(page,'隐藏金额');
  assert.equal(await active(),'待处理 2');
  assert.deepEqual(await visible(),['OmniAI','OpenMinds']);
  await press(page,'全部 8');
  assert.equal((await visible()).length,8);
  await press(page,'可重试 1');
  assert.deepEqual(await visible(),['casa']);
  assert.deepEqual(await calls(page),[]);
  await press(page,'只重试失败 · 1');
  assert.deepEqual((await calls(page)).map(r=>r.name), ['casa']);
  await walletReply(page,30.75);
  assert.equal(await active(),'全部 8');
  assert.equal((await visible()).length,8);
  assert.equal(await page.getByText('可重试 1',{exact:true}).count(),0);
  assert.doesNotMatch(await page.textContent('body'),/30\.75/);
});

test('额度状态筛选随账号窗口分组，隐藏空分组，不把未核对窗口送去重试', async t => {
  const page = await separateWallets(t);
  await page.click('.agent-profiles');
  await linkWallet(page,0,32.25);
  await page.evaluate(()=>{ data.sites.push(newSite(presets[0])); saveBalance(data.sites[1],null,'network'); persist(); });
  await page.click('#close');
  await page.click('#balances');
  assert.equal(await page.getByRole('button',{name:'全部 3'}).count(),1);
  await press(page,'可重试 1');
  assert.equal(await page.locator('.agent-wallets:visible').count(),0);
  assert.equal(await page.locator('.profile-wallet:visible').count(),0);
  await press(page,'待处理 1');
  assert.equal(await page.locator('.agent-wallets:visible').count(),1);
  assert.equal(await page.locator('.balance-item:visible').count(),1);
  assert.equal(await page.getByRole('button',{name:/账号额度 B.*核对账号/}).count(),1);
  await press(page,'已读 1');
  assert.equal(await page.getByRole('button',{name:/账号额度 A.*32\.25/}).count(),1);
  await press(page,'全部 3');
  assert.equal(await page.locator('.balance-item:visible').count(),3);
  assert.equal((await calls(page)).length,1);
});

test('额度状态筛选在全部未查时只展示计数，空列表不产生空筛选', async t => {
  const page = await dashboard(t);
  await page.click('#balances');
  assert.equal(await page.locator('.balance-summary').textContent(),'未查 8');
  assert.equal(await page.locator('.balance-summary button').count(),0);
  await page.evaluate(()=>{data.sites=[];balanceSheet();});
  assert.equal(await page.locator('.balance-summary:visible').count(),0);
  assert.equal(await page.locator('.balance-dock').count(),0);
});

test('删除 AI 配置写入失败时保留配置并说明已清的内容，可以原地重试',async t=>{
  const page = await dashboard(t);
  await setupAi(page);
  await press(page,'编辑配置');
  await press(page,'删除配置');
  await rejectNextStudioWrite(page);
  await press(page,'确认');
  await page.locator('#toast').waitFor({state:'visible',timeout:1800});
  assert.match(await page.textContent('#toast'), /密钥.*记录.*已清除.*配置.*保留/);
  assert.equal((await studioData(page)).configs.length,1);
  await press(page,'取消');
  await page.click('#close');
  await page.click('#aiCenter');
  assert.match(await page.textContent('.config-entry'),/待设密钥/);
  await page.click('.config-entry');
  await press(page,'编辑配置');
  await press(page,'删除配置');
  await press(page,'确认');
  await page.getByText('暂无测试配置').waitFor();
  assert.equal((await studioData(page)).configs.length,0);
});

test('撤销重登记录时档案写入失败，两处状态均保留，重试后才一起撤销', async t => {
  const page = await separateWallets(t);
  await page.click('.agent-profiles');
  await page.locator('.studio-card').first().getByText('去重登').click();
  await reply(page,'relogin');
  await page.click('#close');
  const saved = () => page.evaluate(()=>JSON.parse(localStorage.getItem('shiqian.v1')));
  const before = await saved();
  const profiles = (await studioData(page)).profiles;
  assert.equal(before.history[0].profileId, profiles[0].id);
  assert.equal(profiles[0].status, 'relogin');
  await page.getByLabel('管理AgentRouter').click();
  await rejectNextStudioWrite(page);
  await press(page, '撤销今天的手动记录');
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.deepEqual(await saved(),before);
  assert.deepEqual((await studioData(page)).profiles,profiles);
  assert.equal(await page.textContent('#count'),'1');
  await press(page,'撤销今天的手动记录');
  await page.reload();
  assert.equal(await page.textContent('#count'),'0');
  assert.equal((await saved()).history.length,0);
  const after = (await studioData(page)).profiles;
  assert.equal(after[0].status,undefined);
  assert.equal(after[0].lastLogin,undefined);
  assert.deepEqual(after[1],profiles[1]);
});

test('手动记录遇到存储失败，不挤掉已有的第 500 条历史或待确认标记', async t => {
  const page = await dashboard(t);
  await page.evaluate(()=>{
    data.history=Array.from({length:500},(_,i)=>({day:'2026-10-12',name:'原记录 '+i,url:'https://local.invalid/',result:'manual',time:'13:00'}));
    data.sites[0].submittedDay=periodKey(data.sites[0]);
    persist();
    render();
  });
  await page.getByLabel('管理星驰公益').click();
  await press(page,'手动记录今日已签');
  await rejectNextWrite(page);
  await press(page,'确认已签');
  const state = () => page.evaluate(()=>[data.history.length, data.history.at(-1).name, awaitingReceipt(data.sites[0])]);
  assert.deepEqual(await state(), [500,'原记录 499',true]);
  await press(page,'确认已签');
  await page.reload();
  assert.deepEqual(await state(), [500,'原记录 498',true]);
  assert.equal(await page.textContent('#count'),'1');
});

test('存储写满后重新保存提示词，只保留一份且请求数准确', async t => {
  const page = await dashboard(t);
  await setupAi(page);
  await press(page, '选择模型 · 0');
  await page.getByLabel('手动添加模型 ID').fill('sample');
  await press(page, '添加并选中');
  await press(page, '完成选择');
  await press(page, '新增');
  await page.getByLabel('提示词名称').fill('示例');
  await page.getByLabel('提示词内容').fill('草稿');
  await rejectNextStudioWrite(page);
  await press(page, '保存提示词');
  assert.match(await page.textContent('#toast'), /未保存/);
  assert.equal((await studioData(page)).configs[0].prompts.length, 2);
  await page.getByLabel('提示词内容').fill('最终内容');
  await press(page, '保存提示词');
  const prompts = (await studioData(page)).configs[0].prompts;
  assert.deepEqual(prompts.slice(2).map(p => p.text), ['最终内容']);
  await press(page, '一键测试 · 3 次请求');
  await respond(page, 0, {answer:'ok'});
  await respond(page, 1, {answer:'ok'});
  await respond(page, 2, {answer:'ok'});
  assert.deepEqual((await aiCalls(page)).map(r => r.prompt).slice(2), ['最终内容']);
});

test('存储写满后重试新增账号和测试配置，不重复也不留下未保存的修改', async t => {
  const page = await dashboard(t);
  await page.click('.agent-profiles');
  await press(page, '添加账号');
  await page.getByLabel('账号昵称').fill('本地示例');
  await rejectNextStudioWrite(page);
  await press(page, '保存账号');
  await press(page, '保存账号');
  assert.equal((await studioData(page)).profiles.length, 1);
  await page.click('#close');
  await page.click('#aiCenter');
  await press(page, '新建测试配置');
  await page.getByLabel('配置名称').fill('本地配置');
  await page.getByLabel('HTTPS Base URL').fill('https://sample.invalid/v1');
  await rejectNextStudioWrite(page);
  await press(page, '保存配置');
  await press(page, '保存配置');
  assert.equal((await studioData(page)).configs.length, 1);
  await press(page, '编辑配置');
  await page.getByLabel('配置名称').fill('不应保留');
  await rejectNextStudioWrite(page);
  await press(page, '保存配置');
  await press(page, '‹ 返回');
  assert.doesNotMatch(await page.innerText('#body'), /不应保留/);
  assert.match(await page.innerText('#body'), /本地配置/);
});

test('存储写满时撤回模型全选、单项勾选和手动添加，保留原请求数', async t => {
  const page = await dashboard(t);
  await setupAi(page);
  await press(page, '拉取模型');
  await respond(page, 0, {models:['alpha','beta']});
  await rejectNextStudioWrite(page);
  await press(page, '全选');
  assert.equal(await page.locator('.models-list :checked').count(), 0);
  await rejectNextStudioWrite(page);
  await page.getByLabel('alpha', {exact:true}).click();
  assert.equal(await page.locator('.models-list :checked').count(), 0);
  await page.getByLabel('手动添加模型 ID').fill('sample');
  await rejectNextStudioWrite(page);
  await press(page, '添加并选中');
  assert.equal(await page.getByLabel('手动添加模型 ID').inputValue(), 'sample');
  assert.equal(await page.locator('.models-list :checked').count(), 0);
  await press(page, '添加并选中');
  await press(page, '完成选择');
  await rejectNextStudioWrite(page);
  await page.getByLabel('hello').click();
  assert.equal(await page.getByLabel('hello').isChecked(), true);
  assert.equal(await page.getByText('一键测试 · 2 次请求').isVisible(), true);
  assert.deepEqual((await studioData(page)).configs[0].selected, ['sample']);
  assert.equal((await aiCalls(page)).length, 1);
});

test('共享窗口关联额度写入失败时仍可选择不关联，保留该账号上次读数', async t => {
  const page = await dashboard(t);
  await page.click('.agent-profiles');
  await press(page, '添加账号');
  await page.getByLabel('账号昵称').fill('测试账号');
  await press(page, '保存账号');
  await press(page, '查额度');
  await walletReply(page, 17);
  await press(page, '确认保存到此账号');
  await press(page, '查额度');
  await walletReply(page, 33);
  await rejectNextStudioWrite(page);
  await press(page, '确认保存到此账号');
  assert.equal(await page.textContent('#sheetTitle'), '核对网页账号');
  await press(page, '不关联');
  assert.equal((await studioData(page)).profiles[0].balance.total, 17);
  assert.match(await page.innerText('#body'), /\$17\.00/);
  assert.doesNotMatch(await page.innerText('#body'), /\$33\.00/);
});

test('账号额度确认写入失败后选择暂不保存，全量查额仍跳过该窗口', async t => {
  const page = await separateWallets(t);
  await page.click('.agent-profiles');
  await page.locator('.studio-card').first().getByText('查额度',{exact:true}).click();
  await walletReply(page, 66);
  await rejectNextStudioWrite(page);
  await press(page, '确认保存到此账号');
  await press(page, '暂不保存');
  await page.click('#close');
  await page.click('#balances');
  await press(page, '刷新全部额度');
  assert.equal((await calls(page)).length, 1);
  assert.deepEqual(await page.locator('.balance-value').allTextContents(), ['—','—']);
  assert.ok((await studioData(page)).profiles.every(p => !p.webConfirmed && !p.balance));
});

test('AI 模型选择、提示词、配置和缓存重开保留；更换地址清密钥', async t => {
  const page = await dashboard(t, 320);
  await setupAi(page);
  await press(page, '拉取模型');
  assert.equal((await aiCalls(page))[0].type, 'models');
  await respond(page, 0, { models: ['alpha', 'beta', 'gamma'] });
  await press(page, '全选');
  await page.getByLabel('搜索模型').fill('beta');
  await press(page, '反选');
  await page.getByLabel('手动添加模型 ID').fill('mine');
  await press(page, '添加并选中');
  await press(page, '完成选择');
  await press(page, '新增');
  await page.getByLabel('提示词名称').fill('自定义');
  await page.getByLabel('提示词内容').fill('测试\n第二行');
  await press(page, '保存提示词');
  await page.getByLabel('hello').uncheck();
  await page.reload();
  await page.click('#aiCenter');
  await page.click('.config-entry');
  const [c] = (await studioData(page)).configs;
  assert.equal(c.base, 'https://example.invalid/proxy/v1');
  assert.equal(c.prompts[2].text, '测试\n第二行');
  assert.deepEqual(c.selected, ['alpha', 'gamma', 'mine']);
  assert.ok(c.fetched);
  assert.equal(await page.getByLabel('hello').isChecked(), false);
  assert.equal(await page.evaluate(() => $('body').scrollWidth <= $('body').clientWidth), true);
  await press(page, '编辑配置');
  await page.getByLabel('HTTPS Base URL').fill('http://bad.invalid');
  await press(page, '保存配置');
  assert.match(await page.textContent('#toast'), /HTTPS/);
  await page.getByLabel('HTTPS Base URL').fill('https://other.invalid/v1');
  await page.getByLabel('并发数').fill('6');
  await press(page, '保存配置');
  assert.match(await page.textContent('#toast'), /并发/);
  await page.getByLabel('并发数').fill('5');
  await page.getByLabel('接口协议').selectOption('responses');
  await press(page, '保存配置');
  const [changed] = (await studioData(page)).configs;
  assert.deepEqual(changed.selected, []);
  assert.deepEqual(changed.models, []);
  assert.equal(changed.type, 'responses');
  assert.equal(await page.evaluate(id => sessionStorage.getItem(id), c.id), null);
  assert.equal((await aiCalls(page)).length, 0);
});

test('AI 两模型乘两个默认提示词，限制并发、结果按文本显示、失败重试与清空', async t => {
  const page = await dashboard(t);
  await setupAi(page);
  await press(page, '拉取模型');
  await respond(page, 0, { models: ['a', 'b'] });
  await press(page, '全选');
  await press(page, '完成选择');
  await press(page, '一键测试 · 4 次请求');
  const started = await aiCalls(page);
  assert.equal(started.length, 3);
  assert.equal(started[1].prompt, 'hello');
  assert.equal(started[1].timeout, 60);
  assert.match(started[2].prompt, /每个小朋友分5颗/);
  assert.equal('key' in started[1], false);
  await respond(page, 2, { returned: 'alias', answer: '<img src=x>', http: 200, ms: 120 });
  assert.equal((await aiCalls(page)).length, 4);
  await respond(page, 1, { error: '请求受限', http: 429 });
  await respond(page, 3, { answer: 'hello' });
  await respond(page, 4, { answer: '23', usage: { total_tokens: 8 } });
  await page.waitForSelector('details');
  assert.equal(await page.locator('details').count(), 4);
  assert.equal(await page.locator('details pre').count(), 0);
  const alias = page.locator('details').filter({hasText:'alias'});
  await alias.locator('summary').click();
  assert.equal(await alias.locator('pre').last().textContent(), '<img src=x>');
  assert.equal(await page.locator('details img').count(), 0);
  await page.locator('details summary').first().click();
  await page.getByText(/total_tokens 8/).waitFor();
  assert.match(await page.textContent('#body'), /未提供/);
  assert.match(await page.textContent('#body'), /名称不一致/);
  assert.match(await page.textContent('#body'), /total_tokens 8/);
  await press(page, '重试失败 · 1 次');
  assert.equal((await aiCalls(page))[5].prompt, 'hello');
  await respond(page, 5, { answer: 'ok' });
  await press(page, '测试记录');
  await page.waitForSelector('details:nth-of-type(5)');
  await press(page, '清空测试记录');
  await press(page, '确认');
  await press(page, '测试记录');
  await page.getByText(/最近 0 条/).waitFor();
  assert.equal(await page.evaluate(() => data.history.length), 0);
});

test('AI 每个配置独立保留最新 100 条，重开与清空互不影响', async t => {
  const page = await dashboard(t);
  await setupAi(page);
  await press(page, '拉取模型');
  await respond(page, 0, { models: Array.from({length: 51}, (_, i) => 'test-' + i) });
  await press(page, '全选');
  await press(page, '完成选择');
  await press(page, '一键测试 · 102 次请求');
  await page.evaluate(() => {
    for (let i = 1; i <= 102; i++) Studio.receive(aiCalls[i].seq, { answer: `reply-${i}` });
  });
  await press(page, '‹ 返回');
  await press(page, '‹ 返回');
  await press(page, '新建测试配置');
  await page.getByLabel('配置名称').fill('另一个');
  await press(page, '保存配置');
  await press(page, '设置 API Key');
  await press(page, '拉取模型');
  await respond(page, 103, { models: ['other'] });
  await press(page, '全选');
  await press(page, '完成选择');
  await press(page, '一键测试 · 2 次请求');
  await respond(page, 104, { answer: 'first' });
  await respond(page, 105, { answer: 'second' });
  await press(page, '测试记录');
  await press(page, '清空测试记录');
  await press(page, '确认');
  await press(page, '测试记录');
  await page.getByText(/最近 0 条/).waitFor();
  await page.reload();
  await page.click('#aiCenter');
  await page.locator('.config-entry').first().click();
  await press(page, '测试记录');
  await page.getByText(/最近 100 条/).waitFor();
  assert.equal(await page.locator('details').count(), 100);
  assert.equal(await page.locator('details pre').count(), 0);
  await page.locator('details summary').first().click();
  assert.equal(await page.locator('details').first().locator('pre').last().textContent(), 'reply-102');
  await page.locator('details summary').last().click();
  assert.equal(await page.locator('details').last().locator('pre').last().textContent(), 'reply-3');
  assert.equal(await page.locator('details pre').count(), 4);
});

test('AI 停止丢弃迟到响应，单测只发指定模型，不随签到自动触发', async t => {
  const page = await dashboard(t);
  await setupAi(page);
  await press(page, '拉取模型');
  await respond(page, 0, { models: ['a', 'b', 'c'] });
  await press(page, '全选');
  await press(page, '完成选择');
  await press(page, '一键测试 · 6 次请求');
  await page.click('#close');
  await page.click('#aiCenter');
  await press(page, '停止');
  assert.equal(await page.evaluate(() => aiStopped), true);
  await press(page, '‹ 返回');
  await press(page, '选择模型 · 3');
  await page.locator('.models-list button').last().click();
  await press(page, '开始测试');
  await respond(page, 1, { answer: '迟到' });
  await respond(page, 3, { answer: 'hi' });
  await respond(page, 4, { answer: 'hi' });
  await page.waitForSelector('details');
  assert.deepEqual((await aiCalls(page)).slice(3).map(r => r.model), ['c', 'c']);
  assert.doesNotMatch(await page.textContent('#body'), /迟到/);
  await page.click('#close');
  await page.click('#batch');
  assert.equal((await aiCalls(page)).length, 5);
});

test('手填两个域名的首页、控制台和旧按钮文字都能查额并看到重登设置', async t => {
  const page = await dashboard(t);
  for (const address of ['https://agentrouter.org/', 'https://agentrouter.org/login/', 'https://ps.air-outer.com/',
    'https://ps.air-outer.com/console', 'https://ps.air-outer.com/console/topup', alternate]) {
    await page.evaluate(url => {
      Object.assign(data.sites[5], { url, name: '我的 AR', label: '登录' });
      persist();
    }, address);
    await page.reload();
    const login = new URL(address).origin + '/login';
    assert.equal(await page.locator('#rows .agent-setup').count(), 1);
    await page.evaluate(() => {
      window.Shiqian.configureAgent = page => { window.destination = page; };
    });
    await page.click('#rows .agent-setup');
    assert.equal(await page.evaluate(() => window.destination), login);
    await page.click('#balances');
    const item = page.locator('.balance-item').filter({hasText: '我的 AR'});
    assert.equal(await item.count(), 1);
    assert.match(await item.textContent(), /重登设置/);
    await item.locator('.balance-refresh').click();
    const task = (await calls(page))[0];
    assert.equal(task.url, login);
    assert.equal(task.mode, 'balance');
    assert.equal(task.autoLogin, false);
    assert.equal(task.checkOnly, true);
    assert.equal(task.label, '');
    await page.evaluate(() => window.siteResult(window.pending.shift(), 'balance', '', { total: 81.5, unit: '$' }));
    assert.equal(await item.locator('.balance-value').textContent(), '$81.50');
    assert.equal(await page.evaluate(() => data.sites[5].url), address);
    await page.click('#close');
  }
});

test('两个地址同时存在时只对已选择的域名重登，另一地址可独立查询', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.evaluate(() => {
    data.sites.push(newSite({ name: '备用 AR', url: 'https://ps.air-outer.com/' }));
    persist();
    render();
  });
  assert.equal(await page.locator('.agent-item').count(), 2);
  assert.deepEqual(await page.evaluate(() => data.sites.filter(canRelogin).map(s => s.url)), [original]);
  await page.locator('.agent-setup').last().click();
  assert.equal(await page.evaluate(() => window.boundUrl), alternate);
  await page.click('#batch');
  for (let i=0; i<7; ++i) await reply(page, 'done');
  const tasks = await calls(page);
  assert.deepEqual(tasks.filter(s => s.autoLogin).map(s => s.url), [alternate]);
  assert.equal(tasks.some(s=>s.url===original), false);
  await reply(page, 'done');
  await page.click('#close');
  await page.click('#balances');
  assert.equal(await page.locator('.balance-setup').count(), 2);
});

test('切换地址清除旧登录资料和旧余额，保留记录，备用地址需另行开启', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.evaluate(() => {
    record(data.sites[5], 'done', 'agent');
    saveBalance(data.sites[5], {total:18,unit:'$'}, 'balance');
    render();
  });
  await page.click('[aria-label="管理AgentRouter"]');
  await page.getByText('选择 AgentRouter 地址', {exact:true}).click();
  await page.getByText('ps.air-outer.com', {exact:true}).click();
  assert.match(await page.textContent('#body'), /自动重登设置将被删除/);
  await page.getByText('确认切换', {exact:true}).click();
  assert.equal(await page.evaluate(() => window.enrollment), 'off');
  assert.equal(await page.evaluate(() => data.sites[5].url),alternate);
  assert.equal(await page.locator('.agent-item .quota-caption').count(),0);
  assert.equal(await page.textContent('#count'),'1');
  assert.equal(await page.evaluate(() => data.history[0].url),original);
  await page.click('.agent-quota');
  assert.deepEqual((await calls(page)).map(t => [t.mode,t.url,t.autoLogin]),[['balanceView',alternate,false]]);
});

test('已移除的站点可在额度页恢复，仿冒域名、其他端口和 HTTP 不出现原生设置', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    data.sites = ['https://ps.air-outer.com.example.org/', 'https://agentrouter.org:4433/', 'http://ps.air-outer.com/',
      'https://agentrouter.org@example.test/'].map((url, i) => newSite({name:'Test'+i,url}));
    render();
  });
  assert.equal(await page.locator('.agent-setup').count(),0);
  await page.click('#balances');
  assert.equal(await page.locator('.balance-item').count(),0);
  await page.getByText('添加 AgentRouter', {exact:true}).click();
  await page.locator('#body').getByText('ps.air-outer.com', {exact:true}).click();
  assert.equal(await page.locator('.agent-setup').count(),1);
  assert.equal(await page.evaluate(()=>data.sites.at(-1).url),alternate);
});

test('备用地址首页和额度页可以直接设置，窄屏不溢出', async t => {
  const page = await dashboard(t);
  await page.evaluate(url => {
    data.sites[5].url=url;
    data.sites.forEach((site,i)=>{
      if (i!==5) site.joined=true;
      saveBalance(site,{total:[351.5,14,1200,180,19,88.63,253][i],unit:'$'},'balance');
    });
    render();
  }, alternate);
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if (process.env.SHIQIAN_PREVIEW) await page.screenshot({ path:path.join(process.env.SHIQIAN_PREVIEW,'agent-'+width+'.png'),fullPage:true });
    await page.click('#balances');
    assert.equal(await page.evaluate(()=>document.querySelector('#body').scrollWidth <= document.querySelector('#body').clientWidth),true);
    if (process.env.SHIQIAN_PREVIEW) await page.screenshot({path:path.join(process.env.SHIQIAN_PREVIEW,'quota-'+width+'.png')});
    await page.click('#close');
  }
});

test('升级时复用手动添加并带句号的 ChatflowsAI，保留名称和记录，主动移除后不再自动添加', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    delete data.flowMigrated;
    const flow = data.sites[6];
    flow.name = '我的 Chatflows';
    flow.url += '%E3%80%82';
    flow.label = '签到领取 50 额度';

    data.history.push({name:flow.name, day:'2026-12-12', time:'08:00', url:flow.url, result:'done'});
    flow.signed = '2026-12-12';
    flow.outcome = 'done';
    persist();
  });
  await page.reload();
  assert.equal(await page.textContent('#total'), '8');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('shiqian.v1')));
  assert.equal(stored.sites[6].name, '我的 Chatflows');
  assert.equal(stored.sites[6].url, 'https://ai.chatflowsai.com/custom/daily-checkin');
  assert.equal(stored.history[0].url, stored.sites[6].url);
  assert.equal(stored.sites[6].signed, '2026-12-11');
  assert.equal(stored.sites[6].label, '');
  await page.locator('.more').nth(6).click();
  await page.getByText('移除站点').click();
  await page.click('#body .primary');
  await page.reload();
  assert.equal(await page.textContent('#total'), '7');
  await page.click('#add');
  await page.getByText('ChatflowsAI', {exact:true}).click();
  assert.equal(await page.textContent('#total'), '8');
});

test('ChatflowsAI 北京时间中午重置，首开不会在午夜重签，午后只跑新周期', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => { record(data.sites[6], 'done', 'api'); render(); });
  await page.click('#auto');
  await midnight(page);
  await foreground(page);
  assert.equal(await page.textContent('#count'), '1');
  assert.equal((await calls(page)).length, 0);
  await page.clock.setFixedTime(new Date('2026-12-13T03:59:59Z'));
  await foreground(page);
  assert.equal((await calls(page)).length, 0);
  await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
  await foreground(page);
  assert.equal(await page.textContent('#count'), '0');
  assert.deepEqual((await calls(page)).map(t=>t.name), ['ChatflowsAI']);
  await reply(page, 'done');
  await page.click('#close');
  await foreground(page);
  assert.equal((await calls(page)).length, 1);
  assert.equal(await page.textContent('#count'), '1');
});

test('额度刷新独立于签到和自动登录，零余额、两类额度、上次时间、隐藏开关均可用', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.evaluate(() => { window.scrollTo(0,0); document.querySelector('#toast').hidden=true; });
  await page.click('#balances');
  await page.getByText('刷新全部额度').click();
  assert.equal((await calls(page)).length, 3);
  await page.evaluate(() => {
    for (const total of [480, 0, 2130.1, 158.5, 63, 84.21, 416.57, 75]) {
      const id = window.pending.shift();
      if (window.siteSubmitted(id, 'api')) throw new Error('unexpected reserve');
      window.siteResult(id, 'balance', '', {total, unit:'$', permanent:35, note:'not-for-storage'});
    }
  });
  const tasks = await calls(page);
  assert.equal(tasks.length, 8);
  assert.ok(tasks.every(t=>t.mode === 'balance' && t.checkOnly && !t.autoLogin));
  assert.equal(await page.textContent('#count'), '0');
  assert.equal(await page.locator('.balance-item').count(), 8);
  assert.equal(await page.locator('.balance-value').nth(1).textContent(), '$0.00');
  assert.equal(await page.locator('.split-credit').textContent(), '每日 $123.50 · 永久 $35.00');
  assert.match(await page.textContent('#body'), /23:59/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shiqian.v1')));
  assert.equal(saved.history.length, 0);
  assert.equal(saved.sites[0].balance.note, undefined);
  assert.equal(saved.sites[0].submittedDay, undefined);
  if (process.env.SHIQIAN_PREVIEW) {
    await page.screenshot({ path: path.join(process.env.SHIQIAN_PREVIEW, 'balances.png') });
  }
  await page.setViewportSize({width:320,height:640});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),320);
  assert.ok(await page.evaluate(() => document.querySelector('.balance-dock button').getBoundingClientRect().bottom <= innerHeight));
  await page.setViewportSize({width:390,height:820});
  await page.getByText('隐藏金额').click();
  assert.doesNotMatch(await page.textContent('#body'), /\$416/);
  await page.click('#close');
  await page.reload();
  assert.equal(await page.locator('.quota-caption').count(), 0);
  await page.click('#balances');
  await page.getByText('显示金额').click();
  await page.click('#close');
  assert.equal(await page.locator('.quota-caption').count(), 8);
  if (process.env.SHIQIAN_PREVIEW) {
    await page.screenshot({ path: path.join(process.env.SHIQIAN_PREVIEW, 'overview.png'), fullPage: true });
  }
  await page.click('#balances');
  await page.click('[aria-label="刷新额度ChatflowsAI"]');
  await reply(page, 'network');
  assert.match(await page.locator('.balance-item').nth(6).textContent(), /连接失败.*上次/);
  assert.match(await page.locator('#rows .item').nth(6).locator('.quota-caption').textContent(), /上次 23:59/);
  await page.click('[aria-label="刷新额度ChatflowsAI"]');
  await reply(page, 'login');
  assert.equal(await page.locator('.balance-value').nth(6).textContent(), '—');
  await page.click('[aria-label="登录或验证ChatflowsAI"]');
  assert.equal((await calls(page)).at(-1).mode, 'balanceView');
  await reply(page, 'skip');
  assert.equal(await page.textContent('#count'), '0');
});

test('窄屏和大字号下查额页显示完整数值、单位和站名，底栏不露出下方金额', async t => {
  const page = await dashboard(t, 320);
  await page.setViewportSize({width:320, height:640});
  await page.evaluate(() => {
    data.sites[0].name = '本地示例-abcdefghijklmnop';
    for (const [i, s] of data.sites.entries()) {
      saveBalance(s, {total:123456789.123456, unit:i % 2 ? '额度' : '$'});
    }
    saveBalance(data.sites[1], null, 'network');
    balanceSheet();
  });
  const measures = () => page.evaluate(() => {
    const panel = $('body'), dock = panel.querySelector('.balance-dock');
    const fields = panel.querySelectorAll('.balance-line strong,.balance-dock button');
    return {
      clipped: [...fields].filter(el => el.scrollWidth > el.clientWidth + 1 ||
        el.scrollHeight > el.clientHeight + 1).map(el => el.textContent),
      overflow: panel.scrollWidth - panel.clientWidth,
      gap: panel.getBoundingClientRect().bottom - dock.getBoundingClientRect().bottom
    };
  });
  for (const scale of [1, 1.5]) {
    if (scale > 1) await page.evaluate(() => {
      document.querySelectorAll('.balance-line strong,.balance-dock button').forEach(el => {
        el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * 1.5 + 'px';
      });
    });
    const info = await measures();
    assert.deepEqual(info.clipped, []);
    assert.equal(info.overflow, 0);
    assert.ok(Math.abs(info.gap) < 1);
  }
  assert.equal(await page.locator('.balance-value').nth(1).textContent(), '123,456,789.123456 额度');
  await press(page, '隐藏金额');
  assert.doesNotMatch(await page.textContent('#body'), /123,456/);
});

test('只重试失败的额度，跳过已有结果、未查、登录、验证、限流与不可用窗口', async t => {
  const page = await dashboard(t, 320);
  await page.click('#balances');
  await press(page, '刷新全部额度');
  await page.evaluate(() => {
    for (const status of ['network', 'unknown', 'balance', 'login', 'verify', 'limited', 'isolation', 'skip']) {
      siteResult(pending.shift(), status, '', status === 'balance' ? {total:0, unit:'$'} : null);
    }
  });
  await press(page, '隐藏金额');
  await page.reload();
  await page.click('#balances');
  const summary = page.locator('.balance-summary');
  assert.equal(await summary.count(), 1);
  assert.deepEqual(await summary.locator('button').allTextContents(), ['全部 8','已读 1','可重试 2','待处理 4','未查 1']);
  assert.doesNotMatch(await page.textContent('#body'), /\$0/);
  assert.equal(await page.evaluate(() => document.querySelector('#body').scrollWidth <= document.querySelector('#body').clientWidth), true);
  await press(page, '只重试失败 · 2');
  const requests = await calls(page);
  assert.deepEqual(requests.map(r => r.name), ['星驰公益','casa']);
  assert.ok(requests.every(r => r.mode === 'balance' && r.checkOnly && !r.autoLogin));
  await walletReply(page, 123.45);
  await reply(page, 'network');
  assert.deepEqual(await summary.locator('button').allTextContents(), ['全部 8','已读 2','可重试 1','待处理 4','未查 1']);
  assert.doesNotMatch(await page.textContent('#body'), /123\.45/);
  await press(page, '只重试失败 · 1');
  assert.equal((await calls(page)).at(-1).name, 'casa');
  await walletReply(page, 5);
  assert.equal(await page.getByText(/只重试失败/).count(), 0);
  assert.equal(await page.evaluate(() => data.history.length), 0);
  assert.equal((await calls(page)).length, 3);
  await press(page, '显示金额');
  assert.deepEqual((await page.locator('.balance-value').allTextContents()).slice(0,3), ['$123.45', '$5.00', '$0.00']);
});

test('读余额过程中停止不会丢失已经确认的签到，也不会接收迟到结果', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  const [first] = await calls(page);
  await page.evaluate(id => {
    window.siteSubmitted(id, 'api');
    window.siteConfirmed(id, 'done', 'api');
  }, first.id);
  await page.click('#cancel');
  await page.evaluate(id => window.siteResult(id, 'balance', '', {total:123,unit:'$'}), first.id);
  await page.reload();
  assert.equal(await page.textContent('#count'), '1');
  assert.equal(await page.locator('.quota-caption').count(), 0);
  await page.click('#batch');
  assert.ok((await calls(page)).every(r=>r.name !== '星驰公益'));
});

async function enableAgent(page) {
  await page.evaluate(() => {
    window.enrollment = 'off';
    window.Shiqian.agentState = () => window.enrollment;
    window.Shiqian.agentPage = () => window.boundUrl;
    window.Shiqian.configureAgent = url => { window.boundUrl = url; window.enrollment = 'ready'; window.accountChanged(url); };
    window.Shiqian.forgetAgent = url => {
      if (window.boundUrl !== url) return false;
      window.enrollment = 'off';
      return true;
    };
  });
  await page.click('[aria-label="管理AgentRouter"]');
  await page.getByText('开启自动重登', { exact: true }).click();
}

test('本机开通后八站均进入一键队列，接口、网页和登录回执分开展示', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#batch');
  await page.evaluate(() => {
    const results = [['done','api'], ['done','web'], ['done','api'], ['full','api'], ['visited','']];
    for (const [result, method] of results) window.siteResult(window.pending.shift(), result, method);
  });
  const tasks = await calls(page);
  assert.equal(tasks.length, 8);
  assert.deepEqual(tasks.filter(s => s.autoLogin).map(s => s.name), ['AgentRouter']);
  assert.deepEqual(Object.keys(tasks[5]).sort(), ['autoLogin','checkOnly','id','label','mode','name','url']);
  await page.evaluate(() => {
    window.enrollment = 'used';
    window.siteResult(window.pending.shift(), 'loggedIn', 'agent');
    window.siteResult(window.pending.shift(), 'done', 'api');
    window.siteResult(window.pending.shift(), 'done', 'web');
  });
  assert.equal(await page.textContent('#count'), '7');
  assert.deepEqual(await page.locator('.resolved .good').allTextContents(),
    ['接口 · 已签到', '网页 · 已签到', '接口 · 已签到', '已访问 · 补贴待确认', '已重登 · 奖励待确认', '接口 · 已签到', '网页 · 已签到']);
  if (process.env.SHIQIAN_PREVIEW) await page.screenshot({ path: path.join(process.env.SHIQIAN_PREVIEW, 'direct-results.png') });
  await page.click('#close');
  await page.click('#history');
  assert.match(await page.textContent('#body'), /网页 · 已签到/);
  await page.click('#close');
  await page.click('#batch');
  assert.equal((await calls(page)).length, 9);
  assert.equal((await calls(page)).at(-1).name, 'OpenMinds');
});

test('单站重登按钮仅在启用后运行，遇到本人验证前不推定到账', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.locator('.badge').nth(5).click();
  const tasks = await calls(page);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].autoLogin, true);
  await page.evaluate(() => {
    window.enrollment = 'used';
    window.siteResult(window.pending.shift(), 'done', 'agent');
  });
  assert.equal(await page.textContent('.resolved .good'), '自动重登 · 已签到');
  assert.equal(await page.textContent('#count'), '1');
  await page.click('#close');
  await page.locator('.badge').nth(5).click();
  assert.equal((await calls(page)).at(-1).autoLogin, false);
});

test('重登遇验证时当天不再自动尝试，依次处理时只显示网页登录', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.click('#batch');
  for (let i = 0; i < 5; i++) await reply(page, 'done');
  await reply(page, 'verify');
  await reply(page, 'done');
  await reply(page, 'done');
  assert.deepEqual(await page.locator('.result-row small').allTextContents(), ['需验证']);
  await page.click('#close');
  await page.click('#batch');
  assert.equal((await calls(page)).length, 8);
  await page.locator('.result-row').click();
  const task = (await calls(page)).at(-1);
  assert.equal(task.mode, 'assist');
  assert.equal(task.autoLogin, false);
});

test('首开签到包含已设置的重登账号，拒绝登录后暂停并提供更新入口', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.locator('#auto').check({force:true});
  await midnight(page);
  await foreground(page);
  assert.deepEqual((await calls(page)).map(t => [t.name, t.mode, t.autoLogin]), [['AgentRouter','auto',true]]);
  await page.evaluate(() => { window.enrollment = 'blocked'; });
  await reply(page, 'accountError');
  assert.match(await page.textContent('#body'), /更新 AgentRouter 重登账号/);
  await page.click('#close');
  await page.click('#batch');
  for (let i = 0; i < 7; i++) await reply(page, 'done');
  assert.equal((await calls(page)).filter(t => t.autoLogin).length, 1);
});

test('更改重登网址会清除本机设置，自定义站点不继承重登', async t => {
  const page = await dashboard(t);
  await enableAgent(page);
  await page.click('[aria-label="管理AgentRouter"]');
  await page.getByText('编辑站点', {exact:true}).click();
  await page.locator('#body input').nth(1).fill('https://example.test/login');
  await page.locator('#body .primary').click();
  assert.equal(await page.evaluate(() => window.enrollment), 'off');
  await page.click('#batch');
  for (let i = 0; i < 8; i++) await reply(page, 'done');
  assert.ok((await calls(page)).every(task => !task.autoLogin));
});

test('接口提交前持久化必须成功，无回执或存储失败不允许再次提交', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  const saved = await page.evaluate(() => {
    const id = window.pending[0];
    const first = window.siteSubmitted(id, 'api');
    const duplicate = window.siteSubmitted(id, 'api');
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('full'); };
    const failed = window.siteSubmitted(window.pending[1], 'api');
    Storage.prototype.setItem = original;
    return [first, duplicate, failed];
  });
  assert.deepEqual(saved, [true, false, false]);
  await page.click('#cancel');
  await page.reload();
  await page.click('#batch');
  assert.ok((await calls(page)).every(t => !['星驰公益','casa'].includes(t.name)));
});

test('一键并行处理，按回调对应站点，登录验证留到最后，单独处理后返回汇总', async t => {
  const page = await dashboard(t);
  assert.equal(await page.textContent('#count'), '0');
  await page.click('#batch');
  const [star, casa, omni] = await calls(page);
  assert.equal((await calls(page)).length, 3);
  await reply(page, 'verify', casa.id);
  await reply(page, 'done', omni.id);
  await reply(page, 'login', star.id);
  assert.equal(await page.isHidden('#shade'), true);
  assert.deepEqual((await calls(page)).map(r => r.name), ['星驰公益', 'casa', 'OmniAI', 'OpenMinds', 'freegg', 'ChatflowsAI']);
  assert.ok((await calls(page)).every(r => r.mode === 'batch'));
  await reply(page, 'done');
  await reply(page, 'visited');
  await reply(page, 'done');
  await reply(page, 'done');
  assert.equal(await page.textContent('#count'), '5');
  assert.deepEqual(await page.locator('.result-row strong').allTextContents(), ['星驰公益', 'casa', 'AgentRouter']);
  assert.deepEqual(await page.locator('.result-row small').allTextContents(), ['需登录', '需验证', '需重新登录']);
  assert.equal(await page.locator('.resolved').count(), 5);
  if (process.env.SHIQIAN_PREVIEW) {
    await page.screenshot({ path: path.join(process.env.SHIQIAN_PREVIEW, 'results.png') });
  }
  await page.getByText('验证并继续').click();
  assert.equal((await calls(page)).at(-1).mode, 'assist');
  assert.equal((await calls(page)).at(-1).name, 'casa');
  await reply(page, 'done');
  assert.equal(await page.locator('.result-row').count(), 2);
  await page.click('#close');
  await page.reload();
  assert.equal(await page.textContent('#pendingCount'), '2 个站点待处理');
  await page.click('#results');
  await page.click('#body .primary');
  assert.equal((await calls(page)).length, 1);
  assert.equal((await calls(page))[0].name, '星驰公益');
  await reply(page, 'done');
  assert.equal((await calls(page))[1].name, 'AgentRouter');
  await reply(page, 'relogin');
  assert.equal(await page.textContent('#count'), '8');
  assert.equal(await page.locator('.result-row').count(), 0);
  await page.click('#close');
  await page.click('#batch');
  assert.equal(await page.textContent('#sheetTitle'), '2026-12-12');
  await page.click('#close');
  assert.equal((await calls(page)).length, 2);
  await midnight(page);
  await foreground(page);
  assert.equal(await page.textContent('#count'), '1');
  assert.equal(await page.isHidden('#results'), true);
});

test('查看网页、停止后丢弃迟到和重复回调，提交未确认时避免二次点击', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  const [star, casa] = await calls(page);
  await page.locator('.badge.active').nth(1).click();
  assert.equal(await page.evaluate(() => window.revealed), casa.id);
  await page.evaluate(id => window.siteSubmitted(id), star.id);
  await page.click('#cancel');
  assert.equal((await calls(page)).length, 3);
  assert.equal(await page.isHidden('#running'), true);
  await page.click('#batch');
  await reply(page, 'done', casa.id);
  assert.equal(await page.textContent('#count'), '0');
  const newCasa = (await calls(page))[3];
  assert.equal(newCasa.name, 'casa');
  await reply(page, 'verify', newCasa.id);
  await reply(page, 'done', newCasa.id);
  for (const result of ['network', 'done', 'visited', 'done', 'done']) await reply(page, result);
  assert.equal((await calls(page)).length, 9);
  assert.equal(await page.textContent('#count'), '4');
  assert.deepEqual(await page.locator('.result-row small').allTextContents(), ['待确认', '需验证', '页面加载失败', '需重新登录']);
  await page.getByText('核对结果').click();
  assert.equal((await calls(page)).at(-1).mode, 'review');
  await reply(page, 'done');
  assert.equal(await page.textContent('#count'), '5');
});

test('提交后改同源路径、切换域名再换回，仍只核对原站点直至收到回执', async t => {
  const page = await dashboard(t);
  const open = () => page.locator('.identity').first().click();
  const editUrl = async url => {
    await page.getByLabel('管理星驰公益').click();
    await press(page, '编辑站点');
    await page.getByLabel('签到页地址').fill(url);
    await press(page, '保存');
  };
  await open();
  assert.equal(await page.evaluate(() => siteSubmitted(pending[0], 'web')), true);
  await reply(page, 'verify');
  await editUrl('https://xingchiapi.com/dashboard/');
  await page.reload();
  await open();
  assert.equal((await calls(page)).at(-1).checkOnly, true);
  assert.equal(await page.evaluate(() => siteSubmitted(pending[0], 'web')), false);
  await reply(page, 'network');
  await editUrl('https://other.invalid/dashboard');
  await open();
  assert.equal((await calls(page)).at(-1).checkOnly, false);
  await reply(page, 'done');
  await editUrl('https://xingchiapi.com/dashboard');
  await page.reload();
  await page.click('#batch');
  assert.equal((await calls(page)).some(r => r.name === '星驰公益'), false);
  await page.click('#cancel');
  await open();
  assert.equal((await calls(page)).at(-1).checkOnly, true);
  await reply(page, 'done');
  await page.reload();
  assert.equal(await page.evaluate(() => awaitingReceipt(data.sites[0])), false);
  assert.equal(await page.textContent('#count'), '1');
});

test('提交后意外重开、移除再添加，没有历史也要等原站签到周期结束', async t => {
  const page = await dashboard(t);
  for (const name of ['星驰公益', 'ChatflowsAI']) {
    const entry = page.locator('.item').filter({ hasText: name });
    await entry.locator('.identity').click();
    assert.equal(await page.evaluate(() => siteSubmitted(pending[0], 'api')), true);
    await page.reload();
    assert.equal(await page.evaluate(() => data.history.length), 0);
    await entry.locator('.more').click();
    await press(page, '移除站点');
    await press(page, '确认移除');
    await page.reload();
    await page.click('#add');
    await page.locator('.template').filter({ hasText: name }).click();
    await page.reload();
    await entry.locator('.identity').click();
    assert.equal((await calls(page))[0].checkOnly, true, name);
    await page.reload();
  }
  const states = () => page.evaluate(() => ['星驰公益', 'ChatflowsAI'].map(name =>
    awaitingReceipt(data.sites.find(s => s.name === name))));
  await midnight(page);
  await foreground(page);
  assert.deepEqual(await states(), [false, true]);
  await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
  await page.reload();
  assert.deepEqual(await states(), [false, false]);
});

test('ChatflowsAI 改到自定义路径后，原中午重置不能被核对、迟到回执或重开延长', async t => {
  for (const late of [false, true]) {
    const page = await dashboard(t);
    await page.clock.setFixedTime(new Date('2026-12-13T03:58:00Z'));
    const entry = page.locator('.item').filter({hasText:'ChatflowsAI'});
    await entry.locator('.identity').click();
    assert.equal(await page.evaluate(() => siteSubmitted(pending[0], 'api')), true);
    await reply(page, 'unconfirmed');
    await entry.locator('.more').click();
    await press(page, '编辑站点');
    await page.getByLabel('签到页地址').fill('https://ai.chatflowsai.com/other');
    await press(page, '保存');
    await page.reload();
    await entry.locator('.identity').click();
    assert.equal((await calls(page)).at(-1).checkOnly, true);
    if (!late) await reply(page, 'unconfirmed');
    await page.clock.setFixedTime(new Date('2026-12-13T04:00:01Z'));
    if (late) await reply(page, 'unconfirmed');
    await foreground(page);
    await page.evaluate(() => persist());
    await page.reload();
    assert.doesNotMatch(await entry.innerText(), /待确认/, 'late=' + late);
    await entry.locator('.identity').click();
    assert.equal((await calls(page)).at(-1).checkOnly, false, 'late=' + late);
    assert.equal(await page.evaluate(() => data.pendingUntil), undefined);
  }
});

test('撤销手动记录不会抹去原先的待确认提交，重开仍然只读核对', async t => {
  const page=await dashboard(t);
  await page.click('#batch');
  await page.evaluate(()=>siteSubmitted(pending[0],'web'));
  await page.click('#cancel');
  const more=page.getByLabel('管理星驰公益');
  await more.click();
  await press(page,'手动记录今日已签');
  await press(page,'确认已签');
  assert.equal(await page.textContent('#count'),'1');
  await more.click();
  await press(page,'撤销今天的手动记录');
  await page.reload();
  await page.locator('.identity').first().click();
  assert.equal((await calls(page))[0].checkOnly,true);
});
test('待确认站点核对时窗口启动异常或读取失败，不会解除当天的防重复提交', async t => {
  for (const failure of ['throw','failed']) {
    const page=await dashboard(t);
    await page.click('#batch');
    await page.evaluate(()=>siteSubmitted(pending[0],'api'));
    await page.click('#cancel');
    if(failure==='throw')await page.evaluate(()=>{Shiqian.start=()=>{throw Error('offline')}});
    await page.locator('.identity').first().click();
    if(failure==='failed')await reply(page,'failed');
    await page.reload();
    await page.click('#batch');
    assert.equal((await calls(page)).some(r=>r.name==='星驰公益'),false,failure);
  }
});
test('待确认之后的满额和暂停提示不能充当回执，原本没有提交的站点仍可复查', async t => {
  const page=await dashboard(t);
  const matrix=await page.evaluate(()=>{
    const rows=[];
    for (const status of ['full','disabled']) {
      const site=data.sites.find(s=>s.name==='OpenMinds');
      site.submittedDay='';
      record(site,status);
      const fresh=awaitingReceipt(site);
      record(site,'unconfirmed','web');
      record(site,status);
      const saved=JSON.parse(localStorage.getItem(storeKey)).sites.find(s=>s.url===site.url);
      rows.push([status,fresh,awaitingReceipt(saved)]);
    }
    return rows;
  });
  assert.deepEqual(matrix,[['full',false,true],['disabled',false,true]]);
  await page.reload();
  await page.click('#batch');
  while(await page.evaluate(()=>pending.length>0)) await reply(page,'done');
  assert.equal((await calls(page)).some(r=>r.name==='OpenMinds'),false);
  await page.click('#close');
  await page.locator('.item').filter({hasText:'OpenMinds'}).locator('.identity').click();
  assert.equal((await calls(page)).at(-1).checkOnly,true);
  await reply(page,'done');
  assert.equal(await page.evaluate(()=>awaitingReceipt(data.sites.find(s=>s.name==='OpenMinds'))),false);
});
test('首开每天一次，待确认站当日不再自动点击，次日重新检查', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  await reply(page, 'ready');
  await reply(page, 'login');
  for (let i = 0; i < 5; i++) await reply(page, 'login');
  await page.click('#close');
  await page.click('#auto');
  await page.reload();
  assert.equal((await calls(page)).length, 0);
  await midnight(page);
  await foreground(page);
  assert.equal((await calls(page)).length, 1);
  assert.equal((await calls(page))[0].mode, 'auto');
  await reply(page, 'unconfirmed');
  await page.click('#close');
  await foreground(page);
  assert.equal((await calls(page)).length, 1);
  await page.clock.setFixedTime(new Date('2026-12-13T16:00:00Z'));
  await foreground(page);
  assert.equal((await calls(page)).length, 2);
  assert.equal((await calls(page))[1].name, '星驰公益');
  await reply(page, 'login');
  assert.equal(await page.textContent('#count'), '0');
});

test('提交后才出现验证的站点进入清单，返回时只核对，批量重试跳过该站', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  const [star] = await calls(page);
  await page.evaluate(id => window.siteSubmitted(id), star.id);
  await reply(page, 'verify', star.id);
  for (const state of ['done', 'done', 'done', 'visited', 'done', 'done']) await reply(page, state);
  assert.deepEqual(await page.locator('.result-row small').allTextContents(), ['需验证', '需重新登录']);
  await page.click('#close');
  await page.reload();
  await page.click('#batch');
  assert.equal((await calls(page)).length, 0);
  await page.getByText('验证后核对').click();
  assert.equal((await calls(page))[0].checkOnly, true);
  await reply(page, 'done');
  assert.equal(await page.textContent('#count'), '7');
  await midnight(page);
  await foreground(page);
  assert.equal(await page.isHidden('#shade'), true);
  await page.click('#batch');
  assert.equal((await calls(page))[1].checkOnly, false);
});

test('旧站点明确存有待确认结果但日期字段为空时，升级后仍只核对', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    Object.assign(data.sites[0], {last:'unconfirmed', lastDay:dayKey(), submittedDay:''});
    persist();
  });
  await page.reload();
  await page.locator('.identity').first().click();
  assert.equal((await calls(page))[0].checkOnly, true);
});

test('1.0 存档保留当天提交、已签和自定义站，原生窗口打开失败继续下一个', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    data.sites[0].last = 'unconfirmed';
    data.history.push({ day: '2026-12-12', time: '13:50', url: data.sites[0].url,
      name: data.sites[0].name, result: 'unconfirmed' });
    Object.assign(data.sites[1], { signed: '2026-12-12', outcome: 'done', joined: true, last: 'done' });
    data.sites.push({ name: '我的站', joined: true, url: 'https://example.test/checkin', label: '每日签到' });
    persist();
  });
  await page.reload();
  await page.evaluate(() => {
    const original = window.Shiqian.start;
    window.Shiqian.start = payload => {
      if (JSON.parse(payload).name === 'OmniAI') throw new Error('start failed');
      original(payload);
    };
  });
  await page.click('#batch');
  assert.deepEqual((await calls(page)).map(r => r.name), ['OpenMinds', 'freegg', 'ChatflowsAI']);
  for (const status of ['done', 'visited', 'done', 'done', 'login']) await reply(page, status);
  assert.equal(await page.textContent('#count'), '5');
  assert.deepEqual(await page.locator('.result-row small').allTextContents(), ['待确认', '签到失败', '需重新登录', '需登录']);
  await page.click('#body .primary');
  assert.equal((await calls(page)).at(-1).name, 'AgentRouter');
  await reply(page, 'cancel');
  assert.equal(await page.isVisible('#shade'), true);
  assert.equal((await calls(page)).length, 6);
});

test('添加、验证同源与 URL、名称按文字显示、手动记录与撤销、移除', async t => {
  const page = await dashboard(t, 320);
  await page.click('#add');
  const fields = page.locator('#body input');
  await fields.nth(0).fill('<em>新站</em>');
  for (const bad of ['http://example.test/a', 'https://test@example.test/', 'https://example.test/?v=1', 'https://apikey.casa/another']) {
    await fields.nth(1).fill(bad);
    await page.click('#body .primary');
    assert.ok(await page.textContent('.error'));
  }
  await fields.nth(1).fill('example.test/checkin');
  await fields.nth(2).fill('每日签到');
  await page.click('#body .primary');
  assert.equal(await page.textContent('#total'), '9');
  assert.equal(await page.locator('#rows em').count(), 0);
  await page.locator('.identity').last().click();
  assert.equal((await calls(page))[0].url, 'https://example.test/checkin');
  assert.equal((await calls(page))[0].label, '每日签到');
  await reply(page, 'unknown');
  await page.locator('.more').last().click();
  await page.getByText('手动记录今日已签').click();
  await page.click('#body .primary');
  assert.equal(await page.textContent('#count'), '1');
  await page.locator('.more').last().click();
  await page.getByText('撤销今天的手动记录').click();
  assert.equal(await page.textContent('#count'), '0');
  await page.locator('.more').last().click();
  await page.getByText('移除站点').click();
  await page.click('#body .primary');
  assert.equal(await page.textContent('#total'), '8');
  await page.locator('.more').first().click();
  await page.getByText('移除站点').click();
  await page.click('#body .primary');
  await page.click('#add');
  await page.click('.template');
  assert.equal(await page.textContent('#total'), '8');
});

test('常见手机宽度下的主页和站点选择面板无横向溢出', async t => {
  const page = await dashboard(t);
  for (const width of [320, 360, 390, 430, 540]) {
    await page.setViewportSize({ width, height: 820 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (process.env.SHIQIAN_PREVIEW) {
      await page.screenshot({ path: path.join(process.env.SHIQIAN_PREVIEW, 'home-' + width + '.png'), fullPage: true });
    }
    await page.click('#add');
    assert.equal(await page.locator('#body input').count(), 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.click('#close');
  }
});

test('满额允许当日再试，访问、重登和已领分开展示，首开不尝试第三方重登', async t => {
  const page = await dashboard(t);
  await page.click('#batch');
  for (const status of ['done', 'done', 'done', 'full', 'visited', 'done', 'done']) await reply(page, status);
  await page.locator('.result-row').filter({ hasText: 'AgentRouter' }).click();
  await reply(page, 'relogin');
  await page.click('#close');
  assert.equal(await page.textContent('#count'), '7');
  assert.equal(await page.locator('.item').nth(3).locator('small').textContent(), '余额已满');
  assert.equal(await page.locator('.item').nth(4).locator('.badge').textContent(), '已访问');
  assert.equal(await page.locator('.item').nth(5).locator('.badge').textContent(), '已重登');
  await page.click('#batch');
  assert.equal((await calls(page))[8].name, 'OpenMinds');
  await reply(page, 'done');
  await page.click('#close');
  await page.click('#auto');
  await midnight(page);
  await foreground(page);
  for (let i = 0; i < 6; i++) await reply(page, 'done');
  assert.equal((await calls(page)).length, 15);
  assert.equal(await page.textContent('#count'), '7');
  assert.equal(await page.isHidden('#running'), true);
});

async function multiPhone(t, width=390) {
  const page=await dashboard(t,width);
  await page.evaluate(url=>{
    data.sites=[data.sites[5]];
    persist();
    localStorage.setItem('shiqian.studio.v1',JSON.stringify({
      profiles:[{page:url,method:'邮箱 / 用户名',name:'原账号',id:'previous',vault:true}],
      configs:[{id:'demo',account:'previous'}]
    }));
  },original);
  await page.addInitScript(url=>{
    window.bound=[
      {id:'legacy',page:url,state:'ready',mask:'de***42@example.invalid',enabled:true},
      {id:'a'.repeat(32),page:url,state:'ready',mask:'da***an',enabled:true},
      {id:'b'.repeat(32),page:url,state:'paused',mask:'wo***23',enabled:false},
      {id:'c'.repeat(32),page:url,state:'ready',mask:'te***er',enabled:true}
    ];
    window.Shiqian.agentAccounts=()=>JSON.stringify(window.bound);
    window.Shiqian.configureProfile=(page,slot)=>{window.setting={page,slot};};
  },original);
  await page.reload();
  return page;
}
const agentReply = (page,result) => page.evaluate(status=>{
  const id=window.pending.shift();
  const entry=window.requests.find(x=>x.id===id);
  const account=bound.find(a=>a.id===entry.profileSlot);
  Object.assign(account,{day:dayKey(),status,state:status==='accountError'?'blocked':'used'});
  window.siteResult(id,status,'agent');
},result);
test('安卓重登设置显示原绑定和暂停状态，保留旧账号关联，无需再次输入密码', async t=>{
  const page=await multiPhone(t,320);
  await page.click('.agent-setup');
  const body=page.locator('#body');
  assert.match(await body.innerText(),/已开启 3 个/);
  assert.equal(await body.locator('.agent-pill.enabled').count(),3);
  assert.equal(await body.locator('.studio-card').count(),4);
  assert.match(await body.innerText(),/de\*\*\*42@example\.invalid/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await body.locator('.studio-card').first().getByText('重登设置',{exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.setting),{page:original,slot:'legacy'});
  const saved=await studioData(page);
  assert.equal(saved.configs[0].account,saved.profiles[0].id);
  assert.equal(saved.profiles[0].name,'原账号');
  await page.evaluate(()=>window.accountChanged());
  assert.equal((await studioData(page)).profiles.length,4);
});
test('多账号重登按账号排队，验证不阻塞后续，暂停的不执行，成功不覆盖失败',async t=>{
  const page=await multiPhone(t);
  await page.click('#batch');
  assert.equal((await calls(page)).length,1);
  await agentReply(page,'done');
  assert.equal(await page.textContent('#count'),'0');
  await agentReply(page,'verify');
  await agentReply(page,'loggedIn');
  const tasks=await calls(page);
  assert.deepEqual(tasks.map(x=>x.profileSlot),['legacy','a'.repeat(32),'c'.repeat(32)]);
  assert.ok(tasks.every(x=>x.autoLogin && !x.checkOnly && !JSON.stringify(x).includes('***')));
  assert.equal(await page.textContent('#count'),'0');
  assert.match(await page.locator('.result-row').innerText(),/da\*\*\*an.*需验证/);
  assert.match(await page.locator('#body').innerText(),/奖励待确认/);
  const state=await studioData(page);
  assert.deepEqual(state.profiles.map(p=>p.status),['done','verify',undefined,'loggedIn']);
  await page.click('#close');
  await page.click('#batch');
  assert.equal((await calls(page)).length,3);
  await page.locator('.result-row').click();
  await page.locator('.studio-card').nth(1).getByText('去重登').click();
  assert.equal((await calls(page)).at(-1).autoLogin,false);
  await reply(page,'relogin');
  assert.equal(await page.textContent('#count'),'1');
});
test('多账号每日首开、限流、停止和迟到回执按各自状态处理，查额独立',async t=>{
  const page=await multiPhone(t);
  await page.evaluate(()=>{data.auto=true;data.lastAuto='';window.onForeground()});
  assert.equal((await calls(page))[0].mode,'auto');
  await agentReply(page,'limited');
  assert.equal((await calls(page)).length,1);
  await page.click('#close');
  await page.click('#balances');
  await page.getByText('刷新全部额度').click();
  const quota=(await calls(page)).at(-1);
  assert.equal(quota.autoLogin,false);
  assert.equal(quota.profileSlot,undefined);
  await reply(page,'skip');
  await page.click('#close');
  await midnight(page); await foreground(page);
  const entry=(await calls(page)).at(-1);
  assert.equal(entry.mode,'auto');
  await page.click('#cancel');
  await reply(page,'done',entry.id);
  assert.equal(await page.textContent('#count'),'0');
  assert.equal((await calls(page)).length,3);
});
test('全部完成后新增账号仍可补跑，跨域和密码错误账号不混用',async t=>{
  const page=await multiPhone(t);
  await page.evaluate(()=>{bound.splice(1);window.accountChanged();window.closeSheet()});
  await page.click('#batch');await agentReply(page,'done');
  assert.equal(await page.textContent('#count'),'1');
  await page.evaluate(()=>{
    bound.push({id:'d'.repeat(32),page:agentPages[1],mask:'mi***or',state:'ready',enabled:true});
    bound.push({id:'e'.repeat(32),page:agentPages[0],mask:'ne***er',state:'ready',enabled:true});
    window.accountChanged();window.closeSheet();
  });
  assert.equal(await page.textContent('#count'),'0');
  await page.click('#batch');
  assert.deepEqual((await calls(page)).map(x=>x.profileSlot),['legacy','e'.repeat(32)]);
  await agentReply(page,'accountError');
  assert.match(await page.locator('.result-row').innerText(),/重登暂停/);
  assert.equal(await page.textContent('#count'),'0');
});

test('两个需本人验证的账号在结果页依次打开，不会再提交自动登录',async t=>{
  const page=await multiPhone(t);
  await page.click('.agent-setup');
  await page.locator('#body').getByText('一键重登 · 3 个账号').click();
  await agentReply(page,'verify');
  await agentReply(page,'accountError');
  await agentReply(page,'done');
  assert.equal(await page.locator('.result-row').count(),2);
  await page.getByText('依次处理登录与验证（2）').click();
  const first=(await calls(page)).at(-1);
  assert.equal(first.mode,'assist');
  assert.equal(first.name,'原账号 · 邮箱 / 用户名');
  assert.equal(first.autoLogin,false);
  assert.equal(first.profileSlot,undefined);
  await reply(page,'relogin');
  const second=(await calls(page)).at(-1);
  assert.match(second.name,/da\*\*\*an/);
  assert.equal(second.autoLogin,false);
  await reply(page,'relogin');
  assert.equal(await page.textContent('#count'),'1');
  assert.equal((await calls(page)).filter(x=>x.autoLogin).length,3);
  assert.equal((await studioData(page)).profiles[3].status,'done');
});

async function separateWallets(t, supported=true) {
  const page = await dashboard(t, 360);
  await page.evaluate(url => {
    data.sites = [data.sites[5]];
    data.sites[0].balance={total:999,unit:'$',at:Date.now()};
    persist();
    const profiles=['A','B'].map((name,i)=>({
      id: (i?'b':'a').repeat(32), name, page:url, method:'邮箱 / 用户名',
      balance:{total:999,unit:'$',at:Date.now()},selected:true
    }));
    localStorage.setItem('shiqian.studio.v1',JSON.stringify({profiles,configs:[]}));
  },original);
  await page.addInitScript(support=>{
    window.retired=[];
    Object.assign(window.Shiqian,{
      agentAccounts:()=> '[]',
      isolatedAgentWeb:()=>support,
      retireAgentWeb:(url,id)=>window.retired.push({url,id})
    });
  },supported);
  await page.reload();
  return page;
}
async function walletReply(page,total) {
  await page.evaluate(total=>siteResult(pending.shift(),'balance','',{total,unit:'$'}),total);
}
async function linkWallet(page, index, total) {
  await page.locator('.studio-card').nth(index).getByText('查额度',{exact:true}).click();
  const task=(await calls(page)).at(-1);
  assert.equal(task.mode,'balanceView');
  assert.match(task.webProfile,/^[a-f0-9]{32}$/);
  await walletReply(page,total);
  await press(page,'确认保存到此账号');
  return task.webProfile;
}
test('冷启动读取账号列表异常时保留原档案和已确认窗口，恢复后仍可使用', async t=>{
  const page = await dashboard(t);
  const saved = {id:'a'.repeat(32),name:'原档案',method:'邮箱 / 用户名',page:original,vault:true,
    slot:'legacy',webId:'e'.repeat(32),webConfirmed:true,balance:{total:23.5,unit:'$',at:Date.now()}};
  await page.evaluate(profile=>{
    data.sites=[data.sites[5]];
    persist();
    localStorage.setItem('shiqian.studio.v1',JSON.stringify({profiles:[profile],configs:[]}));
  },saved);
  await page.addInitScript(()=>{
    window.retired=[];
    Object.assign(Shiqian,{agentAccounts:()=>{throw Error('bridge unavailable')},
      isolatedAgentWeb:()=>true,retireAgentWeb:(_,id)=>retired.push(id)});
  });
  await page.reload();
  assert.deepEqual((await studioData(page)).profiles,[saved]);
  assert.deepEqual(await page.evaluate(()=>retired),[]);
  await page.click('#batch');
  assert.equal((await calls(page)).length,0);
  await page.click('#close');
  await page.click('.agent-profiles');
  await page.evaluate(url=>{
    Shiqian.agentAccounts=()=>JSON.stringify([{id:'legacy',page:url,state:'ready',mask:'test',enabled:true}]);
  },original);
  await press(page,'重新读取');
  assert.match(await page.innerText('#body'),/原档案[\s\S]*23\.50/);
  assert.equal((await studioData(page)).profiles[0].webId,saved.webId);
  assert.deepEqual(await page.evaluate(()=>retired),[]);
  await page.evaluate(()=>{Shiqian.agentAccounts=()=>'[]'; onForeground()});
  assert.deepEqual(await page.evaluate(()=>retired),[saved.webId]);
});
test('AgentRouter A、B 查额各用一个窗口，网页重登也使用对应窗口，刷新全部不串号', async t=>{
  const page=await separateWallets(t);
  await page.click('.agent-profiles');
  assert.doesNotMatch(await page.locator('#body').innerText(),/999/);
  const a=await linkWallet(page,0,12.5);
  const b=await linkWallet(page,1,34);
  assert.notEqual(a,b);
  await page.reload();
  await page.click('#balances');
  const amounts=page.locator('.profile-wallet .balance-value');
  assert.deepEqual(await amounts.allTextContents(),['$12.50','$34.00']);
  await press(page,'刷新全部额度');
  assert.equal((await calls(page)).at(-1).webProfile,a);
  await walletReply(page,0);
  assert.equal((await calls(page)).at(-1).webProfile,b);
  await walletReply(page,66);
  assert.deepEqual(await amounts.allTextContents(),['$0.00','$66.00']);
  assert.ok((await calls(page)).every(r=>r.checkOnly&&!r.autoLogin&&r.mode==='balance'));
  assert.equal(await page.evaluate(()=>data.sites[0].balance),undefined);
  assert.equal(await page.evaluate(()=>data.history.length),0);
  await press(page,'隐藏金额');
  assert.deepEqual(await amounts.allTextContents(),['••••','••••']);
  await page.click('#close');
  await page.click('.agent-profiles');
  await page.locator('.studio-card').nth(1).getByText('去重登').click();
  assert.equal((await calls(page)).at(-1).webProfile,b);
  await reply(page,'relogin');
  const profiles=(await studioData(page)).profiles;
  assert.equal(profiles[1].balance,undefined);
  assert.equal(profiles[0].balance.total,0);
});
test('只重试查额失败的已核对账号，保留其他账号数据，停止后忽略迟到回执', async t => {
  const page = await separateWallets(t);
  await page.click('.agent-profiles');
  const a = await linkWallet(page, 0, 10);
  const b = await linkWallet(page, 1, 20);
  await page.reload();
  await page.click('#balances');
  await press(page, '刷新全部额度');
  await walletReply(page, 17);
  await reply(page, 'network');
  assert.equal(await page.locator('.balance-summary').count(), 1);
  await press(page, '只重试失败 · 1');
  const late = (await calls(page)).at(-1);
  assert.equal(late.webProfile, b);
  assert.ok(late.checkOnly && !late.autoLogin && late.mode === 'balance');
  await page.click('#cancel');
  await page.evaluate(id => siteResult(id, 'balance', '', {total:999,unit:'$'}), late.id);
  assert.deepEqual(await page.locator('.balance-value').allTextContents(), ['$17.00', '$20.00']);
  await press(page, '只重试失败 · 1');
  await reply(page, 'login');
  assert.deepEqual((await calls(page)).map(r => r.webProfile), [a,b,b,b]);
  assert.equal(await page.getByText(/只重试失败/).count(), 0);
  assert.deepEqual(await page.locator('.balance-value').allTextContents(), ['$17.00', '—']);
  assert.equal(await page.evaluate(() => data.history.length), 0);
});

test('AgentRouter 一键查额跳过未核对窗口，过期不覆盖其他账号，重置只替换对应窗口',async t=>{
  const page=await separateWallets(t);
  await page.click('.agent-profiles');
  const a=await linkWallet(page,0,123);
  await page.locator('.studio-card').nth(1).getByText('查额度').click();
  const b=(await calls(page)).at(-1).webProfile;
  await walletReply(page,456);
  await press(page,'暂不保存');
  await press(page,'一键查额度');
  assert.equal((await calls(page)).at(-1).webProfile,a);
  await walletReply(page,158);
  assert.equal((await calls(page)).length,3);
  await page.click('#close');
  await page.click('.agent-profiles');
  assert.equal(await linkWallet(page,1,456),b);
  await page.locator('.studio-card').nth(1).getByText('查额度').click();
  const request=(await calls(page)).at(-1);
  assert.equal(request.webProfile,b);
  assert.equal(request.mode,'balance');
  await walletReply(page,478);
  assert.deepEqual((await studioData(page)).profiles.map(p=>p.balance.total),[158,478]);
  await page.click('#close');
  await page.click('.agent-quota');
  await reply(page,'login');await walletReply(page,499);
  const amounts=page.locator('.profile-wallet .balance-value');
  assert.deepEqual(await amounts.allTextContents(),['—','$499.00']);
  await page.click('#close');await page.click('.agent-profiles');
  await page.locator('.studio-card').nth(1).getByText('重置窗口').click();
  await press(page,'确认');
  const profiles=(await studioData(page)).profiles;
  assert.equal(profiles[0].webId,a);
  assert.notEqual(profiles[1].webId,b);
  assert.equal(profiles[1].balance,undefined);
  assert.deepEqual(await page.evaluate(()=>retired),[{url:original,id:b}]);
});
test('不支持多窗口时阻止错用默认网页，提示升级 WebView',async t=>{
  const page=await separateWallets(t,false);
  await page.click('.agent-profiles');
  await page.locator('.studio-card').first().getByText('查额度').click();
  assert.match(await page.innerText('#toast'),/更新 Android System WebView/);
  await page.click('#close');await page.click('.agent-quota');
  await press(page,'刷新全部额度');
  assert.equal((await calls(page)).length,0);
  assert.match(await page.innerText('#body'),/无法隔离账号/);
});

test('AI 暂停只拦新请求，返回再继续不重发，停止后不消费剩余队列', async t => {
  const page=await dashboard(t,320);
  await setupAi(page);
  await press(page,'拉取模型');
  await respond(page,0,{models:['a','b','c']});
  await press(page,'全选');
  await press(page,'完成选择');
  await press(page,'一键测试 · 6 次请求');
  await press(page,'暂停发送');
  await respond(page,2,{answer:'第二条先到'});
  await respond(page,1,{answer:'第一条后到'});
  await page.click('#close');
  await page.click('#aiCenter');
  assert.equal((await aiCalls(page)).length,3);
  assert.match(await page.innerText('#body'),/未发送 4/);
  await press(page,'继续发送');
  assert.deepEqual((await aiCalls(page)).slice(1).map(x=>x.model),['a','a','b','b']);
  await press(page,'暂停发送');
  await press(page,'停止');
  await respond(page,3,{answer:'迟到结果'});
  await page.getByText(/未发送 2/).waitFor({timeout:4000});
  assert.equal(await page.locator('details').count(),2);
  assert.equal((await aiCalls(page)).length,5);
  assert.doesNotMatch(await page.textContent('#body'),/迟到结果/);
  assert.equal(await page.evaluate(()=>Studio.busy()),false);
});
test('AI 按实际耗时排序，成功中位数跟随筛选，未知耗时始终排在最后', async t => {
  const page = await dashboard(t, 320);
  await setupAi(page);
  await press(page, '拉取模型');
  await respond(page, 0, {models:['a-model','b-model','c-model']});
  await press(page, '全选');
  await press(page, '完成选择');
  await press(page, '一键测试 · 6 次请求');
  await respond(page, 1, {answer:'首条回复', http:200, ms:0});
  await respond(page, 2, {error:'接口返回错误', http:200, ms:500});
  await respond(page, 3, {answer:'长回复'.repeat(10000), http:200, ms:40, returned:'b-alias'});
  assert.match(await page.innerText('#body'), /最近完成.*b-model.*40 ms/);
  assert.doesNotMatch(await page.textContent('#body'), /长回复/);
  await respond(page, 4, {answer:'ok', http:200, ms:20});
  await respond(page, 5, {error:'暂时不可用', http:503, ms:250});
  await respond(page, 6, {answer:'无耗时', http:200});
  await page.waitForSelector('details');
  const caption = () => page.innerText('.ai-summary');
  const times = () => page.locator('details:visible summary').evaluateAll(nodes =>
    nodes.map(n => n.textContent.match(/(\d+ ms|耗时未知)/)?.[0]));
  assert.equal(await page.locator('details pre').count(), 0);
  assert.match(await caption(), /匹配 6 条.*成功 4.*失败 2/);
  assert.match(await caption(), /成功耗时中位数 20 ms.*3 条/);
  const sort = page.getByLabel('结果排序');
  await sort.selectOption('fast');
  assert.deepEqual(await times(), ['0 ms','20 ms','40 ms','250 ms','500 ms','耗时未知']);
  await sort.selectOption('slow');
  assert.deepEqual(await times(), ['500 ms','250 ms','40 ms','20 ms','0 ms','耗时未知']);
  await press(page, '仅成功 · 4');
  await page.getByLabel('搜索测试结果').fill('b-model');
  assert.deepEqual(await times(), ['40 ms','20 ms']);
  assert.match(await caption(), /成功耗时中位数 30 ms.*2 条/);
  const first = page.locator('details:visible').first();
  await first.locator('summary').click();
  await first.locator('pre').last().waitFor();
  assert.equal((await first.locator('pre').last().textContent()).length, 30000);
  await first.locator('summary').click();
  await page.locator('details pre').last().waitFor({state:'detached'});
  await page.getByLabel('搜索测试结果').fill('503');
  assert.match(await page.innerText('#body'), /没有匹配/);
  assert.equal(await page.getByText('全部 · 1').count(), 1);
  assert.equal(await page.getByText('仅成功 · 0').count(), 1);
  await press(page, '仅失败 · 1');
  assert.deepEqual(await times(), ['250 ms']);
  assert.doesNotMatch(await caption(), /中位数/);
  assert.equal(await page.evaluate(() => $('body').scrollWidth <= $('body').clientWidth), true);
  assert.equal((await aiCalls(page)).length, 7);
  await press(page, '重试失败 · 1 次');
  const sent = await aiCalls(page);
  assert.equal(sent[7].model, 'c-model');
  assert.equal(sent[7].prompt, sent[5].prompt);
  await respond(page, 7, {answer:'ok', ms:7});
  await page.waitForSelector('details[open] pre');
  assert.equal(await page.locator('details pre').last().textContent(), 'ok');
});

test('AI 结果可筛选和搜索，重试仅发送筛选后的失败项，换协议后禁用历史重试', async t => {
  const page=await dashboard(t,320);
  await setupAi(page);
  await press(page,'拉取模型');
  await respond(page,0,{models:['A-model','B-model']});
  await press(page,'全选');
  await press(page,'完成选择');
  await press(page,'一键测试 · 4 次请求');
  await respond(page,2,{answer:'ok',returned:'alias-small'});
  await respond(page,3,{error:'模拟限流',http:429});
  await respond(page,1,{error:'模拟失败',http:500});
  await respond(page,4,{answer:'ok',returned:'B-model'});
  await page.waitForSelector('details');
  await press(page,'名称不一致 · 1');
  assert.equal(await page.locator('details:visible').count(),1);
  assert.match(await page.innerText('details:visible summary'),/alias-small/);
  assert.equal(await page.getByText(/^重试失败/).isVisible(),false);
  await press(page,'仅失败 · 2');
  await page.getByLabel('搜索测试结果').fill('b-MODEL');
  assert.equal(await page.locator('details:visible').count(),1);
  assert.match(await page.innerText('details:visible summary'),/429/);
  await page.getByLabel('搜索测试结果').fill('找不到');
  assert.match(await page.innerText('#body'),/没有匹配/);
  await page.getByLabel('搜索测试结果').fill('429');
  assert.equal(await page.evaluate(()=>$('body').scrollWidth <= $('body').clientWidth),true);
  await press(page,'重试失败 · 1 次');
  const sent=await aiCalls(page);
  assert.equal(sent.length,6);
  assert.equal(sent[5].model,'B-model');
  assert.equal(sent[5].prompt,sent[3].prompt);
  await respond(page,5,{answer:'ok'});
  await press(page,'‹ 返回');
  await press(page,'编辑配置');
  await page.getByLabel('接口协议').selectOption('responses');
  await press(page,'保存配置');
  await press(page,'测试记录');
  await page.waitForSelector('details');
  await press(page,'仅失败 · 2');
  assert.equal(await page.locator('details:visible').count(),2);
  assert.equal(await page.getByRole('button',{name:/^重试/}).count(),0);
});

test('JarvisAI 编辑时可选择按当天金额匹配，不改旧设置、不影响其他站点', async t => {
  const page=await dashboard(t,320);
  await page.click('#add');
  await page.getByLabel('站点名称').fill('JarvisAI');
  const url=page.getByLabel('签到页地址');
  const label=page.getByLabel('签到按钮文字');
  const autofill=page.getByRole('button',{name:'匹配当天奖励金额'});
  await url.fill('https://example.test/custom/perks');
  assert.equal(await autofill.isVisible(),false);
  await url.fill('jarvisai.to/custom/perks');
  await label.fill('签到领取 $320');
  await press(page,'保存');
  await page.reload();
  await page.getByLabel('管理JarvisAI').click();
  await press(page,'编辑站点');
  assert.equal(await label.inputValue(),'签到领取 $320');
  await autofill.click();
  assert.equal(await label.inputValue(),'签到领取');
  assert.equal(await page.evaluate(()=>$('body').scrollWidth <= $('body').clientWidth),true);
  await press(page,'保存');
  await page.reload();
  await page.locator('.item').last().locator('.identity').click();
  const [task]=await calls(page);
  assert.deepEqual([task.url,task.label,task.mode],['https://jarvisai.to/custom/perks','签到领取','single']);
});

test('AnyRouter 升级补齐、手填去重、移除以及次日首开只跑一次', async t => {
  const page = await dashboard(t);
  await page.evaluate(() => {
    data.sites.pop();
    delete data.anyMigrated;
    persist();
  });
  await page.reload();
  assert.equal(await page.textContent('#total'), '8');
  await page.evaluate(() => {
    const site = data.sites.at(-1);
    site.url += '/';
    site.name = '我的 Any';
    record(site, 'done', 'web');
    delete data.anyMigrated;
    persist();
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(() => [data.sites.length, data.history[0].url, data.sites.at(-1).name]),
    [8,'https://anyrouter.top/profile','我的 Any']);
  await page.click('#auto');
  await midnight(page);
  await foreground(page);
  assert.deepEqual((await calls(page)).map(r=>[r.name, r.mode, r.url]), [['我的 Any','auto','https://anyrouter.top/profile']]);
  await reply(page,'done');
  await page.click('#close');
  await foreground(page);
  assert.equal((await calls(page)).length, 1);
  await page.locator('.more').last().click();
  await page.getByText('移除站点').click();
  await page.click('#body .primary');
  await page.reload();
  assert.equal(await page.textContent('#total'), '7');
  await page.click('#add');
  await page.getByText('AnyRouter', {exact:true}).click();
  assert.equal(await page.textContent('#total'), '8');
});
