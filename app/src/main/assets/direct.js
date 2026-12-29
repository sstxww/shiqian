(function dailyApi(target, panel, phase) {
  'use strict';
  // Only built-in daily tasks. Use the site's own client in its own document.
  // No cookies, account data, tokens or response bodies cross into the app.
  const routes = {
    'https://xingchiapi.com/dashboard': 'star',
    'https://apikey.casa/redeem': 'casa',
    'https://sub.omniai.cc/custom/daily-checkin': 'omni',
    'https://openminds.one/custom/claim': 'minds',
    'https://ai.chatflowsai.com/custom/daily-checkin': 'flow'
  };
  const kind = routes[target.href];
  if (!kind || phase === 'watch' || !panel || target.origin !== location.origin ||
      target.href !== location.href || panel.location.origin !== target.origin) return null;
  const frame = kind === 'omni' || kind === 'minds' || kind === 'flow';
  if (frame && (panel === document || panel.location.pathname.replace(/\/$/, '') !==
      (kind === 'minds' ? '/claim' : '/checkin'))) return null;

  const period = () => new Date(Date.now() + (kind === 'flow' ? -4 : 8) * 3600000).toISOString().slice(0, 10);

  async function clientForPage() {
    if (frame) {
      const call = panel.defaultView.api;
      if (typeof call !== 'function') return null;
      if (kind === 'flow') {
        async function daily(post) {
          const { res, data } = post ? await call('/api/checkin', { method: 'POST' }) : await call('/api/checkin/status');
          if (!res || !data || res.status !== 200 || data.code !== 0) {
            throw { status: res && res.status !== 200 ? res.status : data && data.code, message: data && data.message };
          }
          return data.data;
        }
        return { status: () => daily(false), claim: () => daily(true) };
      }
      return kind === 'omni' ?
        { status: () => call('/api/checkin/status'), claim: () => call('/api/checkin', 'POST') } :
        { status: () => call('GET', 'status'), claim: () => call('POST', 'daily') };
    }
    // Reuse the already loaded entry module. An unfamiliar bundle falls back to the page.
    const entries = Array.from(document.querySelectorAll('script[type="module"][src]')).filter(el => {
      const url = new URL(el.src);
      return url.origin === target.origin && !url.username && !url.password && !url.search &&
        !url.hash && /^\/assets\/index-[\w-]+\.js$/.test(url.pathname);
    });
    if (entries.length !== 1) return null;
    const mod = await import(entries[0].src);
    const clients = Object.values(mod).filter(c => c && typeof c.get === 'function' &&
      typeof c.post === 'function' && c.interceptors && c.defaults && c.defaults.baseURL === '/api/v1');
    if (clients.length !== 1) return null;
    const endpoint = kind === 'star' ? '/user/checkin' : '/redeem/checkin';
    return {
      status: async () => (await clients[0].get(endpoint)).data,
      claim: async () => (await clients[0].post(endpoint)).data
    };
  }

  function statusOf(s) {
    if (!s || typeof s !== 'object') return 'fallback';
    if (s.success === false || s.ok === false || s.error) return 'failed';
    if (s.requires_verification === true || s.captcha_required === true) return 'verify';
    if (kind === 'flow') {
      if (s.period_key !== period()) return 'fallback';
      if (s.enabled === false) return 'disabled';
      if (s.can_checkin === true) return 'ready';
      if (s.can_checkin === false && s.checked_in_at) return 'done';
      return 'fallback';
    }
    const claimed = kind === 'star' || kind === 'minds' ? s.claimed_today : s.checked_in;
    if (claimed === true) return 'done';
    if (s.enabled === false) return 'disabled';
    if (claimed !== false) return 'fallback';
    const amount = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
    if (kind === 'minds' && s.enabled === true && amount(s.available) && s.available < 0.01) return 'full';
    if (s.can_checkin === false || s.can_claim === false) return 'disabled';
    if (kind === 'casa') return !amount(s.reward) ? 'fallback' : s.reward > 0 ? 'ready' : 'disabled';
    if (s.enabled !== true) return 'fallback';
    if (kind === 'star') return amount(s.amount) && s.amount > 0 ? 'ready' : 'fallback';
    if (kind === 'omni') return s.can_checkin === true ? 'ready' : 'disabled';
    return amount(s.available) ? 'ready' : 'fallback';
  }

  function problem(error) {
    const code = error && (error.status || (error.response && error.response.status));
    const note = String(error && error.message || '');
    if (code === 429 || /too many requests|请求过于频繁|稍后再试/i.test(note)) return 'limited';
    if (code === 403 || /captcha|turnstile|人机验证|安全验证|验证码|challenge/i.test(note)) return 'verify';
    if (code === 401 || /未登录|重新登录|登录已过期|unauthori[sz]ed|session has expired/i.test(note)) return 'login';
    return null;
  }

  const key = Symbol.for('cn.shijian.shiqian.daily');
  let task = document[key];
  if (!task || task.panel !== panel || task.url !== location.href) {
    if (phase === 'issue') return 'api:unconfirmed';
    document[key] = task = { panel, url: location.href, state: 'pending', start: Date.now(), period: period() };
    clientForPage().then(async client => {
      if (task.state !== 'pending') return;
      task.client = client;
      const state = client ? statusOf(await client.status()) : 'fallback';
      if (task.state === 'pending') task.state = state;
    }).catch(error => {
      if (task.state === 'pending') task.state = problem(error) || 'fallback';
    });
  }
  if (task.period !== period()) return 'wait';
  if (task.state === 'pending' && Date.now() - task.start > 4500) task.state = 'fallback';
  if (task.state === 'fallback') return null;
  if (task.state === 'pending' || task.state === 'sending') return 'wait';
  if (task.state !== 'ready') return 'api:' + task.state;
  if (phase === 'check') return 'api:unconfirmed';
  // No asynchronous GET callback can submit a claim. The next foreground poll checks
  // the route and prompts again, after Android has saved the pending operation.
  if (phase !== 'issue') return 'api:reserve';
  task.state = 'sending';
  (async () => {
    try {
      const r = await task.client.claim();
      const receipt = kind === 'star' ? r && r.status : r;
      const valid = r && r.success !== false && r.ok !== false && !r.error;
      if (valid && ((frame && typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0 &&
          r.checked_in !== false && r.claimed_today !== false) || statusOf(receipt) === 'done')) {
        task.state = 'done';
        return;
      }
    } catch (error) {
      const state = problem(error);
      if (state) {
        task.state = state;
        return;
      }
    }
    // A timeout may still have credited the account. Only a read is safe here.
    try {
      task.state = statusOf(await task.client.status()) === 'done' ? 'done' : 'unconfirmed';
    } catch (error) {
      task.state = problem(error) || 'unconfirmed';
    }
  })();
  return 'wait';
})
