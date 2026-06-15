/**
 * report-engine.js --- 数据聚合引擎
 * 纯浏览器端 JavaScript，通过 <script src="report-engine.js"> 加载
 * 提供数据聚合与报表填充功能
 */

/**
 * 按日期范围筛选任务
 * 只要 dueDate 或 updatedAt 在 [start, end] 范围内即纳入
 * @param {Array} tasks
 * @param {string} start YYYY-MM-DD
 * @param {string} end   YYYY-MM-DD
 * @returns {Array}
 */
function filterTasksByRange(tasks, start, end) {
  if (!tasks) return [];

  return tasks.filter(function(t) {
    var dueMatch = t.dueDate && t.dueDate.slice(0, 10) >= start && t.dueDate.slice(0, 10) <= end;
    var updateMatch = t.updatedAt && t.updatedAt.slice(0, 10) >= start && t.updatedAt.slice(0, 10) <= end;
    return dueMatch || updateMatch;
  });
}

/**
 * 聚合统计数据
 * @param {Array} tasks 已按范围筛选过的任务列表
 * @returns {Object}
 */
function aggregateStats(tasks) {
  if (!tasks) return { total: 0, done: 0, doing: 0, todo: 0, rate: 0, byCategory: {}, byPriority: {}, overdue: [], dailyTrend: {} };

  var total = tasks.length;
  var done  = tasks.filter(function(t) { return t.status === 'Done';  }).length;
  var doing = tasks.filter(function(t) { return t.status === 'Doing'; }).length;
  var todo  = tasks.filter(function(t) { return t.status === 'Todo';  }).length;
  var rate  = total > 0 ? Math.round((done / total) * 100) : 0;

  var byCategory = {};
  var byPriority = {};
  var today = new Date().toISOString().slice(0, 10);
  var overdue = [];
  var dailyTrend = {};

  tasks.forEach(function(t) {
    /* 按分类统计 */
    var cat = t.category || '\u672a\u5206\u7c7b';
    if (!byCategory[cat]) byCategory[cat] = { total: 0, done: 0 };
    byCategory[cat].total++;
    if (t.status === 'Done') byCategory[cat].done++;

    /* 按优先级统计 */
    var p = t.priority || 'P2';
    if (!byPriority[p]) byPriority[p] = { total: 0, done: 0 };
    byPriority[p].total++;
    if (t.status === 'Done') byPriority[p].done++;

    /* 每日趋势 */
    var d = t.dueDate || '\u65e0\u65e5\u671f';
    if (!dailyTrend[d]) dailyTrend[d] = { total: 0, done: 0 };
    dailyTrend[d].total++;
    if (t.status === 'Done') dailyTrend[d].done++;
  });

  /* 逾期任务：未完成且 dueDate 早于今天 */
  overdue = tasks.filter(function(t) {
    return t.status !== 'Done' && t.dueDate && t.dueDate < today;
  });

  return {
    total: total,
    done: done,
    doing: doing,
    todo: todo,
    rate: rate,
    byCategory: byCategory,
    byPriority: byPriority,
    overdue: overdue,
    dailyTrend: dailyTrend
  };
}

/**
 * 填充单个报表区块
 * @param {Object} section  区块定义对象
 * @param {Object} stats    聚合统计
 * @param {Array}  tasks    筛选后的任务列表
 * @returns {Object}
 */

/**
 * Generate draft content for manual_edit sections
 * @param {Object} section  Section definition
 * @param {Object} stats    Aggregated stats
 * @param {Array}  tasks    Filtered tasks
 * @returns {string} Draft content
 */
function generateManualContent(section, stats, tasks) {
  if (!section) return "";
  var id = section.id || "";
  var doneTasks = tasks.filter(function(t) { return t.status === "Done"; });
  var pendingTasks = tasks.filter(function(t) { return t.status !== "Done"; });
  var highPriPending = pendingTasks.filter(function(t) { return t.priority === "P0" || t.priority === "P1"; });
  var overdueTasks = stats.overdue || [];
  var lines = [];

  // Analysis / review / summary sections
  if (/analysis|review|summary|tech|yearly/.test(id)) {
    var rateDesc = stats.rate >= 80 ? "工作推进顺利，总体达标。" : stats.rate >= 50 ? "部分工作已按计划完成，仍有提升空间。" : "完成率偏低，需重点推进。";
    lines.push("【工作完成情况】本月共有任务 " + stats.total + " 项，已完成 " + stats.done + " 项，完成率 " + stats.rate + "%。" + rateDesc);
    var cats = Object.keys(stats.byCategory);
    if (cats.length > 0) {
      var catStr = cats.map(function(k) { return k + "(" + (stats.byCategory[k].done || 0) + "/" + (stats.byCategory[k].total || 0) + ")"; }).join("、");
      lines.push("【分类统计】" + catStr + "。");
    }
    if (overdueTasks.length > 0) {
      var overdueNames = overdueTasks.slice(0,3).map(function(t) { return t.title; }).join("、");
      lines.push("【逾期风险】共有 " + overdueTasks.length + " 项任务逾期，需重点关注：" + overdueNames + (overdueTasks.length > 3 ? "等" + overdueTasks.length + "项" : "") + "。");
    } else {
      lines.push("【逾期风险】本月无逾期任务，时效控制良好。");
    }
    if (doneTasks.length > 0) {
      var doneNames = doneTasks.slice(0,5).map(function(t) { return "《" + t.title + "》"; }).join("、");
      lines.push("【完成亮点】本月完成的重要工作包括：" + doneNames + (doneTasks.length > 5 ? "等" + doneTasks.length + "项" : "") + "。");
    }
  }

  // Resource / support / evaluation sections
  if (/resource|support|invest|budget|eval/.test(id)) {
    if (highPriPending.length > 0) {
      var priNames = highPriPending.slice(0,4).map(function(t) { return "《" + t.title + "》"; }).join("、");
      lines.push("【资源需求】为提高" + highPriPending.length + "项高优先级任务的推进效率，建议协调以下资源：" + priNames + (highPriPending.length > 4 ? "等" : "") + "。");
    }
    if (overdueTasks.length > 0) {
      lines.push("【风险预警】" + overdueTasks.length + "项任务逾期未完成，可能影响整体进度，建议加大资源投入或调整计划安排。");
    }
    lines.push("【支持事项】请上级协调相关部门配合，保障关键节点按时达成。");
  }

  // Planning sections
  if (/next|plan|schedule/.test(id)) {
    var sorted = highPriPending.slice().sort(function(a,b) { return (a.dueDate||"").localeCompare(b.dueDate||""); });
    if (sorted.length > 0) {
      lines.push("【下阶段重点】基于当前任务状态，下阶段重点推进以下工作：");
      sorted.slice(0,6).forEach(function(t, i) {
        var prio = t.priority === "P0" ? " 【P0】" : " 【P1】";
        var date = t.dueDate ? "（截止：" + t.dueDate + "）" : "";
        lines.push((i+1) + ". 《" + t.title + "》" + date + prio);
      });
    } else {
      lines.push("【下阶段计划】当前暂无待办高优先级任务，请根据实际工作安排补充下阶段计划。");
    }
  }

  // Default: generic summary
  if (lines.length === 0) {
    lines.push("本月共有任务 " + stats.total + " 项，已完成 " + stats.done + " 项，完成率 " + stats.rate + "%。");
    if (doneTasks.length > 0) {
      lines.push("已完成的重要事项：" + doneTasks.slice(0,4).map(function(t) { return t.title; }).join("、") + (doneTasks.length > 4 ? "等" + doneTasks.length + "项" : "") + "。");
    }
    if (pendingTasks.length > 0) {
      lines.push("待办事项：" + pendingTasks.slice(0,4).map(function(t) { return t.title; }).join("、") + (pendingTasks.length > 4 ? "等" + pendingTasks.length + "项" : "") + "。");
    }
    lines.push("请根据实际情况补充完善以上内容。");
  }

  return lines.join("\n\n");
}

function fillSection(section, stats, tasks) {
  if (!section) return null;

  var result = {
    id: section.id,
    title: section.title,
    type: section.type,
    editable: !!section.editable,
    placeholder: section.placeholder || null
  };

  switch (section.type) {
    case 'auto_table': {
      if (!section.fields || !Array.isArray(section.fields)) {
        result.data = [];
        break;
      }
      var rows = section.fields.map(function(f) {
        var value = '';
        switch (f.source) {
          case 'task_done_count':
            value = stats.done;
            break;
          case 'completion_rate':
            value = stats.rate + '%';
            break;
          case 'task_count_danger':
            value = tasks.filter(function(t) {
              return t.category === '\u5b89\u5168' && t.status !== 'Done';
            }).length;
            break;
          case 'task_total':
            value = stats.total;
            break;
          case 'overdue_count':
            value = stats.overdue.length;
            break;
          default:
            value = '\u2014';
        }
        return { label: f.label, value: value };
      });
      result.data = rows;
      break;
    }

    case 'auto_list': {
      result.data = {
        completed:  tasks.filter(function(t) { return t.status === 'Done';  }),
        inProgress: tasks.filter(function(t) { return t.status === 'Doing'; }),
        pending:    tasks.filter(function(t) { return t.status === 'Todo';  })
      };
      break;
    }

    case 'auto_suggest': {
      var today = new Date().toISOString().slice(0, 10);
      var endDate = new Date();
      endDate.setMonth(endDate.getMonth() + 2);
      var endStr = endDate.toISOString().slice(0, 10);
      result.data = tasks.filter(function(t) {
        return t.status !== 'Done' && t.dueDate && t.dueDate >= today && t.dueDate <= endStr;
      });
      break;
    }

    case 'manual_edit': {
      result.data = generateManualContent(section, stats, tasks);
      break;
    }

    default: {
      result.data = null;
      break;
    }
  }

  return result;
}

/**
 * 主入口：生成报表
 * 1. 按日期范围筛选任务
 * 2. 聚合统计数据
 * 3. 填充每个区块定义
 *
 * @param {Array}  tasks       全量任务列表
 * @param {Array}  sectionDefs 区块定义数组
 * @param {string} start       日期范围起点 YYYY-MM-DD
 * @param {string} end         日期范围终点 YYYY-MM-DD
 * @returns {Array}
 */
function buildReport(tasks, sectionDefs, start, end) {
  if (!tasks || !sectionDefs) return [];

  var filtered = filterTasksByRange(tasks, start, end);
  var stats    = aggregateStats(filtered);
  return sectionDefs.map(function(section) {
    return fillSection(section, stats, filtered);
  });
}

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
  var periods = {};

  function periodKey(date, type) {
    if (type === 'month') return date.getFullYear() + '-' + (date.getMonth() + 1 < 10 ? '0' : '') + (date.getMonth() + 1);
    var diffDays = Math.floor((date - s) / (24 * 60 * 60 * 1000));
    var weekNum = Math.floor(diffDays / 7) + 1;
    return '第' + weekNum + '周';
  }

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
  Object.keys(periods).sort(function(a, b) { var na = parseInt(a.replace(/\D/g, ""), 10) || 0; var nb = parseInt(b.replace(/\D/g, ""), 10) || 0; if (na !== nb) return na - nb; return a.localeCompare(b); }).forEach(function(k) {
    var p = periods[k];
    result.push({ label: k, rate: p.total > 0 ? Math.round((p.done / p.total) * 100) : 0 });
  });
  return result;
}

// Global exports
window.aggregateByProject = aggregateByProject;
window.aggregateByProjectType = aggregateByProjectType;
window.aggregateMultiPeriod = aggregateMultiPeriod;
