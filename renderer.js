// === State ===
const state = {
  tasks: [],
  view: 'compact',
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  filter: 'all',
  // 项目管理
  projects: [],
  selectedProjectId: null,
  selectedSubItemId: null,
};

// === Init ===
document.addEventListener('DOMContentLoaded', async () => {
  // Filters
  document.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      renderCompact();
    });
  });

  // Quick add on Enter
  document.getElementById('add-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') quickAdd();
  });

  await loadTasks();
  
  // 任务标题输入框自动调整高度
  var titleInput = document.getElementById('task-title-input');
  if (titleInput) {
    titleInput.addEventListener('input', function() {
      this.style.height = 'auto';
      this.style.height = Math.max(this.scrollHeight, 32) + 'px';
    });
  }
  await loadAIConfig();
  loadReportTemplates();
});

// === Data ===
async function loadTasks() {
  state.tasks = await window.api.getTasks();
  render();
}

async function createTask(title, priority, category, dueDate, status, projectId, subItemId) {
  const task = await window.api.createTask({ title, priority, category, dueDate, status, projectId, subItemId });
  state.tasks.push(task);
  render();
}

async function toggleTask(id) {
  const updated = await window.api.toggleTask(id);
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx >= 0) state.tasks[idx] = updated;
  render();
}

async function deleteTask(id) {
  await window.api.deleteTask(id);
  state.tasks = state.tasks.filter(t => t.id !== id);
  render();
}

async function quickAdd() {
  const input = document.getElementById('add-input');
  const title = input.value.trim();
  if (!title) return;
  await createTask(title, 'P2', '', null, 'Todo', null, null);
  input.value = '';
}

async function confirmAddTask() {
  const title = document.getElementById('task-title-input').value.trim();
  if (!title) return;
  const priority = document.getElementById('task-priority').value;
  const category = document.getElementById('task-category').value.trim();
  const dueDate = document.getElementById('task-due').value || null;
  const editId = document.getElementById('modal-overlay').dataset.editId;
  const projectId = document.getElementById('task-project-select').value || null;
  const subItemId = projectId ? (document.getElementById('task-subitem-select').value || null) : null;
  
  var taskStatus = document.getElementById('task-status').value;
  if (editId) {
    const task = state.tasks.find(t => t.id === editId);
    if (task) {
      const updated = await window.api.updateTask(editId, { title, priority, category, dueDate, status: taskStatus, projectId, subItemId });
      Object.assign(task, updated);
    }
  } else {
    await createTask(title, priority, category, dueDate, taskStatus, projectId, subItemId);
  }
  closeModal();
  render();
}

async function openModal(defaultDate) {
  const overlay = document.getElementById('modal-overlay');
  document.getElementById('task-title-input').value = '';
  document.getElementById('task-priority').value = 'P1';
  document.getElementById('task-category').value = '工作';
  document.getElementById('task-status').value = 'Todo';
  document.getElementById('task-due').value = defaultDate || '';
  document.getElementById('task-project-select').value = '';
  document.getElementById('task-subitem-select').innerHTML = '<option value="">无</option>';
  document.getElementById('task-subitem-select').disabled = true;
  // 加载项目列表
  if (state.projects.length === 0) {
    try { state.projects = await window.api.getProjects(); } catch(e) {}
  }
  populateTaskProjectSelect(null, null);
  overlay.classList.add('active');
  setTimeout(() => document.getElementById('task-title-input').focus(), 50);
}


async function handleExport() {
  const result = await window.api.exportJson();
  const blob = new Blob([result.content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  a.click();
  URL.revokeObjectURL(url);
}

// === View ===
function switchView(view) {
  state.view = view;
  document.getElementById('compact-view').classList.toggle('active', view === 'compact');
  document.getElementById('expanded-view').classList.toggle('active', view === 'expanded');
  render();
  window.api.setWindowSize(view === 'compact' ? 380 : 860, view === 'compact' ? 640 : 760);
}

function render() {
  renderCompact();
  if (state.view === 'expanded') renderExpanded();
}

// === Compact ===
function renderCompact() {
  const filtered = filterTasks(state.tasks, state.filter);
  const done = filtered.filter(t => t.status === 'Done').length;
  const list = document.getElementById('compact-list');
  
  if (filtered.length === 0) {
    list.innerHTML = '<div style="text-align:center;color:#bbb;font-size:12px;padding:20px 0;">暂无任务</div>';
  } else {
    list.innerHTML = filtered.map(t => `
      <div class="task-row" data-id="${t.id}">
        <div class="cb ${t.status === 'Done' ? 'done' : ''}" onclick="toggleTask('${t.id}')"></div>
        <div class="task-info" onclick="openEditModal('${t.id}')">
          <div class="task-title ${t.status === 'Done' ? 'done' : ''}">${esc(t.title)}</div>
          <div class="task-meta">
            <span class="p-dot ${priorityClass(t.priority)}"></span>
            ${t.category ? `<span class="tag">${esc(t.category)}</span>` : ''}
            ${t.dueDate ? `📅 ${formatShortDate(t.dueDate)}` : ''}
          </div>
        </div>
        <span class="task-del" onclick="event.stopPropagation();deleteTask('${t.id}')">✕</span>
      </div>
    `).join('');
  }
  
  document.getElementById('progress-text').textContent = `${done}/${filtered.length} 已完成`;
  document.getElementById('progress-fill').style.width = filtered.length > 0 ? `${(done/filtered.length)*100}%` : '0%';
}

function filterTasks(tasks, filter) {
  const today = new Date().toISOString().slice(0, 10);
  switch (filter) {
    case 'all': return [...tasks].reverse();
    case 'today': return tasks.filter(t => t.dueDate === today).reverse();
    case 'week': {
      const end = new Date(); end.setDate(end.getDate() + 7);
      const endStr = end.toISOString().slice(0, 10);
      return tasks.filter(t => t.dueDate && t.dueDate >= today && t.dueDate <= endStr).reverse();
    }
    case 'high': return tasks.filter(t => t.priority === 'P0' && t.status !== 'Done').reverse();
    default: return [...tasks].reverse();
  }
}

// === Expanded ===
function renderExpanded() {
  try { renderSmallCalendar(); } catch(e) { console.log('renderSmallCalendar error:', e); }
  try { renderTodayStats(); } catch(e) { console.log('renderTodayStats error:', e); }
  try { renderMonthStats(); } catch(e) { console.log('renderMonthStats error:', e); }
  try { renderKeyTasks(); } catch(e) { console.log('renderKeyTasks error:', e); }
  try { renderChart(); } catch(e) { console.log('renderChart error:', e); }
  try { renderBigCalendar(); } catch(e) { console.log('renderBigCalendar error:', e); }
  
  document.getElementById('chart-month-label').textContent = `${state.currentYear}年${state.currentMonth+1}月`;
  document.getElementById('big-month-label').textContent = `${state.currentYear}年${state.currentMonth+1}月`;
}

function renderSmallCalendar() {
  const firstDay = new Date(state.currentYear, state.currentMonth, 1).getDay();
  const daysInMonth = new Date(state.currentYear, state.currentMonth + 1, 0).getDate();
  const today = new Date();
  let html = '<div class="sc-wd">日</div><div class="sc-wd">一</div><div class="sc-wd">二</div><div class="sc-wd">三</div><div class="sc-wd">四</div><div class="sc-wd">五</div><div class="sc-wd">六</div>';
  
  const prev = new Date(state.currentYear, state.currentMonth, 0).getDate();
  for (let p = firstDay - 1; p >= 0; p--) html += `<div class="sc-day other">${prev - p}</div>`;
  
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${state.currentYear}-${String(state.currentMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayTasks = state.tasks.filter(t => t.dueDate === dateStr);
    const isToday = today.getFullYear() === state.currentYear && today.getMonth() === state.currentMonth && today.getDate() === d;
    const hasDone = dayTasks.some(t => t.status === 'Done');
    const hasPending = dayTasks.some(t => t.status !== 'Done');
    const dot = hasDone && !hasPending ? '<div class="sdot sg"></div>' : hasPending ? '<div class="sdot so"></div>' : '';
    html += `<div class="sc-day ${isToday ? 'today' : ''}">${d}${dot}</div>`;
  }
  
  document.getElementById('small-cal-grid').innerHTML = html;
  document.getElementById('cal-month-label').textContent = `${state.currentYear}.${String(state.currentMonth+1).padStart(2,'0')}`;
}

function renderTodayStats() {
  const today = new Date().toISOString().slice(0, 10);
  const dayTasks = state.tasks.filter(t => t.dueDate === today);
  const done = dayTasks.filter(t => t.status === 'Done').length;
  const doing = dayTasks.filter(t => t.status === 'Doing').length;
  const todo = dayTasks.filter(t => t.status === 'Todo').length;
  const total = dayTasks.length || 1;
  
  document.getElementById('today-label').textContent = formatShortDate(today);
  document.getElementById('today-stats').innerHTML = `
    <div class="stat-row"><span class="lbl">已完成</span><div class="bar"><div class="seg sd" style="width:${(done/total)*100}%"></div></div><span class="cnt">${done}</span></div>
    <div class="stat-row"><span class="lbl">进行中</span><div class="bar"><div class="seg si" style="width:${(doing/total)*100}%"></div></div><span class="cnt">${doing}</span></div>
    <div class="stat-row"><span class="lbl">未开始</span><div class="bar"><div class="seg st" style="width:${(todo/total)*100}%"></div></div><span class="cnt">${todo}</span></div>
  `;
}

function renderMonthStats() {
  const prefix = `${state.currentYear}-${String(state.currentMonth+1).padStart(2,'0')}`;
  const monthTasks = state.tasks.filter(t => t.dueDate && t.dueDate.startsWith(prefix));
  const done = monthTasks.filter(t => t.status === 'Done').length;
  const doing = monthTasks.filter(t => t.status === 'Doing').length;
  const todo = monthTasks.filter(t => t.status === 'Todo').length;
  const total = monthTasks.length || 1;
  
  document.getElementById('month-stats').innerHTML = `
    <div class="stat-row"><span class="lbl">已完成</span><div class="bar"><div class="seg sd" style="width:${(done/total)*100}%"></div></div><span class="cnt">${done}</span></div>
    <div class="stat-row"><span class="lbl">进行中</span><div class="bar"><div class="seg si" style="width:${(doing/total)*100}%"></div></div><span class="cnt">${doing}</span></div>
    <div class="stat-row"><span class="lbl">未开始</span><div class="bar"><div class="seg st" style="width:${(todo/total)*100}%"></div></div><span class="cnt">${todo}</span></div>
  `;
}

function renderKeyTasks() {
  const pending = state.tasks.filter(t => t.status !== 'Done' && t.priority !== 'P2').slice(0, 5);
  document.getElementById('key-tasks').innerHTML = pending.length === 0
    ? '<div style="text-align:center;color:#bbb;font-size:10px;padding:8px 0;">暂无重点任务</div>'
    : pending.map(t => `
      <div class="key-item" onclick="toggleTask('${t.id}')">
        <div class="k-cb ${t.status === 'Done' ? 'kd' : ''}"></div>
        <div class="ki"><div class="kt">${esc(t.title)}</div><div class="km">🕐 ${t.dueDate ? formatShortDate(t.dueDate) : '无期限'}${t.category ? ' · ' + esc(t.category) : ''}</div></div>
        <span class="kp ${t.priority === 'P0' ? 'kp0' : 'kp1'}">${t.priority}</span>
      </div>
    `).join('');
}

function renderChart() {
  const daysInMonth = new Date(state.currentYear, state.currentMonth + 1, 0).getDate();
  const today = new Date();
  let html = '';
  html += '<span class="yl yl-100">100%</span><span class="yl yl-50">50%</span><span class="yl yl-0">0</span>';
  
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${state.currentYear}-${String(state.currentMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayTasks = state.tasks.filter(t => t.dueDate === dateStr);
    const done = dayTasks.filter(t => t.status === 'Done').length;
    const rate = dayTasks.length > 0 ? (done / dayTasks.length) * 100 : -1;
    const isToday = today.getFullYear() === state.currentYear && today.getMonth() === state.currentMonth && today.getDate() === d;
    const height = rate >= 0 ? rate : 2;
    const cls = rate >= 80 ? 'b b-g' : rate >= 50 ? 'b b-y' : rate >= 0 ? 'b b-r' : 'b b-e';
    html += `<div class="g"><div class="gw"><div class="${cls}" style="height:${height}%">${rate >= 0 ? `<span class="bv">${Math.round(rate)}%</span>` : ''}</div></div><span class="bl ${isToday ? 'bl-today' : ''}">${d}</span></div>`;
  }
  document.getElementById('chart').innerHTML = html;
  
  // Unfinished cards
  const now = new Date();
  const sevenDaysLater = new Date(); sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);
  const futureStr = sevenDaysLater.toISOString().slice(0, 10);
  const monthPrefix = `${state.currentYear}-${String(state.currentMonth+1).padStart(2,'0')}`;
  
  const monthPending = state.tasks.filter(t => t.dueDate && t.dueDate.startsWith(monthPrefix) && t.status !== 'Done');
  const urgent = monthPending.filter(t => t.dueDate <= futureStr);
  const nonurgent = monthPending.filter(t => t.dueDate > futureStr);
  
  document.getElementById('urgent-count').textContent = urgent.length;
  document.getElementById('nonurgent-count').textContent = nonurgent.length;
  
  if (urgent.length > 0) {
    const nearest = urgent.sort((a,b) => a.dueDate.localeCompare(b.dueDate))[0];
    const daysLeft = Math.ceil((new Date(nearest.dueDate) - now) / (1000*60*60*24));
    document.getElementById('urgent-sub').textContent = daysLeft >= 0 ? `距离最近截止还有 ${daysLeft} 天` : '已过期';
  } else {
    document.getElementById('urgent-sub').textContent = '无紧急任务';
  }
  
  const totalMonth = state.tasks.filter(t => t.dueDate && t.dueDate.startsWith(monthPrefix)).length;
  document.getElementById('nonurgent-sub').textContent = totalMonth > 0 ? `占本月任务的 ${Math.round((nonurgent.length/totalMonth)*100)}%` : '';
}

function renderBigCalendar() {
  const firstDay = new Date(state.currentYear, state.currentMonth, 1).getDay();
  const daysInMonth = new Date(state.currentYear, state.currentMonth + 1, 0).getDate();
  const today = new Date();
  
  let html = '<div class="bwd">日</div><div class="bwd">一</div><div class="bwd">二</div><div class="bwd">三</div><div class="bwd">四</div><div class="bwd">五</div><div class="bwd">六</div>';
  
  const prev = new Date(state.currentYear, state.currentMonth, 0).getDate();
  for (let p = firstDay - 1; p >= 0; p--) html += `<div class="cell other"><div class="cd">${prev - p}</div></div>`;
  
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${state.currentYear}-${String(state.currentMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dayTasks = state.tasks.filter(t => t.dueDate === dateStr);
    const isToday = today.getFullYear() === state.currentYear && today.getMonth() === state.currentMonth && today.getDate() === d;
    
    const items = dayTasks.map(t => {
      const icon = t.status === 'Done' ? 'ii-d' : t.status === 'Doing' ? 'ii-i' : 'ii-p';
      return `<div class="ci"><span class="ii ${icon}"></span><span class="ct">${esc(t.title)}</span></div>`;
    }).join('');
    
    html += `<div class="cell ${isToday ? 'today' : ''}" data-date="${dateStr}" onclick="showDayTasks('${dateStr}')"><div class="cd"><span class="cn">${d}</span></div>${items}</div>`;
  }
  
  const totalCells = firstDay + daysInMonth;
  const remaining = (7 - (totalCells % 7)) % 7;
  for (let n = 1; n <= remaining; n++) {
    html += `<div class="cell other"><div class="cd">${n}</div></div>`;
  }
  
  document.getElementById('big-cal-grid').innerHTML = html;
}

function changeMonth(delta) {
  state.currentMonth += delta;
  if (state.currentMonth < 0) { state.currentMonth = 11; state.currentYear--; }
  if (state.currentMonth > 11) { state.currentMonth = 0; state.currentYear++; }
  if (state.view === 'expanded') renderExpanded();
}

// === Utils ===
function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function priorityClass(p) { return { P0: 'p-h', P1: 'p-m', P2: 'p-l' }[p] || 'p-l'; }
function formatShortDate(d) { return d ? d.slice(5).replace('-', '/') : ''; }

async function openEditModal(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  document.getElementById('task-title-input').value = task.title;
  document.getElementById('task-priority').value = task.priority;
  document.getElementById('task-category').value = task.category || '';
  document.getElementById('task-status').value = task.status || 'Todo';
  document.getElementById('task-due').value = task.dueDate || '';
  // 加载项目列表并回填选择器
  if (state.projects.length === 0) {
    try { state.projects = await window.api.getProjects(); } catch(e) {}
  }
  populateTaskProjectSelect(task.projectId || null, task.subItemId || null);
  document.getElementById('modal-overlay').dataset.editId = id;
  document.getElementById('modal-overlay').classList.add('active');
  document.querySelector('.modal h3').textContent = '编辑任务';
  document.querySelector('.btn-confirm').textContent = '保存';
  setTimeout(() => document.getElementById('task-title-input').focus(), 50);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('active');
  delete document.getElementById('modal-overlay').dataset.editId;
  document.querySelector('.modal h3').textContent = '新增任务';
  document.querySelector('.btn-confirm').textContent = '确认';
}

// === 报告视图 ===
let reportTemplates = [];
let currentReportSections = null;

async function loadReportTemplates() {
  try {
    reportTemplates = await window.api.getReportTemplates();
  } catch(e) {
    console.error('Failed to load report templates:', e);
    reportTemplates = [];
  }
}

function openReportView() {
  document.getElementById('compact-view').classList.remove('active');
  document.getElementById('expanded-view').classList.remove('active');
  document.getElementById('report-view').classList.add('active');

  const sel = document.getElementById('report-template-select');
  if (reportTemplates.length > 0) {
    sel.innerHTML = reportTemplates.map(t =>
      `<option value="${t.id}">${t.icon || ''} ${t.name}</option>`
    ).join('');
  } else {
    sel.innerHTML = '<option value="">暂无模板</option>';
  }

  const now = new Date();
  const start = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const end = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;
  document.getElementById('report-date-start').value = start;
  document.getElementById('report-date-end').value = end;
  currentReportSections = null;
  document.getElementById('btn-export-docx').disabled = true;

  const hint = document.getElementById('report-content');
  if (hint) {
    hint.innerHTML = `
      <div class="report-empty-hint">
        <p>选择模板和报告类型，点击「生成报告」开始</p>
        <p class="sub">系统会自动聚合该时间范围内的任务数据填充报告</p>
      </div>`;
  }
}

function closeReportView() {
  document.getElementById('report-view').classList.remove('active');
  document.getElementById('expanded-view').classList.add('active');
  render();
}

function onTemplateChange() {
  currentReportSections = null;
  document.getElementById('btn-export-docx').disabled = true;
}

function onReportTypeChange() {
  const type = document.getElementById('report-type-select').value;
  const now = new Date();
  let start, end;

  switch (type) {
    case 'weekly': {
      const weekAgo = new Date(now);
      weekAgo.setDate(weekAgo.getDate() - 7);
      start = weekAgo.toISOString().slice(0, 10);
      end = now.toISOString().slice(0, 10);
      break;
    }
    case 'monthly': {
      start = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      end = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;
      break;
    }
    case 'yearly': {
      start = `${now.getFullYear()}-01-01`;
      end = `${now.getFullYear()}-12-31`;
      break;
    }
  }
  document.getElementById('report-date-start').value = start;
  document.getElementById('report-date-end').value = end;
  currentReportSections = null;
  document.getElementById('btn-export-docx').disabled = true;
}

async function generateReport() {
  try {
  var templateId = document.getElementById('report-template-select').value;
  var reportType = document.getElementById('report-type-select').value;
  var startDate = document.getElementById('report-date-start').value;
  var endDate = document.getElementById('report-date-end').value;

  if (!startDate || !endDate) {
    document.getElementById('report-content').innerHTML = '<p style="color:#f66;text-align:center;padding:40px;">请选择日期范围</p>';
    return;
  }

  var template = reportTemplates.find(function(t) { return t.id === templateId; });
  if (!template) {
    document.getElementById('report-content').innerHTML = '<p style="color:#f66;text-align:center;padding:40px;">未找到模板</p>';
    return;
  }

  var config = (template.reportConfigs || []).find(function(c) { return c.reportType === reportType; });
  if (!config || !config.sections) {
    document.getElementById('report-content').innerHTML = '<p style="color:#f66;text-align:center;padding:40px;">未找到该报告类型的配置</p>';
    return;
  }

  // 先用 engine 生成基础数据（auto_table 等结构化数据）
  var sections = window.buildReport(state.tasks, config.sections, startDate, endDate);
  currentReportSections = sections;

  // 检查 AI 是否可用
  var useAI = aiConfig.aiEnabled && aiConfig.aiEndpoint;
  var aiFailed = false;
  var aiErrorMessage = '';
  if (useAI) {
    // 显示加载状态
    document.getElementById('report-content').innerHTML = '' +
      '<div class="report-empty-hint">' +
        '<p>🤖 AI 正在撰写报告...</p>' +
        '' +
      '' +
    '</div>';
    document.getElementById('btn-export-docx').disabled = true;

    // 获取该时间范围内的统计和任务
    var filtered = window.filterTasksByRange(state.tasks, startDate, endDate);
    var stats = window.aggregateStats(filtered);

    // 组装 prompt
    var prompts;
    try {
      prompts = window.buildReportPrompts(template, reportType, filtered, stats);
    } catch(e) {
      console.log('Prompt assembly failed:', e);
      prompts = null;
    }

    if (prompts) {
      var aiPromise = window.api.callAIReport({
        endpoint: aiConfig.aiEndpoint,
        apiKey: aiConfig.aiApiKey,
        model: aiConfig.aiModel,
        systemPrompt: prompts.systemPrompt,
        userPrompt: prompts.userPrompt
      });
      // 根据地址判断是本地还是云端，设置不同超时
      var isLocalEndpoint = aiConfig.aiEndpoint && (aiConfig.aiEndpoint.indexOf('localhost') >= 0 || aiConfig.aiEndpoint.indexOf('127.0.0.1') >= 0);
      var aiTimeoutMs = isLocalEndpoint ? 600000 : 60000;
      var timeoutPromise = new Promise(function(_, reject) {
        setTimeout(function() { reject(new Error('AI request timeout (' + Math.round(aiTimeoutMs/1000) + 's)')); }, aiTimeoutMs);
      });
      var result;
      try {
        result = await Promise.race([aiPromise, timeoutPromise]);
      } catch(e) {
        result = { success: false, error: e.message };
      }

      if (result.success) {
        try {
        // 解析 AI 返回，更新 manual_edit 和 auto_suggest 章节
        var parsed = {};
        var currentTitle = null;
        (result.content || '').split('\n').forEach(function(line) {
          var m = line.match(/^【(.+)】/);
          if (m) {
            currentTitle = m[1];
            parsed[currentTitle] = '';
          } else if (currentTitle && line.trim() !== '---') {
            parsed[currentTitle] = (parsed[currentTitle] || '') + line + '\n';
          }
        });
        
        // 匹配章节并填充
        var matched = false;
        sections.forEach(function(s) {
          if (parsed[s.title] && (s.type === 'manual_edit' || s.type === 'auto_suggest')) {
            if (s.type === 'auto_suggest') {
              s.aiContent = parsed[s.title];
            } else {
              s.data = parsed[s.title];
            }
            matched = true;
          }
        });

        if (!matched) {
          console.log('AI response format mismatch');
          window._aiRawResponse = result.content || '';
          aiErrorMessage = 'AI 返回格式异常，原始回复已附在报告底部';
          aiFailed = true;
        }

        // 自动补全：章节内容不足300字时补充拓展内容
        sections.forEach(function(s) {
          if (s.type === 'manual_edit' || s.type === 'auto_suggest') {
            var text = s.type === 'auto_suggest' ? (s.aiContent || '') : (s.data || '');
            if (typeof text === 'string' && text.trim().length < 300 && text.trim().length > 0) {
              var original = text.trim();
              var ex = '';
              if (/analysis|review|summary|tech/.test(s.id || '')) {
                ex = '\n\n从整体执行情况来看，本阶段工作在关键领域取得了实质性进展。在后续工作中，应继续保持高效推进态势，同时针对存在的问题制定改进措施，确保各项工作按计划有序推进。建议重点关注进度滞后环节，加强跨部门协调，优化资源配置，以保障整体目标的顺利实现。';
              } else if (/resource|support|invest|budget|eval/.test(s.id || '')) {
                ex = '\n\n为确保下一阶段工作顺利开展，建议提前规划资源配置，明确各项工作的责任人和时间节点。对于跨部门协作事项，应建立定期沟通机制，及时发现并解决执行过程中的问题。同时，建议建立风险预警机制，对潜在风险进行预判和防范。';
              } else if (/next|plan|schedule/.test(s.id || '')) {
                ex = '\n\n下一阶段工作的重点在于统筹协调、稳步推进。建议按优先级排序，优先保障关键节点任务的资源投入，同时做好风险预案。定期复盘工作进展，及时调整策略，确保各项工作按时保质完成。';
              } else {
                ex = '\n\n总体来看，本阶段工作按计划推进，各项工作有序开展。后续需继续保持良好态势，针对不足制定改进措施，不断提升工作质量和效率。';
              }
              if (s.type === 'auto_suggest') {
                s.aiContent = original + ex;
              } else {
                s.data = original + ex;
              }
            }
          }
        });
        } catch(e) {
          aiFailed = true;
          aiErrorMessage = '解析 AI 响应出错: ' + e.message;
          console.error('Parse error:', e);
        }
      } else {
        aiFailed = true;
        aiErrorMessage = result.error || '未知错误';
        console.log('AI failed:', result.error);
      }
    }
  }

  // 工程师模板：收集图表数据
  var chartImages = [];
  if (template && template.id === 'engineer') {
    var projects = state.projects || [];
    var filteredForChart = window.filterTasksByRange(state.tasks, startDate, endDate);

    // Project progress bar chart data
    var projectData = window.aggregateByProject(filteredForChart, projects);
    if (projectData.length > 8) projectData = projectData.slice(0, 8);
    var progressOpts = { title: '项目完成率对比', width: 600, height: 360, barColor: '#0071e3' };

    // Project type distribution bar chart data
    var typeData = window.aggregateByProjectType(projects);
    var typeOpts = { title: '项目类型分布', width: 600, height: 360, barColor: '#ff9500' };

    // Trend line chart data (monthly or weekly)
    var periodType = reportType === 'yearly' ? 'month' : 'week';
    var trendData = window.aggregateMultiPeriod(state.tasks, startDate, endDate, periodType);
    var trendOpts = { title: reportType === 'yearly' ? '月度完成率趋势' : '周完成率趋势', width: 600, height: 360, lineColor: '#34c759' };

    // Helper to render chart to buffer
    function chartToBuffer(renderFn, data, opts) {
      if (!data || data.length === 0) {
        return Promise.resolve(new Uint8Array(0));
      }
      return new Promise(function(resolve) {
        renderFn(data, opts, function(buffer) { resolve(buffer); });
      });
    }

    // Store promises on window for later use
    window.__engineerChartImages = {
      progress: chartToBuffer(window.renderBarChart, projectData, progressOpts),
      type: chartToBuffer(window.renderBarChart, typeData, typeOpts),
      trend: chartToBuffer(window.renderLineChart, trendData, trendOpts)
    };
  }

// 渲染报告
  var typeLabel = { weekly: '周报', monthly: '月报', yearly: '年终总结' }[reportType] || '报告';
  var container = document.getElementById('report-content');

  var sourceText = '';
  if (useAI && !aiFailed) {
    sourceText = '🤖 由 ' + (aiConfig.aiModel || 'AI') + ' 生成';
  } else if (useAI && aiFailed) {
    sourceText = '📄 由本地引擎生成（AI 调用失败: ' + aiErrorMessage + '）';
  } else {
    sourceText = '📄 由本地引擎生成';
  }

  var html = '' +
    '<div style="text-align:center;margin-bottom:24px;">' +
      '<div style="font-size:10px;color:#aaa;margin-bottom:4px;">' + sourceText + '</div>' +
      '<h2 style="font-size:18px;color:#333;margin:0;">' + esc(template.icon || '') + ' ' + esc(template.name) + ' · ' + typeLabel + '</h2>' +
      '<p style="font-size:12px;color:#888;margin:4px 0 0;">' + startDate + ' ~ ' + endDate + '</p>' +
    '' +
    '</div>';

  sections.forEach(function(section) {
    html += '<div class="report-section"><h3>' + esc(section.title) + '</h3>';

    switch (section.type) {
      case 'auto_table': {
        if (section.data && section.data.length > 0) {
          html += '<table class="report-table"><thead><tr><th>指标</th><th>数值</th></tr></thead><tbody>';
          section.data.forEach(function(row) {
            html += '<tr><td>' + esc(row.label) + '</td><td>' + esc(String(row.value)) + '</td></tr>';
          });
          html += '</tbody></table>';
        } else {
          html += '<p style="color:#666;font-size:12px;">暂无数据</p>';
        }
        break;
      }
      case 'auto_list': {
        var d = section.data || {};
        if (d.completed && d.completed.length > 0) {
          html += '<p style="font-size:12px;color:#4caf50;margin:4px 0;">✅ 已完成 (' + d.completed.length + ')</p>';
          html += '<ul class="report-task-list">';
          d.completed.forEach(function(t) { html += '<li class="completed"><span class="icon">✓</span> ' + esc(t.title) + '</li>'; });
          html += '</ul>';
        }
        if (d.inProgress && d.inProgress.length > 0) {
          html += '<p style="font-size:12px;color:#ff9800;margin:8px 0 4px;">🔄 进行中 (' + d.inProgress.length + ')</p>';
          html += '<ul class="report-task-list">';
          d.inProgress.forEach(function(t) { html += '<li><span class="icon">◉</span> ' + esc(t.title) + '</li>'; });
          html += '</ul>';
        }
        if (d.pending && d.pending.length > 0) {
          html += '<p style="font-size:12px;color:#888;margin:8px 0 4px;">⬜ 未开始 (' + d.pending.length + ')</p>';
          html += '<ul class="report-task-list">';
          d.pending.forEach(function(t) { html += '<li><span class="icon">○</span> ' + esc(t.title) + '</li>'; });
          html += '</ul>';
        }
        if ((!d.completed || d.completed.length === 0) && (!d.inProgress || d.inProgress.length === 0) && (!d.pending || d.pending.length === 0)) {
          html += '<p style="color:#666;font-size:12px;">该时间段暂无任务数据</p>';
        }
        html += '<div class="report-editable" contenteditable="true" data-placeholder="' + esc(section.placeholder || '点击补充或修改内容...') + '"></div>';
        break;
      }
      case 'auto_suggest': {
        if (section.data && Array.isArray(section.data) && section.data.length > 0) {
          html += '<div class="report-suggestions">';
          section.data.forEach(function(t) {
            html += '<span class="report-suggestion-item" onclick="insertSuggestion(this)">' + esc(t.title) + (t.dueDate ? ' 📅' + formatShortDate(t.dueDate) : '') + '</span>';
          });
          html += '</div>';
          html += '<p style="font-size:11px;color:#666;margin:4px 0 8px;">点击建议任务插入到下方编辑区</p>';
        }
        var suggestContent = section.aiContent || section.data || section.placeholder || '';
        html += '<div class="report-editable" contenteditable="true">' + esc(suggestContent) + '</div>';
        break;
      }
      case 'manual_edit': {
        var suggestContent = section.aiContent || section.data || section.placeholder || '';
        html += '<div class="report-editable" contenteditable="true">' + esc(suggestContent) + '</div>';
        break;
      }
    }


    if (template && template.id === 'engineer') {
      var chartHtml = '';
      if (section.id.indexOf('kpi') >= 0 || section.id.indexOf('progress') >= 0) {
        chartHtml += '<div id="chart-progress" class="report-chart"><p class="chart-loading">图表加载中...</p></div>';
      } else if (section.id.indexOf('type_dist') >= 0) {
        chartHtml += '<div id="chart-type" class="report-chart"><p class="chart-loading">图表加载中...</p></div>';
      } else if (section.id.indexOf('trend') >= 0) {
        chartHtml += '<div id="chart-trend" class="report-chart"><p class="chart-loading">图表加载中...</p></div>';
      }
      html += chartHtml;
    }
    html += '</div>';
  });

  // If AI failed, show a notice
  if (aiFailed) {
    html = '<div style="background:rgba(255,59,48,0.06);border:1px solid rgba(255,59,48,0.15);border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:11px;color:#ff3b30;">AI 调用失败: ' + (aiErrorMessage || '未知错误') + '</div>' + html;
    var rawDisplay = window._aiRawResponse || '(AI 未返回内容)';
    html += '<div class="report-section"><h3>📝 AI 原始回复</h3>' +
      '<div class="report-editable" contenteditable="true" style="font-family:monospace;font-size:11px;white-space:pre-wrap;">' + esc(rawDisplay) + '</div></div>';
  }
  
  container.innerHTML = html;
  document.getElementById('btn-export-docx').disabled = false;

  // 工程师模板：图表图片渲染
  if (window.__engineerChartImages && template && template.id === 'engineer') {
    Promise.all([
      window.__engineerChartImages.progress,
      window.__engineerChartImages.type,
      window.__engineerChartImages.trend
    ]).then(function(buffers) {
      var progressEl = document.getElementById('chart-progress');
      var typeEl = document.getElementById('chart-type');
      var trendEl = document.getElementById('chart-trend');
      if (progressEl && buffers[0] && buffers[0].length > 0) {
        var blob = new Blob([buffers[0]], { type: 'image/png' });
        progressEl.innerHTML = '<img src="' + URL.createObjectURL(blob) + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
      }
      if (typeEl && buffers[1] && buffers[1].length > 0) {
        var blob = new Blob([buffers[1]], { type: 'image/png' });
        typeEl.innerHTML = '<img src="' + URL.createObjectURL(blob) + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
      }
      if (trendEl && buffers[2] && buffers[2].length > 0) {
        var blob = new Blob([buffers[2]], { type: 'image/png' });
        trendEl.innerHTML = '<img src="' + URL.createObjectURL(blob) + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
      }
    });
  }
} catch(e) {
  document.getElementById('report-content').innerHTML = '<div style="text-align:center;color:#f66;padding:40px;font-size:13px;">❌ 生成报告时出错: ' + (e.message || e) + '</div>';
  console.error('Report generation error:', e);
}
}
function insertSuggestion(el) {
  const parentSection = el.closest('.report-section');
  const editable = parentSection.querySelector('.report-editable');
  if (editable) {
    const text = el.textContent.trim();
    editable.focus();
    document.execCommand('insertText', false, `• ${text}\n`);
  }
}



// 导出任务清单表格版（不经过 AI）
async function exportTaskTable() {
  var startDate = document.getElementById('report-date-start').value;
  var endDate = document.getElementById('report-date-end').value;
  if (!startDate || !endDate) {
    alert('请先选择日期范围');
    return;
  }
  
  var filtered = state.tasks.filter(function(t) {
    return t.dueDate && t.dueDate >= startDate && t.dueDate <= endDate;
  });
  
  if (filtered.length === 0) {
    alert('该时间范围内没有任务');
    return;
  }
  
  try {
    var result = await window.api.exportTaskTable({
      tasks: filtered,
      dateRange: startDate + ' ~ ' + endDate
    });
    if (result && result.success) {
      alert('✅ 任务表格已导出到：' + result.filePath);
    } else if (result && result.reason === 'cancelled') {
      // 用户取消
    } else {
      alert('❌ 导出失败');
    }
  } catch(e) {
    alert('❌ 导出出错：' + e.message);
  }
}

async function exportDOCX() {
  if (!currentReportSections) return;
  const templateId = document.getElementById('report-template-select').value;
  const reportType = document.getElementById('report-type-select').value;
  const template = reportTemplates.find(t => t.id === templateId);
  const typeLabel = { weekly: '周报', monthly: '月报', yearly: '年终总结' }[reportType] || '报告';
  const title = `${template ? template.name : ''} · ${typeLabel}`;

  var ds = document.getElementById('report-date-start');
  var de = document.getElementById('report-date-end');
  var dateRange = (ds ? ds.value : '') + ' ~ ' + (de ? de.value : '');

  const reportData = {
    title: title,
    dateRange: dateRange,
    sections: currentReportSections.map(s => ({
      title: s.title,
      type: s.type,
      id: s.id,
      data: s.data,
      aiContent: s.aiContent,
      placeholder: s.placeholder
    })),
    chartImages: []
  };

  // 工程师模板：包含图表图片
  try {
    if (window.__engineerChartImages) {
      var chartProgress = window.__engineerChartImages.progress;
      var chartType = window.__engineerChartImages.type;
      var chartTrend = window.__engineerChartImages.trend;
      if (chartProgress && chartType && chartTrend) {
        var buffers = await Promise.all([chartProgress, chartType, chartTrend]);
        reportData.chartImages = [
          { sectionId: "progress", imageBuffer: buffers[0] },
          { sectionId: "type", imageBuffer: buffers[1] },
          { sectionId: "trend", imageBuffer: buffers[2] }
        ];
      }
    }
  } catch(e) {
    console.log('Chart image capture failed:', e);
  }

  try {
    const result = await window.api.exportDocx(reportData);
    if (result && result.success) {
      console.log('DOCX exported to:', result.filePath);
      alert('✅ 报告已导出到：' + result.filePath);
    } else if (result && result.reason === 'cancelled') {
      // 用户取消，不提示
    } else {
      alert('❌ 导出失败：' + (result ? (result.error || result.reason || '未知错误') : '无响应'));
    }
  } catch(e) {
    console.error('Export error:', e);
    alert('❌ 导出出错：' + e.message);
  }
}

// === AI 配置 ===
var aiConfig = { aiProvider: '', aiEndpoint: '', aiApiKey: '', aiModel: '', aiEnabled: false };

async function loadAIConfig() {
  try {
    aiConfig = await window.api.getAIConfig();
  } catch(e) {
    console.error('Failed to load AI config:', e);
  }
}

async function openAISettings() {
  await loadAIConfig();
  document.getElementById('ai-provider').value = aiConfig.aiProvider || 'deepseek';
  document.getElementById('ai-endpoint').value = aiConfig.aiEndpoint || '';
  document.getElementById('ai-apikey').value = aiConfig.aiApiKey || '';
  document.getElementById('ai-model').value = aiConfig.aiModel || '';
  document.getElementById('ai-enabled').checked = aiConfig.aiEnabled !== false;
  var result = document.getElementById('ai-test-result');
  result.textContent = '';
  result.className = '';
  document.getElementById('ai-settings-overlay').classList.add('active');
}

function closeAISettings() {
  document.getElementById('ai-settings-overlay').classList.remove('active');
}

function onAIProviderChange() {
  var provider = document.getElementById('ai-provider').value;
  if (provider !== 'custom' && window.AI_PRESETS && window.AI_PRESETS[provider]) {
    document.getElementById('ai-endpoint').value = window.AI_PRESETS[provider].endpoint;
    document.getElementById('ai-model').value = window.AI_PRESETS[provider].model;
  }
}

async function testAIConnection() {
  var result = document.getElementById('ai-test-result');
  result.className = '';
  result.textContent = '测试中...';
  var r = await window.api.testAIConnection({
    endpoint: document.getElementById('ai-endpoint').value.trim(),
    apiKey: document.getElementById('ai-apikey').value.trim(),
    model: document.getElementById('ai-model').value.trim()
  });
  result.className = r.success ? 'success' : 'error';
  result.textContent = r.success ? '✅ 连接成功' : '❌ 连接失败：' + (r.error || '未知错误');
}

async function saveAIConfig() {
  var config = {
    aiProvider: document.getElementById('ai-provider').value,
    aiEndpoint: document.getElementById('ai-endpoint').value.trim(),
    aiApiKey: document.getElementById('ai-apikey').value.trim(),
    aiModel: document.getElementById('ai-model').value.trim(),
    aiEnabled: document.getElementById('ai-enabled').checked,
  };
  await window.api.saveAIConfig(config);
  aiConfig = config;
  closeAISettings();
}


// === 日期任务弹出 ===
function showDayTasks(dateStr) {
  var dayTasks = state.tasks.filter(function(t) { return t.dueDate === dateStr; });
  var overlay = document.getElementById('day-tasks-overlay');
  var dateEl = document.getElementById('day-tasks-date');
  var listEl = document.getElementById('day-tasks-list');
  
  dateEl.textContent = '📅 ' + dateStr;
  
  if (dayTasks.length === 0) {
    listEl.innerHTML = '<div style="text-align:center;color:#999;padding:20px;">当日暂无任务</div>';
  } else {
    listEl.innerHTML = dayTasks.map(function(t) {
      var icon = t.status === 'Done' ? 'done' : t.status === 'Doing' ? 'doing' : 'todo';
      var statusLabel = t.status === 'Done' ? '已完成' : t.status === 'Doing' ? '进行中' : '未开始';
      var cls = t.status === 'Done' ? ' done' : '';
      return '<div class="day-task-item' + cls + '" data-id="' + t.id + '">' +
        '<div class="day-task-status ' + icon + '"></div>' +
        '<div class="day-task-info">' +
          '<div class="day-task-title">' + esc(t.title) + '</div>' +
          '<div class="day-task-meta">' +
            '<span class="p-dot ' + priorityClass(t.priority) + '"></span>' +
            (t.category ? '<span class="tag">' + esc(t.category) + '</span>' : '') +
            '<span class="day-task-status-label">' + statusLabel + '</span>' +
          '</div>' +
        '</div>' +
      '' +
    '</div>';
    }).join('');
    
    // 事件委托：点击任务项切换状态或编辑
    listEl.onclick = function(e) {
      var item = e.target.closest('.day-task-item');
      if (!item) return;
      var id = item.getAttribute('data-id');
      if (e.target.classList.contains('day-task-status')) {
        toggleTask(id);
      } else {
        closeDayTasks();
        openEditModal(id);
      }
    };
  }
  
  overlay.classList.add('active');
}
function closeDayTasks() {
  document.getElementById('day-tasks-overlay').classList.remove('active');
}



// === 项目管理 ===
async function openProjectView() {
  document.getElementById('compact-view').classList.remove('active');
  document.getElementById('expanded-view').classList.remove('active');
  document.getElementById('report-view').classList.remove('active');
  document.getElementById('project-view').classList.add('active');
  await loadProjects();
  if (state.projects.length > 0) {
    state.selectedProjectId = state.projects[0].id;
    const p = state.projects[0];
    state.selectedSubItemId = (p.subItems && p.subItems.length > 0) ? p.subItems[0].id : null;
  }
  renderProjectView();
  window.api.setWindowSize(860, 760);
}

function closeProjectView() {
  document.getElementById('project-view').classList.remove('active');
  document.getElementById('expanded-view').classList.add('active');
  render();
}

async function loadProjects() {
  try { state.projects = await window.api.getProjects(); } catch(e) { state.projects = []; }
}

function renderProjectView() {
  renderProjectList();
  renderProjectDetail();
}

function renderProjectList() {
  const list = document.getElementById('project-list');
  const search = (document.getElementById('project-search').value || '').trim().toLowerCase();
  let filtered = state.projects;
  if (search) {
    filtered = filtered.filter(p => p.name.toLowerCase().includes(search) || (p.client || '').toLowerCase().includes(search));
  }
  
  if (filtered.length === 0) {
    list.innerHTML = '<div class="phase-empty">暂无项目</div>';
    return;
  }
  
  list.innerHTML = filtered.map(p => {
    const statusClass = ({'进行中':'status-doing','已完结':'status-done','暂停':'status-paused','待实施':'status-pending'})[p.status] || 'status-pending';
    const subCount = (p.subItems || []).length;
    return '<div class="project-list-item' + (p.id === state.selectedProjectId ? ' active' : '') + '" onclick="selectProject(\'' + p.id + '\')">' +
      '<div class="pl-name">' + esc(p.name) + '</div>' +
      '<div class="pl-meta"><span class="pl-type-tag">' + esc(Array.isArray(p.type) ? p.type.join(', ') : (p.type || '未分类')) + '</span><span> · ' + subCount + '个单项</span></div>' +
      '</div>';
  }).join('');
}

function selectProject(id) {
  state.selectedProjectId = id;
  const project = state.projects.find(p => p.id === id);
  state.selectedSubItemId = (project && project.subItems && project.subItems.length > 0) ? project.subItems[0].id : null;
  renderProjectList();
  renderProjectDetail();
}

function filterProjectList(value) {
  renderProjectList();
}

function renderProjectDetail() {
  const container = document.getElementById('project-detail');
  const project = state.projects.find(p => p.id === state.selectedProjectId);
  
  if (!project) {
    container.innerHTML = '<div class="phase-empty" style="padding:60px 0;">选择一个项目查看详情</div>';
    return;
  }
  
  const statusClass = ({'进行中':'status-doing','已完结':'status-done','暂停':'status-paused','待实施':'status-pending'})[project.status] || 'status-pending';
  const statusLabelMap = { 'pending': '未开始', 'in_progress': '进行中', 'completed': '已完成' };
  const subItems = project.subItems || [];
  const activeSubItem = subItems.find(s => s.id === state.selectedSubItemId);
  const phases = activeSubItem ? (activeSubItem.phases || []) : [];
  
  let html = '<div class="project-info-bar">' +
    '<span class="pi-name">' + esc(project.name) + '</span>' +
    '<span class="pi-tag ' + statusClass + '">' + esc(project.status) + '</span>' +
    '<span class="pi-client">委托单位：' + esc(project.client || '未填写') + '</span>' +
    '<span class="pi-edit" onclick="editProject(\'' + project.id + '\')" title="编辑项目">✏️</span> <span class="pi-delete" onclick="deleteProject(\'' + project.id + '\')" title="删除项目">🗑</span>' +
    '</div>';
  
  // 单项 Tab 条
  html += '<div class="subitem-tabs">';
  subItems.forEach(s => {
    html += '<span class="subitem-tab' + (s.id === state.selectedSubItemId ? ' active' : '') + '" onclick="selectSubItemTab(\'' + s.id + '\')">' + esc(s.name) + ' <span class="si-action" onclick="event.stopPropagation();editSubItem(\'' + s.id + '\')" title="编辑">✏️</span> <span class="si-action" onclick="event.stopPropagation();deleteSubItem(\'' + s.id + '\')" title="删除">🗑</span></span>';
  });
  html += '<span class="subitem-tab add-tab" onclick="openSubItemModal()">+ 添加单项</span>';
  html += '</div>';
  
  if (!activeSubItem) {
    html += '<div class="phase-empty">暂无单项，点击「+ 添加单项」创建</div>';
  } else {
    html += '<div class="phase-section-header"><h4>阶段时间线 · ' + esc(activeSubItem.name) + '</h4><span class="add-phase-btn" onclick="openPhaseModal()">+ 添加阶段</span></div>';
    
    if (phases.length === 0) {
      html += '<div class="phase-empty">暂无阶段记录，点击「+ 添加阶段」添加</div>';
    } else {
      html += '<table class="phase-table"><thead><tr>' +
        '<th style="width:32%;">阶段名称</th><th style="width:20%;">开始日期</th><th style="width:20%;">结束日期</th><th style="width:18%;">状态</th><th style="width:10%;">操作</th>' +
        '</tr></thead><tbody>';
      phases.forEach(ph => {
        const sl = statusLabelMap[ph.status] || ph.status;
        const sc = ph.status === 'completed' ? 'completed' : ph.status === 'in_progress' ? 'in_progress' : 'pending';
        html += '<tr>' +
          '<td>' + esc(ph.name) + '</td>' +
          '<td>' + (ph.startDate ? esc(ph.startDate) : '—') + '</td>' +
          '<td>' + (ph.endDate ? esc(ph.endDate) : '—') + '</td>' +
          '<td><span class="phase-status ' + sc + '">' + sl + '</span></td>' +
          '<td><span class="phase-action edit-action" onclick="event.stopPropagation();editPhase(\'' + ph.id + '\')">✏️</span> ' +
          '<span class="phase-action" onclick="event.stopPropagation();deletePhase(\'' + ph.id + '\')">🗑</span></td>' +
          '</tr>';
      });
      html += '</tbody></table>';
    }
  }
  
  // 甘特图
  html += renderGanttChart(project);
  
  container.innerHTML = html;
}

function selectSubItemTab(subItemId) {
  state.selectedSubItemId = subItemId;
  renderProjectDetail();
}

// === 甘特图 ===
function renderGanttChart(project) {
  const subItems = project.subItems || [];
  const allPhases = [];
  subItems.forEach(function(si) {
    (si.phases || []).forEach(function(ph) {
      allPhases.push({ id: ph.id, name: ph.name, startDate: ph.startDate, endDate: ph.endDate, status: ph.status, subItemName: si.name, subItemId: si.id });
    });
  });
  
  if (allPhases.length === 0) {
    return '<div class="gantt-section"><h4>甘特图</h4><div class="gantt-empty">暂无阶段数据</div></div>';
  }
  
  // 计算整体时间范围
  var dateStrings = [];
  allPhases.forEach(function(ph) {
    if (ph.startDate) dateStrings.push(ph.startDate);
    if (ph.endDate) dateStrings.push(ph.endDate);
  });
  
  if (dateStrings.length === 0) {
    return '<div class="gantt-section"><h4>甘特图</h4><div class="gantt-empty">阶段缺少日期，无法绘制甘特图</div></div>';
  }
  
  dateStrings.sort();
  var overallStart = new Date(dateStrings[0]);
  var overallEnd = new Date(dateStrings[dateStrings.length - 1]);
  overallStart.setDate(overallStart.getDate() - 15);
  overallEnd.setDate(overallEnd.getDate() + 15);
  var totalMs = overallEnd.getTime() - overallStart.getTime();
  
  var html = '<div class="gantt-section"><h4>甘特图</h4><div class="gantt-container">';
  
  // 月份轴
  html += '<div class="gantt-month-axis">';
  var cursor = new Date(overallStart.getFullYear(), overallStart.getMonth(), 1);
  while (cursor <= overallEnd) {
    html += '<span class="gantt-month-label">' + cursor.getFullYear() + '.' + String(cursor.getMonth()+1).padStart(2,'0') + '</span>';
    cursor.setMonth(cursor.getMonth() + 1);
  }
  html += '</div>';
  
  // 按单项分组
  subItems.forEach(function(si) {
    var siPhases = allPhases.filter(function(ph) { return ph.subItemId === si.id; });
    if (siPhases.length === 0) return;
    
    html += '<div class="gantt-subitem-group">';
    html += '<div class="gantt-subitem-header">📁 ' + esc(si.name) + '</div>';
    
    siPhases.forEach(function(ph) {
      var leftPct = ph.startDate ? ((new Date(ph.startDate).getTime() - overallStart.getTime()) / totalMs) * 100 : 0;
      var widthPct = (ph.startDate && ph.endDate)
        ? ((new Date(ph.endDate).getTime() - new Date(ph.startDate).getTime()) / totalMs) * 100
        : 5;
      
      var barStatus = ph.status === 'completed' ? 'completed' : (ph.status === 'in_progress' ? 'in_progress' : 'pending');
      html += '<div class="gantt-phase-row">' +
        '<span class="gantt-phase-label">' + esc(ph.name) + '</span>' +
        '<div class="gantt-track"><div class="gantt-bar ' + barStatus + '" style="left:' + Math.max(0, leftPct) + '%;width:' + Math.max(3, widthPct) + '%;"></div></div>' +
        '</div>';
    });
    
    html += '</div>';
  });
  
  html += '</div></div>';
  return html;
}

// === 项目 CRUD 弹窗 ===
var _editingProjectId = null;
var _editingSubItemId = null;

function openProjectModal(editId) {
  _editingProjectId = editId || null;
  document.getElementById('project-modal-title').textContent = editId ? '编辑项目' : '新增项目';
  document.querySelector('#project-modal .btn-confirm').textContent = editId ? '保存' : '确认';
  
  if (editId) {
    var p = state.projects.find(function(x) { return x.id === editId; });
    if (p) {
      document.getElementById('project-name-input').value = p.name || '';
          // Populate type checkboxes from project type (array or string)
    var typeCbs = document.getElementById('project-type-input').querySelectorAll('input[type=checkbox]');
    var pTypes = Array.isArray(p.type) ? p.type : (p.type ? [p.type] : []);
    typeCbs.forEach(function(cb) { cb.checked = pTypes.indexOf(cb.value) >= 0; });
      document.getElementById('project-client-input').value = p.client || '';
      document.getElementById('project-status-input').value = p.status || '待实施';
    }
  } else {
    document.getElementById('project-name-input').value = '';
    // Uncheck all type checkboxes for new project
document.getElementById('project-type-input').querySelectorAll('input[type=checkbox]').forEach(function(cb) { cb.checked = false; });
    document.getElementById('project-client-input').value = '';
    document.getElementById('project-status-input').value = '进行中';
  }
  
  document.getElementById('project-modal').classList.add('active');
  setTimeout(function() { document.getElementById('project-name-input').focus(); }, 50);
}

function closeProjectModal() {
  document.getElementById('project-modal').classList.remove('active');
  _editingProjectId = null;
}

async function confirmProject() {
  var name = document.getElementById('project-name-input').value.trim();
  var type = []; document.getElementById('project-type-input').querySelectorAll('input[type=checkbox]:checked').forEach(function(cb) { type.push(cb.value); });
  var client = document.getElementById('project-client-input').value.trim();
  var status = document.getElementById('project-status-input').value;
  if (!name) return;
  
  if (_editingProjectId) {
    var updated = await window.api.updateProject(_editingProjectId, { name: name, type: type, client: client, status: status });
    var idx = state.projects.findIndex(function(p) { return p.id === _editingProjectId; });
    if (idx >= 0) Object.assign(state.projects[idx], updated);
  } else {
    var project = await window.api.createProject({ name: name, type: type, client: client, status: status });
    state.projects.push(project);
    state.selectedProjectId = project.id;
  }
  
  closeProjectModal();
  renderProjectView();
}

function editProject(id) {
  openProjectModal(id);
}

async function deleteProject(id) {
  if (!confirm('确定删除此项目？关联该项目的任务的关联信息也会被清除。')) return;
  await window.api.deleteProject(id);
  state.projects = state.projects.filter(function(p) { return p.id !== id; });
  if (state.selectedProjectId === id) {
    state.selectedProjectId = state.projects.length > 0 ? state.projects[0].id : null;
    state.selectedSubItemId = null;
  }
  renderProjectView();
}

// === 单项弹窗 ===
function editSubItem(id) {
  openSubItemModal(id);
}

function openSubItemModal(editId) {
  _editingSubItemId = editId || null;
  document.getElementById('subitem-name-input').value = '';
  if (editId) {
    var project = state.projects.find(function(p) { return p.id === state.selectedProjectId; });
    if (project) {
      var subItem = project.subItems.find(function(s) { return s.id === editId; });
      if (subItem) document.getElementById('subitem-name-input').value = subItem.name;
    }
  }
  document.getElementById('subitem-modal').classList.add('active');
  setTimeout(function() { document.getElementById('subitem-name-input').focus(); }, 50);
}

function closeSubItemModal() {
  document.getElementById('subitem-modal').classList.remove('active');
}

async function confirmSubItem() {
  var name = document.getElementById('subitem-name-input').value.trim();
  if (!name || !state.selectedProjectId) return;
  if (_editingSubItemId) {
    var project = await window.api.updateSubItem(state.selectedProjectId, _editingSubItemId, name);
    var idx = state.projects.findIndex(function(p) { return p.id === state.selectedProjectId; });
    if (idx >= 0) state.projects[idx] = project;
  } else {
    var result = await window.api.addSubItem(state.selectedProjectId, name);
    var idx = state.projects.findIndex(function(p) { return p.id === state.selectedProjectId; });
    if (idx >= 0) state.projects[idx] = result.project;
    state.selectedSubItemId = result.subItem.id;
  }
  _editingSubItemId = null;
  closeSubItemModal();
  renderProjectView();
}

async function deleteSubItem(subItemId) {
  if (!confirm('确定删除此单项？')) return;
  var project = await window.api.deleteSubItem(state.selectedProjectId, subItemId);
  var idx = state.projects.findIndex(function(p) { return p.id === state.selectedProjectId; });
  if (idx >= 0) state.projects[idx] = project;
  if (state.selectedSubItemId === subItemId) {
    state.selectedSubItemId = (project.subItems && project.subItems.length > 0) ? project.subItems[0].id : null;
  }
  renderProjectView();
}

// === 阶段弹窗 ===
var _editingPhaseId = null;

function openPhaseModal(phaseId) {
  _editingPhaseId = phaseId || null;
  document.getElementById('phase-modal-title').textContent = phaseId ? '编辑阶段' : '添加阶段';
  document.querySelector('#phase-modal .btn-confirm').textContent = phaseId ? '保存' : '确认';
  
  if (phaseId && state.selectedProjectId && state.selectedSubItemId) {
    var project = state.projects.find(function(p) { return p.id === state.selectedProjectId; });
    var subItem = project ? project.subItems.find(function(s) { return s.id === state.selectedSubItemId; }) : null;
    var phase = subItem ? subItem.phases.find(function(p) { return p.id === phaseId; }) : null;
    if (phase) {
      document.getElementById('phase-name-input').value = phase.name || '';
      document.getElementById('phase-start-input').value = phase.startDate || '';
      document.getElementById('phase-end-input').value = phase.endDate || '';
      document.getElementById('phase-status-input').value = phase.status || 'pending';
    }
  } else {
    document.getElementById('phase-name-input').value = '';
    document.getElementById('phase-start-input').value = '';
    document.getElementById('phase-end-input').value = '';
    document.getElementById('phase-status-input').value = 'pending';
  }
  
  document.getElementById('phase-modal').classList.add('active');
}

function closePhaseModal() {
  document.getElementById('phase-modal').classList.remove('active');
  _editingPhaseId = null;
}

async function confirmPhase() {
  var name = document.getElementById('phase-name-input').value;
  var startDate = document.getElementById('phase-start-input').value || null;
  var endDate = document.getElementById('phase-end-input').value || null;
  var status = document.getElementById('phase-status-input').value;
  if (!name || !state.selectedProjectId || !state.selectedSubItemId) return;
  
  var result;
  if (_editingPhaseId) {
    result = await window.api.updatePhase(state.selectedProjectId, state.selectedSubItemId, _editingPhaseId, name, startDate, endDate, status);
  } else {
    result = await window.api.addPhase(state.selectedProjectId, state.selectedSubItemId, name, startDate, endDate, status);
  }
  
  var idx = state.projects.findIndex(function(p) { return p.id === state.selectedProjectId; });
  if (idx >= 0) state.projects[idx] = result.project;
  
  closePhaseModal();
  renderProjectDetail();
}

function editPhase(phaseId) {
  openPhaseModal(phaseId);
}

async function deletePhase(phaseId) {
  if (!confirm('确定删除此阶段？')) return;
  var project = await window.api.deletePhase(state.selectedProjectId, state.selectedSubItemId, phaseId);
  var idx = state.projects.findIndex(function(p) { return p.id === state.selectedProjectId; });
  if (idx >= 0) state.projects[idx] = project;
  renderProjectDetail();
}

// === 任务弹窗的项目/单项选择器 ===
function populateTaskProjectSelect(selectedProjectId, selectedSubItemId) {
  var projectSel = document.getElementById('task-project-select');
  var subItemSel = document.getElementById('task-subitem-select');
  
  var curProjectId = selectedProjectId || '';
  var curSubItemId = selectedSubItemId || '';
  
  projectSel.innerHTML = '<option value="">无</option>';
  state.projects.forEach(function(p) {
    projectSel.innerHTML += '<option value="' + p.id + '">' + esc(p.name) + '</option>';
  });
  projectSel.value = curProjectId;
  
  subItemSel.innerHTML = '<option value="">无</option>';
  if (curProjectId) {
    var project = state.projects.find(function(p) { return p.id === curProjectId; });
    if (project) {
      (project.subItems || []).forEach(function(s) {
        subItemSel.innerHTML += '<option value="' + s.id + '">' + esc(s.name) + '</option>';
      });
    }
  }
  subItemSel.value = curSubItemId;
  subItemSel.disabled = !curProjectId;
}

function onTaskProjectChange() {
  var projectSel = document.getElementById('task-project-select');
  var subItemSel = document.getElementById('task-subitem-select');
  var projectId = projectSel.value;
  
  subItemSel.innerHTML = '<option value="">无</option>';
  if (projectId) {
    var project = state.projects.find(function(p) { return p.id === projectId; });
    if (project) {
      (project.subItems || []).forEach(function(s) {
        subItemSel.innerHTML += '<option value="' + s.id + '">' + esc(s.name) + '</option>';
      });
    }
    subItemSel.disabled = false;
  } else {
    subItemSel.disabled = true;
  }
}

// Expose globally for inline onclick
window.loadTasks = loadTasks;
window.toggleTask = toggleTask;
window.deleteTask = deleteTask;
window.quickAdd = quickAdd;
window.openModal = openModal;
window.openEditModal = openEditModal;
window.closeModal = closeModal;
window.confirmAddTask = confirmAddTask;
window.handleExport = handleExport;
window.switchView = switchView;
window.changeMonth = changeMonth;

// 项目管理视图
window.openProjectView = openProjectView;
window.closeProjectView = closeProjectView;
window.selectProject = selectProject;
window.filterProjectList = filterProjectList;
window.openProjectModal = openProjectModal;
window.closeProjectModal = closeProjectModal;
window.confirmProject = confirmProject;
window.editProject = editProject;
window.openSubItemModal = openSubItemModal;
window.closeSubItemModal = closeSubItemModal;
window.confirmSubItem = confirmSubItem;
window.openPhaseModal = openPhaseModal;
window.closePhaseModal = closePhaseModal;
window.confirmPhase = confirmPhase;
window.editPhase = editPhase;
window.deletePhase = deletePhase;
window.selectSubItemTab = selectSubItemTab;
window.deleteSubItem = deleteSubItem;
window.onTaskProjectChange = onTaskProjectChange;
window.deleteProject = deleteProject;

// 报告视图
window.openReportView = openReportView;
window.closeReportView = closeReportView;
window.onTemplateChange = onTemplateChange;
window.onReportTypeChange = onReportTypeChange;
window.generateReport = generateReport;
window.exportDOCX = exportDOCX;
window.exportTaskTable = exportTaskTable;
window.insertSuggestion = insertSuggestion;
window.loadReportTemplates = loadReportTemplates;
window.openAISettings = openAISettings;
window.closeAISettings = closeAISettings;
window.onAIProviderChange = onAIProviderChange;
window.testAIConnection = testAIConnection;
window.saveAIConfig = saveAIConfig;

// Window controls - wire up after DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const dots = document.querySelectorAll('.titlebar .dot');
  if (dots.length >= 3) {
    dots[0].addEventListener('click', (e) => { e.stopPropagation(); window.api.closeWindow(); });
    dots[1].addEventListener('click', (e) => { e.stopPropagation(); window.api.minimizeWindow(); });
    dots[2].addEventListener('click', (e) => { e.stopPropagation(); window.api.maximizeWindow(); });
  }
});
// End of window controls
