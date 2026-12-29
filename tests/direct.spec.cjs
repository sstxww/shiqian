const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const runtime = path.join(require('node:os').homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node');
const { chromium } = require(require.resolve('playwright', { paths: [__dirname, runtime] }));
const script = name => fs.readFileSync(path.join(__dirname, '../app/src/main/assets/' + name + '.js'), 'utf8');
const probe = '(function(url,label,allow,phase){return ' + script('checkin') + '(url,label,allow,' + script('direct') + ',phase);})';
const star = 'https://xingchiapi.com/dashboard', casa = 'https://apikey.casa/redeem';
const omni = 'https://sub.omniai.cc/custom/daily-checkin', minds = 'https://openminds.one/custom/claim';
let browser, page;
before(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ serviceWorkers: 'block' });
  await page.context().setOffline(true);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/assets/index-Local.js') {
      return route.fulfill({ contentType: 'text/javascript', body:
        'export const f={defaults:{baseURL:"/api/v1"},interceptors:{},' +
        'get:async path=>({data:await window.call("GET",path)}),' +
        'post:async path=>({data:await window.call("POST",path)})};' });
    }
    if (url.pathname === '/claim/' || url.pathname === '/checkin/') {
      const api = url.pathname === '/claim/' ? '(method,path)=>parent.call(method,path)' :
        '(path,method="GET")=>parent.call(method,path)';
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<body>每日额度<script>window.api=' + api + '</script>' });
    }
    const embed = url.href === omni ? '/checkin/' : url.href === minds ? '/claim/' : null;
    const html = embed ? '<iframe class="custom-embed-frame" src="' + embed + '"></iframe>' :
      '<script type="module" src="/assets/index-Local.js"></script>' +
      '<div class="card"><h2>每日签到</h2><button id="go">立即签到</button></div>';
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><body>' + html });
  });
});
after(async () => { await browser?.close(); });

async function load(url, responses) {
  await page.goto(url);
  await page.evaluate(results => {
    window.calls = [];
    window.clicks = 0;
    document.onclick = () => window.clicks++;
    window.call = async (method, path) => {
      window.calls.push([method, path]);
      const result = results.shift();
      if (result && result.hold) return await new Promise(resolve => { window.release = resolve; });
      if (result && result.error) throw result.error;
      return result;
    };
  }, responses);
}
const query = (phase = 'run', target = page.url(), label = '') =>
  page.evaluate(probe + '(...' + JSON.stringify([target, label, phase === 'run' || phase === 'click', phase]) + ')');
const events = () => page.evaluate(() => ({ calls: window.calls, clicks: window.clicks }));
async function expectState(expected, phase = 'run') {
  let state;
  for (let i = 0; i < 30; i++) {
    state = await query(phase);
    if (state !== 'wait') break;
    await page.waitForTimeout(15);
  }
  assert.equal(state, expected);
}
const starReady = { enabled: true, claimed_today: false, amount: 20 };
const casaReady = { checked_in: false, reward: 5 };
for (const [site, endpoint, first, receipt] of [
  [star, '/user/checkin', starReady, { status: { claimed_today: true }, amount: 20 }],
  [casa, '/redeem/checkin', casaReady, { checked_in: true }],
  [omni, '/api/checkin', { enabled: true, checked_in: false, can_checkin: true }, { amount: 100 }],
  [minds, 'daily', { enabled: true, claimed_today: false, available: 100 }, { amount: 100 }]
]) {
  test(new URL(site).hostname + ' 接口查询和提交分离，确认后不再点击或提交', async () => {
    await load(site, [first, receipt]);
    await expectState('api:reserve');
    const read = site === minds ? 'status' : site === omni ? endpoint + '/status' : endpoint;
    assert.deepEqual((await events()).calls, [['GET', read]]);
    assert.equal(await query('issue'), 'wait');
    await expectState('api:done', 'check');
    assert.equal(await query('issue'), 'api:done');
    assert.deepEqual(await events(), { calls: [['GET', read], ['POST', endpoint]], clicks: 0 });
  });
}
test('已签、余额已满和未开放只进行一次查询，不会领邀请奖励', async () => {
  for (const [site, status, result] of [
    [star, { claimed_today: true }, 'done'], [casa, { checked_in: false, reward: 0 }, 'disabled'],
    [minds, { enabled: true, claimed_today: false, available: 0 }, 'full'],
    [omni, { enabled: true, checked_in: false, can_checkin: false }, 'disabled']
  ]) {
    await load(site, [status]);
    await expectState('api:' + result);
    const log = await events();
    assert.equal(log.calls.length, 1);
    assert.equal(log.calls[0][0], 'GET');
    assert.equal(log.clicks, 0);
  }
});
test('未提交时接口格式改变可退回网页，用户指定按钮时不走接口', async () => {
  await load(casa, [{}]);
  await expectState('web:reserve');
  assert.equal((await events()).clicks, 0);
  assert.equal(await query('click'), 'clicked');
  assert.equal((await events()).clicks, 1);
  await load(casa, [casaReady]);
  assert.equal(await query('run', casa, '立即签到'), 'web:reserve');
  assert.deepEqual(await events(), { calls: [], clicks: 0 });
  assert.equal(await query('click', casa, '立即签到'), 'clicked');
  assert.deepEqual(await events(), { calls: [], clicks: 1 });
});
test('延迟状态返回、登录页、验证码或导航改变不能触发后台提交', async () => {
  await load(star, [{ hold: true }]);
  assert.equal(await query(), 'wait');
  await page.waitForFunction(() => !!window.release);
  await page.evaluate(data => window.release(data), starReady);
  assert.equal(await query('watch'), 'wait');
  await expectState('api:reserve');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<input autocomplete="one-time-code">'));
  assert.equal(await query('issue'), 'verify');
  await page.evaluate(() => history.replaceState(null, '', '/login'));
  await page.evaluate(() => document.querySelector('input').remove());
  assert.equal(await query('issue', star), 'login');
  await page.evaluate(() => history.replaceState(null, '', '/other'));
  assert.equal(await query('issue', star), 'wait');
  assert.deepEqual((await events()).calls, [['GET', '/user/checkin']]);
});
test('接口限流、未登录与验证都停止，不回退到网页提交', async () => {
  for (const [status, wanted] of [[429, 'limited'], [401, 'login'], [403, 'verify']]) {
    await load(casa, [{ error: { status } }]);
    await expectState('api:' + wanted);
    assert.deepEqual(await events(), { calls: [['GET', '/redeem/checkin']], clicks: 0 });
  }
});
test('接口等待本机回执时跨过北京时间零点，不把昨天的确认用于今天', async () => {
  await load(casa, [casaReady, {checked_in:true}]);
  await page.clock.setFixedTime(new Date('2026-12-12T15:59:59Z'));
  await expectState('api:reserve');
  await page.clock.setFixedTime(new Date('2026-12-12T16:00:01Z'));
  await query('issue');
  assert.deepEqual(await events(), {calls:[['GET','/redeem/checkin']],clicks:0});
});
test('提交断网后只读核对，结果不明不再走网页，重开仍只查询', async () => {
  for (const credited of [true, false]) {
    await load(casa, [casaReady, { error: { message: 'timeout' } }, { checked_in: credited, reward: 5 }]);
    await expectState('api:reserve');
    assert.equal(await query('issue'), 'wait');
    const wanted = credited ? 'api:done' : 'api:unconfirmed';
    await expectState(wanted, 'check');
    assert.equal(await query(), wanted);
    assert.deepEqual((await events()).calls.map(pair => pair[0]), ['GET', 'POST', 'GET']);
    assert.equal((await events()).clicks, 0);
  }
  await load(casa, [casaReady]);
  await expectState('api:unconfirmed', 'check');
  assert.deepEqual(await events(), { calls: [['GET', '/redeem/checkin']], clicks: 0 });
});
test('跨域、自定义端口和手动查看不会发起签到接口请求', async () => {
  for (const url of ['https://example.test/redeem', 'https://apikey.casa:8443/redeem', casa]) {
    await load(url, [casaReady]);
    await query('watch');
    if (url !== casa) await query('run', casa);
    assert.deepEqual(await events(), { calls: [], clicks: 0 });
  }
});

test('服务端拒绝时即使带有金额也不算成功，要求验证不发起提交', async () => {
  const ready = { enabled: true, can_checkin: true, checked_in: false };
  await load(omni, [ready, { amount: 200, success: false }, ready]);
  await expectState('api:reserve');
  assert.equal(await query('issue'), 'wait');
  await expectState('api:unconfirmed', 'check');
  assert.deepEqual((await events()).calls.map(call => call[0]), ['GET', 'POST', 'GET']);
  await load(casa, [{ ...casaReady, requires_verification: true }]);
  await expectState('api:verify');
  assert.deepEqual(await events(), { calls: [['GET', '/redeem/checkin']], clicks: 0 });
});
