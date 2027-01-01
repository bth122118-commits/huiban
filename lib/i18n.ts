export type Lang = "zh" | "en";

const D: Record<string, Record<string, string>> = {
  zh: {
    board: "看板", table: "表格", all: "全部", mail: "邮件", excel: "Excel", manual: "手动",
    allType: "全部类型", search: "搜索标题…", newTask: "+ 新建任务", editTemplate: "编辑模板",
    inbox: "收件箱", members: "成员", upgrade: "升级", handler: "处理", priority: "重要性", type: "类型",
    status: "状态", due: "截止", noTasks: "暂无任务", noMatch: "没有匹配的任务",
    urgent: "紧急", high: "重要", normal: "普通", unassigned: "未指派",
    newTaskTitle: "新建任务", taskDetail: "任务详情", title: "标题", desc: "描述", dueDate: "截止日期",
    cancel: "取消", save: "保存", del: "删除", titleRequired: "请填写标题", saving: "保存中…",
    loading: "加载中…", loadError: "读取工作区出错：", firstWorkspace: "先创建一个工作区 →",
    editTemplateTitle: "编辑模板", templateName: "模板名称", statusPipeline: "状态流水线（任务沿它流转）",
    handlerMatrix: "类型 × 处理者矩阵（任务到某状态时，处理者自动切换）",
    handlerHint: "处理者可直接输入外部人员（供应商 / 承办商）姓名，或从下拉选成员",
    addStatus: "+ 添加状态", addType: "+ 添加类型",
    acceptKw: "新建草稿 · 先查标题，再查新正文", replyKw: "回复关键词 · 只看本次正文",
    replyHint: "配置目标列后，在原邮件回复「已开工」或「Work has started.」。需要验收的阶段可勾选「始终确认」。对方回复只会生成建议。",
    mailAuto: "邮件自动更新", previewHint: "模拟回复，查看是否移卡。不会发信或写入数据。", sentReply: "我已发送", receivedReply: "对方回复",
    reviewOnly:"始终确认", exactThread:"已核实原邮件会话", startAt:"入板位置",
    hasAttachment:"邮箱报告有附件", why_attachment:"提到报价附件，但邮箱未确认有附件",
    why_identity:"邮件关联或标识不完整", why_missing:"未找到唯一目标列，请手选", why_restricted:"此规则需要人工确认",
    why_phrase:"有其他说明或进度表达不明确", why_external:"未核实为本方已发送", why_sent:"本方已发送且进度明确",
    noMove: "保持原位", chooseTarget: "选择目标列", currentStage: "当前列", review: "等待确认", previewBody: "输入本次回复内容",
    stale: "进度或规则已变化，请核对任务并忽略旧建议。", titleOnly: "缺少可靠的邮件关联，请核对任务",
    skip_empty: "没有新增正文", skip_no_match: "没有命中回复关键词", skip_conflict: "命中了多个目标", skip_uncertain: "疑问、否定或计划", skip_not_forward: "目标为当前或更早的阶段",
    kwPlaceholder: "输入关键词，回车添加", noKw: "还没有关键词", saveTemplate: "保存模板",
    newStatus: "新状态", newType: "新类型",
    inboxTitle: "收件箱", simEmail: "试一下规则", pendingCreate: "待确认 · 邮件建任务", replyUpdate: "待确认 · 回复更新建议",
    noPending: "没有待确认的邮件", noReplies: "没有识别到回复", ignore: "忽略", confirm: "确认入板",
    apply: "应用更新", updateTask: "更新任务", hit: "命中", deleted: "（已删除）",
    membersTitle: "成员管理", myName: "我的昵称", saveName: "保存昵称", addMember: "添加成员（对方需已注册）",
    memberEmail: "对方注册邮箱", add: "添加", memberList: "成员列表", me: "（我）", admin: "管理员", member: "成员", close: "关闭",
    userNotFound: "找不到这个邮箱的用户（需先注册）", alreadyMember: "该用户已是成员",
    login: "登录", signup: "注册", email: "邮箱", password: "密码（至少 6 位）",
    noAccount: "没有账号？注册", haveAccount: "已有账号？登录", createAccount: "创建账号", wait: "请稍候…",
    createWorkspace: "创建工作区", workspaceDesc: "一个工作区 = 一个团队，创建后会自动带上预设模板。",
    workspaceNamePh: "工作区名称，如「我的工程队」", createAndEnter: "创建并进入", creating: "创建中…", nameRequired: "请填写工作区名称",
    inboundEmail: "收件邮箱（监控关键词）", inboundEmailHelp: "这是你的专属收件地址：把要监控的邮箱设置转发到这里，或让发件人直接发到这个地址，命中关键词的邮件会自动进收件箱。",
    inboundEmailPh: "例如 todo@你的域名", saved: "已保存", saveFailed: "保存失败", invalidEmail: "请输入有效邮箱",
    importExcel: "导入 Excel", chooseFile: "选择 .xlsx / .xls 文件", preview: "预览", importBtn: "导入",
    pickFileFirst: "请先选择文件", noRows: "没有解析到可导入的行", imported: "已导入", skipped: "跳过",
    connectEmail: "连接邮箱", connectedEmail: "已连接邮箱", disconnect: "断开连接", connectEmailHelp: "连接你的 Outlook，命中关键词的邮件会自动进收件箱。",
    lastUpdated: "最后由", you: "你", activity: "活动记录", noActivity: "暂无记录",
    seatUsed: "已用", seatNoInvite: "当前套餐不能邀请成员，请升级。", seatLimitReached: "座位已满，请升级套餐。",
    nextStep: "按同名或工程规则匹配",
    defaultCol: "默认首列，独立状态词除外",
    subscribed: "已订阅",
    account: "账户", plan: "套餐", renewal: "订阅时间", backBoard: "返回看板",
    brandName: "汇办", authTagline: "把散在邮件和 Excel 里的杂事，收进一个共享的进度面板。",
    passwordLabel: "密码", passwordHint: "至少 6 位", backHome: "← 返回首页",
    verifyEmail: "注册成功，请查收验证邮件后登录。", sessionInvalid: "登录状态失效，请重试",
    workspaceNameLabel: "工作区名称", workspaceNameExample: "如「我的工程队」",
    workspaceTagline: "一个工作区 = 一个团队。创建后会自动带上预设模板，马上就能用。",
    pricingTitle: "选择套餐", pricingSub: "免费开始，随时升级。所有套餐都支持邮件自动建任务、Excel 导入。",
    monthly: "月付", yearly: "年付 · 省约 25%", perMonth: "/ 月", perYear: "/ 年",
    freeStart: "免费开始", subscribe: "订阅",
    paymentsNote: "支付由 Stripe 处理。",
    checkoutFailed: "创建结账会话失败，请稍后再试。",
    cancelAnytime: "可随时取消",
  },
  en: {
    board: "Board", table: "Table", all: "All", mail: "Email", excel: "Excel", manual: "Manual",
    allType: "All types", search: "Search titles…", newTask: "+ New task", editTemplate: "Edit template",
    inbox: "Inbox", members: "Members", upgrade: "Upgrade", handler: "Handler", priority: "Priority", type: "Type",
    status: "Status", due: "Due", noTasks: "No tasks", noMatch: "No matching tasks",
    urgent: "Urgent", high: "High", normal: "Normal", unassigned: "Unassigned",
    newTaskTitle: "New task", taskDetail: "Task", title: "Title", desc: "Description", dueDate: "Due date",
    cancel: "Cancel", save: "Save", del: "Delete", titleRequired: "Please enter a title", saving: "Saving…",
    loading: "Loading…", loadError: "Error loading workspaces: ", firstWorkspace: "Create a workspace first →",
    editTemplateTitle: "Edit template", templateName: "Template name", statusPipeline: "Status pipeline",
    handlerMatrix: "Type × handler matrix (handler auto-switches on status change)",
    handlerHint: "Type an external handler name (vendor / contractor) or pick a member from the list",
    addStatus: "+ Add status", addType: "+ Add type",
    acceptKw: "Drafts · subject first, then new text", replyKw: "Replies · new text only",
    replyHint: "Choose a destination and reply in the original thread, e.g. Work has started. Enable Always review for stages requiring sign-off. Incoming replies need review.",
    mailAuto: "Email automation", previewHint: "Preview only. No emails sent or changes made.", sentReply: "My sent reply", receivedReply: "Incoming reply",
    reviewOnly:"Always review", exactThread:"Verified original thread", startAt:"Start in",
    hasAttachment:"Mailbox reports an attachment", why_attachment:"Quotation mentioned but no attachment confirmed",
    why_identity:"Unverified thread or missing ID", why_missing:"Choose a destination", why_restricted:"This rule requires confirmation",
    why_phrase:"Additional context or unclear progress", why_external:"Not verified as sent", why_sent:"Sent with a clear status",
    noMove: "No change", chooseTarget: "Choose destination", currentStage: "Current stage", review: "Review", previewBody: "Type a reply",
    stale: "The status or rule changed. Check the task and dismiss stale suggestions.", titleOnly: "Unverified thread. Check the task before applying.",
    skip_empty: "No new text", skip_no_match: "No matching reply keyword", skip_conflict: "Conflicting targets", skip_uncertain: "Question, denial or plan", skip_not_forward: "Already at or beyond this stage",
    kwPlaceholder: "Type a keyword, press Enter", noKw: "No keywords yet", saveTemplate: "Save template",
    newStatus: "New status", newType: "New type",
    inboxTitle: "Inbox", simEmail: "Test rules", pendingCreate: "Pending · create tasks", replyUpdate: "Review suggested updates",
    noPending: "No emails to confirm", noReplies: "No replies detected", ignore: "Ignore", confirm: "Confirm",
    apply: "Apply", updateTask: "Update task", hit: "matched", deleted: "(deleted)",
    membersTitle: "Members", myName: "My name", saveName: "Save name", addMember: "Add member (they must have registered)",
    memberEmail: "Their email", add: "Add", memberList: "Members", me: " (Me)", admin: "Admin", member: "Member", close: "Close",
    userNotFound: "No user found with this email (they must register first)", alreadyMember: "Already a member",
    login: "Sign in", signup: "Sign up", email: "Email", password: "Password (min 6)",
    noAccount: "No account? Sign up", haveAccount: "Have an account? Sign in", createAccount: "Create account", wait: "Please wait…",
    createWorkspace: "Create workspace", workspaceDesc: "A workspace = a team. Preset templates are added automatically.",
    workspaceNamePh: "Workspace name, e.g. \"My crew\"", createAndEnter: "Create & enter", creating: "Creating…", nameRequired: "Please enter a workspace name",
    inboundEmail: "Inbound email (keyword monitoring)", inboundEmailHelp: "Your dedicated inbox address: forward the mailbox you want to monitor here, or have senders email it directly. Keyword-matched emails land in your inbox.",
    inboundEmailPh: "e.g. todo@yourdomain.com", saved: "Saved", saveFailed: "Save failed", invalidEmail: "Enter a valid email",
    importExcel: "Import Excel", chooseFile: "Choose .xlsx / .xls file", preview: "Preview", importBtn: "Import",
    pickFileFirst: "Choose a file first", noRows: "No importable rows parsed", imported: "Imported", skipped: "skipped",
    connectEmail: "Connect email", connectedEmail: "Connected email", disconnect: "Disconnect", connectEmailHelp: "Connect Outlook; keyword-matched emails land in your inbox.",
    lastUpdated: "Updated by", you: "You", activity: "Activity", noActivity: "No activity yet",
    seatUsed: "Used", seatNoInvite: "Your plan can't invite members. Upgrade.", seatLimitReached: "Seat limit reached. Upgrade your plan.",
    nextStep: "Match stage or project phrase",
    defaultCol: "First column unless exact stage",
    subscribed: "Subscribed",
    account: "Account", plan: "Plan", renewal: "Renews", backBoard: "Back to board",
    brandName: "BuildTrace", authTagline: "Turn scattered emails and Excel items into one shared progress board.",
    passwordLabel: "Password", passwordHint: "min 6", backHome: "← Back",
    verifyEmail: "Signed up. Check your email to verify, then sign in.", sessionInvalid: "Session expired, please try again",
    workspaceNameLabel: "Workspace name", workspaceNameExample: "e.g. \"My crew\"",
    workspaceTagline: "A workspace = a team. Preset templates are added automatically, so you can start right away.",
    pricingTitle: "Choose a plan", pricingSub: "Start free, upgrade anytime. Every plan includes email automation and Excel import.",
    monthly: "Monthly", yearly: "Yearly · save ~25%", perMonth: "/mo", perYear: "/yr",
    freeStart: "Start free", subscribe: "Subscribe",
    paymentsNote: "Payments processed by Stripe.",
    checkoutFailed: "Failed to create checkout. Try again later.",
    cancelAnytime: "Cancel anytime",
  },
};

export function t(lang: Lang, key: string): string {
  return D[lang]?.[key] || D.zh[key] || key;
}

export function normalizeLang(v: string | null | undefined): Lang | null {
  const s = String(v || "").toLowerCase();
  if (s.indexOf("zh") === 0) return "zh";
  if (s.indexOf("en") === 0) return "en";
  return null;
}

export function detectLang(): Lang {
  if (typeof window === "undefined") return "zh";
  try {
    const q = normalizeLang(new URLSearchParams(window.location.search).get("lang"));
    if (q) return q;
  } catch {}
  try {
    const s = normalizeLang(localStorage.getItem("lang"));
    if (s) return s;
  } catch {}
  const prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
  for (const p of prefs) {
    const h = normalizeLang(p);
    if (h) return h;
  }
  return "en";
}

export function applyDocumentLang(lang: Lang): void {
  if (typeof document !== "undefined") document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
}
