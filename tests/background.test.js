// Service worker tests: the indexing slot and the message surface.
//
// The slot tests guard against a real failure: after a missed six-hour alarm,
// chrome fired the alarm and onStartup in the same tick, both checks started a
// job, and the loser's "Индексация уже выполняется" path wiped the winner's job
// record and raised an error badge ("!") that no finish message could clear.

const DAY_MS = 24 * 60 * 60 * 1000;
const BUSY_MESSAGE = 'Индексация уже выполняется';

// chrome.* calls are cross-process: resolving them on a macrotask keeps the
// interleaving of two starters close to the real service worker.
function defer(value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), 0));
}

function createChromeMock(initialLocal = {}) {
  const local = { ...initialLocal };
  const session = {};
  const sentMessages = [];
  const badgeTexts = [];
  const iconCalls = [];
  const listeners = {
    startup: [],
    installed: [],
    alarm: [],
    message: [],
    storage: [],
  };
  const offscreen = { runningJobId: null, runningForumJobId: null };

  function emitStorage(changes) {
    if (!Object.keys(changes).length) return;
    listeners.storage.forEach((listener) => listener(changes, 'local'));
  }

  function storageArea(data) {
    return {
      get(keys) {
        let result;

        if (keys === undefined || keys === null) {
          result = { ...data };
        } else if (typeof keys === 'string') {
          result = Object.prototype.hasOwnProperty.call(data, keys)
            ? { [keys]: data[keys] }
            : {};
        } else if (Array.isArray(keys)) {
          result = {};
          keys.forEach((key) => {
            if (Object.prototype.hasOwnProperty.call(data, key)) {
              result[key] = data[key];
            }
          });
        } else {
          result = { ...keys };
          Object.keys(keys).forEach((key) => {
            if (key in data) result[key] = data[key];
          });
        }

        return defer(result);
      },

      set(values) {
        const changes = {};
        Object.keys(values).forEach((key) => {
          changes[key] = { oldValue: data[key], newValue: values[key] };
          data[key] = values[key];
        });
        if (data === local) emitStorage(changes);
        return defer(undefined);
      },

      remove(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        const changes = {};
        list.forEach((key) => {
          if (key in data) {
            changes[key] = { oldValue: data[key] };
            delete data[key];
          }
        });
        if (data === local) emitStorage(changes);
        return defer(undefined);
      },

      getBytesInUse(key) {
        return defer(String(data[key] || '').length);
      },
    };
  }

  function route(message) {
    if (message.target !== 'offscreen') return { ok: true };

    if (message.action === 'startIndex') {
      if (offscreen.runningJobId) return { error: BUSY_MESSAGE };
      offscreen.runningJobId = message.jobId;
      return { started: true };
    }

    if (message.action === 'pingIndex') {
      return {
        running: Boolean(offscreen.runningJobId),
        jobId: offscreen.runningJobId,
      };
    }

    if (message.action === 'startForumIndex') {
      if (offscreen.runningForumJobId) return { error: BUSY_MESSAGE };
      offscreen.runningForumJobId = message.jobId;
      return { started: true };
    }

    if (message.action === 'pingForumIndex') {
      return {
        running: Boolean(offscreen.runningForumJobId),
        jobId: offscreen.runningForumJobId,
      };
    }

    if (message.action === 'cancelIndex') {
      return { cancelled: Boolean(offscreen.runningJobId) };
    }

    if (message.action === 'cancelForumIndex') {
      return { cancelled: Boolean(offscreen.runningForumJobId) };
    }

    return { ok: true };
  }

  const chrome = {
    runtime: {
      id: 'test-extension',
      lastError: undefined,
      getManifest: () => ({ version: '1.8.0' }),
      getURL: (file) => `chrome-extension://test-extension/${file}`,
      sendMessage(message, callback) {
        sentMessages.push(message);
        const reply = route(message);
        if (callback) setTimeout(() => callback(reply), 0);
      },
      onMessage: { addListener: (listener) => listeners.message.push(listener) },
      onInstalled: {
        addListener: (listener) => listeners.installed.push(listener),
      },
      onStartup: { addListener: (listener) => listeners.startup.push(listener) },
    },
    storage: {
      local: storageArea(local),
      session: storageArea(session),
      onChanged: { addListener: (listener) => listeners.storage.push(listener) },
    },
    action: {
      setIcon: ({ path }) => iconCalls.push(path),
      setBadgeText: ({ text }) => badgeTexts.push(text),
      setBadgeBackgroundColor: () => {},
    },
    alarms: {
      create: () => {},
      clear: async () => true,
      onAlarm: { addListener: (listener) => listeners.alarm.push(listener) },
    },
    offscreen: { createDocument: () => defer(undefined) },
    tabs: {
      query: async () => [],
      sendMessage: () => {},
      create: async () => ({}),
    },
    scripting: { executeScript: async () => [{}] },
  };

  return {
    chrome,
    local,
    session,
    sentMessages,
    badgeTexts,
    iconCalls,
    offscreen,
    emitStartup() {
      listeners.startup.forEach((listener) => listener());
    },
    emitAlarm(alarm) {
      listeners.alarm.forEach((listener) => listener(alarm));
    },
    emitMessage(message, sender = {}, respond = () => {}) {
      listeners.message.forEach((listener) => listener(message, sender, respond));
    },
    startCalls() {
      return sentMessages.filter((message) => message.action === 'startIndex');
    },
    listenerCount() {
      return Object.fromEntries(
        Object.entries(listeners).map(([name, list]) => [name, list.length]),
      );
    },
  };
}

function loadBackground(mock) {
  global.chrome = mock.chrome;
  global.importScripts = () => {};
  global.LSJobState = require('../job-state');
  global.LSAutoUpdate = require('../auto-update');
  global.LSForumStorage = {
    clearAll: async () => {},
    deleteTopic: async () => {},
    searchComments: async () => [],
    getStats: async () => ({ comments: 3 }),
    bumpGeneration: async () => {},
  };

  jest.isolateModules(() => {
    require('../background');
  });
}

async function flush(rounds = 12) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function autoIndexStore(extra = {}) {
  return {
    isEnabled: true,
    ls_search_auto_enabled: '1',
    ls_search_full_index_at: '1795000000000',
    ls_search_messages: '[]',
    ls_search_last_indexed_at: String(Date.now() - DAY_MS),
    ...extra,
  };
}

afterEach(() => {
  delete global.chrome;
  delete global.importScripts;
  delete global.LSJobState;
  delete global.LSAutoUpdate;
  delete global.LSForumStorage;
});

test('two start requests in the same tick start a single job', async () => {
  const mock = createChromeMock(autoIndexStore());

  loadBackground(mock);
  await flush();

  expect(mock.listenerCount()).toEqual({
    startup: 1,
    installed: 1,
    alarm: 1,
    message: 1,
    storage: 1,
  });

  // The overdue alarm and onStartup both call startAutoIndex in the same tick;
  // two alarm events model exactly that pair of callers.
  mock.emitAlarm({ name: 'ls-auto-index' });
  mock.emitAlarm({ name: 'ls-auto-index' });
  await flush();

  const starts = mock.startCalls();
  expect(starts).toHaveLength(1);
  expect(mock.badgeTexts).not.toContain('!');
  expect(mock.local.ls_search_auto_meta).toBeUndefined();

  // The winner keeps its record, so its finish message is still recognised.
  expect(mock.session.ls_search_active_job).toEqual(
    expect.objectContaining({ jobId: starts[0].jobId }),
  );

  mock.emitMessage({
    target: 'background',
    action: 'indexFinished',
    jobId: starts[0].jobId,
    result: { messagesCount: 0, errors: [] },
  });
  await flush();

  expect(mock.session.ls_search_active_job).toBeUndefined();
  expect(mock.badgeTexts.at(-1)).toBe('');
  expect(mock.local.ls_search_job_result).toEqual(
    expect.objectContaining({ jobId: starts[0].jobId }),
  );
});

test('the startup check after a missed run starts and finishes one job', async () => {
  const mock = createChromeMock(autoIndexStore());

  loadBackground(mock);
  await flush();

  mock.emitStartup();
  await flush();

  const starts = mock.startCalls();
  expect(starts).toHaveLength(1);
  expect(mock.badgeTexts).not.toContain('!');
});

test('a busy offscreen document is not reported as an indexing error', async () => {
  const mock = createChromeMock(autoIndexStore());
  // A job started before this worker existed: the offscreen document answers
  // our start with "Индексация уже выполняется".
  mock.offscreen.runningJobId = 'previous-job';

  loadBackground(mock);
  await flush();

  mock.emitAlarm({ name: 'ls-auto-index' });
  await flush();

  expect(mock.badgeTexts).not.toContain('!');
  expect(mock.local.ls_search_auto_meta).toBeUndefined();
});

test('a finished job clears a badge left behind by a lost record', async () => {
  const mock = createChromeMock({});

  loadBackground(mock);
  await flush();

  mock.chrome.action.setBadgeText({ text: '!' });

  // The worker no longer knows this job (its record was lost), but the job is
  // over: the error badge must not survive it.
  mock.emitMessage({
    target: 'background',
    action: 'indexFinished',
    jobId: 'forgotten-job',
    result: { messagesCount: 0 },
  });
  await flush();

  expect(mock.badgeTexts.at(-1)).toBe('');
});

test('two quick manual clicks start a single job', async () => {
  const mock = createChromeMock({ isEnabled: true });
  const responses = [];

  loadBackground(mock);
  await flush();

  const respond = (reply) => responses.push(reply);
  mock.emitMessage({ action: 'indexAllSections' }, { tab: { id: 3 } }, respond);
  mock.emitMessage({ action: 'indexAllSections' }, { tab: { id: 3 } }, respond);
  await flush();

  expect(mock.startCalls()).toHaveLength(1);
  expect(responses).toEqual([{ error: BUSY_MESSAGE }]);
  expect(mock.badgeTexts).not.toContain('!');
});

test('manual indexing is refused while the extension is switched off', async () => {
  const mock = createChromeMock({ isEnabled: false });
  const responses = [];

  loadBackground(mock);
  await flush();

  mock.emitMessage({ action: 'indexAllSections' }, { tab: { id: 3 } }, (reply) =>
    responses.push(reply),
  );
  await flush();

  expect(responses).toEqual([{ error: 'Расширение отключено' }]);
  expect(mock.startCalls()).toHaveLength(0);
  expect(mock.badgeTexts).not.toContain('!');
});

test('cancelIndex reports and cancels the running job', async () => {
  const mock = createChromeMock({ isEnabled: true });

  loadBackground(mock);
  await flush();

  mock.emitMessage({ action: 'indexAllSections' }, { tab: { id: 3 } }, () => {});
  await flush();
  expect(mock.startCalls()).toHaveLength(1);

  let reply;
  mock.emitMessage({ action: 'cancelIndex' }, {}, (response) => {
    reply = response;
  });
  await flush();

  expect(reply).toEqual({ cancelled: true });
  expect(
    mock.sentMessages.filter((message) => message.action === 'cancelIndex'),
  ).toHaveLength(1);
});

test('the storage RPC serves extension pages and refuses tabs', async () => {
  const mock = createChromeMock({ isEnabled: true, ls_search_probe: 'value' });
  const responses = [];
  const fromExtensionPage = { id: 'test-extension' };

  loadBackground(mock);
  await flush();

  mock.emitMessage(
    { action: 'lsStorageGet', keys: ['ls_search_probe'] },
    fromExtensionPage,
    (reply) => responses.push(reply),
  );
  await flush();
  expect(responses).toEqual([{ result: { ls_search_probe: 'value' } }]);

  mock.emitMessage(
    { action: 'lsStorageSet', items: { ls_search_probe: 'next' } },
    fromExtensionPage,
    (reply) => responses.push(reply),
  );
  await flush();
  expect(mock.local.ls_search_probe).toBe('next');

  mock.emitMessage(
    { action: 'lsStorageGetBytes', key: 'ls_search_probe' },
    fromExtensionPage,
    (reply) => responses.push(reply),
  );
  await flush();
  expect(responses.at(-1)).toEqual({ result: 4 });

  mock.emitMessage(
    { action: 'lsStorageRemove', keys: ['ls_search_probe'] },
    fromExtensionPage,
    (reply) => responses.push(reply),
  );
  await flush();
  expect(mock.local.ls_search_probe).toBeUndefined();

  mock.emitMessage(
    { action: 'lsStorageGet', keys: ['ls_search_probe'] },
    { id: 'test-extension', tab: { id: 4 } },
    (reply) => responses.push(reply),
  );
  await flush();
  expect(responses.at(-1)).toEqual({
    error: 'Storage RPC is only available to extension pages',
  });
});

test('forum indexing starts and finishes over the offscreen document', async () => {
  const mock = createChromeMock({ isEnabled: true });
  const responses = [];

  loadBackground(mock);
  await flush();

  mock.emitMessage(
    { action: 'forumStartIndex', postId: '42', mode: 'topic' },
    { tab: { id: 7 } },
    (reply) => responses.push(reply),
  );
  await flush();

  expect(responses).toEqual([{ started: true }]);

  const start = mock.sentMessages.find(
    (message) => message.action === 'startForumIndex',
  );
  expect(start).toEqual(
    expect.objectContaining({ postId: '42', mode: 'topic', source: 'manual' }),
  );

  mock.emitMessage({
    target: 'background',
    action: 'forumIndexFinished',
    jobId: start.jobId,
    result: { comments: 0 },
  });
  await flush();

  expect(mock.session.ls_search_active_job).toBeUndefined();
  expect(mock.local.ls_search_job_result).toEqual(
    expect.objectContaining({ jobId: start.jobId, kind: 'forum' }),
  );
  expect(mock.badgeTexts.at(-1)).toBe('');
});

test('forum RPCs proxy the forum storage', async () => {
  const mock = createChromeMock({ isEnabled: true });
  const responses = [];
  const sender = { id: 'test-extension', tab: { id: 2 } };
  const send = (message) =>
    mock.emitMessage(message, sender, (reply) => responses.push(reply));

  loadBackground(mock);
  await flush();

  send({ action: 'forumStats', postId: '42' });
  await flush();
  send({ action: 'forumSearch', query: 'messi', limit: 5 });
  await flush();
  send({ action: 'forumDeleteTopic', postId: '42' });
  await flush();
  send({ action: 'forumClear' });
  await flush();

  expect(responses).toEqual([
    { result: { comments: 3 } },
    { result: [] },
    { result: true },
    { result: true },
  ]);
});

test('page injection runs once and reports the cached state', async () => {
  const mock = createChromeMock({ isEnabled: true });
  const responses = [];
  let injected = false;
  const sender = { id: 'test-extension', tab: { id: 9 } };

  mock.chrome.scripting.executeScript = async ({ func, files }) => {
    if (func) {
      return [
        {
          result: {
            hasInlineStorage: injected,
            hasInlineUI: injected,
            hasInlinePanelReady: injected,
          },
        },
      ];
    }
    if (Array.isArray(files)) injected = true;
    return [{}];
  };

  loadBackground(mock);
  await flush();

  mock.emitMessage({ action: 'injectDependencies' }, sender, (reply) =>
    responses.push(reply),
  );
  await flush();
  mock.emitMessage({ action: 'injectDependencies' }, sender, (reply) =>
    responses.push(reply),
  );
  await flush();

  expect(responses).toEqual([
    { success: true },
    { success: true, alreadyInjected: true },
  ]);

  mock.emitMessage({ action: 'injectInlinePanel' }, sender, (reply) =>
    responses.push(reply),
  );
  await flush();
  mock.emitMessage({ action: 'injectInlinePanel' }, sender, (reply) =>
    responses.push(reply),
  );
  await flush();

  expect(responses.slice(2)).toEqual([
    { success: true, alreadyInjected: true },
    { success: true, alreadyInjected: true },
  ]);
});

