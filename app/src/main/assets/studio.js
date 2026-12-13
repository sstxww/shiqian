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
    return p ? p.name + ' · ' + p.method + ' · ' + new URL(p.page).hostname : '独立配置';
  };
  function syncVault(changed = false) {
    const prior = state.profiles.find(a => a.vault);
    if (prior && (prior.page !== boundPage || changed)) delete prior.vault;
    if (boundPage && agentPages.includes(boundPage) && (!prior || !prior.vault)) {
      // A credential change may be a different user. Never reassign prior results or balances.
      state.profiles.push({ id: uid(), name: '自动重登账号', method: methods[2], page: boundPage, vault: true });
    }
    save();
  }
  function accounts(site) {
    syncAccount();
    syncVault();
    const page = agentPage(site);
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
      if (p) Object.assign(p, { name: name.value(), method: method.value() });
      else state.profiles.push({ id: uid(), page: agentPage(site), name: name.value(), method: method.value() });
      if (save()) goBack();
    })];
    if (p && !p.vault) rows.push(button('删除账号记录', 'option danger', () => confirmAction('删除账号记录？',
      '关联的 AI 配置转为独立配置。官网登录状态和签到历史保留。', () => {
        state.profiles = state.profiles.filter(a => a !== p);
        state.configs.forEach(c => { if (c.account === p.id) c.account = ''; });
        if (save()) goBack();
      }, goBack)));
    if (p && p.vault) rows.push(help('要移除自动重登账号，请先在重登设置中关闭并删除登录资料。'));
    sheet(p ? '编辑账号' : '添加账号', ...rows);
  }
  function recordLogin(profile, site, result, via) {
    const page = agentPage(site);
    if (via === 'agent') profile = state.profiles.find(a => a.vault && a.page === page);
    if (result === 'relogin') {
      for (const a of state.profiles) if (a.page === page) a.selected = a === profile;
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
  function undoLogins(site) {
    for (const item of data.history) {
      if (item.url !== site.url || item.day !== dayKey() || item.result !== 'relogin') continue;
      const p = profileFor(item.profileId);
      if (p && p.status === 'relogin' && p.day === dayKey()) {
        delete p.day;
        delete p.status;
        delete p.selected;
        delete p.lastLogin;
      }
    }
    save();
  }
  function finish(p, reading) {
    const site = data.sites.find(s => agentPage(s) === p.page);
    if (!site) return;
    if (!reading) return accounts(site);
    sheet('核对网页账号', help('请确认 ' + origin(p.page) + ' 当前登录的是「' + p.name + '」再保存。本次读数仅来自网页。'),
      node('strong', '', data.hideBalances ? '金额已隐藏' : money(reading)), primary('确认保存到此账号', () => {
        p.balance = reading;
        save();
        accounts(site);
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
    const name = field('配置名称', c ? c.name : filterAccount ? filterAccount.name : '');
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
        const config = c || { id: uid(), prompts: defaults() };
        if (config.base !== base) {
          if (c && !Shiqian.forgetAiKey(c.id)) return toast('清除原密钥失败，地址未更改');
          Object.assign(config, { models: [], manual: [], selected: [], fetched: 0 });
          if (lastRun && lastRun.c === c) lastRun = null;
        }
        Object.assign(config, { name: name.value(), account: account.value(), base, type: type.value(), timeout: seconds, limit: concurrency });
        if (!c) state.configs.push(config);
        if (save()) detail(config);
      })];
    if (c) rows.push(button('删除配置', 'option danger', () => confirmAction('删除此配置？', '将同时清除密钥、模型、提示词和测试记录。', async () => {
      if (!Shiqian.forgetAiKey(c.id)) return toast('删除密钥失败');
      try { await history(c.id, null); } catch (_) { return toast('删除记录失败，请重试'); }
      state.configs = state.configs.filter(item => c !== item);
      if (lastRun && lastRun.c === c) lastRun = null;
      if (save()) listConfigs();
    }, goBack)));
    sheet(c ? '编辑配置' : '新建测试配置', ...rows);
  }
  function check(title, selected, change) {
    const label = node('label', 'studio-check');
    const box = node('input');
    box.type = 'checkbox';
    box.checked = selected;
    box.onchange = () => { change(box.checked); save(); };
    label.append(box, node('span', '', title));
    return label;
  }
  const allModels = c => Array.from(new Set([...c.manual, ...c.models]));
  function models(c) {
    const search = field('搜索模型', '', 'text', 256);
    const manual = field('手动添加模型 ID', '', 'text', 256);
    const list = node('div', 'models-list');
    const status = node('b', 'studio-status');
    const selected = new Set(c.selected);
    const filtered = () => allModels(c).filter(m => m.toLowerCase().includes(search.value().toLowerCase()));
    function update() {
      c.selected = Array.from(selected);
      status.textContent = `已选 ${selected.size} / ${allModels(c).length}`;
    }
    function draw() {
      list.textContent = '';
      for (const m of filtered()) {
        list.append(bar(check(m, selected.has(m), on => {
          if (on) selected.add(m); else selected.delete(m);
          update();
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
      draw();
      save();
    }
    search.input.oninput = draw;
    draw();
    sheet('选择模型', bar(back(() => detail(c)), status, small('拉取模型', () => launch(c, [{}], true))),
      help('上次拉取　' + stamp(c.fetched)), manual.label, small('添加并选中', () => {
        const m = manual.value();
        if (!m) return toast('请输入模型 ID');
        if (!c.manual.includes(m)) c.manual.push(m);
        selected.add(m);
        search.input.value = manual.input.value = '';
        draw();
        save();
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
      if (p) Object.assign(p, entry); else c.prompts.push({ ...entry, on: true });
      if (save()) goBack();
    })];
    if (p) rows.push(button('删除提示词', 'option danger', () => confirmAction('删除提示词？', p.name, () => {
      c.prompts = c.prompts.filter(item => p !== item);
      save();
      goBack();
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
        '将替换此配置的提示词，保留测试记录。', () => { c.prompts = defaults(); save(); detail(c); }, () => detail(c))))];
    for (const p of c.prompts) rows.push(bar(check(p.name, p.on, on => { p.on = on; count(); }), small('编辑', () => editPrompt(c, p))));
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
    while (b && batch === b && b.index < b.tasks.length && b.active.size < b.c.limit) {
      const task = b.tasks[b.index++];
      const seq = ++sequence;
      b.active.set(seq, task);
      const { id, base, type, timeout } = b.c;
      try { Shiqian.aiRequest(JSON.stringify({ id, base, timeout, seq, type: b.fetch ? 'models' : type, model: task.model, prompt: task.prompt })); }
      catch (_) { setTimeout(() => receive(seq, { error: '应用请求失败' }), 0); }
    }
  }
  function progress() {
    const b = batch;
    const status = node('strong');
    status.id = 'aiProgress';
    const meter = node('progress', 'ai-meter');
    meter.max = b.tasks.length;
    sheet(b.fetch ? '拉取模型' : '正在测试', help(b.c.name), status, meter,
      button('停止', 'primary danger', () => {
        if (batch !== b) return;
        Shiqian.stopAi();
        b.active.clear();
        end(b, true);
      }));
    updateProgress(b);
  }
  function updateProgress(b) {
    const text = `${b.done} / ${b.tasks.length} · 失败 ${b.failures}`;
    $('aiCenter').lastElementChild.textContent = text;
    if ($('aiProgress')) {
      $('aiProgress').textContent = text;
      $('body').querySelector('progress').value = b.done;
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
        c.models = response.models;
        c.fetched = Date.now();
        const available = new Set(allModels(c));
        c.selected = c.selected.filter(m => available.has(m));
        save();
      }
    } else {
      const entry = { ...response, ...task, at: Date.now(), config: c.name, account: accountName(c.account), base: c.base, type: c.type };
      b.items.unshift(entry);
      if (entry.error) b.failures++;
      b.writes.push(history(c.id, entry).catch(() => { b.storageError = true; }));
    }
    b.done++;
    updateProgress(b);
    if (b.done === b.tasks.length) end(b, false);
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
    const failures = items.filter(r => r.error && r.base === c.base && r.type === c.type);
    const retry = rows => launch(c, rows.map(({ model, prompt, title }) => ({ model, prompt, title })));
    const rows = [bar(back(() => detail(c)), run && small('测试记录', () => results(c)),
      failures.length && small(`重试失败 · ${failures.length} 次`, () => retry(failures))),
      help(run ? `完成 ${run.done} / ${run.tasks.length} · 失败 ${run.failures}` : `最近 ${items.length} 条 · 最多保留 100 条`),
      help('返回名称由服务提供，无法证明实际模型。仅可向相同地址和协议重试。')];
    for (const r of items) {
      const mismatch = r.returned && r.returned !== r.model;
      const details = node('details', 'studio-card');
      const summary = node('summary');
      summary.append(node('strong', '', r.model + ' · ' + r.title), help(`${r.error ? '失败' : '收到回复'} · ${r.ms || 0} ms · HTTP ${r.http || '—'}`),
        node('b', mismatch ? 'danger' : 'studio-status', `返回模型　${r.returned || '未提供'}${mismatch ? ' · 名称不一致' : ''}`));
      details.append(summary, help(r.config + ' · ' + r.account), help(r.base + ' · ' + protocolName(r)), help(stamp(r.at)),
        node('strong', '', '提示词'), node('pre', '', r.prompt));
      if (r.error) details.append(node('p', 'error', r.error));
      if (r.answer) details.append(node('strong', '', '原始回复'), node('pre', '', r.answer));
      if (r.usage) details.append(help('Token　' + Object.entries(r.usage).map(([k, v]) => `${k} ${v}`).join(' · ')));
      if (r.base === c.base && r.type === c.type) details.append(small('重试此条 · 1 次', () => retry([r])));
      details.open = items.length === 1;
      rows.push(details);
    }
    if (!run && items.length) rows.push(button('清空测试记录', 'option danger', () => confirmAction('清空测试记录？', c.name, async () => {
      try { await history(c.id, null); } catch (_) { return toast('清空失败'); }
      if (lastRun && lastRun.c === c) lastRun = null;
      detail(c);
    }, () => results(c))));
    sheet(title, ...rows);
  }
  syncVault();
  $('aiCenter').onclick = () => open();
  return { accounts, open, receive, keyChanged, finish, recordLogin, undoLogins, syncVault, busy: () => Boolean(batch) };
})();
