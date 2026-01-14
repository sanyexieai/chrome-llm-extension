// Context menu management
chrome.runtime.onInstalled.addListener(() => {
  loadMenus();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.menus) loadMenus();
});

async function loadMenus() {
  chrome.contextMenus.removeAll();
  const { menus = [] } = await chrome.storage.sync.get('menus');

  menus.forEach((menu, index) => {
    if (menu.enabled) {
      chrome.contextMenus.create({
        id: `menu-${index}`,
        title: menu.title,
        contexts: ['selection']
      });
    }
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    console.log('[Background] Context menu clicked:', info.menuItemId);
    const { menus = [] } = await chrome.storage.sync.get('menus');
    const index = parseInt(info.menuItemId.split('-')[1]);
    const menu = menus[index];

    if (!menu) {
      console.error('[Background] Menu not found:', index);
      return;
    }

    const selectedText = info.selectionText;
    console.log('[Background] Processing with menu:', menu.title);
    await processContent(selectedText, menu);
  } catch (error) {
    console.error('[Background] Error in context menu handler:', error);
    await logToStorage(`Fatal error: ${error.message}`, 'error');
  }
});

async function logToStorage(message, type = 'info') {
  const { debugEnabled, debugLogs = [] } = await chrome.storage.local.get(['debugEnabled', 'debugLogs']);
  if (!debugEnabled) return;

  const log = {
    timestamp: new Date().toISOString(),
    message,
    type
  };

  debugLogs.push(log);
  if (debugLogs.length > 50) debugLogs.shift();

  await chrome.storage.local.set({ debugLogs });
}

async function processContent(text, menu) {
  const { llmConfig } = await chrome.storage.local.get('llmConfig');
  const { debugEnabled } = await chrome.storage.sync.get('debugEnabled');

  try {
    await logToStorage(`[Context Menu] Processing: "${menu.title}"`, 'info');
    await logToStorage(`Selected text: ${text.substring(0, 100)}...`, 'info');

    // Process with LLM
    await logToStorage(`Calling LLM API: ${llmConfig.endpoint}`, 'info');
    const processedContent = await callLLM(text, menu.prompt, llmConfig);
    await logToStorage(`LLM response received: ${processedContent.substring(0, 100)}...`, 'success');

    // Send to destination
    await logToStorage(`Sending to ${menu.action}...`, 'info');
    switch (menu.action) {
      case 'notion':
        await sendToNotion(processedContent, menu.notionConfig);
        break;
      case 'blog':
        await publishToBlog(processedContent, menu.blogConfig);
        break;
      case 'api':
        await sendToAPI(processedContent, menu.apiConfig);
        break;
    }

    await logToStorage(`Successfully sent to ${menu.action}`, 'success');

    // Show detailed notification
    const notifMessage = [
      `✅ Processed via ${menu.action}`,
      `📝 Input: ${text.substring(0, 50)}...`,
      `🤖 Output: ${processedContent.substring(0, 50)}...`,
      `💡 Open extension to see full logs`
    ].join('\n');

    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon.png',
      title: '✅ Success',
      message: notifMessage
    });
  } catch (error) {
    await logToStorage(`Error: ${error.message}`, 'error');
    await logToStorage(`Stack: ${error.stack}`, 'error');

    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon.png',
      title: '❌ Error',
      message: `${error.message}\n\n💡 Open extension to see full error details`
    });
  }
}

async function callLLM(text, prompt, config) {
  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) {
    headers['Authorization'] = `Bearer ${config.apiKey}`;
  }

  const response = await fetch(config.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: text }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`LLM API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

async function sendToNotion(content, config) {
  const response = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.token}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    body: JSON.stringify({
      parent: { database_id: config.databaseId },
      properties: {
        title: { title: [{ text: { content: content.substring(0, 100) } }] },
        content: { rich_text: [{ text: { content } }] }
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Notion API error: ${response.status}`);
  }
}

async function publishToBlog(content, config) {
  const response = await fetch(config.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      title: content.split('\n')[0],
      content: content,
      status: 'publish'
    })
  });

  if (!response.ok) {
    throw new Error(`Blog API error: ${response.status}`);
  }
}

async function sendToAPI(content, config) {
  const response = await fetch(config.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...config.headers
    },
    body: JSON.stringify({ content })
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }
}
