(() => {
  if (window.__sentCleanLoaded) return;
  window.__sentCleanLoaded = true;

  const SENT_PATH_PREFIX = '/mynetwork/invitation-manager/sent';
  const WITHDRAW_SEL =
    'main a[aria-label*="withdraw" i], main button[aria-label*="withdraw" i], main [role="button"][aria-label*="withdraw" i]';
  const DIALOG_BTN_SEL =
    'dialog[open] button, dialog[open] a, dialog[open] [role="button"], ' +
    '[role="dialog"] button, [role="dialog"] a, [role="dialog"] [role="button"], ' +
    '[role="alertdialog"] button, [role="alertdialog"] a, [role="alertdialog"] [role="button"]';
  const SCROLL_CONTAINERS = [
    'main#workspace',
    'main',
    '.scaffold-finite-scroll__content',
    '[componentkey*="InvitationsList"]',
  ];
  const SENT_AGE_LINE_RE =
    /^Sent\s+(?:yesterday|today|just now|(?:\d+|an?)\s*(?:months?|mos?|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|years?|yrs?|y)\b(?:\s+ago)?)\b/i;
  const AGE_RE =
    /(\d+|an?)\s*(months?|mos?|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|years?|yrs?|y)\b/i;
  const BLOCK_ALERT_RE =
    /something went wrong|try again|rate limit|too many|couldn['’]t|unable to withdraw|temporarily|verify it['’]s you|unusual activity/i;
  const MAX_SCROLL_ATTEMPTS = 150;
  const MAX_CONSECUTIVE_FAILURES = 3;
  const DIALOG_OPEN_TIMEOUT_MS = 3000;
  const DIALOG_CLOSE_TIMEOUT_MS = 4000;
  const LIFETIME_STORAGE_KEY = 'sentCleanLifetimeWithdrawn';

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function gaussianRandom() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function humanDelay(mean, stdDev, min, max, outlierChance = 0, outlierMax = max) {
    let ms = mean + gaussianRandom() * stdDev;
    if (outlierChance > 0 && Math.random() < outlierChance) {
      ms += Math.abs(gaussianRandom()) * stdDev * 2.5;
      return Math.round(Math.min(outlierMax, Math.max(min, ms)));
    }
    return Math.round(Math.min(max, Math.max(min, ms)));
  }

  async function humanClick(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    let x = rect.left;
    let y = rect.top;
    if (rect.width > 0 && rect.height > 0) {
      const padX = Math.min(4, rect.width / 4);
      const padY = Math.min(4, rect.height / 4);
      x = Math.min(
        rect.right - padX,
        Math.max(rect.left + padX, rect.left + rect.width / 2 + gaussianRandom() * (rect.width * 0.15))
      );
      y = Math.min(
        rect.bottom - padY,
        Math.max(rect.top + padY, rect.top + rect.height / 2 + gaussianRandom() * (rect.height * 0.15))
      );
    }
    const opts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 };

    el.dispatchEvent(new PointerEvent('pointerover', opts));
    el.dispatchEvent(new MouseEvent('mouseover', opts));
    el.dispatchEvent(new PointerEvent('pointermove', opts));
    el.dispatchEvent(new MouseEvent('mousemove', opts));
    await sleep(humanDelay(80, 25, 40, 160));

    if (!el.isConnected) return false;
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, buttons: 1 }));
    el.dispatchEvent(new MouseEvent('mousedown', { ...opts, buttons: 1 }));
    await sleep(humanDelay(85, 25, 45, 160));

    if (!el.isConnected) return false;
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
    return true;
  }

  const runState = {
    running: false,
    scanning: false,
    scanCancelRequested: false,
    scanComplete: false,
    cancelRequested: false,
    phase: 'idle',
    statusLabel: 'Ready on Sent page',
    loadedCount: 0,
    totalSentCount: null,
    matchingCount: 0,
    totalMatchedCount: 0,
    targetCount: 0,
    withdrawnCount: 0,
    lifetimeWithdrawn: null,
    skippedCount: 0,
    processedCount: 0,
    log: [],
  };

  let activeRules = normalizeRules();
  let scanPromise = null;
  let lastContextPath = location.pathname;
  let lastListRoot = null;

  function normalizeCount(val) {
    return Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  }

  async function loadLifetimeWithdrawn() {
    try {
      const stored = await chrome.storage.local.get(LIFETIME_STORAGE_KEY);
      runState.lifetimeWithdrawn = normalizeCount(stored?.[LIFETIME_STORAGE_KEY]);
      return runState.lifetimeWithdrawn;
    } catch {
      if (runState.lifetimeWithdrawn === null) runState.lifetimeWithdrawn = 0;
      return runState.lifetimeWithdrawn;
    }
  }

  async function incrementLifetimeWithdrawn() {
    try {
      const stored = await chrome.storage.local.get(LIFETIME_STORAGE_KEY);
      const base =
        LIFETIME_STORAGE_KEY in (stored || {})
          ? normalizeCount(stored[LIFETIME_STORAGE_KEY])
          : normalizeCount(runState.lifetimeWithdrawn);
      const next = base + 1;
      await chrome.storage.local.set({ [LIFETIME_STORAGE_KEY]: next });
      runState.lifetimeWithdrawn = next;
      return next;
    } catch {
      runState.lifetimeWithdrawn = normalizeCount(runState.lifetimeWithdrawn) + 1;
      return runState.lifetimeWithdrawn;
    }
  }

  loadLifetimeWithdrawn();

  function isSentPage() {
    return location.pathname.startsWith(SENT_PATH_PREFIX);
  }

  function parseTabCountText(text) {
    const trimmed = (text || '').trim();
    if (!trimmed || /\d+(?:\.\d+)?\s*[kKmM]\b/.test(trimmed)) return null;
    const m = trimmed.match(/(\d[\d,]*)/);
    if (!m) return null;
    const parsed = parseInt(m[1].replace(/,/g, ''), 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function getTotalSentCount() {
    const activeLinks = document.querySelectorAll(
      'main a[aria-current="true"][href*="/mynetwork/invitation-manager/sent"]'
    );
    for (const el of activeLinks) {
      const parsed = parseTabCountText(el.textContent);
      if (parsed !== null) return parsed;
    }

    const currentPath = location.pathname.replace(/\/+$/, '');
    const sentLinks = document.querySelectorAll('main a[href*="/mynetwork/invitation-manager/sent"]');
    for (const el of sentLinks) {
      let linkPath = '';
      try {
        linkPath = new URL(el.href, location.origin).pathname.replace(/\/+$/, '');
      } catch {
        continue;
      }
      if (linkPath === currentPath) {
        const parsed = parseTabCountText(el.textContent);
        if (parsed !== null) return parsed;
      }
    }
    return null;
  }

  function normalizeRules(raw = {}) {
    const sort = raw.sort === 'newest' ? 'newest' : 'oldest';
    const ageFilter = raw.ageFilter || '30';
    const customDays = Math.max(1, parseInt(raw.customDays, 10) || 45);
    const maxLimit = Math.min(500, Math.max(1, parseInt(raw.maxLimit, 10) || 50));

    let thresholdDays = 30;
    if (ageFilter === 'any') thresholdDays = 0;
    else if (ageFilter === 'custom') thresholdDays = customDays;
    else thresholdDays = Math.max(0, parseInt(ageFilter, 10) || 30);

    return { sort, ageFilter, customDays, maxLimit, thresholdDays };
  }

  function getWithdrawButtons() {
    let found = document.querySelectorAll(WITHDRAW_SEL);
    if (!found.length) {
      found = [...document.querySelectorAll('main a, main button, main [role="button"]')].filter(
        (el) => el.textContent.trim() === 'Withdraw'
      );
    }
    return [...found].filter(
      (el) => !el.closest('dialog, [role="dialog"], [role="alertdialog"]')
    );
  }

  function getCard(btn) {
    return btn.closest('[role="listitem"]') || btn.closest('li') || btn;
  }

  function getPersonName(card, btn) {
    const aria = btn.getAttribute('aria-label') || '';
    const ariaMatch = aria.match(/withdraw\s+(?:invitation\s+)?sent\s+to\s+(.+)/i);
    if (ariaMatch && ariaMatch[1].trim()) {
      return ariaMatch[1].trim();
    }

    for (const el of card.querySelectorAll('p, a, span')) {
      const text = el.textContent.trim();
      if (!text || text === 'Withdraw' || /^Sent\s+/i.test(text)) continue;
      return text;
    }
    return 'Unknown recipient';
  }

  function getListRoot() {
    const firstBtn = getWithdrawButtons()[0];
    if (!firstBtn) return null;
    const card = getCard(firstBtn);
    return firstBtn.closest('[role="list"], ul, ol') || (card ? card.parentElement : null);
  }

  function syncContext() {
    if (runState.running) return;
    const pathChanged = location.pathname !== lastContextPath;
    const listReplaced = Boolean(lastListRoot && !lastListRoot.isConnected);
    if (pathChanged || listReplaced) {
      lastContextPath = location.pathname;
      lastListRoot = getListRoot();
      runState.scanComplete = false;
      if (
        runState.phase === 'done' ||
        runState.phase === 'cancelled' ||
        runState.phase === 'halted'
      ) {
        runState.phase = 'idle';
        runState.statusLabel = 'Ready on Sent page';
        runState.targetCount = 0;
        runState.withdrawnCount = 0;
        runState.skippedCount = 0;
        runState.processedCount = 0;
        runState.log = [];
      }
    } else if (!lastListRoot) {
      lastListRoot = getListRoot();
    }
  }

  function getRowMeta(card, btn) {
    const link = card.querySelector(
      'a[href*="/in/"], a[href*="/company/"], a[href*="/events/"], a[href*="/newsletters/"]'
    );
    const href = link ? (link.getAttribute('href') || '').split('?')[0].trim() : '';
    const ariaLabel = (btn.getAttribute('aria-label') || '').trim();
    return { href, ariaLabel };
  }

  function getSentAgeInfo(card) {
    const candidates = [...card.querySelectorAll('time, span, p, abbr')];
    const leafMatch = candidates.find(
      (el) => el.children.length === 0 && SENT_AGE_LINE_RE.test(el.textContent.trim())
    );
    const labelEl =
      leafMatch || candidates.find((el) => SENT_AGE_LINE_RE.test(el.textContent.trim()));
    const label = labelEl ? labelEl.textContent.trim() : '';

    if (!label) return { text: 'Unreadable age', days: null };

    if (/^Sent\s+yesterday\b/i.test(label)) {
      return { text: 'Yesterday', days: 1 };
    }
    if (/^Sent\s+(today|just now)\b/i.test(label)) {
      return { text: 'Today', days: 0 };
    }

    const match = label.match(AGE_RE);
    if (!match) return { text: 'Unreadable age', days: null };

    const rawNum = match[1].toLowerCase();
    const n = rawNum === 'a' || rawNum === 'an' ? 1 : parseInt(rawNum, 10);
    const unit = match[2].toLowerCase();

    let days = 0;
    if (unit.startsWith('mo')) days = n * 30;
    else if (unit.startsWith('w')) days = n * 7;
    else if (unit.startsWith('d')) days = n;
    else if (unit.startsWith('y')) days = n * 365;

    return { text: label.replace(/^Sent\s+/i, ''), days };
  }

  function collectRows() {
    const seen = new Set();
    const rows = [];
    let domIndex = 0;

    for (const btn of getWithdrawButtons()) {
      const card = getCard(btn);
      if (seen.has(card)) continue;
      seen.add(card);

      const name = getPersonName(card, btn);
      const { text: ageText, days: ageDays } = getSentAgeInfo(card);
      const { href, ariaLabel } = getRowMeta(card, btn);
      rows.push({ btn, card, name, ageText, ageDays, href, ariaLabel, domIndex: domIndex++ });
    }
    return rows;
  }

  function resolveLiveRow(item) {
    if (item.btn && item.btn.isConnected) {
      return { btn: item.btn, card: item.card };
    }
    const liveRows = collectRows();
    if (item.href) {
      const byHref = liveRows.filter((r) => r.href === item.href);
      if (byHref.length === 1) return { btn: byHref[0].btn, card: byHref[0].card };
      const byHrefAndName = byHref.filter((r) => r.name === item.name);
      if (byHrefAndName.length === 1) {
        return { btn: byHrefAndName[0].btn, card: byHrefAndName[0].card };
      }
    }
    if (item.ariaLabel) {
      const byAria = liveRows.filter((r) => r.ariaLabel === item.ariaLabel);
      if (byAria.length === 1) return { btn: byAria[0].btn, card: byAria[0].card };
    }
    const byNameAge = liveRows.filter((r) => r.name === item.name && r.ageText === item.ageText);
    if (byNameAge.length === 1) return { btn: byNameAge[0].btn, card: byNameAge[0].card };
    return null;
  }

  function planRows(rules) {
    const rows = collectRows();
    const unreadable = [];
    const matched = [];

    for (const row of rows) {
      if (rules.thresholdDays === 0) {
        matched.push(row);
      } else if (row.ageDays === null) {
        unreadable.push(row);
      } else if (row.ageDays >= rules.thresholdDays) {
        matched.push(row);
      }
    }

    matched.sort((a, b) => {
      if (rules.sort === 'newest') {
        const cmp = (a.ageDays ?? 999999) - (b.ageDays ?? 999999);
        return cmp !== 0 ? cmp : a.domIndex - b.domIndex;
      }
      const cmp = (b.ageDays ?? -1) - (a.ageDays ?? -1);
      return cmp !== 0 ? cmp : b.domIndex - a.domIndex;
    });

    const queue = matched.slice(0, rules.maxLimit);
    return { totalLoaded: rows.length, totalMatched: matched.length, queue, unreadable };
  }

  function buildState(rawRules) {
    syncContext();
    if (rawRules) {
      activeRules = normalizeRules(rawRules);
    }

    const onSent = isSentPage();
    const loadedCount = onSent ? getWithdrawButtons().length : 0;
    const totalSentCount = onSent ? getTotalSentCount() : null;
    let matchingCount = runState.matchingCount;
    let totalMatchedCount = runState.totalMatchedCount;

    if (!runState.running && onSent) {
      const { queue, totalMatched } = planRows(activeRules);
      matchingCount = queue.length;
      totalMatchedCount = totalMatched;
    }

    return {
      running: runState.running,
      scanning: runState.scanning,
      phase: runState.phase,
      statusLabel: runState.statusLabel,
      loadedCount,
      totalSentCount,
      matchingCount,
      totalMatchedCount,
      targetCount: runState.targetCount,
      withdrawnCount: runState.withdrawnCount,
      lifetimeWithdrawn: runState.lifetimeWithdrawn,
      skippedCount: runState.skippedCount,
      processedCount: runState.processedCount,
      log: runState.log,
    };
  }

  function broadcastUpdate() {
    try {
      const maybePromise = chrome.runtime.sendMessage({
        type: 'RUN_UPDATE',
        state: buildState(),
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Popup closed — ignore
    }
  }

  async function interruptibleSleep(ms) {
    const deadline = Date.now() + Math.max(0, ms);
    while (Date.now() < deadline) {
      if (runState.cancelRequested || !isSentPage()) return false;
      await sleep(Math.min(100, Math.max(0, deadline - Date.now())));
    }
    return !runState.cancelRequested && isSentPage();
  }

  async function interruptibleScanSleep(ms) {
    const deadline = Date.now() + Math.max(0, ms);
    while (Date.now() < deadline) {
      if (runState.scanCancelRequested || runState.running || !isSentPage()) return false;
      await sleep(Math.min(100, Math.max(0, deadline - Date.now())));
    }
    return !runState.scanCancelRequested && !runState.running && isSentPage();
  }

  function findScrollContainers() {
    const containers = new Set();
    for (const sel of SCROLL_CONTAINERS) {
      const container = document.querySelector(sel);
      if (container) containers.add(container);
    }
    const btns = getWithdrawButtons();
    if (btns.length) {
      let el = getCard(btns[0])?.parentElement;
      while (el && el !== document.body && el !== document.documentElement) {
        if (el.scrollHeight > el.clientHeight + 4) {
          const overflowY = getComputedStyle(el).overflowY;
          if (/(auto|scroll)/.test(overflowY)) {
            containers.add(el);
          }
        }
        el = el.parentElement;
      }
    }
    return containers;
  }

  function scrollToEnd() {
    window.scrollTo(0, Math.max(document.body.scrollHeight, document.documentElement.scrollHeight));
    for (const container of findScrollContainers()) {
      if (container.scrollHeight > container.clientHeight) {
        container.scrollTop = container.scrollHeight;
      }
    }
    const btns = getWithdrawButtons();
    if (btns.length) {
      const lastCard = getCard(btns[btns.length - 1]);
      if (lastCard && typeof lastCard.scrollIntoView === 'function') {
        lastCard.scrollIntoView({ behavior: 'auto', block: 'end' });
      }
    }
  }

  function isListLoading() {
    const indicators = document.querySelectorAll(
      'main [role="progressbar"], main .artdeco-loader, main [aria-busy="true"]'
    );
    for (const el of indicators) {
      if (!el.isConnected) continue;
      if (getComputedStyle(el).display === 'none') continue;
      if (el.getBoundingClientRect().height > 0) return true;
    }
    return false;
  }

  function checkScrollStop(rules, loaded, totalSent) {
    if (totalSent !== null && loaded >= totalSent) return 'complete';
    if (rules.sort === 'newest' && planRows(rules).totalMatched >= rules.maxLimit) return 'enough';
    return null;
  }

  function startScan(rawRules) {
    syncContext();
    if (rawRules) activeRules = normalizeRules(rawRules);
    if (runState.running || !isSentPage()) return;
    if (runState.scanning) return;

    const loaded = getWithdrawButtons().length;
    const totalSent = getTotalSentCount();
    const initialPlan = planRows(activeRules);
    runState.loadedCount = loaded;
    runState.totalSentCount = totalSent;
    runState.matchingCount = initialPlan.queue.length;
    runState.totalMatchedCount = initialPlan.totalMatched;

    const initialStop = checkScrollStop(activeRules, loaded, totalSent);
    if (initialStop === 'complete') {
      runState.scanComplete = true;
      return;
    }
    if (initialStop === 'enough' || (runState.scanComplete && loaded > 0)) {
      return;
    }

    runState.scanning = true;
    runState.scanCancelRequested = false;
    runState.phase = 'scanning';
    runState.statusLabel =
      totalSent !== null
        ? `Scanning Sent list… (${loaded} / ${totalSent})`
        : `Scanning Sent list… (${loaded} loaded)`;
    broadcastUpdate();

    scanPromise = (async () => {
      let last = loaded;
      let stale = 0;
      let attempts = 0;
      let spinnerWaits = 0;
      let reachedEnd = false;
      let hitCap = false;
      try {
        while (stale < 3 && attempts < MAX_SCROLL_ATTEMPTS) {
          if (runState.scanCancelRequested || runState.running || !isSentPage()) return;
          scrollToEnd();
          attempts++;
          const waitMs =
            stale > 0
              ? humanDelay(1800 + stale * 600, 380, 1200, 4200, 0.1, 5000)
              : humanDelay(1800, 380, 1200, 2900, 0.1, 3800);
          const ok = await interruptibleScanSleep(waitMs);
          if (!ok) return;

          const count = getWithdrawButtons().length;
          const total = getTotalSentCount();
          const plan = planRows(activeRules);
          runState.loadedCount = count;
          runState.totalSentCount = total;
          runState.matchingCount = plan.queue.length;
          runState.totalMatchedCount = plan.totalMatched;
          runState.statusLabel =
            total !== null
              ? `Scanning Sent list… (${count} / ${total})`
              : `Scanning Sent list… (${count} loaded)`;
          broadcastUpdate();

          const stopReason = checkScrollStop(activeRules, count, total);
          if (stopReason === 'complete') {
            reachedEnd = true;
            return;
          }
          if (stopReason === 'enough') {
            return;
          }

          if (count === last && isListLoading() && spinnerWaits < 5) {
            spinnerWaits++;
          } else {
            stale = count === last ? stale + 1 : 0;
          }
          last = count;
        }
        if (stale >= 3) {
          reachedEnd = true;
        } else if (attempts >= MAX_SCROLL_ATTEMPTS) {
          hitCap = true;
        }
      } finally {
        runState.scanning = false;
        runState.scanCancelRequested = false;
        scanPromise = null;
        if (reachedEnd) runState.scanComplete = true;
        if (!runState.running) {
          const finalCount = getWithdrawButtons().length;
          const finalPlan = planRows(activeRules);
          runState.phase = 'idle';
          runState.statusLabel = hitCap
            ? `Ready on Sent page (${finalCount} loaded, scroll cap reached)`
            : 'Ready on Sent page';
          runState.loadedCount = finalCount;
          runState.totalSentCount = getTotalSentCount();
          runState.matchingCount = finalPlan.queue.length;
          runState.totalMatchedCount = finalPlan.totalMatched;
          broadcastUpdate();
        }
      }
    })();
  }

  async function loadAllRows(rules) {
    let last = getWithdrawButtons().length;
    let totalSent = getTotalSentCount();
    let stale = 0;
    let attempts = 0;
    let spinnerWaits = 0;

    const initialPlan = planRows(rules);
    runState.loadedCount = last;
    runState.totalSentCount = totalSent;
    runState.matchingCount = initialPlan.queue.length;
    runState.totalMatchedCount = initialPlan.totalMatched;

    const initialStop = checkScrollStop(rules, last, totalSent);
    if (initialStop === 'complete') {
      runState.scanComplete = true;
      return;
    }
    if (initialStop === 'enough') {
      return;
    }

    runState.statusLabel =
      totalSent !== null
        ? `Loading invitations… (${last} / ${totalSent})`
        : `Loading invitations… (${last} loaded)`;
    broadcastUpdate();

    while (stale < 3 && attempts < MAX_SCROLL_ATTEMPTS) {
      if (runState.cancelRequested || !isSentPage()) return;
      scrollToEnd();
      attempts++;
      const waitMs =
        stale > 0
          ? humanDelay(1800 + stale * 600, 380, 1200, 4200, 0.1, 5000)
          : humanDelay(1800, 380, 1200, 2900, 0.1, 3800);
      const ok = await interruptibleSleep(waitMs);
      if (!ok) return;

      const count = getWithdrawButtons().length;
      totalSent = getTotalSentCount();
      const plan = planRows(rules);
      runState.loadedCount = count;
      runState.totalSentCount = totalSent;
      runState.matchingCount = plan.queue.length;
      runState.totalMatchedCount = plan.totalMatched;
      runState.statusLabel =
        totalSent !== null
          ? `Loading invitations… (${count} / ${totalSent})`
          : `Loading invitations… (${count} loaded)`;
      broadcastUpdate();

      const stopReason = checkScrollStop(rules, count, totalSent);
      if (stopReason === 'complete') {
        runState.scanComplete = true;
        return;
      }
      if (stopReason === 'enough') {
        return;
      }

      if (count === last && isListLoading() && spinnerWaits < 5) {
        spinnerWaits++;
      } else {
        stale = count === last ? stale + 1 : 0;
      }
      last = count;
    }
    if (stale >= 3) {
      runState.scanComplete = true;
    }
  }

  function hasBlockAlert() {
    const alerts = document.querySelectorAll('[role="alert"], .artdeco-toast-item--error');
    for (const el of alerts) {
      if (!el.isConnected) continue;
      if (getComputedStyle(el).display === 'none') continue;
      if (BLOCK_ALERT_RE.test(el.textContent || '')) return true;
    }
    return false;
  }

  async function dismissStuckDialog(dialog) {
    if (!dialog || !dialog.isConnected) return;
    const cancelBtn = [...dialog.querySelectorAll('button, a, [role="button"]')].find((b) => {
      const aria = b.getAttribute('aria-label') || '';
      const txt = b.textContent.trim();
      return /dismiss|close/i.test(aria) || /^(cancel|close|dismiss)$/i.test(txt);
    });
    if (cancelBtn) {
      cancelBtn.click();
    } else {
      const esc = new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      dialog.dispatchEvent(esc);
      document.dispatchEvent(esc);
    }
    await sleep(250);
  }

  async function confirmDialog(itemBtn, itemCard) {
    const openDeadline = Date.now() + DIALOG_OPEN_TIMEOUT_MS;
    let btn = null;

    while (Date.now() < openDeadline) {
      if (runState.cancelRequested || !isSentPage()) {
        return { confirmed: false, cancelled: true };
      }
      btn = [...document.querySelectorAll(DIALOG_BTN_SEL)].find(
        (b) =>
          b.textContent.trim() === 'Withdraw' &&
          (b.offsetParent !== null || getComputedStyle(b).display !== 'none')
      );
      if (btn) break;

      if (!itemBtn.isConnected || (itemCard && itemCard !== itemBtn && !itemCard.isConnected)) {
        return { confirmed: true, reason: 'immediate' };
      }
      await sleep(100);
    }

    if (!btn) {
      if (!itemBtn.isConnected || (itemCard && itemCard !== itemBtn && !itemCard.isConnected)) {
        return { confirmed: true, reason: 'immediate' };
      }
      return { confirmed: false, blocked: hasBlockAlert(), reason: 'no_dialog' };
    }

    const dialog = btn.closest('dialog, [role="dialog"], [role="alertdialog"]');
    const ok = await interruptibleSleep(humanDelay(950, 280, 500, 1900, 0.1, 2600));
    if (!ok) return { confirmed: false, cancelled: true };
    if (!btn.isConnected) {
      return !itemBtn.isConnected
        ? { confirmed: true }
        : { confirmed: false, reason: 'confirm_btn_detached' };
    }

    await humanClick(btn);

    const closeDeadline = Date.now() + DIALOG_CLOSE_TIMEOUT_MS;
    let dialogClosed = false;
    while (Date.now() < closeDeadline) {
      const isClosed =
        !dialog ||
        !dialog.isConnected ||
        (dialog.tagName === 'DIALOG' && !dialog.open) ||
        dialog.getAttribute('aria-hidden') === 'true' ||
        getComputedStyle(dialog).display === 'none';
      if (isClosed) {
        dialogClosed = true;
        break;
      }
      if (runState.cancelRequested || !isSentPage()) {
        return { confirmed: false, cancelled: true };
      }
      await sleep(100);
    }

    if (!dialogClosed) {
      await dismissStuckDialog(dialog);
      return { confirmed: false, blocked: hasBlockAlert(), reason: 'dialog_stuck' };
    }

    const settleDeadline = Date.now() + 500;
    while (Date.now() < settleDeadline && itemBtn.isConnected) {
      await sleep(50);
    }
    if (hasBlockAlert() && itemBtn.isConnected) {
      return { confirmed: false, blocked: true, reason: 'error_alert' };
    }
    return { confirmed: true };
  }

  function setStoppedStatus() {
    runState.phase = 'cancelled';
    runState.statusLabel = runState.cancelRequested
      ? 'Cancelled by user'
      : 'Stopped — left Sent page';
  }

  function prependLog(entry) {
    runState.log.unshift(entry);
    if (runState.log.length > 200) runState.log.length = 200;
  }

  async function startRun(rawRules) {
    syncContext();
    if (runState.running || !isSentPage()) return;

    const rules = normalizeRules(rawRules);
    activeRules = rules;
    const initialPlan = planRows(rules);
    runState.running = true;
    runState.cancelRequested = false;
    runState.phase = 'loading';
    runState.statusLabel = 'Scanning Sent list…';
    runState.matchingCount = initialPlan.queue.length;
    runState.totalMatchedCount = initialPlan.totalMatched;
    runState.targetCount = 0;
    runState.withdrawnCount = 0;
    runState.skippedCount = 0;
    runState.processedCount = 0;
    runState.log = [];
    await loadLifetimeWithdrawn();
    broadcastUpdate();

    try {
      if (scanPromise) {
        runState.scanCancelRequested = true;
        await scanPromise;
      }
      if (runState.cancelRequested || !isSentPage()) {
        setStoppedStatus();
        return;
      }

      await loadAllRows(rules);
      if (runState.cancelRequested || !isSentPage()) {
        setStoppedStatus();
        return;
      }

      const { queue, unreadable, totalMatched } = planRows(rules);
      for (const item of unreadable) {
        runState.skippedCount++;
        prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
      }

      runState.matchingCount = queue.length;
      runState.totalMatchedCount = totalMatched;
      runState.targetCount = queue.length;

      if (!queue.length) {
        runState.phase = 'done';
        runState.statusLabel = 'No matching invitations';
        return;
      }

      runState.phase = 'withdrawing';
      runState.statusLabel = 'Withdrawing locally…';
      broadcastUpdate();

      let consecutiveFailures = 0;

      for (let idx = 0; idx < queue.length; idx++) {
        if (runState.cancelRequested || !isSentPage()) {
          setStoppedStatus();
          return;
        }

        const item = queue[idx];
        let live = resolveLiveRow(item);
        if (!live) {
          runState.skippedCount++;
          runState.processedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
          broadcastUpdate();
          continue;
        }

        live.btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const settleOk = await interruptibleSleep(humanDelay(450, 140, 250, 900));
        if (!settleOk) {
          setStoppedStatus();
          return;
        }
        live = resolveLiveRow(item);
        if (!live) {
          runState.skippedCount++;
          runState.processedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
          broadcastUpdate();
          continue;
        }
        await humanClick(live.btn);

        const result = await confirmDialog(live.btn, live.card);
        if (result.cancelled) {
          setStoppedStatus();
          return;
        }
        runState.processedCount++;
        if (result.confirmed) {
          consecutiveFailures = 0;
          runState.withdrawnCount++;
          await incrementLifetimeWithdrawn();
          prependLog({ name: item.name, age: item.ageText, status: 'Withdrawn' });
        } else {
          consecutiveFailures++;
          runState.skippedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
          if (result.blocked || consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            runState.phase = 'halted';
            runState.statusLabel = result.blocked
              ? 'Paused — LinkedIn reported an error'
              : 'Paused — LinkedIn stopped confirming withdrawals';
            broadcastUpdate();
            return;
          }
        }
        broadcastUpdate();

        if (idx < queue.length - 1) {
          const ok = await interruptibleSleep(humanDelay(4200, 1100, 2200, 7500, 0.12, 12000));
          if (!ok) {
            setStoppedStatus();
            return;
          }
        }
      }

      runState.phase = 'done';
      runState.statusLabel = 'Cleanup complete';
    } finally {
      lastContextPath = location.pathname;
      lastListRoot = getListRoot();
      runState.running = false;
      runState.cancelRequested = false;
      broadcastUpdate();
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === 'PING') {
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'GET_STATE') {
      sendResponse(buildState(message.rules));
      return false;
    }

    if (message.type === 'START_SCAN') {
      startScan(message.rules);
      sendResponse(buildState(message.rules));
      return false;
    }

    if (message.type === 'START_RUN') {
      if (!runState.running && isSentPage()) {
        startRun(message.rules);
      }
      sendResponse(buildState(message.rules));
      return false;
    }

    if (message.type === 'CANCEL_RUN') {
      if (runState.running) {
        runState.cancelRequested = true;
        runState.phase = 'cancelling';
        runState.statusLabel = 'Cancelling…';
      }
      sendResponse(buildState());
      return false;
    }

    return false;
  });
})();
