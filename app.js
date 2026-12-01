/* TP2 study app: tree test (part 1) + A/B test on interactive prototypes (part 2).
 * No server: results are packed into a code the participant sends back. */
(function () {
  'use strict';

  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);

  // Variant is hidden from participants. ?v=A or ?v=B forces it, otherwise random.
  let variant = (params.get('v') || '').toUpperCase();
  if (variant !== 'A' && variant !== 'B') variant = Math.random() < 0.5 ? 'A' : 'B';
  const TREE = variant === 'A' ? TREE_A : TREE_B;

  // ---------- helpers ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v == null) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(Infinity).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return e;
  }
  function shuffle(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }
  function index(root) {
    const byId = {}, parent = {}, leaves = {};
    (function walk(n, id, p) {
      n.id = id; byId[id] = n; parent[id] = p;
      if (n.children) n.children.forEach((c, i) => walk(c, id + '.' + i, id));
      else (leaves[n.item] = leaves[n.item] || []).push(id);
    })(root, 'r', null);
    return { byId, parent, leaves };
  }
  const idx = index(TREE);
  function ancestors(id) { // excluding root, including id itself
    const out = [];
    for (let c = id; c && c !== 'r'; c = idx.parent[c]) out.push(c);
    return out;
  }
  const topOf = (id) => id.split('.').slice(0, 2).join('.');
  const labelsOf = (id) => ancestors(id).reverse().map((i) => idx.byId[i].label);
  const clear = () => { app.replaceChildren(); window.scrollTo(0, 0); };

  const state = {
    v: variant,
    t0: Date.now(),
    device: matchMedia('(pointer:coarse)').matches ? 'touch' : 'pointer',
    width: window.innerWidth,
    usage: '',
    tree: [],
    ab: [],
    comment: ''
  };

  // ---------- screens ----------
  function screenWelcome() {
    clear();
    let usage = '';
    const start = h('button', { class: 'btn primary', disabled: true, onclick: () => { state.usage = usage; screenTreeIntro(); } }, 'Start');
    const radios = ['Never', 'Sometimes', 'Often'].map((o) =>
      h('label', { class: 'choice' },
        h('input', { type: 'radio', name: 'usage', value: o, onchange: () => { usage = o; start.disabled = false; } }),
        h('span', null, o)));
    app.append(
      h('main', { class: 'panel narrow' },
        h('h1', null, 'Help us test a government website'),
        h('p', null, 'You will be asked to find information on the website of a fictional ministry. It takes about 8 minutes.'),
        h('ul', { class: 'plain' },
          h('li', null, 'You are testing the website, not yourself. There are no wrong answers.'),
          h('li', null, 'Answers are anonymous. Nothing is collected except your clicks and timings.'),
          h('li', null, 'Please do it alone, without searching elsewhere, and finish in one go.')),
        h('fieldset', null,
          h('legend', null, 'How often do you use government websites?'),
          h('div', { class: 'choices' }, radios)),
        start));
  }

  function screenTreeIntro() {
    clear();
    app.append(
      h('main', { class: 'panel narrow' },
        h('h1', null, 'Part 1: Where would you look?'),
        h('p', null, 'You will see the menu structure of a website, with titles only. For each of 8 situations, click through the titles to the page where you would expect to find the answer.'),
        h('ul', { class: 'plain' },
          h('li', null, 'Click a title to open it. Click again to close it.'),
          h('li', null, 'When you find the page you want, select it and press “Choose this page”.'),
          h('li', null, 'If you would not know where to look, press “I’m not sure”.')),
        h('button', { class: 'btn primary', onclick: () => runTreeTasks(shuffle(TREE_TASKS)) }, 'Begin part 1')));
  }

  function runTreeTasks(tasks) {
    let i = 0;
    const next = () => { i < tasks.length ? treeTask(tasks[i], i + 1, tasks.length, () => { i++; next(); }) : screenAbIntro(); };
    next();
  }

  function treeTask(task, n, total, done) {
    clear();
    const events = [];
    const t0 = performance.now();
    let open = []; // ids currently expanded
    let selected = null;
    const treeEl = h('div', { class: 'tree', role: 'tree' });
    const choose = h('button', { class: 'btn primary', disabled: true, onclick: () => finish(false) }, 'Choose this page');
    const unsure = h('button', { class: 'btn', onclick: () => finish(true) }, 'I’m not sure');

    function toggle(id) {
      const isOpen = open.includes(id);
      if (isOpen) {
        open = open.filter((o) => o !== id && !o.startsWith(id + '.'));
        events.push({ type: 'close', id });
      } else {
        const keep = new Set(ancestors(id));
        open = open.filter((o) => keep.has(o));
        open.push(id);
        events.push({ type: 'open', id });
      }
      selected = null; choose.disabled = true;
      render();
    }
    function select(id) {
      selected = id; choose.disabled = false;
      events.push({ type: 'select', id });
      render();
    }
    function list(node, depth) {
      const ul = h('ul', { role: 'group' });
      node.children.forEach((c) => {
        const isSection = !!c.children;
        const isOpen = open.includes(c.id);
        const btn = h('button', {
          class: 'node ' + (isSection ? 'section' : 'leaf') + (selected === c.id ? ' selected' : ''),
          role: 'treeitem',
          'aria-expanded': isSection ? String(isOpen) : false,
          'aria-selected': !isSection ? String(selected === c.id) : false,
          onclick: () => (isSection ? toggle(c.id) : select(c.id))
        }, h('span', { class: 'mark', 'aria-hidden': 'true' }, isSection ? (isOpen ? '−' : '+') : '□'), c.label);
        const li = h('li', null, btn);
        if (isSection && isOpen) li.append(list(c, depth + 1));
        ul.append(li);
      });
      return ul;
    }
    function render() { treeEl.replaceChildren(list(TREE, 0)); }

    function finish(gaveUp) {
      const ms = Math.round(performance.now() - t0);
      const finalId = gaveUp ? null : selected;
      const keep = new Set(finalId ? ancestors(finalId) : []);
      const backtracks = events.filter((e) => e.type === 'close' || (e.type === 'open' && !keep.has(e.id))).length;
      const success = !!finalId && idx.byId[finalId].item === task.item;
      const firstOpen = events.find((e) => e.type === 'open');
      const acceptable = idx.leaves[task.item];
      state.tree.push({
        task: task.id,
        success,
        direct: success && backtracks === 0,
        firstClickOk: firstOpen ? acceptable.some((a) => topOf(a) === topOf(firstOpen.id)) : null,
        unsure: gaveUp,
        backtracks,
        ms,
        final: finalId ? labelsOf(finalId).join(' > ') : null
      });
      done();
    }

    render();
    app.append(
      h('main', { class: 'panel' },
        h('div', { class: 'progress' }, h('span', { style: 'width:' + ((n - 1) / total) * 100 + '%' })),
        h('p', { class: 'meta' }, 'Part 1, task ' + n + ' of ' + total),
        h('h1', { class: 'task' }, task.text),
        treeEl),
      h('div', { class: 'actionbar' }, unsure, choose));
  }

  function screenAbIntro() {
    clear();
    app.append(
      h('main', { class: 'panel narrow' },
        h('h1', null, 'Part 2: Use the website'),
        h('p', null, 'Now you will use a prototype of the ministry website. For each of 3 tasks, navigate as you would on a real site.'),
        h('ul', { class: 'plain' },
          h('li', null, 'The task is always shown at the top of the screen.'),
          h('li', null, 'When you are on the page you were looking for, press “I found it”.'),
          h('li', null, 'If you cannot find it, press “I give up”. That is useful information for us too.'),
          h('li', null, 'The prototype is in English and uses dummy content.')),
        h('button', { class: 'btn primary', onclick: () => runAbTasks(shuffle(AB_TASKS)) }, 'Begin part 2')));
  }

  function runAbTasks(tasks) {
    let i = 0;
    const next = () => { i < tasks.length ? abTask(tasks[i], i + 1, tasks.length, () => { i++; next(); }) : screenComment(); };
    next();
  }

  const NEWS = [
    ['18/11/2025', 'New counters open in three regional offices.'],
    ['04/11/2025', 'Extended opening hours during the registration period.'],
    ['21/10/2025', 'The Minister receives a delegation of municipal partners.'],
    ['09/10/2025', 'Call for applications: administrative modernisation programme.']
  ];

  function abTask(task, n, total, done) {
    clear();
    const t0 = performance.now();
    const log = { visited: [], clicks: 0, path: [] };
    let current = 'r';
    const root = h('div', { class: 'site site-' + variant.toLowerCase() });
    const bar = h('div', { class: 'taskbar', role: 'region', 'aria-label': 'Task' },
      h('div', { class: 'taskbar-text' },
        h('span', { class: 'meta' }, 'Part 2, task ' + n + ' of ' + total),
        h('strong', null, task.text)),
      h('div', { class: 'taskbar-actions' },
        h('button', { class: 'btn', onclick: () => finish(true) }, 'I give up'),
        h('button', { class: 'btn primary', onclick: () => finish(false) }, 'I found it')));

    function go(id) {
      log.clicks++;
      current = id;
      log.visited.push(id);
      log.path.push(idx.byId[id].label);
      draw();
      window.scrollTo(0, 0);
    }
    const link = (id, text, cls, extra) => h('a', Object.assign({ href: '#', class: cls || null, onclick: (e) => { e.preventDefault(); go(id); } }, extra || {}), text);

    function menuToggle(navEl) {
      return h('button', { class: 'menu-toggle', 'aria-expanded': 'false', onclick: (e) => {
        const o = navEl.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o));
      } }, 'Menu');
    }

    // ----- Variant A: legacy -----
    function drawA() {
      const n = idx.byId[current];
      const navUl = h('ul');
      TREE.children.forEach((s) => {
        const li = h('li', null, link(s.id, s.label));
        if (s.children) {
          const sub = h('ul', { class: 'dd' });
          s.children.forEach((c) => sub.append(h('li', null, link(c.id, c.label))));
          li.append(sub);
        }
        navUl.append(li);
      });
      const nav = h('nav', { class: 'a-nav', 'aria-label': 'Main' }, navUl);
      const head = h('header', { class: 'a-head' },
        h('div', { class: 'a-top' }, h('span', null, 'Friday 21 November 2025'), h('span', null, 'FR | AR | EN | Sitemap | Search')),
        h('div', { class: 'a-banner' },
          h('div', { class: 'a-emblem', 'aria-hidden': 'true' }, 'M'),
          h('div', null,
            h('a', { href: '#', class: 'a-title', onclick: (e) => { e.preventDefault(); go('r'); } }, 'Ministry of Citizen Services and Administrative Modernisation'),
            h('div', { class: 'a-sub' }, 'Republic of Nowhere – Official website (demo)'))),
        menuToggle(nav), nav,
        h('div', { class: 'a-ticker', 'aria-hidden': 'true' }, '▶ Notice to citizens: opening hours may change during public holidays ◀ The new e-services portal is now available ▶'));

      const side = h('aside', { class: 'a-side' },
        h('div', { class: 'a-box' }, h('h3', null, 'Quick access'),
          h('ul', null,
            h('li', null, link('r.5', 'e-Services Space')),
            h('li', null, link('r.4', 'Media Centre')),
            h('li', null, link('r.7', 'Miscellaneous')))),
        h('div', { class: 'a-box' }, h('h3', null, 'Visitors'), h('p', { class: 'counter' }, '0 0 4 8 7 1 2')));

      let main;
      if (current === 'r') {
        main = h('section', { class: 'a-main' },
          h('h2', { class: 'a-h' }, 'Welcome'),
          h('p', null, 'Welcome to the official website of the Ministry of Citizen Services and Administrative Modernisation. This site presents the Ministry, its directorates and its activities.'),
          h('h2', { class: 'a-h' }, 'News'),
          h('ul', { class: 'a-news' }, NEWS.map(([d, t]) => h('li', null, h('b', null, d), ' ', t))));
      } else if (n.children) {
        main = h('section', { class: 'a-main' },
          h('h2', { class: 'a-h' }, n.label.toUpperCase()),
          h('ul', { class: 'a-list' }, n.children.map((c) => h('li', null, link(c.id, c.label)))));
      } else {
        main = h('section', { class: 'a-main' },
          h('h2', { class: 'a-h' }, n.label.toUpperCase()),
          h('p', null, ITEMS[n.item]),
          h('p', { class: 'a-small' }, 'Last update: 12/03/2014'));
      }
      root.className = 'site site-a';
      root.replaceChildren(head, h('div', { class: 'a-body' }, side, main), h('footer', { class: 'a-foot' }, '© 2014 Ministry of Citizen Services – Best viewed in 1024x768'));
    }

    // ----- Variant B: proposed -----
    function drawB() {
      const n = idx.byId[current];
      const navUl = h('ul');
      TREE.children.forEach((s) => {
        const active = current === s.id || current.startsWith(s.id + '.');
        navUl.append(h('li', null, link(s.id, s.label, active ? 'active' : null, active ? { 'aria-current': 'true' } : {})));
      });
      const nav = h('nav', { class: 'b-nav', 'aria-label': 'Main' }, navUl);
      const head = h('header', { class: 'b-head' },
        h('div', { class: 'b-bar' },
          h('a', { href: '#', class: 'b-brand', onclick: (e) => { e.preventDefault(); go('r'); } },
            h('span', { class: 'b-mark', 'aria-hidden': 'true' }),
            h('span', null, 'Citizen Services', h('small', null, 'Ministry of Citizen Services and Administrative Modernisation'))),
          menuToggle(nav)),
        nav);

      const crumbs = () => {
        const trail = ancestors(current).reverse();
        const ol = h('ol', null, h('li', null, link('r', 'Home')));
        trail.forEach((id, i) => ol.append(h('li', null, i === trail.length - 1 ? h('span', { 'aria-current': 'page' }, idx.byId[id].label) : link(id, idx.byId[id].label))));
        return h('nav', { class: 'b-crumbs', 'aria-label': 'Breadcrumb' }, ol);
      };

      let main;
      if (current === 'r') {
        main = h('main', { class: 'b-main' },
          h('section', { class: 'b-hero' },
            h('h1', null, 'What do you need to do?'),
            h('p', null, 'Choose a topic. Every service of the Ministry is under one of these.')),
          h('ul', { class: 'b-cards' }, TREE.children.map((s) =>
            h('li', null, link(s.id, [h('strong', null, s.label), h('span', null, BLURBS_B[s.label] || '')], 'card')))),
          h('section', { class: 'b-news' }, h('h2', null, 'Latest news'),
            h('ul', null, NEWS.slice(0, 3).map(([d, t]) => h('li', null, h('time', null, d), h('span', null, t))))));
      } else if (n.children) {
        main = h('main', { class: 'b-main' }, crumbs(), h('h1', null, n.label),
          BLURBS_B[n.label] ? h('p', { class: 'lead' }, BLURBS_B[n.label]) : null,
          h('ul', { class: 'b-cards compact' }, n.children.map((c) =>
            h('li', null, link(c.id, [h('strong', null, c.label), c.children ? h('span', null, BLURBS_B[c.label] || '') : h('span', null, ITEMS[c.item])], 'card')))));
      } else {
        const sibs = idx.byId[idx.parent[current]].children.filter((c) => c.id !== current);
        main = h('main', { class: 'b-main' }, crumbs(), h('h1', null, n.label),
          h('p', { class: 'lead' }, ITEMS[n.item]),
          sibs.length ? h('aside', { class: 'b-related' }, h('h2', null, 'In this section'),
            h('ul', null, sibs.map((c) => h('li', null, link(c.id, c.label))))) : null);
      }
      root.className = 'site site-b';
      root.replaceChildren(head, main, h('footer', { class: 'b-foot' }, 'Demo website for a university assignment. Dummy content.'));
    }

    function draw() { (variant === 'A' ? drawA : drawB)(); }

    function finish(gaveUp) {
      const ms = Math.round(performance.now() - t0);
      const cur = idx.byId[current];
      const success = !gaveUp && !cur.children && cur.item === task.item;
      const rec = {
        task: task.id, success, gaveUp, ms,
        clicks: log.clicks,
        pages: new Set(log.visited).size,
        firstClick: log.visited[0] ? idx.byId[log.visited[0]].label : null,
        wrongConfirm: !gaveUp && !success,
        seq: null
      };
      state.ab.push(rec);
      screenSeq(rec, done);
    }

    draw();
    app.append(bar, root);
  }

  function screenSeq(rec, done) {
    clear();
    const row = h('div', { class: 'scale', role: 'radiogroup', 'aria-label': 'Ease from 1 to 7' });
    for (let k = 1; k <= 7; k++) {
      row.append(h('button', { class: 'btn scale-btn', role: 'radio', onclick: () => { rec.seq = k; done(); } }, String(k)));
    }
    app.append(h('main', { class: 'panel narrow' },
      h('h1', null, 'Overall, how easy was this task?'),
      row,
      h('div', { class: 'scale-legend' }, h('span', null, '1 = very difficult'), h('span', null, '7 = very easy'))));
  }

  function screenComment() {
    clear();
    const ta = h('textarea', { rows: 4, placeholder: 'Optional: what confused you, or what helped?' });
    app.append(h('main', { class: 'panel narrow' },
      h('h1', null, 'Last question'),
      h('label', { for: 'c' }, 'Anything you want to add?'),
      (ta.id = 'c', ta),
      h('button', { class: 'btn primary', onclick: () => { state.comment = ta.value.trim().slice(0, 500); screenResults(); } }, 'Finish')));
  }

  function screenResults() {
    clear();
    state.totalMs = Date.now() - state.t0;
    const json = JSON.stringify(state);
    const code = btoa(unescape(encodeURIComponent(json)));
    const box = h('textarea', { readonly: true, rows: 6, class: 'code' }, code);
    const status = h('p', { class: 'meta', role: 'status' }, '');
    app.append(h('main', { class: 'panel narrow' },
      h('h1', null, 'Thank you!'),
      h('p', null, 'Last step: copy the code below and send it to the person who asked you to take this test (a message is fine).'),
      box,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: async () => {
          try { await navigator.clipboard.writeText(code); status.textContent = 'Code copied.'; }
          catch (e) { box.select(); status.textContent = 'Select the code and copy it manually.'; }
        } }, 'Copy code'),
        h('button', { class: 'btn', onclick: () => {
          const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: 'result-' + state.v + '-' + Date.now() + '.json' });
          document.body.append(a); a.click(); a.remove();
        } }, 'Download file')),
      status));
  }

  screenWelcome();
})();
