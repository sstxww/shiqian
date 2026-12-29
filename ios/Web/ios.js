// Runs in the bundled dashboard only. Site views never get this message handler.
(function mountIOS(seed, dashboard, send) {
  'use strict';
  const tasks = new Map();
  const sendNative = send || (msg => window.webkit.messageHandlers.shiqian.postMessage(msg));
  const post = (op, fields = {}) => sendNative({op, ...fields});
  let account = seed.account || {};
  let foreground = seed.active !== false;
  let serial = 0;
  const keyBases = new Map(Object.entries(seed.aiKeys || {}));
  const history = new Map();
  let historySeq = 0;
  const cache = {
    getItem: key => key === 'shiqian.v1' ? seed.saved : key === 'shiqian.studio.v1' ? seed.studio : null,
    setItem(key, value) {
      if (!['shiqian.v1','shiqian.studio.v1'].includes(key) || value.length > 4000000) throw Error('storage');
      post('save', {key, value, serial: ++serial});
    }
  };
  const agentURLs = ['https://agentrouter.org/login', 'https://ps.air-outer.com/login'];
  const isFinal = r => ['done','full','visited'].includes(r);
  const statuses = new Set(['done','full','visited','login','verify','limited','disabled','failed','unconfirmed','ready']);
  const active = t => tasks.get(t.id) === t;
  const command = (t, op, fields) => post(op, {id:t.id, ...fields});
  function finish(t, status, value) {
    if (!active(t)) return;
    tasks.delete(t.id);
    command(t, 'close');
    window.siteResult(t.id, t.confirmed || status, t.via || '', value);
  }
  function controls(t, text) {
    if (!t.visible) return;
    const action = t.agent ? '我已重新登录' : t.busy ? (t.issued ? '核对中…' : '读取中…') :
      t.quota ? '刷新额度' : isFinal(t.status) ? '返回站点列表' : t.issued ? '核对上次结果' : '检查并签到';
    t.hint = text || t.hint;
    command(t, 'controls', {hint:t.hint, action, enabled:!t.busy});
  }
  function settle(t, status) {
    if (t.confirmed || (t.silent && !t.visible)) return finish(t, status);
    if (status === 'ready' && t.busy) return;
    if (isFinal(status) && t.busy) return finish(t,status);
    t.inFlight = 0;
    t.waiting = 0;
    t.busy = false;
    t.status = status;
    t.deadline = 0;
    controls(t, ({
      login:'请先在网站登录',verify:'请在网站完成验证',network:'网页加载失败，可刷新重试',
      limited:'请求受限，请稍后再试',ready:'可以签到',unconfirmed:'已尝试提交，请先核对结果',
      full:'每日额度已满',failed:'站点未确认，请查看网页',disabled:'签到暂未开放',
      visited:'已访问，补贴到账请在站内确认',done:'已确认今日签到'
    })[status] || (t.quota ? '没有读到余额，请在网页核对' : '请在网页核对后重试'));
  }
  function check(t, phase) {
    if (!active(t) || t.inFlight || !t.loaded || !foreground || t.waiting || t.agent) return;
    const balance = t.quota || !!t.confirmed;
    const next = phase || (t.issued ? (t.via === 'web' ? 'watch' : 'check') : t.busy ? 'run' : 'watch');
    t.inFlight = ++t.counter;
    command(t, 'read', {ticket:t.inFlight, balance, fresh:t.via === 'api' && !!t.issued, phase:next});
  }
  function receive(t, value) {
    if (t.quota || t.confirmed) {
      if (value && Number.isFinite(value.total) && ['$', '¥', '￥', '额度'].includes(value.unit))
        return finish(t, 'balance', value);
      if (['login','verify','limited'].includes(value)) settle(t, value);
      return;
    }
    if (typeof value !== 'string' || value === 'wait') return;
    if (value === 'api:reserve' || value === 'web:reserve') {
      if (t.issued || !t.busy) return;
      t.issued = true;
      t.via = value === 'web:reserve' ? 'web' : 'api';
      t.deadline = Date.now() + 11500;
      // Persist the pending marker before giving the site permission to submit.
      const before = serial;
      if (!window.siteSubmitted(t.id,t.via) || before === serial) return settle(t,'unconfirmed');
      t.waiting = serial;
      controls(t, '正在等待站点确认');
      return;
    }
    if (value.startsWith('api:')) { t.via = 'api'; value = value.slice(4); }
    if (!statuses.has(value)) return;
    if (isFinal(value) && t.busy) {
      t.confirmed = value;
      window.siteConfirmed(t.id, value, t.via || '');
      if (!t.balanceURL) return finish(t, value);
      t.deadline = Date.now() + 4200;
      controls(t, '已确认，正在更新余额');
      return;
    }
    if (t.mode === 'assist' && !t.issued && ['login','verify'].includes(value)) {
      controls(t, '完成登录或验证后继续');
      return;
    }
    settle(t, value);
  }
  function begin(raw) {
    const r = JSON.parse(raw);
    const quota = ['balance','balanceView'].includes(r.mode);
    const silent = ['batch','auto','balance'].includes(r.mode);
    const agent = agentURLs.includes(r.url) && !quota;
    const t = {...r,quota,silent,agent,visible:!silent,issued:!!r.checkOnly && !quota,
      busy:!agent && (silent || quota || r.mode === 'assist'),counter:0,
      hint: agent ? '请在站内重新登录后确认' : quota ? '仅读取网页账户余额' : '请先登录，再检查签到'};
    tasks.set(t.id,t);
    if (agent && silent) {
      if (r.autoLogin && !r.checkOnly && r.url === account.page && account.state === 'ready') {
        t.deadline = Date.now()+23000;
        command(t,'login',{url:t.url});
      } else setTimeout(()=>finish(t,'needsRelogin'),0);
      return;
    }
    if (t.busy) t.deadline = Date.now() + (r.mode==='assist' ? 100000 : quota ? 15000 : 21000);
    command(t,'open',{url:t.url,label:t.label,name:t.name,mode:t.mode});
    controls(t);
  }
  function cancel() {
    tasks.clear();
    post('cancel');
  }
  window.Shiqian = {
    start:begin, cancel,
    hasAiKey:(id,base)=>keyBases.get(id)===base,
    setAiKey:(id,base)=>post('aiSet',{id,base}),
    forgetAiKey(id) {
      keyBases.delete(id);
      post('aiForget',{id});
      return true;
    },
    aiRequest:payload=>post('aiRequest',{spec:JSON.parse(payload)}),
    stopAi:()=>post('aiCancel'),
    aiHistory(id,entry) {
      return new Promise((resolve,reject)=>{
        const seq = ++historySeq;
        history.set(seq,{resolve,reject});
        post('aiHistory',{id,seq,action:entry===undefined?'read':entry?'add':'clear',entry:entry||null});
      });
    },
    reveal(id) {
      const t = tasks.get(id);
      if (!t || t.quota || t.agent || [...tasks.values()].some(s=>s.visible)) return;
      t.visible = true;
      command(t,'reveal');
      controls(t,'正在检查，确认后自动返回');
    },
    agentState:()=>account.state || 'off', agentPage:()=>account.page || '',
    configureAgent:page=>post('configure',{page}),
    forgetAgent(page) {
      if (page !== account.page) return false;
      post('forget',{page});
      account = {};
      return true;
    }
  };
  window.iosEvent = e => {
    if (e.op==='aiError') {
      const toast=document.getElementById('toast');
      toast.textContent=e.message;
      toast.hidden=false;
      setTimeout(()=>{toast.hidden=true},3200);
      return;
    }
    if (e.op==='aiKey') {
      if (e.base) keyBases.set(e.id,e.base);
      else keyBases.delete(e.id);
      return window.Studio.keyChanged(e.id);
    }
    if (e.op==='aiResult') return window.Studio.receive(e.seq,e.result);
    if (e.op==='aiRecords') {
      const pending=history.get(e.seq);
      history.delete(e.seq);
      if (pending) e.ok ? pending.resolve(e.items || []) : pending.reject(Error('storage'));
      return;
    }
    if (e.op==='release') {
      window.iosReleaseStatus(e);
      return;
    }
    if (e.account) account = e.account;
    if (e.op === 'changed') return window.accountChanged(e.page);
    if (e.op === 'foreground') {
      foreground = e.active;
      if (!foreground) for (const t of tasks.values()) {
        t.inFlight = 0;
        t.waiting = 0;
      }
      if (foreground) window.onForeground();
      return;
    }
    if (e.op === 'saved') {
      for (const t of tasks.values()) if (t.waiting === e.serial) {
        t.waiting = 0;
        if (e.ok && foreground && t.loaded && t.busy && Date.now() < t.deadline)
          check(t,t.via === 'web' ? 'click' : 'issue');
        else settle(t,'unconfirmed');
      }
      return;
    }
    const t = tasks.get(e.id);
    if (!t) return;
    switch (e.op) {
      case 'load': t.loaded = false; t.inFlight = 0; t.waiting = 0; break;
      case 'loaded': t.loaded = true; t.balanceURL = e.balanceURL; break;
      case 'reply':
        if (t.inFlight && t.inFlight === e.ticket) {
          t.inFlight = 0;
          receive(t,e.value);
        }
        break;
      case 'agentResult': t.via = 'agent'; finish(t,e.status); break;
      case 'manual': finish(t,'relogin'); break;
      case 'stop': window.stopRun(); break;
      case 'skip': finish(t,t.issued && !isFinal(t.status) ? 'unconfirmed' : t.status || 'skip'); break;
      case 'failed': finish(t,t.issued ? 'unconfirmed' : 'network'); break;
      case 'network': settle(t,t.issued ? 'unconfirmed' : 'network'); break;
      case 'check':
        if (t.busy || t.agent) break;
        if (isFinal(t.status)) return finish(t,t.status);
        t.status = '';
        t.busy = true;
        t.deadline = Date.now()+16000;
        controls(t,t.quota ? '正在读取额度' : '正在核对站点');
        if (t.quota || !t.loaded) command(t,'reload');
        break;
    }
  };
  setInterval(()=>{
    if (!foreground) return;
    for (const t of [...tasks.values()]) {
      if (t.deadline && Date.now() >= t.deadline) {
        if (t.agent) finish(t,'loginUnknown');
        else settle(t,t.issued ? 'unconfirmed' : 'unknown');
      } else if (t.busy || (!t.quota && !t.agent && t.visible && !t.status)) check(t);
    }
  },320);
  dashboard(cache);
  // iOS has its own channel. Never expose Android package installation here.
  const updates=document.getElementById('updates');
  const info=document.getElementById('updateInfo');
  updates.hidden=false;
  info.textContent='iOS 1.4.1 Beta 1 · 检查测试版';
  updates.onclick=()=>post('iosCheck');
  window.iosReleaseStatus = e => {
    info.textContent=e.message;
    const banner=document.getElementById('updateBanner');
    banner.hidden=!e.tag;
    if(e.tag){
      banner.textContent='查看 iOS 测试版 '+e.tag+'　›';
      banner.hidden=false;
      banner.onclick=()=>post('iosRelease');
    }
  };
})
