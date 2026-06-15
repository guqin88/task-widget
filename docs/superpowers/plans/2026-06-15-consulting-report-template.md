# 咨询工程师专属报告模板 · 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在任务管理 App 中添加"咨询工程师"专属报告模板，支持周报/月报/年终总结，DOCX 导出嵌入 Canvas 绘制的柱状图和趋势线图，AI 内容由 DeepSeek 生成。

**Architecture:** 扩展 report-engine.js 新增按项目/项目类型/多周期的聚合方法 → 新增 chart-renderer.js 用 Canvas API 绘制图表并导出 PNG → 在 renderer.js 中集成图表渲染到报告预览 → 在 main.js 中用 docx 的 ImageRun 把图表图片嵌入 Word 文档。

**Tech Stack:** Electron + JavaScript (ES5) + Canvas API + docx (npm) + DeepSeek API

---

### Task 1: 扩展 report-engine.js — 新增聚合方法

**Files:**
- Modify: `/Users/guqing/Documents/任务清单/report-engine.js`

- [ ] **Step 1: 新增 aggregateByProject 函数**

在 `aggregateStats` 函数之后，新增按项目分组的聚合方法。该函数接收任务列表和项目列表，按 `task.projectId` 映射到项目名，计算每个项目的任务总数和完成率。

```javascript
/**
 * 按项目分组，计算各项目的任务完成情况
 * @param {Array} tasks   已按时间范围筛选的任务列表
 * @param {Array} projects 全量项目列表
 * @returns {Array} [{ label: "项目名", total: N, done: N, rate: N }, ...]
 */
function aggregateByProject(tasks, projects) {
  if (!tasks || !projects) return [];
  var projectMap = {};
  projects.forEach(function(p) { projectMap[p.id] = p.name; });

  var grouped = {};
  tasks.forEach(function(t) {
    var projId = t.projectId || '__none__';
    if (!grouped[projId]) grouped[projId] = { total: 0, done: 0 };
    grouped[projId].total++;
    if (t.status === 'Done') grouped[projId].done++;
  });

  var result = [];
  Object.keys(grouped).forEach(function(pid) {
    var name = pid === '__none__' ? '未分配项目' : (projectMap[pid] || '未知项目');
    var g = grouped[pid];
    result.push({
      label: name,
      total: g.total,
      done: g.done,
      rate: g.total > 0 ? Math.round((g.done / g.total) * 100) : 0
    });
  });
  result.sort(function(a, b) { return b.rate - a.rate; });
  return result;
}
```

- [ ] **Step 2: 新增 aggregateByProjectType 函数**

按项目的 `type` 字段分组统计——一个项目可能有多个类型（多选），对每个类型分别计数。

```javascript
/**
 * 按项目类型分组统计（支持多选类型）
 * @param {Array} projects 全量项目列表（需包含 type 和 status 字段）
 * @returns {Array} [{ label: "建筑", count: 5 }, { label: "电气", count: 8 }, ...]
 */
function aggregateByProjectType(projects) {
  if (!projects) return [];
  var typeCount = {};
  projects.forEach(function(p) {
    var types = Array.isArray(p.type) ? p.type : (p.type ? [p.type] : ['未分类']);
    types.forEach(function(t) {
      if (!typeCount[t]) typeCount[t] = 0;
      typeCount[t]++;
    });
  });
  var result = [];
  Object.keys(typeCount).forEach(function(t) {
    result.push({ label: t, count: typeCount[t] });
  });
  result.sort(function(a, b) { return b.count - a.count; });
  return result;
}
```

- [ ] **Step 3: 新增 aggregateMultiPeriod 函数**

按多个连续周期聚合任务数据，用于趋势线图。每次调用时，计算给定日期范围内每周或每月的完成率。

```javascript
/**
 * 按多周期聚合完成率（用于趋势线）
 * @param {Array} tasks      全量任务列表
 * @param {string} startDate 起始日期 YYYY-MM-DD
 * @param {string} endDate   结束日期 YYYY-MM-DD
 * @param {string} periodType 'week' 或 'month'
 * @returns {Array} [{ label: "第1周", rate: 60 }, { label: "第2周", rate: 72 }, ...]
 */
function aggregateMultiPeriod(tasks, startDate, endDate, periodType) {
  if (!tasks) return [];
  var s = new Date(startDate);
  var e = new Date(endDate);
  var periods = [];

  function periodKey(date, type) {
    if (type === 'month') return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
    // week: 计算相对于起始周的周数
    var diffDays = Math.floor((date - s) / (24 * 60 * 60 * 1000));
    var weekNum = Math.floor(diffDays / 7) + 1;
    return '第' + weekNum + '周';
  }

  // 确保 tasks 中有 updatedAt 或 dueDate 字段来定位周期
  tasks.forEach(function(t) {
    var date = t.dueDate || t.updatedAt;
    if (!date) return;
    var d = new Date(date.slice(0, 10));
    if (d < s || d > e) return;
    var key = periodKey(d, periodType || 'week');
    if (!periods[key]) periods[key] = { total: 0, done: 0 };
    periods[key].total++;
    if (t.status === 'Done') periods[key].done++;
  });

  var result = [];
  Object.keys(periods).sort().forEach(function(k) {
    var p = periods[k];
    result.push({ label: k, rate: p.total > 0 ? Math.round((p.done / p.total) * 100) : 0 });
  });
  return result;
}
```

- [ ] **Step 4: 在文件底部暴露新增函数到全局作用域**

```javascript
// 在文件末尾的全局导出中追加
window.aggregateByProject = aggregateByProject;
window.aggregateByProjectType = aggregateByProjectType;
window.aggregateMultiPeriod = aggregateMultiPeriod;
```

- [ ] **Step 5: 验证并提交**

```bash
cd /Users/guqing/Documents/任务清单
node -e "
// 简单验证：加载 report-engine.js
// 检查函数是否存在
var fs = require('fs');
var src = fs.readFileSync('report-engine.js', 'utf-8');
console.log('aggregateByProject defined:', src.includes('function aggregateByProject'));
console.log('aggregateByProjectType defined:', src.includes('function aggregateByProjectType'));
console.log('aggregateMultiPeriod defined:', src.includes('function aggregateMultiPeriod'));
"
```

```bash
git add report-engine.js
git commit -m "feat: add project and multi-period aggregation methods to report engine"
```

---

### Task 2: 创建 chart-renderer.js — Canvas 图表绘制

**Files:**
- Create: `/Users/guqing/Documents/任务清单/chart-renderer.js`

新文件，封装 Canvas API 绘制柱状图和趋势线图（均以图片形式导出）。使用 2x 倍率提高清晰度，统一使用白色背景以适应 DOCX。

- [ ] **Step 1: 创建 chart-renderer.js，实现 drawBarChart 函数**

```javascript
/**
 * chart-renderer.js — Canvas 图表绘制
 * 纯浏览器端，通过 <script src="chart-renderer.js"> 加载
 * 绘制柱状图和趋势线图，输出 PNG 图片数据
 */

/**
 * 绘制柱状图并返回 PNG 的 Uint8Array
 * @param {Array} data       [{ label: "项目A", value: 85 }, ...]
 * @param {Object} options   { title: "图表标题", width: 600, height: 360, barColor: "#0071e3" }
 * @param {function} callback (uint8Array) => void
 */
function renderBarChart(data, options, callback) {
  if (!data || data.length === 0) {
    callback(new Uint8Array(0));
    return;
  }

  var opts = options || {};
  var w = opts.width || 600;
  var h = opts.height || 360;
  var title = opts.title || '';
  var barColor = opts.barColor || '#0071e3';
  var dpr = 2; // 2x 清晰度

  var canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 白色背景
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  var pad = { top: 40, right: 20, bottom: 50, left: 50 };
  var chartW = w - pad.left - pad.right;
  var chartH = h - pad.top - pad.bottom;

  // 标题
  if (title) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 24);
  }

  // 计算最大值
  var maxVal = 0;
  data.forEach(function(d) { if (d.value > maxVal) maxVal = d.value; });
  if (maxVal === 0) maxVal = 1;

  var barW = Math.min(40, chartW / data.length * 0.6);
  var gap = chartW / data.length;

  // Y 轴网格线
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  for (var i = 0; i <= 4; i++) {
    var y = pad.top + chartH - (chartH * i / 4);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillStyle = '#888888';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxVal * i / 4) + '', pad.left - 5, y + 4);
  }

  // 柱状图
  data.forEach(function(d, idx) {
    var x = pad.left + gap * idx + (gap - barW) / 2;
    var barH = (d.value / maxVal) * chartH;
    var y = pad.top + chartH - barH;

    // 柱体
    ctx.fillStyle = barColor;
    ctx.fillRect(x, y, barW, barH);

    // 数值
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.value + '', x + barW / 2, y - 6);

    // 标签
    ctx.fillStyle = '#666666';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var label = d.label.length > 6 ? d.label.slice(0, 6) + '..' : d.label;
    ctx.fillText(label, x + barW / 2, pad.top + chartH + 16);
  });

  canvas.toBlob(function(blob) {
    if (!blob) { callback(new Uint8Array(0)); return; }
    var reader = new FileReader();
    reader.onloadend = function() { callback(new Uint8Array(reader.result)); };
    reader.readAsArrayBuffer(blob);
  }, 'image/png');
}

/**
 * 绘制趋势线图并返回 PNG 的 Uint8Array
 * @param {Array} data       [{ label: "第1周", value: 60 }, ...]
 * @param {Object} options   { title: "图表标题", width: 600, height: 360, lineColor: "#34c759" }
 * @param {function} callback (uint8Array) => void
 */
function renderLineChart(data, options, callback) {
  if (!data || data.length === 0) {
    callback(new Uint8Array(0));
    return;
  }

  var opts = options || {};
  var w = opts.width || 600;
  var h = opts.height || 360;
  var title = opts.title || '';
  var lineColor = opts.lineColor || '#34c759';
  var dpr = 2;

  var canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  var pad = { top: 40, right: 30, bottom: 50, left: 50 };
  var chartW = w - pad.left - pad.right;
  var chartH = h - pad.top - pad.bottom;

  if (title) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 24);
  }

  var maxVal = 100; // 完成率用 0-100
  data.forEach(function(d) { if (d.value > maxVal) maxVal = Math.ceil(d.value / 10) * 10; });
  if (maxVal === 0) maxVal = 100;

  // Y 轴网格
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  for (var i = 0; i <= 4; i++) {
    var y = pad.top + chartH - (chartH * i / 4);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillStyle = '#888888';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxVal * i / 4) + '%', pad.left - 5, y + 4);
  }

  // 数据点
  var points = [];
  data.forEach(function(d, idx) {
    var x = pad.left + chartW * idx / (data.length - 1 || 1);
    var y = pad.top + chartH - (d.value / maxVal) * chartH;
    points.push({ x: x, y: y, label: d.label, value: d.value });
  });

  // 折线
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  points.forEach(function(p, idx) {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  // 数据点圆圈
  points.forEach(function(p) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 数值标注
  points.forEach(function(p) {
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.value + '%', p.x, p.y - 12);
  });

  // X 轴标签
  points.forEach(function(p) {
    ctx.fillStyle = '#666666';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, p.x, pad.top + chartH + 16);
  });

  canvas.toBlob(function(blob) {
    if (!blob) { callback(new Uint8Array(0)); return; }
    var reader = new FileReader();
    reader.onloadend = function() { callback(new Uint8Array(reader.result)); };
    reader.readAsArrayBuffer(blob);
  }, 'image/png');
}

// 全局导出
window.renderBarChart = renderBarChart;
window.renderLineChart = renderLineChart;
```

- [ ] **Step 2: 在 index.html 中引用 chart-renderer.js**

在 `</body>` 之前、`renderer.js` 之后（或其他 `<script>` 标签附近）加入：

```html
<script src="chart-renderer.js"></script>
```

注意放在 `ai-service.js` 和 `report-engine.js` 之后，`renderer.js` 之前——因为 renderer 会调用 chart-renderer 的函数。如果 `renderer.js` 已放在底部，则在它前面插入。

- [ ] **Step 3: 提交**

```bash
git add chart-renderer.js index.html
git commit -m "feat: add chart-renderer.js for Canvas-based bar and line chart drawing"
```

---

### Task 3: 新增咨询工程师模板到 report-templates.json

**Files:**
- Modify: `/Users/guqing/Documents/任务清单/report-templates.json`

- [ ] **Step 1: 在 JSON 数组末尾添加咨询工程师模板**

在最后一个模板的 `}` 之后、`]` 之前插入新模板。注意 JSON 逗号分隔。

```json
,
{
  "id": "engineer",
  "name": "咨询工程师",
  "category": "personal",
  "group": "个人模板",
  "icon": "🔌",
  "description": "电网咨询单位工程师周期性工作汇报模板，覆盖项目进度跟踪、项目类型分布分析及工作内容回顾",
  "reportTypes": ["weekly", "monthly", "yearly"],
  "reportConfigs": [
    {
      "reportType": "weekly",
      "sections": [
        {
          "id": "csl_weekly_kpi",
          "title": "一、本周核心指标",
          "type": "auto_table",
          "editable": false,
          "fields": [
            { "label": "本周完成事项", "source": "task_done_count" },
            { "label": "完成率", "source": "completion_rate" },
            { "label": "逾期事项", "source": "overdue_count" }
          ],
          "placeholder": null
        },
        {
          "id": "csl_weekly_progress",
          "title": "二、项目进度总览",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "请总结各项目本周进展情况、关键节点达成及需要协调的问题……"
        },
        {
          "id": "csl_weekly_tasks",
          "title": "三、详细工作内容",
          "type": "auto_list",
          "editable": false,
          "auto_source": "tasks_by_period",
          "placeholder": null
        },
        {
          "id": "csl_weekly_next",
          "title": "四、下周期计划",
          "type": "auto_suggest",
          "editable": true,
          "auto_source": "pending_tasks",
          "placeholder": "选择未完成任务作为下周重点，或手动补充下周工作计划……"
        }
      ]
    },
    {
      "reportType": "monthly",
      "sections": [
        {
          "id": "csl_monthly_kpi",
          "title": "一、本月重要计划详情与核心指标",
          "type": "auto_table",
          "editable": false,
          "fields": [
            { "label": "本月完成事项", "source": "task_done_count" },
            { "label": "完成率", "source": "completion_rate" },
            { "label": "任务总量", "source": "task_total" },
            { "label": "逾期事项", "source": "overdue_count" }
          ],
          "placeholder": null
        },
        {
          "id": "csl_monthly_progress",
          "title": "二、项目进度总览",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "请从项目维度总结本月工作，分析各项目推进情况及关键成果……"
        },
        {
          "id": "csl_monthly_type_dist",
          "title": "三、项目类型分布分析",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "请分析本月主导项目类型分布情况，不同类型项目的工作特点与管理策略……"
        },
        {
          "id": "csl_monthly_trend",
          "title": "四、多周期趋势分析",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "请分析近几个周期的工作量变化趋势及完成率波动原因……"
        },
        {
          "id": "csl_monthly_tasks",
          "title": "五、详细工作内容",
          "type": "auto_list",
          "editable": false,
          "auto_source": "tasks_by_period",
          "placeholder": null
        },
        {
          "id": "csl_monthly_summary",
          "title": "六、项目经验深度总结",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "请从本月完成的工作中提炼精选案例，总结经验教训与最佳实践……"
        },
        {
          "id": "csl_monthly_next",
          "title": "七、下周期计划",
          "type": "auto_suggest",
          "editable": true,
          "auto_source": "pending_tasks",
          "placeholder": "选择未完成任务作为下月重点，或手动设定下月工作计划……"
        }
      ]
    },
    {
      "reportType": "yearly",
      "sections": [
        {
          "id": "csl_yearly_kpi",
          "title": "一、年度核心指标",
          "type": "auto_table",
          "editable": false,
          "fields": [
            { "label": "年度完成事项", "source": "task_done_count" },
            { "label": "完成率", "source": "completion_rate" },
            { "label": "任务总量", "source": "task_total" }
          ],
          "placeholder": null
        },
        {
          "id": "csl_yearly_progress",
          "title": "二、年度项目进度总览",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "从全年项目维度总结推进情况，覆盖各项目的关键里程碑及最终成果……"
        },
        {
          "id": "csl_yearly_type_dist",
          "title": "三、项目类型分布分析",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "分析全年项目类型分布特征，不同类型项目的工作量占比及管理特点……"
        },
        {
          "id": "csl_yearly_trend",
          "title": "四、年度趋势分析",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "回顾全年月度完成率变化趋势，总结效率波动原因及改进方向……"
        },
        {
          "id": "csl_yearly_tasks",
          "title": "五、全年工作内容回顾",
          "type": "auto_list",
          "editable": false,
          "auto_source": "tasks_by_period",
          "placeholder": null
        },
        {
          "id": "csl_yearly_summary",
          "title": "六、年度经验总结",
          "type": "manual_edit",
          "editable": true,
          "placeholder": "总结全年典型项目案例、技术创新、管理改进及团队协作经验……"
        },
        {
          "id": "csl_yearly_next",
          "title": "七、次年工作计划",
          "type": "auto_suggest",
          "editable": true,
          "auto_source": "pending_tasks",
          "placeholder": "选择未完成任务作为次年工作基础，或手动设定次年工作规划方向……"
        }
      ]
    }
  ]
}
```

验证 JSON 合法性：
```bash
cd /Users/guqing/Documents/任务清单
node -e "JSON.parse(require('fs').readFileSync('report-templates.json','utf-8'))"
echo "JSON is valid"
```

- [ ] **Step 2: 提交**

```bash
git add report-templates.json
git commit -m "feat: add consulting engineer report template"
```

---

### Task 4: 更新 renderer.js — 集成报告生成与图表渲染

**Files:**
- Modify: `/Users/guqing/Documents/任务清单/renderer.js`

核心修改：在报告生成流程中，检测到咨询模板时，额外调用 chart-renderer.js 绘制图表，并在 HTML 预览中显示图表。同时将图表图片数据传递给 DOCX 导出。

- [ ] **Step 1: 找到报告生成函数（根据之前的代码分析，显示报告内容的核心逻辑在 showReport 或类似函数中）**

在 report-generation 相关代码中（大概 470-550 行），找到显示报告内容后，在生成 sections 数据的同时收集 chart data。

- [ ] **Step 2: 在报告生成流程中，检测模板类型并收集图表数据**

在 `showReport` 或报告渲染流程中，在构建 section 数据之前添加图表数据收集逻辑：

```javascript
// 在 report template 渲染函数中，找到 template 变量使用的地方
// 并在生成 sections 之前添加以下逻辑

var chartImages = []; // 存储 { sectionId, imageBuffer } 用于 DOCX 导出

// 仅在咨询模板下生成图表
if (template && template.id === 'consulting') {
  var projects = state.projects || [];
  var filteredTasks = filterTasksByRange(tasks, startDate, endDate);

  // 1. 项目进度柱状图（用于章节一和章节二）
  var projectData = aggregateByProject(filteredTasks, projects);
  // 取前 8 个项目，避免图表拥挤
  if (projectData.length > 8) projectData = projectData.slice(0, 8);
  var progressBarOpts = { title: '项目完成率对比', width: 600, height: 360, barColor: '#0071e3' };

  // 2. 项目类型分布柱状图（用于章节三）
  var typeData = aggregateByProjectType(projects);
  var typeBarOpts = { title: '项目类型分布', width: 600, height: 360, barColor: '#ff9500' };

  // 3. 多周期趋势线图（用于章节四）
  // 如果是月报，取前 4 个月的数据
  var periodType = reportType === 'yearly' ? 'month' : 'week';
  var trendData = aggregateMultiPeriod(tasks, startDate, endDate, periodType);
  var trendOpts = { title: reportType === 'yearly' ? '月度完成率趋势' : '周完成率趋势', width: 600, height: 360, lineColor: '#34c759' };

  // 使用 Promise 包装异步图表渲染
  function renderChartToBuffer(fn, data, opts) {
    return new Promise(function(resolve) {
      fn(data, opts, function(buffer) { resolve(buffer); });
    });
  }

  // 存储图表 Promise
  window.__chartBuffers = {
    progress: renderChartToBuffer(renderBarChart, projectData, progressBarOpts),
    type: renderChartToBuffer(renderBarChart, typeData, typeBarOpts),
    trend: renderChartToBuffer(renderLineChart, trendData, trendOpts)
  };
}
```

注意：这个逻辑需要放到 AI 内容生成**之后**、HTML 预览渲染**的同时或之后**。图表数据后续在导出时使用。

- [ ] **Step 3: 在 HTML 预览中为图表预留位置**

在报告 HTML 渲染循环中（大概 640-680 行），找到章节渲染的 `switch (section.type)` 逻辑。在每个章节的 HTML 中添加图表容器（如果该章节需要图表）：

在渲染章节标题和内容后，添加图表占位：

```javascript
// 在章节渲染循环中，每个章节渲染完成后追加图表
// 找到 renderSection 或类似的循环逻辑，在创建 section 的 html 之后添加：

// 如果是咨询模板且该章节需要图表
if (template && template.id === 'consulting') {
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
```

在报告 HTML 全部渲染完成后（在 `<div class="report-content">` 填充后），添加异步图表渲染：

```javascript
// 在报告 HTML 渲染完成之后，大约在 container.innerHTML = html 之后的位置
// 添加图表渲染（异步，不影响首屏）

if (window.__chartBuffers && template.id === 'consulting') {
  // 等待所有图表渲染完成
  Promise.all([
    window.__chartBuffers.progress,
    window.__chartBuffers.type,
    window.__chartBuffers.trend
  ]).then(function(buffers) {
    // 将图表插入到 HTML 预览中
    var progressEl = document.getElementById('chart-progress');
    var typeEl = document.getElementById('chart-type');
    var trendEl = document.getElementById('chart-trend');

    if (progressEl && buffers[0].length > 0) {
      var blob = new Blob([buffers[0]], { type: 'image/png' });
      var url = URL.createObjectURL(blob);
      progressEl.innerHTML = '<img src="' + url + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
    }
    if (typeEl && buffers[1].length > 0) {
      var blob = new Blob([buffers[1]], { type: 'image/png' });
      var url = URL.createObjectURL(blob);
      typeEl.innerHTML = '<img src="' + url + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
    }
    if (trendEl && buffers[2].length > 0) {
      var blob = new Blob([buffers[2]], { type: 'image/png' });
      var url = URL.createObjectURL(blob);
      trendEl.innerHTML = '<img src="' + url + '" style="max-width:100%;border:1px solid #eee;border-radius:4px;" />';
    }
  });
}
```

- [ ] **Step 4: 在导出 DOCX 时传递图表数据**

找到导出按钮的点击处理（大约 720-760 行），在构建 `reportData` 时加入图表数据：

```javascript
// 在 btn-export-docx 的点击处理函数中，构建 reportData 时追加图表
var reportData = {
  title: esc(template.icon || '') + ' ' + esc(template.name) + ' · ' + typeLabel,
  dateRange: startDate + ' ~ ' + endDate,
  sections: sections.map(function(s) {
    return {
      id: s.id,
      title: s.title,
      type: s.type,
      data: s.data,
      aiContent: s.aiContent,
      placeholder: s.placeholder
    };
  }),
  // 新增：图表数据
  chartImages: []
};

// 等待图表渲染完成后添加
if (window.__chartBuffers) {
  Promise.all([
    window.__chartBuffers.progress,
    window.__chartBuffers.type,
    window.__chartBuffers.trend
  ]).then(function(buffers) {
    reportData.chartImages.push({ sectionId: 'progress', imageBuffer: buffers[0] });
    reportData.chartImages.push({ sectionId: 'type', imageBuffer: buffers[1] });
    reportData.chartImages.push({ sectionId: 'trend', imageBuffer: buffers[2] });
  });
}
```

- [ ] **Step 5: 添加图表容器的 CSS 样式**

在 styles.css 中新增图表样式：

```css
/* 图表样式 */
.report-chart {
  margin: 16px 0;
  text-align: center;
  min-height: 200px;
}
.chart-loading {
  color: #999;
  font-size: 13px;
  padding: 60px 0;
  text-align: center;
}
```

- [ ] **Step 6: 提交**

```bash
git add renderer.js styles.css
git commit -m "feat: integrate chart rendering into report generation flow"
```

---

### Task 5: 更新 ai-service.js — 新增咨询模板的 AI prompt

**Files:**
- Modify: `/Users/guqing/Documents/任务清单/ai-service.js`

- [ ] **Step 1: 在 buildReportPrompts 函数中，为 consulting 模板定制系统指令和提示词**

找到 `buildReportPrompts` 函数，在构建 `systemPrompt` 和 `userContent` 的地方，检测模板名称为"咨询工程师"时使用定制 prompt。

```javascript
// 在 buildReportPrompts 函数开头部分，添加 consulting 定制指令
var isConsulting = template.id === 'consulting';

// 修改 systemPrompt 构建逻辑（找到原有 systemPrompt 赋值处）
var systemPrompt;
if (isConsulting) {
  systemPrompt = '你是一位资深电网咨询工程师，负责撰写专业的工作报告。\n\n' +
    '【关键指令】\n' +
    '- 每个需要AI书写的章节写出500字以上的深度分析\n' +
    '- 要有咨询视角：项目推进情况、技术问题分析、管理建议\n' +
    '- 使用正式、专业的书面语言，体现工程咨询的专业性\n' +
    '- 结合电网行业特点（如可研、初设、施工图等阶段）进行评述\n' +
    '- 直接输出报告正文，不要解释\n\n' +
    '【输出格式】每个章节以【章节标题】开头，章节之间用---分隔。\n\n' +
    '【章节结构说明】\n' +
    '- 项目进度总览/年度项目进度总览：从项目维度分析推进情况，关键成果与待解决问题\n' +
    '- 项目类型分布分析：分析不同项目类型（如建筑、电气、线路等）的工作分布特点\n' +
    '- 多周期趋势分析/年度趋势分析：分析完成率变化趋势，寻找规律与改进方向\n' +
    '- 项目经验深度总结/年度经验总结：提炼典型案例，总结最佳实践与教训\n';
} else {
  systemPrompt = '你是一个资深' + template.name + '报告撰写专家。\n\n' +
    // ... 原有逻辑保持不变 ...
}
```

在 `userContent` 部分，针对 consulting 模板添加项目维度的额外数据：

```javascript
// 在 userContent 构建中，在统计摘要之后插入项目维度数据
if (isConsulting && typeof aggregateByProject === 'function' && state && state.projects) {
  var filtered = filterTasksByRange(tasks, start, end);
  var projStats = aggregateByProject(filtered, state.projects);
  if (projStats && projStats.length > 0) {
    userContent += '\n===== 项目进度情况 =====\n';
    projStats.forEach(function(p) {
      userContent += '- ' + p.label + '：已完成 ' + p.done + '/' + p.total + '，完成率 ' + p.rate + '%\n';
    });
  }

  var typeStats = aggregateByProjectType(state.projects);
  if (typeStats && typeStats.length > 0) {
    userContent += '\n===== 项目类型分布 =====\n';
    typeStats.forEach(function(t) {
      userContent += '- ' + t.label + '：' + t.count + ' 个项目\n';
    });
  }
}
```

注意：`state` 在 ai-service.js 中不可直接使用，需要在 renderer.js 调用 `buildReportPrompts` 时通过参数传入或利用已有的 `tasks` 数据。建议将 projects 数据通过 `tasks` 对象附带传递，或者在 `buildReportPrompts` 中新增一个 `extraData` 参数：

```javascript
function buildReportPrompts(template, reportType, tasks, stats, extraData) {
  // extraData 可包含 { projects, projectStats, typeStats }
  // ...
}
```

并更新 renderer.js 中对 `buildReportPrompts` 的调用。

- [ ] **Step 2: 提交**

```bash
git add ai-service.js renderer.js
git commit -m "feat: customize AI prompts for consulting engineer template"
```

---

### Task 6: 更新 main.js — DOCX 导出支持 ImageRun 嵌入图片

**Files:**
- Modify: `/Users/guqing/Documents/任务清单/main.js`

- [ ] **Step 1: 在文件顶部导入 ImageRun 和 ImageFitType（如果需要）**

```javascript
const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, AlignmentType, ImageRun } = require('docx');
```

- [ ] **Step 2: 在 export-docx handler 中，接收 chartImages 并嵌入到章节之间**

找到 `ipcMain.handle('export-docx', ...)` 处理函数，修改 section 遍历逻辑，在合适的位置插入图表图片：

```javascript
ipcMain.handle('export-docx', async (event, reportData) => {
  const browserWin = BrowserWindow.fromWebContents(event.sender);
  if (!browserWin) throw new Error('Window not found');
  const { filePath } = await dialog.showSaveDialog(browserWin, {
    defaultPath: `report-${new Date().toISOString().slice(0, 10)}.docx`,
    filters: [{ name: 'Word 文档', extensions: ['docx'] }]
  });
  if (!filePath) return { success: false, reason: 'cancelled' };

  const { title, dateRange, sections, chartImages } = reportData;
  const children = [];

  children.push(new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 36 })], alignment: AlignmentType.CENTER, spacing: { after: 100 } }));
  if (dateRange) {
    children.push(new Paragraph({ children: [new TextRun({ text: dateRange, size: 20, color: '888888' })], alignment: AlignmentType.CENTER, spacing: { after: 400 } }));
  }

  // 构建图表查找表
  var chartMap = {};
  if (chartImages && chartImages.length > 0) {
    chartImages.forEach(function(c) { chartMap[c.sectionId] = c.imageBuffer; });
  }

  sections.forEach((section) => {
    children.push(new Paragraph({ children: [new TextRun({ text: section.title, bold: true, size: 24 })], spacing: { before: 300, after: 200 } }));

    // 原有内容渲染逻辑（与现有代码一致）
    if (section.type === 'auto_table' && section.data && section.data.length > 0) {
      // ... 保留现有 auto_table 渲染 ...
    } else if (section.type === 'auto_list' && section.data) {
      // ... 保留现有 auto_list 渲染 ...
    } else if (section.type === 'auto_suggest') {
      // ... 保留现有 auto_suggest 渲染 ...
    } else {
      var docxContent = section.data || section.aiContent || section.placeholder || '';
      if (typeof docxContent === 'string' && docxContent.length > 0) {
        children.push(new Paragraph({
          children: [new TextRun({ text: docxContent, size: 20 })],
          spacing: { after: 200 }
        }));
      }
    }

    // 在章节内容之后插入该章节的图表图片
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
      var imgWidthEMU = 4800000;  // ~5 英寸宽
      var imgHeightEMU = 2880000; // ~3 英寸高，保持 5:3 比例

      children.push(new Paragraph({
        children: [
          new ImageRun({
            data: imgBuffer,
            type: 'png',
            transformation: { width: imgWidthEMU, height: imgHeightEMU }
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
```

注意：保留现有的 auto_table、auto_list、auto_suggest 渲染逻辑不变，仅追加图表嵌入。

- [ ] **Step 2: 提交**

```bash
git add main.js
git commit -m "feat: embed chart images in DOCX export using ImageRun"
```

---

### Task 7: 集成测试验证

- [ ] **Step 1: App 构建与启动验证**

```bash
cd /Users/guqing/Documents/任务清单
npm start
```

验证：
1. 打开 App 后，报表界面中"选择模板"下拉框出现"咨询工程师"选项
2. 选择周报类型，能正常显示简化版 4 章结构
3. 选择月报类型，能正常显示完整 7 章结构

- [ ] **Step 2: AI 内容生成验证**

配置 DeepSeek API key，生成月报，观察：
1. AI 能否根据定制的 prompt 生成工程咨询风格的内容
2. 项目进度分析、类型分布分析、趋势分析、案例总结是否合理

- [ ] **Step 3: 图表预览验证**

1. 月报预览中，核心指标/项目进度章节显示柱状图
2. 项目类型分布章节显示类型柱状图
3. 趋势分析章节显示趋势线图

- [ ] **Step 4: DOCX 导出验证**

1. 点击"导出 Word"，选择保存路径
2. 打开生成的 .docx 文件
3. 验证：标题、日期范围正确
4. 验证：各章节标题和内容完整
5. 验证：图表图片正确嵌入（可点击、可另存为图片）
6. 验证：auto_table、auto_list 等原有功能不受影响

- [ ] **Step 5: 回归验证**

1. 切换到其他模板（如研发、销售），确认原有模板功能正常
2. 导出其他模板的 DOCX，确认不受 chartImages 为空的影响
3. 检查无项目数据时图表显示"暂无数据"

- [ ] **Step 6: 最终提交**

```bash
git add -A
git commit -m "feat: complete consulting engineer report template with charts"
git push
```
