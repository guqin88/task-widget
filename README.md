# 任务清单 (Task Widget)

一个跨平台的桌面任务管理工具，基于 Electron 构建。支持任务管理、报告生成（周报/月报/年终总结）、Word/Excel/PDF 导出、AI 报告撰写等功能。

## 预览

- **紧凑模式**：快速查看今日、本周、高优先级任务
- **展开模式**：日历视图、每日完成率图表、四象限任务分类
- **报告视图**：选择模板和报告类型，支持 AI 自动生成
- **项目管理**：多级项目 / 子项 / 阶段管理

## 安装

```bash
# 克隆仓库
git clone https://github.com/your-username/task-widget.git
cd task-widget

# 安装依赖
npm install
```

## 运行

### 启动应用

```bash
npm start
```

### 快速启动（无需终端）

**macOS**：双击 `start.command`（首次会自动安装依赖）  
**Windows**：双击 `start.bat`（首次会自动安装依赖）  

## 跨平台支持

| 特性 | macOS | Windows |
|------|-------|---------|
| 毛玻璃效果 | ✅ 原生支持 | ✅ 半透明窗口 |
| 窗口控制按钮 | ✅ 原生红绿灯（隐藏标题栏） | ✅ 原生标题栏按钮 |
| 一键启动 | `start.command` / `run.sh` | `start.bat` |
| 快捷键 | `npm start` | `npm start` |

## 使用指南

### 任务管理
- **快速添加**：在紧凑模式顶部输入框按 Enter
- **详细添加**：点击「+ 新增任务」设置优先级、分类、截止日期、重要程度
- **标记完成**：点击任务前的复选框
- **编辑/删除**：展开模式下点击任务旁的编辑按钮

### 报告生成
1. 点击「生成报告」
2. 选择模板（销售、研发、咨询工程师等 10 种模板）
3. 选择报告类型（周报/月报/年终总结）
4. 设置日期范围
5. 点击「生成报告」
6. AI 自动填充或选择本地引擎生成
7. 导出为 Word / Excel / PDF

### 项目管理
- 点击「项目管理」进入多层级项目视图
- 支持项目、子项、阶段三级管理
- 每个阶段可设置起止日期和状态

### AI 配置
点击 ⚙️ API 配置，支持：
- DeepSeek / 通义千问 / 月之暗面 / 智谱 GLM
- 自定义端点（可接入 Ollama、LM Studio 等本地模型）

## 技术栈

- **Electron** — 桌面应用框架
- **Vanilla JS** — 无框架依赖
- **docx** — Word 文档生成
- **xlsx** — Excel 导出
- **Canvas API** — 图表绘制

## 文件结构

```
task-widget/
├── main.js                 # Electron 主进程
├── renderer.js             # 渲染进程（应用逻辑）
├── preload.js              # 预加载脚本（IPC 桥接）
├── index.html              # 主界面
├── styles.css              # 样式
├── report-engine.js        # 报告数据聚合引擎
├── report-templates.json   # 报告模板配置
├── ai-service.js           # AI 报告生成服务
├── chart-renderer.js       # Canvas 图表绘制
├── package.json            # 项目配置
├── run.sh                  # macOS 启动脚本
├── start.command           # macOS 双击启动
├── start.bat               # Windows 双击启动
├── .gitattributes          # Git 换行符配置
└── .gitignore              # Git 忽略规则
```

## 许可证

MIT
