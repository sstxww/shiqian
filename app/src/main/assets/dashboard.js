'use strict';

const $ = id => document.getElementById(id);
const agentPages = ['https://agentrouter.org/login', 'https://ps.air-outer.com/login'];
const flowPreset = { name: 'ChatflowsAI', url: 'https://ai.chatflowsai.com/custom/daily-checkin' };
const anyPreset = { name: 'AnyRouter', url: 'https://anyrouter.top/profile' };
const presets = [
  { name: '星驰公益', url: 'https://xingchiapi.com/dashboard' },
  { name: 'casa', url: 'https://apikey.casa/redeem' },
  { name: 'OmniAI', url: 'https://sub.omniai.cc/custom/daily-checkin' },
  { name: 'OpenMinds', url: 'https://openminds.one/custom/claim' },
  { name: 'freegg', url: 'https://freegg.app/dashboard/' },
  { name: 'AgentRouter', url: agentPages[0] },
  flowPreset, anyPreset
];
const siteIcons = {
  'xingchiapi.com': 'star', 'apikey.casa': 'fish', 'sub.omniai.cc': 'infinity',
  'openminds.one': 'planet', 'freegg.app': 'leaf', 'agentrouter.org': 'route', 'ps.air-outer.com': 'route',
  'ai.chatflowsai.com': 'flow', 'anyrouter.top': 'compass'
};
const labels = {
  done: '已签到', manual: '手动记录', login: '需登录', verify: '需验证', ready: '待签到',
  needsRelogin: '需重新登录', unchecked: '尚未检查',
  visited: '已访问 · 补贴待确认', relogin: '已确认重登', full: '余额已满',
  loggedIn: '已重登 · 奖励待确认', accountError: '重登暂停，请检查账号',
  loginUnknown: '重登结果待核对', limited: '请求受限，稍后查看',
  network: '页面加载失败', unknown: '未找到签到按钮', unconfirmed: '待确认',
  disabled: '签到未开放', failed: '签到失败'
};
const storeKey = 'shiqian.v1';
const weekdays = '日一二三四五六';
const pad = n => String(n).padStart(2, '0');
const chinaTime = () => new Date(Date.now() + 8 * 3600000);
const dayKey = (date = chinaTime()) => date.toISOString().slice(0, 10);
const origin = url => new URL(url).origin;
const flowEntry = site => site.url === flowPreset.url;
const periodKey = (site, time = chinaTime()) => dayKey(flowEntry(site) ?
  new Date(time.getTime() - 12 * 3600000) : time);
// A saved homepage, login page or console URL can represent the same site. Only
// fixed HTTPS origins are eligible. Never pass custom paths to the login client.
function agentPage(site) {
  if (!site) return '';
  const url = new URL(site.url);
  if (url.protocol !== 'https:' || url.username || url.password) return '';
  return agentPages.find(page => origin(page) === url.origin) || '';
}
const agentEntry = site => Boolean(agentPage(site));
const balanceSupported = site => agentEntry(site) || presets.some(p => p.url === site.url);
const balanceMode = mode => mode === 'balance' || mode === 'balanceView';
function canonicalLink(url) {
  if (url.href === anyPreset.url + '/') return anyPreset.url;
  if (url.origin === origin(flowPreset.url) && !url.search && !url.hash && !url.username && !url.password &&
      /^\/(?:(?:custom\/daily-checkin|checkin|dashboard)\/?)?(?:%E3%80%82|[.])?$/i.test(url.pathname)) return flowPreset.url;
  return url.href;
}
const needsRelogin = agentEntry;
const processed = result => ['done', 'manual', 'visited', 'relogin', 'loggedIn'].includes(result);
const requiresLogin = result => ['login', 'verify', 'needsRelogin', 'accountError', 'loginUnknown'].includes(result);
// Android 1.4.2 exposes masked, per-account state. iOS and older builds
// continue using the original single-account bridge.
const multiAgent = Boolean(window.Shiqian && window.Shiqian.agentAccounts);
const profileWindows = multiAgent && typeof window.Shiqian.isolatedAgentWeb === 'function';
const webSupported = profileWindows && window.Shiqian.isolatedAgentWeb();
const isolationHint = '当前 WebView 无法隔离账号，请更新 Android System WebView 后重试';
const webAccounts = site => profileWindows && window.Studio ? Studio.webProfiles(site) : [];
let bindings = [];
let bindingsReady = false;
let agent = 'off';
let boundPage = '';
function syncAccount() {
  try {
    if (multiAgent) {
      const list = JSON.parse(window.Shiqian.agentAccounts());
      if (!Array.isArray(list) || !list.every(b => b && b.id && agentPages.includes(b.page))) throw Error();
      bindings = list;
      bindingsReady = true;
      return;
    }
    agent = window.Shiqian.agentState();
    boundPage = agent === 'off' ? '' : window.Shiqian.agentPage();
  } catch (_) {
    if (multiAgent) {
      // Missing data cannot authorize a sign-in or prove that a binding was removed.
      bindingsReady = false;
      bindings = [];
      return;
    }
    agent = 'off';
    boundPage = '';
  }
}
syncAccount();
const allBindings = site => bindings.filter(b => b.page === agentPage(site));
const enrolled = site => multiAgent ? allBindings(site).length > 0 : Boolean(boundPage) && agentPage(site) === boundPage;
const profilesFor = site => multiAgent && window.Studio && agentEntry(site) ? Studio.boundProfiles(site) : [];
const profileDone = p => p.day === dayKey() && ['done','loggedIn','relogin'].includes(p.status);
const pendingProfile = p => p.enabled && !profileDone(p);
const agentLimited = () => bindings.some(b => b.limited || (b.day === dayKey() && b.status === 'limited'));
const runnable = p => pendingProfile(p) && !agentLimited() && p.state === 'ready' &&
  !(p.day === dayKey() && ['verify','accountError','limited','loginUnknown','needsRelogin'].includes(p.status));
const canRelogin = site => multiAgent ? profilesFor(site).some(runnable) : enrolled(site) && agent === 'ready' &&
  !(site.lastDay === dayKey() && ['verify', 'loginUnknown', 'accountError', 'limited', 'needsRelogin'].includes(site.last));
function receipt(result, via) {
  if (via === 'agent' && result === 'done') return '自动重登 · 已签到';
  if (via === 'api') return '接口 · ' + labels[result];
  if (via === 'web') return '网页 · ' + labels[result];
  return labels[result];
}
const newSite = spec => Object.assign({ label: '', joined: false, last: '', signed: '' }, spec);
function complete(site) {
  const today = site.signed === periodKey(site);
  if (today && site.outcome === 'manual') return true;
  const profiles = profilesFor(site).filter(p => p.enabled);
  return profiles.length ? profiles.every(profileDone) : today;
}
// Keep only the origin and original reset time when an entry is edited or removed.
// A submission can be saved before there is any history to recover it from.
function detachedUntil(site) {
  const until = data.pendingUntil && data.pendingUntil[origin(site.url)];
  return until > Date.now() ? until : 0;
}
const awaitingReceipt = site => site.submittedDay === periodKey(site) || detachedUntil(site) > 0;
function expiredRequest(id, site) {
  if (!job.periods) return false;
  const started = job.periods.get(id);
  return !started || started.key !== periodKey(site) || (started.until > 0 && Date.now() >= started.until);
}
function preserveReceipt(site, draft) {
  if (site.submittedDay !== periodKey(site)) return;
  const reset = flowEntry(site) ? '12:00' : '00:00';
  const until = Date.parse(site.submittedDay + 'T' + reset + ':00+08:00') + 86400000;
  draft.pendingUntil = { ...draft.pendingUntil, [origin(site.url)]:until };
}
let data = JSON.parse(localStorage.getItem(storeKey) || 'null') ||
  { sites: presets.map(newSite), history: [], auto: false, lastAuto: '' };
let job = null;
let nextRequest = 1;
let toastTimer;
let displayedDay;
let displayedPeriod;

// Version 1.0 only stored the date in history. Restore it for same-day retries.
for (const site of data.sites) {
  if (site.last && !site.lastDay) {
    const last = data.history.find(entry => entry.url === site.url && entry.result === site.last);
    site.lastDay = last ? last.day : '';
  }
  if (site.last === 'unconfirmed' && !site.submittedDay) site.submittedDay = site.lastDay;
}

// Reuse the user's existing entry, including links pasted with a final Chinese full stop.
// Apply once so a later removal stays removed. History keeps the actual calendar day.
if (!data.flowMigrated) {
  const existing = data.sites.find(s => origin(s.url) === origin(flowPreset.url));
  if (!existing) data.sites.push(newSite(flowPreset));
  else if (canonicalLink(new URL(existing.url)) === flowPreset.url) {
    const old = existing.url;
    existing.url = flowPreset.url;
    if (/^(?:签到|立即签到|每日签到|签到领取\s*\d+(?:\.\d+)?\s*额度)$/.test(existing.label)) existing.label = '';
    for (const entry of data.history.filter(h => h.url === old)) {
      entry.url = flowPreset.url;
      const stamp = new Date(entry.day + 'T' + (entry.time || '12:00') + ':00Z');
      if (Number.isFinite(stamp.getTime())) entry.period = periodKey(existing, stamp);
    }
    for (const key of ['signed', 'lastDay', 'submittedDay']) {
      const entry = data.history.find(h => h.url === existing.url && h.day === existing[key] &&
        (key === 'signed' ? processed(h.result) : key === 'submittedDay' ? h.result === 'unconfirmed' : h.result === existing.last));
      if (entry && entry.period) existing[key] = entry.period;
    }
  }
  data.flowMigrated = true;
  persist();
}

// Add the preset once. Keep manually configured sites and their history.
if (!data.anyMigrated) {
  const existing = data.sites.find(s => origin(s.url) === origin(anyPreset.url));
  if (!existing) data.sites.push(newSite(anyPreset));
  else if (existing.url === anyPreset.url + '/') {
    for (const entry of data.history) if (entry.url === existing.url) entry.url = anyPreset.url;
    existing.url = anyPreset.url;
  }
  data.anyMigrated = true;
  persist();
}

function statusFor(site) {
  if (complete(site)) return site.outcome;
  if (needsRelogin(site)) {
    const left = profilesFor(site).filter(pendingProfile);
    if (left.length) {
      if (left.some(runnable)) return 'unchecked';
      return profileStatus(left[0]);
    }
    if (enrolled(site) && agent === 'blocked') return 'accountError';
    if (site.last && site.lastDay === dayKey() && enrolled(site)) return site.last;
    return canRelogin(site) ? 'unchecked' : 'needsRelogin';
  }
  if (site.lastDay === periodKey(site) && requiresLogin(site.last)) return site.last;
  if (awaitingReceipt(site)) return 'unconfirmed';
  if (site.last && site.lastDay === periodKey(site)) return site.last;
  return site.joined ? 'unchecked' : 'login';
}

function profileName(p) {
  if (!multiAgent) return p.name;
  const binding = bindings.find(b => b.page === p.page && b.id === p.slot);
  return binding && p.name === '自动重登账号' ? binding.mask || p.name : p.name;
}

function profileStatus(p) {
  if (profileDone(p)) return p.status;
  if (p.state === 'blocked') return 'accountError';
  if (p.day === dayKey() && p.status) return p.status;
  if (agentLimited() && p.enabled) return 'limited';
  return p.state === 'used' ? 'loginUnknown' : 'unchecked';
}

function node(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}
function button(text, cls, handler) {
  const b = node('button', cls, text);
  b.type = 'button';
  b.onclick = handler;
  return b;
}
function icon(kind) {
  const canvas = node('canvas');
  canvas.dataset.icon = kind;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}
function persist(next = data) {
  if (next.pendingUntil) {
    for (const key of Object.keys(next.pendingUntil)) {
      if (next.pendingUntil[key] <= Date.now()) delete next.pendingUntil[key];
    }
    if (!Object.keys(next.pendingUntil).length) delete next.pendingUntil;
  }
  try {
    localStorage.setItem(storeKey, JSON.stringify(next));
    data = next;
    return true;
  } catch (_) {
    toast('本机存储空间不足，本次修改未保存');
    return false;
  }
}
function record(site, result, via = '', profile = null) {
  // Manual changes may be cancelled. Live receipts must stay in memory even on a write failure.
  let next = data;
  if (result === 'manual') {
    const draft = { ...site };
    next = { ...data, sites:data.sites.map(s => s === site ? draft : s), history:data.history.slice() };
    site = draft;
  }
  const now = chinaTime();
  const day = dayKey(now);
  const period = periodKey(site, now);
  if (['done', 'ready', 'visited', 'full'].includes(result)) site.joined = true;
  if (result === 'login') site.joined = false;
  site.last = result;
  site.via = via;
  site.lastDay = period;
  if (result === 'unconfirmed') {
    // The original origin already owns this pending state. Keep the history entry,
    // but do not let legacy migration extend it to the edited URL's next reset.
    if (detachedUntil(site)) site.last = '';
    else site.submittedDay = period;
  }
  // A manual mark can be undone. Availability and failed lookups cannot confirm a submission.
  if (processed(result) && result !== 'manual') {
    site.submittedDay = '';
    if (data.pendingUntil) delete data.pendingUntil[origin(site.url)];
  }
  if (processed(result)) {
    site.signed = period;
    site.outcome = result;
    site.outcomeVia = via;
  }
  const time = pad(now.getUTCHours()) + ':' + pad(now.getUTCMinutes());
  const previous = next.history.find(e => e.day === day && e.url === site.url && (e.period || e.day) === period);
  if (profile || !previous || previous.result !== result || (previous.via || '') !== via) {
    next.history.unshift({ day, time, name: profile ? site.name + ' · ' + profileName(profile) : site.name,
      profileId: profile ? profile.id : undefined, url: site.url, result, via, period });
    next.history.length = Math.min(500, next.history.length);
  }
  return persist(next);
}
function identity(site, secondary) {
  const host = new URL(site.url).hostname;
  const type = siteIcons[host] || '';
  const avatar = node('span', 'avatar ' + type);
  avatar.append(type ? icon(type) : Array.from(site.name)[0].toUpperCase());
  const copy = node('span', 'copy');
  copy.append(node('strong', '', site.name), node('small', '', secondary || host));
  return [avatar, copy];
}
function render() {
  const now = chinaTime();
  if ((displayedDay !== dayKey(now) || displayedPeriod !== periodKey(flowPreset, now)) &&
      $('body').querySelector('.result-title')) closeSheet();
  displayedDay = dayKey(now);
  displayedPeriod = periodKey(flowPreset, now);
  $('date').textContent = (now.getUTCMonth() + 1) + '月' + now.getUTCDate() + '日　周' + weekdays[now.getUTCDay()];
  const total = data.sites.length;
  const count = data.sites.filter(complete).length;
  const all = total > 0 && count === total;
  $('count').textContent = count;
  $('total').textContent = total;
  $('caption').textContent = all ? '今天全部处理完毕' : '今日进度';
  $('batch').querySelector('span').textContent = !total ? '添加站点' : all ? '查看今日记录' : '一键签到';
  $('batch').classList.toggle('complete', all);
  $('batch').hidden = Boolean(job);
  $('running').hidden = !job;
  $('auto').checked = data.auto;
  if (job) {
    const finished = job.total - job.active.size - job.queue.length;
    $('runningSite').textContent = (balanceMode(job.mode) ? '更新额度　' : '正在签到　') + finished + ' / ' + job.total;
  }
  $('results').hidden = Boolean(job) || all || !total || data.batchDay !== displayedDay;
  $('pendingCount').textContent = (total - count) + ' 个站点待处理';
  for (const id of ['history', 'add', 'auto', 'balances', 'aiCenter']) $(id).disabled = Boolean(job);
  $('balances').hidden = false;

  const list = $('rows');
  list.textContent = '';
  if (!total) list.append(node('p', 'empty', '添加常用站点后，就可以在这里签到'));
  data.sites.forEach(site => {
    const signed = complete(site);
    const open = () => multiAgent && agentEntry(site) && (enrolled(site) || webAccounts(site).length) ? Studio.accounts(site) : run([site], 'single');
    const row = node('div', 'item');
    const entry = button('', 'identity', open);
    const status = statusFor(site);
    const needsHelp = !signed && ['verify', 'failed', 'unconfirmed', 'unknown', 'disabled', 'network', 'full',
      'limited', 'accountError', 'loginUnknown'].includes(status);
    let detail = needsHelp ? labels[status] : signed && site.outcome === 'visited' ? '补贴到账待确认' : '';
    if (signed && site.outcome === 'loggedIn') detail = '奖励到账待确认';
    else if (signed && site.outcome === 'done') detail = ({ agent: '自动重登', api: '接口确认', web: '网页确认' })[site.outcomeVia] || '';
    if (agentEntry(site) && !needsHelp) detail = new URL(site.url).hostname;
    const assigned = profilesFor(site).filter(p => p.enabled);
    if (assigned.length) {
      const count = assigned.filter(profileDone).length;
      detail = assigned.length === 1 ? assigned[0].mask + ' · ' + labels[profileStatus(assigned[0])] :
        '已处理 ' + count + '/' + assigned.length + ' · 已签到 ' + assigned.filter(p => profileDone(p) && p.status === 'done').length;
    }
    if (flowEntry(site) && !needsHelp) detail = '北京时间 12:00 重置';
    entry.append(...identity(site, detail));
    const wallets = webAccounts(site);
    if (wallets.length && !data.hideBalances) {
      const ready = wallets.filter(p => p.webConfirmed && p.balance && !p.balanceIssue);
      const caption = node('span','quota-caption');
      caption.append(node('b','',ready.length ? '额度已读 ' + ready.length + '/' + wallets.length : '请逐个登录查额'));
      entry.querySelector('.copy').append(caption);
    } else if (site.balance && balanceSupported(site) && !data.hideBalances) {
      const caption = node('span', 'quota-caption');
      caption.append(node('b', '', money(site.balance)),
        node('span', '', (site.balanceIssue ? '上次 ' : '') + snapshotTime(site.balance)));
      entry.querySelector('.copy').append(caption);
      if (!detail && !job) entry.querySelector('small').hidden = true;
    }
    const available = site.joined || (site.balance && !site.balanceIssue);
    let state = needsRelogin(site) ? '去重登' : available ? '去签到' : '去登录';
    if (available && new URL(site.url).hostname === 'freegg.app') state = '去访问';
    if (available && new URL(site.url).hostname === 'openminds.one') state = '去领取';
    if (needsHelp) state = status === 'verify' ? '去验证' : '去查看';
    const autoAction = !signed && canRelogin(site) && !needsHelp;
    if (autoAction) state = '自动重登';
    if (signed) state = ({ visited: '已访问', relogin: '已重登', loggedIn: '已重登', manual: '手动记录' })[site.outcome] || '已签到';
    if (assigned.length && !signed && autoAction) state = '一键重登';
    if (assigned.length && signed && site.outcome !== 'manual') state =
      assigned.every(p => p.status === 'done') ? '已签到' : '已重登';
    const action = button(state, 'badge' + (signed ? ' signed' : needsHelp ? ' warn' : ''), open);
    if (autoAction) action.onclick = () => run([site], 'batch');
    const more = button('', 'more', () => manage(site));
    more.setAttribute('aria-label', '管理' + site.name);
    more.append(icon('more'));
    row.append(entry, action, more);
    if (agentEntry(site)) {
      row.classList.add('agent-item');
      const tools = node('div', 'agent-tools');
      const setup = button('自动重登设置', 'agent-setup', () => configureAgent(site));
      setup.prepend(icon('settings'));
      const quota = button(wallets.length ? '一键查额度' : '查本站额度', 'agent-quota',
        () => run([site], wallets.length ? 'balance' : 'balanceView'));
      quota.prepend(icon('wallet'));
      setup.disabled = quota.disabled = Boolean(job);
      const profiles = button('多账号', 'agent-profiles', () => Studio.accounts(site));
      profiles.disabled = Boolean(job);
      tools.append(profiles, setup, quota);
      if (multiAgent && enrolled(site)) {
        const on = assigned.filter(p => p.state !== 'blocked').length;
        tools.append(node('span', 'agent-state', on ? '已开启 ' + on + ' 个' : '已暂停'));
      }
      else if (enrolled(site)) tools.append(node('span', 'agent-state', agent === 'blocked' ? '已暂停' : '已开启'));
      row.append(tools);
    }
    if (job) {
      more.disabled = true;
      const active = Array.from(job.active).find(([, current]) => current === site);
      if (active) {
        entry.querySelector('small').textContent = awaitingReceipt(site) ? '等待站点确认' : '正在检查';
        action.className = 'badge active';
        action.textContent = '查看网页';
        entry.onclick = action.onclick = () => window.Shiqian.reveal(active[0]);
        if (balanceMode(job.mode)) {
          entry.querySelector('small').textContent = '正在读取余额';
          action.textContent = '刷新中';
          entry.disabled = action.disabled = true;
        } else if (agentEntry(site) && ['batch', 'auto'].includes(job.mode)) {
          const who = job.people.get(active[0]);
          entry.querySelector('small').textContent = who ? '重登中 · ' + who.mask : '正在自动重登';
          action.textContent = '登录中';
          entry.disabled = action.disabled = true;
        }
      } else {
        entry.disabled = action.disabled = true;
        if (job.queue.includes(site)) action.textContent = '等待中';
      }
    }
    list.append(row);
  });
  renderWeek(now);
  document.querySelectorAll('#rows canvas, #week canvas').forEach(paintIcon);
}

function renderWeek(now) {
  let days = 0;
  $('week').textContent = '';
  for (let i = 6; i >= 0; i--) {
    const date = new Date(now.getTime() - i * 86400000);
    const day = dayKey(date);
    const signed = data.history.some(e => e.day === day && processed(e.result));
    if (signed) days++;
    const dayButton = button('', i ? 'day' : 'day today', () => historySheet(day));
    dayButton.disabled = Boolean(job);
    dayButton.setAttribute('aria-label', day + ' 签到记录');
    const number = node('b', signed ? 'has-sign' : '');
    number.append(signed ? icon('tick') : date.getUTCDate());
    dayButton.append(node('span', '', i ? '周' + weekdays[date.getUTCDay()] : '今天'), number);
    $('week').append(dayButton);
  }
  $('weekSummary').textContent = '已打卡 ' + days + ' 天';
}

function sheet(title, ...items) {
  $('sheetTitle').textContent = title;
  const content = $('body');
  delete content.dataset.config;
  content.textContent = '';
  content.append(...items);
  document.body.classList.add('modal');
  $('shade').hidden = false;
  content.scrollTop = 0;
  content.querySelectorAll('canvas').forEach(paintIcon);
}
window.closeSheet = function () {
  if ($('shade').hidden) return false;
  $('shade').hidden = true;
  document.body.classList.remove('modal');
  $('body').textContent = '';
  return true;
};

function historySheet(date) {
  const rows = [];
  let previous;
  for (const entry of data.history) {
    if (date && entry.day !== date) continue;
    if (!date && previous !== entry.day) rows.push(node('h3', 'history-date', entry.day));
    previous = entry.day;
    const row = node('div', 'history-line');
    const success = processed(entry.result);
    row.append(node('small', '', entry.time), node('strong', '', entry.name),
      node('span', success ? 'good' : '', receipt(entry.result, entry.via)));
    rows.push(row);
  }
  if (!rows.length) rows.push(node('p', 'empty', '暂无签到记录'));
  sheet(date || '签到记录', ...rows);
}

function money(snapshot, total = snapshot.total) {
  const value = total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return snapshot.unit === '额度' ? value + ' 额度' : snapshot.unit + value;
}
function snapshotTime(snapshot) {
  const at = new Date(snapshot.at + 8 * 3600000);
  return (dayKey(at) === dayKey() ? '' : (at.getUTCMonth() + 1) + '/' + at.getUTCDate() + ' ') +
    pad(at.getUTCHours()) + ':' + pad(at.getUTCMinutes());
}
function validBalance(value) {
  return value && Number.isFinite(value.total) && Math.abs(value.total) < 1e12 &&
    ['$', '¥', '￥', '额度'].includes(value.unit);
}
function balanceError(status) {
  return ({login:'需网页登录', needsRelogin:'需网页登录', verify:'需本人验证', network:'连接失败', limited:'请求受限',
    isolation:'窗口不可用，请更新 WebView'})[status] || '未读到额度';
}
function saveBalance(site, value, status) {
  if (!balanceSupported(site) || webAccounts(site).length) return;
  if (validBalance(value)) {
    site.balance = { total: value.total, unit: value.unit, at: Date.now() };
    if (site.url === 'https://openminds.one/custom/claim' && Number.isFinite(value.permanent) &&
        value.permanent >= 0 && value.permanent <= value.total) site.balance.permanent = value.permanent;
    site.balanceIssue = '';
  } else if (status !== 'skip') {
    site.balanceIssue = balanceError(status);
    if (status === 'login') delete site.balance;
  }
}
function balanceEntry(action, site, detail, snapshot, inspect) {
  const entry = button('', 'balance-open', inspect);
  const [avatar, copy] = identity(site, detail);
  const title = node('span', 'balance-line');
  const value = data.hideBalances ? '••••' : snapshot ? money(snapshot) : '—';
  title.append(copy.firstChild, node('strong', 'balance-value', value));
  copy.prepend(title);
  const label = [action, detail];
  if (snapshot) label.push(data.hideBalances ? '金额已隐藏' : value);
  if (!data.hideBalances && snapshot && snapshot.permanent !== undefined) {
    const split = '每日 ' + money(snapshot, snapshot.total - snapshot.permanent) + ' · 永久 ' + money(snapshot, snapshot.permanent);
    copy.append(node('small', 'split-credit', split));
    label.push(split);
  }
  entry.append(avatar, copy);
  entry.setAttribute('aria-label', label.filter(Boolean).join('，'));
  return entry;
}
function balanceSheet(selected = '全部') {
  const sites = data.sites.filter(balanceSupported);
  const rows = [];
  const top = node('div', 'balance-info');
  top.append(node('span', '', '上次读取时间为北京时间'), button(data.hideBalances ? '显示金额' : '隐藏金额', 'icon-label', () => {
    const hideBalances = !data.hideBalances;
    if (!persist({ ...data, hideBalances })) {
      if (!hideBalances) return;
      data.hideBalances = true;
      toast('金额已隐藏，偏好未保存，重开后请重新检查');
    }
    render();
    balanceSheet(selected);
  }));
  const summary = node('div', 'help balance-summary');
  const retry = new Set();
  const entries = [];
  function addReading(item, row, group = null) {
    let status;
    if (group && !(webSupported && item.webConfirmed && item.webId)) status = '待处理';
    else if ([balanceError('network'), balanceError('unknown')].includes(item.balanceIssue)) {
      status = '可重试';
      retry.add(item);
    } else status = item.balanceIssue ? '待处理' : item.balance ? '已读' : '未查';
    entries.push({ status, row, group });
    rows.push(row);
  }
  rows.push(top, summary);
  for (const site of sites) {
    const wallets = webAccounts(site);
    if (wallets.length) {
      const group = node('div','balance-info agent-wallets');
      group.append(node('strong','',site.name+' · '+new URL(site.url).hostname),
        button('多账号','balance-setup',()=>Studio.accounts(site)));
      rows.push(group);
      for (const p of wallets) {
        const name = profileName(p);
        const snapshot = p.webConfirmed && p.balance;
        const row = node('div','balance-item profile-wallet');
        const inspect = () => run([site],p.webConfirmed?'balance':'balanceView',p,{fromBalances:true});
        const hint = !webSupported ? isolationHint : p.balanceIssue || (!p.webConfirmed ? '点此登录并核对账号' : '');
        const detail = [hint, snapshot ? (hint?'上次 ':'') + snapshotTime(snapshot) : ''].filter(Boolean).join(' · ');
        const entry = balanceEntry('打开账号额度 ' + name, {url:site.url,name}, detail, snapshot, inspect);
        const refresh = button('','balance-refresh',inspect);
        refresh.append(icon(p.webConfirmed?'refresh':'enter'));
        refresh.setAttribute('aria-label',(p.webConfirmed?'刷新账号额度 ':'登录核对 ')+name);
        row.append(entry,refresh);
        addReading(p, row, group);
      }
      continue;
    }
    const snapshot = site.balance;
    const issue = site.balanceIssue;
    const interactive = ['需网页登录', '需本人验证'].includes(issue);
    const row = node('div', 'balance-item');
    const last = snapshot ? (issue ? '上次 ' : '') + snapshotTime(snapshot) : '';
    const detail = [agentEntry(site) ? new URL(site.url).hostname : '', issue, last].filter(Boolean).join(' · ');
    const entry = balanceEntry('打开' + site.name + '额度页', site, detail || '尚未刷新', snapshot,
      () => run([site], 'balanceView'));
    const refresh = button('', 'balance-refresh', () => run([site], interactive ? 'balanceView' : 'balance'));
    refresh.append(icon(interactive ? 'enter' : 'refresh'));
    refresh.setAttribute('aria-label', (interactive ? '登录或验证' : '刷新额度') + site.name);
    row.append(entry, refresh);
    if (agentEntry(site)) {
      const settings = button('重登设置', 'balance-setup', () => configureAgent(site));
      settings.setAttribute('aria-label', '自动重登设置 ' + new URL(site.url).hostname);
      row.append(settings);
    }
    addReading(site, row);
  }
  if (!sites.some(agentEntry)) rows.push(button('添加 AgentRouter', 'option account', () => chooseAgent()));
  const hint = sites.some(s => webAccounts(s).length) ?
    'AgentRouter 每个账号使用独立窗口。首次点账号登录并核对，之后可一起刷新。' : sites.some(needsRelogin) ?
    'AgentRouter 查的是网页账号。首次请点站名登录，再点「刷新额度」。' : '点站名打开网页，点右侧图标单独刷新。';
  const help = node('p', 'help', hint);
  rows.push(help);
  summary.hidden = !entries.length;
  if (entries.length) {
    const actions = node('div', 'balance-dock');
    const retryButton = button('只重试失败 · ' + retry.size, 'mini',
      () => run(sites, 'balance', null, { balanceSelection: retry }));
    if (retry.size) actions.append(retryButton);
    actions.append(button('刷新全部额度', 'primary', () => run(sites, 'balance')));
    rows.push(actions);

    const counts = { '已读':0, '可重试':0, '待处理':0, '未查':0 };
    for (const item of entries) counts[item.status]++;
    const options = Object.entries(counts).filter(([,n]) => n);
    if (options.length === 1) summary.textContent = options[0].join(' ');
    else {
      summary.setAttribute('role', 'group');
      summary.setAttribute('aria-label', '按额度状态筛选');
      const filters = new Map();
      function select(status) {
        selected = filters.has(status) ? status : '全部';
        for (const [name, control] of filters) control.setAttribute('aria-pressed', String(name === selected));
        for (const {row, group, status} of entries) {
          row.hidden = selected !== '全部' && selected !== status;
          if (group) group.hidden = true;
        }
        for (const {row, group} of entries) if (group && !row.hidden) group.hidden = false;
        retryButton.hidden = selected !== '全部' && selected !== '可重试';
        help.textContent = selected === '全部' ? hint : selected === '可重试' ?
          '「只重试失败」会重新读取列表中的额度，不会签到。' :
          '点站名或账号查看详情。「刷新全部额度」也会刷新筛选之外的可用项目。';
      }
      for (const [label, n] of [['全部',entries.length], ...options]) {
        const control = button(label + ' ', 'balance-filter', () => select(label));
        control.append(node('b', '', String(n)));
        filters.set(label, control);
        summary.append(control);
      }
      select(selected);
    }
  }
  sheet('剩余额度', ...rows);
}

window.accountChanged = function (page = agentPages[0]) {
  syncAccount();
  if (window.Studio) Studio.syncVault(true);
  if (multiAgent) {
    const current = data.sites.find(s => agentPage(s) === page);
    render();
    if (current) Studio.accounts(current,true);
    return;
  }
  const site = data.sites.find(s => agentPage(s) === page);
  if (site && !complete(site)) {
    site.lastDay = site.last = '';
    persist();
  }
  closeSheet();
  render();
  toast(agent === 'off' ? '已关闭自动重登并删除登录信息' : agent === 'used' ? '已保存，明天生效' : '已开启自动重登，点一键签到即可使用');
};
function configureAgent(site) {
  if (multiAgent) return Studio.accounts(site,true);
  if (!window.Shiqian || !window.Shiqian.configureAgent) return toast('请在拾签安卓应用内设置');
  const page = agentPage(site);
  if (page && !job) window.Shiqian.configureAgent(page);
}
function forgetAgent(site) {
  if (multiAgent && agentEntry(site) && !bindingsReady) {
    toast('暂时无法读取账号，请在多账号页重新读取后再操作');
    return false;
  }
  if (!enrolled(site)) {
    if (profileWindows && agentEntry(site)) Studio.resetPage(site);
    return true;
  }
  if (!window.Shiqian.forgetAgent(agentPage(site))) {
    toast('删除自动重登信息失败，请重试');
    return false;
  }
  if (profileWindows) Studio.resetPage(site);
  syncAccount();
  if (multiAgent) Studio.syncVault();
  return true;
}
// Commit the edited list before clearing any per-origin account state. On a
// failed write the original site, its pending receipt and the form stay usable.
function saveSite(site, replacement) {
  const previous = data;
  const draft = { ...data, sites:data.sites.slice() };
  if (!site) draft.sites.push(replacement);
  else {
    const index = draft.sites.indexOf(site);
    if (index < 0) return false;
    if (!replacement || site.url !== replacement.url) preserveReceipt(site, draft);
    if (replacement) draft.sites[index] = replacement;
    else draft.sites.splice(index, 1);
  }
  if (!persist(draft)) return false;
  if (site && agentEntry(site) && agentPage(site) !== agentPage(replacement) && !forgetAgent(site)) {
    if (!persist(previous)) {
      closeSheet();
      render();
      toast('站点已更改，原地址的重登信息仍保留，请核对账号设置');
    }
    return false;
  }
  closeSheet();
  render();
  return true;
}
function manage(site) {
  const options = [
    node('p', '', site.url),
    button('打开站点', 'option', () => run([site], 'single')),
    button('编辑站点', 'option', () => edit(site))
  ];
  if (agentEntry(site)) {
    options.splice(1, 0, button('多账号管理', 'option account', () => Studio.accounts(site)),
      button('AI 连通测试', 'option', () => Studio.open(null, agentPage(site))),
      button(enrolled(site) ? '管理自动重登' : '开启自动重登', 'option account', () => configureAgent(site)),
      button('选择 AgentRouter 地址', 'option', () => chooseAgent(site)));
  } else if (site.url === anyPreset.url) {
    options.splice(1, 0, node('p', 'help', '首次请登录后点「检查并签到」。开启每日首开签到后，拾签会在个人资料页自动签到。需要验证时请在网页完成。'));
  } else if (!site.label && (flowEntry(site) || presets.slice(0, 4).some(p => p.url === site.url))) {
    options.splice(1, 0, node('p', 'help', '一键签到时优先使用站点接口，接口不可用时尝试网页。提交后只核对结果。'));
  }
  if (balanceSupported(site)) {
    options.push(button('刷新本站额度', 'option', () => run([site], 'balance')));
  }
  if (!complete(site)) {
    options.push(button('手动记录今日已签', 'option', () => {
      sheet('今天已在' + site.name + '签到？', node('p', '', '确认后将标注为手动记录，今天的一键签到会跳过此站。'),
        button('确认已签', 'primary', () => {
          if (!record(site, 'manual')) return;
          closeSheet();
          render();
        }));
    }));
  }
  if (complete(site) && ['manual', 'relogin'].includes(site.outcome)) {
    options.push(button('撤销今天的手动记录', 'option', () => {
      const previous = data;
      const cleared = { ...site, signed:'', last:'', outcome:'' };
      const sites = data.sites.map(s => s === site ? cleared : s);
      const history = data.history.filter(e => !((e.period || e.day) === periodKey(site) && e.url === site.url && e.result === site.outcome));
      if (!persist({ ...data, sites, history })) return;
      if (site.outcome === 'relogin' && !Studio.undoLogins(site, previous.history)) {
        if (persist(previous)) return;
        toast('记录已撤销，账号状态未保存，请核对账号设置');
      }
      closeSheet();
      render();
    }));
  }
  options.push(button('移除站点', 'option danger', () => {
    sheet('移除' + site.name + '？', node('p', '', (enrolled(site) ? '自动重登信息将一并删除。' : '') +
      '历史记录会保留。如需退出账号，请先在站点内退出。'),
      button('确认移除', 'primary danger', () => saveSite(site)));
  }));
  sheet(site.name, ...options);
}

function chooseAgent(site) {
  const choices = agentPages.map(page => {
    const host = new URL(page).hostname;
    const existing = data.sites.find(s => agentPage(s) === page);
    const description = existing ? existing === site ? '当前使用' : '已添加，点此管理' :
      page === agentPages[0] ? '默认地址' : '备用地址';
    const pick = button('', 'template', () => {
      if (existing) return manage(existing);
      const apply = () => {
        // Keep the name and daily progress, never a balance from the previous origin.
        const replacement = site ? { ...site, url:page, label:'', joined:false, submittedDay:'', lastDay:'', last:'' } :
          newSite({ name:'AgentRouter', url:page });
        delete replacement.balance;
        delete replacement.balanceIssue;
        if (!saveSite(site, replacement)) return;
        toast('已选择 ' + host + '，请在此地址单独登录');
      };
      if (!site) return apply();
      sheet('切换到 ' + host + '？', node('p', '', (enrolled(site) ? '原地址的自动重登设置将被删除。' : '') +
        '保留历史和今日签到进度，余额与登录资料不会转到新地址。'),
        button('确认切换', 'primary', apply), button('返回', 'option', () => chooseAgent(site)));
    });
    pick.append(...identity({name:host, url:page}, description), icon(existing === site && site ? 'tick' : 'enter'));
    return pick;
  });
  sheet('AgentRouter 地址', ...choices, node('p', 'help', '请选择你信任的登录地址。两个域名不共用登录资料。'));
}
function addSheet() {
  const templates = presets.filter(p => !data.sites.some(s => origin(s.url) === origin(p.url) || (agentEntry(p) && agentEntry(s))));
  if (!templates.length) return edit();
  const choices = templates.map(p => {
    const pick = button('', 'template', () => {
      if (agentEntry(p)) return chooseAgent();
      if (saveSite(null, newSite(p))) toast('已添加' + p.name);
    });
    const description = needsRelogin(p) ? '重新登录' : p.name === 'freegg' ? '访问仪表盘' : '签到页';
    pick.append(...identity(p, new URL(p.url).hostname + ' · ' + description), icon('plus'));
    return pick;
  });
  sheet('添加站点', ...choices, button('自定义站点', 'primary', () => edit()));
}
function edit(site) {
  function field(title, value, placeholder, maxLength) {
    const label = node('label', '', title);
    const input = node('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = maxLength;
    input.value = value || '';
    input.placeholder = placeholder;
    label.append(input);
    return { input, label };
  }
  const name = field('站点名称', site && site.name, '例如 星驰公益', 24);
  const link = field('签到页地址', site && site.url, 'https://example.com/checkin', 1500);
  link.input.inputMode = 'url';
  const buttonText = field('签到按钮文字（可选）', site && site.label, '留空自动识别，例如「立即签到」', 48);
  const hint = node('p', 'help', site && agentEntry(site) ? 'AgentRouter 按域名识别，无需指定按钮文字。更改域名会删除原域名已保存的重登信息。' :
    '请填写登录后的签到页。指定文字时，只点击与之完全相同的按钮。');
  const reward = node('div');
  reward.append(node('p', 'help', 'JarvisAI 每天的奖励可能不同。填「签到领取」可匹配当天的美元金额，填完整文字则只匹配指定金额。'),
    button('匹配当天奖励金额', 'option account', () => { buttonText.input.value = '签到领取'; }));
  link.input.oninput = () => {
    reward.hidden = !/^(?:https:\/\/)?jarvisai\.to\/custom\/perks\/?$/.test(link.input.value.trim());
    hint.hidden = !reward.hidden;
  };
  link.input.oninput();
  const error = node('p', 'error');
  const save = () => {
    const title = name.input.value.trim();
    if (!title) return error.textContent = '请输入站点名称';
    let url;
    try {
      const raw = link.input.value.trim();
      url = new URL(canonicalLink(new URL(raw.includes('://') ? raw : 'https://' + raw)));
      if (url.protocol !== 'https:' || url.username || url.password || url.hostname === 'appassets.androidplatform.net' ||
          url.search || url.hash.includes('?') || url.href.length > 1500) throw new Error();
    } catch (_) {
      error.textContent = '请填写 HTTPS 签到页地址，去掉账号信息和查询参数';
      return;
    }
    if (data.sites.some(s => s !== site && origin(s.url) === url.origin)) {
      error.textContent = '该站点已添加，可在站点列表中编辑';
      return;
    }
    const label = buttonText.input.value.trim();
    const values = { name: title, url: url.href, label };
    saveSite(site, site && site.url === url.href ? { ...site, ...values } : newSite(values));
  };
  sheet(site ? '编辑站点' : '自定义站点', name.label, link.label, buttonText.label, reward, hint,
    error, button('保存', 'primary', save));
}

function resultSheet() {
  const pending = data.sites.filter(s => !complete(s));
  const finished = data.sites.filter(complete);
  const actionLabels = {
    login: '登录并签到', verify: '验证并继续', needsRelogin: '去重登', accountError: '手动登录', loginUnknown: '去核对',
    unconfirmed: '核对结果', ready: '去签到', full: '去查看', disabled: '去查看'
  };
  const interactive = pending.filter(site => requiresLogin(statusFor(site)) || profilesFor(site).some(needsAssistance));
  const actions = interactive.reduce((n, site) => n + Math.max(1, profilesFor(site).filter(needsAssistance).length), 0);
  const rows = [];
  const accountResults = multiAgent ? data.sites.flatMap(s => profilesFor(s).filter(p => p.enabled && profileDone(p))) : [];
  if (pending.length) {
    rows.push(node('h3', 'result-title', '待处理　' + pending.length + (multiAgent ? ' 个站点' : '')));
    for (const site of pending) {
      const status = statusFor(site);
      const accounts = profilesFor(site).filter(pendingProfile);
      if (accounts.length) {
        for (const p of accounts) {
          const problem = profileStatus(p);
          const row = button('', 'template result-row agent-result', () => Studio.accounts(site));
          row.append(...identity(site, p.mask + ' · ' + labels[problem]), node('span','result-action','处理账号'));
          rows.push(row);
        }
        continue;
      }
      const row = button('', 'template result-row', () => run([site], requiresLogin(status) ? 'assist' : 'review'));
      let action = actionLabels[status] || '打开网页';
      if (status === 'login' && new URL(site.url).hostname === 'freegg.app') action = '去登录';
      if (needsRelogin(site) && status === 'verify') action = '去验证';
      if (awaitingReceipt(site) && requiresLogin(status)) action = status === 'login' ? '登录后核对' : '验证后核对';
      row.append(...identity(site, labels[status]), node('span', 'result-action', action));
      rows.push(row);
      if (agentEntry(site) && (!enrolled(site) || agent === 'blocked') && (multiAgent || window.Shiqian.configureAgent)) {
        rows.push(button(!enrolled(site) ? '开启 AgentRouter 自动重登' : '更新 AgentRouter 重登账号', 'option account', () => configureAgent(site)));
      }
    }
    if (actions > 1) {
      rows.push(button('依次处理登录与验证（' + actions + '）', 'primary', () => run(interactive, 'assist')));
    }
  }
  if (accountResults.length) {
    rows.push(node('h3','result-title','AgentRouter · 重登结果'));
    for (const p of accountResults) {
      const row=node('div','history-line resolved');
      row.append(icon('tick'),node('strong','',p.mask),node('span','good',labels[p.status]));
      rows.push(row);
    }
  }
  if (finished.length) {
    rows.push(node('h3', 'result-title', '已处理　' + finished.length + (multiAgent ? ' 个站点' : '')));
    for (const site of finished) {
      const row = node('div', 'history-line resolved');
      const profiles = profilesFor(site).filter(p => p.enabled);
      if (profiles.length && site.outcome !== 'manual') {
        rows.push(button('AgentRouter · 已处理 ' + profiles.length + ' 个账号　›','option account',()=>Studio.accounts(site)));
        continue;
      }
      row.append(icon('tick'), node('strong', '', site.name), node('span', 'good', receipt(site.outcome, site.outcomeVia)));
      rows.push(row);
    }
  }
  sheet('签到结果', ...rows);
}

function needsAssistance(p) {
  return pendingProfile(p) && requiresLogin(profileStatus(p));
}
function run(sites, mode, profile = null, { fromBalances = false, balanceSelection } = {}) {
  if (job || !sites.length) return;
  if (profileWindows && profile && (!webSupported || profile.retired || !profile.webId))
    return toast(!webSupported ? isolationHint : '账号窗口不可用，请重新打开账号列表');
  if (profileWindows && !profile && sites.length === 1 && webAccounts(sites[0]).length &&
      (['single','review','balanceView'].includes(mode) ||
       (mode==='assist' && !profilesFor(sites[0]).some(needsAssistance)))) return Studio.accounts(sites[0]);
  closeSheet();
  $('toast').hidden = true;
  if (!window.Shiqian) return toast('请在拾签安卓应用内打开站点');
  const silent = mode === 'batch' || mode === 'auto';
  if (silent) {
    data.batchDay = dayKey();
    persist();
  }
  syncAccount();
  if (multiAgent) Studio.syncVault();
  const queue = [], waiting = new Map();
  for (const site of sites) {
    const wallets = webAccounts(site);
    if (mode === 'balance' && wallets.length && !profile) {
      const ready = wallets.filter(p => p.webConfirmed && webSupported && p.webId &&
        (!balanceSelection || balanceSelection.has(p)));
      waiting.set(site, ready);
      queue.push(...ready.map(() => site));
      continue;
    }
    if (balanceSelection && !balanceSelection.has(site)) continue;
    if (mode === 'assist' && !profile && multiAgent && agentEntry(site)) {
      const people = profilesFor(site).filter(needsAssistance);
      if (people.length) {
        waiting.set(site,people);
        queue.push(...people.map(() => site));
        continue;
      }
      if (wallets.length) continue;
    }
    if (silent && (awaitingReceipt(site) || statusFor(site) === 'limited')) continue;
    if (silent && needsRelogin(site)) {
      if (!canRelogin(site)) continue;
      if (multiAgent) {
        const people = profilesFor(site).filter(runnable);
        waiting.set(site,people);
        queue.push(...people.map(() => site));
        continue;
      }
    }
    queue.push(site);
  }
  job = { queue, mode, profile, fromBalances, waiting, people:new Map(), total: queue.length, active: new Map(), periods: new Map(),
    limit: silent || mode === 'balance' ? 3 : 1 };
  next();
}

function next() {
  if (!job) return;
  while (job.queue.length && job.active.size < job.limit) {
    // Only one native sign-in can run at a time, including across both origins.
    const index = job.queue.findIndex(site => !job.waiting.has(site) || job.people.size === 0);
    if (index < 0) break;
    const site = job.queue.splice(index,1)[0];
    const id = nextRequest++;
    const person = job.waiting.has(site) ? job.waiting.get(site).shift() : null;
    const automatic = job.mode === 'batch' || job.mode === 'auto';
    if (person) {
      if (automatic && (!runnable(person) || !allBindings(site).some(b =>
        b.id === person.slot && b.enabled && b.state === 'ready'))) continue;
      job.people.set(id, person);
    }
    const display = person || job.profile;
    job.active.set(id, site);
    job.periods.set(id, { key: periodKey(site), until: detachedUntil(site) });
    const isolated = profileWindows && display && !automatic;
    try {
      if (isolated && (!webSupported || !display.webId || display.page !== agentPage(site)))
        throw new Error('Independent window unavailable');
      if (isolated && job.mode !== 'balance' && !Studio.enteringWindow(display))
        throw new Error('Account window changed');
      window.Shiqian.start(JSON.stringify({
        id, mode: job.mode, url: agentPage(site) || site.url, label: agentEntry(site) ? '' : site.label,
        name: display && !automatic ? profileName(display) + ' · ' + display.method : site.name,
        webProfile: isolated ? display.webId : undefined,
        profileSlot: person && automatic ? person.slot : undefined,
        autoLogin: automatic && (multiAgent ? !!person : canRelogin(site)),
        checkOnly: balanceMode(job.mode) || awaitingReceipt(site)
      }));
    } catch (_) {
      job.active.delete(id);
      job.people.delete(id);
      if (person && automatic) Studio.recordLogin(person,site,'failed','agent');
      if (isolated && balanceMode(job.mode)) Studio.updateReading(display,null,'isolation',false);
      else if (balanceMode(job.mode)) { saveBalance(site, null, 'network'); persist(); }
      else record(site, 'failed',person ? 'agent' : '',person);
      if (job.mode === 'single') toast('站点打开失败，请重试');
    }
  }
  if (job.active.size) return render();
  const { mode, profile, reading, fromBalances } = job;
  job = null;
  render();
  if (profile) Studio.finish(profile, reading, fromBalances);
  else if (balanceMode(mode)) balanceSheet();
  else if (mode !== 'single') resultSheet();
}

window.stopRun = function () {
  if (!job) return;
  const stopped = job;
  job = null;
  window.Shiqian.cancel();
  syncAccount();
  if (stopped.profile) { render(); Studio.finish(stopped.profile, null, stopped.fromBalances); return; }
  if (balanceMode(stopped.mode)) {
    render();
    balanceSheet();
    return;
  }
  for (const site of stopped.active.values()) {
    if (awaitingReceipt(site) && !requiresLogin(statusFor(site))) record(site, 'unconfirmed', site.via);
  }
  render();
  if (stopped.mode === 'assist' || stopped.mode === 'review') resultSheet();
  else toast('已停止签到');
};
window.siteSubmitted = function (id, via) {
  if (!job || !job.active.has(id) || balanceMode(job.mode)) return false;
  const site = job.active.get(id);
  if (awaitingReceipt(site) || expiredRequest(id, site)) return false;
  site.submittedDay = periodKey(site);
  site.via = via || '';
  site.last = 'unconfirmed';
  site.lastDay = site.submittedDay;
  const saved = persist();
  render();
  return saved;
};
window.siteConfirmed = function (id, result, method) {
  if (!job || !job.active.has(id) || balanceMode(job.mode) || !['done', 'full', 'visited'].includes(result)) return;
  const site = job.active.get(id);
  if (expiredRequest(id, site)) return;
  record(site, result, method || '');
  render();
};
window.siteResult = function (id, result, method, snapshot) {
  if (!job || !job.active.has(id)) return;
  if (result === 'cancel') return stopRun();
  const site = job.active.get(id);
  const person = job.people.get(id) || job.profile;
  job.people.delete(id);
  job.active.delete(id);
  if (person && ['limited', 'needsRelogin'].includes(result) && job.waiting.has(site)) {
    job.queue = job.queue.filter(s => !job.waiting.has(s));
  }
  if (result === 'isolation') toast(isolationHint);
  if (balanceMode(job.mode)) {
    if (profileWindows && person) {
      const reading = Studio.updateReading(person,snapshot,result,job.mode==='balanceView');
      if (job.profile) job.reading = reading;
      next();
      return;
    }
    saveBalance(site, snapshot, result);
    if (job.profile && result === 'balance' && !site.balanceIssue) job.reading = site.balance;
    persist();
    next();
    return;
  }
  if (snapshot || (['done', 'full', 'visited', 'login'].includes(result) && method !== 'agent')) {
    saveBalance(site, snapshot, result);
    persist();
  }
  if (expiredRequest(id, site)) {
    next();
    return;
  }
  if (agentEntry(site)) syncAccount();
  const via = ['api', 'web', 'agent'].includes(method) ? method : awaitingReceipt(site) ? site.via : '';
  if (result !== 'skip' && !Object.prototype.hasOwnProperty.call(labels, result)) result = 'failed';
  if (result === 'skip' && awaitingReceipt(site) && !requiresLogin(statusFor(site))) result = 'unconfirmed';
  if (result !== 'skip') {
    if (agentEntry(site) && window.Studio) Studio.recordLogin(person, site, result, via);
    record(site, result, via, person);
    if (job.mode === 'single') toast(site.name + ' · ' + receipt(result, via));
  }
  next();
};
function autoRun() {
  if (!data.auto || job || !$('shade').hidden) return;
  const regular = data.lastAuto !== dayKey();
  const flowDue = data.lastFlowAuto !== periodKey(flowPreset);
  if (!regular && !flowDue) return;
  if (!persist({ ...data, lastAuto:dayKey(), lastFlowAuto:periodKey(flowPreset) })) return;
  const available = data.sites.filter(s => (flowEntry(s) ? flowDue : regular) &&
    !complete(s) && (canRelogin(s) || (s.joined && !needsRelogin(s) &&
    !['login', 'verify', 'unconfirmed', 'limited'].includes(statusFor(s)))));
  if (available.length) run(available, 'auto');
  else if (data.sites.some(s => !complete(s))) {
    data.batchDay = dayKey();
    persist();
    render();
  }
}
function refreshClock() {
  if (dayKey() !== displayedDay || periodKey(flowPreset) !== displayedPeriod) {
    if (multiAgent) syncAccount();
    render();
  }
}
window.onForeground = function () {
  if (multiAgent && !window.Studio) return;
  syncAccount();
  if (multiAgent && window.Studio) { Studio.syncVault(); render(); }
  refreshClock();
  autoRun();
  if (window.Shiqian && Shiqian.updateApp) Shiqian.updateApp('startup');
};

// Only the local dashboard receives this bridge. Release notes are plain text.
if (window.Shiqian && Shiqian.updateApp) {
  let update;
  const send = action => Shiqian.updateApp(action);
  const idle = () => !job && !(window.Studio && Studio.busy());
  window.installWhenIdle = () => {
    if (idle() && $('shade').hidden && !document.hidden && window.scrollY < 8) send('idleInstall');
  };
  function updateSheet() {
    const u = update;
    const busy = ['checking', 'downloading', 'installing'].includes(u.state);
    const rows = [node('strong', '', '当前版本 v' + u.current),
      node('p', 'help', '更新来源　GitHub · sstxww/shiqian')];
    if (u.message) rows.push(node('p', u.state === 'error' ? 'error' : 'help', u.message));
    if (u.state === 'downloading') {
      const meter = node('progress', 'ai-meter');
      meter.max = 100;
      meter.value = u.progress;
      rows.push(meter);
    }
    if (u.notes) rows.push(node('p', 'upgrade-notes', u.notes));
    if (u.state === 'ready') {
      rows.push(button(u.allowed ? '安装 v' + u.version : '允许安装并更新', 'primary', () => {
        if (!idle()) return toast('请等待签到或 AI 测试结束');
        send('install');
      }));
    }
    const check = button(busy ? (u.state === 'downloading' ? '正在下载 ' + u.progress + '%' : u.message) :
      '检查更新', u.state === 'ready' ? 'option account' : 'primary', () => send('check'));
    check.disabled = busy;
    rows.push(check);
    if (u.last) rows.push(node('p', 'help', '上次成功检查　' + new Date(u.last).toLocaleString('zh-CN', { hour12: false })));
    function choice(text, checked, on, off) {
      const label = node('label', 'upgrade-choice');
      const box = node('input');
      box.type = 'checkbox';
      box.checked = checked;
      box.disabled = busy;
      box.onchange = () => send(box.checked ? on : off);
      label.append(box, text);
      rows.push(label);
    }
    choice('自动检查并下载新版', u.enabled, 'enable', 'disable');
    rows.push(node('p', 'help', '打开或返回拾签时检查正式版，间隔 6 小时。下载可能使用移动数据。'));
    if (u.enabled && u.supported) {
      choice('允许自动安装', u.auto, 'automatic', 'confirm');
      rows.push(node('p', 'help', '仅在首页空闲时尝试。更新会关闭拾签，系统可能仍需你确认。'));
      if (u.auto && !u.allowed) rows.push(button('前往系统允许安装应用', 'option account', () => send('permission')));
    } else if (!u.supported) rows.push(node('p', 'help', '当前系统需要手动确认安装。'));
    sheet('版本更新', ...rows);
    rows[0].id = 'installedVersion';
  }
  window.updateStatus = u => {
    update = u;
    $('updates').hidden = false;
    $('updateInfo').textContent = 'v' + u.current + ' · ' + (u.message || (u.enabled ? '自动检查已开启' : '手动检查'));
    $('updateBanner').hidden = u.state !== 'ready';
    $('updateBanner').textContent = '拾签 v' + u.version + ' 已下载，查看更新　›';
    if ($('installedVersion')) updateSheet();
  };
  $('updates').onclick = $('updateBanner').onclick = updateSheet;
  send('startup');
}
$('batch').onclick = () => {
  if (!data.sites.length) return addSheet();
  const todo = data.sites.filter(s => !complete(s));
  if (!todo.length) return historySheet(dayKey());
  run(todo, 'batch');
};
$('history').onclick = () => historySheet();
$('balances').onclick = () => balanceSheet();
$('add').onclick = addSheet;
$('auto').onchange = () => {
  if (!persist({ ...data, auto:$('auto').checked, lastAuto:dayKey(), lastFlowAuto:periodKey(flowPreset) })) {
    $('auto').checked = data.auto;
    return;
  }
  toast(data.auto ? '明天首次打开时开始自动签到' : '已关闭首开签到');
};
$('results').onclick = resultSheet;
$('cancel').onclick = stopRun;
$('close').onclick = closeSheet;
$('shade').onclick = event => { if (event.target === $('shade')) closeSheet(); };
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSheet(); });
setInterval(refreshClock, 30000);
// The deferred Studio script supplies the Android profile mapping at DOMContentLoaded.
if (multiAgent) document.addEventListener('DOMContentLoaded', () => { render(); autoRun(); }, {once:true});
else {
render();
autoRun();
}
