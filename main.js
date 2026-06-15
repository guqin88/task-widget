const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, AlignmentType, ImageRun } = require('docx');


// HTTP request helper (avoids Undici headersTimeout issue with fetch)
function httpRequest(url, options, body, timeoutMs) {
  return new Promise(function(resolve, reject) {
    var mod = url.startsWith('https') ? https : http;
    var parsedUrl = new URL(url);
    var reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (url.startsWith('https') ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: options.method || 'POST',
      headers: options.headers || {},
      timeout: timeoutMs || 300000
    };
    var req = mod.request(reqOptions, function(res) {
      var chunks = [];
      res.on('data', function(c) { chunks.push(c); });
      res.on('end', function() {
        var data = Buffer.concat(chunks).toString('utf-8');
        resolve({ statusCode: res.statusCode, data: data });
      });
    });
    req.on('error', function(e) { reject(e); });
    req.on('timeout', function() { req.destroy(); reject(new Error('Request timeout')); });
    if (body) req.write(body);
    req.end();
  });
}

const DATA_PATH = path.join(app.getPath('userData'), 'task-widget-tasks.json');

function loadData() {
  try {
    if (fs.existsSync(DATA_PATH)) {
      const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
      if (!data.projects) data.projects = [];
      return data;
    }
  } catch (e) { console.error('Load error:', e); }
  return { tasks: [], categories: ['工作', '个人', '健康'], projects: [] };
}

function saveData(data) {
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 420,
    height: 660,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    minWidth: 340,
    minHeight: 300,
    visibleOnAllWorkspaces: true,
    fullscreenable: false,
    skipTaskbar: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile('index.html');
  return win;
}

let win = null;

app.whenReady().then(() => {
  win = createWindow();
  
  ipcMain.handle('get-tasks', () => loadData().tasks);
  ipcMain.handle('create-task', (_, input) => {
    const data = loadData();
    const task = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      ...input,
      status: input.status || 'Todo',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    data.tasks.push(task);
    saveData(data);
    return task;
  });
  ipcMain.handle('update-task', (_, { id, ...updates }) => {
    const data = loadData();
    const idx = data.tasks.findIndex(t => t.id === id);
    if (idx === -1) throw new Error('Task not found');
    Object.assign(data.tasks[idx], updates, { updatedAt: new Date().toISOString() });
    saveData(data);
    return data.tasks[idx];
  });
  ipcMain.handle('delete-task', (_, id) => {
    const data = loadData();
    data.tasks = data.tasks.filter(t => t.id !== id);
    saveData(data);
  });
  ipcMain.handle('toggle-task', (_, id) => {
    const data = loadData();
    const task = data.tasks.find(t => t.id === id);
    if (!task) throw new Error('Task not found');
    task.status = task.status === 'Done' ? 'Todo' : 'Done';
    task.updatedAt = new Date().toISOString();
    saveData(data);
    return task;
  });
  ipcMain.handle('export-json', () => {
    const data = loadData();
    return { content: JSON.stringify(data.tasks, null, 2), filename: `tasks-${new Date().toISOString().slice(0,10)}.json` };
  });
  // DOCX 导出
  ipcMain.handle('export-docx', async (event, reportData) => {
    const browserWin = BrowserWindow.fromWebContents(event.sender);
    if (!browserWin) throw new Error('Window not found');
    const { filePath } = await dialog.showSaveDialog(browserWin, {
      defaultPath: `report-${new Date().toISOString().slice(0, 10)}.docx`,
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (!filePath) return { success: false, reason: 'cancelled' };
    const { title, dateRange, sections, chartImages } = reportData;
    var chartMap = {};
    if (chartImages && chartImages.length > 0) {
      chartImages.forEach(function(c) { chartMap[c.sectionId] = c.imageBuffer; });
    }
    const children = [];
    children.push(new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 36 })], alignment: AlignmentType.CENTER, spacing: { after: 100 } }));
    if (dateRange) {
      children.push(new Paragraph({ children: [new TextRun({ text: dateRange, size: 20, color: '888888' })], alignment: AlignmentType.CENTER, spacing: { after: 400 } }));
    }
    sections.forEach((section) => {
      children.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true, size: 24 })], spacing: { before: 300, after: 200 } }));
      if (section.type === 'auto_table' && section.data && section.data.length > 0) {
        const headerRow = new TableRow({
          tableHeader: true,
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '指标', bold: true })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '数值', bold: true })] })] })
          ]
        });
        const dataRows = section.data.map(row => new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: row.label })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(row.value) })] })] })
          ]
        }));
        children.push(new Table({ rows: [headerRow, ...dataRows] }));
      } else if (section.type === 'auto_list' && section.data) {
        const d = section.data;
        let listText = '';
        if (d.completed && d.completed.length > 0) {
          listText += `已完成 (${d.completed.length} 项):\n`;
          d.completed.forEach(t => listText += `  ✓ ${t.title}\n`);
        }
        if (d.inProgress && d.inProgress.length > 0) {
          listText += `\n进行中 (${d.inProgress.length} 项):\n`;
          d.inProgress.forEach(t => listText += `  ◉ ${t.title}\n`);
        }
        if (d.pending && d.pending.length > 0) {
          listText += `\n未开始 (${d.pending.length} 项):\n`;
          d.pending.forEach(t => listText += `  ○ ${t.title}\n`);
        }
        children.push(new Paragraph({
          children: [new TextRun({ text: listText || '暂无任务数据', size: 20 })],
          spacing: { after: 200 }
        }));
      } else if (section.type === 'auto_suggest') {
        let suggestText = '';
        if (section.aiContent && typeof section.aiContent === 'string') {
          suggestText = section.aiContent;
        } else if (section.data && section.data.length > 0) {
          suggestText = '建议关注的任务:\n';
          section.data.forEach(function(t) { suggestText += '  • ' + t.title + (t.dueDate ? ' (截止: ' + t.dueDate + ')' : '') + '\n'; });
        }
        if (suggestText) {
          children.push(new Paragraph({
            children: [new TextRun({ text: suggestText, size: 20 })],
            spacing: { after: 200 }
          }));
        }
      } else {
        var docxContent = section.data || section.aiContent || section.placeholder || '';
        if (typeof docxContent === 'string' && docxContent.length > 0) {
          children.push(new Paragraph({
            children: [new TextRun({ text: docxContent, size: 20 })],
            spacing: { after: 200 }
          }));
        }
      }
      // After section content, embed matching chart image if available
      var sectionChartId = null;
      if (section.id.indexOf('kpi') >= 0 || section.id.indexOf('progress') >= 0) {
        sectionChartId = 'progress';
      } else if (section.id.indexOf('type_dist') >= 0) {
        sectionChartId = 'type';
      } else if (section.id.indexOf('trend') >= 0) {
        sectionChartId = 'trend';
      }
      if (sectionChartId && chartMap[sectionChartId] && chartMap[sectionChartId].length > 0) {
        var imgBuffer = Buffer.from(chartMap[sectionChartId]);
        children.push(new Paragraph({
          children: [
            new ImageRun({
              data: imgBuffer,
              type: 'png',
              transformation: { width: 4800000, height: 2880000 }
            })
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 200 }
        }));
      }
    });
    const doc = new Document({ sections: [{ children }] });
    const buffer = await Packer.toBuffer(doc);
    fs.writeFileSync(filePath, buffer);
    return { success: true, filePath };
  });

  // 导出任务清单表格版（不经过 AI）
  ipcMain.handle('export-task-table', async (event, { tasks, dateRange }) => {
    const browserWin = BrowserWindow.fromWebContents(event.sender);
    if (!browserWin) throw new Error('Window not found');
    const { filePath } = await dialog.showSaveDialog(browserWin, {
      defaultPath: `tasks-${new Date().toISOString().slice(0, 10)}.docx`,
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (!filePath) return { success: false, reason: 'cancelled' };
    
    const children = [];
    children.push(new Paragraph({
      children: [new TextRun({ text: '任务清单', bold: true, size: 36 })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 }
    }));
    if (dateRange) {
      children.push(new Paragraph({
        children: [new TextRun({ text: dateRange, size: 20, color: '888888' })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 }
      }));
    }
    
    // Header row
    const headerRow = new TableRow({
      tableHeader: true,
      children: [
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '任务名称', bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '优先级', bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '状态', bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '分类', bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '截止日期', bold: true })] })] }),
      ]
    });
    
    const dataRows = (tasks || []).map(function(t) {
      var statusLabel = t.status === 'Done' ? '已完成' : t.status === 'Doing' ? '进行中' : '未开始';
      return new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t.title || '' })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t.priority || '' })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: statusLabel })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t.category || '' })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: t.dueDate || '' })] })] }),
        ]
      });
    });
    
    children.push(new Table({ rows: [headerRow, ...dataRows] }));
    const doc = new Document({ sections: [{ children }] });
    const buffer = await Packer.toBuffer(doc);
    fs.writeFileSync(filePath, buffer);
    return { success: true, filePath };
  });
  
  // PDF 导出
  ipcMain.handle('export-pdf', async (event) => {
    const browserWin = BrowserWindow.fromWebContents(event.sender);
    if (!browserWin) throw new Error('Window not found');
    const pdfBuffer = await browserWin.webContents.printToPDF({
      printBackground: true
    });
    const { filePath } = await dialog.showSaveDialog(browserWin, {
      defaultPath: `report-${new Date().toISOString().slice(0, 10)}.pdf`,
      filters: [{ name: 'PDF 文件', extensions: ['pdf'] }]
    });
    if (!filePath) return { success: false, reason: 'cancelled' };
    fs.writeFileSync(filePath, pdfBuffer);
    return { success: true, filePath };
  });
  ipcMain.handle('set-window-size', (_, { width, height }) => {
    win.setSize(width, height);
  });
  ipcMain.on('minimize-window', () => win?.minimize());
  ipcMain.on('maximize-window', () => {
    if (win?.isMaximized()) win.unmaximize();
    else win?.maximize();
  });
 ipcMain.handle('get-report-templates', () => {
   return JSON.parse(fs.readFileSync(path.join(__dirname, 'report-templates.json'), 'utf-8'));
 });
  // AI 配置
  const AI_CONFIG_PATH = path.join(app.getPath('userData'), 'ai-config.json');

  function loadAIConfig() {
    try {
      if (fs.existsSync(AI_CONFIG_PATH)) {
        return JSON.parse(fs.readFileSync(AI_CONFIG_PATH, 'utf-8'));
      }
    } catch(e) { console.error('Load config error:', e); }
    return { aiProvider: '', aiEndpoint: '', aiApiKey: '', aiModel: '', aiEnabled: false };
  }

  ipcMain.handle('get-ai-config', () => loadAIConfig());

  ipcMain.handle('save-ai-config', (_, config) => {
    fs.writeFileSync(AI_CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
    return { success: true };
  });

  ipcMain.handle('test-ai-connection', async (_, { endpoint, apiKey, model }) => {
    try {
      // Auto-add http:// if missing
      if (endpoint && !endpoint.startsWith('http://') && !endpoint.startsWith('https://')) {
        endpoint = 'http://' + endpoint;
      }
      var body = JSON.stringify({
        model: model || 'deepseek-chat',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 10
      });
      var result = await httpRequest(endpoint + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': apiKey ? 'Bearer ' + apiKey : ''
        }
      }, body, 10000);
      if (result.statusCode !== 200) {
        return { success: false, error: 'HTTP ' + result.statusCode + ': ' + result.data.substring(0,100) };
      }
      return { success: true };
    } catch(e) {
      var errMsg = e.message || String(e);
      if (e.cause) errMsg += " (cause: " + e.cause + ")";
      if (e.code) errMsg += " (code: " + e.code + ")";
      if (e.name && e.name !== "Error") errMsg += " (type: " + e.name + ")";
      return { success: false, error: errMsg };
    }
  });

  ipcMain.handle('call-ai-report', async (event, { endpoint, apiKey, model, systemPrompt, userPrompt }) => {
    try {
      // Auto-add http:// if missing
      if (endpoint && !endpoint.startsWith('http://') && !endpoint.startsWith('https://')) {
        endpoint = 'http://' + endpoint;
      }
      if (!model) model = 'deepseek-chat';
      var isLocalEndpoint = endpoint && (endpoint.indexOf('localhost') >= 0 || endpoint.indexOf('127.0.0.1') >= 0);
      var timeoutMs = isLocalEndpoint ? 600000 : 120000;
      var body = JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.85,
        max_tokens: 4096
      });
      var result = await httpRequest(endpoint + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': apiKey ? 'Bearer ' + apiKey : ''
        }
      }, body, timeoutMs);
      if (result.statusCode !== 200) {
        throw new Error('HTTP ' + result.statusCode + ': ' + result.data.substring(0,200));
      }
      var data = JSON.parse(result.data);
      return { success: true, content: data.choices[0].message.content };
    } catch(e) {
      var errMsg = e.message || String(e);
      if (e.cause) errMsg += " (cause: " + e.cause + ")";
      if (e.code) errMsg += " (code: " + e.code + ")";
      if (e.name && e.name !== "Error") errMsg += " (type: " + e.name + ")";
      return { success: false, error: errMsg };
    }
  });

 ipcMain.on('close-window', () => {
   win?.hide();
 });
  
  // === 项目管理 IPC ===
  ipcMain.handle('get-projects', () => {
    const data = loadData();
    return data.projects || [];
  });

  ipcMain.handle('create-project', (_, input) => {
    const data = loadData();
    const project = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      category: '工作',
      name: input.name || '',
      type: input.type || '',
      client: input.client || '',
      status: input.status || '待实施',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      subItems: [],
    };
    data.projects.push(project);
    saveData(data);
    return project;
  });

  ipcMain.handle('update-project', (_, { id, ...updates }) => {
    const data = loadData();
    const idx = data.projects.findIndex(p => p.id === id);
    if (idx === -1) throw new Error('Project not found');
    Object.assign(data.projects[idx], updates, { updatedAt: new Date().toISOString() });
    saveData(data);
    return data.projects[idx];
  });

  ipcMain.handle('delete-project', (_, id) => {
    const data = loadData();
    data.projects = data.projects.filter(p => p.id !== id);
    data.tasks.forEach(t => {
      if (t.projectId === id) { t.projectId = null; t.subItemId = null; }
    });
    saveData(data);
  });

  ipcMain.handle('add-sub-item', (_, { projectId, name }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    const subItem = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, phases: [] };
    project.subItems.push(subItem);
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return { project, subItem };
  });

  ipcMain.handle('update-sub-item', (_, { projectId, subItemId, name }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    const subItem = project.subItems.find(s => s.id === subItemId);
    if (!subItem) throw new Error('SubItem not found');
    subItem.name = name;
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return { project, subItem };
  });

  ipcMain.handle('delete-sub-item', (_, { projectId, subItemId }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    project.subItems = project.subItems.filter(s => s.id !== subItemId);
    data.tasks.forEach(t => {
      if (t.subItemId === subItemId) { t.subItemId = null; }
    });
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return project;
  });

  ipcMain.handle('add-phase', (_, { projectId, subItemId, name, startDate, endDate, status }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    const subItem = project.subItems.find(s => s.id === subItemId);
    if (!subItem) throw new Error('SubItem not found');
    const phase = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name, startDate: startDate || null, endDate: endDate || null,
      status: status || 'pending'
    };
    subItem.phases.push(phase);
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return { project, phase };
  });

  ipcMain.handle('update-phase', (_, { projectId, subItemId, phaseId, name, startDate, endDate, status }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    const subItem = project.subItems.find(s => s.id === subItemId);
    if (!subItem) throw new Error('SubItem not found');
    const phase = subItem.phases.find(p => p.id === phaseId);
    if (!phase) throw new Error('Phase not found');
    if (name !== undefined) phase.name = name;
    if (startDate !== undefined) phase.startDate = startDate;
    if (endDate !== undefined) phase.endDate = endDate;
    if (status !== undefined) phase.status = status;
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return { project, phase };
  });

  ipcMain.handle('delete-phase', (_, { projectId, subItemId, phaseId }) => {
    const data = loadData();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error('Project not found');
    const subItem = project.subItems.find(s => s.id === subItemId);
    if (!subItem) throw new Error('SubItem not found');
    subItem.phases = subItem.phases.filter(p => p.id !== phaseId);
    project.updatedAt = new Date().toISOString();
    saveData(data);
    return project;
  });

  app.on('activate', () => {
    if (win) { win.show(); win.focus(); }
    else win = createWindow();
  });
});



app.on('window-all-closed', () => {});

// Keep app running as background widget after close button
app.dock?.show();
