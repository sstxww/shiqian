(function inspectCheckin(targetUrl, customLabel, allowClick, dailyApi, phase) {
  // Consume the one-shot reservation even if a new prompt or navigation blocks this click.
  const webKey = Symbol.for('cn.shijian.shiqian.button');
  const reserved = phase === 'click' && document[webKey];
  if (phase === 'click') delete document[webKey];
  let target;
  try {
    target = new URL(targetUrl);
  } catch (_) {
    return 'wait';
  }
  if (target.protocol !== 'https:' || target.origin !== location.origin ||
      target.username || target.password || !document.body) return 'wait';

  function visible(node) {
    if (!node.getClientRects().length || node.closest('[hidden], [aria-hidden="true"]')) return false;
    for (let el = node; el; el = el.parentElement) {
      const css = getComputedStyle(el);
      if (css.display === 'none' || css.visibility !== 'visible' || css.opacity === '0') return false;
    }
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  }

  const text = el => el ? (el.innerText || '').trim() : '';
  const shown = selector => Array.from(document.querySelectorAll(selector)).filter(visible);
  const challenge = 'iframe[src*="challenges.cloudflare.com"], iframe[title*="captcha" i], input[autocomplete="one-time-code"]';
  const prompt = /^(?:请(?:先)?(?:完成|进行)?(?:人机验证|安全验证|滑动验证)|人机验证|请拖动滑块|请输入验证码|verify (?:that )?you are human|checking your browser)/im;
  if (shown(challenge).length || prompt.test(document.body.innerText) || /^just a moment\b/i.test(document.title)) return 'verify';
  const loginPath = /\/(?:login|log-in|signin|sign-in|wp-login\.php)\/?$/i;
  if (loginPath.test(location.pathname) || loginPath.test(location.hash.split('?')[0]) ||
      shown('input[type="password"]').length ||
      /^(?:请先登录|登录后(?:才能|方可)?签到|登录已失效|请重新登录|please (?:log|sign) in to check in)/im.test(document.body.innerText)) return 'login';

  const path = url => url.pathname.replace(/\/$/, '');
  if (['agentrouter.org', 'ps.air-outer.com'].includes(target.hostname)) return 'wait';
  if (target.hostname === 'freegg.app' && path(target) === '/dashboard') {
    if (!['/dashboard', '/dashboard/overview'].includes(path(location))) return 'wait';
    const headings = text(document.body).split('\n').map(s => s.trim().toLowerCase());
    const markers = ['用量概览', '剩余额度', '近 24 小时消耗', '可用时长',
      'usage at a glance', 'credit remaining', 'last 24h usage', 'runway'];
    return markers.filter(s => headings.includes(s)).length >= 2 ? 'visited' : 'wait';
  }
  if (path(location) !== path(target) || location.search !== target.search || location.hash !== target.hash) return 'wait';
  function direct(panel) {
    if (typeof dailyApi !== 'function' || customLabel || !['run', 'check', 'issue'].includes(phase)) return null;
    if (shown('dialog[open], [aria-modal="true"], [role="dialog"]').length) return 'wait';
    try {
      return dailyApi(target, panel, phase);
    } catch (_) {
      return phase === 'run' ? null : 'api:unconfirmed';
    }
  }
  function enabled(el) {
    return el && visible(el) && !el.matches(':disabled') && !el.closest('[aria-disabled="true"], [inert]') &&
      getComputedStyle(el).pointerEvents !== 'none';
  }
  function activate(button) {
    if (!enabled(button)) return 'wait';
    const dialogs = 'dialog[open], [aria-modal="true"], [role="dialog"]';
    if (shown(dialogs).some(el => !el.contains(button))) return 'wait';
    if (allowClick !== true || !['run', 'click'].includes(phase)) return 'ready';
    const label = button.tagName === 'INPUT' ? button.value : text(button);
    const shift = target.href === 'https://ai.chatflowsai.com/custom/daily-checkin' ? -4 : 8;
    const period = Math.floor((Date.now() + shift * 3600000) / 86400000);
    if (phase === 'run') {
      document[webKey] = { button, label, period, url: location.href };
      return 'web:reserve';
    }
    if (!reserved || reserved.button !== button || reserved.label !== label ||
        reserved.url !== location.href || reserved.period !== period) return 'unconfirmed';
    button.click();
    return 'clicked';
  }

  // The profile header reflects stats.checked_in_today. The calendar also
  // contains "Checked in" for past dates, so only inspect the header action.
  if (target.origin === 'https://anyrouter.top' && path(target) === '/profile') {
    const titles = shown('h3').filter(el => /^(每日签到|Daily Check-in)$/i.test(text(el)));
    if (titles.length !== 1) return 'wait';
    const toggle = titles[0].closest('button');
    if (!toggle || !toggle.closest('[data-slot="card"]')) return 'wait';
    const actions = Array.from(toggle.parentElement.children).filter(el =>
      el !== toggle && el.matches('button') && visible(el));
    if (actions.length !== 1) return 'wait';
    const action = actions[0];
    const label = text(action);
    if (/^(已签到|Checked in)$/i.test(label)) return 'done';
    if (!/^(立即签到|Check in now)$/i.test(label)) return 'wait';
    if (customLabel && !/^(?:每日签到|签到|立即签到|Daily Check-in|Check in now)$/i.test(customLabel.trim())) return 'wait';
    return activate(action);
  }

  // The custom menu routes render a daily reward panel inside a same-origin frame.
  function dailyPanel(expectedPath, buttonId) {
    if (document.querySelector(buttonId)) return document;
    const frames = shown('iframe.custom-embed-frame');
    if (frames.length !== 1) return null;
    const panel = frames[0].contentDocument;
    if (!panel || !panel.body || panel.location.origin !== target.origin ||
        path(panel.location) !== expectedPath) return null;
    return panel;
  }
  const omni = target.hostname === 'sub.omniai.cc' && ['/custom/daily-checkin', '/checkin'].includes(path(target));
  const openMinds = target.hostname === 'openminds.one' && ['/custom/claim', '/claim'].includes(path(target));
  const flow = target.origin === 'https://ai.chatflowsai.com' && ['/custom/daily-checkin', '/checkin'].includes(path(target));
  if (omni || openMinds || flow) {
    const panel = flow ? dailyPanel('/checkin', '#statusBadge') :
      omni ? dailyPanel('/checkin', '#claim') : dailyPanel('/claim', '#b1');
    if (!panel) return 'wait';
    if (Array.from(panel.querySelectorAll(challenge)).some(visible) || prompt.test(text(panel.body))) return 'verify';
    const read = selector => {
      const el = panel.querySelector(selector);
      return el && visible(el) ? text(el) : '';
    };
    if (panel !== document && Array.from(panel.querySelectorAll('[role="dialog"],dialog[open],[aria-modal="true"]')).some(visible)) return 'wait';
    if (Array.from(panel.querySelectorAll('input[type="password"]')).some(visible) ||
        /登录已过期|请重新登录|请先登录|session has expired/i.test(text(panel.body))) return 'login';
    if (flow && /未登录|请登录|登录失效|登录过期|unauthorized/i.test(read('#msg'))) return 'login';
    const result = direct(panel);
    if (result) return result;
    if (flow) {
      const badge = read('#statusBadge');
      const msg = read('#msg');
      const current = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
      if (/请求频繁|稍后再试|too many requests/i.test(msg)) return 'limited';
      if (read('#msg.err')) return 'failed';
      if (read('#period') !== current) return 'wait';
      if (badge === '本轮已签到' || /^签到成功，已领取\s*\+[\d.,]+\s*额度$/.test(read('#msg.ok'))) return 'done';
      if (badge !== '可签到' || /签到中/.test(msg)) return 'wait';
      const label = read('button#btn');
      if (!/^签到领取\s*\d+(?:\.\d+)?\s*额度$/.test(label) || (customLabel && label !== customLabel.trim())) return 'wait';
      return activate(panel.querySelector('button#btn'));
    }
    if (omni) {
      const msg = read('#message');
      const current = read('#claim');
      if (/登录已过期|请重新登录|session has expired/i.test(msg) || read('#login')) return 'login';
      if (/^(今日已领取[，,]明天再来|Claimed today\. See you tomorrow)/i.test(current) ||
          /^(签到成功，已到账|今日已签到|Check-in successful!|Already claimed today)/i.test(msg)) return 'done';
      if (/^(签到暂时关闭|Check-in is paused)/i.test(current)) return 'disabled';
      if (read('#message.error')) return 'failed';
      if (!/^(今日可领取|Available today)$/i.test(read('#rewardLabel')) ||
          !/^(立即签到\s*·\s*领取|Check in\s*·\s*Claim)\s*\$[\d.,]+$/i.test(current)) return 'wait';
      return activate(panel.querySelector('button#claim'));
    }
    const available = read('#avail');
    const daily = read('#b1');
    const msg = read('#m1');
    if (/登录已过期|重新登录|请先登录/.test(msg)) return 'login';
    if (/^已到账\s*\$[\d.,]+/.test(msg) || (/^今天已领\s*\$[\d.,]+/.test(available) && daily === '明天再来')) return 'done';
    if (read('#m1 .bad')) return 'failed';
    if (available === '余额已满' && daily === '用掉一些再来领') return 'full';
    if (available === '暂停中') return 'disabled';
    if (!/^可领\s*\$[\d.,]+$/.test(available) || daily !== '领取') return 'wait';
    return activate(panel.querySelector('button#b1'));
  }
  const star = target.hostname === 'xingchiapi.com' && path(target) === '/dashboard';
  const casa = target.hostname === 'apikey.casa' && path(target) === '/redeem';
  let scope = document.body;
  if (star || casa) {
    const result = direct(document);
    if (result) return result;
    const cards = shown('.card').filter(card =>
      Array.from(card.querySelectorAll('p, h2')).some(el => /^(每日签到|Daily Check-in)$/.test(text(el)) && visible(el))
    );
    if (cards.length !== 1) return 'wait';
    scope = cards[0];
  }

  // Check the status text's own visibility. A previous result can linger in a hidden toast.
  const messageSelector = '[role="status"], [role="alert"], [aria-live="polite"], .toast, .el-message, .ant-message';
  const messages = scope === document.body ? [] : shown(messageSelector);
  const done = /^(?:今日已签到|今天已签到|今天已经签到过了|今日已签|claimed today|you have already checked in today|checked in today)(?:$|[，。！!,.])/i;
  const success = /^(?:签到成功|checked in — [\d.,]+ quota added)(?:$|[，。！!,.])/i;
  const disabled = /^(?:签到暂未开启|签到未开启|已关闭签到|每日签到未开启|check-in disabled)(?:$|[，。！!,.])/i;
  const failed = /^(?:签到未完成|签到失败|加载签到或并发权益失败|check-in failed)(?:$|[，。！!,.])/i;
  let status;
  for (const root of [scope, ...messages]) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const line = node.data.trim();
      if (!line || node.parentElement.closest('tr, [role="row"], [data-history]')) continue;
      if (done.test(line) && visible(node.parentElement)) return 'done';
      if (success.test(line) && (star || casa || node.parentElement.closest(messageSelector)) &&
          visible(node.parentElement)) return 'done';
      if (disabled.test(line) && visible(node.parentElement)) status = 'disabled';
      if (failed.test(line) && visible(node.parentElement)) status = 'failed';
    }
  }
  if (status) return status;

  const custom = typeof customLabel === 'string' ? customLabel.trim() : '';
  const variableReward = target.origin === 'https://jarvisai.to' && path(target) === '/custom/perks' &&
    !target.search && !target.hash && custom === '签到领取';
  const otherAction = /登录|登陆|注册|退出|授权|充值|购买|支付|兑换|订阅|转账|提现|抽奖|删除|注销|清空|重置|下单|付款|log[ -]?(in|out)|sign[ -]?(in|out|up)|buy|order|pay|charge|top[ -]?up|redeem|subscribe|delete|remove|withdraw/i;
  function matches(label) {
    if (!label || otherAction.test(label)) return false;
    if (variableReward && label !== custom) {
      const reward = label.match(/^签到领取\s*\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)$/);
      const amount = reward && Number(reward[1].replace(/,/g, ''));
      return Number.isFinite(amount) && amount > 0;
    }
    if (custom) return label === custom && !/^(?:确认|确定|提交|继续|下一步|同意|confirm|submit|next|continue)$/i.test(label);
    if (star) return /^(?:签到领\s*|Check in for )\$?\d+(?:,\d{3})*(?:\.\d+)?$/i.test(label);
    if (casa) return label === '立即签到';
    return /^(?:(?:每日|今天|今日|立即|点击|一键|我要|免费)?签到|(?:daily )?check[ -]?in(?: now| today)?)$/i.test(label);
  }

  const controls = scope.querySelectorAll('button, input[type="button"], input[type="submit"], [role="button"]:not(input), a[href="#"]');
  const candidates = Array.from(controls).filter(el => {
    if (!enabled(el)) return false;
    if (variableReward && el.closest('tr, [role="row"], [data-history]')) return false;
    const link = el.closest('a[href]');
    if (link && link.getAttribute('href') !== '#') return false;
    if (el.form && el.type === 'submit') {
      const action = el.hasAttribute('formaction') ? el.formAction : el.form.action;
      if (!action.startsWith(target.origin + '/')) return false;
    }
    return matches(el.tagName === 'INPUT' ? el.value.trim() : text(el));
  });
  if (candidates.length !== 1) return 'wait';
  return activate(candidates[0]);
})
