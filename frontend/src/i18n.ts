import { useSyncExternalStore } from 'react'

/**
 * 中英文切换的词条层。
 *
 * <p>设计取舍：词条键直接使用中文原文，调用点写成 {@code t('撤销')}。这样既不需要为
 * 两百多条文案另起一套无意义的中文键名（键名一旦脱离原文就很难维护），也能让中文读者
 * 一眼看出这句话出现在界面的哪个位置。英文译文集中在 {@link DICTIONARY} 一处维护。</p>
 *
 * <p>元模型目录（元素类型 / 图类型 / 关系类型 / 属性 / 元类）的双语名由服务端随
 * {@code /api/metamodel/*} 下发 {@code labelEn}，此处只负责按当前语言挑选。</p>
 */

export type Locale = 'zh' | 'en'

export interface LocaleOption {
  code: Locale
  label: string
  short: string
}

/** 语言切换按钮的候选项。 */
export const LOCALES: LocaleOption[] = [
  { code: 'zh', label: '中文', short: '中' },
  { code: 'en', label: 'English', short: 'EN' },
]

const STORAGE_KEY = 'scofen.modeler.locale'

function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'zh' || stored === 'en') {
    return stored
  }
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

let currentLocale: Locale = detectLocale()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function getLocale(): Locale {
  return currentLocale
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 切换语言并持久化；界面各处通过 useLocale 订阅后自动重渲染。 */
export function setLocale(locale: Locale): void {
  if (locale === currentLocale) {
    return
  }
  currentLocale = locale
  localStorage.setItem(STORAGE_KEY, locale)
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  emit()
}

/** 订阅当前语言，返回可渲染的语言状态。 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale)
}

/**
 * 词条表：键为中文原文，值为中英对照。
 * `{占位符}` 在渲染时按传入变量替换。
 */
export const DICTIONARY: Record<string, { zh: string; en: string }> = {
  '固定标签': { zh: '固定标签', en: 'Pin tab' },
  '取消固定标签': { zh: '取消固定标签', en: 'Unpin tab' },
  '已固定标签': { zh: '已固定标签', en: 'Pinned tab' },
  '标签页': { zh: '标签页', en: 'Tab' },
  '在新标签打开': { zh: '在新标签打开', en: 'Open in new tab' },
  '跳图 · 在新标签打开': { zh: '跳图 · 在新标签打开', en: 'Navigate · Open in new tab' },
  '跳图 · 替换当前标签': { zh: '跳图 · 替换当前标签', en: 'Navigate · Replace current tab' },
  '最近打开 · {name}': { zh: '最近打开 · {name}', en: 'Recent · {name}' },
  '全屏演示': { zh: '全屏演示', en: 'Fullscreen presentation' },
  '退出演示': { zh: '退出演示', en: 'Exit presentation' },
  '演示': { zh: '演示', en: 'Present' },
  '图例': { zh: '图例', en: 'Legend' },
  '关闭图例': { zh: '关闭图例', en: 'Close legend' },
  '筛选中 · 画布只读': { zh: '筛选中 · 画布只读', en: 'Filtered · Read-only canvas' },
  '筛选': { zh: '筛选', en: 'Filter' },
  '选中': { zh: '选中', en: 'Select' },
  '当前模型 · rev {revision}': { zh: '当前模型 · rev {revision}', en: 'Current model · rev {revision}' },
  '图纸预览与对比': { zh: '图纸预览与对比', en: 'Preview and compare diagrams' },
  '图纸': { zh: '图纸', en: 'Diagram' },
  '此版本暂无图纸': { zh: '此版本暂无图纸', en: 'No diagrams in this version' },
  '此版本没有这张图': { zh: '此版本没有这张图', en: 'Diagram absent from this version' },
  '图纸对比方式': { zh: '图纸对比方式', en: 'Diagram comparison mode' },
  '对比所选基线': { zh: '对比所选基线', en: 'Compare with selected baseline' },
  '对比当前模型': { zh: '对比当前模型', en: 'Compare with current model' },
  '仅预览所选版本': { zh: '仅预览所选版本', en: 'Preview selected version' },
  '正在加载对比基线…': { zh: '正在加载对比基线…', en: 'Loading comparison baseline…' },
  '暂无上一基线，可改为对比当前模型。': { zh: '暂无上一基线，可改为对比当前模型。', en: 'No earlier baseline. You can compare with the current model.' },
  '两图同步缩放和平移': { zh: '两图同步缩放和平移', en: 'Synchronized zoom and pan' },
  '新增图形 {count}': { zh: '新增图形 {count}', en: 'Nodes added: {count}' },
  '移除图形 {count}': { zh: '移除图形 {count}', en: 'Nodes removed: {count}' },
  '位置变化 {count}': { zh: '位置变化 {count}', en: 'Nodes moved: {count}' },
  '尺寸变化 {count}': { zh: '尺寸变化 {count}', en: 'Nodes resized: {count}' },
  '图形样式变化 {count}': { zh: '图形样式变化 {count}', en: 'Node styles changed: {count}' },
  '图形名称或类型变化 {count}': { zh: '图形名称或类型变化 {count}', en: 'Node names or types changed: {count}' },
  '走线变化 {count}': { zh: '走线变化 {count}', en: 'Paths changed: {count}' },
  '其他连线变化 {count}': { zh: '其他连线变化 {count}', en: 'Other relationship changes: {count}' },
  '图名或图框变化': { zh: '图名或图框变化', en: 'Diagram name or frame changed' },
  '图纸布局和样式一致': { zh: '图纸布局和样式一致', en: 'Diagram layout and style match' },
  '深色': { zh: '深色', en: 'Dark' },
  '浅色': { zh: '浅色', en: 'Light' },
  '深色主题': { zh: '深色主题', en: 'Dark theme' },
  '切换到浅色主题': { zh: '切换到浅色主题', en: 'Switch to light theme' },
  '切换到深色主题': { zh: '切换到深色主题', en: 'Switch to dark theme' },
  /* ── 角色与权限 ── */
  '当前角色只能查看，不能编辑模型': { zh: '当前角色只能查看，不能编辑模型', en: 'Current role can only view, not edit' },
  '用户与角色': { zh: '用户与角色', en: 'Users & Roles' },
  '用户': { zh: '用户', en: 'Users' },
  '当前角色为只读，无法编辑模型': { zh: '当前角色为只读，无法编辑模型', en: 'Current role is read-only; editing is not allowed' },
  ' · 当前角色只读': { zh: ' · 当前角色只读', en: ' · read-only for current role' },
  '关闭': { zh: '关闭', en: 'Close' },
  '新建用户': { zh: '新建用户', en: 'New user' },
  '展示名': { zh: '展示名', en: 'Display name' },
  '口令': { zh: '口令', en: 'Password' },
  '留空表示不修改口令': { zh: '留空表示不修改口令', en: 'Leave blank to keep the current password' },
  '启用': { zh: '启用', en: 'Enabled' },
  '角色': { zh: '角色', en: 'Roles' },
  '保存': { zh: '保存', en: 'Save' },
  '内置': { zh: '内置', en: 'Built-in' },
  '读取用户与角色失败：{error}': { zh: '读取用户与角色失败：{error}', en: 'Failed to load users and roles: {error}' },
  '已保存用户 {username}': { zh: '已保存用户 {username}', en: 'User {username} saved' },
  '保存用户失败：{error}': { zh: '保存用户失败：{error}', en: 'Failed to save user: {error}' },
  '已删除用户 {username}': { zh: '已删除用户 {username}', en: 'User {username} deleted' },
  '删除用户失败：{error}': { zh: '删除用户失败：{error}', en: 'Failed to delete user: {error}' },
  '角色码': { zh: '角色码', en: 'Role code' },
  '说明': { zh: '说明', en: 'Description' },
  '权限': { zh: '权限', en: 'Permissions' },
  '新建角色': { zh: '新建角色', en: 'New role' },
  '已保存角色 {code}': { zh: '已保存角色 {code}', en: 'Role {code} saved' },
  '保存角色失败：{error}': { zh: '保存角色失败：{error}', en: 'Failed to save role: {error}' },
  /* ── XMI 导入导出 ── */
  '导入 XMI…': { zh: '导入 XMI…', en: 'Import XMI…' },
  '导出 XMI…': { zh: '导出 XMI…', en: 'Export XMI…' },
  '导出布局侧车…': { zh: '导出布局侧车…', en: 'Export layout sidecar…' },
  '导出项目快照…': { zh: '导出项目快照…', en: 'Export project snapshot…' },
  '导入 XMI': { zh: '导入 XMI', en: 'Import XMI' },
  '导入会整包替换当前项目的内容（通用扩展包保留）': { zh: '导入会整包替换当前项目的内容（通用扩展包保留）', en: 'Import replaces the whole project content (the shared extension library is kept)' },
  'XMI 语义文件（.xmi，必选）': { zh: 'XMI 语义文件（.xmi，必选）', en: 'XMI semantic file (.xmi, required)' },
  '布局侧车（.di.json，可选）': { zh: '布局侧车（.di.json，可选）', en: 'Layout sidecar (.di.json, optional)' },
  '标准 XMI 不承载图类型、图名与坐标；没有侧车时语义完整，但规范图布局由服务端重新排布。导入后可通过「撤销」一步回到导入前。': { zh: '标准 XMI 不承载图类型、图名与坐标；没有侧车时语义完整，但规范图布局由服务端重新排布。导入后可通过「撤销」一步回到导入前。', en: 'Standard XMI carries no diagram kind, name or coordinates; without a sidecar the semantics survive but the server re-lays out the nine diagrams. One Undo brings the project back.' },
  '导入': { zh: '导入', en: 'Import' },
  '已导出 XMI 语义文件 model.xmi': { zh: '已导出 XMI 语义文件 model.xmi', en: 'Exported XMI semantic file model.xmi' },
  '已导出布局侧车 model.di.json': { zh: '已导出布局侧车 model.di.json', en: 'Exported layout sidecar model.di.json' },
  '已导出项目快照 model.scofen.json': { zh: '已导出项目快照 model.scofen.json', en: 'Exported project snapshot model.scofen.json' },
  '导出失败：{error}': { zh: '导出失败：{error}', en: 'Export failed: {error}' },
  '读取文件失败：{error}': { zh: '读取文件失败：{error}', en: 'Failed to read file: {error}' },
  '导入失败：{error}': { zh: '导入失败：{error}', en: 'Import failed: {error}' },
  '请先选择 XMI 语义文件': { zh: '请先选择 XMI 语义文件', en: 'Pick an XMI semantic file first' },
  '已导入模型（rev {revision}）· {count} 个对象受影响 · 可撤销': { zh: '已导入模型（rev {revision}）· {count} 个对象受影响 · 可撤销', en: 'Model imported (rev {revision}) · {count} objects affected · undoable' },
  '已导入模型（rev {revision}）· {count} 个对象受影响 · 未提供布局侧车，规范图由服务端重排': { zh: '已导入模型（rev {revision}）· {count} 个对象受影响 · 未提供布局侧车，规范图由服务端重排', en: 'Model imported (rev {revision}) · {count} objects affected · no sidecar, the server re-laid out the nine diagrams' },
  /* ── 通用动作 ── */
  '撤销': { zh: '撤销', en: 'Undo' },
  '重做': { zh: '重做', en: 'Redo' },
  '取消': { zh: '取消', en: 'Cancel' },
  '创建': { zh: '创建', en: 'Create' },
  '确认删除': { zh: '确认删除', en: 'Confirm delete' },
  '重命名': { zh: '重命名', en: 'Rename' },
  '重命名图': { zh: '重命名图', en: 'Rename diagram' },
  '退出': { zh: '退出', en: 'Exit' },
  '登出': { zh: '登出', en: 'Sign out' },
  '打开': { zh: '打开', en: 'Open' },
  '已打开': { zh: '已打开', en: 'Opened' },
  '登录': { zh: '登录', en: 'Sign in' },
  '登录中…': { zh: '登录中…', en: 'Signing in…' },
  '是': { zh: '是', en: 'Yes' },
  '否': { zh: '否', en: 'No' },
  '未设置': { zh: '未设置', en: 'Not set' },
  '只读': { zh: '只读', en: 'Read-only' },
  '其他': { zh: '其他', en: 'Other' },
  '通用': { zh: '通用', en: 'Generic' },
  '节点': { zh: '节点', en: 'Nodes' },
  '画布': { zh: '画布', en: 'Canvas' },
  '组件': { zh: '组件', en: 'Components' },
  '样式': { zh: '样式', en: 'Styles' },
  '布局器': { zh: '布局器', en: 'Layout' },
  '属性': { zh: '属性', en: 'Properties' },
  '标签': { zh: '标签', en: 'Tags' },
  '类型': { zh: '类型', en: 'Type' },
  '文档': { zh: '文档', en: 'Documentation' },
  '名称': { zh: '名称', en: 'Name' },
  '状态': { zh: '状态', en: 'Status' },
  '负责人': { zh: '负责人', en: 'Owner' },
  '所有者': { zh: '所有者', en: 'Owner' },
  '所属空间': { zh: '所属空间', en: 'Space' },
  '元素数': { zh: '元素数', en: 'Elements' },
  '元素 / 关系 / 图': { zh: '元素 / 关系 / 图', en: 'Elements / Relationships / Diagrams' },
  '图 / 元素': { zh: '图 / 元素', en: 'Diagrams / Elements' },
  '关系 / 修订': { zh: '关系 / 修订', en: 'Relationships / Revision' },
  '版本 rev': { zh: '版本 rev', en: 'Revision rev' },
  '持久化': { zh: '持久化', en: 'Persistence' },
  '构造型': { zh: '构造型', en: 'Stereotypes' },
  '语义族': { zh: '语义族', en: 'Semantic family' },
  '语义族图例': { zh: '语义族图例', en: 'Semantic family legend' },
  '校验分组': { zh: '校验分组', en: 'Validation group' },
  '图': { zh: '图', en: 'Diagram' },
  '图表': { zh: '图表', en: 'Diagrams' },
  '关系': { zh: '关系', en: 'Relationship' },
  '元素': { zh: '元素', en: 'Element' },
  '更多规范类型': { zh: '更多规范类型', en: 'More standard types' },
  'UML 2.5.1 §16 具体动作：默认收起，避免撑爆工具箱': {
    zh: 'UML 2.5.1 §16 具体动作：默认收起，避免撑爆工具箱',
    en: 'UML 2.5.1 §16 concrete actions: collapsed by default to keep the palette usable',
  },
  '原始类型': { zh: '原始类型', en: 'Primitive Type' },
  '值类型': { zh: '值类型', en: 'Value Type' },
  '枚举': { zh: '枚举', en: 'Enumeration' },
  '枚举字面量': { zh: '枚举字面量', en: 'Enumeration Literal' },
  '数据类型': { zh: '数据类型', en: 'Data Type' },
  '接口': { zh: '接口', en: 'Interface' },
  '类': { zh: '类', en: 'Class' },
  '信号': { zh: '信号', en: 'Signal' },
  '项目': { zh: '项目', en: 'Projects' },
  '模型库': { zh: '模型库', en: 'Model Library' },
  '工作空间': { zh: '工作空间', en: 'Workspace' },
  '项目根': { zh: '项目根', en: 'Project Root' },
  '模型根': { zh: '模型根', en: 'Model Root' },
  '源': { zh: '源', en: 'Source' },
  '目标': { zh: '目标', en: 'Target' },
  '源元素': { zh: '源元素', en: 'Source element' },
  '目标元素': { zh: '目标元素', en: 'Target element' },

  /* ── 面板与视图 ── */
  '项目名称': { zh: '项目名称', en: 'Project name' },
  '描述（可选）': { zh: '描述（可选）', en: 'Description (optional)' },
  '工作空间与项目': { zh: '工作空间与项目', en: 'Workspace and Projects' },
  '空间详情': { zh: '空间详情', en: 'Space details' },
  '完整面板': { zh: '完整面板', en: 'Full panel' },
  '收起空间面板': { zh: '收起空间面板', en: 'Collapse space panel' },
  '空间与项目导航': { zh: '空间与项目导航', en: 'Space and project navigation' },
  '切换空间与项目': { zh: '切换空间与项目', en: 'Switch space and project' },
  '当前项目': { zh: '当前项目', en: 'Current project' },
  '当前编辑项目': { zh: '当前编辑项目', en: 'Current project' },
  '当前图': { zh: '当前图', en: 'Current diagram' },
  '未命名项目': { zh: '未命名项目', en: 'Untitled project' },
  '未选择图': { zh: '未选择图', en: 'No diagram selected' },
  '未选择对象': { zh: '未选择对象', en: 'No object selected' },
  '模型概要': { zh: '模型概要', en: 'Model summary' },
  '模型浏览器 · 右键操作': { zh: '模型浏览器 · 右键操作', en: 'Model browser · right-click for actions' },
  '模型浏览器 · {name}': { zh: '模型浏览器 · {name}', en: 'Model browser · {name}' },
  '属性窗口（常驻左下角）': { zh: '属性窗口（常驻左下角）', en: 'Properties (docked bottom-left)' },
  '组件工具箱（模型树右侧）': { zh: '组件工具箱（模型树右侧）', en: 'Component toolbox (right of the tree)' },
  '常驻 · 左下角': { zh: '常驻 · 左下角', en: 'Docked · bottom-left' },
  '属性档位': { zh: '属性档位', en: 'Property levels' },
  '标准': { zh: '标准', en: 'Standard' },
  '专家': { zh: '专家', en: 'Expert' },
  '全部': { zh: '全部', en: 'All' },
  '最常用属性': { zh: '最常用属性', en: 'Most common properties' },
  '规范扩展属性': { zh: '规范扩展属性', en: 'Specification extensions' },
  '含派生只读属性': { zh: '含派生只读属性', en: 'Includes derived read-only' },
  '项目根节点 · 不可删除': { zh: '项目根节点 · 不可删除', en: 'Project root · cannot be deleted' },
  '项目根节点不可删除': { zh: '项目根节点不可删除', en: 'The project root cannot be deleted' },
  '项目根节点，不可删除': { zh: '项目根节点，不可删除', en: 'Project root, cannot be deleted' },
  '通用扩展包 · 不可删除': { zh: '通用扩展包 · 不可删除', en: 'Generic extension package · cannot be deleted' },

  /* ── 新建 / 删除 ── */
  '新建项目': { zh: '新建项目', en: 'New project' },
  '新建元素': { zh: '新建元素', en: 'New element' },
  '新建元素…': { zh: '新建元素…', en: 'New element…' },
  '新建子元素…': { zh: '新建子元素…', en: 'New child element…' },
  '新建图': { zh: '新建图', en: 'New diagram' },
  '新建图…': { zh: '新建图…', en: 'New diagram…' },
  '新建关系': { zh: '新建关系', en: 'New relationship' },
  '新建关系…': { zh: '新建关系…', en: 'New relationship…' },
  '在此新建图…': { zh: '在此新建图…', en: 'New diagram here…' },
  '用此类型新建图': { zh: '用此类型新建图', en: 'New diagram of this type' },
  '{label} · 双击新建一张该类型的图': {
    zh: '{label} · 双击新建一张该类型的图',
    en: '{label} · double-click to create a diagram of this type',
  },
  '已用「{name}」新建一张图': { zh: '已用「{name}」新建一张图', en: 'Created a diagram from “{name}”' },
  '当前账号只读，无法新建图': { zh: '当前账号只读，无法新建图', en: 'Read-only account: cannot create diagrams' },
  '在项目根下新建元素…': { zh: '在项目根下新建元素…', en: 'New element under the project root…' },
  '在项目根下新建图…': { zh: '在项目根下新建图…', en: 'New diagram under the project root…' },
  '删除元素': { zh: '删除元素', en: 'Delete element' },
  '删除关系': { zh: '删除关系', en: 'Delete relationship' },
  '删除图': { zh: '删除图', en: 'Delete diagram' },
  '删除该关系（可通过撤销恢复）': { zh: '删除该关系（可通过撤销恢复）', en: 'Delete this relationship (recoverable via Undo)' },
  '加入当前图': { zh: '加入当前图', en: 'Add to current diagram' },
  '把选中元素加入当前图': { zh: '把选中元素加入当前图', en: 'Add the selected element to the current diagram' },
  '在图中定位': { zh: '在图中定位', en: 'Locate in diagram' },
  '导出 SVG': { zh: '导出 SVG', en: 'Export SVG' },
  '名称（同命名空间内唯一，不区分大小写）': {
    zh: '名称（同命名空间内唯一，不区分大小写）',
    en: 'Name (unique within the namespace, case-insensitive)',
  },
  '图名称': { zh: '图名称', en: 'Diagram name' },
  '图类型': { zh: '图类型', en: 'Diagram type' },
  '元素类型（按规范过滤）': { zh: '元素类型（按规范过滤）', en: 'Element types (filtered by spec)' },
  '关系类型': { zh: '关系类型', en: 'Relationship type' },
  '关系向导（选两端）…': { zh: '关系向导（选两端）…', en: 'Relationship wizard (pick endpoints)…' },
  '— 选择源 —': { zh: '— 选择源 —', en: '— Select source —' },
  '— 选择目标 —': { zh: '— 选择目标 —', en: '— Select target —' },
  ' 将级联删除 {count} 个后代元素、相关关系与图形记法。': {
    zh: ' 将级联删除 {count} 个后代元素、相关关系与图形记法。',
    en: ' This also deletes {count} descendant elements, related relationships and notations.',
  },
  '（含 {count} 个后代）': { zh: '（含 {count} 个后代）', en: ' (with {count} descendants)' },

  /* ── 提示与说明 ── */
  '暂无描述': { zh: '暂无描述', en: 'No description' },
  '暂无元素，右键空白处新建元素': { zh: '暂无元素，右键空白处新建元素', en: 'No elements — right-click empty space to create one' },
  '暂无关系': { zh: '暂无关系', en: 'No relationships' },
  '暂无标签值': { zh: '暂无标签值', en: 'No tagged values' },
  '当前图暂无元素': { zh: '当前图暂无元素', en: 'No elements in the current diagram' },
  '未打开图 · 项目共 {count} 个元素，规模过大不再铺开总览': {
    zh: '未打开图 · 项目共 {count} 个元素，规模过大不再铺开总览',
    en: 'No diagram open · {count} elements in this project; the overview is too large to lay out',
  },
  '正在加载空间目录…': { zh: '正在加载空间目录…', en: 'Loading space directory…' },
  '空间目录加载中…': { zh: '空间目录加载中…', en: 'Loading space directory…' },
  '点击项目即可打开 · 新建后自动打开': {
    zh: '点击项目即可打开 · 新建后自动打开',
    en: 'Click a project to open it · new projects open automatically',
  },
  '点击项目即可打开并编辑；M0 内存态模型在服务重启后回到初始基线。': {
    zh: '点击项目即可打开并编辑；M0 内存态模型在服务重启后回到初始基线。',
    en: 'Click a project to open and edit it; the in-memory M0 model resets to the baseline on restart.',
  },
  '创建后会立即打开该项目并分配独立的内存态模型；服务重启后回到初始基线。': {
    zh: '创建后会立即打开该项目并分配独立的内存态模型；服务重启后回到初始基线。',
    en: 'The project opens immediately with its own in-memory model; a server restart resets it to the baseline.',
  },
  '在指定空间下创建并立即打开项目': {
    zh: '在指定空间下创建并立即打开项目',
    en: 'Create a project in the chosen space and open it immediately',
  },
  '服务端以单条原子命令完成，所有在线会话同步；可用「撤销」恢复整棵子树。': {
    zh: '服务端以单条原子命令完成，所有在线会话同步；可用「撤销」恢复整棵子树。',
    en: 'The server applies it as one atomic command, synced to all sessions; Undo restores the whole subtree.',
  },
  '新建元素 / 新建图 / 关系向导在此；元素与关系组件随当前图联动。': {
    zh: '新建元素 / 新建图 / 关系向导在此；元素与关系组件随当前图联动。',
    en: 'New element, new diagram and the relationship wizard live here; components follow the current diagram.',
  },
  '「组件」工具箱已按当前图过滤：': {
    zh: '「组件」工具箱已按当前图过滤：',
    en: 'The "Components" toolbox is filtered by the current diagram: ',
  },
  '按当前图规范过滤；选中关系后在画布点起点、再点终点即可连线': {
    zh: '按当前图规范过滤；选中关系后在画布点起点、再点终点即可连线',
    en: 'Filtered by the current diagram spec; pick a relationship, then click the source and target on the canvas',
  },
  '按元模型规则，该父类型不允许再包含子元素。': {
    zh: '按元模型规则，该父类型不允许再包含子元素。',
    en: 'By the metamodel rules this parent type cannot contain child elements.',
  },
  '该元素类型不允许出现在当前图，服务端会拒绝；仅创建到模型树中。': {
    zh: '该元素类型不允许出现在当前图，服务端会拒绝；仅创建到模型树中。',
    en: 'This element type is not allowed in the current diagram and the server will reject it; it is created in the model tree only.',
  },
  '该类型暂无属性定义（属性目录加载中或服务端未登记）': {
    zh: '该类型暂无属性定义（属性目录加载中或服务端未登记）',
    en: 'No properties defined for this type (catalog still loading, or not registered by the server)',
  },
  '在左侧模型树或画布中选择一个元素、关系或图': {
    zh: '在左侧模型树或画布中选择一个元素、关系或图',
    en: 'Select an element, relationship or diagram in the model tree or on the canvas',
  },
  '选择一个模型元素或关系以查看其构造型、文档与标签值': {
    zh: '选择一个模型元素或关系以查看其构造型、文档与标签值',
    en: 'Select an element or relationship to view its stereotypes, documentation and tagged values',
  },
  '模型画布，图形可拖拽；空白处拖动或双指滚动平移，捏合或 Ctrl/⌘+滚轮缩放': {
    zh: '模型画布，图形可拖拽；空白处拖动或双指滚动平移，捏合或 Ctrl/⌘+滚轮缩放',
    en: 'Model canvas — drag shapes to move them; drag the empty background or scroll with two fingers to pan, pinch or Ctrl/⌘+wheel to zoom',
  },
  '拖拽图形可移动位置 · 关系以连线呈现（含类型箭头与标签）· 端口贴附所属块边框 · 坐标由服务端记法对象保存并广播给所有会话': {
    zh: '拖拽图形可移动位置 · 关系以连线呈现（含类型箭头与标签）· 端口贴附所属块边框 · 坐标由服务端记法对象保存并广播给所有会话',
    en: 'Drag shapes to move them · relationships render as edges with type arrows and labels · ports attach to the owning block border · coordinates are stored in server-side notation objects and broadcast to all sessions',
  },
  '记法样式由服务端 Notation 对象保存；图形坐标经 WS Patch 广播给所有会话。': {
    zh: '记法样式由服务端 Notation 对象保存；图形坐标经 WS Patch 广播给所有会话。',
    en: 'Notation styling lives in server-side Notation objects; coordinates are broadcast to all sessions over WS patches.',
  },
  '例如：制动系统模型': { zh: '例如：制动系统模型', en: 'e.g. Brake system model' },
  '一句话说明项目范围': { zh: '一句话说明项目范围', en: 'One line describing the project scope' },

  /* ── 运行时消息 ── */
  '正在连接服务端…': { zh: '正在连接服务端…', en: 'Connecting to the server…' },
  '已同步至服务端': { zh: '已同步至服务端', en: 'Synced with the server' },
  '连接失败：{error}': { zh: '连接失败：{error}', en: 'Connection failed: {error}' },
  '图规格加载失败：{error}': { zh: '图规格加载失败：{error}', en: 'Failed to load diagram specs: {error}' },
  '关系目录加载失败：{error}': { zh: '关系目录加载失败：{error}', en: 'Failed to load the relationship catalog: {error}' },
  '元模型规则加载失败：{error}': { zh: '元模型规则加载失败：{error}', en: 'Failed to load metamodel rules: {error}' },
  '属性目录加载失败：{error}': { zh: '属性目录加载失败：{error}', en: 'Failed to load the property catalog: {error}' },
  '操作失败：{error}': { zh: '操作失败：{error}', en: 'Operation failed: {error}' },
  '撤销失败：{error}': { zh: '撤销失败：{error}', en: 'Undo failed: {error}' },
  '重做失败：{error}': { zh: '重做失败：{error}', en: 'Redo failed: {error}' },
  '新建项目失败：{error}': { zh: '新建项目失败：{error}', en: 'Failed to create the project: {error}' },
  '已应用 rev {revision} · {count} 个对象受影响 · 校验：{delta}': {
    zh: '已应用 rev {revision} · {count} 个对象受影响 · 校验：{delta}',
    en: 'Applied rev {revision} · {count} objects affected · validation: {delta}',
  },
  '已撤销至 rev {revision}': { zh: '已撤销至 rev {revision}', en: 'Undone to rev {revision}' },
  '已重做至 rev {revision}': { zh: '已重做至 rev {revision}', en: 'Redone to rev {revision}' },
  '没有可撤销的操作 · Ctrl/⌘ + Z': {
    zh: '没有可撤销的操作 · Ctrl/⌘ + Z',
    en: 'Nothing to undo · Ctrl/⌘ + Z',
  },
  '没有可重做的操作 · Ctrl/⌘ + Shift + Z 或 Ctrl + Y': {
    zh: '没有可重做的操作 · Ctrl/⌘ + Shift + Z 或 Ctrl + Y',
    en: 'Nothing to redo · Ctrl/⌘ + Shift + Z or Ctrl + Y',
  },
  '撤销 · Ctrl/⌘ + Z': { zh: '撤销 · Ctrl/⌘ + Z', en: 'Undo · Ctrl/⌘ + Z' },
  '重做 · Ctrl/⌘ + Shift + Z 或 Ctrl + Y': {
    zh: '重做 · Ctrl/⌘ + Shift + Z 或 Ctrl + Y',
    en: 'Redo · Ctrl/⌘ + Shift + Z or Ctrl + Y',
  },
  '退出登录': { zh: '退出登录', en: 'Sign out' },
  '请填写元素名称并选择类型': { zh: '请填写元素名称并选择类型', en: 'Enter an element name and pick a type' },
  '请填写图名称并选择类型': { zh: '请填写图名称并选择类型', en: 'Enter a diagram name and pick a type' },
  '请选择关系的两端元素': { zh: '请选择关系的两端元素', en: 'Choose both endpoints of the relationship' },
  '「{label}」需要数字，已忽略本次输入': {
    zh: '「{label}」需要数字，已忽略本次输入',
    en: '"{label}" requires a number; the input was ignored',
  },
  '「{label}」需要自然数或 *，已忽略本次输入': {
    zh: '「{label}」需要自然数或 *，已忽略本次输入',
    en: '"{label}" requires a natural number or *; the input was ignored',
  },
  '「{label}」只能取：{options}': {
    zh: '「{label}」只能取：{options}',
    en: '"{label}" accepts only: {options}',
  },
  '「标记值」需要 JSON 对象，例如 {"owner":"张三"}': {
    zh: '「标记值」需要 JSON 对象，例如 {"owner":"张三"}',
    en: '"Tagged values" requires a JSON object, e.g. {"owner":"Zhang San"}',
  },
  '已退出连线模式': { zh: '已退出连线模式', en: 'Exited relation mode' },
  '已选择「{relation}」：在画布上依次点击起点与终点（Esc 退出）': {
    zh: '已选择「{relation}」：在画布上依次点击起点与终点（Esc 退出）',
    en: 'Selected "{relation}": click the source then the target on the canvas (Esc to cancel)',
  },
  '起点：{name}；请点击终点元素': {
    zh: '起点：{name}；请点击终点元素',
    en: 'Source: {name}; now click the target element',
  },
  '已取消起点，请重新选择起点元素': {
    zh: '已取消起点，请重新选择起点元素',
    en: 'Source cleared; pick the source element again',
  },
  '已创建 «{relation}» 关系，可继续连线或按 Esc 退出': {
    zh: '已创建 «{relation}» 关系，可继续连线或按 Esc 退出',
    en: 'Created a «{relation}» relationship; keep drawing or press Esc',
  },
  '「{element}」已在「{diagram}」中，已切换到该图': {
    zh: '「{element}」已在「{diagram}」中，已切换到该图',
    en: '"{element}" is already in "{diagram}"; switched to that diagram',
  },
  '已把「{element}」加入「{diagram}」并落在 ({x}, {y})': {
    zh: '已把「{element}」加入「{diagram}」并落在 ({x}, {y})',
    en: 'Added "{element}" to "{diagram}" at ({x}, {y})',
  },
  '已在 ({x}, {y}) 放置「{name}」': {
    zh: '已在 ({x}, {y}) 放置「{name}」',
    en: 'Placed "{name}" at ({x}, {y})',
  },
  '已把「{name}」放置在 ({x}, {y})': {
    zh: '已把「{name}」放置在 ({x}, {y})',
    en: 'Placed "{name}" at ({x}, {y})',
  },
  '已定位到「{diagram}」': { zh: '已定位到「{diagram}」', en: 'Located in "{diagram}"' },
  '该元素尚未加入任何图，可用右键「加入当前图」': {
    zh: '该元素尚未加入任何图，可用右键「加入当前图」',
    en: 'This element is not in any diagram yet — use right-click → "Add to current diagram"',
  },
  '当前编辑项目：{name}': { zh: '当前编辑项目：{name}', en: 'Current project: {name}' },
  '已打开项目「{name}」· {space}': {
    zh: '已打开项目「{name}」· {space}',
    en: 'Opened project "{name}" · {space}',
  },
  '已创建并打开项目「{name}」': {
    zh: '已创建并打开项目「{name}」',
    en: 'Created and opened project "{name}"',
  },
  '新建{label} {count}': { zh: '新建{label} {count}', en: 'New {label} {count}' },
  '交互 {count}': { zh: '交互 {count}', en: 'Interaction {count}' },
  '新建图 {count}': { zh: '新建图 {count}', en: 'New diagram {count}' },
  '在{space}新建项目': { zh: '在{space}新建项目', en: 'New project in {space}' },
  '{diagrams} 图 · {elements} 元素 · rev {revision}': {
    zh: '{diagrams} 图 · {elements} 元素 · rev {revision}',
    en: '{diagrams} diagrams · {elements} elements · rev {revision}',
  },
  '尚未打开 · 点击打开': { zh: '尚未打开 · 点击打开', en: 'Not opened · click to open' },
  '尚未打开 · {owner}': { zh: '尚未打开 · {owner}', en: 'Not opened · {owner}' },
  '{label} · 可拖入画布或图节点': {
    zh: '{label} · 可拖入画布或图节点',
    en: '{label} · drag onto the canvas or a diagram node',
  },
  '图 · 点击切换 · 可接收拖入的元素': {
    zh: '图 · 点击切换 · 可接收拖入的元素',
    en: 'Diagram · click to switch · accepts dragged elements',
  },
  '折叠': { zh: '折叠', en: 'Collapse' },
  '展开': { zh: '展开', en: 'Expand' },
  '«{stereotype}» {label} · {uml}｜点击或拖入画布': {
    zh: '«{stereotype}» {label} · {uml}｜点击或拖入画布',
    en: '«{stereotype}» {label} · {uml} | click or drag onto the canvas',
  },
  '«{stereotype}» {label}｜点选后在画布依次点击起点与终点': {
    zh: '«{stereotype}» {label}｜点选后在画布依次点击起点与终点',
    en: '«{stereotype}» {label} | click it, then pick the source and target on the canvas',
  },
  '{relation}：{source} → {target}｜点击查看 / 编辑关系属性': {
    zh: '{relation}：{source} → {target}｜点击查看 / 编辑关系属性',
    en: '{relation}: {source} → {target} | click to view / edit the relationship properties',
  },
  '关系 · {relation}': { zh: '关系 · {relation}', en: 'Relationship · {relation}' },
  '选中源元素': { zh: '选中源元素', en: 'Select the source element' },
  '选中目标元素': { zh: '选中目标元素', en: 'Select the target element' },
  '● 在线': { zh: '● 在线', en: '● Online' },
  '○ 未连接': { zh: '○ 未连接', en: '○ Offline' },
  '逗号分隔': { zh: '逗号分隔', en: 'Comma separated' },
  ' · 只读': { zh: ' · 只读', en: ' · Read-only' },
  '{metaclass} · {umlName} · {spec}{readOnly}': {
    zh: '{metaclass} · {umlName} · {spec}{readOnly}',
    en: '{metaclass} · {umlName} · {spec}{readOnly}',
  },
  '｜点击查看 / 编辑关系属性': {
    zh: '｜点击查看 / 编辑关系属性',
    en: ' | click to view / edit the relationship properties',
  },
  ' · Alt+↑/↓ 调整时间顺序': {
    zh: ' · Alt+↑/↓ 调整时间顺序',
    en: ' | Alt+↑/↓ to move it in time',
  },
  ' · 拖动或 Alt+↑/↓ 调整时间顺序': {
    zh: ' · 拖动或 Alt+↑/↓ 调整时间顺序',
    en: ' | drag or Alt+↑/↓ to move it in time',
  },
  ' · 导入补全的只读消息': {
    zh: ' · 导入补全的只读消息',
    en: ' | read-only message reconstructed from the import',
  },
  '这条消息由导入的 Message 元素补全，没有对应关系，不能改顺序': {
    zh: '这条消息由导入的 Message 元素补全，没有对应关系，不能改顺序',
    en: 'This message was reconstructed from an imported Message element; it has no relationship and cannot be reordered',
  },
  '放到第 {index} 条': {
    zh: '放到第 {index} 条',
    en: 'Drop at position {index}',
  },
  '已同步至服务端 · rev {revision} · 在线会话 {sessions} · Ctrl/⌘+Z 撤销 / Ctrl+Y 重做': {
    zh: '已同步至服务端 · rev {revision} · 在线会话 {sessions} · Ctrl/⌘+Z 撤销 / Ctrl+Y 重做',
    en: 'Synced with the server · rev {revision} · {sessions} online sessions · Ctrl/⌘+Z undo / Ctrl+Y redo',
  },
  '· 连线中 «{relation}»（Esc 退出）': {
    zh: '· 连线中 «{relation}»（Esc 退出）',
    en: '· linking «{relation}» (Esc to cancel)',
  },
  '连线 «{relation}» · {hint} · Esc 退出': {
    zh: '连线 «{relation}» · {hint} · Esc 退出',
    en: 'Linking «{relation}» · {hint} · Esc to cancel',
  },
  '· 连线中 «{relation}»（Esc 退出） ': { zh: '· 连线中 «{relation}»（Esc 退出） ', en: '· linking «{relation}» (Esc to cancel) ' },
  '类元素 ·': { zh: '类元素 ·', en: 'Class elements ·' },
  '类关系': { zh: '类关系', en: 'relationships' },
  '{count} 个对象受影响': { zh: '{count} 个对象受影响', en: '{count} objects affected' },
  '· rev {revision}': { zh: '· rev {revision}', en: '· rev {revision}' },
  '：{source} → {target}': { zh: '：{source} → {target}', en: ': {source} → {target}' },
  '「{label}」需要 JSON 对象，例如 {"owner":"张三"}': {
    zh: '「{label}」需要 JSON 对象，例如 {"owner":"张三"}',
    en: '"{label}" requires a JSON object, e.g. {"owner":"Zhang San"}',
  },
  '点击终点元素': { zh: '点击终点元素', en: 'Click the target element' },
  '点击起点元素': { zh: '点击起点元素', en: 'Click the source element' },
  'SysML 1.6 · 十图': { zh: 'SysML 1.6 · 十图', en: 'SysML 1.6 · Ten views' },

  /* ── 语义族与关系族 ── */
  '命名空间 / 剖面': { zh: '命名空间 / 剖面', en: 'Namespace / Profile' },
  '需求': { zh: '需求', en: 'Requirement' },
  '结构 / 约束': { zh: '结构 / 约束', en: 'Structure / Constraint' },
  '活动': { zh: '活动', en: 'Activity' },
  '交互': { zh: '交互', en: 'Interaction' },
  '状态机': { zh: '状态机', en: 'State Machine' },
  '用例': { zh: '用例', en: 'Use Case' },
  '注释': { zh: '注释', en: 'Annotation' },
  '需求追溯': { zh: '需求追溯', en: 'Requirement traceability' },
  '命名空间': { zh: '命名空间', en: 'Namespace' },
  '结构 / 流': { zh: '结构 / 流', en: 'Structure / Flow' },
  '参数 / 约束': { zh: '参数 / 约束', en: 'Parameter / Constraint' },

  /* ── 登录页 ── */
  '用户名': { zh: '用户名', en: 'Username' },
  '密码': { zh: '密码', en: 'Password' },
  '超管账号': { zh: '超管账号', en: 'Admin accounts' },
  '超管账号：scofen 或 gaofeng': { zh: '超管账号：scofen 或 gaofeng', en: 'Admin account: scofen or gaofeng' },
  '请输入密码': { zh: '请输入密码', en: 'Enter the password' },
  '显示密码': { zh: '显示密码', en: 'Show password' },
  '隐藏密码': { zh: '隐藏密码', en: 'Hide password' },
  '显示': { zh: '显示', en: 'Show' },
  '隐藏': { zh: '隐藏', en: 'Hide' },
  '显示密码，核对输入内容': { zh: '显示密码，核对输入内容', en: 'Show the password to check what you typed' },
  '请填写用户名和密码': { zh: '请填写用户名和密码', en: 'Enter both username and password' },
  '密码含全角或非英文字符，请切换到英文输入法后重新输入': {
    zh: '密码含全角或非英文字符，请切换到英文输入法后重新输入',
    en: 'The password contains full-width or non-ASCII characters — switch to an English keyboard layout and retype it',
  },
  '用户名或密码不正确': { zh: '用户名或密码不正确', en: 'Incorrect username or password' },
  '用户名或密码不正确：账号是 scofen 或 gaofeng（均全小写），密码区分大小写。若浏览器自动填充了其它站点的账号，请清空两个输入框后手动填写。': {
    zh: '用户名或密码不正确：账号是 scofen 或 gaofeng（均全小写），密码区分大小写。若浏览器自动填充了其它站点的账号，请清空两个输入框后手动填写。',
    en: 'Incorrect username or password: the accounts are scofen or gaofeng (both lowercase) and the password is case-sensitive. If the browser auto-filled credentials from another site, clear both fields and type them manually.',
  },
  '（均全小写），共用同一口令且区分大小写。': {
    zh: '（均全小写），共用同一口令且区分大小写。',
    en: ' (both lowercase) share one password, which is case-sensitive.',
  },
  '本实例已关闭自助注册；登录后方可读写模型、图与项目。': {
    zh: '本实例已关闭自助注册；登录后方可读写模型、图与项目。',
    en: 'Self-registration is disabled on this instance; sign in to read and write models, diagrams and projects.',
  },

  /* ── 引用型属性与树上高亮 ── */
  '树上高亮': { zh: '树上高亮', en: 'Highlight in tree' },
  '查看关系属性': { zh: '查看关系属性', en: 'View relationship properties' },
  '添加子元素': { zh: '添加子元素', en: 'Add child element' },
  '图形快捷操作': { zh: '图形快捷操作', en: 'Element shortcuts' },
  '从此图形创建连线': { zh: '从此图形创建连线', en: 'Draw a relationship from this element' },
  '为「{name}」添加子元素': { zh: '为「{name}」添加子元素', en: 'Add child element to “{name}”' },
  '快捷创建关系…': { zh: '快捷创建关系…', en: 'Quick create relationship…' },
  '该图形不允许再包含子元素': { zh: '该图形不允许再包含子元素', en: 'This element cannot contain child elements' },
  '元素类型尚未加载，请稍后重试': { zh: '元素类型尚未加载，请稍后重试', en: 'Element types are still loading. Please retry.' },
  '「{name}」不是命名空间元素，不能包含子元素': { zh: '「{name}」不是命名空间元素，不能包含子元素', en: '“{name}” is not a namespace element and cannot contain children' },
  '已在「{owner}」下新建「{label}」': { zh: '已在「{owner}」下新建「{label}」', en: 'Created “{label}” under “{owner}”' },
  '快捷创建关系': { zh: '快捷创建关系', en: 'Quick create relationship' },
  '以「{name}」为起点': { zh: '以「{name}」为起点', en: 'Start from “{name}”' },
  '当前图未开放关系类型': { zh: '当前图未开放关系类型', en: 'No relationship types allowed in this diagram' },
  '右键可在模型树中高亮当前对象': {
    zh: '右键可在模型树中高亮当前对象',
    en: 'Right-click to highlight this object in the model tree',
  },
  '已在模型树中定位': { zh: '已在模型树中定位', en: 'Located in the model tree' },
  '已在模型树中定位「{name}」': {
    zh: '已在模型树中定位「{name}」',
    en: 'Located "{name}" in the model tree',
  },
  '未引用的元素': { zh: '未引用的元素', en: 'Unresolved element' },
  '引用值已变化，请重新选择': { zh: '引用值已变化，请重新选择', en: 'The reference changed. Select it again.' },
  '引用': { zh: '引用', en: 'Reference' },
  '添加引用': { zh: '添加引用', en: 'Add reference' },
  '移除': { zh: '移除', en: 'Remove' },
  '添加': { zh: '添加', en: 'Add' },
  '右键可树上高亮 / 画上高亮': {
    zh: '右键可树上高亮 / 画上高亮',
    en: 'Right-click to highlight in the tree or on the canvas',
  },
  '画上高亮': { zh: '画上高亮', en: 'Highlight on canvas' },
  '没有可引用的元素': { zh: '没有可引用的元素', en: 'No element available to reference' },
  '或直接输入元素 id': { zh: '或直接输入元素 id', en: 'or type an element id directly' },
  '空列表': { zh: '空列表', en: 'Empty list' },
  '输入后回车添加': { zh: '输入后回车添加', en: 'Type and press Enter to add' },
  '更换': { zh: '更换', en: 'Change' },
  '选择引用': { zh: '选择引用', en: 'Choose a reference' },
  '按名称过滤': { zh: '按名称过滤', en: 'Filter by name' },
  '选择构造型': { zh: '选择构造型', en: 'Choose a stereotype' },
  '没有匹配的构造型': { zh: '没有匹配的构造型', en: 'No matching stereotype' },
  '元类': { zh: '元类', en: 'Metaclass' },
  '扩展包': { zh: '扩展包', en: 'Extension package' },
  '通用扩展包：SysML / UML 的元类与构造型随项目提供': {
    zh: '通用扩展包：SysML / UML 的元类与构造型随项目提供',
    en: 'Generic extension packages: SysML / UML metaclasses and stereotypes ship with every project',
  },

  /* ── 目录与计数 ── */
  '个人空间': { zh: '个人空间', en: 'Personal space' },
  '{count} 成员': { zh: '{count} 成员', en: '{count} members' },
  '{count} 元素 · {relations} 关系': {
    zh: '{count} 元素 · {relations} 关系',
    en: '{count} elements · {relations} relationships',
  },
  '图 · {label}': { zh: '图 · {label}', en: 'Diagram · {label}' },
  ' · 关系 «{type}» · {count} 个元类': {
    zh: ' · 关系 «{type}» · {count} 个元类',
    en: ' · Relationship «{type}» · {count} metaclasses',
  },
  ' · {count} 个元类': { zh: ' · {count} 个元类', en: ' · {count} metaclasses' },
  '{relation}（«{code}»）': { zh: '{relation}（«{code}»）', en: '{relation} («{code}»)' },
  '{label}（«{code}»）': { zh: '{label}（«{code}»）', en: '{label} («{code}»)' },
  '切换当前图；组件内容随之联动': {
    zh: '切换当前图；组件内容随之联动',
    en: 'Switch the current diagram; the toolbox follows it',
  },
  '元素 · {label}': { zh: '元素 · {label}', en: 'Elements · {label}' },
  '仅显示当前图允许的 {count} 类元素 · 点击 / 拖入画布': {
    zh: '仅显示当前图允许的 {count} 类元素 · 点击 / 拖入画布',
    en: 'Only the {count} element types allowed in the current diagram · click or drag onto the canvas',
  },
  '连线中 · «{relation}»': { zh: '连线中 · «{relation}»', en: 'Linking · «{relation}»' },
  ' · 连线中 «{relation}»（Esc 退出）': {
    zh: ' · 连线中 «{relation}»（Esc 退出）',
    en: ' · linking «{relation}» (Esc to cancel)',
  },
  '删除': { zh: '删除', en: 'Delete' },
  '父节点：{name}': { zh: '父节点：{name}', en: 'Parent: {name}' },
  '所属：{name}': { zh: '所属：{name}', en: 'Owner: {name}' },
  '«{stereotype}» {label}（{uml}）': {
    zh: '«{stereotype}» {label}（{uml}）',
    en: '«{stereotype}» {label} ({uml})',
  },
  '同时加入当前图（{label}）': {
    zh: '同时加入当前图（{label}）',
    en: 'Also add to the current diagram ({label})',
  },
  '在「{label}」中建立语义关系 · 类型按当前图规范过滤': {
    zh: '在「{label}」中建立语义关系 · 类型按当前图规范过滤',
    en: 'Create a semantic relationship in "{label}" · filtered by the current diagram spec',
  },
  '确认删除「{name}」？': { zh: '确认删除「{name}」？', en: 'Delete "{name}"?' },
  '{count} 个': { zh: '{count} 个', en: '{count}' },
  '{name}（{type}）': { zh: '{name}（{type}）', en: '{name} ({type})' },

  // ── 外壳改版：菜单栏 / 工具条 / 文档标签 / 状态栏 / 属性表格 ──
  '文件': { zh: '文件', en: 'File' },
  '编辑': { zh: '编辑', en: 'Edit' },
  '视图': { zh: '视图', en: 'View' },
  '模型': { zh: '模型', en: 'Model' },
  '分析': { zh: '分析', en: 'Analyze' },
  '工具': { zh: '工具', en: 'Tools' },
  '窗口': { zh: '窗口', en: 'Window' },
  '帮助': { zh: '帮助', en: 'Help' },
  '新建项目…': { zh: '新建项目…', en: 'New project…' },
  '工作空间面板': { zh: '工作空间面板', en: 'Workspace panel' },
  '导出当前图为 SVG': { zh: '导出当前图为 SVG', en: 'Export current diagram as SVG' },
  '重命名选中对象': { zh: '重命名选中对象', en: 'Rename selection' },
  '删除选中对象': { zh: '删除选中对象', en: 'Delete selection' },

  // ── B1 画布编辑效率：多选 / 复制粘贴 / 对齐分布 / 快捷键 / PNG ──
  '复制选中图形': { zh: '复制选中图形', en: 'Copy selected shapes' },
  '粘贴为副本': { zh: '粘贴为副本', en: 'Paste as copies' },
  '创建副本': { zh: '创建副本', en: 'Duplicate' },
  '全选当前图图形': { zh: '全选当前图图形', en: 'Select all shapes in diagram' },
  '左对齐': { zh: '左对齐', en: 'Align left' },
  '水平居中': { zh: '水平居中', en: 'Align horizontal centers' },
  '右对齐': { zh: '右对齐', en: 'Align right' },
  '顶对齐': { zh: '顶对齐', en: 'Align top' },
  '垂直居中': { zh: '垂直居中', en: 'Align vertical centers' },
  '底对齐': { zh: '底对齐', en: 'Align bottom' },
  '横向等间距': { zh: '横向等间距', en: 'Distribute horizontally' },
  '纵向等间距': { zh: '纵向等间距', en: 'Distribute vertically' },
  '横向等间距（至少 3 个）': { zh: '横向等间距（至少 3 个）', en: 'Distribute horizontally (at least 3)' },
  '纵向等间距（至少 3 个）': { zh: '纵向等间距（至少 3 个）', en: 'Distribute vertically (at least 3)' },
  '导出当前图为 PNG': { zh: '导出当前图为 PNG', en: 'Export current diagram as PNG' },
  '多选工具': { zh: '多选工具', en: 'Multi-selection tools' },
  '{count} 个图形': { zh: '{count} 个图形', en: '{count} shapes' },
  '可以一次撤销恢复本次删除的内容。': { zh: '可以一次撤销恢复本次删除的内容。', en: 'Undo once to restore everything deleted in this operation.' },
  '{count} 个对象': { zh: '{count} 个对象', en: '{count} objects' },
  '左齐': { zh: '左齐', en: 'Left' },
  '水平中': { zh: '水平中', en: 'Center H' },
  '右齐': { zh: '右齐', en: 'Right' },
  '顶齐': { zh: '顶齐', en: 'Top' },
  '垂直中': { zh: '垂直中', en: 'Center V' },
  '底齐': { zh: '底齐', en: 'Bottom' },
  '横等距': { zh: '横等距', en: 'Dist H' },
  '纵等距': { zh: '纵等距', en: 'Dist V' },
  '复制': { zh: '复制', en: 'Copy' },
  '复制（Ctrl/⌘+C）': { zh: '复制（Ctrl/⌘+C）', en: 'Copy (Ctrl/⌘+C)' },
  '删除（Del）': { zh: '删除（Del）', en: 'Delete (Del)' },
  '取消多选（Esc）': { zh: '取消多选（Esc）', en: 'Clear multi-selection (Esc)' },
  '请先在画布上选中图形': { zh: '请先在画布上选中图形', en: 'Select shapes on the canvas first' },
  '请先在画布上选中图形（泳道 / 生命线是垫底形状，不随图形复制）': {
    zh: '请先在画布上选中图形（泳道 / 生命线是垫底形状，不随图形复制）',
    en: 'Select shapes on the canvas first (swimlanes / lifelines are backdrop shapes and are not copied)',
  },
  '已复制 {count} 个图形 · Ctrl/⌘+V 粘贴为副本': {
    zh: '已复制 {count} 个图形 · Ctrl/⌘+V 粘贴为副本',
    en: 'Copied {count} shapes · Ctrl/⌘+V to paste as copies',
  },
  '已粘贴 {count} 个副本{relations}': {
    zh: '已粘贴 {count} 个副本{relations}',
    en: 'Pasted {count} copies{relations}',
  },
  '（含 {count} 条关系）': { zh: '（含 {count} 条关系）', en: ' (with {count} relationships)' },
  '剪贴板为空：先选中图形按 Ctrl/⌘+C': {
    zh: '剪贴板为空：先选中图形按 Ctrl/⌘+C',
    en: 'Clipboard is empty: select shapes and press Ctrl/⌘+C first',
  },
  '已全选当前图 {count} 个图形': {
    zh: '已全选当前图 {count} 个图形',
    en: 'Selected all {count} shapes in this diagram',
  },
  '已对齐 {count} 个图形': { zh: '已对齐 {count} 个图形', en: 'Aligned {count} shapes' },
  '已框选 {count} 个图形 · 拖动整体移动，Ctrl/⌘+C 复制': {
    zh: '已框选 {count} 个图形 · 拖动整体移动，Ctrl/⌘+C 复制',
    en: 'Marquee selected {count} shapes · drag to move together, Ctrl/⌘+C to copy',
  },
  '已导出 PNG（{width}×{height}）': {
    zh: '已导出 PNG（{width}×{height}）',
    en: 'PNG exported ({width}×{height})',
  },
  '导出 PNG 失败：{error}': { zh: '导出 PNG 失败：{error}', en: 'PNG export failed: {error}' },
  '模型画布，图形可拖拽；Ctrl/⌘ 或 Shift+点选图形与连线，空白处拖拽框选；拖动图框边缘、中键拖动或双指滚动平移，捏合或 Ctrl/⌘+滚轮缩放': {
    zh: '模型画布，图形可拖拽；Ctrl/⌘ 或 Shift+点选图形与连线，空白处拖拽框选；拖动图框边缘、中键拖动或双指滚动平移，捏合或 Ctrl/⌘+滚轮缩放',
    en: 'Model canvas: drag shapes; Ctrl/⌘ or Shift+click to select shapes and connections, drag empty space to select; drag the frame border, middle-drag, or two-finger scroll to pan, pinch or Ctrl/⌘+wheel to zoom',
  },
  'Ctrl/⌘+K 全局搜索 · Ctrl/⌘+Z 撤销 · Ctrl+Y 重做 · Ctrl/⌘ 或 Shift+点选图形与连线 · 空白处拖拽框选 · Ctrl/⌘+C/V/D 复制/粘贴/副本 · Ctrl/⌘+A 全选 · Del 删除 · F2 重命名 · 方向键微调（Shift ×10） · Esc 取消多选/退出连线 · 拖动图框边缘、中键拖动或双指滚动平移 · 捏合或 Ctrl/⌘+滚轮缩放': {
    zh: 'Ctrl/⌘+K 全局搜索 · Ctrl/⌘+Z 撤销 · Ctrl+Y 重做 · Ctrl/⌘ 或 Shift+点选图形与连线 · 空白处拖拽框选 · Ctrl/⌘+C/V/D 复制/粘贴/副本 · Ctrl/⌘+A 全选 · Del 删除 · F2 重命名 · 方向键微调（Shift ×10） · Esc 取消多选/退出连线 · 拖动图框边缘、中键拖动或双指滚动平移 · 捏合或 Ctrl/⌘+滚轮缩放',
    en: 'Ctrl/⌘+K global search · Ctrl/⌘+Z undo · Ctrl+Y redo · Ctrl/⌘ or Shift+click to select shapes and connections · drag empty space to select · Ctrl/⌘+C/V/D copy/paste/duplicate · Ctrl/⌘+A select all · Del delete · F2 rename · arrow keys nudge (Shift ×10) · Esc clear selection/exit link tool · drag the frame border, middle-drag, or two-finger scroll to pan · pinch or Ctrl/⌘+wheel to zoom',
  },
  // ── B2 导航查找与性能：全局搜索 / Where-used / 小地图 ──
  '全局搜索': { zh: '全局搜索', en: 'Global search' },
  '全局搜索…': { zh: '全局搜索…', en: 'Global search…' },
  '全局搜索（Ctrl/⌘+K）': { zh: '全局搜索（Ctrl/⌘+K）', en: 'Global search (Ctrl/⌘+K)' },
  '按名称搜索元素、图、关系…': {
    zh: '按名称搜索元素、图、关系…',
    en: 'Search elements, diagrams, relations by name…',
  },
  '搜索结果': { zh: '搜索结果', en: 'Search results' },
  '没有匹配「{keyword}」的模型对象': {
    zh: '没有匹配「{keyword}」的模型对象',
    en: 'No model objects match “{keyword}”',
  },
  '暂无图可快速打开': { zh: '暂无图可快速打开', en: 'No diagrams to open yet' },
  '选择': { zh: '选择', en: 'Navigate' },
  '{count} 个结果': { zh: '{count} 个结果', en: '{count} results' },
  '已定位到「{name}」': { zh: '已定位到「{name}」', en: 'Located “{name}”' },
  '已打开图「{name}」': { zh: '已打开图「{name}」', en: 'Opened diagram “{name}”' },
  '已选中关系「{name}」': { zh: '已选中关系「{name}」', en: 'Selected relation “{name}”' },
  '引用面板': { zh: '引用', en: 'Where used' },
  // B3 校验与追溯：底部坞（问题面板 / 需求覆盖矩阵）
  '校验与追溯': { zh: '校验与追溯', en: 'Validation & traceability' },
  '校验问题': { zh: '校验问题', en: 'Problems' },
  '需求覆盖': { zh: '需求覆盖', en: 'Requirement coverage' },
  '校验问题面板': { zh: '校验问题面板', en: 'Problems panel' },
  '需求覆盖矩阵': { zh: '需求覆盖矩阵', en: 'Requirement coverage matrix' },
  '错误': { zh: '错误', en: 'Errors' },
  '警告': { zh: '警告', en: 'Warnings' },
  '未满足': { zh: '未满足', en: 'Unsatisfied' },
  '未验证': { zh: '未验证', en: 'Unverified' },
  '有缺口': { zh: '有缺口', en: 'Has gaps' },
  '按严重度筛选': { zh: '按严重度筛选', en: 'Filter by severity' },
  '按覆盖筛选': { zh: '按覆盖筛选', en: 'Filter by coverage' },
  '重新校验': { zh: '重新校验', en: 'Re-validate' },
  '收起面板': { zh: '收起面板', en: 'Collapse panel' },
  '正在校验…': { zh: '正在校验…', en: 'Validating…' },
  '写入中…': { zh: '写入中…', en: 'Writing…' },
  '校验加载失败：{error}': { zh: '校验加载失败：{error}', en: 'Failed to load validation: {error}' },
  '模型校验通过，没有发现问题': { zh: '模型校验通过，没有发现问题', en: 'Model passed validation — no problems found' },
  '当前筛选下没有问题': { zh: '当前筛选下没有问题', en: 'No problems under the current filter' },
  '模型中没有需求元素': { zh: '模型中没有需求元素', en: 'No requirement elements in the model' },
  '当前筛选下没有需求': { zh: '当前筛选下没有需求', en: 'No requirements under the current filter' },
  '满足 satisfy': { zh: '满足 satisfy', en: 'Satisfied by' },
  '验证 verify': { zh: '验证 verify', en: 'Verified by' },
  '已覆盖': { zh: '已覆盖', en: 'Covered' },
  '部分': { zh: '部分', en: 'Partial' },
  '缺口': { zh: '缺口', en: 'Gap' },
  '需求 {n}': { zh: '需求 {n}', en: 'Requirements {n}' },
  '满足 {n}/{total}': { zh: '满足 {n}/{total}', en: 'Satisfied {n}/{total}' },
  '验证 {n}/{total}': { zh: '验证 {n}/{total}', en: 'Verified {n}/{total}' },
  '全覆盖 {n}/{total}': { zh: '全覆盖 {n}/{total}', en: 'Fully covered {n}/{total}' },
  '校验通过': { zh: '校验通过', en: 'Validation OK' },
  'SysML 图框': { zh: 'SysML 图框', en: 'SysML frame' },
  '显示 SysML 标准图框（图种与图名）': { zh: '显示 SysML 标准图框（图种与图名）', en: 'Show the standard SysML diagram frame (kind and name)' },
  // ── 图形样式面板 ──
  '图形样式': { zh: '图形样式', en: 'Shape style' },
  '连线样式': { zh: '连线样式', en: 'Connector style' },
  '显示图框': { zh: '显示图框', en: 'Show frame' },
  '重置全部': { zh: '重置全部', en: 'Reset all' },
  '固定图框': { zh: '固定图框', en: 'Fix diagram frame size' },
  '序列图使用自带的 sd 图框。': { zh: '序列图使用自带的 sd 图框。', en: 'Sequence diagrams use their built-in sd frame.' },
  '保存尺寸': { zh: '保存尺寸', en: 'Save size' },
  '按内容重新定框': { zh: '按内容重新定框', en: 'Resize frame to fit content' },
  '部分内容超出图框': { zh: '部分内容超出图框', en: 'Some content lies outside the diagram frame' },
  '恢复默认': { zh: '恢复默认', en: 'Restore default' },
  '留空使用规范标签': { zh: '留空使用规范标签', en: 'Leave blank for the standard label' },
  '选中一条连线后可调整颜色、粗细与线型。': { zh: '选中一条连线后可调整颜色、粗细与线型。', en: 'Select a connector to change its colour, width and line style.' },
  '选中图形后可调整字号与颜色。': { zh: '选中图形后可调整字号与颜色。', en: 'Select a shape to change its font size and colours.' },
  '在画布上选中一个图形或一条连线，即可调整字号、颜色与线型；图框样式始终可编辑。': { zh: '在画布上选中一个图形或一条连线，即可调整字号、颜色与线型；图框样式始终可编辑。', en: 'Select a shape or a connector on the canvas to edit font size, colours and line styles; the diagram frame is always editable.' },
  '样式保存在服务端记法对象上，可撤销、随图导出。': { zh: '样式保存在服务端记法对象上，可撤销、随图导出。', en: 'Styles are stored on server-side notations: undoable and included in exports.' },
  '连线样式按图挂在关系属性上，随模型一起保存。': { zh: '连线样式按图挂在关系属性上，随模型一起保存。', en: 'Connector styles are stored per diagram on the relationship and saved with the model.' },
  '图框按每张图单独保存，标题默认按「图种 [宿主 [图名]]」生成。': { zh: '图框按每张图单独保存，标题默认按「图种 [宿主 [图名]]」生成。', en: 'The frame is stored per diagram; the default header follows “kind [owner [diagram name]]”.' },
  '序列图用 sd 图框，不再叠一层': { zh: '序列图用 sd 图框，不再叠一层', en: 'Sequence diagrams use the sd frame — no extra frame is drawn' },
  '序列图用自带的 sd 图框，这里只调它的框线与标签样式。': { zh: '序列图用自带的 sd 图框，这里只调它的框线与标签样式。', en: 'Sequence diagrams keep their built-in sd frame; here you only tune its border and label.' },
  '当前角色为只读，样式不可修改。': { zh: '当前角色为只读，样式不可修改。', en: 'This role is read-only; styles cannot be changed.' },
  '文字': { zh: '文字', en: 'Text' },
  '填充': { zh: '填充', en: 'Fill' },
  '边框': { zh: '边框', en: 'Border' },
  '连线': { zh: '连线', en: 'Line' },
  '图框': { zh: '图框', en: 'Frame' },
  '字号': { zh: '字号', en: 'Font size' },
  '文字颜色': { zh: '文字颜色', en: 'Text colour' },
  '字重': { zh: '字重', en: 'Weight' },
  '常规': { zh: '常规', en: 'Normal' },
  '加粗': { zh: '加粗', en: 'Bold' },
  '对齐': { zh: '对齐', en: 'Align' },
  '左': { zh: '左', en: 'Left' },
  '居中': { zh: '居中', en: 'Center' },
  '右': { zh: '右', en: 'Right' },
  '填充颜色': { zh: '填充颜色', en: 'Fill colour' },
  '不透明度': { zh: '不透明度', en: 'Opacity' },
  '边框颜色': { zh: '边框颜色', en: 'Border colour' },
  '边框粗细': { zh: '边框粗细', en: 'Border width' },
  '边框线型': { zh: '边框线型', en: 'Border style' },
  '实线': { zh: '实线', en: 'Solid' },
  '虚线': { zh: '虚线', en: 'Dashed' },
  '点线': { zh: '点线', en: 'Dotted' },
  '连线颜色': { zh: '连线颜色', en: 'Line colour' },
  '连线粗细': { zh: '连线粗细', en: 'Line width' },
  '连线线型': { zh: '连线线型', en: 'Line style' },
  '标签字号': { zh: '标签字号', en: 'Label size' },
  '框线颜色': { zh: '框线颜色', en: 'Frame colour' },
  '框线粗细': { zh: '框线粗细', en: 'Frame width' },
  '图种标签色': { zh: '图种标签色', en: 'Kind label colour' },
  '图名颜色': { zh: '图名颜色', en: 'Title colour' },
  '自定义标题': { zh: '自定义标题', en: 'Custom title' },
  '默认': { zh: '默认', en: 'Default' },
  '强调': { zh: '强调', en: 'Highlight' },
  '关键': { zh: '关键', en: 'Critical' },
  '草稿': { zh: '草稿', en: 'Draft' },
  '主色': { zh: '主色', en: 'Primary' },
  '警示': { zh: '警示', en: 'Warning' },
  '已应用图形样式': { zh: '已应用图形样式', en: 'Shape style applied' },
  '{type}图形样式': { zh: '{type}图形样式', en: '{type} shape style' },
  '更改选中图元的形状': { zh: '更改选中图元的形状', en: 'Change the selected shapes' },
  '设置新建图元的形状': { zh: '设置新建图元的形状', en: 'Set the shape for new elements' },
  '混合样式': { zh: '混合样式', en: 'Mixed' },
  '分层框': { zh: '分层框', en: 'Layer' },
  '容器框': { zh: '容器框', en: 'Container' },
  '矩形': { zh: '矩形', en: 'Rectangle' },
  '圆角矩形': { zh: '圆角矩形', en: 'Rounded' },
  '数据库': { zh: '数据库', en: 'Database' },
  '已应用连线样式': { zh: '已应用连线样式', en: 'Connector style applied' },
  '已应用图框样式': { zh: '已应用图框样式', en: 'Frame style applied' },
  '已切换图框显示': { zh: '已切换图框显示', en: 'Frame visibility toggled' },
  '请先选中一条连线': { zh: '请先选中一条连线', en: 'Select a connector first' },
  '当前图没有可编辑的记法': { zh: '当前图没有可编辑的记法', en: 'No editable notation on this diagram' },
  '已选中图框，可在「样式」页签调整': { zh: '已选中图框，可在「样式」页签调整', en: 'Frame selected — edit it in the Styles tab' },
  '生成模型报告…': { zh: '生成模型报告…', en: 'Generate model report…' },
  '模型交付报告': { zh: '模型交付报告', en: 'Model Delivery Report' },
  '模型报告': { zh: '模型报告', en: 'model-report' },
  '用最新模型与校验数据重新生成': { zh: '用最新模型与校验数据重新生成', en: 'Regenerate with the latest model and validation data' },
  '刷新': { zh: '刷新', en: 'Refresh' },
  '打印': { zh: '打印', en: 'Print' },
  '打印 / 另存为 PDF': { zh: '打印 / 另存为 PDF', en: 'Print / save as PDF' },
  '导出 HTML': { zh: '导出 HTML', en: 'Export HTML' },
  '导出自包含 HTML 文件': { zh: '导出自包含 HTML 文件', en: 'Export a self-contained HTML file' },
  '正在装配报告…': { zh: '正在装配报告…', en: 'Assembling report…' },
  '报告生成失败，请点「刷新」重试。': { zh: '报告生成失败，请点「刷新」重试。', en: 'Report generation failed; click Refresh to retry.' },
  '已导出模型报告 HTML': { zh: '已导出模型报告 HTML', en: 'Model report HTML exported' },
  '报告尚未就绪': { zh: '报告尚未就绪', en: 'Report is not ready yet' },
  '校验数据加载失败：{error}': { zh: '校验数据加载失败：{error}', en: 'Failed to load validation data: {error}' },
  '标签值': { zh: '标签值', en: 'Tagged values' },
  '{count} 项': { zh: '{count} 项', en: '{count} items' },
  '标签键': { zh: '标签键', en: 'Tag key' },
  '删除标签': { zh: '删除标签', en: 'Delete tag' },
  '新标签键': { zh: '新标签键', en: 'New tag key' },
  '新标签值': { zh: '新标签值', en: 'New tag value' },
  '新键，如 owner': { zh: '新键，如 owner', en: 'New key, e.g. owner' },
  '值，如 张三': { zh: '值，如 张三', en: 'Value, e.g. Alice' },
  '键或值失焦即保存；整张表一步撤销。': { zh: '键或值失焦即保存；整张表一步撤销。', en: 'Key or value saves on blur; the whole table undoes in one step.' },
  '当前角色为只读，无法编辑标签值。': { zh: '当前角色为只读，无法编辑标签值。', en: 'Your role is read-only; tagged values cannot be edited.' },
  '标签键不能为空': { zh: '标签键不能为空', en: 'Tag key cannot be empty' },
  '标签键「{key}」已存在': { zh: '标签键「{key}」已存在', en: 'Tag key “{key}” already exists' },
  '所在图 {count}': { zh: '所在图 {count}', en: 'On diagrams {count}' },
  '被引用 {count}': { zh: '被引用 {count}', en: 'Referenced by {count}' },
  '属性引用 {count}': { zh: '属性引用 {count}', en: 'Property references {count}' },
  '端点': { zh: '端点', en: 'Endpoints' },
  '自动走线': { zh: '自动走线', en: 'Automatic routing' },
  '部件属性': { zh: '部件属性', en: 'Parts' },
  '引用属性': { zh: '引用属性', en: 'References' },
  '值属性': { zh: '值属性', en: 'Values' },
  '流属性': { zh: '流属性', en: 'Flow properties' },
  '约束属性': { zh: '约束属性', en: 'Constraints' },
  '端口': { zh: '端口', en: 'Ports' },
  '流端口': { zh: '流端口', en: 'Flow ports' },
  '操作': { zh: '操作', en: 'Operations' },
  '信号接收': { zh: '信号接收', en: 'Receptions' },
  '走线方式': { zh: '走线方式', en: 'Routing' },
  '直线': { zh: '直线', en: 'Straight' },
  '折线': { zh: '折线', en: 'Orthogonal' },
  '拖动起点': { zh: '拖动起点', en: 'Drag source endpoint' },
  '拖动终点': { zh: '拖动终点', en: 'Drag target endpoint' },
  '在「{diagram}」中定位': { zh: '在「{diagram}」中定位', en: 'Locate in “{diagram}”' },
  '{name} 的属性「{key}」引用了此对象': {
    zh: '{name} 的属性「{key}」引用了此对象',
    en: 'Property “{key}” of {name} references this object',
  },
  '该元素尚未被任何图、关系或属性引用': {
    zh: '该元素尚未被任何图、关系或属性引用',
    en: 'This element is not yet referenced by any diagram, relation or property',
  },
  '该关系尚未出现在任何图中': {
    zh: '该关系尚未出现在任何图中',
    en: 'This relation does not appear on any diagram yet',
  },
  '选择一个对象以查看它被哪些图、关系与属性引用': {
    zh: '选择一个对象以查看它被哪些图、关系与属性引用',
    en: 'Select an object to see which diagrams, relations and properties reference it',
  },
  '{count} 处引用': { zh: '{count} 处引用', en: '{count} references' },
  '小地图': { zh: '小地图', en: 'Minimap' },
  '关闭小地图': { zh: '关闭小地图', en: 'Close minimap' },
  '打开小地图': { zh: '打开小地图', en: 'Open minimap' },
  '左栏 · 项目': { zh: '左栏 · 项目', en: 'Left panel · Project' },
  '左栏 · 图表': { zh: '左栏 · 图表', en: 'Left panel · Diagrams' },
  '左栏 · 模型库': { zh: '左栏 · 模型库', en: 'Left panel · Library' },
  '属性档位 · 标准': { zh: '属性档位 · 标准', en: 'Property level · Standard' },
  '属性档位 · 专家': { zh: '属性档位 · 专家', en: 'Property level · Expert' },
  '属性档位 · 全部': { zh: '属性档位 · 全部', en: 'Property level · All' },
  '展开组件工具箱': { zh: '展开组件工具箱', en: 'Show toolbox' },
  '收起组件工具箱': { zh: '收起组件工具箱', en: 'Hide toolbox' },
  '展开工具箱': { zh: '展开工具箱', en: 'Expand toolbox' },
  '收起工具箱（把宽度还给画布）': {
    zh: '收起工具箱（把宽度还给画布）',
    en: 'Collapse toolbox (give the width back to the canvas)',
  },
  '适应窗口': { zh: '适应窗口', en: 'Fit to window' },
  '适应': { zh: '适应', en: 'Fit' },
  '缩放重置 100%': { zh: '缩放重置 100%', en: 'Reset zoom to 100%' },
  '放大': { zh: '放大', en: 'Zoom in' },
  '缩小': { zh: '缩小', en: 'Zoom out' },
  '在图中定位选中元素': { zh: '在图中定位选中元素', en: 'Locate selected element in diagram' },
  '重新拉取模型快照': { zh: '重新拉取模型快照', en: 'Reload model snapshot' },
  '模型统计': { zh: '模型统计', en: 'Model statistics' },
  '规范属性目录': { zh: '规范属性目录', en: 'Metamodel property catalog' },
  '重新校验并刷新': { zh: '重新校验并刷新', en: 'Revalidate and refresh' },
  '界面语言 · 中文': { zh: '界面语言 · 中文', en: 'Language · 中文' },
  '界面语言 · English': { zh: '界面语言 · English', en: 'Language · English' },
  '关闭其他标签': { zh: '关闭其他标签', en: 'Close other tabs' },
  '关闭全部标签': { zh: '关闭全部标签', en: 'Close all tabs' },
  '关闭标签': { zh: '关闭标签', en: 'Close tab' },
  '快捷键': { zh: '快捷键', en: 'Keyboard shortcuts' },
  '关于 Scofen Modeler Studio': { zh: '关于 Scofen Modeler Studio', en: 'About Scofen Modeler Studio' },
  '已打开的标签页': { zh: '已打开的标签页', en: 'Open tabs' },
  '图 · 点击切换画布': { zh: '图 · 点击切换画布', en: 'Diagram · click to switch the canvas' },
  '对象 · 点击编辑属性': { zh: '对象 · 点击编辑属性', en: 'Object · click to edit its properties' },
  '按名称筛选元素 / 图…': { zh: '按名称筛选元素 / 图…', en: 'Filter elements / diagrams by name…' },
  '筛选模型树': { zh: '筛选模型树', en: 'Filter model tree' },
  '清除筛选': { zh: '清除筛选', en: 'Clear filter' },
  '按图类型分组 · 共 {count} 张': {
    zh: '按图类型分组 · 共 {count} 张',
    en: 'Grouped by diagram type · {count} total',
  },
  '展开该类型': { zh: '展开该类型', en: 'Expand this type' },
  '折叠该类型': { zh: '折叠该类型', en: 'Collapse this type' },
  '展开全部': { zh: '展开全部', en: 'Expand all' },
  '折叠全部': { zh: '折叠全部', en: 'Collapse all' },
  '已选中连线：拖拽线段调整走线，双击恢复自动路由': {
    zh: '已选中连线：拖拽线段调整走线，双击恢复自动路由',
    en: 'Edge selected: drag a segment to adjust routing, double-click to restore auto-routing',
  },
  '已恢复该连线的自动路由': {
    zh: '已恢复该连线的自动路由',
    en: 'Restored auto-routing for this edge',
  },
  '通用扩展包 · 元类与构造型': {
    zh: '通用扩展包 · 元类与构造型',
    en: 'Common extension packages · metaclasses and stereotypes',
  },
  '通用扩展包 · 元类 / 构造型 / 关系': {
    zh: '通用扩展包 · 元类 / 构造型 / 关系',
    en: 'Common extension packages · metaclasses / stereotypes / relationships',
  },
  '元类 {metaclasses} · 构造型 {stereotypes}': {
    zh: '元类 {metaclasses} · 构造型 {stereotypes}',
    en: '{metaclasses} metaclasses · {stereotypes} stereotypes',
  },
  '元类 {metaclasses} · 构造型 {stereotypes} · 关系 {relationships}': {
    zh: '元类 {metaclasses} · 构造型 {stereotypes} · 关系 {relationships}',
    en: '{metaclasses} metaclasses · {stereotypes} stereotypes · {relationships} relationships',
  },
  '扩展包清单加载中…': { zh: '扩展包清单加载中…', en: 'Loading extension packages…' },
  '扩展包随项目提供、整体不可删；包内元类与构造型可增删。': {
    zh: '扩展包随项目提供、整体不可删；包内元类、构造型与关系可增删。',
    en: 'Extension packages ship with the project and cannot be deleted as a whole; the metaclasses, stereotypes and relationships inside can be edited.',
  },
  '没有匹配「{keyword}」的元素或图': {
    zh: '没有匹配「{keyword}」的元素或图',
    en: 'No element or diagram matches “{keyword}”',
  },
  '{elements} 元素 · {diagrams} 图': {
    zh: '{elements} 元素 · {diagrams} 图',
    en: '{elements} elements · {diagrams} diagrams',
  },
  '{count} 关系': { zh: '{count} 关系', en: '{count} relationships' },
  '{count} 条连线': { zh: '{count} 条连线', en: '{count} connections' },
  '暂无图，右键空白处新建图': {
    zh: '暂无图，右键空白处新建图',
    en: 'No diagrams yet — right-click the blank area to create one',
  },
  '{name} · {count} 个元素': { zh: '{name} · {count} 个元素', en: '{name} · {count} elements' },
  '记法': { zh: '记法', en: 'Notation' },
  '出边 {count}': { zh: '出边 {count}', en: 'Outgoing {count}' },
  '入边 {count}': { zh: '入边 {count}', en: 'Incoming {count}' },
  '该元素尚未参与任何关系': { zh: '该元素尚未参与任何关系', en: 'This element has no relationships yet' },
  '选择一个元素或关系以查看它的连线': {
    zh: '选择一个元素或关系以查看它的连线',
    en: 'Select an element or relationship to see its connections',
  },
  '关系也是模型对象：选中连线后可在「属性」页签按关系元类编辑属性。': {
    zh: '关系也是模型对象：选中连线后可在「属性」页签按关系元类编辑属性。',
    en: 'Relationships are model objects too — select a connector to edit its properties on the Properties tab.',
  },
  '坐标': { zh: '坐标', en: 'Position' },
  '尺寸': { zh: '尺寸', en: 'Size' },
  '节点默认': { zh: '节点默认', en: 'Default node' },
  '图内元素': { zh: '图内元素', en: 'Elements in diagram' },
  '缩放': { zh: '缩放', en: 'Zoom' },
  '所在图': { zh: '所在图', en: 'Diagram' },
  '记法 ID': { zh: '记法 ID', en: 'Notation ID' },
  '该元素不在当前图中：切到包含它的图，或右键「加入当前图」': {
    zh: '该元素不在当前图中：切到包含它的图，或右键「加入当前图」',
    en: 'This element is not in the current diagram — switch to a diagram that contains it, or use "Add to current diagram".',
  },
  '选择一个元素或图以查看它的记法信息': {
    zh: '选择一个元素或图以查看它的记法信息',
    en: 'Select an element or diagram to inspect its notation',
  },
  '记法样式（坐标、尺寸、线型）由服务端 Notation 对象保存，经 WS Patch 广播给所有会话。': {
    zh: '记法样式（坐标、尺寸、线型）由服务端 Notation 对象保存，经 WS Patch 广播给所有会话。',
    en: 'Notation (position, size, line style) is stored in server-side Notation objects and broadcast to every session via WS patches.',
  },
  '拖动图形只会改动记法坐标，不改变模型元素本身。': {
    zh: '拖动图形只会改动记法坐标，不改变模型元素本身。',
    en: 'Dragging a shape only moves its notation, never the model element itself.',
  },
  '共 {count} 项': { zh: '共 {count} 项', en: '{count} items' },
  '图 · {count} 元素': { zh: '图 · {count} 元素', en: 'Diagram · {count} elements' },
  '{count} 个元类': { zh: '{count} 个元类', en: '{count} metaclasses' },
  '在线': { zh: '在线', en: 'Online' },
  '未连接': { zh: '未连接', en: 'Offline' },
  'rev {revision}': { zh: 'rev {revision}', en: 'rev {revision}' },
  '{elements} 元素 · {relations} 关系 · {diagrams} 图 · rev {revision}': {
    zh: '{elements} 元素 · {relations} 关系 · {diagrams} 图 · rev {revision}',
    en: '{elements} elements · {relations} relationships · {diagrams} diagrams · rev {revision}',
  },
  '元类 {types} · 元属性 {props} · 关系类型 {relations}': {
    zh: '元类 {types} · 元属性 {props} · 关系类型 {relations}',
    en: '{types} metaclasses · {props} meta-properties · {relations} relationship types',
  },
  'Ctrl/⌘+Z 撤销 · Ctrl+Y 重做 · 双指滚动或拖动空白平移画布 · 捏合或 Ctrl/⌘+滚轮缩放 · Esc 退出连线': {
    zh: 'Ctrl/⌘+Z 撤销 · Ctrl+Y 重做 · 双指滚动或拖动空白平移画布 · 捏合或 Ctrl/⌘+滚轮缩放 · Esc 退出连线',
    en: 'Ctrl/⌘+Z undo · Ctrl+Y redo · two-finger scroll or drag the empty canvas to pan · pinch or Ctrl/⌘+wheel to zoom · Esc to cancel linking',
  },
  'Scofen Modeler Studio · SysML 1.6 / UML 2.5.1 轻量建模器 · 每个项目独立命令通道与撤销栈': {
    zh: 'Scofen Modeler Studio · SysML 1.6 / UML 2.5.1 轻量建模器 · 每个项目独立命令通道与撤销栈',
    en: 'Scofen Modeler Studio · lightweight SysML 1.6 / UML 2.5.1 modeler · each project has its own command channel and undo stack',
  },
  /* ── 连接失败与自动重连 ── */
  '连接服务端失败：{error}': { zh: '连接服务端失败：{error}', en: 'Cannot reach the server: {error}' },
  '自动重试第 {count} 次': { zh: '自动重试第 {count} 次', en: 'Auto retry #{count}' },
  '立即重试': { zh: '立即重试', en: 'Retry now' },
  '模型数据尚未就绪，正在重新连接服务端；也可点顶部横幅的「立即重试」': {
    zh: '模型数据尚未就绪，正在重新连接服务端；也可点顶部横幅的「立即重试」',
    en: 'Model data is not ready yet; reconnecting automatically. You can also click "Retry now" in the banner.',
  },
  '元模型规则尚未加载，请检查网络连接；页面会自动重试。': {
    zh: '元模型规则尚未加载，请检查网络连接；页面会自动重试。',
    en: 'Metamodel rules have not loaded; check your connection. The page will retry automatically.',
  },
  '元模型目录加载失败：{error}': { zh: '元模型目录加载失败：{error}', en: 'Failed to load metamodel catalog: {error}' },
  '服务端或元模型目录尚未就绪': { zh: '服务端或元模型目录尚未就绪', en: 'Server or metamodel catalog is not ready' },
  '重新连接并刷新': { zh: '重新连接并刷新', en: 'Reconnect & refresh' },

  /* ── 属性栏：工具栏 / 搜索排序 / 三点编辑弹框 ── */
  '按属性 key 搜索': { zh: '按属性 key 搜索', en: 'Search properties by key' },
  '按属性 key 排序（当前：规范顺序）': {
    zh: '按属性 key 排序（当前：规范顺序）',
    en: 'Sort by property key (currently: specification order)',
  },
  '按属性 key 升序（点击切换降序）': {
    zh: '按属性 key 升序（点击切换降序）',
    en: 'Sorted by key A→Z (click for Z→A)',
  },
  '按属性 key 降序（点击恢复规范顺序）': {
    zh: '按属性 key 降序（点击恢复规范顺序）',
    en: 'Sorted by key Z→A (click to restore specification order)',
  },
  '展开 / 收起全部属性分组': { zh: '展开 / 收起全部属性分组', en: 'Expand / collapse all groups' },
  '搜索属性 key，如 name / visibility': {
    zh: '搜索属性 key，如 name / visibility',
    en: 'Search by key, e.g. name / visibility',
  },
  '{matched} / {total} 项': { zh: '{matched} / {total} 项', en: '{matched} / {total}' },
  '关闭搜索': { zh: '关闭搜索', en: 'Close search' },
  '没有匹配的属性 key': { zh: '没有匹配的属性 key', en: 'No matching property key' },
  '按属性 key 升序': { zh: '按属性 key 升序', en: 'Properties by key A→Z' },
  '按属性 key 降序': { zh: '按属性 key 降序', en: 'Properties by key Z→A' },
  '编辑「{label}」…': { zh: '编辑「{label}」…', en: 'Edit "{label}"…' },
  '编辑属性 · {label}': { zh: '编辑属性 · {label}', en: 'Edit property · {label}' },
  '{metaclass} · {umlName} · {spec}': {
    zh: '{metaclass} · {umlName} · {spec}',
    en: '{metaclass} · {umlName} · {spec}',
  },
  '值类型 {kind}': { zh: '值类型 {kind}', en: 'Type {kind}' },
  '即时生效': { zh: '即时生效', en: 'Applied immediately' },
  '属性值': { zh: '属性值', en: 'Value' },
  'JSON 对象': { zh: 'JSON 对象', en: 'JSON object' },
  '当前值': { zh: '当前值', en: 'Current value' },
  '留空表示清除': { zh: '留空表示清除', en: 'Leave blank to clear' },
  '值类型 {kind} · 属性 key {key}': {
    zh: '值类型 {kind} · 属性 key {key}',
    en: 'Type {kind} · key {key}',
  },
  ' · 默认值 {value}': { zh: ' · 默认值 {value}', en: ' · default {value}' },
  '规范允许的取值：{options}': { zh: '规范允许的取值：{options}', en: 'Allowed values: {options}' },
  'Ctrl/⌘ + Enter 应用，Esc 取消': {
    zh: 'Ctrl/⌘ + Enter 应用，Esc 取消',
    en: 'Ctrl/⌘ + Enter to apply, Esc to cancel',
  },
  '形如 {"owner":"张三","phase":"M0"}；留空表示清除。Ctrl/⌘ + Enter 应用': {
    zh: '形如 {"owner":"张三","phase":"M0"}；留空表示清除。Ctrl/⌘ + Enter 应用',
    en: 'e.g. {"owner":"Alice","phase":"M0"}; leave blank to clear. Ctrl/⌘ + Enter to apply',
  },
  '增删立即写入模型，可在撤销栈中回退；点「完成」关闭。': {
    zh: '增删立即写入模型，可在撤销栈中回退；点「完成」关闭。',
    en: 'Changes are applied immediately and can be undone; click Done to close.',
  },
  '清除值': { zh: '清除值', en: 'Clear value' },
  '应用': { zh: '应用', en: 'Apply' },
  '完成': { zh: '完成', en: 'Done' },
  '名称不能为空': { zh: '名称不能为空', en: 'Name cannot be empty' },

  /* ── 历史遗漏补齐 ── */
  '{relation}：{source} → {target}': {
    zh: '{relation}：{source} → {target}',
    en: '{relation}: {source} → {target}',
  },
  '重做 · Ctrl + Y': { zh: '重做 · Ctrl + Y', en: 'Redo · Ctrl + Y' },
  '类元素': { zh: '类元素', en: 'Class element' },
  '{elements} 元素 · {relations} 关系 · {diagrams} 图': {
    zh: '{elements} 元素 · {relations} 关系 · {diagrams} 图',
    en: '{elements} elements · {relations} relationships · {diagrams} diagrams',
  },
  '通用扩展包随项目提供，不可删除；包内的元类与构造型可以删除': {
    zh: '通用扩展包随项目提供，不可删除；包内的元类与构造型可以删除',
    en: 'Built-in extension packages cannot be deleted; metaclasses and stereotypes inside them can be removed',
  },

  /* ── 模型树：扩展包显示开关 / 关系虚拟节点 ── */
  '显示扩展包': { zh: '显示扩展包', en: 'Show extension packages' },
  '隐藏扩展包': { zh: '隐藏扩展包', en: 'Hide extension packages' },
  '项目元素数（不含隔离的扩展包）': {
    zh: '项目元素数（不含隔离的扩展包）',
    en: 'Project element count (isolated packages excluded)',
  },
  '{action} · UML / SysML 扩展包与项目隔离，由系统内嵌提供': {
    zh: '{action} · UML / SysML 扩展包与项目隔离，由系统内嵌提供',
    en: '{action} · UML / SysML packages are isolated from the project and embedded by the system',
  },
  'UML / SysML 扩展包与项目模型隔离，由系统内嵌提供，仅用于浏览与引用定位': {
    zh: 'UML / SysML 扩展包与项目模型隔离，由系统内嵌提供，用于浏览、引用定位与拖入图',
    en: 'UML / SysML packages are isolated from the project model, embedded by the system for browsing, reference lookup and dragging onto diagrams',
  },
  '系统 · 隔离': { zh: '系统 · 隔离', en: 'System · isolated' },
  '系统内容，不计入项目元素数，也不参与项目命令': {
    zh: '系统内容，不计入项目元素数；拖入图时只建只读引用',
    en: 'System content: excluded from project element counts; dragging onto a diagram creates a read-only reference',
  },
  '{name} · 扩展包只读定义（与项目模型隔离）· 可拖入图引用': {
    zh: '{name} · 扩展包只读定义（与项目模型隔离）· 可拖入图引用',
    en: '{name} · read-only package definition (isolated from the project model) · drag onto a diagram as a reference',
  },
  '单向关系只挂到源端一方，双向关系同时挂到两端元素': {
    zh: '单向关系只挂到源端一方，双向关系同时挂到两端元素',
    en: 'Directed relationships mount under the source only; bidirectional ones mount under both ends',
  },
  '关系另一端': { zh: '关系另一端', en: 'Other end' },

  /* ── 项目删除 / 左栏拖宽 ── */
  '删除项目': { zh: '删除项目', en: 'Delete project' },
  '删除项目「{name}」': { zh: '删除项目「{name}」', en: 'Delete project "{name}"' },
  '删除后该项目目录项与落库快照一并移除，不可恢复。': {
    zh: '删除后该项目目录项与落库快照一并移除，不可恢复。',
    en: 'The directory entry and all stored snapshots for this project are removed permanently.',
  },
  '这是当前编辑项目，删除后会切换到目录里的第一个项目。': {
    zh: '这是当前编辑项目，删除后会切换到目录里的第一个项目。',
    en: 'This is the project you are editing; after deletion you will switch to the first project in the list.',
  },
  '永久删除': { zh: '永久删除', en: 'Delete permanently' },
  '已删除项目「{name}」': { zh: '已删除项目「{name}」', en: 'Deleted project "{name}"' },
  '已删除项目「{name}」，已切换到「{next}」': {
    zh: '已删除项目「{name}」，已切换到「{next}」',
    en: 'Deleted project "{name}"; switched to "{next}"',
  },
  '删除项目失败：{error}': { zh: '删除项目失败：{error}', en: 'Failed to delete project: {error}' },
  '拖动调整模型树宽度': { zh: '拖动调整模型树宽度', en: 'Drag to resize the model tree' },
  '拖动调整工具箱宽度': { zh: '拖动调整工具箱宽度', en: 'Drag to resize the toolbox' },
  '拖动调整属性窗口高度': { zh: '拖动调整属性窗口高度', en: 'Drag to resize the property panel' },
  '上下拖动调整属性窗口高度，双击恢复默认': {
    zh: '上下拖动调整属性窗口高度，双击恢复默认',
    en: 'Drag up or down to resize the property panel; double-click to reset',
  },

  /* ── 自动排布 ── */
  '自动排布': { zh: '自动排布', en: 'Auto layout' },
  '自动排布…': { zh: '自动排布…', en: 'Auto layout…' },
  '排布': { zh: '排布', en: 'Layout' },
  '自动排布：按关系语义重排当前图的节点坐标': {
    zh: '自动排布：按关系语义重排当前图的节点坐标',
    en: 'Auto layout: rearrange node coordinates by relationship semantics',
  },
  '按关系语义重排节点坐标：需求置顶、泛化向上、同父聚簇、少交叉': {
    zh: '按关系语义重排节点坐标：需求置顶、泛化向上、同父聚簇、少交叉',
    en: 'Rearrange nodes by relationship semantics: requirements on top, parents above children, same-owner clusters, fewer crossings',
  },
  '范围': { zh: '范围', en: 'Scope' },
  '策略': { zh: '策略', en: 'Strategy' },
  '仅当前图': { zh: '仅当前图', en: 'Current diagram only' },
  '全部图表': { zh: '全部图表', en: 'All diagrams' },
  '自动：减少连线交叉并选择方向': {
    zh: '自动：减少连线交叉并选择方向',
    en: 'Auto: choose a direction and reduce crossings',
  },
  '分层：按关系层次和指定方向排布': {
    zh: '分层：按关系层次和指定方向排布',
    en: 'Layered: arrange by relationship in the selected direction',
  },
  '枢纽：中心节点贴边，其余按簇分块': {
    zh: '枢纽：中心节点贴边，其余按簇分块',
    en: 'Hubs: put high-degree nodes on the margin, cluster the rest',
  },
  '分组：按父子归属成块，适合结构图': {
    zh: '分组：按父子归属成块，适合结构图',
    en: 'Grouped: block by ownership, best for structure diagrams',
  },
  '拉开间距：保留现有行列和分组': { zh: '拉开间距：保留现有行列和分组', en: 'Spread out, keeping rows, columns and groups' },
  '排布方向': { zh: '排布方向', en: 'Layout direction' },
  '自动': { zh: '自动', en: 'Auto' },
  '向下': { zh: '向下', en: 'Down' },
  '向右': { zh: '向右', en: 'Right' },
  '向上': { zh: '向上', en: 'Up' },
  '向左': { zh: '向左', en: 'Left' },
  '默认：优先减少交叉': { zh: '默认：优先减少交叉', en: 'Default: minimize crossings' },
  '排布会调整图形位置和自动连线，保留手动走线。序列图按生命线和消息顺序排布。': {
    zh: '排布会调整图形位置和自动连线，保留手动走线。序列图按生命线和消息顺序排布。',
    en: 'Layout adjusts shapes and automatic routes. Manual routes are preserved. Sequence diagrams follow their lifelines and message order.',
  },
  '开始排布': { zh: '开始排布', en: 'Run layout' },
  '正在计算自动排布…': { zh: '正在计算自动排布…', en: 'Computing layout…' },
  '自动排布失败：{error}': { zh: '自动排布失败：{error}', en: 'Auto layout failed: {error}' },
  '排布期间模型已更新，请重新排布': {
    zh: '排布期间模型已更新，请重新排布',
    en: 'The model changed during layout. Run layout again.',
  },
  '自动排布：{count} 个记法已重排 · {routes} 条连线已更新 · 跳过 {skipped} 张图': {
    zh: '自动排布：{count} 个记法已重排 · {routes} 条连线已更新 · 跳过 {skipped} 张图',
    en: 'Auto layout: {count} shapes moved, {routes} routes updated, {skipped} diagrams skipped',
  },
  '没有可应用的排布结果 · 跳过 {skipped} 张图': {
    zh: '没有可应用的排布结果 · 跳过 {skipped} 张图',
    en: 'No layout applied. Diagrams skipped: {skipped}',
  },
  '图形与连线已符合排布结果': { zh: '图形与连线已符合排布结果', en: 'Shapes and routes already match the layout' },
  /* ── 序列图消息种类工具 ── */
  '消息种类': { zh: '消息种类', en: 'MESSAGE KINDS' },
  '选一种消息点起点与终点生命线；「给自己的消息」只点一条': {
    zh: '选一种消息点起点与终点生命线；「给自己的消息」只点一条',
    en: 'Pick a kind, then click the source and target lifelines; a self message needs only one click',
  },
  '在画布上依次点击起点、终点生命线（Esc 退出）': {
    zh: '在画布上依次点击起点、终点生命线（Esc 退出）',
    en: 'Click the source lifeline, then the target lifeline on the canvas (Esc to exit)',
  },
  '点击一条生命线，即可建出给自己的消息': {
    zh: '点击一条生命线，即可建出给自己的消息',
    en: 'Click one lifeline to create a message to itself',
  },
  '点击一条生命线即可建出给自己的消息': {
    zh: '点击一条生命线即可建出给自己的消息',
    en: 'click one lifeline to create a self message',
  },
  '{label}｜{hint}': { zh: '{label}｜{hint}', en: '{label} | {hint}' },
  '已选择「{tool}」：{hint}': {
    zh: '已选择「{tool}」：{hint}',
    en: 'Selected "{tool}": {hint}',
  },
  '已创建给自己的消息，可继续连线或按 Esc 退出': {
    zh: '已创建给自己的消息，可继续连线或按 Esc 退出',
    en: 'Self message created; keep drawing or press Esc to exit',
  },

  /* ── 元模型定制（扩展图 / 构造型 / 标签定义） ── */
  '定制': { zh: '定制', en: 'Customize' },
  '扩展图': { zh: '扩展图', en: 'Profile Diagram' },
  '定制图': { zh: '定制图', en: 'Custom diagrams' },
  '元模型': { zh: '元模型', en: 'Metamodel' },
  '新建图类型': { zh: '新建图类型', en: 'New diagram type' },
  '尚无自定义图类型': { zh: '尚无自定义图类型', en: 'No custom diagram type yet' },
  '尚无自定义构造型': { zh: '尚无自定义构造型', en: 'No custom stereotype yet' },
  '新建构造型': { zh: '新建构造型', en: 'New stereotype' },
  '添加标签定义': { zh: '添加标签定义', en: 'Add tag definition' },
  '删除图类型': { zh: '删除图类型', en: 'Delete diagram type' },
  '删除构造型': { zh: '删除构造型', en: 'Delete stereotype' },
  '英文名称': { zh: '英文名称', en: 'English label' },
  '布局基底图': { zh: '布局基底图', en: 'Base diagram' },
  '图框标题模板': { zh: '图框标题模板', en: 'Frame title template' },
  '如 {图种} · {图名}': { zh: '如 {图种} · {图名}', en: 'e.g. {kind} · {name}' },
  '允许的元素类型': { zh: '允许的元素类型', en: 'Allowed element types' },
  '允许的关系类型': { zh: '允许的关系类型', en: 'Allowed relationship types' },
  '{count} 标签': { zh: '{count} 标签', en: '{count} tags' },
  '载入预置扩展图 ({count})': { zh: '载入预置扩展图 ({count})', en: 'Load preset diagrams ({count})' },
  '已载入预置扩展图': { zh: '已载入预置扩展图', en: 'Preset diagrams loaded' },
  '预置扩展图库': { zh: '预置扩展图库', en: 'Preset diagram library' },
  '预置扩展图库（{count}）': { zh: '预置扩展图库（{count}）', en: 'Preset diagram library ({count})' },
  '预置': { zh: '预置', en: 'Preset' },
  '自定义图 {count}': { zh: '自定义图 {count}', en: 'Custom diagram {count}' },
  '自定义构造型 {count}': { zh: '自定义构造型 {count}', en: 'Custom stereotype {count}' },
  '标签 {count}': { zh: '标签 {count}', en: 'Tag {count}' },
  '元类（{count}）': { zh: '元类（{count}）', en: 'Metaclasses ({count})' },
  '尚无自建元类': { zh: '尚无自建元类', en: 'No custom metaclass yet' },
  '新建元类': { zh: '新建元类', en: 'New metaclass' },
  '属性（{count}）': { zh: '属性（{count}）', en: 'Attributes ({count})' },
  '尚无属性': { zh: '尚无属性', en: 'No attribute yet' },
  '添加属性': { zh: '添加属性', en: 'Add attribute' },
  '删除属性': { zh: '删除属性', en: 'Delete attribute' },
  '属性 {count}': { zh: '属性 {count}', en: 'Attribute {count}' },
  '未指定类型': { zh: '未指定类型', en: 'Unspecified type' },
  '自定义元类 {count}': { zh: '自定义元类 {count}', en: 'Custom metaclass {count}' },
  '当前图的宿主不是命名空间，无法在此新建元素': {
    zh: '当前图的宿主不是命名空间，无法在此新建元素',
    en: 'This diagram is not owned by a namespace; cannot create elements here',
  },
  '已存在相同的泛化关系，未重复创建': {
    zh: '已存在相同的泛化关系，未重复创建',
    en: 'The same generalization already exists; not duplicated',
  },
  '自定义图以规范图为底，限定可出现的元素与关系；定义随模型保存与交换。': {
    zh: '自定义图以规范图为底，限定可出现的元素与关系；定义随模型保存与交换。',
    en: 'A custom diagram builds on a standard one and restricts which elements and relationships may appear; the definition is saved and exchanged with the model.',
  },
  '在剖面下定义构造型与标签，元素应用构造型后按标签类型填写值。': {
    zh: '在剖面下定义构造型与标签，元素应用构造型后按标签类型填写值。',
    en: 'Define stereotypes and tags under a profile; elements that apply a stereotype then carry values typed by the tag definition.',
  },
  '自定义图类型以「图类型」元素保存，构造型与标签定义分别是「构造型」「标签定义」元素。': {
    zh: '自定义图类型以「图类型」元素保存，构造型与标签定义分别是「构造型」「标签定义」元素。',
    en: 'A custom diagram type is stored as a "diagram type" element; stereotypes and tag definitions are "stereotype" and "tag definition" elements.',
  },
  '剖面标签': { zh: '剖面标签', en: 'Profile tags' },
  '有必填标签尚未填写。': { zh: '有必填标签尚未填写。', en: 'Some required tags are still empty.' },
  '标签「{key}」需要数值': { zh: '标签「{key}」需要数值', en: 'Tag "{key}" expects a number' },
  '字段来自构造型下的标签定义；值失焦即保存，整张表一步撤销。': {
    zh: '字段来自构造型下的标签定义；值失焦即保存，整张表一步撤销。',
    en: 'Fields come from the tag definitions of the applied stereotypes; values save on blur, the whole table undoes in one step.',
  },
}

/** 语言包缺失时回退到中文原文，保证界面永远可读。 */
function fallback(label: string): string {
  return label
}

/**
 * 按当前语言渲染词条，并替换 {占位符}。
 *
 * <p>{@code t} 是模块级稳定函数：它在调用时读取当前语言，而不是在渲染时捕获。
 * 因此它可以安全地出现在事件回调、useMemo 与 useCallback 里而无需列入依赖数组，
 * 切语言后回调立即使用新语言。</p>
 */
export function t(label: string, vars?: Record<string, unknown>): string {
  const entry = DICTIONARY[label]
  const template = entry ? entry[currentLocale] : fallback(label)
  if (!vars) {
    return template
  }
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  )
}

/**
 * 元模型目录的双语标签挑选：服务端同时下发 label（中文）与 labelEn（英文），
 * 英文缺失时回退到中文。同样是稳定函数，读取调用时的当前语言。
 */
export function pick(zh: string | undefined, en: string | undefined): string {
  if (currentLocale === 'en' && en) {
    return en
  }
  return zh ?? en ?? ''
}

/** 界面统一的翻译入口：返回当前语言的词条文本。 */
export function useI18n(): {
  locale: Locale
  t: (label: string, vars?: Record<string, unknown>) => string
  pick: (zh: string | undefined, en: string | undefined) => string
  setLocale: (locale: Locale) => void
} {
  const locale = useLocale()
  return { locale, t, pick, setLocale }
}
