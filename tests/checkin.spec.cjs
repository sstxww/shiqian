const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const runtime = path.join(require('node:os').homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const { chromium } = require(require.resolve('playwright', { paths: [__dirname, runtime] }));
const inspect = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/checkin.js'), 'utf8');
const star = 'https://xingchiapi.com/dashboard';
const casa = 'https://apikey.casa/redeem';
const other = 'https://example.test/checkin/';
let browser, page;

before(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ serviceWorkers: 'block' });
  // All URLs, including the two real route names, resolve to local test fixtures only.
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.context().setOffline(true);
});
after(async () => { await browser?.close(); });

async function render(url, html) {
  await page.goto(url);
  await page.evaluate(content => {
    document.body.innerHTML = content;
    window.clicked = [];
    document.onclick = event => {
      event.preventDefault();
      window.clicked.push(event.target.id);
    };
  }, html);
}

async function check(target, expected, click = true, custom = '') {
  const probe = phase => page.evaluate(inspect + '(...' + JSON.stringify([target,custom,click,null,phase]) + ')');
  const count = await page.evaluate(() => window.clicked.length);
  const first = await probe(click ? 'run' : 'watch');
  assert.equal(await page.evaluate(() => window.clicked.length), count);
  if (expected === 'clicked') {
    assert.equal(first, 'web:reserve');
    assert.equal(await probe('click'), 'clicked');
  } else assert.equal(first, expected);
  assert.equal(await page.evaluate(() => window.clicked.length), count + Number(expected === 'clicked'));
}

test('星驰只点击每日签到卡片里的金额按钮，交给调用者禁止重复点击', async () => {
  await render(star, '<div class="card"><p>每日签到</p><p>今天还没签到，点一下领 1,000.5 额度</p>' +
    '<button id="claim"><span>签到领 1,000.5</span></button></div>' +
    '<div class="card"><p>累计签到 3 次</p><button>签到领 888</button></div>');
  await check(star, 'ready', false);
  await check(star, 'clicked');
  await check(star, 'ready', false);
  assert.deepEqual(await page.evaluate(() => window.clicked), ['claim']);
  await page.evaluate(() => { document.getElementById('claim').textContent = '今日已签到'; });
  await check(star, 'done', false);
});

test('星驰英文界面、进度和成功提示', async () => {
  await render(star, '<div class="card"><p>Daily Check-in</p><button>Check in for 5</button></div>');
  await check(star, 'clicked');
  await page.evaluate(() => { document.querySelector('button').textContent = 'Claiming…'; });
  await check(star, 'wait', false);
  await page.evaluate(() => { document.querySelector('button').textContent = 'Claimed today'; });
  await check(star, 'done', false);
  await render(star, '<div class="card"><p>每日签到</p><button>签到领 5</button></div>' +
    '<div role="status">签到成功，到账 5 额度</div>');
  await check(star, 'done');
});

test('casa 加载、提交、已签、未开放与提交失败', async () => {
  for (const [content, result] of [
    ['<button disabled>立即签到</button>', 'wait'],
    ['<button>立即签到</button>', 'clicked'],
    ['<button disabled>今日已签到</button>', 'done'],
    ['<button disabled>签到暂未开启</button>', 'disabled'],
    ['<p role="alert">签到未完成，请刷新页面后重试。</p>', 'failed'],
    ['<p role="alert">签到成功，余额刷新失败，请刷新页面。</p>', 'done'],
  ]) {
    await render(casa, '<div class="card"><h2>每日签到</h2><p>今日奖励：$5</p>' + content + '</div><button>立即兑换</button>');
    await check(casa, result);
  }
});

test('限制 HTTPS 同源、同路径、同查询参数和同路由片段', async () => {
  await render(other, '<button>签到</button>');
  for (const url of ['bad url', star, other + 'history', other + '?other=1', other + '#/account', other.replace('https:', 'http:')]) {
    await check(url, 'wait');
  }
  await render(star, '<button>签到领 5</button>');
  await check(star, 'wait');
  await render(casa, '<div class="card"><h2>兑换码</h2><button>立即签到</button></div>');
  await check(casa, 'wait');
});

test('登录与人机验证优先交回本人操作', async () => {
  await render('https://apikey.casa/login?redirect=/redeem', '<button>立即签到</button>');
  await check(casa, 'login');
  await render(other + '#/login?redirect=/checkin', '<button>签到</button>');
  await check(other, 'login');
  await render(other, '<input type="password"><button>立即签到</button>');
  await check(other, 'login');
  await render(other, '<h2>请完成人机验证</h2><button>立即签到</button>');
  await check(other, 'verify');
});

test('不把隐藏旧提示、累计签到或奖励说明算成当日成功', async () => {
  await render(other, '<div style="opacity:0">签到成功</div><div aria-hidden="true">签到未完成</div>' +
    '<p>累计签到 9 天</p><p>签到成功后获得 3 积分</p><button>签到</button>');
  await check(other, 'ready', false);
  await render(star, '<div class="card"><p>每日签到</p><button>签到领额度</button></div>' +
    '<div class="card"><p>今日已签到</p></div>');
  await check(star, 'wait');
  await render(other, '<table><tr><td>昨天</td><td>签到成功</td></tr></table><button>立即签到</button>');
  await check(other, 'ready', false);
});

const omni = 'https://sub.omniai.cc/custom/daily-checkin';
const openMinds = 'https://openminds.one/custom/claim';
async function renderPanel(route, innerPath, html) {
  await render(route, '<iframe class="custom-embed-frame" src="' + innerPath + '"></iframe>');
  const url = new URL(innerPath, route).href;
  const frame = page.frames().find(f => f.url() === url) || await page.waitForEvent('framenavigated', {
    predicate: f => f.url() === url, timeout: 2500
  });
  await frame.waitForLoadState();
  await frame.evaluate(markup => {
    document.body.innerHTML = markup;
    document.onclick = e => { e.preventDefault(); parent.clicked.push(e.target.id); };
  }, html);
  return frame;
}

test('OmniAI 从同源签到面板确认当天状态，只操作领取按钮', async () => {
  const html = '<span>本月已领取</span><b>已签到</b><button>昨天</button>' +
    '<div id="rewardLabel">今日可领取</div><button id="claim">立即签到 · 领取 $388</button>' +
    '<div id="message" class="success"></div><a id="login" hidden>前往登录</a>';
  const frame = await renderPanel(omni, '/checkin/', html);
  await check(omni, 'ready', false);
  await check(omni, 'clicked');
  assert.deepEqual(await page.evaluate(() => window.clicked), ['claim']);
  await frame.evaluate(() => {
    document.querySelector('#claim').disabled = true;
    document.querySelector('#message').textContent = '正在领取…';
  });
  await check(omni, 'wait');
  await frame.evaluate(() => { document.querySelector('#claim').textContent = '今日已领取，明天再来'; });
  await check(omni, 'done');
  await renderPanel(omni, '/other/', html);
  await check(omni, 'wait');
  await renderPanel(omni, 'https://example.test/checkin/', html);
  await check(omni, 'wait');
});

test('OpenMinds 余额满、已领、暂停、失败和可领有独立结果，避开邀请奖励', async () => {
  const frame = await renderPanel(openMinds, '/claim/', '<div id="avail">余额已满</div>' +
    '<button id="b1" disabled>用掉一些再来领</button><div id="m1"></div><button id="b2">领取邀请奖励</button>');
  await check(openMinds, 'full');
  for (const [state, action, disabled, message, result] of [
    ['今天已领 $50.00', '明天再来', true, '', 'done'],
    ['暂停中', '领取', true, '', 'disabled'],
    ['可领 $50.00', '领取', true, '领取中…', 'wait'],
    ['可领 $50.00', '领取', false, '<span class="bad">登录已过期，请重新登录</span>', 'login'],
    ['可领 $50.00', '领取', false, '<span class="bad">服务暂不可用</span>', 'failed'],
    ['可领 $50.00', '领取', false, '', 'clicked'],
    ['可领 $50.00', '领取', true, '已到账 $50.00，可以在「兑换记录」里看到', 'done']
  ]) {
    await frame.evaluate(([state, action, disabled, message]) => {
      document.querySelector('#avail').textContent = state;
      document.querySelector('#b1').textContent = action;
      document.querySelector('#b1').disabled = disabled;
      document.querySelector('#m1').innerHTML = message;
    }, [state, action, disabled, message]);
    await check(openMinds, result);
  }
  assert.deepEqual(await page.evaluate(() => window.clicked), ['b1']);
});

test('freegg 仅确认已进入个人仪表盘，AgentRouter 交由用户重登', async () => {
  const gg = 'https://freegg.app/dashboard/';
  await render('https://freegg.app/sign-in', '<button>登录</button>');
  await check(gg, 'login');
  await render(gg + 'overview', '<h1>用量概览</h1><button>立即签到</button>');
  await check(gg, 'wait');
  await page.evaluate(() => { document.body.innerHTML += '<div>剩余额度</div>'; });
  await check(gg, 'visited');
  await render('https://agentrouter.org/', '<button>登录</button><button>签到</button>');
  await check('https://agentrouter.org/login', 'wait');
});

test('通用按钮可用性与歧义检查', async () => {
  for (const html of [
    '<div hidden><button>签到</button></div>',
    '<div style="opacity:0"><button>签到</button></div>',
    '<button aria-disabled="true">每日签到</button>',
    '<button>签到</button><button>立即签到</button>',
    '<a role="button" href="/buy">签到</a>',
    '<form action="https://elsewhere.test/"><button>签到</button></form>',
    '<div role="dialog">其他操作</div><button>签到</button>',
  ]) {
    await render(other, html);
    await check(other, 'wait');
  }
  await render(other, '<p>签到成功后可获积分</p><button hidden>签到</button><button>立即签到</button>');
  await check(other, 'clicked');
});

test('自定义文字只按字面匹配，不触发登录或付款', async () => {
  await render(other, '<button>领每日积分</button><button>登录</button><button>充值购买</button><button>签到</button><button>提交</button>');
  for (const label of ['领每日', 'button', '登录', '充值购买', '提交', '");window.clicked.push("bad");//']) {
    await check(other, 'wait', true, label);
  }
  await check(other, 'clicked', true, '领每日积分');
});

const anyUrl = 'https://anyrouter.top/profile';
const perks = 'https://jarvisai.to/custom/perks';
test('JarvisAI 本人选择浮动奖励后按当天金额匹配，指定完整金额仍精确匹配', async () => {
  for (const amount of ['$300', '$320', '$1,200.25']) {
    await render(perks, '<button id="claim">签到领取 ' + amount + '</button><button>邀请奖励 $500</button>');
    await check(perks, 'ready', false, '签到领取');
    await check(perks, 'clicked', true, '签到领取');
    assert.deepEqual(await page.evaluate(() => clicked), ['claim']);
  }
  await render(perks, '<button>签到领取 $320</button>');
  await check(perks, 'wait', true, '签到领取 $300');
  await check(perks, 'clicked', true, '签到领取 $320');
  await render(perks, '<div role="status">签到成功，已领取 $320</div>');
  await check(perks, 'done', false, '签到领取');
});
test('JarvisAI 拒绝非指定路径、多个按钮、账单、无效金额和无关操作', async () => {
  for (const url of [other, perks + '/archive', 'https://jarvisai.to:8443/custom/perks', 'https://example.test/custom/perks']) {
    await render(url,'<button>签到领取 $300</button>');
    await check(url,'wait',true,'签到领取');
  }
  for (const html of ['<button>签到领取 $300</button><button>签到领取 $320</button>',
    '<div data-history><button>签到领取 $300</button></div>', '<button disabled>签到领取 $320</button>',
    '<button>签到领取 $0.00</button>', '<button>签到领取 $2,30</button>', '<button>签到领取 -$300</button>',
    '<button>充值后签到领取 $300</button>', '<button>签到领取 $300 并购买套餐</button>',
    '<a href="/pay"><button>签到领取 $300</button></a>']) {
    await render(perks, html);
    await check(perks,'wait',true,'签到领取');
  }
});
const anyCard = '<div data-slot="card"><div><button id="expand"><h3>每日签到</h3>每日签到可获得随机额度奖励</button>' +
  '<button id="today">立即签到</button></div><div>已签到</div><button>签到</button></div>';
const actionPhase = phase => page.evaluate(inspect + '(...' + JSON.stringify([anyUrl, '', true, null, phase]) + ')');
test('网页签到必须先留待确认记录，核准一次只点一次', async () => {
  await render(anyUrl, anyCard);
  assert.equal(await actionPhase('run'), 'web:reserve');
  assert.deepEqual(await page.evaluate(() => clicked), []);
  assert.equal(await actionPhase('click'), 'clicked');
  await actionPhase('click');
  await actionPhase('watch');
  await actionPhase('check');
  assert.deepEqual(await page.evaluate(() => clicked), ['today']);
});
test('网页等待本机保存期间，按钮被替换、验证弹出或页面跳转均取消点击', async () => {
  for (const change of ['replace', 'verify', 'navigate', 'disabled', 'dialog']) {
    await render(anyUrl, anyCard);
    assert.equal(await actionPhase('run'), 'web:reserve');
    await page.evaluate(op => {
      const action = document.querySelector('#today');
      if (op === 'replace') action.replaceWith(action.cloneNode(true));
      if (op === 'verify') document.body.insertAdjacentHTML('beforeend','<input autocomplete="one-time-code">');
      if (op === 'navigate') history.pushState(null, '', '/other');
      if (op === 'disabled') action.disabled = true;
      if (op === 'dialog') document.body.insertAdjacentHTML('beforeend','<div role="dialog">处理中</div>');
    }, change);
    await actionPhase('click');
    assert.deepEqual(await page.evaluate(() => clicked), [], change);
  }
});
test('网页等待本机保存期间跨过北京时间午夜时不执行旧点击', async () => {
  await render(anyUrl, anyCard);
  await page.clock.setFixedTime(new Date('2026-12-12T15:59:59Z'));
  assert.equal(await actionPhase('run'), 'web:reserve');
  await page.clock.setFixedTime(new Date('2026-12-12T16:00:01Z'));
  assert.equal(await actionPhase('click'), 'unconfirmed');
  assert.deepEqual(await page.evaluate(() => clicked), []);
});
test('AnyRouter 仅点击当天按钮，已签、历史、只核对与验证分别处理', async () => {
  await render(anyUrl, anyCard);
  await check(anyUrl, 'ready', false);
  await check(anyUrl, 'clicked');
  await check(anyUrl, 'ready', false);
  assert.deepEqual(await page.evaluate(() => window.clicked), ['today']);
  await page.evaluate(() => { const b=document.getElementById('today'); b.disabled=true; b.textContent='已签到'; });
  await check(anyUrl, 'done');
  await render(anyUrl, anyCard + '<input autocomplete="one-time-code">');
  await check(anyUrl, 'verify');
  await render(anyUrl, anyCard + anyCard);
  await check(anyUrl, 'wait');
  await render(anyUrl, anyCard.replace('立即签到','充值'));
  await check(anyUrl, 'wait');
  await render(anyUrl, anyCard + '<div role="dialog">确认</div>');
  await check(anyUrl, 'wait');
  await render(anyUrl.replace('profile','login'), anyCard);
  await check(anyUrl, 'login');
  await render(anyUrl, anyCard.replace('每日签到','Daily Check-in').replace('立即签到','Check in now'));
  await check(anyUrl, 'clicked');
  await render(anyUrl, anyCard.replace('每日签到','Daily Check-in').replace('立即签到','Checked in'));
  await check(anyUrl, 'done');
});
