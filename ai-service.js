// ai-service.js — AI 配置预设 + prompt 组装
// 通过 <script> 标签在浏览器上下文加载

const AI_PRESETS = {
  deepseek:  { endpoint: 'https://api.deepseek.com', model: 'deepseek-v4-flash' },
  qwen:      { endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  moonshot:  { endpoint: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  glm:       { endpoint: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  custom:    { endpoint: '', model: '' },
};

function getPresetEndpoint(provider) {
  return AI_PRESETS[provider] ? AI_PRESETS[provider].endpoint : '';
}

function getPresetModel(provider) {
  return AI_PRESETS[provider] ? AI_PRESETS[provider].model : '';
}

/**
 * 组装 AI 报告生成的 prompt
 * @param {Object} template - 模板对象（含 name, reportConfigs）
 * @param {string} reportType - weekly/monthly/yearly
 * @param {Array} tasks - 时间范围内任务
 * @param {Object} stats - 聚合统计
 * @returns {Object} { systemPrompt, userPrompt }
 */
function buildReportPrompts(template, reportType, tasks, stats) {
  var typeLabel = { weekly: '周报', monthly: '月报', yearly: '年终总结' }[reportType] || '报告';
  var configs = (template.reportConfigs || []).find(function(c) { return c.reportType === reportType; });
  if (!configs) throw new Error('No config for ' + reportType);

  // 筛选 AI 需要生成的章节（manual_edit 和 auto_suggest）
  var aiSections = configs.sections.filter(function(s) { return s.type === 'manual_edit' || s.type === 'auto_suggest'; });

  // 系统指令 — engineer 模板使用电网咨询专区 prompt
  var systemPrompt;
  if (template.id === 'engineer') {
    systemPrompt = '你是一位资深电网咨询工程师，负责撰写专业的工作报告。\n\n' +
      '【关键指令】\n' +
      '- 每个需要AI书写的章节写出500字以上的深度分析\n' +
      '- 要有咨询视角：项目推进情况、技术问题分析、管理建议\n' +
      '- 使用正式、专业的书面语言，体现工程咨询的专业性\n' +
      '- 结合电网行业特点（可研、初设、施工图、概算、结算等阶段）进行评述\n' +
      '- 直接输出报告正文，不要解释\n\n' +
      '【输出格式】每个章节以【章节标题】开头，章节之间用---分隔。\n\n' +
      '【章节结构说明】\n' +
      '- 项目进度总览/年度项目进度总览：从项目维度分析推进情况，关键成果与待解决问题\n' +
      '- 项目类型分布分析：分析不同项目类型（建筑、电气、线路等）的工作分布特点\n' +
      '- 多周期趋势分析/年度趋势分析：分析完成率变化趋势，寻找规律与改进方向\n' +
      '- 项目经验深度总结/年度经验总结：提炼典型案例，总结最佳实践与教训\n';
  } else {
    systemPrompt = '你是一个资深' + template.name + '报告撰写专家。\n\n' +
      '【关键指令】\n' +
      '- 每章节需要写出500字以上的深度分析，要有观点、有洞察、有建议\n' +
      '- 不要简单罗列任务列表，那是流水账，不是报告\n' +
      '- 要有分析视角：为什么做得好？为什么有问题？怎么改进？\n' +
      '- 使用正式、专业的书面语言\n' +
      '- 直接输出报告正文，不要解释\n\n' +
      '【输出格式】每个章节以【章节标题】开头，章节之间用---分隔。';
  }

// 用户消息 - 章节结构
    var userContent = '报告类型：' + template.name + '·' + typeLabel + '\n\n' +
    '请为以下每个章节写500字以上的分析报告，要有观点、有分析、有建议，不要重复任务列表。\n\n' +
    '需要生成的章节：\n';
  aiSections.forEach(function(s) {
    userContent += '【' + s.title + '】\n' + (s.placeholder || '') + '\n\n';
  });

  // 统计摘要
  var today = new Date().toISOString().slice(0, 10);
  var overdue = tasks.filter(function(t) { return t.status !== 'Done' && t.dueDate && t.dueDate < today; });
  var doneTasks = tasks.filter(function(t) { return t.status === 'Done'; });
  var pendingTasks = tasks.filter(function(t) { return t.status !== 'Done'; });

  userContent += '\n===== 统计摘要 =====\n';
  userContent += '总任务数：' + stats.total + ' | 已完成：' + stats.done + ' | 进行中：' + stats.doing + ' | 未开始：' + stats.todo + ' | 完成率：' + stats.rate + '% | 逾期：' + overdue.length + '\n';

  var cats = Object.keys(stats.byCategory);
  if (cats.length > 0) {
    userContent += '\n按分类：\n';
    cats.forEach(function(k) {
      userContent += '  ' + k + '：' + (stats.byCategory[k].done || 0) + '/' + (stats.byCategory[k].total || 0) + '\n';
    });
  }

  userContent += '\n===== 已完成任务 =====\n';
  var doneLimit = doneTasks.slice(0, 50);
  doneLimit.forEach(function(t) {
    userContent += '- ' + t.title + ' [' + t.priority + ']' + (t.category ? ' · ' + t.category : '') + (t.dueDate ? ' 截止：' + t.dueDate : '') + '\n';
  });

  userContent += '\n===== 待办任务 =====\n';
  var pendingLimit = pendingTasks.slice(0, 50);
  pendingLimit.forEach(function(t) {
    var overdueTag = t.dueDate && t.dueDate < today ? ' ⚠️已逾期' : '';
    userContent += '- ' + t.title + ' [' + t.priority + ']' + (t.category ? ' · ' + t.category : '') + (t.dueDate ? ' 截止：' + t.dueDate : '') + overdueTag + '\n';
  });

  return { systemPrompt: systemPrompt, userPrompt: userContent };
}

// 全局导出供 renderer.js 使用
window.AI_PRESETS = AI_PRESETS;
window.getPresetEndpoint = getPresetEndpoint;
window.getPresetModel = getPresetModel;
window.buildReportPrompts = buildReportPrompts;
