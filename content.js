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
  const AGE_RE =
    /(\d+|an?)\s*(months?|mos?|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|years?|yrs?|y)\b/i;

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
    const rect = el.getBoundingClientRect();
    const padX = Math.min(4, rect.width / 4);
    const padY = Math.min(4, rect.height / 4);
    const x = Math.min(
      rect.right - padX,
      Math.max(rect.left + padX, rect.left + rect.width / 2 + gaussianRandom() * (rect.width * 0.15))
    );
    const y = Math.min(
      rect.bottom - padY,
      Math.max(rect.top + padY, rect.top + rect.height / 2 + gaussianRandom() * (rect.height * 0.15))
    );
    const opts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 };

    el.dispatchEvent(new PointerEvent('pointerover', opts));
    el.dispatchEvent(new MouseEvent('mouseover', opts));
    el.dispatchEvent(new PointerEvent('pointermove', opts));
    el.dispatchEvent(new MouseEvent('mousemove', opts));
    await sleep(humanDelay(80, 25, 40, 160));

    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, buttons: 1 }));
    el.dispatchEvent(new MouseEvent('mousedown', { ...opts, buttons: 1 }));
    await sleep(humanDelay(85, 25, 45, 160));

    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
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
    targetCount: 0,
    withdrawnCount: 0,
    skippedCount: 0,
    processedCount: 0,
    log: [],
  };

  let activeRules = normalizeRules();
  let scanPromise = null;

  function isSentPage() {
    return location.pathname.startsWith(SENT_PATH_PREFIX);
  }

  function getTotalSentCount() {
    const links = document.querySelectorAll(
      'main a[aria-current="true"][href*="/mynetwork/invitation-manager/sent"], main a[href*="/mynetwork/invitation-manager/sent/CONNECTION"]'
    );
    for (const el of links) {
      const m = el.textContent.trim().match(/(\d[\d,]*)/);
      if (m) {
        const parsed = parseInt(m[1].replace(/,/g, ''), 10);
        if (Number.isFinite(parsed)) return parsed;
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

  function getSentAgeInfo(card) {
    const label = [...card.querySelectorAll('span, time, p, abbr')]
      .map((el) => el.textContent.trim())
      .find((t) => /^Sent\s+.+/i.test(t));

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
      rows.push({ btn, card, name, ageText, ageDays, domIndex: domIndex++ });
    }
    return rows;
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
    if (rawRules) {
      activeRules = normalizeRules(rawRules);
    }

    const onSent = isSentPage();
    const loadedCount = onSent ? getWithdrawButtons().length : 0;
    const totalSentCount = onSent ? getTotalSentCount() : null;
    let matchingCount = runState.matchingCount;

    if (!runState.running && onSent) {
      const { queue } = planRows(activeRules);
      matchingCount = queue.length;
    }

    return {
      running: runState.running,
      scanning: runState.scanning,
      phase: runState.phase,
      statusLabel: runState.statusLabel,
      loadedCount,
      totalSentCount,
      matchingCount,
      targetCount: runState.targetCount,
      withdrawnCount: runState.withdrawnCount,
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
    const step = 100;
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      if (runState.cancelRequested || !isSentPage()) return false;
      await sleep(Math.min(step, ms - elapsed));
    }
    return !runState.cancelRequested && isSentPage();
  }

  async function interruptibleScanSleep(ms) {
    const step = 100;
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      if (runState.scanCancelRequested || runState.running || !isSentPage()) return false;
      await sleep(Math.min(step, ms - elapsed));
    }
    return !runState.scanCancelRequested && !runState.running && isSentPage();
  }

  function scrollToEnd() {
    window.scrollTo(0, document.body.scrollHeight);
    for (const sel of SCROLL_CONTAINERS) {
      const container = document.querySelector(sel);
      if (container && container.scrollHeight > container.clientHeight) {
        container.scrollTop = container.scrollHeight;
      }
    }
  }

  function startScan(rawRules) {
    if (rawRules) activeRules = normalizeRules(rawRules);
    if (runState.running || !isSentPage()) return;
    if (runState.scanning) return;

    const loaded = getWithdrawButtons().length;
    const totalSent = getTotalSentCount();
    runState.loadedCount = loaded;
    runState.totalSentCount = totalSent;
    runState.matchingCount = planRows(activeRules).queue.length;

    if ((totalSent !== null && loaded >= totalSent) || (runState.scanComplete && loaded > 0)) {
      runState.scanComplete = true;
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
      let completedNormally = false;
      try {
        while (stale < 3) {
          if (runState.scanCancelRequested || runState.running || !isSentPage()) return;
          scrollToEnd();
          const ok = await interruptibleScanSleep(humanDelay(1800, 380, 1200, 2900, 0.1, 3800));
          if (!ok) return;

          const count = getWithdrawButtons().length;
          const total = getTotalSentCount();
          runState.loadedCount = count;
          runState.totalSentCount = total;
          runState.matchingCount = planRows(activeRules).queue.length;
          runState.statusLabel =
            total !== null
              ? `Scanning Sent list… (${count} / ${total})`
              : `Scanning Sent list… (${count} loaded)`;
          broadcastUpdate();

          if (total !== null && count >= total) {
            completedNormally = true;
            return;
          }

          stale = count === last ? stale + 1 : 0;
          last = count;
        }
        completedNormally = true;
      } finally {
        runState.scanning = false;
        runState.scanCancelRequested = false;
        scanPromise = null;
        if (completedNormally) runState.scanComplete = true;
        if (!runState.running) {
          runState.phase = 'idle';
          runState.statusLabel = 'Ready on Sent page';
          runState.loadedCount = getWithdrawButtons().length;
          runState.totalSentCount = getTotalSentCount();
          runState.matchingCount = planRows(activeRules).queue.length;
          broadcastUpdate();
        }
      }
    })();
  }

  async function loadAllRows(rules) {
    let last = getWithdrawButtons().length;
    let totalSent = getTotalSentCount();
    let stale = 0;

    runState.loadedCount = last;
    runState.totalSentCount = totalSent;
    runState.matchingCount = planRows(rules).queue.length;

    if (totalSent !== null && last >= totalSent) {
      runState.scanComplete = true;
      return;
    }

    if (rules.sort === 'newest' && rules.thresholdDays === 0 && last >= rules.maxLimit) {
      return;
    }

    runState.statusLabel =
      totalSent !== null
        ? `Loading invitations… (${last} / ${totalSent})`
        : `Loading invitations… (${last} loaded)`;
    broadcastUpdate();

    while (stale < 3) {
      if (runState.cancelRequested || !isSentPage()) return;
      scrollToEnd();
      const ok = await interruptibleSleep(humanDelay(1800, 380, 1200, 2900, 0.1, 3800));
      if (!ok) return;

      const count = getWithdrawButtons().length;
      totalSent = getTotalSentCount();
      runState.loadedCount = count;
      runState.totalSentCount = totalSent;
      runState.matchingCount = planRows(rules).queue.length;
      runState.statusLabel =
        totalSent !== null
          ? `Loading invitations… (${count} / ${totalSent})`
          : `Loading invitations… (${count} loaded)`;
      broadcastUpdate();

      if (totalSent !== null && count >= totalSent) {
        runState.scanComplete = true;
        return;
      }

      if (rules.sort === 'newest' && rules.thresholdDays === 0 && count >= rules.maxLimit) {
        return;
      }

      stale = count === last ? stale + 1 : 0;
      last = count;
    }
    runState.scanComplete = true;
  }

  async function confirmDialog() {
    for (let i = 0; i < 30; i++) {
      if (runState.cancelRequested || !isSentPage()) return false;
      const btn = [...document.querySelectorAll(DIALOG_BTN_SEL)].find(
        (b) => b.textContent.trim() === 'Withdraw'
      );
      if (btn) {
        const dialog = btn.closest('dialog, [role="dialog"], [role="alertdialog"]');
        const ok = await interruptibleSleep(humanDelay(950, 280, 500, 1900, 0.1, 2600));
        if (!ok || !btn.isConnected) return false;
        await humanClick(btn);
        for (let j = 0; j < 30; j++) {
          if (!dialog || !dialog.isConnected || (dialog.tagName === 'DIALOG' && !dialog.open)) {
            break;
          }
          await sleep(100);
        }
        return true;
      }
      await sleep(100);
    }
    return false;
  }

  function prependLog(entry) {
    runState.log.unshift(entry);
    if (runState.log.length > 200) runState.log.length = 200;
  }

  async function startRun(rawRules) {
    if (runState.running || !isSentPage()) return;

    const rules = normalizeRules(rawRules);
    activeRules = rules;
    runState.running = true;
    runState.cancelRequested = false;
    runState.phase = 'loading';
    runState.statusLabel = 'Scanning Sent list…';
    runState.matchingCount = planRows(rules).queue.length;
    runState.targetCount = 0;
    runState.withdrawnCount = 0;
    runState.skippedCount = 0;
    runState.processedCount = 0;
    runState.log = [];
    broadcastUpdate();

    try {
      if (scanPromise) {
        runState.scanCancelRequested = true;
        await scanPromise;
      }
      if (runState.cancelRequested || !isSentPage()) {
        runState.phase = 'cancelled';
        runState.statusLabel = 'Cancelled by user';
        return;
      }

      await loadAllRows(rules);
      if (runState.cancelRequested || !isSentPage()) {
        runState.phase = 'cancelled';
        runState.statusLabel = 'Cancelled by user';
        return;
      }

      const { queue, unreadable } = planRows(rules);
      for (const item of unreadable) {
        runState.skippedCount++;
        prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
      }

      runState.matchingCount = queue.length;
      runState.targetCount = queue.length;

      if (!queue.length) {
        runState.phase = 'done';
        runState.statusLabel = 'No matching invitations';
        return;
      }

      runState.phase = 'withdrawing';
      runState.statusLabel = 'Withdrawing locally…';
      broadcastUpdate();

      for (let idx = 0; idx < queue.length; idx++) {
        if (runState.cancelRequested || !isSentPage()) {
          runState.phase = 'cancelled';
          runState.statusLabel = 'Cancelled by user';
          return;
        }

        const item = queue[idx];
        if (!item.btn.isConnected) {
          runState.skippedCount++;
          runState.processedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
          broadcastUpdate();
          continue;
        }

        item.btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const settleOk = await interruptibleSleep(humanDelay(450, 140, 250, 900));
        if (!settleOk) {
          runState.phase = 'cancelled';
          runState.statusLabel = 'Cancelled by user';
          return;
        }
        if (!item.btn.isConnected) {
          runState.skippedCount++;
          runState.processedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
          broadcastUpdate();
          continue;
        }
        await humanClick(item.btn);

        const confirmed = await confirmDialog();
        runState.processedCount++;
        if (confirmed) {
          runState.withdrawnCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Withdrawn' });
        } else {
          runState.skippedCount++;
          prependLog({ name: item.name, age: item.ageText, status: 'Skipped' });
        }
        broadcastUpdate();

        if (idx < queue.length - 1) {
          const ok = await interruptibleSleep(humanDelay(4200, 1100, 2200, 7500, 0.12, 12000));
          if (!ok) {
            runState.phase = 'cancelled';
            runState.statusLabel = 'Cancelled by user';
            return;
          }
        }
      }

      runState.phase = 'done';
      runState.statusLabel = 'Cleanup complete';
    } finally {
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
