# 咨询工程师专属报告模板 · 设计文档

## 1. 概述

在现有任务管理应用基础上，为电网咨询单位的咨询工程师（算量、编写、审查）添加个性化报告模板，支持周报/月报/年终总结三种类型，在 DOCX 导出中嵌入真实图表（柱状图、趋势线），AI 内容基于 DeepSeek 模型生成。

## 2. 报告类型与结构

### 2.1 周报（简化版，4 章）

| 章节 | 标题 | 类型 | 图表 |
|------|------|------|------|
| 一 | 本周核心指标 | auto_table + 柱状图 | 完成率柱状图 |
| 二 | 项目进度总览 | AI 分析 + 柱状图 | 项目进度对比柱状图 |
| 三 | 详细工作内容 | auto_list + AI 分析 | — |
| 四 | 下周期计划 | auto_suggest | — |

### 2.2 月报（完整版，7 章）

| 章节 | 标题 | 类型 | 图表 |
|------|------|------|------|
| 一 | 本月重要计划详情 + 核心指标 | auto_table + 柱状图 | 完成率柱状图 |
| 二 | 项目进度总览 | AI 分析 + 柱状图 | 项目进度对比柱状图 |
| 三 | 项目类型分布分析 | AI 分析 + 柱状图 | 项目类型分布柱状图 |
| 四 | 多周期趋势分析 | 趋势线图 + AI 分析 | 连续周期趋势线图 |
| 五 | 详细工作内容 | auto_list + AI 分析 | — |
| 六 | 项目经验深度总结 | AI 深度分析（精选案例） | — |
| 七 | 下周期计划 | auto_suggest | — |

### 2.3 年终总结（完整版，7 章）

与月报结构一致，但 AI 生成内容以全年视角撰写。

## 3. 技术架构

### 3.1 数据流

```
任务数据 (localStorage)
  → report-engine.js: 按时间范围筛选 + 聚合统计
    → renderer.js:
      ├─ 构建 HTML 预览（现有逻辑）
      ├─ 调用 AI（DeepSeek）生成文字章节（现有逻辑）
      └─ 调用 chart-renderer.js 绘制三张图表到 Canvas → 导出 PNG
        → main.js: 组装 DOCX（文字 + ImageRun 嵌入图片）
```

### 3.2 组件职责

| 组件 | 职责 | 变更范围 |
|------|------|----------|
| `report-templates.json` | 新增"咨询工程师"模板定义 | 新增 |
| `chart-renderer.js` | 封装 Canvas 绘图函数（新文件） | 新增 |
| `renderer.js` | 集成图表渲染、导出数据传递 | 修改 |
| `main.js` | DOCX 导出支持 ImageRun 嵌入图片 | 修改 |
| `ai-service.js` | 新增咨询模板的 prompt 模板 | 修改 |
| `report-engine.js` | 扩展聚合字段（按项目/按工作类型） | 可能修改 |

### 3.3 DeepSeek 的角色

DeepSeek 负责所有文字内容生成，图表由 Canvas API 绘制后以图片形式嵌入：

- **趋势分析**：基于多个周期的完成率数据，用文字描述变化趋势
- **项目分析**：对项目进度进行评述、归因、建议
- **案例总结**：从已完成任务中提取精选案例，撰写经验总结
- **计划建议**：基于待办任务生成下周期重点计划建议

## 4. 图表绘制方案

采用 **原生 Canvas API**（方案 A），零依赖。

### 4.1 柱状图 (Bar Chart) — 完成率/项目进度

```
输入: [{ label: "项目A", value: 85 }, { label: "项目B", value: 60 }, ...]
绘制: 垂直柱状图，柱顶标注数值，底部显示项目名称
导出: canvas.toBlob('image/png') → Uint8Array
```

### 4.2 柱状图 (Bar Chart) — 项目类型分布

```
输入: [{ label: "建筑", value: 5 }, { label: "电气", value: 8 }, { label: "线路", value: 3 }, { label: "结算审核", value: 4 }, ...]  // 值为拥有该类型的项目数
绘制: 垂直柱状图，X 轴为项目类型，柱高为该类型的项目数，柱顶标注数值
导出: canvas.toBlob('image/png') → Uint8Array
```

### 4.3 趋势线 (Line Chart) — 多周期变化

```
输入: [{ label: "第1周", value: 60 }, { label: "第2周", value: 72 }, ...]
绘制: 坐标轴 + 折线 + 数据点，X 轴标签为周期
导出: canvas.toBlob('image/png') → Uint8Array
```

### 4.4 导出到 DOCX 的方式

```javascript
// main.js 中使用 docx 库的 ImageRun
const { ImageRun } = require('docx');

new ImageRun({
  data: imageBuffer,     // PNG 图片的 Uint8Array
  transformation: {
    width: 500,          // EMU (1px ≈ 9525 EMU)
    height: 300,
  },
})
```

## 5. 模板数据格式

### 5.1 新增模板 ID

```
{
  "id": "consulting",
  "name": "咨询工程师",
  "category": "personal",
  "group": "个人模板",
  "icon": "🔌",
  "description": "适用于电网咨询单位工程师的周期性工作汇报",
  "reportTypes": ["weekly", "monthly", "yearly"],
  "reportConfigs": [ ... ]
}
```

### 5.2 图表数据类型

为支持图表渲染，report-engine.js 需要扩展聚合能力：

```javascript
// 新增聚合方法
aggregateByProject(tasks)     // 按项目分组，计算各项目完成率
aggregateByProjectType(tasks, projects)  // 按项目类型分组（读取项目type字段）
aggregateMultiPeriod(tasks)   // 按周期聚合（前 N 周/月的数据）
```

## 6. 实现计划

### Phase 1: 数据层

1. 扩展 `report-engine.js`，新增按项目/工作类型的聚合方法
2. 新增 `chart-renderer.js`，实现 Canvas 图表绘制
3. 在 `report-templates.json` 中新增咨询工程师模板定义

### Phase 2: 预览层

4. 修改 `renderer.js`，在 HTML 预览中显示图表图片
5. 更新 `ai-service.js` 为咨询模板定制 prompt

### Phase 3: 导出层

6. 修改 `main.js`，DOCX 导出支持 `ImageRun`
7. 集成图表数据从 renderer 到 main 的 IPC 传递

### Phase 4: 验证

8. 功能验证：周报/月报/年终三种类型
9. DOCX 导出验证：图表图片是否正确嵌入
10. AI 内容验证：DeepSeek 生成质量

## 7. 边界情况

- **图表图片尺寸**：DOCX 中图表宽度建议 500-600 EMU，高度按比例自适应，防止跨页断裂
- **空数据**：当某周期无任务数据时，图表数据为空应显示"暂无数据"提示
- **颜色主题**：图表颜色跟随系统暗亮模式，导出时使用固定配色（保证 Word 中显示一致）
- **图片格式**：统一使用 PNG，背景透明或白色

## 8. 数据假设与边界说明

- **项目分组**：任务按所属项目（task.projectId → project.name）分组聚合。任务通过 projectId 关联到项目，引擎按项目名称归集进度，计算各项目的任务完成率
- **工作类型**：同样通过 `category` 或任务标题识别。建议在分类命名中包含工作类型标识（如"XX项目-算量"、"XX项目-编写"）
- **多周期趋势**：需从 localStorage 中读取历史周期的任务快照数据，或基于任务的 `updatedAt` 和 `dueDate` 推算时间分布
- **"重要计划详情"**：采用 `manual_edit` 类型，由 DeepSeek 基于当前周期任务数据生成简要的计划综述
- **"项目经验深度总结"**：采用 `manual_edit` 类型，由 DeepSeek 基于已完成的精选任务（P0/P1 优先级）生成案例分析
