// ==UserScript==
// @name         qBittorrent Bulk Trackers Manager
// @namespace    https://github.com/
// @version      1.0.1
// @description  Bulk add, remove and replace trackers in qBittorrent WebUI by category, tag, or tracker matching.
// @author       L-at-nnes
// @match        *://*/
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const API_BASE = '/api/v2';
  const PANEL_ID = 'qbt-bulk-trackers-panel';
  const TOGGLE_ID = 'qbt-bulk-trackers-toggle';
  const STYLE_ID = 'qbt-bulk-trackers-style';

  const state = {
    initialized: false,
    torrents: [],
    categories: [],
    tags: [],
    trackerCache: new Map(),
    selectedCategories: new Set(),
    selectedTags: new Set(),
    trackerContains: '',
    dryRun: true,
  };

  function isLikelyQbtWebUI() {
    return (
      document.body &&
      /qBittorrent/i.test(document.title || '')
    );
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function apiGet(path, params = {}) {
    const query = new URLSearchParams(params).toString();
    const endpoint = `${API_BASE}${path}${query ? `?${query}` : ''}`;
    const response = await fetch(endpoint, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
    });

    if (!response.ok) {
      throw new Error(`GET ${path} failed with status ${response.status}`);
    }

    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (_) {
      return text;
    }
  }

  async function apiPost(path, body = {}) {
    const payload = new URLSearchParams();
    Object.entries(body).forEach(([key, value]) => {
      payload.append(key, value ?? '');
    });

    const response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: payload.toString(),
    });

    if (!response.ok) {
      throw new Error(`POST ${path} failed with status ${response.status}`);
    }

    const text = await response.text();
    const normalized = (text || '').trim().toLowerCase();

    if (normalized === 'fails.' || normalized === 'fail' || normalized === 'error') {
      throw new Error(`POST ${path} returned failure: ${text || 'empty response'}`);
    }

    return text;
  }

  function unique(values) {
    return [...new Set(values.filter(Boolean))];
  }

  function parseTrackersInput(value) {
    return unique(
      value
        .split(/\r?\n|\|/)
        .map(v => v.trim())
        .filter(v => /^https?:\/\//i.test(v) || /^udp:\/\//i.test(v) || /^wss?:\/\//i.test(v))
    );
  }

  function chunk(array, size) {
    const out = [];
    for (let i = 0; i < array.length; i += size) {
      out.push(array.slice(i, i + size));
    }
    return out;
  }

  function logMessage(message, type = 'info') {
    const log = document.querySelector('#qbt-bulk-trackers-log');
    if (!log) return;

    const line = document.createElement('div');
    line.className = `qbt-log-line qbt-log-${type}`;
    line.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    log.prepend(line);
  }

  function setSummary(text) {
    const target = document.querySelector('#qbt-bulk-trackers-summary');
    if (!target) return;
    target.textContent = text;
  }

  async function loadCatalog() {
    const [torrents, categoriesObj, tags] = await Promise.all([
      apiGet('/torrents/info'),
      apiGet('/torrents/categories'),
      apiGet('/torrents/tags'),
    ]);

    state.torrents = Array.isArray(torrents) ? torrents : [];
    state.categories = Object.keys(categoriesObj || {}).sort((a, b) => a.localeCompare(b));
    state.tags = (Array.isArray(tags) ? tags : []).sort((a, b) => a.localeCompare(b));

    refreshSelectorsUI();
    await updateTargetSummary();
  }

  async function getTrackersForHash(hash) {
    if (state.trackerCache.has(hash)) {
      return state.trackerCache.get(hash);
    }

    const data = await apiGet('/torrents/trackers', { hash });
    const urls = (Array.isArray(data) ? data : [])
      .map(row => row?.url)
      .filter(url => typeof url === 'string' && !url.startsWith('**'));

    const result = unique(urls);
    state.trackerCache.set(hash, result);
    return result;
  }

  async function getMatchingTorrents() {
    const categoryFilter = state.selectedCategories;
    const tagFilter = state.selectedTags;
    const trackerNeedle = state.trackerContains.trim().toLowerCase();

    let candidates = state.torrents.filter(t => {
      const byCategory = categoryFilter.size === 0 || categoryFilter.has(t.category || '');

      const torrentTags = (t.tags || '')
        .split(',')
        .map(tag => tag.trim())
        .filter(Boolean);
      const byTag =
        tagFilter.size === 0 ||
        torrentTags.some(tag => tagFilter.has(tag));

      return byCategory && byTag;
    });

    if (!trackerNeedle) {
      return candidates;
    }

    const output = [];
    for (const torrent of candidates) {
      const trackers = await getTrackersForHash(torrent.hash);
      if (trackers.some(url => url.toLowerCase().includes(trackerNeedle))) {
        output.push(torrent);
      }
    }

    return output;
  }

  function refreshSelectorsUI() {
    const catSelect = document.querySelector('#qbt-bulk-trackers-categories');
    const tagSelect = document.querySelector('#qbt-bulk-trackers-tags');
    if (!catSelect || !tagSelect) return;

    catSelect.innerHTML = '';
    tagSelect.innerHTML = '';

    state.categories.forEach(category => {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category || '(no category)';
      catSelect.appendChild(option);
    });

    state.tags.forEach(tag => {
      const option = document.createElement('option');
      option.value = tag;
      option.textContent = tag;
      tagSelect.appendChild(option);
    });
  }

  async function updateTargetSummary() {
    try {
      const matches = await getMatchingTorrents();
      setSummary(`${matches.length} targeted torrent(s)`);
    } catch (error) {
      setSummary('Unable to compute current target');
      logMessage(error.message, 'error');
    }
  }

  async function addTrackersToTorrents(torrents, trackers) {
    const urlsPayload = trackers.join('\n');
    const hashGroups = chunk(torrents.map(t => t.hash), 64);

    for (const hashes of hashGroups) {
      try {
        await apiPost('/torrents/addTrackers', {
          hashes: hashes.join('|'),
          urls: urlsPayload,
        });
      } catch (bulkError) {
        logMessage(
          `Bulk add failed on ${hashes.length} torrent(s), fallback to per-torrent mode: ${bulkError.message}`,
          'error'
        );

        for (const hash of hashes) {
          let done = false;

          try {
            await apiPost('/torrents/addTrackers', {
              hashes: hash,
              urls: urlsPayload,
            });
            done = true;
          } catch (_) {
            // Old qB API variants may require singular "hash".
          }

          if (!done) {
            await apiPost('/torrents/addTrackers', {
              hash,
              urls: urlsPayload,
            });
          }

          await sleep(25);
        }
      }

      await sleep(40);
    }
  }

  async function removeTrackersFromTorrents(torrents, trackersToRemove) {
    for (const torrent of torrents) {
      const trackers = await getTrackersForHash(torrent.hash);
      const found = trackers.filter(url =>
        trackersToRemove.some(r => url.toLowerCase().includes(r.toLowerCase()) || url === r)
      );

      if (found.length === 0) {
        continue;
      }

      await apiPost('/torrents/removeTrackers', {
        hash: torrent.hash,
        urls: found.join('|'),
      });

      state.trackerCache.delete(torrent.hash);
      await sleep(30);
    }
  }

  async function replaceTrackersInTorrents(torrents, oldTrackers, newTrackers) {
    await removeTrackersFromTorrents(torrents, oldTrackers);
    await addTrackersToTorrents(torrents, newTrackers);
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${TOGGLE_ID} {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 999999;
        background: #2f2f32;
        color: #e8e8e8;
        border: 1px solid #444;
        border-radius: 8px;
        padding: 10px 12px;
        font: 13px/1.2 'Segoe UI', Tahoma, sans-serif;
        cursor: pointer;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
      }

      #${TOGGLE_ID}:hover {
        background: #3a3a3d;
      }

      #${PANEL_ID} {
        position: fixed;
        top: 20px;
        right: 20px;
        width: 420px;
        max-height: calc(100vh - 40px);
        overflow: auto;
        z-index: 999999;
        background: #202124;
        color: #e6e6e6;
        border: 1px solid #3b3b40;
        border-radius: 10px;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
        font: 13px/1.4 'Segoe UI', Tahoma, sans-serif;
      }

      #${PANEL_ID}.hidden {
        display: none;
      }

      #${PANEL_ID} .qbt-section {
        padding: 12px 14px;
        border-bottom: 1px solid #313138;
      }

      #${PANEL_ID} .qbt-title {
        font-size: 15px;
        font-weight: 600;
        margin-bottom: 8px;
      }

      #${PANEL_ID} label {
        display: block;
        margin-bottom: 6px;
        color: #b8b8bf;
      }

      #${PANEL_ID} select,
      #${PANEL_ID} input,
      #${PANEL_ID} textarea,
      #${PANEL_ID} button {
        width: 100%;
        box-sizing: border-box;
        border-radius: 6px;
        border: 1px solid #414149;
        background: #2a2b30;
        color: #ececec;
        padding: 8px;
        margin-bottom: 10px;
      }

      #${PANEL_ID} select[multiple] {
        min-height: 96px;
      }

      #${PANEL_ID} textarea {
        min-height: 88px;
        resize: vertical;
        font-family: Consolas, monospace;
        font-size: 12px;
      }

      #${PANEL_ID} .qbt-actions {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
      }

      #${PANEL_ID} button {
        cursor: pointer;
      }

      #${PANEL_ID} button:hover {
        background: #34353a;
      }

      #${PANEL_ID} .qbt-primary {
        background: #2e4a78;
        border-color: #4265a3;
      }

      #${PANEL_ID} .qbt-danger {
        background: #5a2d2d;
        border-color: #824242;
      }

      #${PANEL_ID} .qbt-muted {
        color: #a6a6ad;
        font-size: 12px;
      }

      #${PANEL_ID} .qbt-row {
        display: flex;
        gap: 8px;
        align-items: center;
      }

      #${PANEL_ID} .qbt-row input[type='checkbox'] {
        width: auto;
        margin: 0;
      }

      #${PANEL_ID} #qbt-bulk-trackers-log {
        max-height: 180px;
        overflow: auto;
        background: #17181b;
        border: 1px solid #34363c;
        border-radius: 6px;
        padding: 8px;
      }

      #${PANEL_ID} .qbt-log-line {
        font-family: Consolas, monospace;
        margin-bottom: 4px;
        word-break: break-word;
      }

      #${PANEL_ID} .qbt-log-info { color: #c8c8d0; }
      #${PANEL_ID} .qbt-log-error { color: #ff9f9f; }
      #${PANEL_ID} .qbt-log-success { color: #9ce29c; }
    `;

    document.head.appendChild(style);
  }

  function buildPanel() {
    const oldPanel = document.getElementById(PANEL_ID);
    if (oldPanel) oldPanel.remove();
    const oldToggle = document.getElementById(TOGGLE_ID);
    if (oldToggle) oldToggle.remove();

    const toggle = document.createElement('button');
    toggle.id = TOGGLE_ID;
    toggle.textContent = 'Trackers Manager';
    toggle.addEventListener('click', () => {
      const panel = document.getElementById(PANEL_ID);
      panel.classList.toggle('hidden');
    });
    document.body.appendChild(toggle);

    const panel = document.createElement('aside');
    panel.id = PANEL_ID;
    panel.className = 'hidden';
    panel.innerHTML = `
      <div class="qbt-section">
        <div class="qbt-title">qBittorrent Bulk Trackers Manager</div>
        <div id="qbt-bulk-trackers-summary" class="qbt-muted">Loading...</div>
      </div>

      <div class="qbt-section">
        <label for="qbt-bulk-trackers-categories">Categories (multiple selection)</label>
        <select id="qbt-bulk-trackers-categories" multiple></select>

        <label for="qbt-bulk-trackers-tags">Tags (multiple selection)</label>
        <select id="qbt-bulk-trackers-tags" multiple></select>

        <label for="qbt-bulk-trackers-tracker-contains">Filter torrents by tracker contains</label>
        <input id="qbt-bulk-trackers-tracker-contains" type="text" placeholder="Example: tracker.example.org" />

        <button id="qbt-bulk-trackers-refresh" class="qbt-primary">Refresh data</button>
      </div>

      <div class="qbt-section">
        <label for="qbt-bulk-trackers-old">Trackers to remove / replace from (one per line)</label>
        <textarea id="qbt-bulk-trackers-old" placeholder="udp://old-tracker.org:6969/announce"></textarea>

        <label for="qbt-bulk-trackers-new">Trackers to add / replace to (one per line)</label>
        <textarea id="qbt-bulk-trackers-new" placeholder="udp://new-tracker.org:6969/announce"></textarea>

        <div class="qbt-row" style="margin-bottom: 10px;">
          <input id="qbt-bulk-trackers-dry-run" type="checkbox" checked />
          <label for="qbt-bulk-trackers-dry-run" style="margin: 0;">Dry run (preview only, no API changes)</label>
        </div>

        <div class="qbt-actions">
          <button id="qbt-bulk-trackers-btn-add" class="qbt-primary">Add</button>
          <button id="qbt-bulk-trackers-btn-remove" class="qbt-danger">Remove</button>
          <button id="qbt-bulk-trackers-btn-replace" class="qbt-primary">Replace</button>
        </div>
      </div>

      <div class="qbt-section">
        <div class="qbt-muted" style="margin-bottom: 8px;">Logs</div>
        <div id="qbt-bulk-trackers-log"></div>
      </div>
    `;

    document.body.appendChild(panel);

    wireEvents();
  }

  function selectedValues(selectElement) {
    return new Set(
      Array.from(selectElement.selectedOptions)
        .map(option => option.value)
        .filter(v => v !== '')
    );
  }

  async function executeAction(action) {
    const oldTrackersText = document.querySelector('#qbt-bulk-trackers-old')?.value || '';
    const newTrackersText = document.querySelector('#qbt-bulk-trackers-new')?.value || '';
    const oldTrackers = parseTrackersInput(oldTrackersText);
    const newTrackers = parseTrackersInput(newTrackersText);

    const targetTorrents = await getMatchingTorrents();
    if (targetTorrents.length === 0) {
      logMessage('No matching torrents for current filters', 'error');
      return;
    }

    if (action === 'add' && newTrackers.length === 0) {
      logMessage('Add requires at least one tracker in the New list', 'error');
      return;
    }

    if (action === 'remove' && oldTrackers.length === 0) {
      logMessage('Remove requires at least one tracker in the Old list', 'error');
      return;
    }

    if (action === 'replace' && (oldTrackers.length === 0 || newTrackers.length === 0)) {
      logMessage('Replace requires trackers in both Old and New lists', 'error');
      return;
    }

    const actionLabel = action.toUpperCase();
    logMessage(`${actionLabel} starting on ${targetTorrents.length} torrent(s)`);

    if (state.dryRun) {
      logMessage(
        `Dry run: no change applied. Action=${action}, old=${oldTrackers.length}, new=${newTrackers.length}`,
        'success'
      );
      return;
    }

    try {
      if (action === 'add') {
        await addTrackersToTorrents(targetTorrents, newTrackers);
      } else if (action === 'remove') {
        await removeTrackersFromTorrents(targetTorrents, oldTrackers);
      } else if (action === 'replace') {
        await replaceTrackersInTorrents(targetTorrents, oldTrackers, newTrackers);
      }

      logMessage(`${actionLabel} completed successfully`, 'success');
      state.trackerCache.clear();
      await loadCatalog();
    } catch (error) {
      logMessage(`Action failed: ${error.message}`, 'error');
    }
  }

  function wireEvents() {
    const categorySelect = document.querySelector('#qbt-bulk-trackers-categories');
    const tagSelect = document.querySelector('#qbt-bulk-trackers-tags');
    const trackerInput = document.querySelector('#qbt-bulk-trackers-tracker-contains');
    const refreshButton = document.querySelector('#qbt-bulk-trackers-refresh');
    const dryRunCheckbox = document.querySelector('#qbt-bulk-trackers-dry-run');

    categorySelect?.addEventListener('change', async () => {
      state.selectedCategories = selectedValues(categorySelect);
      await updateTargetSummary();
    });

    tagSelect?.addEventListener('change', async () => {
      state.selectedTags = selectedValues(tagSelect);
      await updateTargetSummary();
    });

    trackerInput?.addEventListener('input', async event => {
      state.trackerContains = event.target.value || '';
      await updateTargetSummary();
    });

    dryRunCheckbox?.addEventListener('change', event => {
      state.dryRun = Boolean(event.target.checked);
      logMessage(`Dry run is now ${state.dryRun ? 'enabled' : 'disabled'}`);
    });

    refreshButton?.addEventListener('click', async () => {
      state.trackerCache.clear();
      await loadCatalog();
      logMessage('Data refreshed', 'success');
    });

    document.querySelector('#qbt-bulk-trackers-btn-add')?.addEventListener('click', () => executeAction('add'));
    document
      .querySelector('#qbt-bulk-trackers-btn-remove')
      ?.addEventListener('click', () => executeAction('remove'));
    document
      .querySelector('#qbt-bulk-trackers-btn-replace')
      ?.addEventListener('click', () => executeAction('replace'));
  }

  async function bootstrap() {
    if (state.initialized) return;

    ensureStyles();
    buildPanel();

    try {
      await loadCatalog();
      logMessage('Ready', 'success');
      state.initialized = true;
    } catch (error) {
      logMessage(`Initialization failed: ${error.message}`, 'error');
      logMessage('Open qBittorrent WebUI first and make sure you are logged in', 'info');
    }
  }

  function waitForDomAndStart() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  function init() {
    if (!isLikelyQbtWebUI()) {
      return;
    }
    bootstrap();
  }

  waitForDomAndStart();
})();
