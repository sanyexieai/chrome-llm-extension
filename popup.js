let editingIndex = -1;
let debugEnabled = false;

// Debug logger
function debugLog(message, type = 'info') {
  if (!debugEnabled) return;
  const console = document.getElementById('debugConsole');
  const timestamp = new Date().toLocaleTimeString();
  const pre = document.createElement('pre');
  pre.className = type;
  pre.textContent = `[${timestamp}] ${message}`;
  console.appendChild(pre);
  console.scrollTop = console.scrollHeight;

  while (console.children.length > 50) {
    console.removeChild(console.firstChild);
  }
}

// Load debug state and logs
chrome.storage.sync.get('debugEnabled', ({ debugEnabled: enabled = false }) => {
  debugEnabled = enabled;
  document.getElementById('debugToggle').checked = enabled;
  document.getElementById('debugConsole').style.display = enabled ? 'block' : 'none';
  if (enabled) loadLogs();
});

// Load logs from storage
async function loadLogs() {
  const { debugLogs = [] } = await chrome.storage.local.get('debugLogs');
  const console = document.getElementById('debugConsole');
  console.innerHTML = '';
  debugLogs.forEach(log => {
    const pre = document.createElement('pre');
    pre.className = log.type;
    const time = new Date(log.timestamp).toLocaleTimeString();
    pre.textContent = `[${time}] ${log.message}`;
    console.appendChild(pre);
  });
  console.scrollTop = console.scrollHeight;
}

// Listen for log updates
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.debugLogs && debugEnabled) {
    loadLogs();
  }
});

// Toggle debug
document.getElementById('debugToggle').addEventListener('change', (e) => {
  debugEnabled = e.target.checked;
  chrome.storage.sync.set({ debugEnabled });
  document.getElementById('debugConsole').style.display = debugEnabled ? 'block' : 'none';
  if (debugEnabled) {
    loadLogs();
    debugLog('Debug mode enabled', 'info');
  }
});

// Load LLM config
chrome.storage.sync.get('llmConfig', ({ llmConfig = {} }) => {
  document.getElementById('llmEndpoint').value = llmConfig.endpoint || '';
  document.getElementById('llmApiKey').value = llmConfig.apiKey || '';
  document.getElementById('llmModel').value = llmConfig.model || '';
});

// Save LLM config
document.getElementById('saveLLM').addEventListener('click', async () => {
  const config = {
    endpoint: document.getElementById('llmEndpoint').value,
    apiKey: document.getElementById('llmApiKey').value,
    model: document.getElementById('llmModel').value
  };
  await chrome.storage.sync.set({ llmConfig: config });
  await chrome.storage.local.set({ llmConfig: config }); // Also save to local for immediate access
  debugLog('LLM config saved: ' + JSON.stringify({...config, apiKey: '***'}), 'success');
  alert('✅ LLM configuration saved!');
});

// Test LLM connection
document.getElementById('testLLM').addEventListener('click', async () => {
  debugLog('Testing LLM connection...', 'info');
  const { llmConfig } = await chrome.storage.local.get('llmConfig');

  debugLog('Retrieved config: ' + JSON.stringify({...llmConfig, apiKey: llmConfig?.apiKey ? '***' : 'missing'}), 'info');

  if (!llmConfig?.endpoint) {
    debugLog('Missing LLM endpoint', 'error');
    alert('❌ Please configure LLM endpoint first');
    return;
  }

  try {
    const response = await fetch(llmConfig.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${llmConfig.apiKey}`
      },
      body: JSON.stringify({
        model: llmConfig.model,
        messages: [{ role: 'user', content: 'Hello' }],
        max_tokens: 10
      })
    });

    if (response.ok) {
      debugLog('LLM connection successful', 'success');
      alert('✅ Connection successful!');
    } else {
      const error = await response.text();
      debugLog('LLM connection failed: ' + error, 'error');
      alert('❌ Connection failed: ' + response.status);
    }
  } catch (error) {
    debugLog('LLM connection error: ' + error.message, 'error');
    alert('❌ Error: ' + error.message);
  }
});

// Load menus
loadMenus();

async function loadMenus() {
  debugLog('Loading menus...', 'info');
  const { menus = [] } = await chrome.storage.sync.get('menus');
  const list = document.getElementById('menuList');
  list.innerHTML = '';

  if (menus.length === 0) {
    list.innerHTML = '<p class="empty-state">No menus configured yet</p>';
    return;
  }

  menus.forEach((menu, index) => {
    const div = document.createElement('div');
    div.className = `menu-item ${menu.enabled ? '' : 'disabled'}`;

    const badgeClass = menu.action === 'notion' ? 'badge-notion' :
                       menu.action === 'blog' ? 'badge-blog' : 'badge-api';

    div.innerHTML = `
      <div>
        <strong>${menu.title}</strong>
        <span class="badge ${badgeClass}">${menu.action.toUpperCase()}</span>
      </div>
      <div class="actions">
        <button class="btn-secondary" onclick="editMenu(${index})">✏️ Edit</button>
        <button class="btn-${menu.enabled ? 'secondary' : 'success'}" onclick="toggleMenu(${index})">
          ${menu.enabled ? '⏸️ Disable' : '▶️ Enable'}
        </button>
        <button class="btn-danger" onclick="deleteMenu(${index})">🗑️ Delete</button>
      </div>
    `;
    list.appendChild(div);
  });
  debugLog(`Loaded ${menus.length} menus`, 'success');
}

window.editMenu = (index) => {
  chrome.storage.sync.get('menus', ({ menus = [] }) => {
    const menu = menus[index];
    editingIndex = index;

    document.getElementById('menuTitle').value = menu.title;
    document.getElementById('menuPrompt').value = menu.prompt;
    document.getElementById('menuAction').value = menu.action;

    showActionConfig(menu.action);

    if (menu.action === 'notion') {
      document.getElementById('notionToken').value = menu.notionConfig?.token || '';
      document.getElementById('notionDb').value = menu.notionConfig?.databaseId || '';
    } else if (menu.action === 'blog') {
      document.getElementById('blogEndpoint').value = menu.blogConfig?.endpoint || '';
      document.getElementById('blogApiKey').value = menu.blogConfig?.apiKey || '';
    } else if (menu.action === 'api') {
      document.getElementById('apiEndpoint').value = menu.apiConfig?.endpoint || '';
      document.getElementById('apiHeaders').value = JSON.stringify(menu.apiConfig?.headers || {}, null, 2);
    }

    document.getElementById('menuEditor').style.display = 'block';
  });
};

window.toggleMenu = async (index) => {
  const { menus = [] } = await chrome.storage.sync.get('menus');
  menus[index].enabled = !menus[index].enabled;
  await chrome.storage.sync.set({ menus });
  debugLog(`Menu "${menus[index].title}" ${menus[index].enabled ? 'enabled' : 'disabled'}`, 'info');
  loadMenus();
};

window.deleteMenu = async (index) => {
  const { menus = [] } = await chrome.storage.sync.get('menus');
  const title = menus[index].title;
  menus.splice(index, 1);
  await chrome.storage.sync.set({ menus });
  debugLog(`Menu "${title}" deleted`, 'info');
  loadMenus();
};

document.getElementById('addMenu').addEventListener('click', () => {
  editingIndex = -1;
  document.getElementById('menuTitle').value = '';
  document.getElementById('menuPrompt').value = '';
  document.getElementById('menuAction').value = 'notion';
  showActionConfig('notion');
  document.getElementById('menuEditor').style.display = 'block';
});

document.getElementById('menuAction').addEventListener('change', (e) => {
  showActionConfig(e.target.value);
});

function showActionConfig(action) {
  document.getElementById('notionConfig').style.display = action === 'notion' ? 'block' : 'none';
  document.getElementById('blogConfig').style.display = action === 'blog' ? 'block' : 'none';
  document.getElementById('apiConfig').style.display = action === 'api' ? 'block' : 'none';
}

document.getElementById('saveMenu').addEventListener('click', async () => {
  const { menus = [] } = await chrome.storage.sync.get('menus');

  const menu = {
    title: document.getElementById('menuTitle').value,
    prompt: document.getElementById('menuPrompt').value,
    action: document.getElementById('menuAction').value,
    enabled: true
  };

  if (menu.action === 'notion') {
    menu.notionConfig = {
      token: document.getElementById('notionToken').value,
      databaseId: document.getElementById('notionDb').value
    };
  } else if (menu.action === 'blog') {
    menu.blogConfig = {
      endpoint: document.getElementById('blogEndpoint').value,
      apiKey: document.getElementById('blogApiKey').value
    };
  } else if (menu.action === 'api') {
    menu.apiConfig = {
      endpoint: document.getElementById('apiEndpoint').value,
      headers: JSON.parse(document.getElementById('apiHeaders').value || '{}')
    };
  }

  if (editingIndex >= 0) {
    menus[editingIndex] = menu;
    debugLog(`Menu "${menu.title}" updated`, 'success');
  } else {
    menus.push(menu);
    debugLog(`Menu "${menu.title}" created`, 'success');
  }

  await chrome.storage.sync.set({ menus });
  document.getElementById('menuEditor').style.display = 'none';
  loadMenus();
});

document.getElementById('cancelMenu').addEventListener('click', () => {
  document.getElementById('menuEditor').style.display = 'none';
});
