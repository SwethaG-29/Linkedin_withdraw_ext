(() => {
  const DEFAULT_RULES = {
    sort: 'oldest',
    ageFilter: '30',
    customDays: 45,
    maxLimit: 50,
  };

  const SENT_URL = 'https://www.linkedin.com/mynetwork/invitation-manager/sent/';

  const els = {
    statusDot: document.getElementById('status-dot'),
    closeBtn: document.getElementById('popup-close-btn'),
    offBanner: document.getElementById('off-page-banner'),
    openSentBtn: document.getElementById('open-sent-btn'),
    previewBadge: document.getElementById('preview-count-badge'),
    previewText: document.getElementById('preview-count-text'),
    sortSelect: document.getElementById('sort-filter-select'),
    ageSelect: document.getElementById('age-filter-select'),
    customWrapper: document.getElementById('custom-days-wrapper'),
    customInput: document.getElementById('custom-days-input'),
    maxLimitInput: document.getElementById('max-limit-input'),
    startBtn: document.getElementById('start-btn'),
    cancelBtn: document.getElementById('cancel-btn'),
    statusLabel: document.getElementById('run-status-label'),
    progressCounter: document.getElementById('progress-counter'),
    progressTrack: document.getElementById('progress-track'),
    progressBar: document.getElementById('progress-bar'),
    skippedCounter: document.getElementById('skipped-counter'),
    logList: document.getElementById('withdrawn-log-list'),
  };

  let activeTabId = null;
  let onSentPage = false;

  function isSentUrl(url) {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      return (
        parsed.hostname === 'www.linkedin.com' &&
        parsed.pathname.startsWith('/mynetwork/invitation-manager/sent')
      );
    } catch {
      return false;
    }
  }

  function readRulesFromInputs() {
    const rawCustom = parseInt(els.customInput.value, 10);
    const customDays = Number.isFinite(rawCustom) && rawCustom >= 1 ? rawCustom : 45;
    const rawLimit = parseInt(els.maxLimitInput.value, 10);
    const maxLimit = Number.isFinite(rawLimit)
      ? Math.min(500, Math.max(1, rawLimit))
      : 50;

    return {
      sort: els.sortSelect.value === 'newest' ? 'newest' : 'oldest',
      ageFilter: els.ageSelect.value || '30',
      customDays,
      maxLimit,
    };
  }

  function applyRulesToInputs(rules) {
    els.sortSelect.value = rules.sort === 'newest' ? 'newest' : 'oldest';
    els.ageSelect.value = rules.ageFilter || '30';
    els.customInput.value = String(rules.customDays || 45);
    els.maxLimitInput.value = String(rules.maxLimit || 50);
    els.customWrapper.hidden = els.ageSelect.value !== 'custom';
  }

  async function loadSavedRules() {
    try {
      const stored = await chrome.storage.local.get('sentCleanRules');
      return { ...DEFAULT_RULES, ...(stored.sentCleanRules || {}) };
    } catch {
      return { ...DEFAULT_RULES };
    }
  }

  async function saveRules(rules) {
    try {
      await chrome.storage.local.set({ sentCleanRules: rules });
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  function renderLog(log) {
    els.logList.replaceChildren();
    if (!log || !log.length) {
      const emptyLi = document.createElement('li');
      emptyLi.id = 'log-empty-state';
      emptyLi.className = 'sc-log-empty';
      emptyLi.textContent = 'Click Start withdrawing to clean up matching invitations.';
      els.logList.appendChild(emptyLi);
      return;
    }

    for (const item of log) {
      const li = document.createElement('li');
      li.className = 'sc-log-item';

      const meta = document.createElement('div');
      meta.className = 'sc-log-meta';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'sc-log-name';
      nameSpan.textContent = item.name;

      const ageSpan = document.createElement('span');
      ageSpan.className = 'sc-mono-sm';
      ageSpan.textContent = item.age;

      meta.append(nameSpan, ageSpan);

      const badge = document.createElement('span');
      badge.className =
        item.status === 'Withdrawn'
          ? 'sc-badge sc-badge-withdrawn'
          : 'sc-badge sc-badge-skipped';
      badge.textContent = item.status;

      li.append(meta, badge);
      els.logList.appendChild(li);
    }
  }

  function setInputsDisabled(disabled) {
    els.sortSelect.disabled = disabled;
    els.ageSelect.disabled = disabled;
    els.customInput.disabled = disabled;
    els.maxLimitInput.disabled = disabled;
  }

  function renderOffSentPage() {
    onSentPage = false;
    els.offBanner.hidden = false;
    els.statusDot.className = 'sc-dot sc-dot-idle';
    els.statusDot.setAttribute('aria-label', 'Waiting for Sent invitations page');
    els.previewBadge.className = 'sc-badge sc-badge-numeric sc-badge-muted';
    els.previewText.textContent = 'Off Sent page';
    els.statusLabel.textContent = 'Open LinkedIn Sent page';
    els.progressCounter.textContent = '0 / 0 withdrawn';
    els.skippedCounter.textContent = '0 skipped';
    els.progressBar.style.width = '0%';
    els.progressTrack.setAttribute('aria-valuenow', '0');
    setInputsDisabled(true);
    els.startBtn.hidden = false;
    els.startBtn.disabled = true;
    els.cancelBtn.hidden = true;
    renderLog([]);
  }

  function renderState(state) {
    if (!state) return;

    const running = Boolean(state.running);
    const scanning = Boolean(state.scanning) && !running;
    const matching = Number.isFinite(state.matchingCount) ? state.matchingCount : 0;
    const target = Number.isFinite(state.targetCount) ? state.targetCount : matching;
    const withdrawn = Number.isFinite(state.withdrawnCount) ? state.withdrawnCount : 0;
    const skipped = Number.isFinite(state.skippedCount) ? state.skippedCount : 0;
    const processed = Number.isFinite(state.processedCount) ? state.processedCount : 0;
    const loaded = Number.isFinite(state.loadedCount) ? state.loadedCount : 0;
    const totalSent = Number.isFinite(state.totalSentCount) ? state.totalSentCount : null;

    els.offBanner.hidden = true;
    els.previewBadge.className = 'sc-badge sc-badge-numeric';
    els.previewText.textContent = `${matching} matching`;

    if (running) {
      els.statusDot.className = 'sc-dot sc-dot-running';
      els.statusDot.setAttribute('aria-label', 'Withdrawal running locally');
      setInputsDisabled(true);
      els.startBtn.hidden = true;
      els.cancelBtn.hidden = false;
      els.cancelBtn.disabled = state.phase === 'cancelling';
    } else if (scanning) {
      els.statusDot.className = 'sc-dot sc-dot-running';
      els.statusDot.setAttribute('aria-label', 'Scanning Sent invitations');
      setInputsDisabled(false);
      els.startBtn.hidden = false;
      els.startBtn.disabled = false;
      els.cancelBtn.hidden = true;
      els.cancelBtn.disabled = false;
    } else {
      els.statusDot.className = 'sc-dot sc-dot-active';
      els.statusDot.setAttribute('aria-label', 'Local browser active');
      setInputsDisabled(false);
      els.startBtn.hidden = false;
      els.startBtn.disabled = false;
      els.cancelBtn.hidden = true;
      els.cancelBtn.disabled = false;
    }

    els.statusLabel.textContent = state.statusLabel || 'Ready on Sent page';
    const denominator = running || state.phase === 'done' || state.phase === 'cancelled'
      ? target
      : matching;
    els.progressCounter.textContent = `${withdrawn} / ${denominator} withdrawn`;
    els.skippedCounter.textContent = `${skipped} skipped`;

    let pct = 0;
    if (scanning && totalSent && totalSent > 0) {
      pct = Math.min(100, Math.round((loaded / totalSent) * 100));
    } else if (denominator > 0) {
      pct = Math.min(100, Math.round((processed / denominator) * 100));
    }
    els.progressBar.style.width = `${pct}%`;
    els.progressTrack.setAttribute('aria-valuenow', String(pct));

    renderLog(state.log || []);
  }

  async function ensureContentScript(tabId) {
    try {
      const pong = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
      if (pong?.ok) return true;
    } catch {
      // Content script not yet injected on this tab
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
      return true;
    } catch {
      return false;
    }
  }

  async function syncFromTab() {
    if (!activeTabId || !onSentPage) return;
    try {
      const state = await chrome.tabs.sendMessage(activeTabId, {
        type: 'GET_STATE',
        rules: readRulesFromInputs(),
      });
      renderState(state);
    } catch {
      els.statusLabel.textContent = 'Reload Sent page to connect';
      els.startBtn.disabled = true;
    }
  }

  async function handleRuleChange() {
    els.customWrapper.hidden = els.ageSelect.value !== 'custom';
    const rules = readRulesFromInputs();
    await saveRules(rules);
    await syncFromTab();
  }

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type !== 'RUN_UPDATE') return;
    if (sender?.tab && activeTabId && sender.tab.id !== activeTabId) return;
    renderState(message.state);
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const saved = await loadSavedRules();
    applyRulesToInputs(saved);

    els.closeBtn.addEventListener('click', () => window.close());
    els.sortSelect.addEventListener('change', handleRuleChange);
    els.ageSelect.addEventListener('change', handleRuleChange);
    els.customInput.addEventListener('input', handleRuleChange);
    els.maxLimitInput.addEventListener('input', handleRuleChange);

    els.openSentBtn.addEventListener('click', async () => {
      if (activeTabId) {
        await chrome.tabs.update(activeTabId, { url: SENT_URL });
      } else {
        await chrome.tabs.create({ url: SENT_URL });
      }
      window.close();
    });

    els.startBtn.addEventListener('click', async () => {
      if (!activeTabId || !onSentPage) return;
      const rules = readRulesFromInputs();
      applyRulesToInputs(rules);
      await saveRules(rules);
      try {
        const state = await chrome.tabs.sendMessage(activeTabId, {
          type: 'START_RUN',
          rules,
        });
        renderState(state);
      } catch {
        els.statusLabel.textContent = 'Reload Sent page to connect';
      }
    });

    els.cancelBtn.addEventListener('click', async () => {
      if (!activeTabId) return;
      try {
        const state = await chrome.tabs.sendMessage(activeTabId, {
          type: 'CANCEL_RUN',
        });
        renderState(state);
      } catch {
        // Ignore if tab closed
      }
    });

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabId = tab?.id ?? null;

    if (!activeTabId || !isSentUrl(tab?.url)) {
      renderOffSentPage();
      return;
    }

    onSentPage = true;
    const ready = await ensureContentScript(activeTabId);
    if (!ready) {
      els.statusLabel.textContent = 'Reload Sent page to connect';
      els.startBtn.disabled = true;
      return;
    }

    try {
      const state = await chrome.tabs.sendMessage(activeTabId, {
        type: 'START_SCAN',
        rules: readRulesFromInputs(),
      });
      renderState(state);
    } catch {
      els.statusLabel.textContent = 'Reload Sent page to connect';
      els.startBtn.disabled = true;
    }
  });
})();
