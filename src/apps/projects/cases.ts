export function projects(zh: boolean) {
  const t = (cn: string, en: string) => zh ? cn : en;
  return [
    {
      id: "desktop", title: "Desktop OS", color: "#5258c9",
      field: t("交互设计与前端开发","Interaction design"),
      intro: t("在浏览器里搭建一台个人电脑。","A personal workspace in a browser tab."),
      brief: t("访客可以同时打开多个应用，切换窗口、阅读文件或继续一局游戏。手机沿用同一套应用，改用全屏和触控。","Visitors can switch between windows, read files and resume a game. The same apps open full screen with touch controls on a phone."),
      work: [
        t("把应用进程与窗口状态分开，统一处理焦点、最小化和恢复。","Separated processes from window state so focus, minimize and restore work across apps."),
        t("用 IndexedDB 保存虚拟文件，按需加载应用和代码高亮模块。","Stored virtual files in IndexedDB and loaded apps and syntax highlighting on demand."),
      ],
      stack: ["Next.js","React","TypeScript","IndexedDB","WebGL 2"],
      nodes: [
        [t("入口","Launch"),t("Dock 和启动台传入应用 ID。应用注册表提供默认窗口尺寸和组件加载函数。","The Dock and Launchpad pass an app ID. The registry supplies the initial window size and component loader.")],
        [t("进程","Process"),t("进程管理器复用单实例应用，或为多窗口应用创建新实例。","The process manager reuses single-instance apps or creates a new instance for a multi-window app.")],
        [t("窗口","Window"),t("窗口管理器记录位置、尺寸、最小化状态和前后顺序。","The window manager tracks bounds, minimized state and stacking order.")],
        [t("界面","View"),t("React 在窗口中加载应用。文件类应用通过虚拟文件系统读写本机数据。","React loads the app inside its window. File-based apps read and write local data through a virtual file system.")],
      ],
    },
    {
      id:"aura", title:"AURA", color:"#5953d3",
      field:t("多智能体编排","Multi-agent orchestration"),
      intro:t("让多个智能体按依赖关系协作。","Independent agents, one shared workflow."),
      brief:t("部门流程里，有些任务可以同时开始，有些必须等上游交付。AURA 把这些依赖画成有向无环图，让操作者看到每一步在等什么。","Some steps can start together. Others need an earlier result. AURA maps these dependencies onto a directed acyclic graph so operators can see what each step is waiting for."),
      work:[
        t("用 SvelteFlow 构建蓝图编辑器，按依赖、优先级和并发上限调度节点。","Built a visual editor with SvelteFlow and scheduled tasks by dependency, priority and concurrency limits."),
        t("子任务派发前预留共享额度，完成后按实耗结算。缺少用量时保留预占，避免重复分配。","Reserved tokens before dispatch and reconciled actual usage on completion. Missing usage keeps the reservation in place to prevent double allocation."),
      ],
      stack:["SvelteKit","SvelteFlow","FastAPI","PostgreSQL","MCP"],
      nodes:[
        [t("蓝图","Blueprint"),t("用节点描述部门操作步骤，用连线定义输入来自哪个上游任务。","Nodes describe the procedure. Edges define where each input comes from.")],
        [t("调度器","Scheduler"),t("上游完成后，调度器按优先级挑选就绪节点，并检查可用并发数和额度。","Once dependencies finish, the scheduler checks priority, available slots and budget.")],
        [t("执行器","Runtime"),t("智能体在授权工具范围内执行。信息不足时请求澄清，补充后从记录恢复。","Agents use approved tools. When input is missing they ask for clarification and resume from the saved step.")],
        [t("汇总","Results"),t("分支输出传给下游节点，运行事件和结果持久化后同步到任务面板。","Branch outputs feed downstream steps. Stored events and results update the task panel.")],
      ],
    },
    {
      id:"echinos",title:"Echinos",color:"#117b76",
      field:t("编程助手","Coding assistant"),
      intro:t("让代码修改有上下文，也能被复查。","Code changes with a reviewable history."),
      brief:t("开发者重开会话时，需要知道改了哪些文件、为什么改、哪些测试还没跑。Echinos 将工作区操作和会话记录关联起来。","When developers reopen a session, they need to know what changed, why it changed and what remains untested. Echinos links workspace operations to a persistent session."),
      work:[
        t("用 TypeScript 拆分任务调度、工作区工具与会话存储，支持从 JSONL 或 SQLite 恢复上下文。","Split orchestration, workspace tools and session storage into TypeScript modules with JSONL or SQLite recovery."),
        t("从项目目录加载开发规范，串联文件搜索、局部编辑与测试执行。","Loaded project-specific instructions and connected file search, targeted edits and test execution."),
      ],
      stack:["TypeScript","SQLite","JSONL","CLI"],
      nodes:[
        [t("工作区","Workspace"),t("从当前项目读取开发规范，确定任务可操作的目录和工具。","Load project instructions and establish the permitted workspace and tools.")],
        [t("定位","Search"),t("按文件名与内容定位相关实现，读取修改需要的上下文。","Locate the implementation by file name and content, then read the surrounding code.")],
        [t("差异编辑","Patch"),t("对目标片段应用差异修改，让开发者可以逐行审查改动范围。","Apply focused patches so developers can inspect the affected lines.")],
        [t("验证","Verify"),t("运行项目测试，将结果写回会话，供下一轮决策或恢复使用。","Run project tests and record the result in the session for the next step or a later restart.")],
      ],
    },
    {
      id:"edge",title:t("内网部署","On-premises AI"),color:"#315dae",
      field:t("企业应用交付","Enterprise deployment"),
      intro:t("把 Web 任务安全交给本地工作区。","From a web request to a local workspace."),
      brief:t("企业内网中，网页负责提交任务，本地客户端负责处理文件。网络断开后重试时，同一任务不能被重复执行。","In an enterprise network, the web app submits jobs and a local client handles files. A retry after a dropped connection must not create a second job."),
      work:[
        t("将服务、客户端与站点配置纳入版本清单，在干净的 Windows 环境验证登录前服务启动。","Versioned services, client and site settings together. Verified startup before sign-in on a clean Windows installation."),
        t("按会话和幂等键复用重复请求。回传前核对执行节点与任务租约，拒绝过期结果。","Reused jobs by session and idempotency key. Checked node identity and lease validity to reject stale results."),
      ],
      stack:["Windows","PostgreSQL","AURA","Echinos"],
      nodes:[
        [t("提交","Submit"),t("网页创建任务，重复请求通过幂等键关联到已有任务。","The web app creates a job. Its idempotency key associates retries with that job.")],
        [t("网关","Gateway"),t("网关维护节点配对、注册和心跳，记录派发确认。","The gateway pairs and registers nodes, tracks heartbeats and records dispatch acknowledgements.")],
        [t("节点","Node"),t("客户端仅在授权工作区执行任务并回传运行事件。","The client runs within its authorized workspace and reports execution events.")],
        [t("接收","Accept"),t("核对节点身份与有效租约，再按账号和会话检查交付物访问权限。","Validate the node and lease, then enforce account and session access to deliverables.")],
      ],
    },
    {
      id:"docs",title:t("单据识别","Document AI"),color:"#a95523",
      field:t("报关与物流","Customs & logistics"),
      intro:t("从发票和装箱单中找出可核验的净重。","Trace every missing weight to a packing list."),
      brief:t("同一料号可能分装在多箱，也可能跨页重复出现。系统需要区分可回填的唯一匹配和需要人工确认的歧义。","An item may span boxes or appear on several pages. The system must distinguish a unique source row from an ambiguous match that needs review."),
      work:[
        t("用视觉语言模型解析版面和表格，关联跨页明细，按料号与数量核对发票和装箱单。","Parsed layouts and tables with vision-language models, linked lines across pages and reconciled item codes and quantities."),
        t("将净重补全与独立复核分开。仅在原件唯一匹配且校验通过时回填，并保留版本记录。","Separated weight completion from independent review. Filled only validated, unique matches and preserved a version history."),
      ],
      stack:["VLM","LLM","vLLM","ASN"],
      nodes:[
        [t("原件","Sources"),t("接收发票、扫描件、表格和装箱单，保留订单关联。","Keep invoices, scans, spreadsheets and packing lists linked to their order.")],
        [t("提取","Extract"),t("识别表格结构，跨页关联料号、数量、箱号和净重。","Read table structure and connect part numbers, quantities, box IDs and net weights across pages.")],
        [t("核验","Reconcile"),t("以发票为准核对料号与数量，检查漏项、重复项和分箱净重之和。","Use invoice quantities to detect missing or duplicate rows and check totals across boxes.")],
        [t("回传","Deliver"),t("校验通过后关联报文、修订版本和回调结果，便于按订单追溯。","Link the validated shipping notice, revisions and callback result to the order for traceability.")],
      ],
    },
    {
      id:"tms",title:t("智能装柜","Load planning"),color:"#186f58",
      field:t("运输规划","Transport planning"),
      intro:t("让优先发运的货物装得下，也装得稳。","Fit priority cargo without sacrificing stability."),
      brief:t("一个提单可能包含多个搬运单元。即使剩余容积足够，朝向、支撑和禁混装规则也会影响整单能否发运。","A bill of lading can cover multiple handling units. Even with enough free volume, orientation, support and separation rules can prevent a complete shipment."),
      work:[
        t("将自然语言运输条款转成结构化规则，再由确定性引擎执行禁混装、同组发运与提单完整性检查。","Converted transport policies into structured rules and enforced separation, grouping and shipment integrity with deterministic checks."),
        t("用遗传算法搜索装载顺序，优先保障较早发运日期。逐件试放并用 Three.js 展示坐标与告警。","Used a genetic algorithm to search load sequences, prioritizing earlier dispatch dates. Visualized placements and warnings in Three.js."),
      ],
      stack:["Three.js","TMS","WMS","DeepSeek"],
      nodes:[
        [t("库存","Inventory"),t("合并库存和发运数据，清洗重复记录并核验可发运状态。","Combine inventory and shipping records, remove duplicates and check release status.")],
        [t("规则","Rules"),t("检查禁混装、承运商限制和提单完整性，筛选可行组合。","Filter combinations by separation rules, carrier limits and bill-of-lading integrity.")],
        [t("试放","Placement"),t("旋转货物试放，检查边界、重叠、载重与底部支撑。","Try orientations and check bounds, overlap, payload and support.")],
        [t("方案","Plan"),t("三维展示装柜方案、利用率和告警，供执行和后续对账。","Show placements, utilization and warnings in 3D for execution and reconciliation.")],
      ],
    },
  ];
}

export function schedule(slots: number) {
  const needs = [[], [0], [0], [1,2]];
  const done = new Set<number>();
  const rounds: number[][] = [];
  while (done.size < needs.length) {
    const ready = needs.map((_, i) => i).filter(i => !done.has(i) && needs[i].every(n => done.has(n)));
    const batch = ready.slice(0, Math.max(1,slots));
    batch.forEach(n => done.add(n));
    rounds.push(batch);
  }
  return rounds;
}

export function matchWeight(rows: {qty:number; kg:number}[]) {
  const matches = rows.filter(row => row.qty === 8);
  return matches.length === 1 ? matches[0].kg : null;
}

export function pack(count: number, rotated: boolean) {
  const w = rotated ? 3 : 2, h = rotated ? 2 : 3;
  const columns = Math.floor(9/w);
  return Array.from({length: Math.min(count,columns*Math.floor(4/h))}, (_,i) =>
    ({x:(i%columns)*w, y:Math.floor(i/columns)*h, w,h}));
}
