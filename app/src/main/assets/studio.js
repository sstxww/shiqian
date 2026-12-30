'use strict';

// Account records describe user-confirmed actions, never WebView sessions.
window.Studio = (() => {
  const storage = 'shiqian.studio.v1';
  const state = JSON.parse(localStorage.getItem(storage) || 'null') || { profiles: [], configs: [] };
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  const stamp = ms => ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '暂无';
  const help = text => node('p', 'help', text);
  const toolIcons = { '编辑': 'settings', '测试记录': 'history', '新增': 'plus', '拉取模型': 'refresh', '查额度': 'wallet' };
  const small = (title, click) => {
    const action = button(title, 'mini', click);
    if (toolIcons[title]) action.prepend(icon(toolIcons[title]));
    return action;
  };
  const primary = (title, click) => button(title, 'primary', click);
  const back = click => small('‹ 返回', click);
  const group = (cls, ...items) => {
    const div = node('div', cls);
    div.append(...items.filter(Boolean));
    return div;
  };
  const bar = (...items) => group('studio-bar', ...items);
  const card = (...items) => group('studio-card', ...items);
  function save() {
    try { localStorage.setItem(storage, JSON.stringify(state)); return true; }
    catch (_) { toast('存储空间不足，设置未保存'); return false; }
  }
  // A failed form save must not leave a draft in the next batch or the next write.
  function saveChange(target, changes) {
    const previous = { ...target };
    Object.assign(target, changes);
    if (save()) return true;
    for (const key of Object.keys(changes)) delete target[key];
    Object.assign(target, previous);
    return false;
  }
  function field(title, value, options, max = 48) {
    const select = Array.isArray(options);
    const label = node('label', 'studio-field', title);
    const input = node(select ? 'select' : options === 'textarea' ? 'textarea' : 'input');
    if (select) options.forEach(([id, name]) => input.add(new Option(name, id)));
    else {
      if (input.tagName === 'INPUT') input.type = options || 'text';
      input.maxLength = max;
      input.autocomplete = 'off';
      input.spellcheck = false;
    }
    input.value = value;
    label.append(input);
    return { label, input, value: () => input.value.trim() };
  }
  function confirmAction(title, text, yes, no) {
    sheet(title, help(text), button('确认', 'primary danger', yes), button('取消', 'option', no));
  }
  const methods = ['GitHub', 'LinuxDO', '邮箱 / 用户名'];
  const profileFor = id => state.profiles.find(a => a.id === id);
  const accountName = id => {
    const p = profileFor(id);
    return p ? profileName(p) + ' · ' + p.method + ' · ' + new URL(p.page).hostname : '独立配置';
  };
  // Native account IDs link to local profiles. Only masked names cross the bridge.
  function boundProfiles(site) {
    const rows = [];
    for (const p of state.profiles) {
      if (!p.slot || p.page !== agentPage(site)) continue;
      const b = bindings.find(b => b.id === p.slot && b.page === p.page);
      if (!b) continue;
      const view = {...p, mask:b.mask || '需重新绑定', enabled:b.enabled, state:b.state};
      if (b.day === dayKey() && !(p.day === dayKey() && p.status === 'relogin')) {
        view.day = b.day;
        view.status = b.status;
      }
      view.lastLogin = Math.max(p.lastLogin || 0, b.lastLogin || 0);
      rows.push(view);
    }
    return rows;
  }
  // Allocate an opaque, stable browser identity, never a password or an account name.
  function webProfiles(site) {
    if (!profileWindows || !agentEntry(site)) return [];
    return state.profiles.filter(p=>p.page===agentPage(site) && !p.retired);
  }
  function resetWindow(p) {
    if (!profileWindows) return;
    if (p.webId) Shiqian.retireAgentWeb(p.page,p.webId);
    delete p.webId;
    delete p.webConfirmed;
    delete p.balance;
    delete p.balanceIssue;
    delete p.selected;
  }
  function prepareWindows() {
    if (!profileWindows) return;
    const seen = new Set();
    for (const p of state.profiles) {
      if (p.retired || !agentPages.includes(p.page)) continue;
      if (!/^[a-f0-9]{32}$/.test(p.webId || '') || seen.has(p.webId)) {
        // Old readings came from the shared browser. Never assign them to a new window.
        p.webId = uid();
        p.webConfirmed = false;
        delete p.balance;
        delete p.balanceIssue;
        delete p.selected;
      }
      seen.add(p.webId);
    }
    let dirty = false;
    for (const site of data.sites) if (webProfiles(site).length && (site.balance || site.balanceIssue)) {
      delete site.balance;
      delete site.balanceIssue;
      dirty = true;
    }
    if (dirty) persist();
  }
  function resetPage(site) {
    for (const p of webProfiles(site)) resetWindow(p);
    save();
  }
  function enteringWindow(profile) {
    const p = profileFor(profile.id);
    if (!p || p.webId !== profile.webId || p.retired) return false;
    // An interactive browser can change identity. Require a fresh confirmation
    // before accepting unattended readings, even if the window is cancelled.
    delete p.webConfirmed;
    delete p.balance;
    delete p.balanceIssue;
    return save();
  }
  function updateReading(profile, value, result, interactive) {
    const p = profileFor(profile.id);
    if (!p || !p.webId || p.webId !== profile.webId || p.retired) return;
    if (result === 'login' || result === 'verify' || result === 'isolation') {
      delete p.webConfirmed;
      delete p.balance;
    }
    if (result === 'balance' && validBalance(value)) {
      if (interactive) return {total:value.total,unit:value.unit,at:Date.now()};
      if (!p.webConfirmed) return;
      p.balance = {total:value.total,unit:value.unit,at:Date.now()};
      p.balanceIssue = '';
    } else if (result !== 'skip') {
      p.balanceIssue = balanceError(result);
    }
    save();
  }
  function syncVault(changed = false) {
    if (multiAgent) {
      if (!bindingsReady) return;
      for (const p of state.profiles) {
        // Keep the old profile ID and its AI configuration links intact.
        if (p.vault && !p.slot) p.slot = 'legacy';
        if (p.slot && !bindings.some(b=>b.id===p.slot && p.page===b.page)) {
          // Keep records attached to the original identity. A new binding gets a fresh profile.
          if (p.name === '自动重登账号' && p.displayHint) p.name = p.displayHint;
          resetWindow(p);
          delete p.slot;
          delete p.vault;
          p.retired = true;
        }
      }
      for (const b of bindings) {
        let p=state.profiles.find(p=>p.page===b.page && (p.slot===b.id || p.id===b.id));
        if (!p) {
          p={id:b.id==='legacy'?uid():b.id, page:b.page, method:methods[2], name:'自动重登账号'};
          state.profiles.push(p);
        }
        if (b.mask) p.displayHint = b.mask;
        p.slot=b.id;
        p.vault=true;
      }
      prepareWindows();
      save();
      return;
    }
    const prior = state.profiles.find(a => a.vault);
    if (prior && (prior.page !== boundPage || changed)) delete prior.vault;
    if (boundPage && agentPages.includes(boundPage) && (!prior || !prior.vault)) {
      // A credential change may be a different user. Never reassign prior results or balances.
      state.profiles.push({ id: uid(), name: '自动重登账号', method: methods[2], page: boundPage, vault: true });
    }
    save();
  }
  function androidAccounts(site, settings) {
    const page = agentPage(site);
    const linked = boundProfiles(site);
    const active = linked.filter(p=>p.enabled);
    const on = active.filter(p => p.state !== 'blocked').length;
    const rows = [help(new URL(page).hostname + ' · 已开启 ' + on + ' 个 · 今日已处理 ' +
      active.filter(profileDone).length + '/' + active.length)];
    const configure = slot => Shiqian.configureProfile(page,slot);
    if (agentLimited()) rows.push(help('站点已限流，今天暂停自动重登。'));
    if (active.some(runnable)) rows.push(primary('一键重登 · ' + active.filter(runnable).length + ' 个账号',
      () => run([site],'batch')));
    const profiles = state.profiles.filter(p=>p.page===page);
    if (profileWindows && webProfiles(site).length) {
      rows.push(help(webSupported ? '每个账号都有独立窗口。首次点「查额度」登录对应账号，核对保存后可一起刷新。' : isolationHint));
      if (!settings && webSupported) {
        const ready=webProfiles(site).filter(p=>p.webConfirmed).length;
        rows.push(bar(small('一键查额度',()=>run([site],'balance')),help('已核对 '+ready+'/'+webProfiles(site).length)));
      }
    }
    for (const p of profiles) {
      const view = linked.find(a=>a.id===p.id);
      const source = view || p;
      const automatic = p.method === methods[2];
      const stateLabel = !automatic ? '手动登录' : p.retired ? '已解绑' : !view ? '未绑定' : !view.enabled ? '已关闭' :
        view.state === 'blocked' ? '已暂停' : '已开启';
      const visibility = view && view.enabled && view.state!=='blocked'?'enabled':'muted';
      const status = view ? profileStatus(view) : p.day===dayKey()?p.status:'unchecked';
      const current = status==='unchecked'?'今日未处理':labels[status] || '待核对';
      const mainName = view && p.name==='自动重登账号' ? view.mask : p.name;
      const title = bar(node('strong','',mainName),node('span','agent-pill '+visibility,stateLabel));
      const loginInfo = view ? (p.name==='自动重登账号'?p.method:view.mask) +
        (view.mask==='需重新绑定'?'':' · 密码已保存') : p.method;
      const controls = bar(automatic && !p.retired && small(view?'重登设置':'绑定重登',()=>configure(view?p.slot:p.id)),
        (!profileWindows || !p.retired) && small('去重登',()=>run([site],'single',p)),small('编辑',()=>editProfile(site,p)));
      const amount = p.balance ? data.hideBalances ? '已隐藏' : money(p.balance)+' · '+stamp(p.balance.at) : '暂无';
      rows.push(card(title,help(loginInfo + (p.selected?' · 上次网页确认':'')),
        node('b','studio-status',current),help('上次成功重登　'+stamp(source.lastLogin)),
        !settings && help('网页额度　'+ (p.balanceIssue ? p.balanceIssue+' · ' : '') +
          (profileWindows && !p.webConfirmed && !p.retired ? '待登录核对' : amount)),controls,
        !settings && bar((!profileWindows || !p.retired) && small('查额度',()=>run([site],
          profileWindows && p.webConfirmed ? 'balance' : 'balanceView',p)),
          small('AI 测试',()=>open(p)), profileWindows && p.webId && small('重置窗口',()=>confirmAction('重置此账号的网页窗口？',
            profileName(p)+' 将需要重新网页登录。清除本机网页余额，保留自动重登设置及其他账号。',()=>{
              resetWindow(p);
              accounts(site);
            },()=>accounts(site))))));
    }
    if (!profiles.length) rows.push(help('还没有绑定账号。保存本人邮箱或用户名后，可在这里逐个管理。'));
    rows.push(primary('添加自动重登账号',()=>configure(uid())),
      bar(small('添加账号档案',()=>editProfile(site)),small(settings?'全部账号与额度':'自动重登设置',()=>accounts(site,!settings))),
      help('仅已开启的邮箱或用户名参与一键重登。每个账号每天最多尝试一次。只有站点明确确认签到才显示已签到。'),
      help(profileWindows ? '自动重登与网页登录相互独立。每个窗口只登录对应的账号，登录错了请重置该窗口。' :
        '同域名共用当前网页登录。GitHub 和 LinuxDO 需手动登录。切换时请先退出旧账号，再核对身份。'));
    sheet(settings?'自动重登设置':'多账号管理',...rows);
  }
  function accounts(site,settings=false) {
    syncAccount();
    if (multiAgent && !bindingsReady) return sheet('多账号管理',
      help('暂时无法读取账号列表。已保留原有账号档案和网页窗口。'),
      primary('重新读取', () => { accounts(site, settings); render(); }));
    syncVault();
    const page = agentPage(site);
    if (multiAgent) return androidAccounts(site,settings);
    const rows = [help(new URL(page).hostname + ' · 同一域名共用当前网页登录。切换时请在官网退出旧账号，再选择对应方式登录。')];
    for (const p of state.profiles.filter(a => a.page === page)) {
      const status = p.day === dayKey() ? labels[p.status] : '今日未记录';
      const amount = p.balance && !data.hideBalances ? money(p.balance) + ' · ' + stamp(p.balance.at) : p.balance ? '已隐藏' : '暂无';
      rows.push(card(bar(node('strong', '', p.name), small('编辑', () => editProfile(site, p))),
        help(p.method + (p.vault ? ' · 自动重登' : '') + (p.selected ? ' · 上次网页确认' : '')),
        node('b', 'studio-status', status), help('最近重登　' + stamp(p.lastLogin)), help('额度　' + amount),
        bar(small('去重登', () => run([site], 'single', p)), small('查额度', () => run([site], 'balanceView', p)),
          small('AI 测试', () => open(p)), p.vault && small('重登设置', () => configureAgent(site)))));
    }
    rows.push(primary('添加账号', () => editProfile(site)), help('重登记录不代表奖励到账。自动重登仍只支持一个邮箱或用户名账号。'));
    sheet('多账号管理', ...rows);
  }
  function editProfile(site, p) {
    const name = field('账号昵称', p ? p.name : '', 'text', 24);
    const method = field('登录方式', p ? p.method : methods[0], methods.map(m => [m, m]));
    method.input.disabled = Boolean(p && p.vault);
    const goBack = () => accounts(site);
    const rows = [back(goBack), help(origin(site.url)), name.label, method.label, primary('保存账号', () => {
      if (!name.value()) return toast('请填写昵称');
      const values = { name: name.value(), method: method.value() };
      const saved = p ? saveChange(p, values) : saveChange(state, {
        profiles: [...state.profiles, { id: uid(), page: agentPage(site), ...values }]
      });
      if (saved) goBack();
    })];
    if (p && !p.vault) rows.push(button('删除账号记录', 'option danger', () => confirmAction('删除账号记录？',
      profileWindows ? '将清除该账号的独立网页窗口与额度。关联的 AI 配置转为独立配置，签到历史保留。' :
        '关联的 AI 配置转为独立配置。官网登录状态和签到历史保留。', () => {
        const profiles = state.profiles.filter(a => a !== p);
        // Preserve config references used by the running or most recent test.
        const linked = state.configs.filter(c => c.account === p.id);
        for (const c of linked) c.account = '';
        if (!saveChange(state, { profiles })) {
          for (const c of linked) c.account = p.id;
          return;
        }
        resetWindow(p);
        goBack();
      }, goBack)));
    if (p && p.vault) rows.push(help(multiAgent ? '要移除这个账号，请先在重登设置中删除登录资料，再删除账号档案。' : '要移除自动重登账号，请先在重登设置中关闭并删除登录资料。'));
    sheet(p ? '编辑账号' : '添加账号', ...rows);
  }
  function recordLogin(profile, site, result, via) {
    const page = agentPage(site);
    if (multiAgent && profile) profile=profileFor(profile.id);
    else if (via === 'agent') profile = state.profiles.find(a => a.vault && a.page === page);
    if (result === 'relogin') {
      if (profileWindows && profile) {
        delete profile.webConfirmed;
        delete profile.balance;
        delete profile.balanceIssue;
      } else for (const a of state.profiles) if (a.page === page) a.selected = a === profile;
      // The previous website reading might belong to another account.
      delete site.balance;
    }
    if (profile && profile.page === page) {
      profile.day = dayKey();
      profile.status = result;
      if (['relogin', 'done', 'loggedIn'].includes(result)) profile.lastLogin = Date.now();
    }
    save();
  }
  function undoLogins(site, history) {
    const ids = new Set(history.filter(item => item.url === site.url && item.day === dayKey() && item.result === 'relogin')
      .map(item => item.profileId));
    const profiles = state.profiles.map(p => {
      if (!ids.has(p.id) || p.status !== 'relogin' || p.day !== dayKey()) return p;
      const { day, status, selected, lastLogin, ...rest } = p;
      return rest;
    });
    return saveChange(state, { profiles });
  }
  function finish(p, reading, fromBalances = false) {
    const site = data.sites.find(s => agentPage(s) === p.page);
    if (!site) return;
    const backToList = () => fromBalances ? balanceSheet() : accounts(site);
    if (!reading) return backToList();
    if (profileWindows) {
      sheet('核对网页账号',help('请确认在 ' + origin(p.page) + ' 的独立窗口里登录的是「' +
        profileName(p) + '」。确认后，刷新全部额度将直接读取此窗口。'),
        node('strong','',data.hideBalances ? '金额已隐藏' : money(reading)),
        primary('确认保存到此账号',()=>{
          if (saveChange(p, {balance:reading, balanceIssue:'', webConfirmed:true})) {
            render();
            backToList();
          }
        }),
        button('账号不对，重置此窗口','option danger',()=>{
          resetWindow(p); prepareWindows(); save(); render(); backToList();
        }), button('暂不保存','option',backToList));
      return;
    }
    sheet('核对网页账号', help('请确认 ' + origin(p.page) + ' 当前登录的是「' + profileName(p) + '」再保存。本次读数仅来自网页。'),
      node('strong', '', data.hideBalances ? '金额已隐藏' : money(reading)), primary('确认保存到此账号', () => {
        if (saveChange(p, { balance: reading })) accounts(site);
      }), button('不关联', 'option', () => accounts(site)));
  }

  // Results use a separate database so long answers cannot fill the check-in localStorage.
  const database = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('shiqian-ai', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('history', { autoIncrement: true });
      store.createIndex('byConfig', 'configId');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let db;
  async function history(id, entry) {
    if (window.Shiqian && Shiqian.aiHistory) return Shiqian.aiHistory(id, entry);
    if (!db) db = database();
    const connection = await db;
    return new Promise((resolve, reject) => {
      const tx = connection.transaction('history', entry === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('history');
      const index = store.index('byConfig');
      if (entry === undefined) {
        const request = index.getAll(id);
        tx.oncomplete = () => resolve(request.result.reverse());
      } else {
        // Only fetch keys for eviction, never rewrite the previous 99 answers.
        if (entry) store.add({ ...entry, configId: id });
        const keys = index.getAllKeys(id);
        keys.onsuccess = () => {
          const remove = keys.result.length - (entry ? 100 : 0);
          for (let i = 0; i < remove; i++) store.delete(keys.result[i]);
        };
        tx.oncomplete = () => resolve();
      }
      tx.onabort = () => reject(tx.error);
    });
  }
  const defaults = () => [
    { name: 'hello', text: 'hello', on: true },
    { name: '糖果题', text: '有一袋糖果，如果每个小朋友分5颗，就剩下3颗；如果每个小朋友分7颗，就缺少5颗。请问一共有多少颗糖果？只输出最终答案，不需要解释推理过程。', on: true }
  ];
  const protocols = [['chat', 'Chat Completions'], ['responses', 'Responses']];
  const protocolName = c => protocols.find(([id]) => id === c.type)[1];
  const hasKey = c => Boolean(window.Shiqian && Shiqian.hasAiKey && Shiqian.hasAiKey(c.id, c.base));
  let batch = null;
  let sequence = 0;
  let lastRun = null;
  let filterAccount = null;
  let filterPage = '';
  function open(account = null, page = '') {
    if (batch) return progress();
    filterAccount = account;
    filterPage = account ? account.page : page;
    listConfigs();
  }
  function listConfigs() {
    const rows = [];
    if (filterAccount || filterPage) rows.push(bar(help(filterAccount ? accountName(filterAccount.id) : origin(filterPage)), small('全部配置', () => open())));
    const configs = state.configs.filter(c => filterAccount ? c.account === filterAccount.id :
      !filterPage || (profileFor(c.account) ? profileFor(c.account).page === filterPage : origin(c.base) === origin(filterPage)));
    for (const c of configs) {
      const entry = button('', 'studio-card config-entry', () => detail(c));
      entry.append(node('strong', '', c.name + '　›'), help(accountName(c.account)), help(c.base),
        node('b', 'studio-status', `${c.selected.length} 个模型 · ${c.prompts.filter(p => p.on).length} 个提示词 · ${hasKey(c) ? '已设密钥' : '待设密钥'}`));
      rows.push(entry);
    }
    if (!configs.length) rows.push(help('暂无测试配置'));
    rows.push(primary('新建测试配置', () => editConfig()));
    sheet('AI 连通测试', ...rows);
  }
  function editConfig(c) {
    const name = field('配置名称', c ? c.name : filterAccount ? profileName(filterAccount) : '');
    const account = field('关联账号', c ? c.account : filterAccount ? filterAccount.id : '',
      [['', '独立配置'], ...state.profiles.map(p => [p.id, accountName(p.id)])]);
    const url = field('HTTPS Base URL', c ? c.base : origin(filterPage || agentPages[0]) + '/v1', 'url', 1000);
    const type = field('接口协议', c ? c.type : 'chat', protocols);
    const timeout = field('超时（秒）', c ? c.timeout : 60, 'number');
    const limit = field('并发数（1–5）', c ? c.limit : 2, 'number');
    const goBack = () => c ? detail(c) : listConfigs();
    const rows = [back(goBack), name.label, account.label, url.label, type.label, group('studio-pair', timeout.label, limit.label),
      help('地址末尾自动补 /v1。保存后在原生窗口填写密钥。更换地址会清除密钥、模型和选择。'), primary('保存配置', () => {
        let base;
        try {
          const u = new URL(url.value());
          if (u.protocol !== 'https:' || u.username || u.password || /[?#\\]/.test(url.value())) throw Error();
          base = u.href.replace(/\/+$/, '');
          if (!base.endsWith('/v1')) base += '/v1';
          if (base.length > 1000) throw Error();
        } catch (_) { return toast('请填写不含账号、参数和片段的 HTTPS 地址'); }
        const seconds = Number(timeout.value()), concurrency = Number(limit.value());
        if (!name.value()) return toast('请填写配置名称');
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) return toast('超时范围为 1–600 秒');
        if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5) return toast('并发数范围为 1–5');
        const config = { name: name.value(), account: account.value(), base, type: type.value(), timeout: seconds, limit: concurrency };
        const reset = c && c.base !== base;
        if (reset && !Shiqian.forgetAiKey(c.id)) return toast('清除原密钥失败，地址未更改');
        if (!c) Object.assign(config, { id: uid(), prompts: defaults() });
        if (!c || reset) Object.assign(config, { models: [], manual: [], selected: [], fetched: 0 });
        const saved = c ? saveChange(c, config) : saveChange(state, { configs: [...state.configs, config] });
        if (!saved) {
          if (reset) toast('存储空间不足，地址未更改，原密钥已清除');
          return;
        }
        if (reset && lastRun && lastRun.c === c) lastRun = null;
        detail(c || config);
      })];
    if (c) rows.push(button('删除配置', 'option danger', () => confirmAction('删除此配置？', '将同时清除密钥、模型、提示词和测试记录。', async () => {
      if (!Shiqian.forgetAiKey(c.id)) return toast('删除密钥失败');
      try { await history(c.id, null); } catch (_) { return toast('密钥已清除，删除记录失败，请重试'); }
      if (lastRun && lastRun.c === c) lastRun = null;
      if (!saveChange(state, { configs:state.configs.filter(item => c !== item) }))
        return toast('密钥和测试记录已清除，配置仍保留，请重试');
      listConfigs();
    }, goBack)));
    sheet(c ? '编辑配置' : '新建测试配置', ...rows);
  }
  function check(title, selected, change) {
    const label = node('label', 'studio-check');
    const box = node('input');
    box.type = 'checkbox';
    box.checked = selected;
    box.onchange = () => { if (!change(box.checked)) box.checked = !box.checked; };
    label.append(box, node('span', '', title));
    return label;
  }
  const allModels = c => Array.from(new Set([...c.manual, ...c.models]));
  function models(c) {
    const search = field('搜索模型', '', 'text', 256);
    const manual = field('手动添加模型 ID', '', 'text', 256);
    const list = node('div', 'models-list');
    const status = node('b', 'studio-status');
    let selected = new Set(c.selected);
    const filtered = () => allModels(c).filter(m => m.toLowerCase().includes(search.value().toLowerCase()));
    function update() {
      status.textContent = `已选 ${selected.size} / ${allModels(c).length}`;
    }
    function saveSelection(manual = c.manual) {
      const saved = saveChange(c, { manual, selected: Array.from(selected) });
      if (!saved) selected = new Set(c.selected);
      update();
      return saved;
    }
    function draw() {
      list.textContent = '';
      for (const m of filtered()) {
        list.append(bar(check(m, selected.has(m), on => {
          if (on) selected.add(m); else selected.delete(m);
          return saveSelection();
        }), small('单测', () => start(c, [m]))));
      }
      if (!list.childElementCount) list.append(help('暂无匹配模型，可拉取或手动添加。'));
      update();
    }
    function choose(mode) {
      for (const m of filtered()) {
        if (mode === 'all' || (mode === 'invert' && !selected.has(m))) selected.add(m);
        else selected.delete(m);
      }
      saveSelection();
      draw();
    }
    search.input.oninput = draw;
    draw();
    sheet('选择模型', bar(back(() => detail(c)), status, small('拉取模型', () => launch(c, [{}], true))),
      help('上次拉取　' + stamp(c.fetched)), manual.label, small('添加并选中', () => {
        const m = manual.value();
        if (!m) return toast('请输入模型 ID');
        selected.add(m);
        if (!saveSelection(c.manual.includes(m) ? c.manual : [...c.manual, m])) return;
        search.input.value = manual.input.value = '';
        draw();
      }), search.label, bar(small('全选', () => choose('all')), small('反选', () => choose('invert')), small('清空', () => choose('clear'))),
      help('批量选择只影响搜索结果。单测会使用全部已选提示词。'), list, primary('完成选择', () => detail(c)));
  }
  function editPrompt(c, p) {
    const name = field('提示词名称', p ? p.name : '');
    const text = field('提示词内容', p ? p.text : '', 'textarea', 16000);
    const goBack = () => detail(c);
    const rows = [back(goBack), name.label, text.label, primary('保存提示词', () => {
      if (!name.value() || !text.value()) return toast('请填写名称和内容');
      const entry = { name: name.value(), text: text.input.value };
      const saved = p ? saveChange(p, entry) : saveChange(c, { prompts: [...c.prompts, { ...entry, on: true }] });
      if (saved) goBack();
    })];
    if (p) rows.push(button('删除提示词', 'option danger', () => confirmAction('删除提示词？', p.name, () => {
      if (saveChange(c, { prompts: c.prompts.filter(item => p !== item) })) goBack();
    }, goBack)));
    sheet(p ? '编辑提示词' : '新增提示词', ...rows);
  }
  function detail(c) {
    const ready = hasKey(c);
    const runButton = primary('', () => start(c, c.selected));
    function count() {
      const total = c.selected.length * c.prompts.filter(p => p.on).length;
      runButton.textContent = `一键测试 · ${total} 次请求`;
      runButton.disabled = !total || !ready;
    }
    count();
    const rows = [bar(back(listConfigs), small('编辑配置', () => editConfig(c)), small('测试记录', () => results(c))),
      card(node('strong', '', c.name), help(accountName(c.account)), help(c.base),
        help(`${protocolName(c)} · ${c.timeout} 秒 · 并发 ${c.limit}`),
        bar(small(ready ? '更新密钥' : '设置 API Key', () => {
          if (!window.Shiqian || !Shiqian.setAiKey) return toast('请在拾签应用内设置');
          Shiqian.setAiKey(c.id, c.base);
        }), ready && small('清除密钥', () => confirmAction('清除密钥？', c.base, () => {
          if (Shiqian.forgetAiKey(c.id)) detail(c); else toast('清除失败');
        }, () => detail(c))))),
      bar(node('strong', '', '模型'), small(`选择模型 · ${c.selected.length}`, () => models(c)), small('拉取模型', () => launch(c, [{}], true))),
      help(c.selected.length ? c.selected.slice(0, 5).join('、') + (c.selected.length > 5 ? '…' : '') : '尚未选择模型'),
      bar(node('strong', '', '提示词'), small('新增', () => editPrompt(c)), small('恢复默认', () => confirmAction('恢复默认提示词？',
        '将替换此配置的提示词，保留测试记录。', () => { if (saveChange(c, { prompts: defaults() })) detail(c); }, () => detail(c))))];
    for (const p of c.prompts) rows.push(bar(check(p.name, p.on, on => {
      if (!saveChange(p, { on })) return false;
      count();
      return true;
    }), small('编辑', () => editPrompt(c, p))));
    rows.push(help('请求可能消耗额度。只展示原始回复，不自动评分。'), runButton);
    if (lastRun && lastRun.c === c) rows.push(button('查看上轮结果', 'option account', () => results(c, lastRun)));
    sheet('测试配置', ...rows);
    $('body').dataset.config = c.id;
  }
  function keyChanged(id) {
    const c = state.configs.find(x => x.id === id);
    if (c && $('body').dataset.config === id && !$('shade').hidden && !batch) detail(c);
  }
  function start(c, names) {
    const tasks = [];
    for (const model of names) for (const p of c.prompts) if (p.on) tasks.push({ model, prompt: p.text, title: p.name });
    if (!tasks.length) return toast('请选择模型和提示词');
    if (names !== c.selected) {
      sheet('单模型测试', help(`${names[0]} · ${tasks.length} 次请求，可能消耗额度。`),
        primary('开始测试', () => launch(c, tasks)), back(() => models(c)));
    } else launch(c, tasks);
  }
  function launch(c, tasks, fetch = false) {
    if (batch || job) return toast('已有任务在进行中');
    if (!hasKey(c)) return toast('请先设置 API Key');
    batch = { c, tasks, fetch, index: 0, active: new Map(), done: 0, failures: 0, items: [], writes: [] };
    progress();
    pump();
  }
  function pump() {
    const b = batch;
    while (b && batch === b && !b.paused && b.index < b.tasks.length && b.active.size < b.c.limit) {
      const task = b.tasks[b.index++];
      const seq = ++sequence;
      b.active.set(seq, task);
      const { id, base, type, timeout } = b.c;
      try { Shiqian.aiRequest(JSON.stringify({ id, base, timeout, seq, type: b.fetch ? 'models' : type, model: task.model, prompt: task.prompt })); }
      catch (_) { setTimeout(() => receive(seq, { error: '应用请求失败' }), 0); }
    }
    if (b && batch === b) updateProgress(b);
  }
  const timed = r => Number.isFinite(r.ms) && r.ms >= 0;
  const elapsed = r => timed(r) ? r.ms + ' ms' : '耗时未知';
  function progress() {
    const b = batch;
    const status = node('strong');
    status.id = 'aiProgress';
    const meter = node('progress', 'ai-meter');
    meter.max = b.tasks.length;
    const remaining = help('');
    remaining.id = 'aiRemaining';
    const latest = help('');
    latest.id = 'aiLatest';
    const pause = small('暂停发送', () => {
      if (batch !== b || b.ending) return;
      b.paused = !b.paused;
      pump();
    });
    pause.id = 'aiPause';
    const stop = button('停止', 'mini danger', () => {
      if (batch !== b || b.ending) return;
      Shiqian.stopAi();
      b.active.clear();
      end(b, true);
    });
    sheet(b.fetch ? '拉取模型' : '正在测试', help(b.c.name), status, meter, remaining, latest,
      group('studio-bar ai-controls', pause, stop));
    updateProgress(b);
  }
  function updateProgress(b) {
    const text = (b.paused ? '已暂停 · ' : '') + `${b.done} / ${b.tasks.length} · 失败 ${b.failures}`;
    $('aiCenter').lastElementChild.textContent = text;
    if ($('aiProgress')) {
      $('sheetTitle').textContent = b.fetch ? '拉取模型' : b.paused ? '已暂停发送' : '正在测试';
      $('aiProgress').textContent = text;
      $('body').querySelector('progress').value = b.done;
      $('aiRemaining').textContent = `进行中 ${b.active.size} · 未发送 ${b.tasks.length - b.index}` +
        (b.paused && b.active.size ? '，已发出的请求会继续接收结果。' : '');
      const last = b.items[0];
      $('aiLatest').hidden = !last;
      if (last) $('aiLatest').textContent = `最近完成　${last.model} · ${last.title} · ${last.error ? '失败' : '收到回复'} · ${elapsed(last)}`;
      $('aiPause').hidden = b.fetch || b.index === b.tasks.length;
      $('aiPause').textContent = b.paused ? '继续发送' : '暂停发送';
    }
  }
  function receive(seq, response) {
    const b = batch;
    if (!b || !b.active.has(seq)) return;
    const task = b.active.get(seq), c = b.c;
    b.active.delete(seq);
    if (b.fetch) {
      if (response.error || !Array.isArray(response.models)) b.error = response.error || '模型列表无效';
      else {
        const available = new Set([...c.manual, ...response.models]);
        const selected = c.selected.filter(m => available.has(m));
        if (!saveChange(c, {models:response.models, fetched:Date.now(), selected})) {
          b.error = '存储空间不足，已保留原模型列表与选择';
        }
      }
    } else {
      const entry = { ...response, ...task, at: Date.now(), config: c.name, account: accountName(c.account), base: c.base, type: c.type };
      b.items.unshift(entry);
      if (entry.error) b.failures++;
      b.writes.push(history(c.id, entry).catch(() => { b.storageError = true; }));
    }
    b.done++;
    if (b.done === b.tasks.length) { updateProgress(b); end(b, false); }
    else pump();
  }
  async function end(b, stopped) {
    if (b.ending) return;
    b.ending = true;
    b.stopped = stopped;
    await Promise.all(b.writes);
    batch = null;
    $('aiCenter').lastElementChild.textContent = '模型与提示词　›';
    if (!b.fetch) lastRun = b;
    if ($('aiProgress')) {
      if (b.fetch) models(b.c);
      else results(b.c, b);
    } else toast(stopped ? '已停止' : 'AI 任务已完成');
    if (b.error || b.storageError) toast(b.error || '本轮部分记录未保存，请检查存储空间');
  }
  async function results(c, run) {
    const marker = help('正在读取…');
    const title = run ? run.stopped ? '测试已停止' : '本轮结果' : '测试记录';
    sheet(title, marker);
    let items;
    try { items = run ? run.items : await history(c.id); }
    catch (_) { marker.textContent = '读取记录失败'; return; }
    if (!marker.isConnected) return;
    const compatible = r => r.base === c.base && r.type === c.type;
    const renamed = r => r.returned && r.returned !== r.model;
    const retry = rows => launch(c, rows.map(({ model, prompt, title }) => ({ model, prompt, title })));
    const rows = [bar(back(() => detail(c)), run && small('测试记录', () => results(c)),
      help(run ? `完成 ${run.done} / ${run.tasks.length}` : `最近 ${items.length} 条 · 最多保留 100 条`)),
      help('返回名称无法证明实际模型。仅重试当前显示且地址、协议相同的记录。')];
    if (run && run.stopped) rows.push(help(`已发出未收到结果 ${run.index - run.done} · 未发送 ${run.tasks.length - run.index}。已发出的请求仍可能计费。`));
    const actions = bar();
    const search = field('搜索测试结果', '', 'search', 256);
    search.input.placeholder = '模型或状态码';
    search.input.title = '按模型、提示词名称或 HTTP 状态搜索';
    const order = field('结果排序', 'recent', [['recent','最近完成'], ['fast','耗时最短'], ['slow','耗时最长']]);
    const filters = node('div', 'ai-filters');
    const stats = node('div', 'ai-summary');
    const empty = help('没有匹配的测试结果');
    const list = node('div', 'ai-results');
    if (items.length > 1) rows.push(group('ai-search', search.label, order.label), filters, stats);
    rows.push(actions, empty, list);
    const cards = items.map(r => {
      const mismatch = renamed(r);
      const details = node('details', 'studio-card');
      const summary = node('summary');
      summary.append(node('strong', '', r.model + ' · ' + r.title), help(`${r.error ? '失败' : '收到回复'} · ${elapsed(r)} · HTTP ${r.http || '—'}`),
        node('b', mismatch ? 'danger' : 'studio-status', `返回模型　${r.returned || '未提供'}${mismatch ? ' · 名称不一致' : ''}`));
      details.append(summary);
      // Long prompts and answers only need a DOM copy while the record is open.
      details.ontoggle = () => {
        if (!details.open) {
          if (details.lastChild !== summary) details.lastChild.remove();
          return;
        }
        if (details.lastChild !== summary) return;
        const content = group('ai-detail', help(r.config + ' · ' + r.account), help(r.base + ' · ' + protocolName(r)), help(stamp(r.at)),
          node('strong', '', '提示词'), node('pre', '', r.prompt));
        if (r.error) content.append(node('p', 'error', r.error));
        if (r.answer) content.append(node('strong', '', '原始回复'), node('pre', '', r.answer));
        if (r.usage) content.append(help('Token　' + Object.entries(r.usage).map(([k, v]) => `${k} ${v}`).join(' · ')));
        if (compatible(r)) content.append(small('重试此条 · 1 次', () => retry([r])));
        details.append(content);
      };
      details.open = items.length === 1;
      list.append(details);
      return details;
    });
    order.input.onchange = () => {
      const sort = order.value();
      const indices = items.map((_, i) => i);
      if (sort !== 'recent') indices.sort((i,j) => {
        const a = items[i], b = items[j];
        if (!timed(a) || !timed(b)) return Number(timed(b)) - Number(timed(a));
        return sort === 'fast' ? a.ms - b.ms : b.ms - a.ms;
      });
      // Sorting is for display only. It must not reorder or broaden a retry.
      for (const i of indices) list.append(cards[i]);
    };
    const modes = [['全部', () => true], ['仅成功', r => !r.error], ['仅失败', r => r.error], ['名称不一致', renamed]];
    let mode = 0;
    function filterResults() {
      const query = search.value().toLowerCase();
      const counts = modes.map(() => 0);
      const visible = items.filter((r, i) => {
        const match = !query || [r.model, r.returned, r.title, r.http]
          .some(value => String(value || '').toLowerCase().includes(query));
        if (match) modes.forEach(([,test], index) => { if (test(r)) counts[index]++; });
        const show = match && modes[mode][1](r);
        cards[i].hidden = !show;
        return show;
      });
      empty.hidden = !items.length || visible.length > 0;
      Array.from(filters.children).forEach((b, i) => {
        b.textContent = modes[i][0] + ' · ' + counts[i];
        b.setAttribute('aria-pressed', String(i === mode));
      });
      const successes = visible.filter(r => !r.error);
      const times = successes.filter(timed).map(r => r.ms).sort((a,b) => a-b);
      stats.hidden = !visible.length;
      stats.textContent = `匹配 ${visible.length} 条 · 成功 ${successes.length} · 失败 ${visible.length - successes.length}`;
      if (times.length) {
        const mid = Math.floor(times.length / 2);
        const median = times.length % 2 ? times[mid] : (times[mid-1] + times[mid]) / 2;
        stats.append(node('div', '', `成功耗时中位数 ${median} ms（${times.length} 条）`));
      }
      const failures = visible.filter(r => r.error && compatible(r));
      actions.textContent = '';
      if (failures.length) actions.append(small(`重试失败 · ${failures.length} 次`, () => retry(failures)));
    }
    modes.forEach((_, i) => filters.append(small('', () => {
      mode = i;
      filterResults();
    })));
    search.input.oninput = filterResults;
    filterResults();
    if (!run && items.length) rows.push(button('清空测试记录', 'option danger', () => confirmAction('清空测试记录？', c.name, async () => {
      try { await history(c.id, null); } catch (_) { return toast('清空失败'); }
      if (lastRun && lastRun.c === c) lastRun = null;
      detail(c);
    }, () => results(c))));
    sheet(title, ...rows);
  }
  syncVault();
  $('aiCenter').onclick = () => open();
  return { accounts, boundProfiles, webProfiles, enteringWindow, updateReading, resetPage, open, receive, keyChanged, finish, recordLogin, undoLogins, syncVault, busy: () => Boolean(batch) };
})();
