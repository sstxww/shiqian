(function inspectBalance(targetUrl, fresh) {
  'use strict';
  // Returns a small numeric snapshot or a status string. This path never clicks or claims.
  const routes = {
    'https://anyrouter.top/profile': 'any',
    'https://xingchiapi.com/dashboard': 'star',
    'https://apikey.casa/redeem': 'casa',
    'https://sub.omniai.cc/custom/daily-checkin': 'omni',
    'https://ai.chatflowsai.com/custom/daily-checkin': 'flow',
    'https://openminds.one/custom/claim': 'minds',
    'https://freegg.app/dashboard/': 'free',
    'https://agentrouter.org/console/topup': 'agent',
    'https://ps.air-outer.com/console/topup': 'agent'
  };
  const kind = routes[targetUrl];
  if (!kind || !document.body) return 'wait';
  const target = new URL(targetUrl);
  if (target.origin !== location.origin || location.username || location.password) return 'login';
  function visible(el) {
    return el && el.getClientRects().length && !el.closest('[hidden],[aria-hidden="true"]') &&
      el.ownerDocument.defaultView.getComputedStyle(el).visibility === 'visible';
  }
  function gate(doc) {
    const has = s => Array.from(doc.querySelectorAll(s)).some(visible);
    const text = doc.body.innerText;
    if (has('input[autocomplete="one-time-code"], iframe[title*="captcha" i], iframe[src*="challenges.cloudflare.com"]') ||
        /^just a moment/i.test(doc.title) || /^(?:请完成人机验证|请完成安全验证|请输入验证码|verify you are human)/im.test(text)) return 'verify';
    if (has('input[type="password"]') || /\/(?:login|signin|sign-in)\/?$/.test(doc.location.pathname) ||
        (kind === 'agent' && /(?:使用\s*邮箱或用户名\s*登录|请输入您的用户名或邮箱地址|sign in with (?:email|username))/i.test(text)) ||
        /^(?:请先登录|登录已过期|请重新登录|session has expired)/im.test(text)) return 'login';
    return '';
  }
  const blocked = gate(document);
  if (blocked) return blocked;
  const path = value => value.pathname.replace(/\/$/, '');
  if (path(location) !== path(target) && !(kind === 'free' && path(location) === '/dashboard/overview') &&
      !(kind === 'agent' && path(location) === '/console')) return 'wait';
  function number(x) {
    if (typeof x === 'string' && /^-?\d+(?:\.\d+)?$/.test(x.trim())) x = Number(x);
    return typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e12 ? x : null;
  }
  function amount(value, unit = '$') {
    const total = number(value);
    return total === null ? null : { total, unit };
  }
  function displayed(value) {
    const match = value.trim().match(/^([$¥￥]?)\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(USD|额度|credits?)?$/i);
    if (!match) return null;
    return amount(match[2].replace(/,/g, ''), match[1] || (/^USD$/i.test(match[3]) ? '$' : '额度'));
  }
  function freeggAmount(value) {
    // The dashboard uses Intl currency formatting or a compact token count.
    const text = value.trim().replace(/^(-?)US\$/i, '$1$$').replace(/^(-?)CN¥/i, '$1¥')
      .replace(/^-\s*([$¥￥])\s*/, '$1-');
    const tokens = text.match(/^(-?\d+(?:\.\d+)?)k$/i);
    return tokens ? amount(Number(tokens[1]) * 1000, '额度') : displayed(text);
  }
  function freeggHeader(row, label) {
    // The health badge shares the title row. Only the next row is the balance.
    if (row.firstElementChild !== label || row.childElementCount !== 2) return false;
    const status = row.lastElementChild.innerText.trim();
    return /^(正常|余额偏低|餘額偏低|余额已耗尽|餘額已耗盡|healthy|low balance|balance depleted)$/i.test(status);
  }
  function readable(el) {
    const loading = '[aria-busy="true"],.skeleton,.animate-pulse';
    if (!visible(el) || el.closest(loading) || el.querySelector(loading)) return false;
    const transparent = node => node.ownerDocument.defaultView.getComputedStyle(node).opacity === '0';
    for (let parent = el; parent; parent = parent.parentElement) {
      if (transparent(parent)) return false;
    }
    // innerText includes transparent numbers. Ignore decorative icons without digits.
    for (const child of el.querySelectorAll('*')) {
      if (/\d/.test(child.textContent) && (child.getAttribute('aria-hidden') === 'true' || transparent(child))) return false;
    }
    return true;
  }
  // Require the amount immediately associated with a visible balance label. Do not
  // treat a cost, today's reward, or a number in the transaction table as credit.
  function cardBalance() {
    const labels = kind === 'free' ? /^(剩余额度|剩餘額度|credit remaining)$/i :
      /^(当前余额|账户余额|余额|剩余额度|current balance|account balance|remaining quota|available balance|balance)$/i;
    const matches = [];
    for (const el of document.querySelectorAll('span,div,p,dt,h2,h3,h4,h5,small,strong')) {
      if (el.childElementCount > 3 || !labels.test(el.innerText.trim()) || !readable(el) ||
          el.closest('tr,[role="row"]')) continue;
      for (const box of [el, el.parentElement]) {
        if (!box || !(labels.test(box.innerText.trim()) || (kind === 'free' && freeggHeader(box, el)))) break;
        const next = box.nextElementSibling;
        if (!readable(next)) continue;
        const item = kind === 'free' ? freeggAmount(next.innerText) : displayed(next.innerText);
        if (item) { matches.push(item); break; }
      }
    }
    if (matches.length && matches.every(m => m.total === matches[0].total && m.unit === matches[0].unit)) return matches[0];
    return null;
  }
  function headerBalance() {
    const numbers = [];
    for (const el of document.querySelectorAll('header span,header button,header strong,[role="banner"] span')) {
      if (!/^\$\s*[\d,.-]+$/.test(el.innerText.trim()) || !readable(el)) continue;
      const d = displayed(el.innerText);
      if (d) numbers.push(d);
    }
    return numbers.length && numbers.every(d => d.total === numbers[0].total) ? numbers[0] : null;
  }

  if (kind === 'any' || kind === 'free' || kind === 'agent') return cardBalance() || 'wait';
  let panel = null;
  if (kind === 'flow' || kind === 'minds') {
    const frames = Array.from(document.querySelectorAll('iframe.custom-embed-frame')).filter(visible);
    if (frames.length === 1) panel = frames[0].contentDocument;
    if (!panel || !panel.body || panel.location.origin !== target.origin ||
        path(panel.location) !== (kind === 'flow' ? '/checkin' : '/claim')) return 'wait';
    const gateResult = gate(panel);
    if (gateResult) return gateResult;
  }
  function fallback() {
    if (fresh) return 'wait';
    if (kind === 'flow') {
      const value = panel.querySelector('#balance');
      if (readable(value) && visible(panel.querySelector('#statusBadge'))) return amount(value.innerText) || 'wait';
    }
    return headerBalance() || cardBalance() || 'wait';
  }
  const key = Symbol.for('cn.shijian.shiqian.balance');
  let task = document[key];
  if (!task || task.url !== location.href || task.panel !== panel || task.fresh !== fresh) {
    document[key] = task = { url: location.href, panel, fresh, value: 'wait' };
    (async () => {
      if (panel && typeof panel.defaultView.api === 'function') {
        const call = panel.defaultView.api;
        if (kind === 'minds') {
          const state = await call('GET', 'status');
          const result = amount(state.balance);
          const permanent = number(state.bonus_left);
          if (result && permanent !== null && permanent >= 0 && result.total >= 0) {
            result.permanent = Math.min(permanent, result.total);
          }
          return result;
        }
        const { res, data } = await call('/api/checkin/status');
        if (!res || !data || res.status !== 200 || data.code !== 0) throw { status: res && res.status !== 200 ? res.status : data && data.code };
        return amount(data.data.balance);
      }
      const scripts = Array.from(document.querySelectorAll('script[type="module"][src]')).filter(el => {
        const url = new URL(el.src);
        return url.origin === target.origin && !url.username && !url.password &&
          !url.search && !url.hash && /^\/assets\/index-[\w-]+\.js$/.test(url.pathname);
      });
      if (scripts.length !== 1) return null;
      const mod = await import(scripts[0].src);
      const clients = Object.values(mod).filter(c => c && typeof c.get === 'function' &&
        c.interceptors && c.defaults && c.defaults.baseURL === '/api/v1');
      if (clients.length !== 1 || location.href !== task.url) return null;
      return amount((await clients[0].get('/auth/me')).data.balance);
    })().then(snapshot => { task.value = snapshot || 'fallback'; }).catch(e => {
      const code = e && (e.status || (e.response && e.response.status));
      const note = String(e && e.message || '');
      task.value = code === 401 || /请先登录|重新登录|登录已过期|unauthorized/i.test(note) ? 'login' :
        code === 403 || /captcha|人机验证|安全验证/i.test(note) ? 'verify' : code === 429 ? 'limited' : 'fallback';
    });
  }
  return task.value === 'fallback' ? fallback() : task.value;
})
