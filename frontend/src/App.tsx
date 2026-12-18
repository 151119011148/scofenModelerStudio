import { lazy, Suspense, createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
const ExchangePanel = lazy(() => import('./ExchangePanel'))

import type { CSSProperties, DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode, UIEvent as ReactUIEvent } from 'react'
import {
  clearSession,
  createProject,
  type SampleProject,
  deleteProject,
  exportNative,
  exportSidecar,
  exportXmi,
  getContainment,
  getCustomization,
  getDiagrams,
  getExtensionPackages,
  getHealth,
  getModel,
  getProjectId,
  getProperties,
  getRelationships,
  getStyleCatalog,
  getValidation,
  getWorkspaces,
  importXmi,
  loadSession,
  logout,
  patchSocketUrl,
  postCommand,
  projectApi,
  engineeringApi,
  ApiError,
  getCommandSession,
  redo,
  setProjectId,
  setUnauthorizedHandler,
  undo,
} from './api'
import type {
  ContainmentSpec,
  CommandRequest,
  CustomizationCatalog,
  CustomDiagramType,
  Diagram,
  DiagramSpec,
  ElementTypeInfo,
  ExtensionPackageInfo,
  Health,
  ModelElement,
  ModelSnapshot,
  Patch,
  PropertyCatalogInfo,
  PropertySpec,
  PropertyView,
  Relationship,
  RelationshipTypeInfo,
  RequirementCoverage,
  Session,
  StyleCatalog,
  StyleMap,
  ValidationIssue,
  ValidationReport,
  WorkspaceDirectoryInfo,
  WorkspaceProject,
} from './types'
import { arrowGeometry, controlSizeOf, isBackdropShape, isLaneMembershipRelation, isPartitionType, layoutLabel, layoutRelationshipLabel, moveRouteSegment, nearestRouteAnchor, nearestRouteSegment, readLayoutRoute, readRoute, relationshipCaption, relationshipStyle, routeEndAnchor, routeMidpoint, shapeOf, simplifyRoute, type RouteAnchor, type RoutePoint, type RouteRect } from './notation'
import { previewDiagramRoutes, routeClearsObstacles, routeDiagramEdges, type DiagramEdge, type RoutingNode, type RoutingReference } from './edgeRouting'
import { useDiagramRoutes } from './useDiagramRoutes'
import { portContract } from './modelSemantics'
import { captureModelClipboard, clipboardSymbols, planModelPaste, type ModelClipboard } from './modelClipboard'
import { alignDrag, routeIntersectsRect, spreadDiagram, type AlignmentGuide } from './diagramSpacing'
import { bddCompartmentOf, blockMemberRows, blockMemberSize, fieldStackLayout, fieldStacks, isBddFieldOwner, movableFieldSelection } from './fieldStacks'
// 图形符号：外观字典（配色 / 几何常量）与参数化记法生成器。
import { CANVAS_GRADIENTS, METRICS } from './shapeStyle'
import { renderDiagramNode } from './DiagramNode'
import { DiagramSimulation } from './DiagramSimulation'
import { ParametricSimulation } from './ParametricSimulation'
import { exportReqIf } from './reqif'
import { RESIZE_HANDLES, resizeShape, type ResizeHandle } from './shapeResize'
import { SwimlaneGrid } from './SwimlaneGrid'
import { SWIMLANE_LAYOUTS, swimlaneLayoutOf, type SwimlaneLayout } from './swimlanes'
import {
  layoutSequence, messageSortStyle, nextMessageOrder, reorderMessages, reorderMessagesTo,
  SEQ_MESSAGE_TOOLS, seqMessageToolOf, SEQ_ROW_PITCH, SEQ_SELF_BUMP, SEQ_SELF_HEIGHT,
} from './sequenceLayout'
import type { SeqActivation, SeqFragment, SeqMessage, SeqMessageToolDef } from './sequenceLayout'
import { autoLayout, hasLayoutOverlap, isLayoutImmutable, placePartialLayout, layoutSelectedSwimlanes, type LayoutInput } from './layout'
import { layoutHierarchy } from './hierarchyLayout'
import { layoutUseCases } from './useCaseLayout'
import type { LayoutDirection, LayoutNameOrder } from './layout'
import type { LayoutChoice as StandardLayoutChoice } from './layout'
import { DiagramIcon, FAMILIES, RelationIcon, TypeIcon, familyOfType } from './icons'
import { svgUrl } from './iconAssets'
import { SampleProjects } from './SampleProjects'
import { pick, setLocale, t, useLocale } from './i18n'
import LocaleSwitch from './LocaleSwitch'
import ThemeSwitch from './ThemeSwitch'
import LoginView from './LoginView'
import AdminPanel from './AdminPanel'
import { buildModelReportHtml } from './report'
import TableView from './TableView'
import { TABLE_VIEWS, tableViewIcon, tableViewLabel } from './TableView'
import type { TableViewId } from './TableView'
import { ProjectPanel, type ProjectSection } from './ProjectPanel'
import { EMPTY_STYLES, stylePreview, type ResolvedStyles } from './projectStyles'
import { DEFAULT_AUTHORING, type AuthoringCatalog, type AuthoringOptions } from './authoring'
import { CollectionsNav } from './CollectionsNav'
import { saveCommandDraft } from './commandDrafts'
import type { QueryCatalog, QueryResult } from './engineering'
import { RequirementImportPanel } from './RequirementImportPanel'
import { LibraryTraceOverlay, layoutLibraryTraceTargets } from './LibraryTraceOverlay'
import { readObjectLink, replaceProjectUrl, requestId } from './projectWorkflow'
import type { LibraryElementTrace, ObjectLink, ObjectTarget, ProjectOverview } from './projectWorkflow'
import './projectWorkflow.css'
import TaggedValuesEditor from './TaggedValuesEditor'
import TypedTagsEditor from './TypedTagsEditor'
import CustomizationPanel from './CustomizationPanel'
import { StylePanel } from './StylePanel'
import { ToolbarDropdown } from './ToolbarDropdown'
import './diagramToolbar.css'
import { applyPatchChanges } from './modelPatch'
import { isExtensionId } from './extensionIds'
import { isDiagramType, isTagDefinition, legacyPresetTreeIds } from './customTypes'
import { AssociationEndLabels, associationEnds } from './AssociationEndLabels'
import { associationLabelKey, layoutDiagramRelationLabels } from './diagramRelationLabels'
import { GanttView, isScheduleDiagram } from './GanttView'
import { palettePatch, scheduleRows } from './ganttSchedule'
import { DiagramNotationInstance } from './DiagramNotationInstance'
import { DiagramBrowser } from './DiagramBrowser'
import { fitDiagramText, layoutDiagramText, layoutOuterNodeCaption } from './diagramText'
import { contentOutsideFrame, fixedFrameOf, frameBoundsPatch, includeFrame, type FrameBox } from './diagramFrame'
import { EdgeTextLeader, SvgTextLines } from './SvgTextLines'
import {
  compactBddFields, detachedDiagramPorts, diagramEdgePath, diagramEdgesFor, diagramNotationInstances, diagramPositions, diagramRelationshipMembership, isNotationInstance,
  diagramRouteRect, diagramRoutingNodes, interfaceNamePlacementsOf, ownershipLinksFor, type CanvasPosition, type InterfaceNamePlacement,
} from './diagramGeometry'
import {
  moveDocTab, openDocTab, readWorkspaceTabs, saveWorkspaceTabs, tabKey, togglePin, validTabs,
  type DiagramJump, type DocTab,
} from './workspaceTabs'
import {
  colorOr, dashArray, frameEnabledOf, frameStyleOf, LINE_ROUTING_OPTIONS,
  nodeNotationStyle, numberValue, relationStyleOf, shapeOptions, shapeVariantOf,
} from './diagramStyle'

const EMPTY_MODEL: ModelSnapshot = {
  revision: 0,
  elements: [],
  relationships: [],
  diagrams: [],
  notations: [],
}

const TABLE_VIEW_IDS = new Set<string>(TABLE_VIEWS.map(({ id }) => id))

const FALLBACK_CANVAS = { maxX: 10000, maxY: 10000, width: 640, height: 420 }
const FALLBACK_NODE = { width: 168, height: 84 }
const ROOT_KEY = '__root__'
const CANVAS_PAPER = 'var(--canvas-paper)'
const EXPORT_PAPER = '#ffffff'

/** SysML 图框首页标签的图种色：九种图各取一个可辨识色相，边框统一中性色，避免满屏彩虹。 */
const FRAME_KIND_COLORS: Record<string, string> = {
  pkg: '#6b46c1', req: '#2b6cb0', bdd: '#2c7a7b', ibd: '#2f855a', par: '#805ad5',
  act: '#b7791f', seq: '#3182ce', stm: '#c05621', uc: '#b23c3c',
}
/**
 * 可以作为图宿主（ownerId）的类型：包、模型、剖面与各类可拥有图的分类器。
 *
 * <p>构造型、元类、属性、标签定义这类叶子/成员元素不能拥有图——否则「选中构造型
 * 新建图」会把图挂到构造型下，随后在图上创建的元素也跟着挂过去，看起来就像
 * 自定义元模型被重复建到了新建图里。</p>
 */
const NAMESPACE_HOST_CODES = new Set([
  'PACKAGE', 'MODEL', 'MODEL_LIBRARY', 'PROFILE', 'CLASS', 'BLOCK', 'INTERFACE',
  'COMPONENT', 'CONSTRAINT_BLOCK', 'COLLABORATION', 'NODE', 'DEVICE',
  'EXECUTION_ENVIRONMENT', 'INTERACTION', 'ACTIVITY', 'STATE_MACHINE',
  'PROTOCOL_STATE_MACHINE', 'USE_CASE', 'REQUIREMENT', 'TEST_CASE', 'ACTOR',
])
const DEPENDENCY_METACLASSES = new Set([
  'DEPENDENCY', 'ABSTRACTION', 'REALIZATION', 'INTERFACE_REALIZATION', 'SUBSTITUTION', 'USAGE', 'MANIFESTATION',
])
/** 名称的模糊归一化：忽略大小写、空白与常见分隔符，便于「订单 查询」命中「订单查询…」。 */
function normalizeName(text: string): string {
  return text.toLowerCase().replace(/[\s·\-_/\\()[\]（）【】「」:：,，.。]+/g, '')
}
/** 名称模糊匹配：归一化后按包含关系命中（搜索框只按名称检索）。 */
function nameMatches(name: string, needle: string): boolean {
  if (!needle) {
    return false
  }
  return normalizeName(name).includes(normalizeName(needle))
}
/** SysML 图框几何：内容四周外扩边距、首页标签高度与切角，渲染与「适应窗口 / 平移夹紧」共用同一套数。 */
const FRAME_MARGIN = 28
const FRAME_HEADER_H = 40
const FRAME_NOTCH = 16
/**
 * 没有打开任何图时，画布把整个模型铺开成一张总览。一个元素约 6 个 SVG 节点，
 * 5159 个（含标准库）就是 2.8 万节点，左侧任意一次折叠/选中都要为它重排一轮布局
 * （实测单次交互 440ms，去掉这块画布后 30ms）。超过上限只留提示不再铺开；
 * 上限取 1200 是为了让他手工建的参照案例（482 元素 + 标准库）总览照旧显示。
 */
const CANVAS_OVERVIEW_MAX = 1200
/** 模型树首次进入时的自动展开上限：不超过这个元素数就照旧一次铺满，超过只铺到「章 / 包」一级。 */
const TREE_FULL_EXPAND_MAX = 800
/** 画布缩放边界：下限要低到能把整张自动排布后的图收进视口，上限只为对位。 */
/** 属性面板排序：规范目录顺序 / 按属性 key 升序 / 降序。 */
type PropertySort = 'CATALOG' | 'KEY_ASC' | 'KEY_DESC'

/** 属性编辑弹框的交互方式：由元属性声明的值类型决定。 */
type PropEditorMode = 'text' | 'textarea' | 'boolean' | 'enum' | 'reference' | 'list' | 'json'

/** 自动排布的范围：当前打开的图，或项目里所有可排的图。 */
type LayoutScope = 'diagram' | 'selection' | 'all'

const ZOOM_MIN = 0.12
const ZOOM_MAX = 2.5
/** 平移时始终留在视口里的画布余量，防止一路推出去后满屏空白找不到图。 */
/** 适应窗口时内容四周留出的模型单位空白，免得节点贴着视口边缘。 */
const FIT_PADDING = 20
const PAN_EDGE_PADDING = 36
type LayoutChoice = StandardLayoutChoice | 'spaced'
type SwimlaneChange = { layout: SwimlaneLayout; axis?: { id: string; value: 'row' | 'column' } }
/**
 * 一条 SET_NOTATIONS 携带的记法条数上限。服务端封顶 5000（再多整条命令被拒），
 * 留点余量按图切批：宁可多一次撤销步，也不要大项目一次排布直接失败。
 */
const LAYOUT_BATCH_MAX = 4000

/**
 * 模型树虚拟化：行数超过阈值才启用窗口渲染。行高在虚拟模式下由 CSS 强制统一，
 * 上下用占位 div 撑出总高度，滚动只渲染视口附近几十行——几千行的树折叠 / 定位
 * 不再整树挂载。阈值以下保持原样，小树的 scrollIntoView 等行为完全不变。
 */
const TREE_VIRTUAL_THRESHOLD = 400
const TREE_ROW_H = 28
/** 全局搜索：输入防抖与结果上限，避免大项目每敲一个字全量打分渲染上百行。 */
const SEARCH_DEBOUNCE_MS = 120
const SEARCH_MAX_RESULTS = 50

/** 全局搜索的一条命中：元素 / 图 / 关系，sub 是类型或端点摘要。 */
interface SearchResult {
  kind: 'element' | 'diagram' | 'relation'
  id: string
  name: string
  sub: string
  score: number
}

/** 两栏拖拽宽度的边界：太窄放不下属性表，太宽会把画布挤没。 */
const DOCK_LEFT_MIN = 200
const DOCK_LEFT_MAX = 460
const DOCK_TOOL_MIN = 140
const DOCK_TOOL_MAX = 360
/** 工具箱收起时的图标条宽度（与 `.workspace.toolbox-collapsed` 保持一致）。 */
const DOCK_TOOL_COLLAPSED = 46

/**
 * 属性面板上下拖拽的高度边界：低于这个高度连「属性 / 标签」页签都放不下，
 * 高于上限则模型树只剩一两行、失去导航意义。
 */
const PROPS_MIN = 180
const PROPS_FALLBACK = 320

/**
 * 扩展域保留 id 前缀（与服务端 {@code ExtensionLibrary.ownsId} 同一套约定）。
 *
 * <p>项目树的数据源是快照，而扩展内容的数据源是元模型目录；两者版本不一致时
 * （旧快照里残留了已被删除的构造型），只按「目录里有没有这个 id」过滤会把残留
 * 当成项目元素、又因为它的父包被隔离而变成孤儿挂到根上。前缀判据是兜底：
 * 用户元素的 id 形如 {@code e-xxx}，不会误伤。</p>
 *
 * <p>前缀表与判定函数在 {@code ./extensionIds}，与服务端常量一一对应。</p>
 */

/**
 * 模型树的折叠三角：飞书文档那种蓝色实心三角，展开时顺时针转 90°。
 *
 * <p>不用 ▸/▾ 文本字符：不同字体下大小与基线都不一致，行高会跟着抖；
 * 纯 CSS 三角则与文字基线无关，还能做过渡动画。</p>
 */
function TreeTwisty({
  open,
  leaf,
  label,
  onToggle,
}: {
  open: boolean
  leaf?: boolean
  label: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className={`twisty${leaf ? ' leaf' : ''}${!leaf && open ? ' open' : ''}`}
      aria-label={label}
      aria-expanded={leaf ? undefined : open}
      tabIndex={-1}
      onClick={(event) => {
        event.stopPropagation()
        if (!leaf) {
          onToggle()
        }
      }}
    >
      <span className="tri" aria-hidden="true" />
    </button>
  )
}

/**
 * 模型树的共享只读数据。
 *
 * <p>身份只在模型快照 / 目录变化时才更换：行组件靠它取名称与类型，
 * 折叠、选中这类交互不换它的身份，memo 才有机会把无关行全部拦住。</p>
 */
interface TreeData {
  elementById: Map<string, ModelElement>
  diagramById: Map<string, Diagram>
  relationById: Map<string, Relationship>
  extensionElementById: Map<string, ModelElement>
  codeOf: (type: string) => string
  typeLabel: (type: string) => string
  diagramLabel: (kind: string) => string
  relationLabel: (code: string) => string
  rootId: string | null
  extensionRootIds: Set<string>
  canEdit: boolean
}

/** 模型树行的动作：对象身份固定，内部转调当次渲染的最新实现。 */
interface TreeActions {
  toggleExpanded: (id: string) => void
  toggleRelationGroup: (id: string) => void
  selectElement: (id: string) => void
  selectExtensionElement: (id: string) => void
  selectRelation: (id: string) => void
  activateDiagram: (id: string) => void
  /** 双击「图类型」节点：用该类型建一张图并打开（已有同类型的图则直接打开）。 */
  openDiagramOfType: (id: string) => void
  addElementToDiagram: (diagramId: string, elementId: string) => void
  setDropTarget: (id: string | null) => void
  openMenu: (event: ReactMouseEvent, target: MenuTarget) => void
}

const TreeDataContext = createContext<TreeData | null>(null)
const TreeActionsContext = createContext<TreeActions | null>(null)

/** {@link TreeRow} 的 props：全部是可浅比较的原语，显示文案交给行组件自己现取。 */
interface TreeRowProps {
  kind: 'element' | 'diagram' | 'extensionGroup' | 'extensionElement' | 'relationGroup' | 'relation'
  id: string
  depth: number
  childCount: number
  isOpen: boolean
  isSelected: boolean
  isDropTarget: boolean
  /** 关系行专属：挂载点元素 id、方向与对端元素 id。 */
  ownerId?: string
  direction?: 'in' | 'out' | 'both'
  peerId?: string
}

/**
 * 模型树的一行。
 *
 * <p>整棵树是一个扁平数组（见 {@code visibleRows}），行与行之间不再是嵌套 DOM，
 * 所以缩进继续用 paddingLeft 表达。行组件必须只依赖自己的 props：
 * 一次折叠只让变化的那几行重渲染，其余几千行直接跳过。</p>
 */
const TreeRow = memo(function TreeRow(props: TreeRowProps) {
  const { kind, id, depth, childCount, isOpen, isSelected, isDropTarget } = props
  const data = useContext(TreeDataContext)!
  const actions = useContext(TreeActionsContext)!
  const indent: CSSProperties = { paddingLeft: 6 + depth * 15 }
  const hasChildren = childCount > 0

  if (kind === 'extensionGroup') {
    return (
      <div
        className="tree-row virtual-group extension-group"
        data-tree-kind="extension-group"
        style={indent}
        role="button"
        tabIndex={0}
        title={t('UML / SysML 扩展包与项目模型隔离，由系统内嵌提供，仅用于浏览与引用定位')}
        onClick={() => actions.toggleExpanded(EXTENSION_GROUP_ID)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            actions.toggleExpanded(EXTENSION_GROUP_ID)
          }
        }}
      >
        <TreeTwisty
          open={isOpen}
          label={isOpen ? t('折叠') : t('展开')}
          onToggle={() => actions.toggleExpanded(EXTENSION_GROUP_ID)}
        />
        <TypeIcon code="PROFILE" size={16} title={t('扩展包')} />
        <span className="tree-label">{t('扩展包')}</span>
        <span className="virtual-tag" title={t('系统内容，不计入项目元素数，也不参与项目命令')}>{t('系统 · 隔离')}</span>
        <span className="child-count">{childCount}</span>
      </div>
    )
  }

  if (kind === 'extensionElement') {
    const element = data.extensionElementById.get(id)
    if (!element) {
      return null
    }
    // 扩展包元素是只读定义，但可以作为「引用」拖入图：扩展图里把元类摆上画布、
    // 再让构造型画泛化指过去，是 Profile 建模的常规用法。元素已在项目快照里物化，
    // ADD_TO_DIAGRAM 只建记法，不会复制或改写扩展内容。
    const draggable = data.canEdit
    return (
      <div
        className="tree-row virtual-group extension-element"
        data-tree-kind="extension-element"
        data-element-id={element.id}
        style={indent}
        role="button"
        tabIndex={0}
        draggable={draggable}
        title={t('{name} · 扩展包只读定义（与项目模型隔离）· 可拖入图引用', { name: element.name })}
        onClick={() => {
          actions.selectExtensionElement(element.id)
          if (hasChildren) {
            actions.toggleExpanded(element.id)
          }
        }}
        onDragStart={(event) => {
          if (!draggable) {
            event.preventDefault()
            return
          }
          event.dataTransfer.setData('text/scofen-element', element.id)
          event.dataTransfer.effectAllowed = 'link'
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            actions.selectExtensionElement(element.id)
          }
        }}
      >
        <TreeTwisty
          open={isOpen}
          leaf={!hasChildren}
          label={isOpen ? t('折叠') : t('展开')}
          onToggle={() => actions.toggleExpanded(element.id)}
        />
        <TypeIcon code={data.codeOf(element.type)} size={16} title={data.typeLabel(element.type)} />
        <span className="tree-label">{element.name}</span>
        <span className="tree-type">{data.typeLabel(element.type)}</span>
      </div>
    )
  }

  if (kind === 'relationGroup') {
    const groupId = relationGroupId(props.ownerId ?? '')
    return (
      <div
        className="tree-row virtual-group relation-group"
        data-tree-kind="relation-group"
        data-owner-id={props.ownerId}
        style={indent}
        role="button"
        tabIndex={0}
        title={t('单向关系只挂到源端一方，双向关系同时挂到两端元素')}
        onClick={() => actions.toggleRelationGroup(groupId)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            actions.toggleRelationGroup(groupId)
          }
        }}
      >
        <TreeTwisty open={isOpen} label={isOpen ? t('折叠') : t('展开')} onToggle={() => actions.toggleRelationGroup(groupId)} />
        <RelationIcon code="trace" size={15} />
        <span className="tree-label">{t('关系')}</span>
        <span className="child-count">{childCount}</span>
      </div>
    )
  }

  if (kind === 'relation') {
    const relation = data.relationById.get(id)
    if (!relation) {
      return null
    }
    const source = data.elementById.get(relation.sourceId)
    const target = data.elementById.get(relation.targetId)
    const peer = data.elementById.get(props.peerId ?? '') ?? data.extensionElementById.get(props.peerId ?? '')
    const arrow = props.direction === 'both' ? '⇄' : props.direction === 'in' ? '←' : '→'
    return (
      <div
        className={`tree-row relation virtual-group${isSelected ? ' selected' : ''}`}
        data-tree-kind="relation"
        data-relation-id={relation.id}
        data-owner-id={props.ownerId}
        data-direction={props.direction}
        style={indent}
        role="button"
        tabIndex={0}
        title={t('{relation}：{source} → {target}｜点击查看 / 编辑关系属性', {
          relation: data.relationLabel(relation.type),
          source: source?.name ?? relation.sourceId,
          target: target?.name ?? relation.targetId,
        })}
        onClick={() => actions.selectRelation(relation.id)}
        onContextMenu={(event) => actions.openMenu(event, { kind: 'relation', id: relation.id })}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            actions.selectRelation(relation.id)
          }
        }}
      >
        <TreeTwisty open={false} leaf label={t('关系')} onToggle={() => undefined} />
        <RelationIcon code={relation.type} size={15} />
        <span className="tree-label">{relation.name?.trim() || data.relationLabel(relation.type)}</span>
        <span className="tree-type" title={t('关系另一端')}>
          <span className="rel-direction" title={t('单向关系只挂到源端一方，双向关系同时挂到两端元素')}>{arrow}</span>
          <span className="peer-name">{peer?.name ?? props.peerId}</span>
        </span>
      </div>
    )
  }

  if (kind === 'diagram') {
    const diagram = data.diagramById.get(id)
    if (!diagram) {
      return null
    }
    return (
      <div
        className={`tree-row diagram${isSelected ? ' selected' : ''}${isDropTarget ? ' drop-target' : ''}`}
        data-tree-id={diagram.id}
        style={indent}
        title={t('图 · 点击切换 · 可接收拖入的元素')}
        onClick={() => actions.activateDiagram(diagram.id)}
        onContextMenu={(event) => actions.openMenu(event, { kind: 'diagram', id: diagram.id })}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            actions.activateDiagram(diagram.id)
          }
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('text/scofen-element')) {
            return
          }
          event.preventDefault()
          event.dataTransfer.dropEffect = 'link'
          if (isDropTarget !== true) {
            actions.setDropTarget(diagram.id)
          }
        }}
        onDragLeave={() => {
          if (isDropTarget) {
            actions.setDropTarget(null)
          }
        }}
        onDrop={(event) => {
          event.preventDefault()
          actions.setDropTarget(null)
          const droppedId = event.dataTransfer.getData('text/scofen-element')
          if (droppedId) {
            void actions.addElementToDiagram(diagram.id, droppedId)
          }
        }}
      >
        <span className="twisty leaf" aria-hidden="true"><span className="tri" /></span>
        <DiagramIcon code={diagram.kind} size={16}
          title={data.diagramLabel(diagram.customTypeId ?? diagram.kind)} />
        <span className="tree-label" title={diagram.name}>{diagram.name}</span>
        <span className="child-count">{diagram.elementIds.length}</span>
      </div>
    )
  }

  const element = data.elementById.get(id)
  if (!element) {
    return null
  }
  const isRoot = id === data.rootId
  const draggable = data.canEdit && !isRoot
  const info = data.typeLabel(element.type)
  /**
   * 图类型（扩展图库的 16 个模板、用户自建的图种类）是**定义**不是图，光选中它看不到任何东西。
   * 双击直接落成一张该类型的图并打开——这是「扩展图库里的图点不开」的根因补丁。
   */
  const diagramTypeDefinition = isDiagramType(element)
  return (
    <div
      className={`tree-row element${isSelected ? ' selected' : ''}${isRoot ? ' root-node' : ''}`}
      data-tree-id={element.id}
      style={indent}
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) {
          event.preventDefault()
          return
        }
        event.dataTransfer.setData('text/scofen-element', element.id)
        event.dataTransfer.effectAllowed = 'link'
      }}
      title={diagramTypeDefinition
        ? t('{label} · 双击新建一张该类型的图', { label: info })
        : t('{label} · 可拖入画布或图节点', { label: info })}
      onClick={() => actions.selectElement(element.id)}
      onDoubleClick={() => {
        if (diagramTypeDefinition) {
          actions.openDiagramOfType(element.id)
        }
      }}
      onContextMenu={(event) => actions.openMenu(event, { kind: 'element', id: element.id })}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          actions.selectElement(element.id)
        }
      }}
    >
      <TreeTwisty
        open={isOpen}
        leaf={!hasChildren}
        label={isOpen ? t('折叠') : t('展开')}
        onToggle={() => actions.toggleExpanded(element.id)}
      />
      <TypeIcon code={isRoot ? 'Model' : data.codeOf(element.type)} size={16} title={info} />
      <span className="tree-label" title={element.name}>{element.name}</span>
      {isRoot ? (
        // 华望成品：根节点与子层 Package 同一套组件渲染，行末只留细小的类型名。
        // 文案保留供无障碍与脚本识别，视觉上不再用醒目的黄底徽章。
        <span className="root-tag" title={t('项目根节点，不可删除')}>{t('项目根')}</span>
      ) : data.extensionRootIds.has(element.id) ? (
        <span
          className="root-tag extension-tag"
          title={t('通用扩展包：SysML / UML 的元类与构造型随项目提供')}
        >
          {t('通用')}
        </span>
      ) : (
        <span className="tree-type">{info}</span>
      )}
    </div>
  )
})

type RevealKind = 'element' | 'diagram' | 'relation'
type ModelReference = { kind: RevealKind; id: string }
type ReferenceRemoval = { targetId: string; key: string; index: number; value: string }

type MenuTarget =
  | { kind: 'element'; id: string }
  | { kind: 'diagram'; id: string }
  /** 关系也是模型对象：树上高亮后在关系行显示持久选中态。 */
  | { kind: 'relation'; id: string }
  | { kind: 'root'; id: null }
  | { kind: 'tab'; id: string }
  | { kind: 'reference'; id: string; objectKind: RevealKind; removal?: ReferenceRemoval }

interface ContextMenuState {
  x: number
  y: number
  target: MenuTarget
  fromCanvas?: boolean
}

interface CreateDialogState {
  ownerId: string | null
  ownerName: string
}

interface DeleteDialogState {
  elementId?: string
  name: string
  count: number
  /** 批量删除的根 id 列表（多选时）；缺省按单元素删除。 */
  ids?: string[]
  relationshipIds?: string[]
}

type CanvasPick = { kind: 'element' | 'relation'; id: string }

const hasSelectionModifier = ({ ctrlKey, metaKey, shiftKey }: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>) =>
  ctrlKey || metaKey || shiftKey

const messagePick = (message: SeqMessage): CanvasPick => message.virtual
  ? { kind: 'element', id: message.relation.id.slice('virtual:'.length) }
  : { kind: 'relation', id: message.relation.id }

function sequenceMessageGeometry(message: SeqMessage) {
  const { fromX: startX, y: rowY, activation: bar } = message
  // 斜向新生命线表头的消息保留指定终点，其余消息停在激活条边缘。
  const endX = message.endY === undefined && bar ? (message.toX >= startX ? bar.x : bar.x + bar.width) : message.toX
  const endY = message.endY ?? rowY
  const selfY = rowY + SEQ_SELF_HEIGHT
  const path = message.self ? [
    { x: startX, y: rowY }, { x: startX + SEQ_SELF_BUMP, y: rowY },
    { x: startX + SEQ_SELF_BUMP, y: selfY }, { x: startX, y: selfY },
  ] : [{ x: startX, y: rowY }, { x: endX, y: endY }]
  return { startX, endX, rowY, endY, selfY, path }
}

interface DiagramDialogState {
  ownerId: string | null
  ownerName: string
  /** 规范图为 code（bdd…），自定义图为定义元素 id；以 allSpecs.code 统一索引。 */
  kind: string
  name: string
  editId: string | null
}

interface RelationshipDialogState {
  sourceId: string
  targetId: string
  type: string
}

interface DragState {
  elementId: string
  pointerId: number
  viewport: RoutePoint
  unitsPerPixel: number
  originX: number
  originY: number
  clientStart: RoutePoint
  x: number
  y: number
  moved: boolean
  alignment?: { bounds: RouteRect; references: RouteRect[] }
  guides?: AlignmentGuide[]
  /** 多选整体拖动：其余选中图形的起手坐标，随主图形同一增量平移，落库一条 SET_NOTATIONS。 */
  group?: { id: string; originX: number; originY: number }[]
}

interface ShapeResizeState {
  elementId: string
  pointerId: number
  handle: ResizeHandle
  start: RoutePoint
  origin: RouteRect
  rect: RouteRect
  rows: { id: string; rect: RouteRect }[]
}

function resizedNotations({ elementId, rect, rows }: ShapeResizeState): [string, RouteRect][] {
  return [[elementId, rect], ...rows.map(({ id, rect: row }): [string, RouteRect] =>
    [id, { x: rect.x, y: row.y, w: rect.w, h: row.h }])]
}

/** 空白处拖拽的框选矩形（模型坐标）。 */
interface MarqueeState {
  startX: number
  startY: number
  x: number
  y: number
}

type CanvasNodeRenderer = (position: CanvasPosition, selected: boolean, multiSelected: boolean,
  isLinkSource: boolean, dragging: boolean, interfaceNamePlacement: InterfaceNamePlacement) => ReactNode

const CanvasNode = memo(function CanvasNode({ position, selected, multiSelected, isLinkSource, dragging, interfaceNamePlacement, render }: {
  position: CanvasPosition
  selected: boolean
  multiSelected: boolean
  isLinkSource: boolean
  dragging: boolean
  interfaceNamePlacement: InterfaceNamePlacement
  render: CanvasNodeRenderer
}) {
  return render(position, selected, multiSelected, isLinkSource, dragging, interfaceNamePlacement)
})

interface PendingCanvasMove {
  id: number
  scope: string
  positions?: Map<string, RoutePoint & Partial<Pick<RouteRect, 'w' | 'h'>>>
  routes?: Map<string, RoutePoint[]>
}

interface CanvasEdgeGeometry {
  relation: Relationship
  route: RoutePoint[]
  labelPosition?: RoutePoint
  source: RoutingNode
  target: RoutingNode
  from: ModelElement
  to: ModelElement
  selected: boolean
  primary: boolean
}

type CanvasEdgeRenderer = (geometry: CanvasEdgeGeometry) => ReactNode
type CanvasEdgeProps = CanvasEdgeGeometry & { render: CanvasEdgeRenderer }

type EdgeBounds = RouteRect & Partial<Pick<CanvasPosition, 'style' | 'packageMembers'>>
const sameRect = (a?: EdgeBounds, b?: EdgeBounds): boolean => a === b
  || (a !== undefined && b !== undefined && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
    && a.style?.shapeVariant === b.style?.shapeVariant && a.style?.fontSize === b.style?.fontSize
    && a.packageMembers?.tabHeight === b.packageMembers?.tabHeight)

const CanvasEdge = memo(function CanvasEdge({ render, ...geometry }: CanvasEdgeProps) {
  return render(geometry)
}, (a, b) => a.render === b.render && a.relation === b.relation && a.route === b.route
  && a.labelPosition === b.labelPosition
  && a.from === b.from && a.to === b.to && a.selected === b.selected && a.primary === b.primary
  && sameRect(a.source.rect, b.source.rect) && sameRect(a.source.footprint, b.source.footprint)
  && sameRect(a.target.rect, b.target.rect) && sameRect(a.target.footprint, b.target.footprint))

type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'centerH' | 'centerV' | 'distH' | 'distV'

/** 连线走线拖拽：按住某一段沿垂直方向平移，orig 保留起手路由供增量计算。 */
interface EdgeDragState {
  relationId: string
  pointerId: number
  viewBox: string
  segment: number
  endpoint?: 'source' | 'target'
  straight?: boolean
  sourceAnchor?: RouteAnchor
  targetAnchor?: RouteAnchor
  startX: number
  startY: number
  orig: RoutePoint[]
  points: RoutePoint[]
  moved: boolean
  sourceRect: { x: number; y: number; w: number; h: number }
  targetRect: RouteRect
  sourceFootprint?: RouteRect
  targetFootprint?: RouteRect
}

/** 状态栏消息：存词条与变量，渲染时翻译，切换语言后历史消息同步重译。 */
interface MessageState {
  key: string
  vars?: Record<string, unknown>
}

/**
 * 导入对话框状态。
 *
 * <p>语义文件必选（.xmi），布局侧车可选（.di.json）。侧车缺省时服务端按元素的主图归属
 * 重排九图，语义完整但布局不保真。</p>
 */
interface ImportDialogState {
  semantic: string
  semanticName: string
  sidecar: string
  sidecarName: string
}

/** 顶部菜单栏里的一条命令；`separator` 渲染为分隔线。 */
interface MenuEntry {
  label: string
  run?: () => void
  disabled?: boolean
  /** 单选状态（当前图类型、属性档位、左栏视图）。 */
  checked?: boolean
  danger?: boolean
  hint?: string
}

interface MenuDef {
  label: string
  entries: (MenuEntry | 'separator')[]
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function ownerKey(id: string | null): string {
  return !id || id.trim() === '' ? ROOT_KEY : id
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 按图面边缘限制平移。大图可以滚到末端，小图保留少量顶部和底部操作空间。
 */
function clampPanTo(
  x: number,
  y: number,
  box: { left: number; top: number; right: number; bottom: number },
  viewWidth: number,
  viewHeight: number,
  zoom: number,
): { x: number; y: number } {
  const pad = PAN_EDGE_PADDING / zoom
  const centerX = (box.left + box.right - viewWidth) / 2
  const fitsX = box.right - box.left < viewWidth
  return {
    x: fitsX ? clamp(x, centerX - pad, centerX + pad)
      : clamp(x, box.left - pad, box.right + pad - viewWidth),
    y: clamp(y, box.top - pad, Math.max(box.top, box.bottom + pad - viewHeight)),
  }
}

/** 关系在「关系」虚拟节点下的一个挂载项：direction 决定它出现在哪一端。 */
type TreeRelationItem = {
  relation: Relationship
  /** out = 从本端发出；in = 指向本端（源端不在项目里时）；both = 双向，两端都挂。 */
  direction: 'out' | 'in' | 'both'
  /** 另一端的元素 id，用于在树行上显示对端名称。 */
  peerId: string
}

/** 虚拟分组 id 前缀：与真实元素 id（UUID / ext-*）不冲突。 */
const EXTENSION_GROUP_ID = ':extensions:'
const relationGroupId = (ownerId: string) => `:relations:${ownerId}`
/** 两端都不在项目树里的孤立关系，统一挂到这个顶层虚拟分组。 */
const ORPHAN_RELATION_OWNER = '__orphan_relations__'

type TreeNode =
  | { type: 'element'; ref: ModelElement }
  | { type: 'diagram'; ref: Diagram }
  /** 扩展包虚拟分组：与项目隔离的系统内容，内嵌在项目树里，可显示/隐藏。 */
  | { type: 'extensionGroup'; ref: { id: string } }
  /** 扩展包元素：数据来自元模型目录（只读），不来自项目快照。 */
  | { type: 'extensionElement'; ref: ModelElement }
  /** 「关系」虚拟节点：父 id 是关系端点的元素 id。 */
  | { type: 'relationGroup'; ref: { id: string }; ownerId: string }
  | { type: 'relation'; ref: Relationship; ownerId: string; direction: TreeRelationItem['direction']; peerId: string }

/**
 * 关系族名：组件工具箱「关系」分组内的小节标题。
 * 存中文原文，渲染时经 t() 翻译，因此可以跟随语言切换。
 */
const RELATION_FAMILY_LABELS: Record<string, string> = {
  requirement: '需求追溯',
  namespace: '命名空间',
  structure: '结构 / 流',
  constraint: '参数 / 约束',
  activity: '活动',
  interaction: '交互',
  state: '状态机',
  usecase: '用例',
}

/** 元模型目录接口不可用时的最小兜底，正常路径全部由服务端下发。 */
const FALLBACK_RELATIONS: RelationshipTypeInfo[] = [
  { code: 'trace', label: '追溯', labelEn: 'Trace', stereotype: 'trace', family: 'requirement', directed: true },
  { code: 'satisfy', label: '满足', labelEn: 'Satisfy', stereotype: 'satisfy', family: 'requirement', directed: true },
  { code: 'generalization', label: '泛化', labelEn: 'Generalization', stereotype: 'generalization', family: 'structure', directed: true },
  { code: 'association', label: '关联', labelEn: 'Association', stereotype: 'association', family: 'structure', directed: false },
]

/** 会话门卫：未登录只渲染登录页；任何接口返回 401 都会统一回到这里。 */
export default function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession())

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession()
      setSession(null)
    })
    return () => setUnauthorizedHandler(() => {})
  }, [])

  if (!session) {
    return <LoginView onSuccess={setSession} />
  }
  return (
    <StudioApp
      session={session}
      onLogout={() => {
        void logout().catch(() => {})
        clearSession()
        setSession(null)
      }}
    />
  )
}

function StudioApp({ session, onLogout }: { session: Session; onLogout: () => void }) {
  // 订阅语言变化：切换后整棵组件树重渲染，所有 t()/pick() 立刻使用新语言。
  // locale 同时进入依赖了翻译结果的 useMemo，保证缓存也跟着刷新。
  const locale = useLocale()
  // 权限：与服务端同一套权限码。界面按权限收敛入口，服务端另有门控兜底——
  // 两边都读令牌里的 perms 声明，不会出现「界面藏了但接口还能调」。
  const permissions = new Set(session.user.permissions ?? [])
  const canCreateProject = permissions.has('project.create')
  const canManageUsers = permissions.has('user.manage')
  const [projectHealth, setProjectHealth] = useState<{ project: string; value: Health } | null>(null)
  const health = projectHealth?.project === getProjectId() ? projectHealth.value : null
  const receiveHealth = useCallback((project: string, value: Health) => {
    setProjectHealth(current => getProjectId() !== project
      || (current?.project === project && current.value.revision > value.revision) ? current : { project, value })
  }, [])
  const [model, setModel] = useState<ModelSnapshot>(EMPTY_MODEL)
  const [specs, setSpecs] = useState<DiagramSpec[]>([])
  /** 用户定制目录：自定义图类型 + 属性字典；按项目实时解析。 */
  const [projectCustomization, setProjectCustomization] = useState<{ project: string; value: CustomizationCatalog } | null>(null)
  const [containment, setContainment] = useState<ContainmentSpec | null>(null)
  const [activeDiagramId, setActiveDiagramId] = useState('')
  /** 当前打开的需求表 / 通用表 / 通用矩阵视图；与 activeDiagramId 并存，切回图标签即恢复画布。 */
  const [activeViewId, setActiveViewId] = useState<TableViewId | ''>('')
  const [selectedId, setPrimaryElementId] = useState<string | null>(null)
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null)
  const [treeElementSelectionId, setTreeElementSelectionId] = useState<string | null>(null)
  const [selectedDiagramId, setPrimaryDiagramId] = useState<string | null>(null)
  // 关系是独立模型对象：选中连线后在属性窗口按关系类型的元类链编辑属性。
  const [selectedRelationId, setPrimaryRelationId] = useState<string | null>(null)
  const [canvasPicks, setCanvasPicks] = useState<CanvasPick[]>([])
  const canvasSelection = useRef(false)
  const setSelectedId = useCallback((id: string | null) => {
    setSelectedInstanceId(null)
    canvasSelection.current = false
    setCanvasPicks([])
    setPrimaryElementId(id)
  }, [])
  const setSelectedRelationId = useCallback((id: string | null) => {
    setSelectedInstanceId(null)
    canvasSelection.current = false
    setCanvasPicks([])
    setPrimaryRelationId(id)
  }, [])
  const setSelectedDiagramId = useCallback((id: string | null) => {
    if (id) {
      setSelectedInstanceId(null)
      canvasSelection.current = false
      setCanvasPicks([])
    }
    setPrimaryDiagramId(id)
  }, [])
  const [marquee, setMarquee] = useState<MarqueeState | null>(null)
  const [clipboard, setClipboard] = useState<ModelClipboard | null>(null)
  const pasteSequence = useRef(0)
  const lastPastedRoots = useRef(new Set<string>())
  // 方向键微调：先本地偏移实时预览，停顿 350ms 后一条 SET_NOTATIONS 落库（一次 bursts 一步撤销）。
  const [nudge, setNudge] = useState<{ dx: number; dy: number } | null>(null)
  const nudgeTimer = useRef<number | null>(null)
  // 状态栏消息只存「词条 + 变量」，渲染时才翻译：切换语言后历史消息会跟着重译。
  const [message, setMessage] = useState<MessageState>({ key: '正在连接服务端…' })
  const say = useCallback((key: string, vars?: Record<string, unknown>) => {
    setMessage({ key, vars })
  }, [])
  // 初始化请求失败后自动退避重试。此前一次失败会让页面永远停在「空模型 + 无候选」，
  // 用户只能靠手动刷新整个页面恢复，而且界面不会告诉他发生了什么。
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  /** 元模型目录与项目无关，成功加载一次即可，失败则要跟着重试。 */
  const catalogsReady = useRef(false)
  /**
   * 全局写队列：所有写操作（命令 / 撤销 / 重做）在这里串行执行。
   *
   * <p>为什么需要：命令带乐观锁 {@code baseRevision}，两条命令若用同一个版本号并发发出，
   * 后到的必然 409。服务端 {@code CommandExecutor.execute} 本身是 synchronized 串行的，
   * 所以冲突只发生在客户端——连续调整（改完字号马上改字色再改线型）就会各拿同一份
   * revisionRef 发出去。队列在「出队那一刻」才读 revisionRef.current，因此后一条命令用的
   * 必然是前一条落地后的最新版本号，不会 409，也不会出现「后写覆盖先写」的静默丢失。</p>
   *
   * <p>撤销 / 重做也必须进同一条队列：它们走的是另一个端点，若插在命令中间到达服务端，
   * 撤销的就不是用户以为的那一步。</p>
   */
  const commandQueueRef = useRef<Promise<unknown>>(Promise.resolve())

  /**
   * 忙计数：&gt;0 表示有写操作在飞行或排队中。
   *
   * <p>用计数而不是布尔：队列里排着两条命令时，第一条落地不能把 busy 提前清掉，
   * 否则第二条还在飞、界面却已经显示空闲。</p>
   */
  const busyCountRef = useRef(0)
  const [busy, setBusy] = useState(false)
  const beginBusy = useCallback(() => {
    busyCountRef.current += 1
    setBusy(true)
  }, [])
  const endBusy = useCallback(() => {
    busyCountRef.current = Math.max(0, busyCountRef.current - 1)
    if (busyCountRef.current === 0) {
      setBusy(false)
    }
  }, [])
  // 用户与角色管理抽屉：仅 user.manage 权限可见。
  const [adminOpen, setAdminOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  // 模型树拖放：元素拖到图节点上时高亮可接收的图。
  const [treeDropTarget, setTreeDropTarget] = useState<string | null>(null)
  const [paletteShapes, setPaletteShapes] = useState<Record<string, string>>({})
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const menubarPopupRef = useRef<HTMLDivElement>(null)
  const [createDialog, setCreateDialog] = useState<CreateDialogState | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState | null>(null)
  const [diagramDialog, setDiagramDialog] = useState<DiagramDialogState | null>(null)
  // 新建图卡片墙（华望 NewGraph）：分组标签 + 搜索；与下方 select 共用 diagramDialog.kind。
  const [newGraphGroup, setNewGraphGroup] = useState('all')
  const [newGraphQuery, setNewGraphQuery] = useState('')
  const [relationDialog, setRelationDialog] = useState<RelationshipDialogState | null>(null)
  // 自动排布：打开时记住范围，策略单独存（关窗重开不必再选一遍）。
  const [paletteSearch, setPaletteSearch] = useState('')
  const [simulateId, setSimulateId] = useState('')
  const [commonDocumentation, setCommonDocumentation] = useState('')
  const [relatedDialog, setRelatedDialog] = useState<{ id: string; type: string; direction: 'out' | 'in' | 'both'; depth: number; local: boolean } | null>(null)
  const [layoutDialog, setLayoutDialog] = useState<LayoutScope | null>(null)
  const [outputDialog, setOutputDialog] = useState(false)
  const [outputScope, setOutputScope] = useState('diagram')
  const [outputFormat, setOutputFormat] = useState('png')
  const [outputDpi, setOutputDpi] = useState(192)
  const [layoutStrategy, setLayoutStrategy] = useState<LayoutChoice>('auto')
  // 华望「类图布局」的方向与名称次序选项；auto/none 保持原有打分选向与重心排序。
  const [layoutDirection, setLayoutDirection] = useState<LayoutDirection>('auto')
  const [layoutNameOrder, setLayoutNameOrder] = useState<LayoutNameOrder>('none')
  const [createType, setCreateType] = useState('')
  /** 华望式「新建元素」弹窗的关键字过滤（中文名 / 英文名 / code）。 */
  const [createQuery, setCreateQuery] = useState('')
  const [createName, setCreateName] = useState('')
  const [createStereotype, setCreateStereotype] = useState('')
  const [joinDiagram, setJoinDiagram] = useState(true)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [shapeResize, setShapeResize] = useState<ShapeResizeState | null>(null)
  const [edgeDrag, setEdgeDrag] = useState<EdgeDragState | null>(null)
  const [pendingCanvasMoves, setPendingCanvasMoves] = useState<PendingCanvasMove[]>([])
  const canvasWrite = useRef<{ scope: string; result: Promise<boolean> } | null>(null)
  const pendingHistory = useRef(false)
  const [historyPending, setHistoryPending] = useState(false)
  const canvasMoveId = useRef(0)
  const gestureFrame = useRef(0)
  const latestPointer = useRef<{ x: number; y: number; shift: boolean } | null>(null)
  const gestureRoutes = useRef<RoutingReference | null>(null)
  useEffect(() => () => cancelAnimationFrame(gestureFrame.current), [])
  /**
   * 序列图消息拖动改序：按下消息线即进入候选拖动，移动超过 4px 才算拖，
   * 松手落到的时间槽下标由 seqLayout 换算。没拖动就还是「点选消息」。
   */
  const [seqDrag, setSeqDrag] = useState<{
    relationId: string
    startY: number
    fromIndex: number
    targetIndex: number
    moved: boolean
  } | null>(null)
  // 右侧垂直工具箱：组件内容只跟当前图相关（元素 + 关系 + 通用），参考 EA / StarUML。
  const [toolboxTab, setToolboxTab] = useState<'components' | 'styles' | 'custom'>('components')
  const [openToolGroups, setOpenToolGroups] = useState<Set<string>>(
    () => new Set(['elements', 'relations', 'generic', 'seqMessages']),
  )
  const [relationCatalog, setRelationCatalog] = useState<RelationshipTypeInfo[]>([])
  // 连线工具：选中关系组件后在画布上依次点击起点、终点创建关系。
  const [relationTool, setRelationTool] = useState<string | null>(null)
  const [relationSource, setRelationSource] = useState<string | null>(null)
  /** 图形右上角「+」浮层：child=华望式添加子元素；relation=以该图形为起点建关系（右键入口）。 */
  const [quickMenu, setQuickMenu] = useState<{
    left: number; top: number; bottom: number; targetId: string; mode: 'child' | 'relation'
  } | null>(null)
  const quickMenuRef = useRef<HTMLDivElement>(null)
  const quickMenuTrigger = useRef<HTMLButtonElement>(null)
  /** 连线创建防重入：一次点击到命令落地之间，快速双击会建出多条同源同目标的关系。 */
  const relationCreatingRef = useRef(false)
  /** 工具箱建元素防重入：快速双击会在第一条命令落地前再发一条，树里就多出重复元素。 */
  const elementCreatingRef = useRef(false)
  /**
   * 序列图的「消息种类」工具：relationTool 仍是 'message'（服务端只认这个关系类型），
   * 这里额外记住选的是同步 / 异步 / 信号 / 返回 / 创建 / 销毁 / 自消息，
   * 建关系时把种类写进 properties.messageSort，图面才有对应的线型与语义。
   */
  const [seqMessageTool, setSeqMessageTool] = useState<string | null>(null)
  // 退出连线或切到别的关系组件时，消息种类不能残留到下一次连线。
  useEffect(() => {
    if (relationTool !== 'message') {
      setSeqMessageTool(null)
    }
  }, [relationTool])
  const [propsTab, setPropsTab] = useState<'attrs' | 'tags' | 'relations' | 'whereused' | 'notation'>('attrs')
  // 属性窗口：UML 2.5.1 / SysML 1.6 元属性目录由服务端下发，三档只影响展示数量。
  const [propCatalog, setPropCatalog] = useState<PropertyCatalogInfo | null>(null)
  const [propView, setPropView] = useState<PropertyView>('STANDARD')
  const [collapsedPropGroups, setCollapsedPropGroups] = useState<Set<string>>(() => new Set())
  /** 属性栏工具栏：按属性 key 搜索、按 key 排序、搜索框展开状态。 */
  const [propQuery, setPropQuery] = useState('')
  const [propSort, setPropSort] = useState<PropertySort>('CATALOG')
  const [propSearchOpen, setPropSearchOpen] = useState(false)
  /** 当前选中的属性行：仿桌面建模器，选中行的标签列深蓝底白字。 */
  const [propActiveKey, setPropActiveKey] = useState<string | null>(null)
  /**
   * 属性编辑弹框：可编辑属性行尾的「⋯」打开，按属性类型分流编辑控件。
   * 记录打开时的对象 id，切换对象时弹框自动失效，避免改错对象。
   */
  const [propDialog, setPropDialog] = useState<{ targetId: string; key: string } | null>(null)
  /** 弹框内标量属性的草稿值。 */
  const [propDraft, setPropDraft] = useState('')
  // 引用选择器：当前打开的属性（key）与其在数组中的位置（-1 表示单值引用）。
  const [refPicker, setRefPicker] = useState<{ key: string; index: number } | null>(null)
  // 引用 / 构造型选择器的名称过滤：扩展包里有上百个元类，需要能按名字收敛。
  const [refSearch, setRefSearch] = useState('')
  // 列表型属性的待提交草稿：键为「属性 key」。
  const [listDraft, setListDraft] = useState<Record<string, string>>({})
  // 空间 / 项目导航：列表收进顶栏项目选择器，完整面板按需展开为左侧抽屉。
  const [workspace, setWorkspace] = useState<WorkspaceDirectoryInfo | null>(null)
  // 通用扩展包清单：SysML / UML 的元类与构造型由元模型层提供，与项目快照隔离。
  const [extensionPackages, setExtensionPackages] = useState<ExtensionPackageInfo[]>([])
  const [extensionElements, setExtensionElements] = useState<ModelElement[]>([])
  const [extensionCatalogReady, setExtensionCatalogReady] = useState(false)
  /** 扩展包显示开关：默认隐藏，避免上百个元类淹没用户模型。偏好存本地。 */
  const [showExtensions, setShowExtensions] = useState(() => {
    try {
      return window.localStorage.getItem('scofen.modeler.tree.extensions') === '1'
    } catch {
      return false
    }
  })
  const [openSpaces, setOpenSpaces] = useState<Set<string>>(() => new Set(['personal', 'team']))
  const [activeProjectId, setActiveProjectId] = useState(() => getProjectId())
  const customization = projectCustomization?.project === activeProjectId ? projectCustomization.value : null
  const [pendingObjectLink, setPendingObjectLink] = useState<ObjectLink | null>(() => {
    const link = readObjectLink()
    // 仅有 project 时恢复本项目的标签页，不弹出对象评审面板。
    return link?.target || link?.baseline ? link : null
  })
  const [exchangeOpen, setExchangeOpen] = useState(false)
  const [projectPanel, setProjectPanel] = useState<{ section: ProjectSection; link?: ObjectLink } | null>(null)
  const [requirementImportOpen, setRequirementImportOpen] = useState(false)
  const [projectOverview, setProjectOverview] = useState<{ project: string; value: ProjectOverview } | null>(null)
  const overview = projectOverview?.project === activeProjectId ? projectOverview.value : null
  const [sharedStyleState, setSharedStyleState] = useState<{ project: string; value: ResolvedStyles } | null>(null)
  const [sharedStyleError, setSharedStyleError] = useState('')
  const [authoringState, setAuthoringState] = useState<{ project: string; options: AuthoringOptions } | null>(null)
  const authoring = authoringState?.project === activeProjectId ? authoringState.options : DEFAULT_AUTHORING
  useEffect(() => {
    if (!activeProjectId || !overview?.grant.canView) return
    let active = true
    void engineeringApi(activeProjectId).get<AuthoringCatalog>('authoring').then(value => { if (active) setAuthoringState({ project: activeProjectId, options: value.options }) })
      .catch(reason => { if (active) setSharedStyleError(String(reason)) })
    return () => { active = false }
  }, [activeProjectId, overview])
  // Shared style rules depend on model objects and project records, independently of notation overrides.
  const projectStyles = sharedStyleState?.project === activeProjectId
    ? sharedStyleState.value : EMPTY_STYLES
  useEffect(() => {
    if (!activeProjectId || !overview?.grant.canView) return
    let active = true
    void engineeringApi(activeProjectId).get<ResolvedStyles>('styles/resolved').then(value => {
      if (active) { setSharedStyleState({ project: activeProjectId, value }); setSharedStyleError('') }
    }).catch(reason => { if (active) { setSharedStyleState(null); setSharedStyleError(String(reason)) } })
    return () => { active = false }
  }, [activeProjectId, model.elements, model.relationships, model.diagrams, overview])
  const [showLibraryTraces, setShowLibraryTraces] = useState(false)
  const [libraryTraces, setLibraryTraces] = useState<{ project: string; entries: LibraryElementTrace[] } | null>(null)
  const [libraryTraceError, setLibraryTraceError] = useState(false)
  useEffect(() => {
    if (!showLibraryTraces || !activeProjectId || !overview) return
    let active = true
    setLibraryTraceError(false)
    void projectApi(activeProjectId).libraryTraces().then(entries => {
      if (active) setLibraryTraces({ project: activeProjectId, entries })
    }, () => {
      if (active) { setLibraryTraces(null); setLibraryTraceError(true) }
    })
    return () => { active = false }
  }, [activeProjectId, overview, showLibraryTraces])
  const activeGrant = overview?.grant ?? workspace?.spaces.flatMap(space => space.projects).find(project => project.id === activeProjectId)?.grant
  const noAccessibleProjects = workspace?.currentProjectId === ''
  const hasCurrentProject = !!activeProjectId && workspace?.currentProjectId === activeProjectId
  const [presentation, setPresentation] = useState(false)
  const didEnterFullscreen = useRef(false)
  const [legendOpen, setLegendOpen] = useState(false)
  const [legendFilter, setLegendFilter] = useState<{ diagram: string; key: string } | null>(null)
  const legendKey = legendFilter?.diagram === activeDiagramId ? legendFilter.key : null
  const canEdit = activeGrant?.canEdit === true && !presentation && !legendKey
  const canExport = activeGrant?.canExport === true
  const canImport = activeGrant?.canImport === true
  const [projectPickerOpen, setProjectPickerOpen] = useState(false)
  const [spaceDrawerOpen, setSpaceDrawerOpen] = useState(false)
  const [sampleBrowser, setSampleBrowser] = useState(false)
  const [projectSample, setProjectSample] = useState<{ sample: SampleProject; diagramId: string }>()
  const copiedDiagram = useRef<{ project: string; id: string } | null>(null)
  const [projectError, setProjectError] = useState('')
  const [newProjectDialog, setNewProjectDialog] = useState(false)
  const [newProjectSpace, setNewProjectSpace] = useState('personal')
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectDesc, setNewProjectDesc] = useState('')
  // 导入对话框：语义文件必选，布局侧车可选。导入语义是「整包替换当前项目」。
  const [importDialog, setImportDialog] = useState<ImportDialogState | null>(null)
  // ── 桌面建模器式外壳：菜单栏 / 文档标签 / 左栏三视图 / 缩放状态栏 ──
  /** 已打开的文档标签（图 + 对象），顺序即标签顺序。 */
  const [tabs, setTabs] = useState<DocTab[]>([])
  const [restoredProject, setRestoredProject] = useState<string | null>(null)
  const [recentDiagrams, setRecentDiagrams] = useState<string[]>([])
  const [diagramJump, setDiagramJump] = useState<DiagramJump>('new')
  const draggedTab = useRef<string | null>(null)
  const canvasRef = useRef<HTMLElement | null>(null)
  /** 左栏视图：项目树、图表浏览器、表格和模型库。 */
  const [leftTab, setLeftTab] = useState<'project' | 'charts' | 'tables' | 'library'>('project')
  const [treeFilter, setTreeFilter] = useState('')
  /** 被手动折叠的「关系」虚拟分组：默认全部展开，便于一眼看到端点挂载。 */
  const [collapsedRelationGroups, setCollapsedRelationGroups] = useState<Set<string>>(() => new Set())
  /** 工具箱是否收成图标条：窄屏下把宽度还给画布。 */
  const [toolboxCollapsed, setToolboxCollapsed] = useState(false)
  /** 左栏（模型树 / 属性）与工具箱的宽度：可拖拽，落 localStorage。 */
  const [dockWidths, setDockWidths] = useState<{ left: number; tool: number }>(() => {
    const clamp = (raw: string | null, fallback: number, min: number, max: number) => {
      const parsed = Number.parseFloat(raw ?? '')
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
    }
    try {
      return {
        // 华望 InitSiderWidth=244：首次进入的左栏默认宽度；拖拽过的用户仍走 localStorage。
        left: clamp(localStorage.getItem('scofen.modeler.dock.left'), 244, DOCK_LEFT_MIN, DOCK_LEFT_MAX),
        tool: clamp(localStorage.getItem('scofen.modeler.dock.tool'), 198, DOCK_TOOL_MIN, DOCK_TOOL_MAX),
      }
    } catch {
      return { left: 244, tool: 198 }
    }
  })
  const [dockDrag, setDockDrag] = useState<{
    kind: 'left' | 'tool' | 'props'; pointerId: number; start: number; size: number
  } | null>(null)
  const dockViewport = useRef<{ svg: SVGSVGElement; screenOrigin: RoutePoint; viewportOrigin: RoutePoint; scale: number } | null>(null)
  /**
   * 属性面板高度（px）。null 表示未自定义，走样式表默认（高度上限 52%）。
   * 拖拽上下分隔条后固定为像素值，刷新后恢复。
   */
  const [propsHeight, setPropsHeight] = useState<number | null>(() => {
    try {
      const parsed = Number.parseFloat(localStorage.getItem('scofen.modeler.dock.props') ?? '')
      return Number.isFinite(parsed) ? Math.max(PROPS_MIN, parsed) : null
    } catch {
      return null
    }
  })
  /** 待删除项目：确认后调用删除接口。 */
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<WorkspaceProject | null>(null)
  /** 当前展开的顶级菜单名（null 表示全部收起）。 */
  const [menubarOpen, setMenubarOpen] = useState<string | null>(null)
  /** 画布缩放与平移：viewBox 只取其中一块视口，pointer 坐标由 getScreenCTM 自动换算。 */
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<RoutePoint & { anchored?: boolean }>({ x: 0, y: 0 })
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null)
  const [panDrag, setPanDrag] = useState<{
    startX: number
    startY: number
    origin: typeof pan
  } | null>(null)

  // ── B2 导航与性能：全局搜索 / 小地图 / 模型树虚拟化 ──
  /** Ctrl/⌘+K 全局搜索面板：输入防抖后按名称 / 文档 / 标签 / 属性值打分。 */
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchNeedle, setSearchNeedle] = useState('')
  const [searchIndex, setSearchIndex] = useState(0)
  const [queryCatalog, setQueryCatalog] = useState<QueryCatalog>({ queries: [], collections: [] })
  const [searchScope, setSearchScope] = useState('')
  const [searchScopeResult, setSearchScopeResult] = useState<QueryResult | null>(null)
  const [searchScopeError, setSearchScopeError] = useState('')
  useEffect(() => { let active = true
    setQueryCatalog({ queries: [], collections: [] })
    if (activeProjectId && overview?.grant.canView) void engineeringApi(activeProjectId).get<QueryCatalog>('queries').then(value => { if (active) setQueryCatalog(value) }).catch(reason => { if (active) setSearchScopeError(String(reason)) })
    return () => { active = false }
  }, [activeProjectId, overview])
  useEffect(() => { let active = true; setSearchScopeResult(null); setSearchScopeError('')
    if (searchOpen && searchScope) {
      const api = engineeringApi(activeProjectId)
      const [kind, id] = searchScope.split(':')
      const result = kind === 'q' ? api.get<QueryResult>('queries/' + id + '/result?limit=20000')
        : api.get<{ result: QueryResult }>('collections/' + id + '/members?limit=20000').then(value => value.result)
      void result.then(value => { if (active) setSearchScopeResult(value) }).catch(reason => { if (active) setSearchScopeError(String(reason)) })
    }
    return () => { active = false }
  }, [activeProjectId, searchOpen, searchScope, model.revision, queryCatalog])
  /** 小地图开关：默认打开，偏好落 localStorage。 */
  const [minimapOpen, setMinimapOpen] = useState(() => {
    try {
      return window.localStorage.getItem('scofen.modeler.minimap') !== '0'
    } catch {
      return true
    }
  })
  /** 底部校验坞：问题面板 / 需求覆盖矩阵。开关持久化，默认收起以免挤占画布。 */
  const [bottomDockOpen, setBottomDockOpen] = useState(() => {
    try {
      return window.localStorage.getItem('scofen.modeler.bottomDock') === '1'
    } catch {
      return false
    }
  })
  const [bottomDockTab, setBottomDockTab] = useState<'problems' | 'coverage'>('problems')
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null)
  const [validationLoading, setValidationLoading] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [problemFilter, setProblemFilter] = useState<'all' | 'error' | 'warning'>('all')
  const [coverageFilter, setCoverageFilter] = useState<'all' | 'unsatisfied' | 'unverified' | 'uncovered'>('all')
  /**
   * SysML 标准图框的「新图默认开关」。每张图自己的开关由服务端 Diagram.style.frame
   * 权威保存（SET_DIAGRAM_STYLE），这里只决定从未设置过的图默认显示与否。
   */
  const [frameDefaultOpen, setFrameDefaultOpen] = useState(() => {
    try {
      return window.localStorage.getItem('scofen.modeler.diagramFrame') !== '0'
    } catch {
      return true
    }
  })
  /** 样式字典：服务端下发键与取值区间，样式面板与写入校验同源。 */
  const [styleCatalog, setStyleCatalog] = useState<StyleCatalog | null>(null)
  /** 模型树滚动视口（虚拟化窗口取行用）：高度由 ResizeObserver 实测。 */
  const [treeViewport, setTreeViewport] = useState({ top: 0, height: 600 })

  // ── B4 版本与交付：模型报告预览 / 导出 ──
  /** 报告 overlay 开关；reportHtml 为空表示正在装配（拉权威校验 + 生成）。 */
  const [reportOpen, setReportOpen] = useState(false)
  const [reportHtml, setReportHtml] = useState('')
  const [reportError, setReportError] = useState<string | null>(null)
  const reportFrameRef = useRef<HTMLIFrameElement | null>(null)

  const openSearch = useCallback(() => {
    setSearchQuery('')
    setSearchNeedle('')
    setSearchIndex(0)
    setSearchOpen(true)
  }, [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  // 首次通过分享链接进入时也记住该项目，保留链接中的对象或基线。
  useLayoutEffect(() => { setProjectId(activeProjectId) }, [activeProjectId])

  const activateProject = useCallback((id: string) => {
    // refresh 可能在本次事件内发起请求，必须先同步项目头。
    setProjectId(id)
    replaceProjectUrl(id)
    setActiveProjectId(id)
    setPendingObjectLink(null)
  }, [])

  const svgRef = useRef<SVGSVGElement | null>(null)
  const measureViewport = useCallback(() => {
    const svg = svgRef.current
    if (!svg) return
    const { left, top, width, height } = svg.getBoundingClientRect()
    if (width <= 0 || height <= 0) return
    setViewportSize(previous => previous?.width === width && previous.height === height ? previous : { width, height })
    const anchor = dockViewport.current
    if (anchor?.svg === svg) {
      const x = (left - anchor.screenOrigin.x) / anchor.scale
      const y = (top - anchor.screenOrigin.y) / anchor.scale
      const moved = left !== anchor.viewportOrigin.x || top !== anchor.viewportOrigin.y
      setPan(previous => (!moved && !previous.anchored) || (previous.anchored && previous.x === x && previous.y === y)
        ? previous : { x, y, anchored: true })
    }
  }, [])
  useLayoutEffect(() => {
    // Synchronize the SVG viewBox with the new grid size before the browser paints the frame.
    measureViewport()
    if (!dockDrag) dockViewport.current = null
  }, [dockDrag, dockWidths, toolboxCollapsed, measureViewport])
  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    measureViewport()
    const observer = new ResizeObserver(measureViewport)
    observer.observe(svg)
    return () => observer.disconnect()
  }, [activeDiagramId, activeViewId, measureViewport])
  /** 左栏容器：属性面板上下拖拽时以它为高度基准（底边固定）。 */
  const leftDockRef = useRef<HTMLDivElement | null>(null)
  const menubarRef = useRef<HTMLElement | null>(null)
  // 命令的 baseRevision 必须取「最新已知 revision」而非渲染闭包里的 model.revision：
  // 同一次事件里连续发两条命令时，state 尚未更新，旧值会触发 409 乐观锁冲突。
  const revisionRef = useRef(0)
  /** 最新快照的同步镜像：增量应用要在 setState 生效前就能读到上一次的结果。 */
  const modelRef = useRef(model)
  modelRef.current = model
  /** 当前界面上的模型属于哪个项目：revision 只在同一个项目内可比，
   *  跨项目比大小会把新项目的模型当「过期快照」丢掉（切项目后界面停在上一项目）。 */
  const modelProjectRef = useRef(getProjectId())
  // 定制目录随项目与定义元素更新。快照、命令、撤销和协作更新共用这条路径。
  const customizationProject = modelProjectRef.current === activeProjectId && hasCurrentProject ? activeProjectId : null
  const customizationSignature = useMemo(() => model.elements
    .filter((element) => isDiagramType(element) || isTagDefinition(element))
    .map((element) => JSON.stringify([
      element.id, element.ownerId, element.name,
      Object.entries(element.properties ?? {}).filter(([key]) => key.startsWith('custom:')).sort(([left], [right]) => left.localeCompare(right)),
    ]))
    .sort()
    .join('\n'), [model.elements])
  useEffect(() => {
    if (!customizationProject || getProjectId() !== customizationProject) return
    let disposed = false
    void getCustomization().then((value) => {
      if (!disposed && getProjectId() === customizationProject) {
        setProjectCustomization({ project: customizationProject, value })
      }
    }).catch(() => undefined)
    return () => { disposed = true }
  }, [customizationProject, customizationSignature])
  /** WS Patch 合并窗口：远端连续命令只触发一次全量刷新。 */
  const patchTimer = useRef(0)
  /** 合并窗口里待刷新的最高 revision：自己的命令回声先于 HTTP 响应到达时会排一次
   *  全量刷新，增量应用追上这个 revision 后该刷新就是多余的，取消掉。 */
  const pendingRefreshRevision = useRef(0)
  /** 模型树滚动容器与虚拟化取行：定位大行号时直接算 scrollTop，不依赖行已挂载。 */
  const browserRef = useRef<HTMLDivElement | null>(null)
  const treeScrollRaf = useRef(0)
  const visibleRowsRef = useRef<TreeRowProps[]>([])
  /** 小地图：点击 / 拖动把视口中心移到落点。 */
  const minimapRef = useRef<SVGSVGElement | null>(null)
  const minimapDragRef = useRef(false)

  /** 拉取当前项目的权威快照；失败返回 false，由 bootstrap 统一调度重试。 */
  const refresh = useCallback(async (): Promise<boolean> => {
    // 记下发起时的项目：请求在飞行途中用户可能已经切项目（或删掉了当前项目），
    // 那次失败属于旧项目，不该把「连接失败」横幅挂到新项目头上。
    const projectAtStart = getProjectId()
    try {
      // 空间目录不认项目头，先单独取：模型接口 404 时（本地重启后记住的项目 id 已失效）
      // 它也得落到 state，否则选择器是空的，用户连「换一个项目」这条路都走不通。
      const nextWorkspace = await getWorkspaces().catch(() => null)
      if (getProjectId() !== projectAtStart) return false
      if (nextWorkspace) {
        setWorkspace(nextWorkspace)
        if (nextWorkspace.currentProjectId !== projectAtStart) {
          setModel(EMPTY_MODEL)
          setProjectOverview(null)
          setProjectPanel(null)
          setRequirementImportOpen(false)
          if (!nextWorkspace.currentProjectId) {
            setPendingObjectLink(null)
            if (readObjectLink()) replaceProjectUrl('')
            setProjectHealth(null)
            setConnectionError(null)
            say(pick('暂无项目，可以先浏览示例项目', 'No projects yet. Explore the example projects.'))
            return true
          }
          activateProject(nextWorkspace.currentProjectId)
          say('原项目不可访问，已切换到有权限的项目')
          return false
        }
      }
      const [nextHealth, nextModel] = await Promise.all([
        getHealth(),
        getModel(),
      ])
      // 请求在飞行途中用户切了项目：这份快照属于旧项目，落到界面上会把上一个项目的
      // 模型显示成当前项目的。丢掉它，让切项目触发的那次 bootstrap 重来。
      if (getProjectId() !== projectAtStart) {
        return false
      }
      // 全量快照可能比本地已落地的增量更旧：WS 广播触发的 refresh 与命令回声的
      // applyLocalPatch 会并行跑，先发的那次 GET 可能带着命令落地前的数据回来。
      // 直接 setModel 会把刚应用的样式覆盖回旧值（画布上「改了没反应」）。
      // 这里丢弃过期快照——本地模型已经更新，重拉一次只会更旧。
      //
      // 「过期」只在同一个项目内成立：切到另一个项目时，新快照的 revision 可能比上一个
      // 项目小得多（新建项目的起点远低于跑了很久的项目），那不是旧数据，是另一个世界
      // 的模型——按过期丢掉，界面就会永远停在上一个项目。
      if (modelProjectRef.current === projectAtStart && nextModel.revision < modelRef.current.revision) {
        return true
      }
      modelProjectRef.current = projectAtStart
      revisionRef.current = nextModel.revision
      receiveHealth(projectAtStart, nextHealth)
      setModel(nextModel)
      // 成功即自愈：否则一次瞬时失败留下的红色横幅会一直挂着，直到用户手动重试。
      setConnectionError(null)
      setMessage((current) => (current.key === '正在连接服务端…' ? { key: '已同步至服务端' } : current))
      return true
    } catch (error) {
      if (getProjectId() !== projectAtStart) {
        return false
      }
      const detail = errorMessage(error)
      setConnectionError(detail)
      say('连接失败：{error}', { error: detail })
      return false
    }
  }, [activateProject, receiveHealth])

  const refreshProjectOverview = useCallback(async () => {
    const project = getProjectId()
    const data = await projectApi(project).overview().catch(() => null)
    if (getProjectId() === project) setProjectOverview(data ? { project, value: data } : null)
  }, [])

  useEffect(() => {
    if (hasCurrentProject) void refreshProjectOverview()
  }, [hasCurrentProject, activeProjectId, refreshProjectOverview])

  /** 轻量刷新请求序号：丢弃过期响应，避免旧健康信息覆盖新值。 */
  const lightReqRef = useRef(0)
  /** 轻量刷新：只取健康与空间目录（撤销深度 / 项目计数），不拉全量模型。 */
  const refreshLight = useCallback(async () => {
    const token = ++lightReqRef.current
    const project = getProjectId()
    const isCurrent = () => token === lightReqRef.current && project === getProjectId()
    await Promise.all([
      getHealth().then(value => { if (isCurrent()) receiveHealth(project, value) }).catch(() => undefined),
      getWorkspaces().then(value => { if (isCurrent()) setWorkspace(value) }).catch(() => undefined),
    ])
  }, [receiveHealth])

  /** 校验报告请求序号：丢弃过期响应，避免快速切项目 / 连续命令时旧结果覆盖新结果。 */
  const validationReqRef = useRef(0)
  const validationProject = useRef('')
  /** 拉取服务端权威校验报告（结构问题 + 需求覆盖）。状态栏计数与底部坞共用这一份。 */
  const loadValidation = useCallback(async (): Promise<void> => {
    const token = ++validationReqRef.current
    const projectAtStart = getProjectId()
    setValidationLoading(true)
    try {
      const report = await getValidation()
      if (token !== validationReqRef.current || getProjectId() !== projectAtStart) {
        return
      }
      validationProject.current = projectAtStart
      setValidationReport(report)
      setValidationError(null)
    } catch (error) {
      if (token !== validationReqRef.current || getProjectId() !== projectAtStart) {
        return
      }
      setValidationError(errorMessage(error))
    } finally {
      if (token === validationReqRef.current) {
        setValidationLoading(false)
      }
    }
  }, [])

  /**
   * 命令成功后的增量落地：revision 恰好 +1 且明细完整时就地应用，省掉全量
   * GET /api/model（大项目几 MB）；否则退回权威快照。健康信息（撤销 / 重做深度）
   * 与空间计数仍要刷新，但它们是轻量接口。
   */
  const applyLocalPatch = useCallback(async (patch: Patch, baseRevision: number): Promise<void> => {
    const base = modelRef.current
    const next = patch.revision === baseRevision + 1 && base.revision === baseRevision
      ? applyPatchChanges(base, patch.changes)
      : null
    if (next) {
      next.revision = patch.revision
      modelRef.current = next
      setModel(next)
      // 自己的命令回声可能已排了一次全量刷新；本地增量已追平该 revision，取消它。
      // 只取消「不高于本次」的待刷新：更高的 revision 属于别的会话，仍要拉权威快照。
      if (patchTimer.current !== 0 && pendingRefreshRevision.current <= patch.revision) {
        window.clearTimeout(patchTimer.current)
        patchTimer.current = 0
        pendingRefreshRevision.current = 0
      }
      // 健康信息（撤销深度 / 在线数）与空间计数不参与命令的正确性，
      // 不能占住命令链：这里多等两个 HTTP 往返，样式面板就会多灰两个往返的时间。
      // 改为不阻塞地刷新——写队列因此可以立刻放行下一条命令。
      void refreshLight()
    } else {
      await refresh()
    }
  }, [refresh, refreshLight])

  /**
   * 元模型目录与项目无关，但失败必须能重试：containment 为 null 时「新建元素」
   * 对话框会退化成「该父类型不允许再包含子元素」这种误导性的空状态。
   */
  useEffect(() => {
    try {
      window.localStorage.setItem('scofen.modeler.tree.extensions', showExtensions ? '1' : '0')
    } catch {
      // 隐私模式 / 禁用存储时忽略，功能本身不受影响。
    }
  }, [showExtensions])

  // 校验报告随 revision 变化 debounce 刷新：一连串拖拽 / 微调只触发一次全量校验，
  // 状态栏计数与底部坞都读这一份服务端权威结果，不在浏览器里重算规则。
  useEffect(() => {
    if (!hasCurrentProject) return
    const handle = window.setTimeout(() => { void loadValidation() }, 350)
    return () => window.clearTimeout(handle)
  }, [hasCurrentProject, activeProjectId, model.revision, loadValidation])

  useEffect(() => {
    try {
      window.localStorage.setItem('scofen.modeler.bottomDock', bottomDockOpen ? '1' : '0')
    } catch {
      // 忽略存储失败，开关本身仍可用。
    }
  }, [bottomDockOpen])

  useEffect(() => {
    try {
      window.localStorage.setItem('scofen.modeler.diagramFrame', frameDefaultOpen ? '1' : '0')
    } catch {
      // 忽略存储失败。
    }
  }, [frameDefaultOpen])

  /** 左栏宽度落 localStorage：刷新后保持上次拖到的位置。 */
  useEffect(() => {
    if (dockDrag) return
    try {
      window.localStorage.setItem('scofen.modeler.dock.left', String(Math.round(dockWidths.left)))
      window.localStorage.setItem('scofen.modeler.dock.tool', String(Math.round(dockWidths.tool)))
    } catch {
      // 隐私模式 / 禁用存储时忽略。
    }
  }, [dockWidths, dockDrag])

  /** 属性面板高度同样落 localStorage；恢复默认（null）时清掉键。 */
  useEffect(() => {
    if (dockDrag) return
    try {
      if (propsHeight == null) {
        window.localStorage.removeItem('scofen.modeler.dock.props')
      } else {
        window.localStorage.setItem('scofen.modeler.dock.props', String(Math.round(propsHeight)))
      }
    } catch {
      // 隐私模式 / 禁用存储时忽略。
    }
  }, [propsHeight, dockDrag])

  /** 搜索输入防抖：停顿后才全量打分，连续敲键不触发中间态渲染。 */
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchNeedle(searchQuery.trim().toLowerCase()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchQuery])

  /** 小地图开关偏好落 localStorage。 */
  useEffect(() => {
    try {
      window.localStorage.setItem('scofen.modeler.minimap', minimapOpen ? '1' : '0')
    } catch {
      // 隐私模式 / 禁用存储时忽略。
    }
  }, [minimapOpen])

  /** 模型树视口实测：左栏拖拽 / 窗口缩放都会改变可视高度，虚拟化窗口随之取行。 */
  useEffect(() => {
    const node = browserRef.current
    if (!node || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => {
      setTreeViewport((current) => (
        current.height === node.clientHeight ? current : { top: node.scrollTop, height: node.clientHeight }
      ))
    })
    observer.observe(node)
    setTreeViewport({ top: node.scrollTop, height: node.clientHeight })
    return () => observer.disconnect()
  }, [leftTab])

  /**
   * 窗口变矮时把自定义高度收进可用范围：否则模型树会被挤到 0 高，
   * 用户看到的是「树没了」，而不是「面板太高」。
   */
  const propsHeightFixed = propsHeight != null
  useEffect(() => {
    if (!propsHeightFixed) {
      return
    }
    const onResize = () => {
      const rect = leftDockRef.current?.getBoundingClientRect()
      if (!rect) {
        return
      }
      const max = Math.max(PROPS_MIN, rect.height - 132)
      setPropsHeight((current) => (current == null
        ? null
        : Math.min(max, Math.max(PROPS_MIN, current))))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [propsHeightFixed])

  const startDockResize = (event: ReactPointerEvent<HTMLDivElement>, kind: NonNullable<typeof dockDrag>['kind']) => {
    if (event.button !== 0 || !event.isPrimary || dockDrag) return
    event.preventDefault()
    const vertical = kind === 'props'
    const size = vertical ? event.currentTarget.parentElement?.getBoundingClientRect().height : dockWidths[kind]
    if (size === undefined) return
    const svg = svgRef.current
    const matrix = svg?.getScreenCTM()
    if (!vertical && svg && matrix && matrix.a > 0) {
      const { left, top } = svg.getBoundingClientRect()
      dockViewport.current = { svg, scale: matrix.a, screenOrigin: { x: matrix.e, y: matrix.f },
        viewportOrigin: { x: left, y: top } }
    }
    setDockDrag({ kind, pointerId: event.pointerId, start: vertical ? event.clientY : event.clientX, size })
  }

  useLayoutEffect(() => {
    if (!dockDrag) return
    const { kind, pointerId, start, size } = dockDrag
    const cursor = kind === 'props' ? 'row-resizing' : 'col-resizing'
    document.body.classList.add(cursor)
    let frame = 0
    let position = start
    const applySize = () => {
      if (kind === 'props') {
        const max = Math.max(PROPS_MIN, (leftDockRef.current?.clientHeight ?? size) - 132)
        setPropsHeight(clamp(Math.round(size + start - position), PROPS_MIN, max))
      } else {
        const min = kind === 'left' ? DOCK_LEFT_MIN : DOCK_TOOL_MIN
        const max = kind === 'left' ? DOCK_LEFT_MAX : DOCK_TOOL_MAX
        const width = clamp(Math.round(size + position - start), min, max)
        setDockWidths(previous => width === previous[kind] ? previous : { ...previous, [kind]: width })
      }
    }
    const pointerPosition = (event: PointerEvent) => kind === 'props' ? event.clientY : event.clientX
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      position = pointerPosition(event)
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        applySize()
      })
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      const moved = position !== start || pointerPosition(event) !== start || frame !== 0
      position = pointerPosition(event)
      if (moved) applySize()
      setDockDrag(null)
    }
    const cancel = (event: PointerEvent) => { if (event.pointerId === pointerId) setDockDrag(null) }
    const onBlur = () => setDockDrag(null)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', onBlur)
    return () => {
      cancelAnimationFrame(frame)
      document.body.classList.remove(cursor)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', onBlur)
    }
  }, [dockDrag])

  const loadCatalogs = useCallback(async (): Promise<boolean> => {
    const results = await Promise.allSettled([
      getDiagrams().then(setSpecs),
      getRelationships().then(setRelationCatalog),
      getContainment().then(setContainment),
      getProperties().then(setPropCatalog),
      getExtensionPackages().then((catalog) => {
        setExtensionPackages(catalog.packages ?? [])
        // 与项目快照隔离的只读定义：扩展包虚拟树只认这份数据。
        setExtensionElements(catalog.elements ?? [])
      }),
      // 样式字典是增强项：旧服务端没有这个端点时降级到面板内置范围，不让整个应用连不上。
      getStyleCatalog().then(setStyleCatalog).catch(() => setStyleCatalog(null)),
    ])
    setExtensionCatalogReady(true)
    const failed = results.find((result) => result.status === 'rejected')
    if (failed && failed.status === 'rejected') {
      say('元模型目录加载失败：{error}', { error: errorMessage(failed.reason) })
      return false
    }
    catalogsReady.current = true
    return true
  }, [])

  /** 模型快照与元模型目录都就绪，界面才算可用；否则挂上错误横幅并继续重试。 */
  const bootstrap = useCallback(async (): Promise<boolean> => {
    const [modelOk, catalogOk] = await Promise.all([
      refresh(),
      catalogsReady.current ? Promise.resolve(true) : loadCatalogs(),
    ])
    if (modelOk && catalogOk) {
      setConnectionError(null)
      setRetryCount(0)
      return true
    }
    setConnectionError((current) => current ?? t('服务端或元模型目录尚未就绪'))
    return false
  }, [refresh, loadCatalogs])

  // 首次进入与每次「打开项目」都重新拉取该项目的权威快照。
  useEffect(() => {
    void bootstrap()
  }, [bootstrap, activeProjectId])

  // 初始化失败自动退避重试（1s → 2s → 4s … 上限 30s），直到成功；
  // 用户也可以点顶部横幅的「立即重试」立刻再试一次。
  useEffect(() => {
    if (!connectionError) {
      return
    }
    const delay = Math.min(1000 * 2 ** Math.min(retryCount, 5), 30_000)
    const timer = window.setTimeout(() => {
      setRetryCount((count) => count + 1)
      void bootstrap()
    }, delay)
    return () => window.clearTimeout(timer)
  }, [connectionError, retryCount, bootstrap])

  useEffect(() => {
    if (!hasCurrentProject) return
    let socket: WebSocket | null = null
    let timer = 0
    let stopped = false
    let attempt = 0
    const open = () => {
      if (stopped) {
        return
      }
      socket = new WebSocket(patchSocketUrl())
      socket.onopen = () => { attempt = 0 }
      socket.onmessage = (event: MessageEvent<string>) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string; revision?: number }
          if (stopped || getProjectId() !== activeProjectId) return
          if (payload.type === 'connected') {
            void refresh()
            void refreshProjectOverview()
          }
          if (payload.type === 'project-records') {
            void refreshProjectOverview()
            void refreshLight()
            void loadValidation()
          }
          if (payload.type === 'patch') {
            // 自己命令的回声：增量应用已把 revision 推进到位，再拉一次全量纯属浪费。
            const revision = typeof payload.revision === 'number' ? payload.revision : 0
            if (revision > 0 && revision <= revisionRef.current) {
              return
            }
            // 远端连续命令合并成一次刷新：广播只带 id 不带明细，权威快照仍是兜底。
            if (revision > pendingRefreshRevision.current) {
              pendingRefreshRevision.current = revision
            }
            if (patchTimer.current !== 0) {
              window.clearTimeout(patchTimer.current)
            }
            patchTimer.current = window.setTimeout(() => {
              patchTimer.current = 0
              pendingRefreshRevision.current = 0
              void refresh()
            }, 120)
          }
        } catch {
          // 忽略非 JSON 心跳帧
        }
      }
      socket.onerror = () => socket?.close()
      socket.onclose = (event) => {
        if (stopped) {
          return
        }
        if (event.code === 1008) void refresh()
        // 断线不会自愈：只有重连后才收得到别的会话广播的 Patch。
        timer = window.setTimeout(open, Math.min(1000 * 2 ** attempt++, 15_000))
      }
    }
    open()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      if (patchTimer.current !== 0) {
        window.clearTimeout(patchTimer.current)
        patchTimer.current = 0
        pendingRefreshRevision.current = 0
      }
      socket?.close()
    }
  }, [refresh, refreshProjectOverview, refreshLight, loadValidation, activeProjectId, session.token, hasCurrentProject])

  useEffect(() => {
    if (!menu) {
      return
    }
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])

  useLayoutEffect(() => {
    const gap = 4
    const popups = [contextMenuRef.current, quickMenuRef.current, menubarPopupRef.current].filter(
      (popup): popup is HTMLDivElement => !!popup,
    )
    if (!popups.length) return
    const fit = (popup: HTMLDivElement, left: number, top: number) => {
      popup.style.left = String(clamp(left, gap, Math.max(gap, window.innerWidth - popup.offsetWidth - gap))) + 'px'
      popup.style.top = String(clamp(top, gap, Math.max(gap, window.innerHeight - popup.offsetHeight - gap))) + 'px'
    }
    const place = () => {
      if (menu && contextMenuRef.current) fit(contextMenuRef.current, menu.x, menu.y)
      if (quickMenu && quickMenuRef.current) {
        const popup = quickMenuRef.current
        const maxTop = window.innerHeight - popup.offsetHeight - gap
        const top = quickMenu.bottom + gap <= maxTop ? quickMenu.bottom + gap : quickMenu.top - gap - popup.offsetHeight
        fit(popup, quickMenu.left, top)
      }
      const popup = menubarPopupRef.current
      const trigger = popup?.parentElement?.querySelector('.mb-btn')
      if (popup && trigger) {
        const rect = trigger.getBoundingClientRect()
        popup.style.maxHeight = String(Math.max(0, window.innerHeight - rect.bottom - gap * 2)) + 'px'
        fit(popup, rect.left, rect.bottom + 2)
      }
    }
    place()
    const observer = new ResizeObserver(place)
    popups.forEach(popup => observer.observe(popup))
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [menu, quickMenu, menubarOpen, locale])

  useEffect(() => {
    if (!quickMenu) return
    if (quickMenuTrigger.current) quickMenuRef.current?.querySelector('button')?.focus({ preventScroll: true })
    const close = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.quick-menu, .node-quick-actions')) return
      setQuickMenu(null)
    }
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [quickMenu])

  // 项目选择器：点击面板之外关闭；面板自身阻止冒泡，内部按钮可正常点击。
  useEffect(() => {
    if (!projectPickerOpen) {
      return
    }
    const close = () => setProjectPickerOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [projectPickerOpen])

  const typeInfo = useMemo(
    () => new Map((containment?.types ?? []).map((item) => [item.code, item])),
    [containment],
  )
  const canvas = containment?.canvas ?? FALLBACK_CANVAS
  const viewportWidth = viewportSize?.width ?? canvas.width
  const viewportHeight = viewportSize?.height ?? canvas.height
  const nodeSize = containment?.node ?? FALLBACK_NODE

  const activeDiagramObj = useMemo(
    () => model.diagrams.find((item) => item.id === activeDiagramId) ?? null,
    [model.diagrams, activeDiagramId],
  )
  const activeDiagramKind = activeDiagramObj?.kind ?? ''
  const pickingSequenceEndpoint = activeDiagramKind === 'seq' && relationTool === 'message'
  /** 规范九图 + 用户自定义图类型，统一成 spec 列表供工具箱 / 新建图对话框消费。 */
  const allSpecs = useMemo<DiagramSpec[]>(
    () => [...specs, ...(customization?.diagramTypes ?? [])],
    [specs, customization],
  )
  /** 自定义图的有效规范由服务端下发（allowedTypes 已求交），与校验完全同源。 */
  const activeSpec = useMemo(() => {
    if (activeDiagramObj?.customTypeId) {
      const custom = customization?.diagramTypes.find((item) => item.id === activeDiagramObj.customTypeId)
      if (custom) {
        return custom as DiagramSpec
      }
    }
    return allSpecs.find((spec) => spec.code === activeDiagramKind) ?? null
  }, [allSpecs, activeDiagramKind, activeDiagramObj, customization])
  const toolboxDiagramKindLabel = activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : t('未选择图')
  /** 图框按每张图单独开关：服务端 Diagram.style.frame 优先，未设置时走本地默认。 */
  const frameEnabled = frameEnabledOf(activeDiagramObj, frameDefaultOpen)
  const frameStyle = useMemo(() => ({ ...projectStyles.frames[activeDiagramId], ...frameStyleOf(activeDiagramObj) }), [projectStyles, activeDiagramId, activeDiagramObj])

  const workspaceReady = !noAccessibleProjects && model !== EMPTY_MODEL && modelProjectRef.current === activeProjectId
  useLayoutEffect(() => {
    if (!workspaceReady || restoredProject === activeProjectId) return
    const saved = readWorkspaceTabs(session.user.username, activeProjectId)
    const copied = copiedDiagram.current
    const first = (copied?.project === activeProjectId && model.diagrams.find(d => d.id === copied.id)) || model.diagrams[0]
    if (copied?.project === activeProjectId) copiedDiagram.current = null
    const kept = saved ? validTabs(saved.tabs, model, TABLE_VIEW_IDS)
      : (first ? [{ kind: 'diagram' as const, id: first.id }] : [])
    const active = kept.find(tab => tabKey(tab) === saved?.active) ?? kept[0]
    const diagramId = active?.kind === 'diagram' ? active.id
      : kept.find(tab => tab.kind === 'diagram' && tab.id === saved?.diagramId)?.id
        ?? kept.find(tab => tab.kind === 'diagram')?.id ?? ''
    const diagramIds = new Set(model.diagrams.map(({ id }) => id))
    setTabs(kept)
    setActiveDiagramId(diagramId)
    setActiveViewId(active?.kind === 'view' ? active.id as TableViewId : '')
    setSelectedId(active?.kind === 'element' ? active.id : null)
    setSelectedDiagramId(active?.kind === 'diagram' ? active.id : null)
    setSelectedRelationId(null)
    setRecentDiagrams(saved?.recent.filter(id => diagramIds.has(id)) ?? [])
    setDiagramJump(saved?.jump ?? 'new')
    setRestoredProject(activeProjectId)
  }, [workspaceReady, restoredProject, activeProjectId, model, session.user.username, setSelectedId, setSelectedDiagramId, setSelectedRelationId])

  useEffect(() => {
    if (!workspaceReady || restoredProject !== activeProjectId) return
    setTabs(previous => validTabs(previous, model, TABLE_VIEW_IDS))
    if (activeDiagramId && !model.diagrams.some(({ id }) => id === activeDiagramId)) {
      setActiveDiagramId(tabs.find(tab => tab.kind === 'diagram' && model.diagrams.some(({ id }) => id === tab.id))?.id ?? '')
      setSelectedDiagramId(null)
    }
    // 活动图不存在时清理访问历史；也处理远端删除和项目整包替换。
    setRecentDiagrams(previous => {
      const valid = previous.filter(id => model.diagrams.some(diagram => diagram.id === id))
      if (activeDiagramId && model.diagrams.some(({ id }) => id === activeDiagramId) && valid[0] !== activeDiagramId) {
        return [activeDiagramId, ...valid.filter(id => id !== activeDiagramId)].slice(0, 12)
      }
      return valid.length === previous.length ? previous : valid
    })
  }, [workspaceReady, restoredProject, activeProjectId, model.diagrams, model.elements, activeDiagramId, tabs, setSelectedDiagramId])

  // 新项目的视口由首张图的自动适应初始化。
  useEffect(() => {
    setTreeElementSelectionId(null)
  }, [activeProjectId])

  // 菜单栏点击外部收起：用 ref 判断是否点在菜单区域内部，避免下拉项 click 前被卸载。
  useEffect(() => {
    if (!menubarOpen) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      if (menubarRef.current?.contains(event.target as Node)) {
        return
      }
      setMenubarOpen(null)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [menubarOpen])

  // 切换图：组件内容随图联动，展开元素/关系分组，并清掉新图不允许的连线工具与起点。
  useEffect(() => {
    setOpenToolGroups(new Set(['elements', 'relations', 'generic', 'seqMessages']))
    setRelationSource(null)
    setRelationTool((current) =>
      current && (activeSpec?.allowedRelationships ?? []).includes(current) ? current : null,
    )
  }, [activeDiagramKind, activeSpec])


  // 元素 / 图与关系是互斥选择：选中元素或图时自动放开关系，避免属性窗口停留在已取消的对象上。
  useEffect(() => {
    if (selectedId || selectedDiagramId) {
      setPrimaryRelationId(null)
    }
  }, [selectedId, selectedDiagramId])

  /**
   * 类型码索引：`code` 与 `uml` 的小写形式都映到规范 code。
   *
   * <p>这里必须是查表而不是 {@code types.find(...)}：模型树每行都要取类型码，
   * 几千行的树上一次折叠会调上万次，线性扫描 157 个类型 + 每次两次 toLowerCase
   * 就是实测里那几百毫秒 JS 的主要来源。</p>
   */
  const typeCodeIndex = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of containment?.types ?? []) {
      const codeKey = item.code.toLowerCase()
      if (!map.has(codeKey)) {
        map.set(codeKey, item.code)
      }
      const umlKey = item.uml?.toLowerCase()
      if (umlKey && !map.has(umlKey)) {
        map.set(umlKey, item.code)
      }
    }
    return map
  }, [containment])

  const codeOf = useCallback(
    (type: string) => typeCodeIndex.get(type.toLowerCase()) ?? type,
    [typeCodeIndex],
  )

  /** 元模型目录的双语显示名：服务端同时下发 label（中文）与 labelEn（英文），按当前语言取。 */
  const typeLabel = useCallback(
    (type: string) => {
      const info = typeInfo.get(codeOf(type))
      return info ? pick(info.label, info.labelEn) : type
    },
    [typeInfo, codeOf],
  )

  /** 图类型的双语显示名。 */
  const diagramLabel = useCallback(
    (kind: string) => {
      const spec = specs.find((item) => item.code === kind)
      if (spec) {
        return pick(spec.label, spec.labelEn)
      }
      // 自定义图类型的 code 是定义元素 id：名字取定制目录，取不到再退回 id。
      const custom = customization?.diagramTypes.find((item) => item.id === kind)
      return custom ? pick(custom.label, custom.labelEn) : kind
    },
    [specs, customization],
  )

  /**
   * 扩展包与项目是「隔离 + 内嵌」的关系：扩展包元素的数据源是元模型目录下发的
   * 只读定义（不读项目快照、不参与 revision / 筛选 / 命令），项目树只认
   * projectElements；需要查规范时再以内嵌虚拟分组展开扩展包树。
   */
  const extensionElementIds = useMemo(
    () => new Set(extensionElements.map((item) => item.id)),
    [extensionElements],
  )
  const projectElements = useMemo(
    () => model.elements.filter(
      (element) => !extensionElementIds.has(element.id) && !isExtensionId(element.id),
    ),
    [model.elements, extensionElementIds],
  )
  const ganttRows = useMemo(() => activeDiagramObj && isScheduleDiagram(activeDiagramObj)
    ? scheduleRows(activeDiagramObj, projectElements, model.notations.filter(item =>
      item.diagramId === activeDiagramObj.id && !isNotationInstance(item.id)), projectStyles.nodes)
    : undefined, [activeDiagramObj, projectElements, model.notations, projectStyles.nodes])
  const hiddenPresetTreeIds = useMemo(() => legacyPresetTreeIds(model), [model])
  const extensionElementById = useMemo(
    () => new Map(extensionElements.map((element) => [element.id, element])),
    [extensionElements],
  )
  const extensionChildrenByOwner = useMemo(() => {
    const map = new Map<string, ModelElement[]>()
    for (const element of extensionElements) {
      const key = ownerKey(element.ownerId)
      const list = map.get(key) ?? []
      list.push(element)
      map.set(key, list)
    }
    return map
  }, [extensionElements])
  const extensionRoots = useMemo(() => {
    // 顶层扩展包与本标准库（原始类型 / 值类型 / 单位量纲 / 标准构造型）都是公共内容；
    // 按「有没有父包」判断，不再只认 PROFILE——模型库同样是顶层节点。
    const rootIds = new Set(
      extensionPackages
        .filter((item) => !item.parentId)
        .map((item) => item.id),
    )
    return extensionElements.filter((element) => rootIds.has(element.id))
  }, [extensionElements, extensionPackages])

  /** 项目树的父子关系：扩展包元素不进入项目树。 */
  const childrenByOwner = useMemo(() => {
    const map = new Map<string, ModelElement[]>()
    for (const element of projectElements) {
      const key = ownerKey(element.ownerId)
      const list = map.get(key) ?? []
      list.push(element)
      map.set(key, list)
    }
    return map
  }, [projectElements])

  const diagramsByOwner = useMemo(() => {
    const map = new Map<string, Diagram[]>()
    for (const diagram of model.diagrams) {
      const key = ownerKey(diagram.ownerId)
      const list = map.get(key) ?? []
      list.push(diagram)
      map.set(key, list)
    }
    return map
  }, [model.diagrams])

  const rootElements = useMemo(() => {
    const ids = new Set(projectElements.map((element) => element.id))
    const orphans = projectElements.filter(
      (element) => element.ownerId && !ids.has(element.ownerId),
    )
    return [...(childrenByOwner.get(ROOT_KEY) ?? []), ...orphans]
  }, [childrenByOwner, projectElements])

  const rootNodes = useMemo<TreeNode[]>(() => {
    const nodes: TreeNode[] = rootElements.map((ref) => ({ type: 'element', ref }))
    for (const ref of diagramsByOwner.get(ROOT_KEY) ?? []) {
      nodes.push({ type: 'diagram', ref })
    }
    return nodes
  }, [rootElements, diagramsByOwner])

  // 项目根：id 固定为 model-root 的顶层元素，类型是 Package。按位置 + id 判定，
  // 不按类型，这样存量项目里曾作为根的 Model 也能正确识别；兜底取第一个顶层元素，
  // 兼容外部 XMI 带来的多个顶层包。所有「新建」入口默认落到它下面。
  const projectRoot = useMemo(
    () => rootElements.find((element) => !element.ownerId && element.id === 'model-root')
      ?? rootElements.find((element) => !element.ownerId)
      ?? null,
    [rootElements],
  )
  const projectRootId = projectRoot?.id ?? null
  /** 首次落图的节点尺寸：扩展图按服务端下发的类型表取值，其他图沿用全局默认。 */
  const nodeSizeFor = useCallback(
    (typeCode: string) => {
      const sizes = containment?.nodeSizes
      const key = `${activeDiagramKind}:${codeOf(typeCode)}`
      return sizes?.[key] ?? nodeSize
    },
    [containment, activeDiagramKind, codeOf, nodeSize],
  )
  /** 把任意候选宿主收敛成合法的命名空间/分类器；不能拥有图的元素回退到项目根。 */
  const namespaceHostId = useCallback(
    (candidate: string | null | undefined) => {
      if (!candidate) {
        return projectRootId
      }
      const element = model.elements.find((item) => item.id === candidate)
      if (!element) {
        return projectRootId
      }
      return NAMESPACE_HOST_CODES.has(codeOf(element.type)) ? candidate : projectRootId
    },
    [model.elements, projectRootId, codeOf],
  )
  const isProjectRoot = useCallback(
    (element: ModelElement | null) =>
      !!element && !element.ownerId && element.id === 'model-root',
    [],
  )

  /** 关系方向表：服务端元模型目录权威下发，目录未就绪时按单向兜底。 */
  const relationDirected = useMemo(
    () => new Map(
      (relationCatalog.length > 0 ? relationCatalog : FALLBACK_RELATIONS)
        .map((item) => [item.code, item.directed ?? true]),
    ),
    [relationCatalog],
  )

  /**
   * 关系 → 挂载点：单向关系只挂源端一方，双向 / 无向关系同时挂两端。
   * 端点若不在项目树里（已删除、或指向隔离的扩展包），退到项目根；两端都不可挂载时
   * 进顶层「未归属关系」虚拟分组，保证任何关系都能在树上找到。
   */
  const relationsByOwner = useMemo(() => {
    const map = new Map<string, TreeRelationItem[]>()
    const projectIds = new Set(projectElements.map((item) => item.id))
    const fallback = projectRootId && projectIds.has(projectRootId)
      ? projectRootId
      : ORPHAN_RELATION_OWNER
    const add = (ownerId: string, item: TreeRelationItem) => {
      const list = map.get(ownerId) ?? []
      list.push(item)
      map.set(ownerId, list)
    }
    for (const relation of model.relationships) {
      const directed = relationDirected.get(relation.type) ?? true
      const sourceOk = projectIds.has(relation.sourceId)
      const targetOk = projectIds.has(relation.targetId)
      if (directed) {
        // 单向：只挂一方。源端可用则挂源端；否则挂目标端；都不在则兜底。
        if (sourceOk) {
          add(relation.sourceId, { relation, direction: 'out', peerId: relation.targetId })
        } else if (targetOk) {
          add(relation.targetId, { relation, direction: 'in', peerId: relation.sourceId })
        } else {
          add(fallback, { relation, direction: 'out', peerId: relation.targetId })
        }
      } else {
        // 双向：两端各挂一次（自环只挂一次，避免同一行重复）。
        if (sourceOk) {
          add(relation.sourceId, { relation, direction: 'both', peerId: relation.targetId })
        } else if (!targetOk) {
          add(fallback, { relation, direction: 'both', peerId: relation.targetId })
        }
        if (targetOk && relation.targetId !== relation.sourceId) {
          add(relation.targetId, { relation, direction: 'both', peerId: relation.sourceId })
        }
      }
    }
    return map
  }, [model.relationships, projectElements, projectRootId, relationDirected])

  // 顶层扩展包（SysML / UML 扩展包）本身：在树上标「通用」以便与用户模型区分。
  const extensionRootIds = useMemo(
    () =>
      new Set(
        extensionPackages
          .filter((item) => (item.kind ?? 'PROFILE') === 'PROFILE')
          .map((item) => item.id),
      ),
    [extensionPackages],
  )

  /**
   * 首次进入项目时播种展开状态：小模型一次铺满，大模型只铺到「章 / 包」一级。
   *
   * <p>用 ref 记「已播种」而不是判断 {@code previous.size > 0}：项目根现在也遵守折叠状态，
   * 用户把根连同下面全部收起后 size 会回到 0，靠 size 判断会立刻被重新展开。</p>
   */
  const expandedSeeded = useRef(false)
  useEffect(() => {
    // 元模型目录未就绪前不做自动展开：否则扩展包目录加载前后的树形态会跳变。
    // 快照也没落地时同样不能播种：两个请求并发返回，目录先到就会把「空模型」当成
    // 已播种，之后再也无人展开——树只剩项目根一行，且刷新前不会自己恢复。
    if (!extensionCatalogReady || expandedSeeded.current || model.elements.length === 0) {
      return
    }
    expandedSeeded.current = true
    const next = new Set<string>()
    /** 可展开 = 有子元素 / 有本节点下的图 / 挂了「关系」虚拟分组，否则折叠态看不到关系。 */
    const openIfExpandable = (id: string) => {
      if ((childrenByOwner.get(id) ?? []).length > 0
        || (diagramsByOwner.get(id) ?? []).length > 0
        || relationsByOwner.has(id)) {
        next.add(id)
      }
    }
    if (projectElements.length <= TREE_FULL_EXPAND_MAX) {
      for (const element of projectElements) {
        openIfExpandable(element.id)
      }
    } else {
      // 只展开到「章 / 包」一级（顶层元素的下一层）。
      //
      // <p>知识库级模型（几千元素）一次铺满会把整棵树塞进 DOM，之后每次折叠都要重画全部行；
      // 深层内容靠手动展开、「在模型树中定位」和筛选框进入。</p>
      for (const top of rootElements) {
        openIfExpandable(top.id)
        for (const child of childrenByOwner.get(top.id) ?? []) {
          openIfExpandable(child.id)
        }
      }
    }
    setExpanded(next)
  }, [childrenByOwner, diagramsByOwner, model.elements, projectElements, rootElements, relationsByOwner, extensionCatalogReady])

  /**
   * 新出现的关系挂载点自动展开：否则给一个原本折叠的元素新建关系后，
   * 它下面新生成的「关系」虚拟节点会被父节点的折叠状态藏起来。
   * 只处理「新增」的挂载点，不覆盖用户之后手动折叠的选择。
   * 本 effect 必须排在自动展开 effect 之后：否则它会先把 expanded 填满，
   * 让自动展开的 `size > 0` 短路，反而把其它包都折叠了。
   */
  const knownRelationOwners = useRef<Set<string>>(new Set())
  const relationMountsSeeded = useRef(false)
  useEffect(() => {
    // 与自动展开共用门卫：目录或快照未就绪时不要抢先填 expanded，
    // 也不要把「快照后到的全部关系」当成新增挂载点批量展开。
    if (!extensionCatalogReady || model.elements.length === 0) {
      return
    }
    const next = new Set(relationsByOwner.keys())
    if (!relationMountsSeeded.current) {
      // 首次加载只登记挂载点、不批量展开：大模型的关系端点可能有几百个，
      // 全部展开正是把树撑重的来源之一。
      relationMountsSeeded.current = true
      knownRelationOwners.current = next
      return
    }
    const added = [...next].filter((id) => !knownRelationOwners.current.has(id))
    knownRelationOwners.current = next
    if (added.length === 0) {
      return
    }
    setExpanded((previous) => {
      const result = new Set(previous)
      for (const id of added) {
        result.add(id)
      }
      return result
    })
  }, [relationsByOwner, model.elements, extensionCatalogReady])

  const descendants = useCallback(
    (id: string): string[] => {
      const result: string[] = []
      const stack = [id]
      while (stack.length > 0) {
        const current = stack.pop() as string
        for (const child of childrenByOwner.get(current) ?? []) {
          result.push(child.id)
          stack.push(child.id)
        }
      }
      return result
    },
    [childrenByOwner],
  )

  const selected = useMemo(
    () => model.elements.find((element) => element.id === selectedId) ?? null,
    [model.elements, selectedId],
  )

  const activePicks = useMemo<CanvasPick[]>(() => canvasPicks.length ? canvasPicks
    : selectedId ? [{ kind: 'element', id: selectedId }]
      : selectedRelationId ? [{ kind: 'relation', id: selectedRelationId }] : [], [canvasPicks, selectedId, selectedRelationId])
  const selectionSet = useMemo(() => new Set(activePicks.filter(pick => pick.kind === 'element').map(pick => pick.id)), [activePicks])
  const relationSelectionSet = useMemo(() => new Set(activePicks.filter(pick => pick.kind === 'relation').map(pick => pick.id)), [activePicks])
  const selectCanvasPicks = useCallback((picks: CanvasPick[]) => {
    setSelectedInstanceId(null)
    const primary = picks.at(-1)
    canvasSelection.current = Boolean(primary)
    setCanvasPicks(picks.length > 1 ? picks : [])
    setPrimaryElementId(primary?.kind === 'element' ? primary.id : null)
    setPrimaryRelationId(primary?.kind === 'relation' ? primary.id : null)
    setPrimaryDiagramId(null)
    setTreeElementSelectionId(null)
  }, [])
  const toggleCanvasPick = (kind: CanvasPick['kind'], id: string) => {
    const current = activePicks.filter(pick => pick.kind === 'element'
      ? basePositionById.has(pick.id) || seqMessageIds.has(`virtual:${pick.id}`)
      : renderedRoutes.has(pick.id) || seqMessageIds.has(pick.id))
    const keep = current.filter(pick => pick.kind !== kind || pick.id !== id)
    selectCanvasPicks(keep.length === current.length ? [...keep, { kind, id }] : keep)
  }
  useEffect(() => {
    if (!canvasPicks.length) return
    const elements = new Set(model.elements.map(({ id }) => id))
    const relationships = new Set(model.relationships.map(({ id }) => id))
    const remaining = canvasPicks.filter(({ kind, id }) => (kind === 'element' ? elements : relationships).has(id))
    if (remaining.length !== canvasPicks.length) selectCanvasPicks(remaining)
  }, [canvasPicks, model.elements, model.relationships, selectCanvasPicks])

  /** 元素 id → 元素：引用型属性据此把 id 还原成「缩略图 + 名称」。 */
  const elementById = useMemo(
    () => new Map(model.elements.map((element) => [element.id, element])),
    [model.elements],
  )

  /** 树行的按 id 取数表：行组件只拿 id，名称与端点在行内现取，未命中的行不做任何拼接。 */
  const diagramById = useMemo(
    () => new Map(model.diagrams.map((diagram) => [diagram.id, diagram])),
    [model.diagrams],
  )
  const relationById = useMemo(
    () => new Map(model.relationships.map((relation) => [relation.id, relation])),
    [model.relationships],
  )
  const diagramShowsRelationship = useMemo(() => diagramRelationshipMembership(model.diagrams), [model.diagrams])

  /**
   * 构造型名 → 构造型元素：通用扩展包把 SysML / UML 的构造型物化成模型元素，
   * 元素的构造型属性存的仍是构造型名，因此按名解析即可还原成可定位的引用。
   */
  const stereotypeByName = useMemo(() => {
    const map = new Map<string, ModelElement>()
    for (const element of model.elements) {
      if (codeOf(element.type) === 'STEREOTYPE') {
        map.set(element.name.trim().toLowerCase(), element)
      }
    }
    return map
  }, [model.elements, codeOf])

  /** 模型树筛选：按名称模糊命中，命中项 + 其祖先链，保证命中行所在的路径可见。 */
  const treeFilterHits = useMemo(() => {
    const needle = treeFilter.trim()
    if (!needle) {
      return null
    }
    const hits = new Set<string>()
    // 隔离内容不参与项目模型筛选：扩展包只在自己的虚拟分组里浏览。
    for (const element of projectElements) {
      if (!hiddenPresetTreeIds.has(element.id) && nameMatches(element.name, needle)) {
        hits.add(element.id)
      }
    }
    for (const diagram of model.diagrams) {
      if (nameMatches(diagram.name, needle)) {
        hits.add(diagram.id)
      }
    }
    // 扩展包（SysML / UML 元模型）与项目元素一样按名称命中：
    // 用户搜 Block 时，SysML 元模型里的 Block 元类必须能被筛出来。
    for (const element of extensionElements) {
      if (nameMatches(element.name, needle)) {
        hits.add(element.id)
      }
    }
    // 祖先链：只留命中项会导致父节点被过滤、子树根本渲染不出来。
    // 项目元素与扩展元素各有一套 parent 关系，按 id 逐级向上补齐。
    for (const id of [...hits]) {
      let cursor = elementById.get(id)?.ownerId ?? diagramById.get(id)?.ownerId
        ?? extensionElementById.get(id)?.ownerId ?? null
      while (cursor) {
        hits.add(cursor)
        cursor = elementById.get(cursor)?.ownerId ?? extensionElementById.get(cursor)?.ownerId ?? null
      }
    }
    if (extensionElements.some((element) => hits.has(element.id))) {
      hits.add(EXTENSION_GROUP_ID)
    }
    return hits
  }, [treeFilter, projectElements, hiddenPresetTreeIds, model.diagrams, diagramById, elementById, extensionElements, extensionElementById])

  /** 模型库视图：通用扩展包（SysML / UML）及其元类、构造型、关系数量。 */
  const libraryPackages = useMemo(() => {
    const roots = extensionPackages.filter((item) => (item.kind ?? 'PROFILE') === 'PROFILE')
    return roots.map((pkg) => {
      let metaclasses = 0
      let stereotypes = 0
      let relationships = 0
      for (const element of extensionElements) {
        let cursor: ModelElement | undefined = element
        let inside = false
        while (cursor) {
          if (cursor.id === pkg.id) {
            inside = true
            break
          }
          cursor = cursor.ownerId ? extensionElementById.get(cursor.ownerId) : undefined
        }
        if (!inside) {
          continue
        }
        // 关系子包里的条目本身也是 METACLASS / STEREOTYPE，先按扩展域 id 分出关系，
        // 否则同一批元素会被元类、构造型、关系三处重复计数。
        if (element.id.startsWith('rel-')) {
          relationships += 1
          continue
        }
        const code = codeOf(element.type)
        if (code === 'METACLASS') {
          metaclasses += 1
        } else if (code === 'STEREOTYPE') {
          stereotypes += 1
        }
      }
      return { pkg, metaclasses, stereotypes, relationships }
    })
  }, [extensionPackages, extensionElements, extensionElementById, codeOf])

  const selectedDiagram = useMemo(
    () => model.diagrams.find((diagram) => diagram.id === selectedDiagramId) ?? null,
    [model.diagrams, selectedDiagramId],
  )

  /** 关系同样可选择：属性窗口按关系类型（如 satisfy）取服务端下发的属性表。 */
  const selectedRelation = useMemo(
    () => model.relationships.find((relation) => relation.id === selectedRelationId) ?? null,
    [model.relationships, selectedRelationId],
  )

  /**
   * 属性窗口按当前对象（元素或关系）的完整元类继承链分组：清单来自服务端
   * /api/metamodel/properties，前端只按 STANDARD / EXPERT / ALL 三档过滤，不硬编码任何属性名。
   */
  const selectedTypeCode = selected ? codeOf(selected.type) : null
  const propEntry = selectedRelation
    ? propCatalog?.relationships?.[selectedRelation.type] ?? null
    : selectedTypeCode
      ? propCatalog?.types[selectedTypeCode] ?? null
      : null
  /** 属性提交的目标 id：元素与关系共用同一个 UPDATE_PROPERTY 通道。 */
  const propTargetId = selectedRelation?.id ?? selected?.id ?? ''
  const propGroups = useMemo(() => {
    if (!propEntry) {
      return [] as { code: string; label: string; specs: PropertySpec[] }[]
    }
    const inView = propEntry.properties.filter((spec) =>
      propView === 'ALL'
        ? true
        : propView === 'EXPERT'
          ? spec.level !== 'DERIVED'
          : spec.level === 'STANDARD')
    // 搜索以属性 key / 规范原名为准，同时兼容中文与英文显示名、元类名。
    const keyword = propQuery.trim().toLowerCase()
    const matched = keyword
      ? inView.filter((spec) => [
        spec.key, spec.umlName, spec.label, spec.labelEn, spec.metaclass,
      ].some((field) => field?.toLowerCase().includes(keyword)))
      : inView
    // 按 key 排序时取消元类分组：只有全局有序才符合「按属性 key 排序」的语义。
    if (propSort !== 'CATALOG') {
      const sorted = [...matched].sort((a, b) => a.key.localeCompare(b.key, 'en'))
      if (propSort === 'KEY_DESC') {
        sorted.reverse()
      }
      return [{
        code: '__sorted__',
        label: propSort === 'KEY_ASC' ? t('按属性 key 升序') : t('按属性 key 降序'),
        specs: sorted,
      }]
    }
    const groups = new Map<string, PropertySpec[]>()
    for (const spec of matched) {
      const list = groups.get(spec.metaclass)
      if (list) {
        list.push(spec)
      } else {
        groups.set(spec.metaclass, [spec])
      }
    }
    return [...groups.entries()].map(([code, specs]) => ({
      code,
      label: (() => {
        const meta = propCatalog?.metaclasses.find((item) => item.code === code)
        return meta ? pick(meta.label, meta.labelEn) : code
      })(),
      specs,
    }))
  }, [propEntry, propCatalog, propView, propQuery, propSort, locale])
  const propViewCount = (view: PropertyView): number => propEntry?.counts?.[view] ?? 0
  /** 当前档位下实际渲染的属性条数：属性面板底部统计条用它，与「共 N 项」一致。 */
  const propVisibleCount = useMemo(
    () => propGroups.reduce((sum, group) => sum + group.specs.length, 0),
    [propGroups],
  )

  /** 选中元素的出边 / 入边：属性面板「关系」页签据此列连线，点一行即选中该关系。 */
  const selectionRelations = useMemo(() => {
    if (!selected) {
      return { outgoing: [] as Relationship[], incoming: [] as Relationship[] }
    }
    return {
      outgoing: model.relationships.filter((relation) => relation.sourceId === selected.id),
      incoming: model.relationships.filter((relation) => relation.targetId === selected.id),
    }
  }, [selected, model.relationships])

  /** 选中元素在当前图里的记法（坐标 / 尺寸）；不在图内时为 null。 */
  const selectionNotation = useMemo(
    () => (selectedId
      ? model.notations.find(notation => notation.diagramId === activeDiagramId && notation.elementId === selectedId
        && (selectedInstanceId ? notation.id === selectedInstanceId : !isNotationInstance(notation.id))) ?? null
      : null),
    [model.notations, activeDiagramId, selectedId, selectedInstanceId],
  )
  const activeInstanceId = selectionNotation && isNotationInstance(selectionNotation.id) ? selectionNotation.id : null

  /**
   * Where-used：选中对象被哪些图、关系、属性引用。与「关系」页签的出 / 入边不同，
   * 这里回答的是「谁依赖我」——所在图、指向我的关系、引用型属性指到我的对象、所有者。
   * 关系列出包含两端并且引用了该关系的图。属性扫描只在选中对象变化时跑一次。
   */
  const whereUsed = useMemo(() => {
    const target = selected ?? selectedRelation
    if (!target) {
      return null
    }
    const targetId = target.id
    const diagrams = selected
      ? model.diagrams.filter((diagram) => diagram.elementIds.includes(targetId))
      : model.diagrams.filter((diagram) =>
        diagramShowsRelationship(diagram.id, targetId)
        && diagram.elementIds.includes(selectedRelation!.sourceId) && diagram.elementIds.includes(selectedRelation!.targetId))
    const incoming = selected ? model.relationships.filter((relation) => relation.targetId === targetId) : []
    const referrers: { id: string; name: string; kind: 'element' | 'relation'; key: string }[] = []
    const scan = (object: ModelElement | Relationship, kind: 'element' | 'relation') => {
      if (object.id === targetId) {
        return
      }
      for (const [key, value] of Object.entries(object.properties ?? {})) {
        const values = Array.isArray(value) ? value : [value]
        if (values.some((item) => item === targetId)) {
          referrers.push({ id: object.id, name: object.name, kind, key })
        }
      }
    }
    for (const element of model.elements) {
      scan(element, 'element')
    }
    for (const relation of model.relationships) {
      scan(relation, 'relation')
    }
    const owner = selected?.ownerId ? elementById.get(selected.ownerId) ?? null : null
    const endpoints = selectedRelation
      ? [elementById.get(selectedRelation.sourceId), elementById.get(selectedRelation.targetId)]
        .filter((item): item is ModelElement => item !== undefined)
      : []
    const total = diagrams.length + incoming.length + referrers.length + (owner ? 1 : 0) + endpoints.length
    return { diagrams, incoming, referrers, owner, endpoints, total }
  }, [selected, selectedRelation, model.diagrams, model.relationships, model.elements, elementById, diagramShowsRelationship])

  const renderRelationLink = (relation: Relationship, direction: 'out' | 'in') => {
    const otherId = direction === 'out' ? relation.targetId : relation.sourceId
    const other = elementById.get(otherId)
    return (
      <button
        type="button"
        key={`${direction}-${relation.id}`}
        className="rel-link-row"
        title={t('{relation}：{source} → {target}', {
          relation: relationLabel(relation.type),
          source: elementById.get(relation.sourceId)?.name ?? relation.sourceId,
          target: elementById.get(relation.targetId)?.name ?? relation.targetId,
        })}
        onContextMenu={(event) => openReferenceMenu(event, { kind: 'relation', id: relation.id })}
        onClick={() => {
          setSelectedRelationId(relation.id)
          setSelectedId(null)
          setSelectedDiagramId(null)
        }}
      >
        <RelationIcon code={relation.type} size={14} />
        <span className="rel-link-type">{relationLabel(relation.type)}</span>
        <span className="rel-link-other">{other?.name ?? otherId}</span>
      </button>
    )
  }

  // ── 文档标签：图标签切画布，对象标签只切属性窗口的编辑对象 ──
  const activeTabKey = activeViewId
    ? `view:${activeViewId}`
    : selectedId && tabs.some((tab) => tab.kind === 'element' && tab.id === selectedId)
      ? `element:${selectedId}`
      : activeDiagramId
        ? `diagram:${activeDiagramId}`
        : ''

  useLayoutEffect(() => {
    if (!workspaceReady || restoredProject !== activeProjectId) return
    saveWorkspaceTabs(session.user.username, activeProjectId, {
      tabs, active: activeTabKey, diagramId: activeDiagramId, recent: recentDiagrams, jump: diagramJump,
    })
  }, [workspaceReady, restoredProject, session.user.username, activeProjectId,
    tabs, activeTabKey, activeDiagramId, recentDiagrams, diagramJump])

  const jumpToDiagram = useCallback((id: string, mode = diagramJump) => {
    const replace = mode === 'replace' && !activeViewId && activeDiagramId ? `diagram:${activeDiagramId}` : undefined
    setTabs(previous => openDocTab(previous, { kind: 'diagram', id }, replace))
    setActiveDiagramId(id)
    setActiveViewId('')
  }, [activeDiagramId, activeViewId, diagramJump])

  const activateTab = useCallback((tab: DocTab) => {
    if (tab.kind === 'view') {
      setActiveViewId(tab.id as TableViewId)
      return
    }
    setActiveViewId('')
    if (tab.kind === 'diagram') {
      setActiveDiagramId(tab.id)
      setSelectedDiagramId(tab.id)
      setSelectedId(null)
    } else {
      setSelectedId(tab.id)
      setSelectedDiagramId(null)
      setSelectedRelationId(null)
    }
  }, [])

  /** 打开（或复用）一张表格 / 矩阵视图；与图标签并列，切走再切回保留筛选状态。 */
  const openTableView = useCallback((id: TableViewId) => {
    setTabs(previous => openDocTab(previous, { kind: 'view', id }))
    setActiveViewId(id)
    setMenu(null)
  }, [])

  /**
   * 关闭标签：关掉当前标签时按「右邻 → 左邻 → 任一图标签」回退，避免画布突然空白；
   * 对象标签关闭只需放开属性窗口的选择，画布不动。
   */
  const closeTab = (target: DocTab) => {
    const index = tabs.findIndex(tab => tabKey(tab) === tabKey(target))
    if (index < 0 || tabs[index].pinned) return
    const next = tabs.filter((_, position) => position !== index)
    setTabs(next)
    if (target.kind === 'diagram' && target.id === activeDiagramId) {
      setActiveDiagramId(next.find(tab => tab.kind === 'diagram')?.id ?? '')
      setSelectedDiagramId(null)
    }
    if (tabKey(target) !== activeTabKey) return
    if (target.kind === 'element') {
      setSelectedId(null)
      return
    }
    if (target.kind === 'view') {
      setActiveViewId('')
    }
    const fallback = next[index] ?? next[index - 1]
      ?? next.find((tab) => tab.kind === 'view')
      ?? next.find((tab) => tab.kind === 'diagram') ?? null
    if (fallback) {
      activateTab(fallback)
    } else if (target.kind !== 'view') {
      setSelectedDiagramId(null)
    }
  }

  const closeOtherTabs = (keep?: DocTab) => {
    const next = tabs.filter(tab => tab.pinned || (keep && tabKey(tab) === tabKey(keep)))
    const fallback = keep ?? next.find(tab => tabKey(tab) === activeTabKey) ?? next[0]
    setTabs(next)
    if (!next.some(tab => tab.kind === 'diagram' && tab.id === activeDiagramId)) {
      setActiveDiagramId(next.find(tab => tab.kind === 'diagram')?.id ?? '')
      setSelectedDiagramId(null)
    }
    if (fallback) activateTab(fallback)
    else {
      setActiveViewId('')
      setSelectedId(null)
      setSelectedDiagramId(null)
      setSelectedRelationId(null)
    }
  }

  const openTabMenu = (event: ReactMouseEvent, tab: DocTab) => {
    event.preventDefault()
    event.stopPropagation()
    setMenu({
      x: event.clientX,
      y: event.clientY,
      target: { kind: 'tab', id: tabKey(tab) },
    })
  }

  const exitPresentation = useCallback(() => {
    setPresentation(false)
    if (document.fullscreenElement === canvasRef.current) void document.exitFullscreen?.().catch(() => undefined)
  }, [])

  useEffect(() => {
    const onFullscreenChange = () => {
      if (document.fullscreenElement === canvasRef.current) didEnterFullscreen.current = true
      else if (didEnterFullscreen.current) {
        didEnterFullscreen.current = false
        setPresentation(false)
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  /** 属性原始值（未经文本化）：引用型属性在这里拿到的是元素 id 或 id 数组。 */
  const propertyRaw = (spec: PropertySpec): unknown => {
    const target: ModelElement | Relationship | null = selectedRelation ?? selected
    if (!target) {
      return undefined
    }
    return target.properties?.[spec.key]
  }

  const propertyItems = (raw: unknown): string[] => {
    if (Array.isArray(raw)) {
      return raw.map((item) => String(item)).filter((item) => item.trim() !== '')
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
      return [raw.trim()]
    }
    return []
  }

  const referenceIds = (spec: PropertySpec): string[] => propertyItems(propertyRaw(spec))

  /** 字符串列表属性的值：元素名等纯文本数组。 */
  const stringList = (spec: PropertySpec): string[] => {
    const target: ModelElement | Relationship | null = selectedRelation ?? selected
    if (!target) {
      return []
    }
    // stereotypes 是核心成员字段，不在 properties 包里，要单独取。
    if (spec.key === 'stereotypes') {
      return (target.stereotypes ?? []).map((item) => String(item)).filter((item) => item.trim() !== '')
    }
    return propertyItems(propertyRaw(spec))
  }

  /** 属性当前值的文本形式：元素与关系共用，核心字段走各自成员，其余读 properties 包。 */
  const propertyText = (spec: PropertySpec): string => {
    const target: ModelElement | Relationship | null = selectedRelation ?? selected
    if (!target) {
      return ''
    }
    switch (spec.key) {
      case 'name': return target.name ?? ''
      case 'documentation': return target.documentation ?? ''
      case 'stereotypes': return (target.stereotypes ?? []).join(', ')
      case 'xmiId': return selected?.xmiId ?? ''
      case 'taggedValues': return JSON.stringify(target.taggedValues ?? {})
      default: break
    }
    const raw = target.properties?.[spec.key]
    if (raw === undefined || raw === null) {
      return ''
    }
    if (Array.isArray(raw)) {
      return raw.join(', ')
    }
    if (typeof raw === 'object') {
      return JSON.stringify(raw)
    }
    return String(raw)
  }

  /** 派生引用保留对象标识，属性表无需从显示名称反查目标。 */
  const derivedReferences = (key: string): ModelReference[] | undefined => {
    const elements = (...ids: (string | null | undefined)[]): ModelReference[] =>
      ids.flatMap((id) => id ? [{ kind: 'element', id }] : [])
    if (selectedRelation) {
      switch (key) {
        case 'source':
        case 'sourceId': return elements(selectedRelation.sourceId)
        case 'target':
        case 'targetId': return elements(selectedRelation.targetId)
        case 'relatedElement': return elements(...new Set([selectedRelation.sourceId, selectedRelation.targetId]))
        case 'owner':
        case 'ownerId':
        case 'namespace': return elements(selectedRelation.ownerId ?? projectRootId)
        default: return undefined
      }
    }
    if (!selected) return undefined
    const children = childrenByOwner.get(selected.id) ?? extensionChildrenByOwner.get(selected.id) ?? []
    const childrenOfType = (...types: string[]) =>
      elements(...children.filter((child) => types.includes(codeOf(child.type))).map((child) => child.id))
    const owner = selected.ownerId ? elementById.get(selected.ownerId) : undefined
    if (['PORT', 'FLOW_PORT'].includes(codeOf(selected.type)) && (key === 'provided' || key === 'required')) return elements(...portContract(model, selected)[key])
    switch (key) {
      case 'owner':
      case 'ownerId':
      case 'namespace': return elements(selected.ownerId)
      case 'ownedElement':
      case 'ownedMember': return elements(...children.map((child) => child.id))
      case 'ownedPart': return childrenOfType('PART')
      case 'ownedReference': return childrenOfType('REFERENCE_PROPERTY')
      case 'ownedValue': return childrenOfType('VALUE_PROPERTY')
      case 'ownedPort': return childrenOfType('PORT', 'FLOW_PORT')
      case 'ownedConnector': return childrenOfType('CONNECTOR')
      case 'ownedConstraint': return childrenOfType('CONSTRAINT_PROPERTY')
      case 'ownedParameter': return childrenOfType('CONSTRAINT_PARAMETER')
      case 'package': {
        let ancestor = owner
        const visited = new Set([selected.id])
        while (ancestor && !visited.has(ancestor.id)) {
          if (['PACKAGE', 'MODEL', 'MODEL_LIBRARY', 'PROFILE'].includes(codeOf(ancestor.type))) return elements(ancestor.id)
          visited.add(ancestor.id)
          ancestor = ancestor.ownerId ? elementById.get(ancestor.ownerId) : undefined
        }
        return []
      }
      case 'clientDependency':
        return selectionRelations.outgoing
          .filter((relation) => relation.type === 'dependency'
            || DEPENDENCY_METACLASSES.has(relationInfo.get(relation.type)?.metaclass ?? ''))
          .map((relation) => ({ kind: 'relation', id: relation.id }))
      case 'superClass':
        return elements(...selectionRelations.outgoing.filter((relation) => relation.type === 'generalization')
          .map((relation) => relation.targetId)
          .filter((id) => {
            const code = codeOf(elementById.get(id)?.type ?? '')
            return code === 'CLASS' || propCatalog?.types[code]?.metaclasses.includes('CLASS')
          }))
      case 'allocationTarget':
        return elements(...selectionRelations.outgoing.filter((relation) => relation.type === 'allocate').map((relation) => relation.targetId))
      default: return undefined
    }
  }

  /** 计算 / 派生属性在客户端按当前快照实时求值，不落库、不可写。 */
  const derivedText = (key: string): string => {
    if (selectedRelation) {
      const source = model.elements.find((element) => element.id === selectedRelation.sourceId)
      const target = model.elements.find((element) => element.id === selectedRelation.targetId)
      switch (key) {
        case 'id': return selectedRelation.id
        case 'relationshipType': return selectedRelation.type
        case 'qualifiedName':
          return `${source?.name ?? '?'} ⇒ ${target?.name ?? '?'}`
        case 'xmiId': return '—'
        case 'revision': return String(health?.revision ?? model.revision)
        default: return '—'
      }
    }
    if (!selected) {
      return '—'
    }
    switch (key) {
      case 'id': return selected.id
      case 'elementType': return selectedTypeCode ?? selected.type
      case 'xmiId': return selected.xmiId || '—'
      case 'revision': return String(health?.revision ?? model.revision)
      case 'qualifiedName': {
        const names: string[] = []
        let cursor: ModelElement | undefined = selected
        while (cursor) {
          names.unshift(cursor.name)
          const ownerId: string | null = cursor.ownerId
          cursor = ownerId ? model.elements.find((element) => element.id === ownerId) : undefined
        }
        return names.join('::')
      }
      case 'ownedElementCount': return String((childrenByOwner.get(selected.id) ?? []).length)
      case 'descendantCount': return String(descendants(selected.id).length)
      case 'diagramRefCount':
        return String(model.diagrams.filter((diagram) => diagram.elementIds.includes(selected.id)).length)
      case 'relationshipCount':
        return String(model.relationships.filter(
          (relation) => relation.sourceId === selected.id || relation.targetId === selected.id,
        ).length)
      case 'isProjectRoot': return isProjectRoot(selected) ? t('是') : t('否')
      default: return '—'
    }
  }

  /**
   * 属性提交：按注册表声明的值类型转换后走 UPDATE_PROPERTY，
   * 由服务端做规范校验、乐观锁与撤销栈；派生 / 计算属性不会走到这里。
   */
  /**
   * 属性提交：按注册表声明的值类型转换后走 UPDATE_PROPERTY，
   * 由服务端做规范校验、乐观锁与撤销栈；派生 / 计算属性不会走到这里。
   * 返回是否可结束编辑：值未变或已提交为 true，本地校验失败为 false（弹框保持打开）。
   */
  const commitProperty = (spec: PropertySpec, rawInput: string): boolean => {
    if (!propTargetId || !spec.editable) {
      return false
    }
    const raw = rawInput.trim()
    if (raw === propertyText(spec).trim()) {
      return true
    }
    if (raw === '') {
      if (spec.key === 'name') {
        say('名称不能为空')
        return false
      }
      void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, remove: true })
      return true
    }
    // 标记值是 JSON 对象，单独解析，避免把字符串当成对象提交。
    if (spec.key === 'taggedValues') {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not an object')
        }
        void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, value: parsed })
      } catch {
        say('「标记值」需要 JSON 对象，例如 {"owner":"张三"}')
        return false
      }
      return true
    }
    let value: unknown = raw
    switch (spec.kind) {
      case 'BOOLEAN':
        value = raw === 'true'
        break
      case 'INTEGER':
      case 'REAL': {
        const parsed = spec.kind === 'INTEGER' ? Number.parseInt(raw, 10) : Number.parseFloat(raw)
        if (Number.isNaN(parsed)) {
          say('「{label}」需要数字，已忽略本次输入', { label: pick(spec.label, spec.labelEn) })
          return false
        }
        value = parsed
        break
      }
      case 'UNLIMITED_NATURAL': {
        if (raw === '*') {
          value = raw
          break
        }
        const parsed = Number.parseInt(raw, 10)
        if (Number.isNaN(parsed)) {
          say('「{label}」需要自然数或 *，已忽略本次输入', { label: pick(spec.label, spec.labelEn) })
          return false
        }
        value = parsed
        break
      }
      case 'ENUM':
        if (!spec.options.includes(raw)) {
          say('「{label}」只能取：{options}', { label: pick(spec.label, spec.labelEn), options: spec.options.join(' / ') })
          return false
        }
        break
      // 少数 REFERENCE_LIST 指向元模型 / 表达式文本，用逗号分隔的文本框编辑；
      // 服务端对列表型属性一律要求数组，这里先拆再提交。
      case 'REFERENCE_LIST':
      case 'STRING_LIST':
        value = raw.split(',').map((item) => item.trim()).filter((item) => item !== '')
        break
      default:
        break
    }
    void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, value })
    return true
  }

  const referenceDetails = ({ kind, id }: ModelReference, size: number) => {
    if (kind === 'diagram') {
      const diagram = diagramById.get(id)
      return diagram && { name: diagram.name, label: diagramLabel(diagram.kind), icon: <DiagramIcon code={diagram.kind} size={size} /> }
    }
    if (kind === 'relation') {
      const relation = relationById.get(id)
      if (!relation) return undefined
      const label = relationLabel(relation.type)
      return { name: relation.name?.trim() || label, label, icon: <RelationIcon code={relation.type} size={size} /> }
    }
    const element = elementById.get(id)
    return element && { name: element.name, label: typeLabel(element.type), icon: <TypeIcon code={codeOf(element.type)} size={size} /> }
  }

  const openReferenceMenu = (event: ReactMouseEvent, reference: ModelReference, removal?: ReferenceRemoval) => {
    if (referenceDetails(reference, 14)) {
      openMenu(event, { kind: 'reference', objectKind: reference.kind, id: reference.id, removal })
    }
  }

  const renderModelReference = (reference: ModelReference, key: string | number, removal?: ReferenceRemoval): ReactNode => {
    const details = referenceDetails(reference, 14)
    if (!details) {
      return (
        <span className="prop-ref-card missing" key={key} title={reference.id}>
          <span className="prop-ref-missing">{t('未引用的元素')}</span>
          <code className="prop-ref-id">{reference.id}</code>
        </span>
      )
    }
    return (
      <span
        className="prop-ref-card"
        key={key}
        tabIndex={0}
        data-reference-id={reference.id}
        title={`${details.name}（${reference.id}）· ${details.label}｜${t('右键可树上高亮 / 画上高亮')}`}
        onContextMenu={(event) => openReferenceMenu(event, reference, removal)}
      >
        {details.icon}
        <span className="prop-ref-name">{details.name}</span>
        <code className="prop-ref-id">{reference.id}</code>
      </span>
    )
  }

  const renderReferenceCard = (spec: PropertySpec, id: string, index: number, value = id): ReactNode =>
    renderModelReference({ kind: elementById.has(id) ? 'element' : relationById.has(id) ? 'relation'
      : diagramById.has(id) ? 'diagram' : 'element', id }, index,
      canEdit && spec.editable ? { targetId: propTargetId, key: spec.key, index, value } : undefined)

  /**
   * 构造型 chip：构造型属性存的是构造型名，按名解析到通用扩展包里的构造型元素，
   * 于是它同样能以「缩略图 + 名称 + id」呈现，右键即可在模型树上定位。
   * 解析不到（用户自造的构造型名）时退回普通文本。
   */
  const renderStereotypeChip = (
    stereotypeName: string,
    index: number,
    spec?: PropertySpec,
  ): ReactNode => {
    const target = stereotypeByName.get(stereotypeName.trim().toLowerCase())
    if (!target) {
      return <span className="prop-chip-text" key={index}>{stereotypeName}</span>
    }
    return spec ? renderReferenceCard(spec, target.id, index, stereotypeName)
      : renderModelReference({ kind: 'element', id: target.id }, index)
  }

  /**
   * 构造型选择器：列出通用扩展包提供的 SysML / UML 构造型，点击即加入构造型列表。
   *
   * <p>构造型属性的值仍是构造型名（与 XMI 导出保持一致），
   * 但名字背后对应扩展包里的一个真实构造型元素。</p>
   */
  const renderStereotypePicker = (
    onPick: (stereotypeName: string) => void,
    onCancel: () => void = () => setRefPicker(null),
  ): ReactNode => {
    const keyword = refSearch.trim().toLowerCase()
    const candidates = Array.from(stereotypeByName.values())
      .filter((element) => !keyword || element.name.toLowerCase().includes(keyword))
      .sort((a, b) => a.name.localeCompare(b.name))
    return (
      <div className="prop-ref-picker-wrap">
        <div className="prop-ref-search">
          <input
            value={refSearch}
            placeholder={t('按名称过滤')}
            onChange={(event) => setRefSearch(event.target.value)}
          />
          <span className="prop-ref-scope">{t('构造型')}</span>
        </div>
        <div className="prop-ref-picker">
          {candidates.length === 0
            ? <p className="hint">{t('没有匹配的构造型')}</p>
            : candidates.map((element) => (
              <button
                key={element.id}
                type="button"
                className="prop-ref-option"
                onClick={() => onPick(element.name)}
                  onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: element.id })}
              >
                <TypeIcon code={codeOf(element.type)} size={14} />
                <span className="prop-ref-name">{element.name}</span>
                <span className="prop-ref-type">{typeLabel(element.type)}</span>
              </button>
            ))}
        </div>
        <button type="button" className="prop-link" onClick={onCancel}>{t('取消')}</button>
      </div>
    )
  }

  /**
   * 引用选择器：列出可被引用的模型元素（缩略图 + 名称 + 类型），点击即选中。
   *
   * <p>可选元素按全模型列出（与当前图无关），排除自己避免自引用；
   * 若服务端声明了 {@code referenceTarget}（元类引用只列元类、构造型引用只列构造型），
   * 候选就收敛到该类型；顶部保留「直接输入 id」入口——部分规范属性引用的是
   * 模型中尚未建模的实例。</p>
   */
  const renderReferencePicker = (
    spec: PropertySpec,
    onPick: (elementId: string) => void,
    onCancel: () => void = () => setRefPicker(null),
  ): ReactNode => {
    const keyword = refSearch.trim().toLowerCase()
    const candidates = model.elements
      .filter((element) => element.id !== propTargetId)
      .filter((element) => !spec.referenceTarget || codeOf(element.type) === spec.referenceTarget)
      .filter((element) => !keyword || element.name.toLowerCase().includes(keyword))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
    const manualKey = `${propTargetId}:${spec.key}:manual`
    const manual = listDraft[manualKey] ?? ''
    return (
      <div className="prop-ref-picker-wrap">
        <div className="prop-ref-search">
          <input
            value={refSearch}
            placeholder={t('按名称过滤')}
            onChange={(event) => setRefSearch(event.target.value)}
          />
          {spec.referenceTarget && (
            <span className="prop-ref-scope">{typeLabel(spec.referenceTarget)}</span>
          )}
        </div>
        <div className="prop-ref-manual">
          <input
            value={manual}
            placeholder={t('或直接输入元素 id')}
            onChange={(event) => setListDraft((previous) => ({ ...previous, [manualKey]: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                const text = manual.trim()
                if (text) {
                  onPick(text)
                  setListDraft((previous) => ({ ...previous, [manualKey]: '' }))
                }
              }
            }}
          />
          <button
            type="button"
            className="prop-link"
            disabled={!manual.trim()}
            onClick={() => {
              const text = manual.trim()
              if (text) {
                onPick(text)
                setListDraft((previous) => ({ ...previous, [manualKey]: '' }))
              }
            }}
          >{t('添加')}</button>
        </div>
        <div className="prop-ref-picker">
          {candidates.length === 0
            ? <p className="hint">{t('没有可引用的元素')}</p>
            : candidates.map((element) => (
              <button
                key={element.id}
                type="button"
                className="prop-ref-option"
                onClick={() => onPick(element.id)}
                onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: element.id })}
              >
                <TypeIcon code={codeOf(element.type)} size={14} />
                <span className="prop-ref-name">{element.name}</span>
                <span className="prop-ref-type">{typeLabel(element.type)}</span>
              </button>
            ))}
        </div>
        <button type="button" className="prop-link" onClick={onCancel}>{t('取消')}</button>
      </div>
    )
  }

  /**
   * 数组型属性的编辑：chip 标签 + 增删。
   *
   * <p>REFERENCE_LIST 的 chip 显示「缩略图 + 名称」；STRING_LIST 的 chip 显示文本。
   * 每次增删都提交完整的数组值，走同一条 UPDATE_PROPERTY 通道。</p>
   */
  const renderListEditor = (spec: PropertySpec): ReactNode => {
    const isReference = spec.kind === 'REFERENCE_LIST' && spec.referencesElement !== false
    const values = isReference ? referenceIds(spec) : stringList(spec)
    const draftKey = `${propTargetId}:${spec.key}`
    const draft = listDraft[draftKey] ?? ''
    const commitList = (next: string[]) => {
      if (next.length === 0) {
        void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, remove: true })
      } else {
        void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, value: next })
      }
    }
    // 内联输入：直接录入一个值（回车或点「添加」生效）。构造型属性另有选择器，
    // 这里保留输入框是为了录入扩展包之外的自定义构造型名。
    const inlineAdd = (
      <div className="prop-inline-add">
        <input
          value={draft}
          placeholder={t('输入后回车添加')}
          onChange={(event) => setListDraft((previous) => ({ ...previous, [draftKey]: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              const text = draft.trim()
              if (!text) {
                return
              }
              commitList([...values, text])
              setListDraft((previous) => ({ ...previous, [draftKey]: '' }))
            }
          }}
        />
        <button
          type="button"
          className="prop-link"
          disabled={!draft.trim()}
          onClick={() => {
            const text = draft.trim()
            if (!text) {
              return
            }
            commitList([...values, text])
            setListDraft((previous) => ({ ...previous, [draftKey]: '' }))
          }}
        >{t('添加')}</button>
      </div>
    )
    return (
      <div className="prop-list-editor">
        <div className="prop-chips">
          {values.map((value, index) => (
            <span className="prop-chip" key={`${value}:${index}`}>
              {isReference
                ? renderReferenceCard(spec, value, index)
                : spec.key === 'stereotypes'
                  ? renderStereotypeChip(value, index, spec)
                  : <span className="prop-chip-text">{value}</span>}
              <button
                type="button"
                className="prop-chip-x"
                title={t('移除')}
                onClick={() => commitList(values.filter((_, position) => position !== index))}
              >×</button>
            </span>
          ))}
          {values.length === 0 && <span className="prop-chips-empty">{t('空列表')}</span>}
        </div>
          {isReference ? (
            refPicker?.key === spec.key ? (
              renderReferencePicker(spec, (elementId) => {
                commitList([...values, elementId])
                setRefPicker(null)
              })
            ) : (
              <button
                type="button"
                className="prop-link"
                onClick={() => { setRefSearch(''); setRefPicker({ key: spec.key, index: -1 }) }}
              >{t('添加引用')}</button>
            )
          ) : spec.key === 'stereotypes' ? (
            // 构造型：从通用扩展包里挑，输入框仍保留给自造构造型名。
            refPicker?.key === spec.key ? (
              renderStereotypePicker((stereotypeName) => {
                if (!values.includes(stereotypeName)) {
                  commitList([...values, stereotypeName])
                }
                setRefPicker(null)
              })
            ) : (
              <div className="prop-add-row">
                <button
                  type="button"
                  className="prop-link"
                  onClick={() => { setRefSearch(''); setRefPicker({ key: spec.key, index: -1 }) }}
                >{t('选择构造型')}</button>
                {inlineAdd}
              </div>
            )
          ) : (
            inlineAdd
          )}
      </div>
    )
  }

  /** 编辑弹框当前对应的属性定义：切换对象 / 档位后自动失效，避免改错对象。 */
  const propDialogSpec = propDialog && propDialog.targetId === propTargetId
    ? propEntry?.properties.find((item) => item.key === propDialog.key) ?? null
    : null

  // 切换对象 / 档位后，旧弹框对应的属性可能已不在目录里：直接收起，避免改错对象。
  useEffect(() => {
    if (propDialog && !propDialogSpec) {
      setPropDialog(null)
    }
  }, [propDialog, propDialogSpec])

  /** 值类型 → 编辑交互：字符 / 长文本 / 布尔 / 枚举 / 模型引用 / 数组 / JSON。 */
  const propEditorMode = (spec: PropertySpec): PropEditorMode => {
    if (spec.key === 'taggedValues') return 'json'
    switch (spec.kind) {
      case 'BOOLEAN': return 'boolean'
      case 'ENUM': return 'enum'
      case 'TEXT': return 'textarea'
      case 'REFERENCE_LIST': return spec.referencesElement === false ? 'text' : 'list'
      case 'STRING_LIST': return 'list'
      case 'REFERENCE': return spec.referencesElement === false ? 'text' : 'reference'
      default: return 'text'
    }
  }

  /** 弹框是否为「即时提交」型：数组与模型引用的每次增删直接落库，底部只有「完成」。 */
  const propDialogLive = (spec: PropertySpec): boolean =>
    propEditorMode(spec) === 'list' || propEditorMode(spec) === 'reference'

  const closePropDialog = () => {
    setPropDialog(null)
    setRefPicker(null)
    setRefSearch('')
  }

  /** 行尾「⋯」：选中该行并按属性类型准备草稿，再打开编辑弹框。 */
  const openPropDialog = (spec: PropertySpec, targetId = propTargetId, draft = propertyText(spec)) => {
    setPropActiveKey(spec.key)
    setPropDraft(draft)
    setRefSearch('')
    setRefPicker(null)
    setPropDialog({ targetId, key: spec.key })
  }

  /** F2、右键重命名与画布双击都使用名称属性编辑器。 */
  const openNameDialog = (element?: ModelElement) => {
    if ((element?.id ?? propTargetId).startsWith('lib-')) { say('固定共享库的名称只读，请切换共享版本'); return }
    setPropsTab('attrs')
    const entry = element ? propCatalog?.types[codeOf(element.type)] : propEntry
    const spec = entry?.properties.find((item) => item.key === 'name')
    if (spec?.editable && canEdit) {
      openPropDialog(spec, element?.id, element?.name)
    } else if (!canEdit) {
      say('当前角色为只读，无法编辑模型')
    }
  }
  // 右键菜单先切选中对象、下一帧才能拿到它的属性目录，故用 ref 读取最新闭包。
  const openNameDialogRef = useRef(openNameDialog)
  openNameDialogRef.current = openNameDialog

  const applyPropDraft = (spec: PropertySpec) => {
    if (!busy && commitProperty(spec, propDraft)) {
      closePropDialog()
    }
  }

  /** 清除值：名称是模型对象的必填字段，不允许清空（服务端会把 name 置为空串）。 */
  const clearPropValue = (spec: PropertySpec) => {
    if (spec.key === 'name') {
      say('名称不能为空')
      return
    }
    void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, remove: true })
    closePropDialog()
  }

  /** 弹框内按类型分流的编辑控件。 */
  const renderPropDialogEditor = (spec: PropertySpec): ReactNode => {
    const mode = propEditorMode(spec)
    if (mode === 'textarea' || mode === 'json') {
      return (
        <label className="field prop-dlg-field">
          <span>{mode === 'json' ? t('JSON 对象') : t('属性值')}</span>
          <textarea
            autoFocus
            rows={mode === 'json' ? 5 : 7}
            spellCheck={false}
            value={propDraft}
            onChange={(event) => setPropDraft(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                event.preventDefault()
                applyPropDraft(spec)
              }
            }}
          />
          <span className="prop-dlg-hint">
            {mode === 'json'
              ? t('形如 {"owner":"张三","phase":"M0"}；留空表示清除。Ctrl/⌘ + Enter 应用')
              : t('Ctrl/⌘ + Enter 应用，Esc 取消')}
          </span>
        </label>
      )
    }
    if (mode === 'boolean' || mode === 'enum') {
      const options = mode === 'boolean' ? ['true', 'false'] : spec.options
      return (
        <label className="field prop-dlg-field">
          <span>{t('属性值')}</span>
          <select
            autoFocus
            value={propDraft}
            onChange={(event) => setPropDraft(event.target.value)}
          >
            <option value="">{t('未设置')}</option>
            {options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          {mode === 'enum' && spec.options.length > 0 && (
            <span className="prop-dlg-hint">{t('规范允许的取值：{options}', { options: spec.options.join(' / ') })}</span>
          )}
        </label>
      )
    }
    if (mode === 'reference') {
      const current = referenceIds(spec)[0] ?? ''
      return (
        <div className="prop-dlg-reference">
          <div className="prop-dlg-current">
            <span className="prop-dlg-caption">{t('当前值')}</span>
            {current
              ? renderReferenceCard(spec, current, 0)
              : <span className="prop-empty">{t('未设置')}</span>}
          </div>
          {renderReferencePicker(spec, (elementId) => {
            void runCommand('UPDATE_PROPERTY', { id: propTargetId, key: spec.key, value: elementId })
            closePropDialog()
          }, closePropDialog)}
        </div>
      )
    }
    if (mode === 'list') {
      return (
        <div className="prop-dlg-list">
          <p className="prop-dlg-hint">{t('增删立即写入模型，可在撤销栈中回退；点「完成」关闭。')}</p>
          {renderListEditor(spec)}
        </div>
      )
    }
    return (
      <label className="field prop-dlg-field">
        <span>{t('属性值')}</span>
        <input
          autoFocus
          value={propDraft}
          placeholder={t('留空表示清除')}
          spellCheck={false}
          onFocus={spec.key === 'name' ? event => event.currentTarget.select() : undefined}
          onChange={(event) => setPropDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault()
              applyPropDraft(spec)
            }
          }}
        />
        <span className="prop-dlg-hint">
          {t('值类型 {kind} · 属性 key {key}', { kind: spec.kind, key: spec.key })}
          {spec.defaultValue ? t(' · 默认值 {value}', { value: spec.defaultValue }) : ''}
        </span>
      </label>
    )
  }

  /**
   * 属性行的值：只读展示，不再提供行内输入框。
   * 引用型显示元素卡片（右键可树上高亮），数组型显示 chip，其余显示文本。
   */
  const renderPropertyValue = (spec: PropertySpec): ReactNode => {
    const computed = spec.computed || spec.level === 'DERIVED'
    const isReference = (spec.kind === 'REFERENCE' || spec.kind === 'REFERENCE_LIST')
      && spec.referencesElement !== false
    if (isReference) {
      const derived = computed ? derivedReferences(spec.key) : undefined
      const cards = derived
        ? derived.map((reference, index) => renderModelReference(reference, index))
        : referenceIds(spec).map((elementId, index) => renderReferenceCard(spec, elementId, index))
      return cards.length === 0
        ? <span className="prop-empty">—</span>
        : <div className="prop-value-cards">{cards}</div>
    }
    if (computed) return <code className="prop-static">{derivedText(spec.key)}</code>
    if (spec.kind === 'STRING_LIST' || spec.kind === 'REFERENCE_LIST') {
      const values = spec.kind === 'STRING_LIST' ? stringList(spec) : referenceIds(spec)
      return values.length === 0
        ? <span className="prop-empty">—</span>
        : (
          <div className="prop-value-chips">
            {values.map((value, index) => (
              <span className="prop-chip" key={`${value}:${index}`}>
                {spec.key === 'stereotypes'
                  ? renderStereotypeChip(value, index, spec)
                  : <span className="prop-chip-text">{value}</span>}
              </span>
            ))}
          </div>
        )
    }
    const text = propertyText(spec)
    return text.trim()
      ? <span className="prop-static-value" title={text}>{text}</span>
      : <span className="prop-empty">—</span>
  }

  /** 属性行：仿桌面建模器的两列表格，行尾「⋯」是唯一编辑入口。 */
  const renderPropertyRow = (spec: PropertySpec): ReactNode => {
    if (!propTargetId) {
      return null
    }
    // 派生属性本就只读；无编辑权限时全部属性降级为只读。
    const libraryReadOnly = propTargetId.startsWith('lib-')
    const readOnly = !spec.editable || !canEdit || libraryReadOnly
    const readOnlyNote = libraryReadOnly ? ' · 固定共享库只读' : !spec.editable ? t(' · 只读') : (canEdit ? '' : t(' · 当前角色只读'))
    const title = t('{metaclass} · {umlName} · {spec}{readOnly}', {
      metaclass: pick(spec.metaclassLabel, spec.metaclassLabelEn),
      umlName: spec.umlName, spec: spec.spec, readOnly: readOnlyNote,
    })
    const label = pick(spec.label, spec.labelEn)
    return (
      <div
        className={`prop-row${readOnly ? ' readonly' : ''}${propActiveKey === spec.key ? ' active' : ''}`}
        key={spec.key}
        data-prop-key={spec.key}
        data-prop-kind={spec.kind}
        title={title}
        onClick={() => setPropActiveKey(spec.key)}
        onDoubleClick={() => { if (!readOnly) openPropDialog(spec) }}
      >
        <span className="prop-label">
          {label}
          {readOnly && <em>{t('只读')}</em>}
        </span>
        <div className="prop-value">{renderPropertyValue(spec)}</div>
        {readOnly
          ? <span className="prop-more-slot" aria-hidden="true" />
          : (
            <button
              type="button"
              className="prop-more"
              title={t('编辑「{label}」…', { label })}
              aria-label={t('编辑「{label}」…', { label })}
              onClick={(event) => { event.stopPropagation(); openPropDialog(spec) }}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <circle cx="3" cy="7" r="1.25" fill="currentColor" />
                <circle cx="7" cy="7" r="1.25" fill="currentColor" />
                <circle cx="11" cy="7" r="1.25" fill="currentColor" />
              </svg>
            </button>
          )}
      </div>
    )
  }

  const visibleElements = useMemo(() => {
    if (!activeDiagramObj) {
      return model.elements.length <= CANVAS_OVERVIEW_MAX ? model.elements : []
    }
    const ids = new Set(activeDiagramObj.elementIds)
    return model.elements.filter((element) => ids.has(element.id))
  }, [model.elements, activeDiagramObj])

  const legendEntries = useMemo(() => {
    const entries = new Map<string, { label: string; type?: string; ids: string[]; color?: string }>()
    const add = (key: string, label: string, id: string, type?: string) => {
      const entry = entries.get(key)
      if (entry) entry.ids.push(id)
      else entries.set(key, { label, type, ids: [id] })
    }
    for (const element of visibleElements) {
      const type = codeOf(element.type)
      add('type:' + type, typeLabel(type), element.id, type)
      for (const stereotype of new Set(element.stereotypes)) {
        add('stereotype:' + stereotype, `«${elementById.get(stereotype)?.name ?? stereotype}»`, element.id)
      }
    }
    const visibleIds = new Set(visibleElements.map(element => element.id))
    for (const legend of projectStyles.legends ?? []) {
      const ids = legend.members.filter(id => visibleIds.has(id))
      if (ids.length) entries.set('style:' + legend.id, { label: '规则 · ' + legend.name, ids, color: legend.style.fill ?? legend.style.fontColor })
    }
    return entries
  }, [visibleElements, codeOf, typeLabel, elementById, locale, projectStyles])
  const legendMatches = useMemo(() => legendKey ? new Set(legendEntries.get(legendKey)?.ids ?? []) : null, [legendKey, legendEntries])
  const passesLegend = (id: string) => !legendMatches || legendMatches.has(id)
  const legendAllowsRelation = ({ sourceId, targetId }: Relationship) => passesLegend(sourceId) && passesLegend(targetId)

  const baseNotationPositions = useMemo(() => diagramPositions(visibleElements, model.notations, activeDiagramId, nodeSize),
    [visibleElements, model.notations, activeDiagramId, nodeSize])
  const styledPositions = useCallback((values: CanvasPosition[]) => values.map(position => projectStyles.nodes[position.element.id]
    ? { ...position, style: { ...projectStyles.nodes[position.element.id], ...position.style } } : position), [projectStyles])
  const styledBasePositions = useMemo(() => styledPositions(baseNotationPositions), [styledPositions, baseNotationPositions])
  const notationInstances = useMemo(() => diagramNotationInstances(visibleElements, model.notations, activeDiagramId),
    [visibleElements, model.notations, activeDiagramId])
  const symbolTextContext = useMemo(() => ({
    codeOf, typeInfo, childrenByOwner, elementById,
    swimlaneLayout: activeDiagramKind === 'act' ? swimlaneLayoutOf(activeDiagramObj?.style) : undefined,
  }), [codeOf, typeInfo, childrenByOwner, elementById, activeDiagramKind, activeDiagramObj?.style])
  const fitSymbol = useCallback((position: CanvasPosition) =>
    fitDiagramText(activeDiagramKind, styledPositions([position])[0], symbolTextContext),
  [activeDiagramKind, styledPositions, symbolTextContext])
  const fieldGroups = useMemo(() => fieldStacks(activeDiagramKind, styledBasePositions.filter(position =>
    !shapeVariantOf(position.element.type, position.style))), [activeDiagramKind, styledBasePositions])
  const layoutSymbols = useCallback((values: CanvasPosition[]) =>
    layoutDiagramText(activeDiagramKind, compactBddFields(values, fieldGroups, symbolTextContext), symbolTextContext, values),
  [activeDiagramKind, fieldGroups, symbolTextContext])
  const basePositions = useMemo(() => layoutSymbols(styledBasePositions), [styledBasePositions, layoutSymbols])
  const diagramFrozen = activeDiagramObj?.style?.frozen === 'on'
  const canEditCanvas = canEdit && !diagramFrozen
  const positionLocked = useMemo(() => {
    const ids = new Set(model.notations.filter(item => item.diagramId === activeDiagramId
      && !isNotationInstance(item.id) && item.style?.positionLocked === 'on').map(item => item.elementId))
    for (const { header, rows } of fieldGroups) {
      const group = [header, ...rows].map(item => item.element.id)
      if (group.some(id => ids.has(id))) group.forEach(id => ids.add(id))
    }
    return ids
  }, [model.notations, activeDiagramId, fieldGroups])
  const movableSelection = useMemo(() => activeInstanceId ? new Set<string>()
    : new Set([...movableFieldSelection(selectionSet, fieldGroups)].filter(id => !positionLocked.has(id))),
  [activeInstanceId, selectionSet, fieldGroups, positionLocked])

  const canvasScope = JSON.stringify([activeProjectId, activeDiagramId])
  const canvasSaving = pendingCanvasMoves.some(move => move.scope === canvasScope)
  const historyStale = !!health && health.revision < model.revision
  const canUndo = canEdit && !historyPending && (canvasSaving || (!busy && (historyStale || (health?.undoDepth ?? 0) > 0)))
  const canRedo = canEdit && !historyPending && !busy && !canvasSaving && (historyStale || (health?.redoDepth ?? 0) > 0)
  useLayoutEffect(() => {
    setSelectedInstanceId(null)
    cancelAnimationFrame(gestureFrame.current)
    gestureFrame.current = 0
    latestPointer.current = null
    gestureRoutes.current = null
    setDrag(null)
    setShapeResize(null)
    setEdgeDrag(null)
    setLegendOpen(false)
    setLegendFilter(null)
    exitPresentation()
  }, [canvasScope, activeViewId, exitPresentation])
  const pendingGeometry = useMemo(() => {
    const positions: NonNullable<PendingCanvasMove['positions']> = new Map()
    const routes = new Map<string, RoutePoint[]>()
    for (const move of pendingCanvasMoves) {
      if (move.scope !== canvasScope) continue
      move.positions?.forEach((point, id) => positions.set(id, { ...positions.get(id), ...point }))
      move.routes?.forEach((route, id) => routes.set(id, route))
    }
    return { positions, routes }
  }, [canvasScope, pendingCanvasMoves])

  const moving = drag?.moved ? drag : null
  const resizing = shapeResize && shapeResize.rect !== shapeResize.origin ? shapeResize : null
  const nudged = nudge ? movableSelection : null
  const notationPositions = useMemo(() => {
    if (!moving && !resizing && !nudge && !pendingGeometry.positions.size) return baseNotationPositions
    const moves = new Map(pendingGeometry.positions)
    if (moving) {
      moves.set(moving.elementId, { ...moves.get(moving.elementId), x: moving.x, y: moving.y })
      for (const member of moving.group ?? []) {
        moves.set(member.id, {
          ...moves.get(member.id),
          x: clamp(member.originX + moving.x - moving.originX, 0, canvas.maxX),
          y: clamp(member.originY + moving.y - moving.originY, 0, canvas.maxY),
        })
      }
    }
    if (resizing) {
      for (const [id, rect] of resizedNotations(resizing)) moves.set(id, rect)
    }
    return baseNotationPositions.map((position) => {
      const point = moves.get(position.element.id) ?? position
      const nudgeNode = nudge && nudged?.has(position.element.id)
      const x = point.x + (nudgeNode ? nudge.dx : 0)
      const y = point.y + (nudgeNode ? nudge.dy : 0)
      const w = point.w ?? position.w
      const h = point.h ?? position.h
      return x === position.x && y === position.y && w === position.w && h === position.h
        ? position : { ...position, x, y, w, h }
    })
  }, [baseNotationPositions, moving, resizing, nudge, nudged, pendingGeometry.positions, canvas.maxX, canvas.maxY])
  const positions = useMemo(() => notationPositions === baseNotationPositions ? basePositions
    : layoutSymbols(styledPositions(notationPositions)),
    [notationPositions, baseNotationPositions, basePositions, styledPositions, layoutSymbols])

  const currentDiagramRelationships = useMemo(() => model.relationships.filter(relation =>
    diagramShowsRelationship(activeDiagramId, relation.id)),
    [model.relationships, diagramShowsRelationship, activeDiagramId])

  /**
   * 序列图的图面计算：生命线列、消息时间槽、激活条与内容盒。
   * 记法坐标（含未落库的拖动实时值）是唯一输入，缩放/平移/适应窗口都据它取范围。
   */
  const sequenceFor = useCallback((items: CanvasPosition[]) => activeDiagramKind === 'seq'
    ? layoutSequence(items, currentDiagramRelationships, {
        elements: model.elements,
        interactionId: activeDiagramObj?.ownerId ?? null,
        diagramId: activeDiagramId,
        frameStyle,
        edgeStyles: projectStyles.edges,
      })
    : null, [activeDiagramKind, currentDiagramRelationships, model.elements, activeDiagramObj?.ownerId, activeDiagramId, frameStyle, projectStyles.edges])
  const baseSequence = useMemo(() => sequenceFor(basePositions), [sequenceFor, basePositions])
  const seqLayout = useMemo(() => positions === basePositions ? baseSequence : sequenceFor(positions),
    [positions, basePositions, baseSequence, sequenceFor])

  /** 已在图面上按时间槽铺开、不再走通用「对角连线」渲染的消息。 */
  const seqMessageIds = useMemo(
    () => new Set((baseSequence?.messages ?? []).map((message) => message.relation.id)),
    [baseSequence],
  )

  /** 组合片段已画成 UML 片段框，节点层不要再画一个普通方块。 */
  const seqFragmentIds = useMemo(
    () => new Set((seqLayout?.fragments ?? []).map((fragment) => fragment.element.id)),
    [seqLayout],
  )

  /** 生命线表头几何（对齐后的行、统一底边）：renderNode 据此画框与竖线。 */
  const seqLifelineById = useMemo(
    () => new Map((seqLayout?.lifelines ?? []).map((lifeline) => [lifeline.element.id, lifeline])),
    [seqLayout],
  )

  const positionById = useMemo(
    () => new Map(positions.map((item) => [item.element.id, item])),
    [positions],
  )

  const basePositionById = useMemo(() => new Map(basePositions.map(item => [item.element.id, item])), [basePositions])
  const ownershipRelations = useMemo(() => ownershipLinksFor(basePositionById, currentDiagramRelationships),
    [basePositionById, currentDiagramRelationships])
  const basePortLinks = useMemo(() => detachedDiagramPorts(basePositions, basePositionById, ownershipRelations),
    [basePositions, basePositionById, ownershipRelations])
  const portLinks = useMemo(() => positions === basePositions ? basePortLinks : detachedDiagramPorts(positions, positionById, ownershipRelations),
    [positions, basePositions, basePortLinks, positionById, ownershipRelations])

  const baseRoutingNodes = useMemo(() => diagramRoutingNodes(activeDiagramKind, basePositions), [activeDiagramKind, basePositions])
  const libraryTraceTargets = useMemo(() => showLibraryTraces && activeDiagramKind !== 'seq' && libraryTraces?.project === activeProjectId
    ? layoutLibraryTraceTargets(libraryTraces.entries, baseRoutingNodes) : [],
  [showLibraryTraces, activeProjectId, activeDiagramKind, libraryTraces, baseRoutingNodes])
  const routingNodes = useMemo(() => positions === basePositions ? baseRoutingNodes : diagramRoutingNodes(activeDiagramKind, positions),
    [activeDiagramKind, positions, basePositions, baseRoutingNodes])
  const routingById = useMemo(() => new Map(routingNodes.map(node => [node.id, node])), [routingNodes])
  const visibleRelations = useMemo(() => currentDiagramRelationships.filter(relation =>
    basePositionById.has(relation.sourceId) && basePositionById.has(relation.targetId)
    && !seqMessageIds.has(relation.id) && !isLaneMembershipRelation(relation.type, activeDiagramKind)),
    [currentDiagramRelationships, basePositionById, activeDiagramKind, seqMessageIds])
  const diagramEdges = useMemo(() => diagramEdgesFor(visibleRelations, activeDiagramId, baseRoutingNodes, activeDiagramKind),
    [visibleRelations, activeDiagramId, baseRoutingNodes, activeDiagramKind])
  const committedRouting = useMemo(() => ({ nodes: baseRoutingNodes, edges: [...diagramEdges, ...basePortLinks] }),
    [baseRoutingNodes, diagramEdges, basePortLinks])
  const baseRoutes = useDiagramRoutes(canvasScope, committedRouting)
  const movingEdge = edgeDrag?.moved ? edgeDrag : null
  const previewReference = (moving || shapeResize || edgeDrag ? gestureRoutes.current : null) ?? baseRoutes
  const renderedRoutes = useMemo(() => {
    if (routingNodes === baseRoutingNodes && !movingEdge && !pendingGeometry.routes.size) return previewReference.routes
    const edges = diagramEdges.map((edge): DiagramEdge => {
      if (movingEdge?.relationId === edge.id) {
        if (!movingEdge.endpoint) return { ...edge, fixed: movingEdge.points }
        return { ...edge, manual: undefined, sourceAnchor: movingEdge.sourceAnchor, targetAnchor: movingEdge.targetAnchor }
      }
      const fixed = pendingGeometry.routes.get(edge.id)
      return fixed ? { ...edge, fixed } : edge
    })
    return previewDiagramRoutes({ nodes: routingNodes, edges: [...edges, ...portLinks] }, previewReference)
  }, [routingNodes, baseRoutingNodes, movingEdge, pendingGeometry.routes, previewReference, diagramEdges, portLinks])

  const { positions: labelPositions, labels: edgeLabels } = useMemo(() =>
    layoutDiagramRelationLabels(visibleRelations, baseRoutes.routes,
      baseRoutingNodes.filter(node => node.avoid).flatMap(node => [node.footprint ?? node.rect, ...(node.caption ? [node.caption] : [])]),
      activeDiagramId, activeDiagramKind, projectStyles.edges),
  [visibleRelations, baseRoutes.routes, baseRoutingNodes, activeDiagramId, activeDiagramKind, projectStyles.edges])
  const interfaceNamePlacements = useMemo(() => interfaceNamePlacementsOf(basePositionById, baseRoutes.routes, visibleRelations),
    [basePositionById, baseRoutes.routes, visibleRelations])

  /** 适应窗口与导出都需要记法、折线和序列图派生图元的完整范围。 */
  const contentBox = useMemo(() => {
    const symbols = [...positions, ...notationInstances.map(item => fitSymbol(item.position))]
    if (!seqLayout && symbols.length === 0) {
      return null
    }
    const box = seqLayout ? { ...seqLayout.box } : {
      left: Math.min(...symbols.map((item) => item.x)),
      top: Math.min(...symbols.map((item) => item.y)),
      right: Math.max(...symbols.map((item) => item.x + item.w)),
      bottom: Math.max(...symbols.map((item) => item.y + item.h)),
    }
    const include = ({ x, y, w, h }: RouteRect) => {
      box.left = Math.min(box.left, x)
      box.top = Math.min(box.top, y)
      box.right = Math.max(box.right, x + w)
      box.bottom = Math.max(box.bottom, y + h)
    }
    for (const symbol of symbols) {
      const caption = layoutOuterNodeCaption(symbol, interfaceNamePlacements.get(symbol.element.id))
      if (caption) include(caption.bounds)
    }
    for (const { rect } of libraryTraceTargets) {
      box.right = Math.max(box.right, rect.x + rect.w)
      box.bottom = Math.max(box.bottom, rect.y + rect.h)
    }
    for (const route of renderedRoutes.values()) {
      for (const point of route) {
        box.left = Math.min(box.left, point.x)
        box.top = Math.min(box.top, point.y)
        box.right = Math.max(box.right, point.x)
        box.bottom = Math.max(box.bottom, point.y)
      }
    }
    for (const { id, edgeId, route, width, height } of edgeLabels) {
      const point = labelPositions.get(id)
      if (!point || renderedRoutes.get(edgeId ?? id) !== route) continue
      include({ x: point.x - width / 2, y: point.y - height / 2, w: width, h: height })
    }
    return box
  }, [positions, notationInstances, fitSymbol, renderedRoutes, seqLayout, edgeLabels, labelPositions, libraryTraceTargets, interfaceNamePlacements])

  const savedFrame = useMemo(() => fixedFrameOf(frameStyle), [frameStyle])

  /** 图框使用作者保存的边界，旧图沿用按内容计算的边界。 */
  const diagramFrame = useMemo(() => {
    // 序列图的 sd 图框本身就是图框（UML 只画一层），再套一层通用框会变成双层嵌套。
    if (!frameEnabled || !activeDiagramObj || seqLayout?.frame) {
      return null
    }
    const margin = FRAME_MARGIN
    const notch = FRAME_NOTCH
    const box = contentBox ?? {
      left: margin * 2, top: margin * 2 + FRAME_HEADER_H,
      right: Math.max(margin * 2 + 160, canvas.width - margin * 2),
      bottom: Math.max(margin * 2 + FRAME_HEADER_H + 80, canvas.height - margin * 2),
    }
    const x = Math.round(box.left - margin)
    const w = Math.round(box.right - box.left + margin * 2)
    const kindColor = colorOr(frameStyle, 'frameKindColor', FRAME_KIND_COLORS[activeDiagramKind] ?? '#1890ff')
    const border = colorOr(frameStyle, 'frameBorder', '#1c2430')
    const borderW = numberValue(frameStyle, 'frameBorderWidth', 1)
    const titleColor = colorOr(frameStyle, 'frameText', '#1c2430')
    const nameSize = Math.min(18, numberValue(frameStyle, 'frameFontSize', 12.5))
    const kindSize = Math.max(8, nameSize - 2)
    const kindLabel = activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : activeDiagramKind
    const kindLine = `${activeDiagramKind}  ${kindLabel}`
    const host = activeDiagramObj.ownerId && activeDiagramObj.ownerId !== 'model-root'
      ? model.elements.find((element) => element.id === activeDiagramObj.ownerId)?.name
      : null
    const defaultTitle = host
      ? `${kindLabel} [${host} [${activeDiagramObj.name}]]`
      : `${kindLabel} [${activeDiagramObj.name}]`
    // 自定义图类型可以给图框标题模板（{图种} / {宿主} / {图名}），优先于规范三段式，
    // 但仍低于样式面板里手改的标题（图框样式是最后一公里）。
    const customTemplate = activeDiagramObj.customTypeId
      ? customization?.diagramTypes.find((item) => item.id === activeDiagramObj.customTypeId)?.frameTitle?.trim()
      : ''
    const templated = customTemplate
      ? customTemplate
        .replace(/\{图种\}/g, kindLabel)
        .replace(/\{宿主\}/g, host ?? '')
        .replace(/\{图名\}/g, activeDiagramObj.name)
      : ''
    const name = frameStyle.frameTitle?.trim()
      ? frameStyle.frameTitle
      : templated || defaultTitle
    const headingFor = (width: number) => {
      const labelWidth = Math.min(720, width - 24 - notch)
      const kindCaption = layoutLabel(kindLine, labelWidth, kindSize)
      const caption = layoutLabel(name, labelWidth, nameSize)
      return { kindCaption, caption, headerH: Math.max(FRAME_HEADER_H, kindCaption.height + caption.height + 12),
        headerW: Math.min(width, Math.ceil(Math.max(160, kindCaption.width + 24 + notch, caption.width + 24 + notch))) }
    }
    const fittedHeading = headingFor(Math.max(240 + 24 + notch, w))
    const fit = { x, y: Math.round(box.top - margin - fittedHeading.headerH), w: Math.max(w, fittedHeading.headerW),
      h: Math.round(box.bottom - box.top + margin * 2 + fittedHeading.headerH) }
    const heading = savedFrame ? headingFor(savedFrame.w) : fittedHeading
    return { ...(savedFrame ?? fit), fit, ...heading, notch, name, kindColor, border, borderW, titleColor, kindSize, nameSize }
  }, [frameEnabled, activeDiagramObj, activeDiagramKind, activeSpec, contentBox, canvas.width, canvas.height, frameStyle, savedFrame, model.elements, locale, seqLayout, customization])

  const fittedFrame = seqLayout?.frame?.fit ?? diagramFrame?.fit
  const drawingBounds: FrameBox | null = useMemo(() => diagramFrame
    ? includeFrame(contentBox, diagramFrame, diagramFrame.headerH) : contentBox, [diagramFrame, contentBox])
  const frameOverflow = !!(contentBox && savedFrame && contentOutsideFrame(contentBox, savedFrame))

  /**
   * 适应窗口：把当前图的内容包围盒整体缩进视口。
   * 原来只是「回到 100% 并归零平移」，自动排布把图铺到几千单位宽之后那样等于什么都没做。
   */
  const fitCanvas = useCallback(() => {
    if (!drawingBounds) {
      setZoom(1)
      setPan({ x: 0, y: 0 })
      return
    }
    const { left, top, right, bottom } = drawingBounds
    const width = Math.max(right - left, 1)
    const height = Math.max(bottom - top, 1)
    const padding = Math.min(FIT_PADDING, viewportWidth / 8, viewportHeight / 8)
    const next = clamp(Math.min((viewportWidth - 2 * padding) / width, (viewportHeight - 2 * padding) / height), ZOOM_MIN, 1)
    setZoom(next)
    setPan({ x: left - (viewportWidth / next - width) / 2, y: top - padding / next })
  }, [drawingBounds, viewportWidth, viewportHeight])

  const fittedLibraryTraceScope = useRef('')
  useLayoutEffect(() => {
    if (!showLibraryTraces) {
      fittedLibraryTraceScope.current = ''
      return
    }
    if (!libraryTraceTargets.length || fittedLibraryTraceScope.current === canvasScope) return
    fittedLibraryTraceScope.current = canvasScope
    fitCanvas()
  }, [canvasScope, fitCanvas, libraryTraceTargets.length, showLibraryTraces])

  const enterPresentation = () => {
    if (!activeDiagramObj || activeViewId || busy) return
    setMenubarOpen(null)
    setMenu(null)
    setQuickMenu(null)
    closeSearch()
    setLegendOpen(false)
    setRelationTool(null)
    setRelationSource(null)
    setMarquee(null)
    setDrag(null)
    setShapeResize(null)
    setEdgeDrag(null)
    setSeqDrag(null)
    if (nudgeTimer.current !== null) window.clearTimeout(nudgeTimer.current)
    nudgeTimer.current = null
    setNudge(null)
    selectCanvasPicks([])
    setPresentation(true)
    void canvasRef.current?.requestFullscreen?.().catch(() => undefined)
  }

  useLayoutEffect(() => {
    if (presentation) fitCanvas()
  }, [presentation, fitCanvas])

  // 排布写完坐标才缩放：模型是异步刷回来的，先立个牌子，等新记法渲染出来再适应窗口。
  const fitAfterLayout = useRef(false)
  useLayoutEffect(() => {
    if (!fitAfterLayout.current) {
      return
    }
    fitAfterLayout.current = false
    fitCanvas()
  }, [model.notations, fitCanvas])

  // A diagram opens at its own bounds. Focus actions can explicitly position the next view.
  const positionedDiagram = useRef('')
  useLayoutEffect(() => {
    if (!activeDiagramObj || activeViewId || !viewportSize || modelProjectRef.current !== activeProjectId) return
    const key = JSON.stringify([activeProjectId, activeDiagramId])
    if (positionedDiagram.current === key) return
    positionedDiagram.current = key
    fitCanvas()
  }, [activeProjectId, activeDiagramId, activeDiagramObj, activeViewId, viewportSize, fitCanvas])

  /** 图形位置和自动走线一同写入，撤销时还原整张图。 */
  const runAutoLayout = async (strategy: LayoutChoice, scope: LayoutScope, swimlane?: SwimlaneChange) => {
    if (busyCountRef.current > 0) return
    setLayoutDialog(null)
    beginBusy()
    say('正在计算自动排布…')
    const snapshot = model
    const projectId = activeProjectId
    const bounds = { maxX: canvas.maxX, maxY: canvas.maxY }
    let engine: ReturnType<typeof import('./elkLayout').createLayeredLayout> | undefined
    try {
      const targets = scope !== 'all' ? (activeDiagramObj ? [activeDiagramObj] : []) : snapshot.diagrams
      const diagramStyle = swimlane && activeDiagramObj && swimlane.layout !== swimlaneLayoutOf(activeDiagramObj.style)
        ? { diagramId: activeDiagramObj.id, style: { swimlaneLayout: swimlane.layout } } : undefined
      const elementsById = new Map(snapshot.elements.map((item) => [item.id, item]))
      const notationBy = new Map(snapshot.notations.filter(item => !isNotationInstance(item.id)).map((item) => [`${item.diagramId}|${item.elementId}`, item]))
      const batches: { items: Record<string, unknown>[]; routes: Record<string, unknown>[] }[] = []
      let batch: typeof batches[number] = { items: [], routes: [] }
      let moved = 0
      let routed = 0
      let skipped = 0
      for (const diagram of targets) {
        if (diagram.style?.frozen === 'on' || isScheduleDiagram(diagram) || isLayoutImmutable(diagram.kind)) {
          skipped += 1
          continue
        }
        const elements = diagram.elementIds
          .map((id) => elementsById.get(id))
          .filter((item): item is ModelElement => item !== undefined)
        if (elements.length === 0) continue
        const ids = new Set(elements.map((item) => item.id))
        const relationships = snapshot.relationships.filter((item) => diagramShowsRelationship(diagram.id, item.id)
          && ids.has(item.sourceId) && ids.has(item.targetId))
        const layoutContext = { ...symbolTextContext, elementById: elementsById,
          swimlaneLayout: swimlane?.layout ?? swimlaneLayoutOf(diagram.style) }
        const rawSizeOf = (elementId: string) => {
          const glyph = controlSizeOf(elementsById.get(elementId)?.type ?? '')
          if (glyph) return glyph
          const notation = notationBy.get(`${diagram.id}|${elementId}`)
          return { w: notation?.width ?? nodeSize.width, h: notation?.height ?? nodeSize.height }
        }
        const sizeOf = (elementId: string) => {
          const size = rawSizeOf(elementId)
          const element = elementsById.get(elementId)
          if (!element) return size
          const notation = notationBy.get(`${diagram.id}|${elementId}`)
          const style = { ...projectStyles.nodes[elementId], ...nodeNotationStyle(element.type, notation?.style ?? {}) }
          return fitDiagramText(diagram.kind, { x: 0, y: 0, ...size, element, style }, layoutContext)
        }
        const originalInput: LayoutInput = {
          diagramKind: diagram.kind,
          elements,
          relationships,
          bounds,
          nodeSize,
          sizeOf,
          strategy: strategy === 'spaced' ? undefined : strategy,
          direction: layoutDirection,
          nameOrder: layoutNameOrder,
          swimlaneLayout: swimlane?.layout ?? swimlaneLayoutOf(diagram.style),
          swimlaneColumns: new Set(elements.filter(element => isPartitionType(element.type)
            && (swimlane?.axis?.id === element.id ? swimlane.axis.value
              : notationBy.get(`${diagram.id}|${element.id}`)?.style?.swimlaneAxis) === 'column').map(element => element.id)),
        }
        const stacks = fieldStacks(diagram.kind, elements.flatMap((element) => {
          const notation = notationBy.get(`${diagram.id}|${element.id}`)
          return notation && !shapeVariantOf(element.type, notation.style)
            ? [{ element, x: notation.x, y: notation.y, ...rawSizeOf(element.id) }] : []
        }))
        const originals = new Map(elements.flatMap(element => {
          const notation = notationBy.get(diagram.id + "|" + element.id)
          return notation ? [[element.id, { x: notation.x, y: notation.y, ...sizeOf(element.id) }] as const] : []
        }))
        const locked = new Set(elements.filter(element =>
          notationBy.get(diagram.id + "|" + element.id)?.style?.positionLocked === 'on').map(element => element.id))
        for (const { header, rows } of stacks) {
          const group = [header, ...rows].map(item => item.element.id)
          if (group.some(id => locked.has(id))) group.forEach(id => locked.add(id))
        }
        const partial = scope === 'selection' || locked.size > 0
        const eligible = scope === 'selection' ? movableSelection : ids
        const hasSwimlanes = elements.some(element => isPartitionType(element.type))
        const laneSelection = partial && hasSwimlanes
        const movingIds = new Set(elements.filter(element => eligible.has(element.id) && !locked.has(element.id)
          && (!laneSelection || !isPartitionType(element.type))).map(element => element.id))
        if (partial && !movingIds.size) {
          skipped += 1
          continue
        }
        const { input, expand } = fieldStackLayout(partial ? {
          ...originalInput, elements: elements.filter(element => movingIds.has(element.id)),
        } : originalInput, stacks.filter(stack => !partial || movingIds.has(stack.header.element.id)))
        const lanePlacements = laneSelection ? layoutSelectedSwimlanes(originalInput, originals, movingIds) : null
        if ((laneSelection && !lanePlacements) || (strategy === 'spaced' && hasSwimlanes && !laneSelection)) {
          skipped += 1
          continue
        }
        const layered = strategy === 'auto' || strategy === 'layered'
        const hierarchy = layered && !hasSwimlanes ? layoutHierarchy(input, originals) : null
        const specialized = hierarchy ?? (layered && diagram.kind === 'uc' ? layoutUseCases(input) : null)
        if (layered && !specialized && !hasSwimlanes && !engine) {
          const { createLayeredLayout } = await import('./elkLayout')
          engine = createLayeredLayout()
        }
        const result = layered && !specialized && !hasSwimlanes && engine ? await engine.layout(input) : null
        const stackHeaders = new Set(stacks.map(stack => stack.header.element.id))
        const units = lanePlacements ?? (strategy === 'spaced' ? spreadDiagram(input.elements.map((element, index) => {
          const id = element.id
          const notation = notationBy.get(`${diagram.id}|${id}`)
          const size = input.sizeOf?.(id) ?? sizeOf(id)
          const style = { ...projectStyles.nodes[id], ...notation?.style }
          const members = shapeOf(element.type) === 'block' && !stackHeaders.has(id) && !shapeVariantOf(element.type, style)
            ? blockMemberRows(element, childrenByOwner, elementsById, style.compartments) : []
          const height = members.length ? Math.max(size.h, blockMemberSize(element.name, members, style).h) : undefined
          return { id, x: notation?.x ?? 36 + (index % 3) * 196,
            y: notation?.y ?? 36 + Math.floor(index / 3) * 128, ...size, height }
        }), bounds) : specialized ?? result?.placements ?? autoLayout(input).placements)
        if (units.length !== input.elements.length || hasLayoutOverlap(units, (id) => input.sizeOf?.(id) ?? sizeOf(id), hasSwimlanes)) {
          skipped += 1
          continue
        }
        const placements = lanePlacements ?? (partial
          ? placePartialLayout(expand(units), originals, [...originals].filter(([id]) => !movingIds.has(id)).map(([, rect]) => rect),
            sizeOf, bounds)
          : expand(units))
        if (!placements) {
          skipped += 1
          continue
        }
        const allPlacements = partial ? [...placements, ...[...originals]
          .filter(([id]) => !movingIds.has(id)).map(([elementId, rect]) => ({ elementId, ...rect }))] : placements

        const items = placements.flatMap((placement) => {
          const notation = notationBy.get(`${diagram.id}|${placement.elementId}`)
          const type = elementsById.get(placement.elementId)?.type ?? ''
          const glyph = controlSizeOf(type)
          const width = glyph?.w ?? (isPartitionType(type) ? placement.w : notation?.width) ?? placement.w
          const height = glyph?.h ?? (isPartitionType(type) ? placement.h : notation?.height) ?? placement.h
          const style = { ...notation?.style,
            ...(swimlane?.axis?.id === placement.elementId ? { swimlaneAxis: swimlane.axis.value } : {}) }
          if (swimlane?.axis?.id !== placement.elementId && notation && Math.abs(notation.x - placement.x) < 0.01
            && Math.abs(notation.y - placement.y) < 0.01
            && (width === undefined || Math.abs(notation.width - width) < 0.01)
            && (height === undefined || Math.abs(notation.height - height) < 0.01)) return []
          return [{
            diagramId: diagram.id,
            elementId: placement.elementId,
            x: placement.x,
            y: placement.y,
            ...(width !== undefined ? { width } : {}),
            ...(height !== undefined ? { height } : {}),
            style,
          }]
        })

        let plannedRoutes = result?.routes
        const routeAfterLayout = ['pkg', 'req', 'act', 'stm'].includes(diagram.kind)
        if (partial || ((stacks.length || hierarchy || routeAfterLayout) && strategy !== 'spaced')) {
          const rawPositions = allPlacements.map((placement) => {
            const element = elementsById.get(placement.elementId)!
            const size = sizeOf(element.id)
            return { element, x: placement.x, y: placement.y, w: placement.w ?? size.w, h: placement.h ?? size.h,
              style: notationBy.get(`${diagram.id}|${element.id}`)?.style ?? {} }
          })
          const styled = styledPositions(rawPositions)
          const compact = compactBddFields(styled, fieldStacks(diagram.kind, styled), layoutContext)
          const positions = layoutDiagramText(diagram.kind, compact, layoutContext, styled)
          const nodes = diagramRoutingNodes(diagram.kind, positions)
          const byId = new Map(nodes.map((node) => [node.id, node]))
          const visible = relationships.filter(relation => !isLaneMembershipRelation(relation.type, diagram.kind))
          const edges = diagramEdgesFor(visible, diagram.id, nodes, diagram.kind)
            .map(edge => ({ ...edge, cached: stacks.length ? undefined : result?.routes.get(edge.id) }))
          const routedEdges = routeDiagramEdges(nodes, edges)
          plannedRoutes = new Map(edges.flatMap((edge) => {
            const points = routedEdges.get(edge.id)
            if (!points || points === edge.manual || points.length > 256
              || points.some(({ x, y }) => x < 0 || y < 0 || x > bounds.maxX || y > bounds.maxY)
              || !routeClearsObstacles(points, byId.get(edge.sourceId)!, byId.get(edge.targetId)!, nodes)) return []
            return [[edge.id, points]]
          }))
        }
        const routes = relationships.flatMap<Record<string, unknown>>((relation) => {
          if (partial && !movingIds.has(relation.sourceId) && !movingIds.has(relation.targetId)) return []
          const before = readLayoutRoute(relation.properties, diagram.id)
          const points = plannedRoutes?.get(relation.id)
          const entry = { diagramId: diagram.id, relationId: relation.id }
          if (!points) return before ? [{ ...entry, remove: true }] : []
          if (before?.length === points.length && before.every((point, i) =>
            point.x === points[i].x && point.y === points[i].y)) return []
          return [{ ...entry, points }]
        })
        if (items.length > LAYOUT_BATCH_MAX || routes.length > LAYOUT_BATCH_MAX) {
          skipped += 1
          continue
        }
        if (batch.items.length + items.length > LAYOUT_BATCH_MAX
          || batch.routes.length + routes.length > LAYOUT_BATCH_MAX) {
          batches.push(batch)
          batch = { items: [], routes: [] }
        }
        batch.items.push(...items)
        batch.routes.push(...routes)
        moved += items.length
        routed += routes.length
      }
      if (batch.items.length || batch.routes.length || (diagramStyle && skipped === 0)) batches.push(batch)
      if (batches.length === 0) {
        say(skipped ? '没有可应用的排布结果 · 跳过 {skipped} 张图' : '图形与连线已符合排布结果', { skipped })
        return
      }
      let expectedRevision = snapshot.revision
      for (const payload of batches) {
        if (modelProjectRef.current !== projectId) return
        fitAfterLayout.current = payload.items.some((item) => item.diagramId === activeDiagramId)
          || payload.routes.some((item) => item.diagramId === activeDiagramId)
        const done = await runCommandDeferred('SET_NOTATIONS', () => {
          if (revisionRef.current !== expectedRevision) {
            throw new Error(t('排布期间模型已更新，请重新排布'))
          }
          return diagramStyle ? { ...payload, diagramStyle } : payload
        })
        if (!done) {
          fitAfterLayout.current = false
          return
        }
        expectedRevision = revisionRef.current
      }
      say('自动排布：{count} 个记法已重排 · {routes} 条连线已更新 · 跳过 {skipped} 张图', {
        count: moved, routes: routed, skipped,
      })
    } catch (error) {
      say('自动排布失败：{error}', { error: errorMessage(error) })
    } finally {
      engine?.close()
      endBusy()
    }
  }

  // 泳道自动归位：打开含活动分区的图时，若泳道仍是默认尺寸（尚未排布），自动跑一次
  // 泳道排布让动作回到泳道内；已排布或手动调过尺寸的图不碰，每张图每次会话只触发一次。
  const swimlaneAutoApplied = useRef(new Set<string>())
  useEffect(() => {
    const diagram = activeDiagramObj
    if (!diagram || busy || !canEdit || swimlaneAutoApplied.current.has(diagram.id)) {
      return
    }
    const partitions = diagram.elementIds
      .map((id) => elementById.get(id))
      .filter((element): element is ModelElement => element !== undefined && isPartitionType(element.type))
    if (partitions.length === 0) {
      return
    }
    const notationByElement = new Map(
      model.notations.filter((item) => item.diagramId === diagram.id).map((item) => [item.elementId, item]),
    )
    const unarranged = partitions.every((element) => {
      const notation = notationByElement.get(element.id)
      return !notation || (notation.width === nodeSize.width && notation.height === nodeSize.height)
    })
    if (!unarranged) {
      return
    }
    swimlaneAutoApplied.current.add(diagram.id)
    void runAutoLayout('auto', 'diagram')
  }, [activeDiagramObj, model.notations, elementById, nodeSize, busy, canEdit])

  /**
   * 华望 propertyMenu 的语义：给定宿主元素，取元模型允许包含的子元素类型。
   * 新建对话框与画布「+」菜单共用同一份服务端 containment 规则，避免两处候选漂移。
   */
  const childOptionsFor = useCallback((ownerId: string | null): ElementTypeInfo[] => {
    if (!containment) {
      return []
    }
    if (ownerId === null) {
      return containment.rootTypes
        .map((code) => typeInfo.get(code))
        .filter((item): item is ElementTypeInfo => item !== undefined)
    }
    const parent = model.elements.find((element) => element.id === ownerId)
    if (!parent) {
      return []
    }
    const rule = containment.rules.find(
      (item) => item.parent.toLowerCase() === parent.type.toLowerCase(),
    )
    return rule?.children ?? []
  }, [containment, model.elements, typeInfo])

  const createOptions = useMemo<ElementTypeInfo[]>(
    () => (createDialog ? childOptionsFor(createDialog.ownerId) : []),
    [createDialog, childOptionsFor],
  )

  /**
   * 华望式新建元素弹窗的四段分组：服务端仍决定「能建什么」，前端只按类型语义
   * 做展示分组与过滤（对应华望 getCanCreateChildTypes 返回的 tag 字段）。
   */
  const createGroups = useMemo(() => {
    const keyword = createQuery.trim().toLowerCase()
    const options = createOptions.filter((item) => (
      !keyword
      || `${item.label} ${item.labelEn ?? ''} ${item.code} ${item.uml} ${item.stereotype}`.toLowerCase().includes(keyword)
    ))
    const bucketOf = (item: ElementTypeInfo): number => {
      const code = `${item.code} ${item.uml} ${item.stereotype}`.toLowerCase()
      if (/fme|fault|failure|hazard|risk|reliab|safety|安全|可靠|故障|风险/.test(code)) return 1
      if (/requirement|需求|functionalrequirement|performancerequirement|interfacerequirement/.test(code)
        && !/^requirement$/i.test(item.uml)) return 3
      if (/^(package|block|requirement|activity|usecase|actor|component|interface|class|diagramtype|tagdefinition|profile|metaclass|stereotype)$/i.test(item.uml)) return 0
      if (/block|part|port|connector|item|flow|state|activity|action|operation|property|module|模块|部件|端口/.test(code)) return 2
      return 0
    }
    const names = ['常用元素', '安全和可靠性', '其他模块', '其他需求']
    const namesEn = ['Common Elements', 'Security and Reliability', 'Other Blocks', 'Other Requirements']
    return names.map((name, index) => ({
      name,
      nameEn: namesEn[index],
      items: options.filter((item) => bucketOf(item) === index),
    })).filter((group) => group.items.length > 0)
  }, [createOptions, createQuery])

  /** 「+」浮层的子元素候选：与新建对话框同源的 containment 规则，按华望四段分组（无搜索框）。 */
  const quickChildGroups = useMemo(() => {
    if (!quickMenu || quickMenu.mode !== 'child') {
      return []
    }
    const options = childOptionsFor(quickMenu.targetId)
    const preferred = options.filter(type => (activeDiagramKind === 'bdd' && ['VALUE_PROPERTY', 'PART', 'PROPERTY'].includes(type.code))
      || (activeDiagramKind === 'ibd' && ['PORT', 'FLOW_PORT', 'PART'].includes(type.code))
      || (activeDiagramKind === 'act' && ['OPAQUE_ACTION', 'ACTION', 'ACTIVITY_PARTITION'].includes(type.code)))
    const bucketOf = (item: ElementTypeInfo): number => {
      const code = `${item.code} ${item.uml} ${item.stereotype}`.toLowerCase()
      if (/fme|fault|failure|hazard|risk|reliab|safety|安全|可靠|故障|风险/.test(code)) return 1
      if (/requirement|需求|functionalrequirement|performancerequirement|interfacerequirement/.test(code)
        && !/^requirement$/i.test(item.uml)) return 3
      if (/^(package|block|requirement|activity|usecase|actor|component|interface|class|diagramtype|tagdefinition|profile|metaclass|stereotype)$/i.test(item.uml)) return 0
      if (/block|part|port|connector|item|flow|state|activity|action|operation|property|module|模块|部件|端口/.test(code)) return 2
      return 0
    }
    const names = ['常用元素', '安全和可靠性', '其他模块', '其他需求']
    const namesEn = ['Common Elements', 'Security and Reliability', 'Other Blocks', 'Other Requirements']
    return [{ name: '图种常用', nameEn: 'Common for this diagram', items: preferred },
      ...names.map((name, index) => ({
        name, nameEn: namesEn[index],
        items: options.filter(item => !preferred.includes(item) && bucketOf(item) === index),
      }))].filter(group => group.items.length > 0)
  }, [quickMenu, childOptionsFor, activeDiagramKind])

  const canJoinDiagram = activeSpec?.allowedTypes.includes(createType) ?? false

  useEffect(() => {
    if (!createDialog || createOptions.length === 0) {
      return
    }
    if (createOptions.some((item) => item.code === createType)) {
      return
    }
    const first = createOptions[0]
    setCreateType(first.code)
    setCreateName(t('新建{label} {count}', { label: pick(first.label, first.labelEn), count: model.elements.length + 1 }))
    setCreateStereotype(first.stereotype)
  }, [createDialog, createOptions, createType, model.elements.length])

  /**
   * 把一个写操作挂进全局串行队列。
   *
   * <p>队列在「出队那一刻」才执行任务体，因此任务体里读到的 revisionRef.current
   * 一定是前一条命令落地后的最新版本号 —— 这正是消除 409 与静默丢写的关键。</p>
   *
   * <p>失败不阻断队列：后一条命令照常执行（此时它会拿到刷新后的 revision）。</p>
   *
   * <p>换项目时队列里待发的命令要丢弃：命令走的是「当前项目」请求头，
   * 排队期间用户切了项目，再发出去就打到新项目上去了。</p>
   *
   * <p>忙标志在这里统一计数：从入队起算，到任务体结束（含被丢弃）为止。
   * 只在执行期计数的话，排队等待的那段时间界面会显示空闲。</p>
   */
  const enqueueWrite = useCallback(<T,>(task: () => Promise<T>): Promise<T | undefined> => {
    const projectAtEnqueue = getProjectId()
    beginBusy()
    const run = async (): Promise<T | undefined> => {
      try {
        if (getProjectId() !== projectAtEnqueue) {
          // 项目已切换：这条命令属于旧项目，丢弃而不是打到新项目上。
          return undefined
        }
        return await task()
      } finally {
        endBusy()
      }
    }
    const result = commandQueueRef.current.then(run, run)
    // 队列尾永远保持 resolved：某条命令抛错不能让后面的写操作全部卡死。
    commandQueueRef.current = result.then(() => undefined, () => undefined)
    return result
  }, [beginBusy, endBusy])

  /**
   * 发一条写命令；载荷在**出队那一刻**才构造。
   *
   * <p>需要「读最新状态再算载荷」的写操作必须走这里：载荷在入队时构造的话，
   * 用的可能是上一条命令落地前的旧值。样式命令在这里过滤已经生效的修改。</p>
   */
  const runCommandDeferred = async (
    type: string,
    buildPayload: () => Record<string, unknown> | null,
  ): Promise<boolean> => {
    if (!canEdit) {
      say('当前角色为只读，无法编辑模型')
      return false
    }
    // 项目切换时被丢弃的命令返回 undefined：视为失败（没写成）。
    const applied = await enqueueWrite(async () => {
      let attempt: CommandRequest | null = null
      try {
        // baseRevision 必须在出队时取：入队时取的可能是上一条命令落地前的旧版本号。
        const baseRevision = revisionRef.current
        const payload = buildPayload()
        if (!payload) return true
        attempt = {
          type,
          payload,
          baseRevision,
          clientCmdId: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }
        const patch = await postCommand(attempt)
        revisionRef.current = patch.revision
        say('已应用 rev {revision} · {count} 个对象受影响 · 校验：{delta}', { revision: patch.revision, count: patch.affectedIds.length, delta: patch.validationDelta })
        await applyLocalPatch(patch, baseRevision)
        return true
      } catch (error) {
        let draft = ''
        if (attempt && (error instanceof TypeError || error instanceof ApiError && ([401, 403, 409, 423].includes(error.status) || error.status >= 500))) {
          try { saveCommandDraft(activeProjectId, session.user.username, getCommandSession(), attempt, errorMessage(error)); draft = '；待提交内容已保存在工程工具的草稿中' }
          catch (storageError) { draft = '；草稿保存失败：' + errorMessage(storageError) }
        }
        say('操作失败：{error}', { error: errorMessage(error) + draft })
        await refresh().catch(() => {})
        return false
      }
    })
    return applied ?? false
  }

  const runCommand = async (type: string, payload: Record<string, unknown>): Promise<boolean> =>
    runCommandDeferred(type, () => payload)

  // ── 图形样式：三处写入都走命令（服务端权威 / 可撤销 / WS Patch 广播） ──
  /** 当前图上被选中元素对应的记法 id：多选时一次批量命令写完，一步撤销。 */
  const styleTargetIds = useMemo(() => {
    if (activeInstanceId) return [activeInstanceId]
    return model.notations
      .filter(notation => notation.diagramId === activeDiagramId && selectionSet.has(notation.elementId) && !isNotationInstance(notation.id))
      .map(notation => notation.id)
  }, [model.notations, activeDiagramId, selectionSet, activeInstanceId])

  const selectedNotationsByType = useMemo(() => {
    const result = new Map<string, typeof model.notations>()
    const targets = new Set(styleTargetIds)
    for (const notation of model.notations) {
      if (!targets.has(notation.id)) continue
      const element = elementById.get(notation.elementId)
      if (!element) continue
      const code = codeOf(element.type)
      const notations = result.get(code) ?? []
      notations.push(notation)
      result.set(code, notations)
    }
    return result
  }, [styleTargetIds, model.notations, elementById, codeOf])

  const selectedLines = useMemo(() => currentDiagramRelationships
    .filter(({ id }) => relationSelectionSet.has(id) && (renderedRoutes.has(id) || seqMessageIds.has(id)))
    .map(relation => ({
      relation,
      style: relationStyleOf(relation, activeDiagramId),
      routable: relation.sourceId !== relation.targetId && renderedRoutes.has(relation.id),
    })), [currentDiagramRelationships, relationSelectionSet, renderedRoutes, seqMessageIds, activeDiagramId])
  const activeLine = selectedLines.find(({ relation }) => relation.id === selectedRelationId) ?? selectedLines[0]
  const routingModes = new Set(selectedLines.filter(({ routable }) => routable).map(({ style }) => style.lineRouting || ''))
  const lineRouting = routingModes.size ? {
    mode: routingModes.size === 1 ? routingModes.values().next().value ?? '' : null,
    overridden: [...routingModes].some(Boolean),
  } : undefined

  const applyNodeStyle = async (patch: StyleMap, replace = false, keepShape = false): Promise<void> => {
    if (styleTargetIds.length === 0) {
      say('当前图没有可编辑的记法')
      return
    }
    const ok = await runCommandDeferred('SET_NOTATION_STYLE', () => {
      const existingNotations = new Map(modelRef.current.notations.map(notation => [notation.id, notation]))
      const items = styleTargetIds.flatMap((id) => {
        const notation = existingNotations.get(id)
        const previous = notation?.style
        const type = notation && elementById.get(notation.elementId)?.type
        const legacyColors = type && previous && nodeNotationStyle(type, previous) !== previous
        const style = {
          ...(!replace && legacyColors ? { fill: '', stroke: '' } : {}),
          ...patch,
          ...(keepShape && previous?.shapeVariant ? { shapeVariant: previous.shapeVariant } : {}),
          ...(replace && previous?.swimlaneAxis ? { swimlaneAxis: previous.swimlaneAxis } : {}),
          ...(replace && previous?.positionLocked ? { positionLocked: previous.positionLocked } : {}),
        }
        if (!replace && notation && Object.entries(style).every(([key, value]) => (previous?.[key] ?? '') === value)) return []
        return [{ notationId: id, style }]
      })
      return items.length ? { items, ...(replace ? { replace: true } : {}) } : null
    })
    if (ok) say('已应用图形样式')
  }

  const applyGanttPalette = async () => {
    if (!canEditCanvas || !ganttRows) return
    const items = ganttRows.flatMap(({ notation, palette }) =>
      notation ? [{ notationId: notation.id, style: palettePatch(palette) }] : [])
    if (items.length && await runCommand('SET_NOTATION_STYLE', { items })) {
      say(pick('已按任务分组配色，可撤销', 'Applied group colors. Undo to revert.'))
    }
  }

  const applyLineStyle = async (patch: StyleMap, replace = false): Promise<void> => {
    if (!activeDiagramId || !selectedLines.length) return
    const diagramId = activeDiagramId
    const { lineRouting, ...otherStyles } = patch
    const targets = new Map(selectedLines.map(({ relation, routable }) => [
      relation.id, routable && lineRouting !== undefined ? patch : otherStyles,
    ]))
    const ok = await runCommandDeferred('SET_RELATION_STYLE', () => {
      const items = modelRef.current.relationships.flatMap(relation => {
        const style = targets.get(relation.id)
        if (!style) return []
        const current = relationStyleOf(relation, diagramId)
        const merged = replace ? { ...style } : { ...current, ...style }
        for (const key of Object.keys(merged)) {
          if (merged[key] === '') delete merged[key]
        }
        if (Object.keys(current).length === Object.keys(merged).length
          && Object.entries(merged).every(([key, value]) => current[key] === value)) return []
        return [{ relationId: relation.id, style }]
      })
      return items.length ? { diagramId, items, ...(replace ? { replace: true } : {}) } : null
    })
    if (ok) say('已应用连线样式')
  }

  const applyFrameStyle = async (patch: StyleMap, replace = false): Promise<void> => {
    if (!activeDiagramObj) return
    const diagramId = activeDiagramObj.id
    const ok = await runCommandDeferred('SET_DIAGRAM_STYLE', () => {
      const style = modelRef.current.diagrams.find(diagram => diagram.id === diagramId)?.style
      return { diagramId,
        style: replace ? {
          ...(style?.swimlaneLayout && { swimlaneLayout: style.swimlaneLayout }),
          ...(style?.frameBounds && { frameBounds: style.frameBounds }),
          ...patch,
        } : patch,
        ...(replace ? { replace: true } : {}),
      }
    })
    if (ok) say('已应用图框样式')
  }

  /** 图框开关按当前图落库，同时把选择记成本地新图默认。 */
  const setFrameVisible = (visible: boolean): void => {
    setFrameDefaultOpen(visible)
    if (!activeDiagramObj) return
    void applyFrameStyle({ frame: visible ? 'on' : 'off' })
  }

  const setFrameFixed = (fixed: boolean) => {
    if (!canEditCanvas || !fittedFrame) return
    void applyFrameStyle(fixed ? frameBoundsPatch(fittedFrame) : { frameBounds: '' })
  }

  const openMenu = (event: ReactMouseEvent, target: MenuTarget) => {
    event.preventDefault()
    event.stopPropagation()
    setMenu({
      x: event.clientX,
      y: event.clientY,
      target,
      fromCanvas: event.target instanceof Node && (svgRef.current?.contains(event.target) ?? false),
    })
  }

  const openQuickMenu = (event: ReactMouseEvent<HTMLButtonElement>, targetId: string, mode: 'child' | 'relation') => {
    event.preventDefault()
    event.stopPropagation()
    const { left, top, bottom } = event.currentTarget.getBoundingClientRect()
    quickMenuTrigger.current = event.detail === 0 ? event.currentTarget : null
    setMenu(null)
    setQuickMenu(current => current?.targetId === targetId && current.mode === mode
      ? null : { left, top, bottom, targetId, mode })
  }

  // 空白处的「新建」一律落到项目根 Package 下，保证模型树始终只有一个根。
  // 数据未就绪时不要打开一个空对话框——那会显示「该父类型不允许再包含子元素」，
  // 把连接故障伪装成元模型规则，用户根本无从判断发生了什么。
  const openCreate = (ownerId: string | null) => {
    if (!containment || !projectRootId) {
      say('模型数据尚未就绪，正在重新连接服务端；也可点顶部横幅的「立即重试」')
      return
    }
    const effective = ownerId ?? projectRootId
    const owner = effective
      ? model.elements.find((element) => element.id === effective)?.name ?? effective
      : t('项目根')
    setCreateDialog({ ownerId: effective, ownerName: owner })
    setCreateType('')
    setCreateQuery('')
    setCreateName('')
    setCreateStereotype('')
    setJoinDiagram(true)
    setMenu(null)
  }

  const openDiagramDialog = (ownerId: string | null, edit?: Diagram) => {
    if (!projectRootId) {
      say('模型数据尚未就绪，正在重新连接服务端；也可点顶部横幅的「立即重试」')
      return
    }
    // 编辑既有图时保持原宿主；新建图时宿主必须是命名空间/分类器，
    // 选中构造型/元类时回退到项目根，避免图与后续元素挂到元模型元素下。
    const effective = edit
      ? (edit.ownerId ?? projectRootId)
      : (namespaceHostId(ownerId) ?? projectRootId)
    const owner = effective
      ? model.elements.find((element) => element.id === effective)?.name ?? effective
      : t('项目根')
    setDiagramDialog({
      ownerId: effective,
      ownerName: owner,
      kind: edit?.customTypeId ?? edit?.kind ?? allSpecs[0]?.code ?? 'bdd',
      name: edit?.name ?? t('新建图 {count}', { count: model.diagrams.length + 1 }),
      editId: edit?.id ?? null,
    })
    setNewGraphGroup('all')
    setNewGraphQuery('')
    setMenu(null)
  }

  const submitCreate = async () => {
    if (!createDialog || !createType || !createName.trim()) {
      say('请填写元素名称并选择类型')
      return
    }
    const info = typeInfo.get(createType)
    const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const payload: Record<string, unknown> = {
      id,
      type: info?.uml ?? createType,
      name: createName.trim(),
      ownerId: createDialog.ownerId ?? '',
      stereotypes: createStereotype.trim() ? [createStereotype.trim()] : [],
    }
    if (joinDiagram && canJoinDiagram && activeDiagramId) {
      payload.diagramId = activeDiagramId
    }
    const ok = await runCommand('CREATE_ELEMENT', payload)
    if (ok) {
      setSelectedId(id)
      setCreateDialog(null)
    }
  }

  /** 表格工具栏的快捷新建：与对话框走同一条 CREATE_ELEMENT 命令，只是省去选择弹窗。 */
  const createTableElement = async (kind: 'requirement' | 'generic', ownerId: string, typeCode?: string) => {
    const rule = containment?.rules.find((item) => item.parent.toLowerCase() === 'package')
    const candidates = rule?.children ?? containment?.types ?? []
    const code = typeCode
      ?? (kind === 'requirement'
        ? candidates.find((item) => item.code === 'requirement')?.code
          ?? candidates.find((item) => /requirement/i.test(item.code))?.code
        : candidates.find((item) => item.code === 'Block')?.code)
      ?? candidates[0]?.code
    if (!code) {
      say('元模型规则尚未加载，无法新建元素')
      return
    }
    const info = typeInfo.get(code)
    const label = info ? pick(info.label, info.labelEn) : code
    const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const ok = await runCommand('CREATE_ELEMENT', {
      id,
      type: info?.uml ?? code,
      name: t('新建{label} {count}', { label, count: model.elements.length + 1 }),
      ownerId: ownerId || projectRootId || '',
      stereotypes: info?.stereotype ? [info.stereotype] : [],
    })
    if (ok) {
      selectOnTree({ kind: 'element', id })
    }
  }

  /**
   * 以选中图形为宿主建子元素。BDD 属性追加到宿主隔间，其余子元素放在宿主右侧。
   */
  const createQuickChild = async (typeCode: string) => {
    if (!quickMenu || quickMenu.mode !== 'child' || elementCreatingRef.current) {
      return
    }
    const ownerId = quickMenu.targetId
    const ownerName = elementById.get(ownerId)?.name ?? ownerId
    setQuickMenu(null)
    const info = typeInfo.get(typeCode)
    if (!info) {
      say('元素类型尚未加载，请稍后重试')
      return
    }
    if (namespaceHostId(ownerId) !== ownerId) {
      say('「{name}」不是命名空间元素，不能包含子元素', { name: ownerName })
      return
    }
    elementCreatingRef.current = true
    try {
      const ownerPos = notationPositions.find((entry) => entry.element.id === ownerId)
      const size = nodeSizeFor(typeCode)
      const x = Math.round(clamp((ownerPos?.x ?? 40) + (ownerPos?.w ?? 160) + 36, 0, canvas.maxX))
      const y = Math.round(clamp((ownerPos?.y ?? 40) + Math.max(0, ((ownerPos?.h ?? 80) - size.height) / 2), 0, canvas.maxY))
      const label = pick(info.label, info.labelEn) ?? typeCode
      const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const element = {
        id, type: info.uml ?? typeCode,
        name: t('新建{label} {count}', { label, count: model.elements.length + 1 }),
        ownerId, stereotypes: info.stereotype ? [info.stereotype] : [],
      }
      const attached = activeDiagramKind === 'bdd' && activeDiagramId && ownerPos
        && isBddFieldOwner(ownerPos.element.type) && bddCompartmentOf(element.type)
        && !shapeVariantOf(ownerPos.element.type, ownerPos.style)
      const stack = fieldGroups.find(entry => entry.header.element.id === ownerId)
      const ok = attached
        ? await runCommand('PASTE_ELEMENTS', { diagramId: activeDiagramId, elements: [element],
          notations: [{ elementId: id, x: ownerPos.x,
            y: ownerPos.y + (stack?.bounds.h ?? ownerPos.h), width: ownerPos.w, height: 38 }] })
        : await runCommand('CREATE_ELEMENT', { ...element, ...(activeDiagramId ? { diagramId: activeDiagramId, x, y } : {}) })
      if (ok) {
        selectOnTree({ kind: 'element', id })
        say('已在「{owner}」下新建「{label}」', { owner: ownerName, label })
      }
    } finally {
      elementCreatingRef.current = false
    }
  }

  const submitDiagram = async () => {
    if (!diagramDialog || !diagramDialog.kind || !diagramDialog.name.trim()) {
      say('请填写图名称并选择类型')
      return
    }
    if (diagramDialog.editId) {
      const ok = await runCommand('RENAME_DIAGRAM', {
        id: diagramDialog.editId,
        name: diagramDialog.name.trim(),
      })
      if (ok) {
        setDiagramDialog(null)
      }
      return
    }
    const id = `dg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    // 选中的 spec 可能是用户自定义图类型：真正落到 Diagram 的是基底 kind + customTypeId。
    const chosen = allSpecs.find((spec) => spec.code === diagramDialog.kind)
    const custom = customization?.diagramTypes.find((item) => item.id === diagramDialog.kind)
    const baseKind = custom?.baseKind ?? chosen?.code ?? diagramDialog.kind
    const safeOwner = namespaceHostId(diagramDialog.ownerId ?? '') ?? projectRootId ?? ''
    const hostOwnerId = await ensureDiagramHost(baseKind, safeOwner)
    if (hostOwnerId === null) {
      return
    }
    const payload: Record<string, unknown> = {
      id,
      kind: baseKind,
      name: diagramDialog.name.trim(),
      ownerId: hostOwnerId,
      elementIds: [],
    }
    if (custom) {
      payload.customTypeId = custom.id
    }
    const ok = await runCommand('CREATE_DIAGRAM', payload)
    if (ok) {
      setActiveDiagramId(id)
      setSelectedDiagramId(id)
      setDiagramDialog(null)
    }
  }

  /**
   * 序列图的宿主是 Interaction：元模型的容器规则里生命线、片段、发生规格只能挂在交互（或片段）之下，
   * 图直接建在包下时工具箱建生命线必然被拒。建图时补上交互宿主（结构与示例模型 seq 图 owner=交互 一致），
   * 已有宿主就复用，不重复造空交互。返回 null 表示宿主创建失败，调用方不要再往下建图。
   */
  const ensureDiagramHost = async (kind: string, ownerId: string): Promise<string | null> => {
    if (kind !== 'seq') {
      return ownerId
    }
    const owner = model.elements.find((element) => element.id === ownerId)
    if (owner && codeOf(owner.type) === 'Interaction') {
      return ownerId
    }
    const existing = model.elements.find((element) =>
      codeOf(element.type) === 'Interaction' && (element.ownerId ?? projectRootId) === (ownerId || projectRootId))
    if (existing) {
      return existing.id
    }
    const info = typeInfo.get('Interaction')
    const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const ok = await runCommand('CREATE_ELEMENT', {
      id,
      type: info?.uml ?? 'Interaction',
      name: t('交互 {count}', { count: model.elements.filter((element) => codeOf(element.type) === 'Interaction').length + 1 }),
      ownerId: ownerId || projectRootId || '',
      documentation: '',
      stereotypes: [],
    })
    return ok ? id : null
  }

  /**
   * 序列图的消息不只是「一条线」：它在时间轴上的位置是模型数据（messageOrder），
   * 所以新建时就把序号一起落库（落最后），而不是靠关系数组的先后顺序碰巧对。
   */
  const relationPayload = (id: string, type: string, sourceId: string, targetId: string) => {
    const payload: Record<string, unknown> = { id, type, sourceId, targetId, diagramId: activeDiagramId }
    if (type.toLowerCase() === 'message') {
      // 消息种类工具预设的 messageSort 随关系一次落库，不必再进属性面板改枚举。
      const tool = seqMessageToolOf(seqMessageTool)
      payload.properties = {
        messageOrder: nextMessageOrder(seqLayout?.messages ?? []),
        ...(tool ? { messageSort: tool.sort } : {}),
      }
    }
    return payload
  }

  const submitRelation = async () => {
    if (!relationDialog || !relationDialog.sourceId || !relationDialog.targetId) {
      say('请选择关系的两端元素')
      return
    }
    const id = `rel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const ok = await runCommand('CREATE_RELATIONSHIP',
      relationPayload(id, relationDialog.type, relationDialog.sourceId, relationDialog.targetId))
    if (ok) {
      setRelationDialog(null)
    }
  }

  const submitDelete = async () => {
    if (!deleteDialog) {
      return
    }
    const ids = deleteDialog.ids ?? (deleteDialog.elementId ? [deleteDialog.elementId] : [])
    const relationshipIds = deleteDialog.relationshipIds ?? []
    const removedIds = new Set(ids.flatMap((id) => [id, ...descendants(id)]))
    const ok = ids.length > 1 || relationshipIds.length > 0
      ? await runCommand('DELETE_ELEMENTS', { ids, relationshipIds })
      : await runCommand('DELETE_ELEMENT', { id: ids[0] })
    if (ok) {
      if (selectedId && removedIds.has(selectedId)) {
        setSelectedId(null)
      }
      if (selectedRelation && (relationshipIds.includes(selectedRelation.id)
        || removedIds.has(selectedRelation.sourceId) || removedIds.has(selectedRelation.targetId))) {
        setSelectedRelationId(null)
      }
      setCanvasPicks([])
    }
    setDeleteDialog(null)
  }

  const submitDeleteDiagram = async (diagramId: string) => {
    const ok = await runCommand('DELETE_DIAGRAM', { id: diagramId })
    if (ok && selectedDiagramId === diagramId) {
      setSelectedDiagramId(null)
    }
  }

  const handleRenameDiagram = (diagramId: string, name: string) => {
    if (!name.trim()) {
      return
    }
    void runCommand('RENAME_DIAGRAM', { id: diagramId, name: name.trim() })
  }

  const handleHistory = useCallback(async (operation: 'undo' | 'redo') => {
    const undoing = operation === 'undo'
    const move = undoing && canvasWrite.current?.scope === canvasScope ? canvasWrite.current : null
    if (!canEdit || pendingHistory.current || (busyCountRef.current > 0 && !move)) return
    pendingHistory.current = true
    setHistoryPending(true)
    try {
      await enqueueWrite(async () => {
        // Wait for the exact pending move. A failed save must not undo an earlier command.
        if (move && !await move.result) return
        const project = getProjectId()
        const baseRevision = revisionRef.current
        try {
          const latest = !move && health && health.revision >= baseRevision ? health : await getHealth()
          if (project !== getProjectId()) return
          receiveHealth(project, latest)
          if ((latest[undoing ? 'undoDepth' : 'redoDepth'] ?? 0) === 0) {
            say(undoing ? '没有可撤销的操作 · Ctrl/⌘ + Z' : '没有可重做的操作 · Ctrl/⌘ + Shift + Z 或 Ctrl + Y')
            return
          }
          const patch = await (undoing ? undo() : redo())
          if (project !== getProjectId()) return
          revisionRef.current = patch.revision
          say(undoing ? '已撤销至 rev {revision}' : '已重做至 rev {revision}', { revision: patch.revision })
          await applyLocalPatch(patch, baseRevision)
        } catch (error) {
          if (project === getProjectId()) say(undoing ? '撤销失败：{error}' : '重做失败：{error}', { error: errorMessage(error) })
        }
      })
    } finally {
      pendingHistory.current = false
      setHistoryPending(false)
    }
  }, [applyLocalPatch, canEdit, canvasScope, enqueueWrite, health, receiveHealth])
  const handleUndo = () => handleHistory('undo')
  const handleRedo = () => handleHistory('redo')

  /**
   * 上移 / 下移一条序列图消息：整条时间轴归一化后由一条 SET_MESSAGE_ORDER 写完，
   * 一个 revision、一步撤销。顺序是模型数据（messageOrder），不是画布上的 y。
   */
  const moveMessage = useCallback(async (relationId: string, delta: number) => {
    if (!canEdit) {
      say('当前账号没有编辑模型的权限')
      return
    }
    const items = reorderMessages(seqLayout?.messages ?? [], relationId, delta)
    if (items.length === 0) {
      say('已经到时间轴{direction}了', { direction: delta < 0 ? '首' : '尾' })
      return
    }
    const ok = await runCommand('SET_MESSAGE_ORDER', { items })
    if (ok) {
      const index = items.findIndex((item) => item.id === relationId)
      say('已移到第 {index} 条消息', { index: index + 1 })
    }
  }, [canEdit, seqLayout, runCommand])

  /** 拖动消息线到某一行：与 Alt+↑/↓ 共用 SET_MESSAGE_ORDER，仍是一个 revision 一步撤销。 */
  const moveMessageTo = useCallback(async (relationId: string, targetIndex: number) => {
    if (!canEdit) {
      say('当前账号没有编辑模型的权限')
      return
    }
    const items = reorderMessagesTo(seqLayout?.messages ?? [], relationId, targetIndex)
    if (items.length === 0) {
      return
    }
    const ok = await runCommand('SET_MESSAGE_ORDER', { items })
    if (ok) {
      say('已移到第 {index} 条消息', { index: targetIndex + 1 })
    }
  }, [canEdit, seqLayout, runCommand])

  /* ---------------- 画布多选编辑：复制 / 粘贴 / 对齐 / 微调 ---------------- */

  /** 微调按原记法落库，刷新完成后再清除预览偏移。 */
  const commitNudge = () => {
    if (nudgeTimer.current !== null) {
      window.clearTimeout(nudgeTimer.current)
      nudgeTimer.current = null
    }
    if (!nudge || !activeDiagramId) {
      setNudge(null)
      return
    }
    const items = notationPositions
      .filter((item) => movableSelection.has(item.element.id) && !isBackdropShape(shapeOf(item.element.type)))
      .map((item) => ({
        diagramId: activeDiagramId,
        elementId: item.element.id,
        x: clamp(Math.round(item.x), 0, canvas.maxX),
        y: clamp(Math.round(item.y), 0, canvas.maxY),
        width: item.w,
        height: item.h,
      }))
    if (items.length === 0) {
      setNudge(null)
      return
    }
    void runCommand('SET_NOTATIONS', { items }).then(() => setNudge(null))
  }
  const commitNudgeRef = useRef(commitNudge)
  commitNudgeRef.current = commitNudge
  // 删除 / 重命名声明在组件后段，键盘 effect 的依赖数组在渲染期求值会踩 TDZ，用 ref 转发。
  const deleteSelectionRef = useRef<() => void>(() => {})
  const removeCanvasSelectionRef = useRef<() => void>(() => {})
  const renameSelectionRef = useRef<() => void>(() => {})
  useEffect(() => () => {
    if (nudgeTimer.current !== null) {
      window.clearTimeout(nudgeTimer.current)
    }
  }, [])
  // 切图时丢弃未提交的框选与微调偏移，避免把上一张图的选择状态带进新画布。
  useEffect(() => {
    setMarquee(null)
    setNudge(null)
    setCanvasPicks([])
    if (nudgeTimer.current !== null) {
      window.clearTimeout(nudgeTimer.current)
      nudgeTimer.current = null
    }
  }, [activeDiagramId, activeProjectId, activeViewId])

  const buildSnapshot = (target?: { elementId?: string; diagramId?: string; canvas?: boolean }): ModelClipboard | null => {
    const fromCanvas = target?.canvas ?? canvasSelection.current
    const diagramId = target?.diagramId ?? (!fromCanvas ? selectedDiagramId : null)
    const elementIds = target?.diagramId ? [] : target?.elementId
      ? fromCanvas && selectionSet.has(target.elementId) ? [...selectionSet] : [target.elementId]
      : fromCanvas ? [...selectionSet] : selectedId ? [selectedId] : []
    if (elementIds.some(id => isProjectRoot(elementById.get(id) ?? null))) return null
    const notationIds = fromCanvas ? model.notations.filter(n => n.diagramId === activeDiagramId &&
      elementIds.includes(n.elementId) && (activeInstanceId ? n.id === activeInstanceId : !isNotationInstance(n.id))).map(n => n.id) : undefined
    const snapshot = captureModelClipboard(model, { projectId: activeProjectId, source: fromCanvas ? 'canvas' : diagramId ? 'diagram' : 'tree',
      elementIds, diagramId: diagramId ?? activeDiagramId, notationIds, excludedIds: projectRootId ? [projectRootId] : [] })
    if (snapshot && propCatalog) snapshot.literalPropertyKeys = Object.fromEntries(
      [...snapshot.elements, ...snapshot.relationships].map(object => {
        const entry = 'sourceId' in object ? propCatalog.relationships?.[object.type] : propCatalog.types[codeOf(object.type)]
        return [object.id, entry?.properties.filter(spec => !spec.referencesElement).map(spec => spec.key) ?? []]
      }),
    )
    return snapshot
  }

  const canCopyModel = canvasSelection.current ? selectionSet.size > 0 : !!selected && !isProjectRoot(selected) || !!selectedDiagram
  const copySelection = (target?: { elementId?: string; diagramId?: string; canvas?: boolean }) => {
    const snapshot = buildSnapshot(target)
    if (!snapshot) {
      say(pick('请先选择要复制的元素、包或图', 'Select an element, package or diagram to copy'))
      return
    }
    setClipboard(snapshot)
    pasteSequence.current = 0
    lastPastedRoots.current.clear()
    setMenu(null)
    say(pick('已复制 {count} 个元素（含子元素）和 {diagrams} 张图', 'Copied {count} elements, including children, and {diagrams} diagrams'),
      { count: snapshot.elements.length, diagrams: snapshot.diagrams.length })
  }

  const pasteFrom = async (snapshot: ModelClipboard, target: {
    ownerId?: string | null; canvas?: boolean; reference?: boolean; point?: { x: number; y: number }
  } = {}) => {
    if (!canEdit || busy) {
      if (!canEdit) say('当前角色为只读，无法编辑模型')
      return
    }
    const onCanvas = target.canvas ?? (canvasSelection.current ||
      snapshot.source === 'canvas' && !!activeDiagramId && !activeViewId && !selectedId)
    if (onCanvas && (!activeDiagramObj || !canEditCanvas)) {
      say(pick('请先打开可编辑的图', 'Open an editable diagram first'))
      return
    }
    if (target.reference && snapshot.projectId !== activeProjectId) {
      say(pick('引用图形需要与原模型位于同一项目，请使用粘贴为副本', 'Reference symbols require the same project. Paste a clone instead.'))
      return
    }
    let ownerId = target.ownerId
    if (ownerId === undefined) {
      ownerId = onCanvas ? activeDiagramObj?.ownerId ?? projectRootId
        : selectedId ? snapshot.rootIds.includes(selectedId) || lastPastedRoots.current.has(selectedId) ? elementById.get(selectedId)?.ownerId ?? projectRootId
          : namespaceHostId(selectedId) : selectedDiagram?.ownerId ?? projectRootId
    }
    const offset = { x: 24 * (pasteSequence.current + 1), y: 24 * (pasteSequence.current + 1) }
    const symbols = clipboardSymbols(snapshot)
    if (onCanvas) {
      const roots = new Set(symbols.length ? symbols.map(n => n.elementId) : snapshot.rootIds)
      const incompatible = snapshot.elements.filter(e => roots.has(e.id) && !activeSpec?.allowedTypes.includes(codeOf(e.type)))
      if (incompatible.length) {
        say(pick('目标图不支持这些图形，请在模型树中粘贴：{names}', 'These symbols are unsupported by this diagram. Paste in the tree: {names}'),
          { names: incompatible.map(e => typeLabel(e.type)).filter((name, i, all) => all.indexOf(name) === i).join('、') })
        return
      }
      if (symbols.length) {
        const left = Math.min(...symbols.map(n => n.x)), top = Math.min(...symbols.map(n => n.y))
        const right = Math.max(...symbols.map(n => n.x + n.width)), bottom = Math.max(...symbols.map(n => n.y + n.height))
        if (right - left > canvas.maxX || bottom - top > canvas.maxY) {
          say(pick('复制的图形超出画布可用范围', 'The copied symbols exceed the canvas bounds'))
          return
        }
        offset.x = clamp(target.point ? target.point.x - left : offset.x, -left, canvas.maxX - right)
        offset.y = clamp(target.point ? target.point.y - top : offset.y, -top, canvas.maxY - bottom)
      }
    }
    try {
      const plan = planModelPaste(snapshot, model, { ownerId: ownerId ?? projectRootId,
        diagramId: onCanvas ? activeDiagramId : undefined, reference: target.reference,
        rootOwners: onCanvas && snapshot.projectId === activeProjectId && snapshot.sourceDiagramId === activeDiagramId
          ? Object.fromEntries(snapshot.elements.filter(e => snapshot.rootIds.includes(e.id)).map(e => [e.id, e.ownerId])) : undefined,
        suffix: pick('副本', 'copy'), offset })
      if (!plan.operations.length) return
      setMenu(null)
      const ok = await runCommand('PASTE_MODEL', { operations: plan.operations })
      if (!ok) return
      pasteSequence.current += 1
      lastPastedRoots.current = new Set(plan.rootIds)
      if (onCanvas) selectCanvasPicks(plan.placedIds.map(id => ({ kind: 'element', id })))
      else if (snapshot.source === 'diagram' && plan.diagramIds.length) {
        jumpToDiagram(plan.diagramIds[0], 'new')
        setSelectedId(null)
        setSelectedRelationId(null)
        setSelectedDiagramId(plan.diagramIds[0])
      } else if (plan.rootIds.length) {
        setLeftTab('project')
        setSelectedId(plan.rootIds[0])
        setSelectedDiagramId(null)
        setSelectedRelationId(null)
        setTreeElementSelectionId(plan.rootIds[0])
        setExpanded(previous => new Set([...previous, ...(ownerId ? [ownerId] : []), ...plan.rootIds]))
      }
      say(target.reference ? pick('已粘贴 {count} 个引用图形', 'Pasted {count} reference symbols')
        : pick('已粘贴 {count} 个模型副本（含子元素），支持一步撤销', 'Pasted {count} model elements, including children. Undo in one step.'),
        { count: target.reference ? plan.placedIds.length : plan.elementCount })
    } catch (error) { say(errorMessage(error)) }
  }

  const pasteClipboard = (target?: Parameters<typeof pasteFrom>[1]) => {
    if (!clipboard) {
      say(pick('剪贴板为空，请先复制模型或图形', 'Copy model elements or symbols first'))
      return
    }
    void pasteFrom(clipboard, target)
  }

  const duplicateSelection = () => {
    const snapshot = buildSnapshot()
    if (snapshot) void pasteFrom(snapshot)
    else say(pick('请先选择要复制的元素、包或图', 'Select an element, package or diagram first'))
  }


  const selectAllInDiagram = () => {
    const picks: CanvasPick[] = positions
      .filter((item) => !isBackdropShape(shapeOf(item.element.type))
        && passesLegend(item.element.id)
        && !(seqLayout?.frame && seqLayout.frame.element.id === item.element.id)
        && !seqFragmentIds.has(item.element.id))
      .map((item) => ({ kind: 'element', id: item.element.id }))
    const seen = new Set(picks.map(({ id }) => id))
    const lines = visibleRelations.filter(relation => legendAllowsRelation(relation) && renderedRoutes.has(relation.id))
      .map(({ id }): CanvasPick => ({ kind: 'relation', id }))
    const messages = (seqLayout?.messages ?? []).filter(message => legendAllowsRelation(message.relation))
      .map(messagePick).filter(({ kind, id }) => kind === 'relation' || !seen.has(id))
    selectCanvasPicks([...lines, ...messages, ...picks])
  }

  /** 对齐 / 分布：只动记法坐标，一条 SET_NOTATIONS 一步撤销。分布要求至少 3 个图形。 */
  const alignSelection = (mode: AlignMode) => {
    if (!activeDiagramId || !canEditCanvas || busy) {
      return
    }
    const sel = positions.filter((item) =>
      movableSelection.has(item.element.id) && !item.compartmentRow && !isBackdropShape(shapeOf(item.element.type)))
    const minCount = mode === 'distH' || mode === 'distV' ? 3 : 2
    if (sel.length < minCount) {
      return
    }
    const left = Math.min(...sel.map((item) => item.x))
    const right = Math.max(...sel.map((item) => item.x + item.w))
    const top = Math.min(...sel.map((item) => item.y))
    const bottom = Math.max(...sel.map((item) => item.y + item.h))
    const targets = new Map<string, { x: number; y: number }>()
    if (mode === 'left') {
      sel.forEach((item) => targets.set(item.element.id, { x: left, y: item.y }))
    } else if (mode === 'right') {
      sel.forEach((item) => targets.set(item.element.id, { x: right - item.w, y: item.y }))
    } else if (mode === 'top') {
      sel.forEach((item) => targets.set(item.element.id, { x: item.x, y: top }))
    } else if (mode === 'bottom') {
      sel.forEach((item) => targets.set(item.element.id, { x: item.x, y: bottom - item.h }))
    } else if (mode === 'centerH') {
      sel.forEach((item) => targets.set(item.element.id, { x: (left + right) / 2 - item.w / 2, y: item.y }))
    } else if (mode === 'centerV') {
      sel.forEach((item) => targets.set(item.element.id, { x: item.x, y: (top + bottom) / 2 - item.h / 2 }))
    } else if (mode === 'distH') {
      const sorted = [...sel].sort((a, b) => a.x - b.x)
      // 包围盒装不下全部图形时（例如先左对齐再分布）负间距会把图形叠在一起，
      // 此时间距取下限 16，从最左端向右展开。
      const gap = Math.max(16, (right - left - sorted.reduce((sum, item) => sum + item.w, 0)) / (sorted.length - 1))
      let cursor = left
      for (const item of sorted) {
        targets.set(item.element.id, { x: cursor, y: item.y })
        cursor += item.w + gap
      }
    } else {
      const sorted = [...sel].sort((a, b) => a.y - b.y)
      const gap = Math.max(16, (bottom - top - sorted.reduce((sum, item) => sum + item.h, 0)) / (sorted.length - 1))
      let cursor = top
      for (const item of sorted) {
        targets.set(item.element.id, { x: item.x, y: cursor })
        cursor += item.h + gap
      }
    }
    const items = notationPositions.flatMap((item) => {
      const compact = positionById.get(item.element.id)
      const ownerId = compact?.compartmentRow?.ownerId ?? item.element.id
      const target = targets.get(ownerId)
      const origin = positionById.get(ownerId)
      if (!target || !origin) return []
      return [{
        diagramId: activeDiagramId,
        elementId: item.element.id,
        x: clamp(Math.round(item.x + target.x - origin.x), 0, canvas.maxX),
        y: clamp(Math.round(item.y + target.y - origin.y), 0, canvas.maxY),
      }]
    })
    void runCommand('SET_NOTATIONS', { items })
    say('已对齐 {count} 个图形', { count: items.length })
  }

  const matchSelectionSize = (mode: 'width' | 'height' | 'both') => {
    if (!canEditCanvas || busy || !activeDiagramId) return
    const shapes = notationPositions.filter(item => movableSelection.has(item.element.id) && !positionById.get(item.element.id)?.compartmentRow)
    const anchor = shapes.find(item => item.element.id === selectedId) ?? shapes[0]
    if (!anchor || shapes.length < 2) return
    const items = shapes.map(item => ({ diagramId: activeDiagramId, elementId: item.element.id, x: item.x, y: item.y,
      width: mode === 'height' ? item.w : anchor.w, height: mode === 'width' ? item.h : anchor.h }))
    void runCommand('SET_NOTATIONS', { items })
  }

  const sizeSelectionToContent = () => {
    if (!canEditCanvas || busy || !activeDiagramId || activeInstanceId) return
    const items = notationPositions.filter(item => movableSelection.has(item.element.id) && !positionById.get(item.element.id)?.compartmentRow && !isBackdropShape(shapeOf(item.element.type)) && !controlSizeOf(item.element.type) && !['port', 'flowport', 'actor', 'interface'].includes(shapeOf(item.element.type))).flatMap(item => {
      const position = positionById.get(item.element.id) ?? item
      if (shapeOf(item.element.type) === 'block' && !position.compartments && !shapeVariantOf(item.element.type, position.style)) {
        const members = blockMemberRows(item.element, childrenByOwner, elementById, position.style.compartments)
        if (members.length) {
          const { w, h } = blockMemberSize(item.element.name, members, position.style)
          return [{ diagramId: activeDiagramId, elementId: item.element.id, x: item.x, y: item.y, width: w, height: h }]
        }
      }
      const rows = positions.filter(p => p.element.id === item.element.id || p.compartmentRow?.ownerId === item.element.id)
      const boxes = rows.flatMap(row => [...(svgRef.current?.querySelectorAll<SVGGraphicsElement>(`[data-element-id="${CSS.escape(row.element.id)}"] text`) ?? [])].map(text => text.getBBox())).filter(b => b.width > 0)
      if (!boxes.length) return []
      const height = Math.max(...boxes.map(b => b.y + b.height)) - Math.min(...boxes.map(b => b.y))
      return [{ diagramId: activeDiagramId, elementId: item.element.id, x: item.x, y: item.y, width: Math.min(1800, Math.max(100, Math.ceil(Math.max(...boxes.map(b => b.width)) + 36))), height: Math.min(1800, Math.max(60, Math.ceil(height + 36))) }]
    })
    if (items.length) void runCommand('SET_NOTATIONS', { items })
  }

  /** 当前选中的可编辑图形数（排除垫底形状）：对齐菜单和选区工具栏的启用依据。 */
  const alignableCount = useMemo(
    () => positions.filter((item) =>
      movableSelection.has(item.element.id) && !item.compartmentRow && !isBackdropShape(shapeOf(item.element.type))).length,
    [positions, movableSelection],
  )

  /**
   * 全局快捷键：Ctrl/⌘+Z 撤销、Ctrl/⌘+Shift+Z 或 Ctrl+Y 重做、Esc 退出连线模式。
   * 序列图里 Alt+↑/↓ 调整选中消息的时间槽位置。
   * 输入框 / 文本域 / 下拉框 / 可编辑区不拦截，交给浏览器原生文本撤销；
   * 保存拖拽时将撤销排在写入之后，保留文本输入区的原生撤销。
   */
  useEffect(() => {
    const isTextEntry = (target: EventTarget | null): boolean => {
      const node = target instanceof HTMLElement ? target : null
      if (!node) {
        return false
      }
      const tag = node.tagName.toLowerCase()
      return tag === 'input' || tag === 'textarea' || tag === 'select' || node.isContentEditable
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (projectPanel || noAccessibleProjects || newProjectDialog || sampleBrowser) return
      if (presentation) {
        if (event.key === 'Escape') exitPresentation()
        return
      }
      // Ctrl/⌘+K 全局搜索：在输入框里也生效（覆盖浏览器默认地址栏搜索）。
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.repeat && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (searchOpen) {
          closeSearch()
        } else {
          openSearch()
        }
        return
      }
      if (event.key === 'Escape' && searchOpen) {
        closeSearch()
        return
      }
      if (event.key === 'Escape' && menu) {
        setMenu(null)
        return
      }
      if (event.key === 'Escape' && quickMenu) {
        setQuickMenu(null)
        quickMenuTrigger.current?.focus({ preventScroll: true })
        return
      }
      if (event.key === 'Escape' && propDialog) {
        setPropDialog(null)
        setRefPicker(null)
        setRefSearch('')
        return
      }
      if (event.key === 'Escape' && relationTool) {
        setRelationTool(null)
        setRelationSource(null)
        say('已退出连线模式')
        return
      }
      if (event.key === 'Escape') {
        if (edgeDrag) {
          cancelEdgeDrag()
          return
        }
        if (shapeResize) {
          cancelShapeResize()
          return
        }
        if (drag) {
          cancelNodeDrag()
          return
        }
        if (marquee) {
          setMarquee(null)
          return
        }
        if (canvasSelection.current) {
          selectCanvasPicks([])
          return
        }
      }
      // 序列图：Alt + ↑/↓ 改选中消息的时间槽位置（只对 message 关系生效）。
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.repeat
        && (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        && selectedRelationId && !isTextEntry(event.target)) {
        event.preventDefault()
        if (selectedRelationId.startsWith('virtual:')) {
          say('这条消息由导入的 Message 元素补全，没有对应关系，不能改顺序')
        } else {
          void moveMessage(selectedRelationId, event.key === 'ArrowUp' ? -1 : 1)
        }
        return
      }
      // 无 Ctrl/⌘/Alt 的编辑键：Del 删除、F2 重命名、方向键微调（Shift 步长 ×10）。
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !isTextEntry(event.target)) {
        if (event.key === 'Delete' || event.key === 'Backspace') {
          if (canEdit && (selected || selectedDiagram || selectedRelation || selectionSet.size > 0)) {
            event.preventDefault()
            if (canvasSelection.current) removeCanvasSelectionRef.current()
            else deleteSelectionRef.current()
          }
          return
        }
        if (event.key === 'F2') {
          event.preventDefault()
          renameSelectionRef.current()
          return
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          const movable = canEditCanvas && !busy && activeDiagramId
            && positions.some((item) => movableSelection.has(item.element.id) && !item.compartmentRow && !isBackdropShape(shapeOf(item.element.type)))
          if (!movable) {
            return
          }
          event.preventDefault()
          const step = event.shiftKey ? authoring.nudgeFast : authoring.nudge
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
          setNudge((previous) => ({ dx: (previous?.dx ?? 0) + dx, dy: (previous?.dy ?? 0) + dy }))
          if (nudgeTimer.current !== null) {
            window.clearTimeout(nudgeTimer.current)
          }
          // 连按只累积偏移，停顿后一条命令落库：一次微调 bursts 一步撤销，不刷几十条 revision。
          nudgeTimer.current = window.setTimeout(() => commitNudgeRef.current(), 350)
          return
        }
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat || isTextEntry(event.target)) {
        return
      }
      const key = event.key.toLowerCase()
      const wantsUndo = key === 'z' && !event.shiftKey
      const wantsRedo = key === 'y' || (key === 'z' && event.shiftKey)
      if (wantsUndo || wantsRedo) {
        event.preventDefault()
        void handleHistory(wantsUndo ? 'undo' : 'redo')
        return
      }
      if (key === 'c') {
        // Let the browser copy selected text in read-only UI such as inspector headings.
        if (window.getSelection()?.toString()) return
        event.preventDefault()
        copySelection()
      } else if (key === 'v') {
        event.preventDefault()
        pasteClipboard(event.shiftKey ? { canvas: true, reference: true } : undefined)
      } else if (key === 'd') {
        event.preventDefault()
        duplicateSelection()
      } else if (key === 'a') {
        event.preventDefault()
        selectAllInDiagram()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleHistory, relationTool, busy, menu, quickMenu, propDialog, moveMessage, selectedRelationId,
    marquee, shapeResize, edgeDrag, drag, canvasPicks, selectionSet, canEditCanvas, canEdit, selected, selectedDiagram, selectedRelation,
    activeDiagramId, positions, movableSelection, copySelection, pasteClipboard,
    duplicateSelection, selectAllInDiagram, searchOpen, openSearch, closeSearch, presentation, exitPresentation, projectPanel, authoring, noAccessibleProjects, newProjectDialog, sampleBrowser])

  const addToCurrentDiagram = async (elementId: string) => {
    if (!activeDiagramId) {
      return
    }
    await runCommand('ADD_TO_DIAGRAM', { diagramId: activeDiagramId, elementId })
    setMenu(null)
  }

  /**
   * 把模型树展开到目标对象并滚动到可视区，但不改变当前选中与提示。
   *
   * <p>三类对象的行 identity 不同，祖先链也各异：
   * 元素和图都按 ownerId 逐级上溯；关系挂在源/目标元素下的虚拟「关系」分组里，
   * 要把两端元素的祖先链都展开，并把关系分组从折叠集合中移除。
   * 画布点选时用它做静默跟随定位。</p>
   */
  const revealInTree = (targetId: string, kind: RevealKind = 'element') => {
    // 定位即让模型树可见：搜索 / 引用面板可能在「图表」「模型库」页触发，
    // 不切回「项目」页的话目标行根本不在 DOM 里，高亮与滚动都会落空。
    setLeftTab('project')
    const chain: string[] = []
    if (kind === 'relation') {
      const relation = relationById.get(targetId)
      if (relation) {
        for (const ownerId of [relation.sourceId, relation.targetId]) {
          // 关系分组挂在端点元素下：端点行本身就是折叠态时，只展开祖先链还不够，
          // 分组里的关系行根本不会渲染。把两端元素一并展开。
          chain.push(ownerId)
          let cursor = elementById.get(ownerId)
          while (cursor?.ownerId) {
            chain.push(cursor.ownerId)
            cursor = elementById.get(cursor.ownerId)
          }
        }
        // 关系分组默认展开；若之前被手动折叠，定位时打开两端分组。
        setCollapsedRelationGroups((previous) => {
          if (!previous.has(relationGroupId(relation.sourceId)) && !previous.has(relationGroupId(relation.targetId))) {
            return previous
          }
          const next = new Set(previous)
          next.delete(relationGroupId(relation.sourceId))
          next.delete(relationGroupId(relation.targetId))
          return next
        })
      }
    } else if (kind === 'diagram') {
      const diagram = diagramById.get(targetId)
      let cursor = diagram?.ownerId ? elementById.get(diagram.ownerId) : undefined
      while (cursor) {
        chain.push(cursor.id)
        cursor = cursor.ownerId ? elementById.get(cursor.ownerId) : undefined
      }
    } else if (extensionElementById.has(targetId)) {
      // 扩展包元素（SysML / UML 元模型）：展开扩展分组与扩展内的祖先链，
      // 否则搜索结果只能定位到一个不存在的项目树行。
      setShowExtensions(true)
      chain.push(EXTENSION_GROUP_ID)
      let cursor: ModelElement | undefined = extensionElementById.get(targetId)
      while (cursor?.ownerId) {
        chain.push(cursor.ownerId)
        cursor = extensionElementById.get(cursor.ownerId)
      }
    } else {
      let cursor = elementById.get(targetId)
      while (cursor?.ownerId) {
        chain.push(cursor.ownerId)
        cursor = elementById.get(cursor.ownerId)
      }
    }
    setExpanded((previous) => {
      const next = new Set(previous)
      for (const id of chain) {
        next.add(id)
      }
      return next
    })
    // 展开是异步渲染，等一帧再滚动，避免目标行尚未挂载。
    window.setTimeout(() => {
      const browser = browserRef.current
      const rows = visibleRowsRef.current
      // 虚拟化模式下目标行可能根本没挂载：行高统一，直接按行号算 scrollTop，
      // 滚动事件会把窗口移到目标附近，行随之渲染出来。
      if (browser && rows.length > TREE_VIRTUAL_THRESHOLD) {
        const index = rows.findIndex((row) => row.id === targetId && row.kind !== 'relationGroup')
        if (index >= 0) {
          browser.scrollTop = Math.max(0, 14 + index * TREE_ROW_H - (browser.clientHeight - TREE_ROW_H) / 2)
          return
        }
      }
      const selector = kind === 'relation'
        ? `[data-relation-id="${CSS.escape(targetId)}"]`
        : `[data-tree-id="${CSS.escape(targetId)}"]`
      document.querySelector(selector)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 60)
  }

  /**
   * 华望式「树上高亮」统一入口（对标 SelectOnTreeAction）：
   * 切项目页 → 展开祖先 → 滚动居中 → 设为持久选中态。
   *
   * <p>高亮即树的选中态：element / diagram / relation 三态互斥，一直保持到用户
   * 点选别的节点，不再像旧实现那样 2.4 秒后消失。引用型属性、画布、属性面板、
   * 关系行都走这一个入口，行为与华望一致。</p>
   */
  const selectOnTree = ({ kind, id }: ModelReference) => {
    // 持久选中：三态互斥，保证属性面板与树高亮指向同一对象。
    if (kind === 'diagram') {
      setSelectedDiagramId(id)
      setSelectedId(null)
      setSelectedRelationId(null)
    } else if (kind === 'relation') {
      setSelectedRelationId(id)
      setSelectedId(null)
      setSelectedDiagramId(null)
    } else {
      setSelectedId(id)
      setTreeElementSelectionId(id)
      setSelectedDiagramId(null)
      setSelectedRelationId(null)
    }
    setTreeFilter('')
    revealInTree(id, kind)
    say('已在模型树中定位「{name}」', { name: referenceDetails({ kind, id }, 14)?.name ?? id })
  }

  /** 属性面板和菜单显式定位元素时高亮树行。 */
  const locateInTree = (elementId: string) => selectOnTree({ kind: 'element', id: elementId })

  /**
   * 模型树拖放：把已有元素拖到「图」节点上 → 真正加入该图并生成记法。
   * 语义同画布拖放（图只是视图，不拥有元素），落点按该图已有记法数量自动排布。
   */
  const addElementToDiagram = async (diagramId: string, elementId: string) => {
    const diagram = model.diagrams.find((item) => item.id === diagramId)
    const element = model.elements.find((item) => item.id === elementId)
    if (!diagram || !element) {
      return
    }
    if (diagram.elementIds.includes(elementId)) {
      jumpToDiagram(diagramId)
      setSelectedId(elementId)
      say('「{element}」已在「{diagram}」中，已切换到该图', { element: element.name, diagram: diagram.name })
      return
    }
    const placed = model.notations.filter((notation) => notation.diagramId === diagramId).length
    const x = Math.round(clamp(36 + (placed % 3) * 196, 0, canvas.maxX))
    const y = Math.round(clamp(36 + Math.floor(placed / 3) * 128, 0, canvas.maxY))
    const ok = await runCommand('ADD_TO_DIAGRAM', { diagramId, elementId, x, y })
    if (ok) {
      jumpToDiagram(diagramId)
      setSelectedId(elementId)
      setSelectedDiagramId(null)
      setExpanded((previous) => new Set(previous).add(diagramId))
      say('已把「{element}」加入「{diagram}」并落在 ({x}, {y})', { element: element.name, diagram: diagram.name, x, y })
    }
  }

  const locateInDiagram = (elementId: string) => {    const diagram = model.diagrams.find((item) => item.elementIds.includes(elementId))
    if (diagram) {
      jumpToDiagram(diagram.id)
      setSelectedId(elementId)
      say('已定位到「{diagram}」', { diagram: diagram.name })
    } else {
      say('该元素尚未加入任何图，可用右键「加入当前图」')
    }
    setMenu(null)
  }

  /**
   * 搜索 / 引用面板的跳转：打开元素所在的图并把视口中心对准它的记法。
   * 优先留在当前图（元素就在当前图时不切图），否则取第一张包含它的图。
   * 主选中走 selectedId（selectionSet 会自动回退成单选），切图清多选的
   * 副作用不会把刚定位的对象冲掉。
   */
  const focusElementInDiagram = (elementId: string, diagramId?: string) => {
    const diagram = diagramId
      ? model.diagrams.find((item) => item.id === diagramId)
      : (activeDiagramId && model.diagrams.find((item) => item.id === activeDiagramId && item.elementIds.includes(elementId)))
        ?? model.diagrams.find((item) => item.elementIds.includes(elementId))
    setSelectedId(elementId)
    setSelectedDiagramId(null)
    setSelectedRelationId(null)
    setTreeElementSelectionId(elementId)
    revealInTree(elementId)
    if (!diagram) {
      return
    }
    jumpToDiagram(diagram.id)
    const notation = model.notations.find((item) => item.diagramId === diagram.id && item.elementId === elementId && !isNotationInstance(item.id))
    if (notation) {
      positionedDiagram.current = JSON.stringify([activeProjectId, diagram.id])
      setPan({
        x: notation.x + notation.width / 2 - viewportWidth / (2 * zoom),
        y: notation.y + notation.height / 2 - viewportHeight / (2 * zoom),
      })
    }
  }

  const diagramForReference = ({ kind, id }: ModelReference): Diagram | undefined => {
    if (kind === 'diagram') return diagramById.get(id)
    const relation = kind === 'relation' ? relationById.get(id) : undefined
    if (kind === 'relation' && !relation) return undefined
    const contains = (diagram: Diagram) => relation
      ? diagram.elementIds.includes(relation.sourceId) && diagram.elementIds.includes(relation.targetId)
      : diagram.elementIds.includes(id)
    const current = activeDiagramId ? diagramById.get(activeDiagramId) : undefined
    return current && contains(current) ? current : model.diagrams.find(contains)
  }

  const focusReferenceInDiagram = (reference: ModelReference, diagram: Diagram) => {
    if (reference.kind === 'element') {
      focusElementInDiagram(reference.id, diagram.id)
      return
    }
    jumpToDiagram(diagram.id)
    selectOnTree(reference)
    if (reference.kind === 'relation') {
      const relation = relationById.get(reference.id)
      if (!relation) return
      const route = readRoute(relation.properties, diagram.id)
      const centers = model.notations.filter((item) => item.diagramId === diagram.id
        && (item.elementId === relation.sourceId || item.elementId === relation.targetId))
        .map((item) => ({ x: item.x + item.width / 2, y: item.y + item.height / 2 }))
      const points = route?.length ? route : centers
      if (points.length === 0) return
      const center = routeMidpoint(points)
      positionedDiagram.current = JSON.stringify([activeProjectId, diagram.id])
      setPan({ x: center.x - viewportWidth / (2 * zoom), y: center.y - viewportHeight / (2 * zoom) })
    }
  }

  /** 搜索面板回车 / 点击：按命中类型跳转，随后关闭面板。 */
  const activateSearchResult = (result: SearchResult) => {
    closeSearch()
    if (result.kind === 'element') {
      focusElementInDiagram(result.id)
      say('已定位到「{name}」', { name: result.name })
      return
    }
    if (result.kind === 'diagram') {
      activateTreeDiagram(result.id)
      say('已打开图「{name}」', { name: result.name })
      return
    }
    const relation = model.relationships.find((item) => item.id === result.id)
    if (!relation) {
      return
    }
    setSelectedRelationId(relation.id)
    setSelectedId(null)
    setSelectedDiagramId(null)
    const diagram = (activeDiagramId
      && model.diagrams.find((item) => item.id === activeDiagramId
        && item.elementIds.includes(relation.sourceId) && item.elementIds.includes(relation.targetId)))
      ?? model.diagrams.find((item) => item.elementIds.includes(relation.sourceId) && item.elementIds.includes(relation.targetId))
    if (diagram) {
      jumpToDiagram(diagram.id)
    }
    say('已选中关系「{name}」', { name: result.name })
  }

  /* ── B3 校验与追溯：底部坞（问题面板 / 需求覆盖矩阵），数据全部来自服务端 /api/validation ── */

  /** 打开底部坞并立即拉一次权威校验报告（不等 debounce）。 */
  const openBottomDock = useCallback((tab: 'problems' | 'coverage') => {
    setBottomDockTab(tab)
    setBottomDockOpen(true)
    void loadValidation()
  }, [loadValidation])

  /** 点击一条校验问题：元素→选中并在图中定位；图→打开该图。 */
  const locateProblem = (issue: ValidationIssue) => {
    if (issue.targetType === 'diagram') {
      activateTreeDiagram(issue.targetId)
      say('已打开图「{name}」', { name: issue.targetName })
      return
    }
    if (issue.targetType === 'relationship') { selectTreeRelation(issue.targetId); revealInTree(issue.targetId, 'relation'); return }
    focusElementInDiagram(issue.targetId)
    say('已定位到「{name}」', { name: issue.targetName })
  }

  /** 点击覆盖矩阵里的来源元素 / 需求名：选中并在图中定位。 */
  const locateCoverageRef = (refId: string, refName: string) => {
    focusElementInDiagram(refId)
    say('已定位到「{name}」', { name: refName })
  }

  const validationCounts = validationReport?.counts ?? { error: 0, warning: 0, info: 0 }
  const totalProblems = validationCounts.error + validationCounts.warning + validationCounts.info
  const validationCurrent = validationProject.current === activeProjectId && validationReport?.revision === model.revision
    && !validationLoading && !validationError

  const filteredProblems = useMemo(() => {
    const rank = { error: 0, warning: 1, info: 2 } as const
    const issues = [...(validationReport?.issues ?? [])]
    issues.sort((a, b) => rank[a.severity] - rank[b.severity] || a.targetName.localeCompare(b.targetName))
    return problemFilter === 'all' ? issues : issues.filter((issue) => issue.severity === problemFilter)
  }, [validationReport, problemFilter])

  const filteredCoverage = useMemo(() => {
    const coverage = validationReport?.coverage ?? []
    switch (coverageFilter) {
      case 'unsatisfied': return coverage.filter((item) => !item.satisfied)
      case 'unverified': return coverage.filter((item) => !item.verified)
      case 'uncovered': return coverage.filter((item) => !item.satisfied || !item.verified)
      default: return coverage
    }
  }, [validationReport, coverageFilter])

  const coverageSummary = validationReport?.coverageSummary ?? { total: 0, satisfied: 0, verified: 0, fullyCovered: 0 }

  /**
   * 导出用的独立 SVG：还原整图画布、铺白底、把运行时 CSS 计算样式内联到每个节点
   * （节点文字 / 连线标签的字体与颜色来自 styles.css，脱离页面会丢样式），
   * 并剔除选择圈 / 拖拽手柄 / 框选等纯交互图元（data-export="omit"）。
   */
  const buildExportSvg = (selectionOnly = false): SVGSVGElement | null => {
    const svg = svgRef.current
    if (!svg) {
      return null
    }
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    // 导出的是整张图，不是当前视口：缩放平移后的 viewBox 必须还原成完整内容。
    // 画布基准只用于空图。按实际图面取导出范围，避免裁切长连线和扩展后的图框。
    const pad = 32
    // 选中环 / 拖拽手柄等标记不参与包围盒：先临时隐藏再量，导出区域才不受选择状态影响。
    const omitted = Array.from(svg.querySelectorAll('[data-export="omit"]')) as SVGElement[]
    const savedDisplay = omitted.map((node) => node.style.display)
    omitted.forEach((node) => { node.style.display = 'none' })
    const selectedGroups = [...svg.querySelectorAll<SVGGraphicsElement>('[data-canvas-selected="true"]')]
    const boxes = selectionOnly ? selectedGroups.map(node => node.getBBox()).filter(box => box.width > 0 || box.height > 0) : []
    if (selectionOnly && !boxes.length) { omitted.forEach((node, index) => { node.style.display = savedDisplay[index] }); say('请先在画布中选中要导出的图形或连线'); return null }
    const liveBox = selectionOnly ? { x: Math.min(...boxes.map(b => b.x)), y: Math.min(...boxes.map(b => b.y)), width: Math.max(...boxes.map(b => b.x + b.width)) - Math.min(...boxes.map(b => b.x)), height: Math.max(...boxes.map(b => b.y + b.height)) - Math.min(...boxes.map(b => b.y)) } : svg.getBBox()
    omitted.forEach((node, index) => { node.style.display = savedDisplay[index] })
    const box = liveBox.width > 0 && liveBox.height > 0
      ? {
        x: Math.floor(liveBox.x - pad),
        y: Math.floor(liveBox.y - pad),
        w: Math.ceil(liveBox.width + pad * 2),
        h: Math.ceil(liveBox.height + pad * 2),
      }
      : { x: 0, y: 0, w: canvas.width, h: canvas.height }
    clone.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`)
    clone.setAttribute('width', String(box.w))
    clone.setAttribute('height', String(box.h))
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    rect.setAttribute('x', String(box.x))
    rect.setAttribute('y', String(box.y))
    rect.setAttribute('width', String(box.w))
    rect.setAttribute('height', String(box.h))
    rect.setAttribute('fill', EXPORT_PAPER)
    const styleProps = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity',
      'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family',
      'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'paint-order']
    const inlineStyles = (live: Element, copy: Element) => {
      if (copy.getAttribute('data-export') === 'omit') {
        copy.remove()
        return
      }
      const computed = window.getComputedStyle(live)
      const usesCanvasPaper = live.getAttribute('fill') === CANVAS_PAPER
      let css = ''
      for (const prop of styleProps) {
        const value = prop === 'fill' && usesCanvasPaper ? EXPORT_PAPER : computed.getPropertyValue(prop)
        if (value) {
          css += `${prop}:${value};`
        }
      }
      copy.setAttribute('style', css)
      if (usesCanvasPaper) copy.setAttribute('fill', EXPORT_PAPER)
      const liveChildren = Array.from(live.children)
      const copyChildren = Array.from(copy.children)
      for (let index = 0; index < liveChildren.length; index += 1) {
        inlineStyles(liveChildren[index], copyChildren[index])
      }
    }
    inlineStyles(svg, clone)
    if (selectionOnly) {
      const prune = (node: Element, inside = false) => {
        const selected = inside || node.getAttribute('data-canvas-selected') === 'true'
        for (const child of [...node.children]) {
          if (child.tagName.toLowerCase() === 'defs') continue
          if (!selected && child.getAttribute('data-canvas-selected') !== 'true' && !child.querySelector('[data-canvas-selected="true"]')) child.remove()
          else prune(child, selected)
        }
      }
      prune(clone)
    }
    // 背景在样式内联之后插入，保持原图和克隆节点的索引一致。
    clone.insertBefore(rect, clone.firstChild)
    return clone
  }

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const exportSvg = () => {
    const clone = buildExportSvg()
    if (!clone) {
      return
    }
    const source = new XMLSerializer().serializeToString(clone)
    downloadBlob(new Blob([source], { type: 'image/svg+xml' }), `${activeDiagramObj?.name ?? 'diagram'}.svg`)
  }

  const exportConfigured = async () => {
    const clone = buildExportSvg(outputScope === 'selection'); if (!clone) return
    try {
      const { rasterizeSvg, downloadDelivery } = await import('./diagramDelivery')
      const source = new XMLSerializer().serializeToString(clone), filename = `${activeDiagramObj?.name ?? 'diagram'}${outputScope === 'selection' ? '-选区' : ''}`
      const blob = outputFormat === 'svg' ? new Blob([source], { type: 'image/svg+xml' }) : await rasterizeSvg(source, Number(clone.getAttribute('width')), Number(clone.getAttribute('height')), outputDpi)
      downloadDelivery(blob, filename + '.' + outputFormat); setOutputDialog(false); say('图形已按所选范围和输出精度导出')
    } catch (error) { say('导出失败：{error}', { error: errorMessage(error) }) }
  }

  /** PNG 导出：独立 SVG 栅格化到 2× 画布。 */
  const exportPng = async () => {
    const clone = buildExportSvg()
    if (!clone) {
      return
    }
    const source = new XMLSerializer().serializeToString(clone)
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
    try {
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('SVG 栅格化失败'))
        image.src = url
      })
      const scale = 2
      const raster = document.createElement('canvas')
      raster.width = Number(clone.getAttribute('width')) * scale
      raster.height = Number(clone.getAttribute('height')) * scale
      const context = raster.getContext('2d')
      if (!context) {
        throw new Error('当前浏览器不支持 Canvas 2D')
      }
      context.fillStyle = EXPORT_PAPER
      context.fillRect(0, 0, raster.width, raster.height)
      context.drawImage(image, 0, 0, raster.width, raster.height)
      const blob = await new Promise<Blob | null>((resolve) => raster.toBlob(resolve, 'image/png'))
      if (!blob) {
        throw new Error('PNG 编码失败')
      }
      downloadBlob(blob, `${activeDiagramObj?.name ?? 'diagram'}.png`)
      say('已导出 PNG（{width}×{height}）', { width: raster.width, height: raster.height })
    } catch (error) {
      say('导出 PNG 失败：{error}', { error: errorMessage(error) })
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  /* ---------------- B4 模型交付报告 ---------------- */

  /**
   * 打开报告：先拉一次服务端权威校验 / 覆盖（保证交付数据最新），再用当前快照装配
   * 自包含 HTML。校验接口失败不阻断——退回已有缓存继续生成，并在 overlay 上提示。
   */
  const openReport = async () => {
    setReportOpen(true)
    setReportHtml('')
    setReportError(null)
    let validation = validationReport
    try {
      validation = await getValidation()
      setValidationReport(validation)
    } catch (error) {
      if (!validation) setReportError(errorMessage(error))
    }
    try {
      const html = buildModelReportHtml({
        projectName: workspace?.currentProjectName ?? projectRoot?.name ?? t('未命名项目'),
        model: stylePreview(modelRef.current, projectStyles),
        elements: projectElements,
        validation,
        labels: { type: typeLabel, diagram: diagramLabel, relation: relationLabel },
        generatedAt: new Date(),
        persistence: health?.persistence,
      })
      setReportHtml(html)
    } catch (error) {
      setReportError(errorMessage(error))
    }
  }

  const closeReport = useCallback(() => setReportOpen(false), [])

  const exportReportHtml = () => {
    if (!reportHtml) return
    const name = workspace?.currentProjectName ?? projectRoot?.name ?? 'model'
    downloadBlob(new Blob([reportHtml], { type: 'text/html;charset=utf-8' }), `${name}-${t('模型报告')}.html`)
    say('已导出模型报告 HTML')
  }

  const printReport = () => {
    const frame = reportFrameRef.current
    if (!frame?.contentWindow) {
      say('报告尚未就绪')
      return
    }
    frame.contentWindow.focus()
    frame.contentWindow.print()
  }

  // Esc 关闭报告 overlay（与全局搜索一致的退出方式）。
  useEffect(() => {
    if (!reportOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeReport()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reportOpen, closeReport])

  /** 从最新快照读某对象（元素或关系）的标签值：供键值编辑器构造下一张表，避免过期闭包。 */
  const readLatestTagged = (id: string): Record<string, string> => {
    const snapshot = modelRef.current
    const element = snapshot.elements.find((item) => item.id === id)
    if (element) return element.taggedValues ?? {}
    const relation = snapshot.relationships.find((item) => item.id === id)
    return relation?.taggedValues ?? {}
  }

  /** 整张标签值表一次落库：UPDATE_PROPERTY key=taggedValues，一次命令一步撤销。
   *  返回命令 Promise，供编辑器把连续编辑串成链——后一次提交等前一次落库后再读最新快照，
   *  避免快速「失焦改值→点删除」时两条命令共用同一 baseRevision 而第二条 409 丢失。 */
  const commitTaggedValues = (id: string, next: Record<string, string>) =>
    runCommand('UPDATE_PROPERTY', { id, key: 'taggedValues', value: next })

  /* ---------------- XMI 导入导出 ---------------- */

  /** 导出：把服务端生成的交换文件取回本地。 */
  const runExport = async (kind: 'xmi' | 'sidecar' | 'native') => {
    beginBusy()
    try {
      if (kind === 'xmi') {
        await exportXmi()
        say('已导出 XMI 语义文件 model.xmi')
      } else if (kind === 'sidecar') {
        await exportSidecar()
        say('已导出布局侧车 model.di.json')
      } else {
        await exportNative()
        say('已导出项目快照 model.scofen.json')
      }
    } catch (error) {
      say('导出失败：{error}', { error: errorMessage(error) })
    } finally {
      endBusy()
    }
  }

  const openImportDialog = () => {
    setImportDialog({ semantic: '', semanticName: '', sidecar: '', sidecarName: '' })
    setMenu(null)
  }

  /** 读取用户选择的文件：语义文件与侧车分别读入同一对话框状态。 */
  const pickImportFile = async (target: 'semantic' | 'sidecar', file: File | undefined) => {
    if (!file) {
      return
    }
    try {
      const text = await file.text()
      setImportDialog((current) => {
        if (!current) {
          return current
        }
        return target === 'semantic'
          ? { ...current, semantic: text, semanticName: file.name }
          : { ...current, sidecar: text, sidecarName: file.name }
      })
    } catch (error) {
      say('读取文件失败：{error}', { error: errorMessage(error) })
    }
  }

  /**
   * 提交导入。
   *
   * <p>导入语义是「整包替换当前项目」：当前项目的元素、关系、图与记号会被整体换掉
   * （通用扩展包除外，它是每个项目自带的系统公共内容）。撤销一次即可回到导入前。</p>
   */
  const submitImport = async () => {
    if (!importDialog || !importDialog.semantic.trim()) {
      say('请先选择 XMI 语义文件')
      return
    }
    // 导入是整包替换模型，必须排在队列里：与并发的命令交错会写坏模型。
    await enqueueWrite(async () => {
      try {
        const patch = await importXmi({
          semantic: importDialog.semantic,
          sidecar: importDialog.sidecar.trim() ? importDialog.sidecar : undefined,
        })
        revisionRef.current = patch.revision
        setImportDialog(null)
        // 整包替换后重新校验标签，仅保留仍存在的图和对象。
        setSelectedId(null)
        setSelectedDiagramId(null)
        setSelectedRelationId(null)
        setRelationTool(null)
        setRelationSource(null)
        setActiveViewId('')
        setExpanded(new Set())
        await refresh()
        say(importDialog.sidecar.trim()
          ? '已导入模型（rev {revision}）· {count} 个对象受影响 · 可撤销'
          : '已导入模型（rev {revision}）· {count} 个对象受影响 · 未提供布局侧车，规范图由服务端重排',
        { revision: patch.revision, count: patch.affectedIds.length })
      } catch (error) {
        say('导入失败：{error}', { error: errorMessage(error) })
      }
    })
  }

  const toSvgPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current
    if (!svg) {
      return { x: 0, y: 0 }
    }
    const point = svg.createSVGPoint()
    point.x = clientX
    point.y = clientY
    const matrix = svg.getScreenCTM()
    if (!matrix) {
      return { x: 0, y: 0 }
    }
    const transformed = point.matrixTransform(matrix.inverse())
    return { x: transformed.x, y: transformed.y }
  }

  const handlePointerDown = (
    event: ReactPointerEvent<SVGElement>,
    element: ModelElement,
    x: number,
    y: number,
  ) => {
    if (event.button !== 0 || !event.isPrimary || presentation || shapeResize || edgeDrag) return
    event.preventDefault()
    svgRef.current?.focus({ preventScroll: true })
    setTreeElementSelectionId(null)
    // 连线模式下节点点击不再进入拖拽，而是依次作为关系的起点 / 终点。
    if (relationTool) {
      event.stopPropagation()
      setSelectedId(element.id)
      setSelectedDiagramId(null)
      void handleRelationPick(element.id)
      return
    }
    // Shift/Ctrl/⌘+点选：切换多选成员，不起拖拽；阻止冒泡免得画布把 Shift 当平移。
    if (hasSelectionModifier(event)) {
      event.stopPropagation()
      toggleCanvasPick('element', element.id)
      return
    }
    if (!canEditCanvas || positionLocked.has(element.id) || positionById.get(element.id)?.compartmentRow) {
      event.stopPropagation()
      selectCanvasPicks([{ kind: 'element', id: element.id }])
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    // 按住已多选成员：保持整组选择并整体拖动；点普通图形则收敛为单选。
    const groupDrag = selectionSet.size > 1 && selectionSet.has(element.id)
    const pick: CanvasPick = { kind: 'element', id: element.id }
    selectCanvasPicks(groupDrag ? [...activePicks.filter(({ kind, id }) => kind !== pick.kind || id !== pick.id), pick] : [pick])
    // 未落库的方向键微调并进本次拖拽：起手坐标已含偏移，松手一次写回，避免两条命令竞态。
    if (nudge) {
      if (nudgeTimer.current !== null) {
        window.clearTimeout(nudgeTimer.current)
        nudgeTimer.current = null
      }
      setNudge(null)
    }
    const groupIds = groupDrag ? movableSelection : movableFieldSelection(new Set([element.id]), fieldGroups)
    const group = notationPositions
      .filter((item) => groupIds.has(item.element.id) && !positionLocked.has(item.element.id) && item.element.id !== element.id)
      .map((item) => ({ id: item.element.id, originX: item.x, originY: item.y }))
    const movingIds = new Set([element.id, ...group.map(member => member.id)])
    const alignable = (item: CanvasPosition) => {
      const variant = shapeVariantOf(item.element.type, item.style)
      return !item.compartmentRow && !isBackdropShape(shapeOf(item.element.type)) && variant !== 'layer' && variant !== 'container'
        && passesLegend(item.element.id)
    }
    const selectedShapes = activeDiagramKind === 'seq' ? [] : positions.filter(item => movingIds.has(item.element.id) && alignable(item))
    let alignment: DragState['alignment']
    if (selectedShapes.some(item => item.element.id === element.id)) {
      const left = Math.min(...selectedShapes.map(item => item.x))
      const top = Math.min(...selectedShapes.map(item => item.y))
      alignment = {
        bounds: { x: left, y: top, w: Math.max(...selectedShapes.map(item => item.x + item.w)) - left,
          h: Math.max(...selectedShapes.map(item => item.y + item.h)) - top },
        references: positions.filter(item => !movingIds.has(item.element.id) && alignable(item)
          && item.x < clampedPan.x + viewWidth && item.x + item.w > clampedPan.x
          && item.y < clampedPan.y + viewHeight && item.y + item.h > clampedPan.y),
      }
    }
    gestureRoutes.current = baseRoutes
    const notationOrigin = activeDiagramKind === 'pkg'
      ? notationPositions.find(item => item.element.id === element.id) : undefined
    const originX = notationOrigin?.x ?? x
    const originY = notationOrigin?.y ?? y
    setDrag({
      elementId: element.id,
      pointerId: event.pointerId,
      viewport: clampedPan,
      unitsPerPixel: pixelsToUnits(1),
      originX,
      originY,
      clientStart: { x: event.clientX, y: event.clientY },
      x: originX,
      y: originY,
      moved: false,
      group,
      alignment,
    })
  }

  /**
   * 屏幕像素 → 模型单位：getScreenCTM 的 a 分量就是「一个模型单位占多少像素」。
   * 用它换算比拿 viewBox 宽除以面板宽更准——两者宽高比不一致时 SVG 会留白，
   * 按面板宽换算会让拖动距离差一档，缩放越多越明显。
   */
  const pixelsToUnits = useCallback((pixels: number): number => {
    const matrix = svgRef.current?.getScreenCTM()
    return matrix && matrix.a > 0 ? pixels / matrix.a : pixels / zoom
  }, [zoom])

  const viewWidth = viewportWidth / zoom
  const viewHeight = viewportHeight / zoom

  /** 平移落点夹紧：视口始终与内容保留一段可见交集（规则见 clampPanTo）。 */
  const clampPan = useCallback(
    (x: number, y: number, level = zoom) => clampPanTo(
      x,
      y,
      drawingBounds ?? { left: 0, top: 0, right: canvas.maxX, bottom: canvas.maxY },
      viewportWidth / level,
      viewportHeight / level,
      level,
    ),
    [drawingBounds, canvas.maxX, canvas.maxY, viewportWidth, viewportHeight, zoom],
  )

  // 移动最外侧图形会改变图框边界。拖动期间沿用起手视口，避免平移量被重复算进鼠标位移。
  const clampedPan = drag?.viewport ?? (pan.anchored ? pan : clampPan(pan.x, pan.y))
  const viewBox = edgeDrag?.viewBox ?? `${clampedPan.x} ${clampedPan.y} ${viewWidth} ${viewHeight}`

  const panFrom = useCallback((origin: typeof pan, dx: number, dy: number): typeof pan => {
    const x = origin.x + dx
    const y = origin.y + dy
    const limited = clampPan(x, y)
    if (!origin.anchored) return limited
    // An anchored view can be beyond the usual limits. Move toward them without jumping.
    const nextX = clamp(limited.x, Math.min(origin.x, x), Math.max(origin.x, x))
    const nextY = clamp(limited.y, Math.min(origin.y, y), Math.max(origin.y, y))
    return { x: nextX, y: nextY, anchored: nextX !== limited.x || nextY !== limited.y }
  }, [clampPan])

  const applyZoom = (next: number) => {
    if (!Number.isFinite(next)) return
    const level = clamp(Number(next.toFixed(3)), ZOOM_MIN, ZOOM_MAX)
    setPan(clampPan(
      clampedPan.x + viewWidth / 2 - viewportWidth / (2 * level),
      clampedPan.y + viewHeight / 2 - viewportHeight / (2 * level),
      level,
    ))
    setZoom(level)
  }

  /**
   * 按屏幕像素量平移视口（滚轮 / 触摸板双指）：deltaY 为正就是「往下滚」，
   * 视口跟着往下移，所以 pan 增大。注意与拖动相反——拖动是内容跟着手指走，
   * 滚动是视口跟着滚动方向走，两条手势的符号本来就不该一样。
   */
  const panByPixels = useCallback((dx: number, dy: number) => {
    const x = pixelsToUnits(dx)
    const y = pixelsToUnits(dy)
    setPan((current) => {
      const actual = current.anchored ? current : clampPan(current.x, current.y)
      return panFrom(actual, x, y)
    })
  }, [clampPan, panFrom, pixelsToUnits])

  /** 小地图点击 / 拖动：把视口中心移到落点对应的模型坐标（仍走夹紧）。 */
  const minimapJump = useCallback((clientX: number, clientY: number) => {
    const svg = minimapRef.current
    if (!svg) {
      return
    }
    const point = svg.createSVGPoint()
    point.x = clientX
    point.y = clientY
    const matrix = svg.getScreenCTM()
    if (!matrix) {
      return
    }
    const anchor = point.matrixTransform(matrix.inverse())
    setPan(clampPan(anchor.x - viewWidth / 2, anchor.y - viewHeight / 2))
  }, [clampPan, viewWidth, viewHeight])

  /** 小地图取样范围：内容包围盒外扩 20 单位；空图退回名义画布。 */
  const minimapViewBox = (() => {
    const left = (drawingBounds?.left ?? 0) - 20
    const top = (drawingBounds?.top ?? 0) - 20
    const width = (drawingBounds ? drawingBounds.right - drawingBounds.left : viewportWidth) + 40
    const height = (drawingBounds ? drawingBounds.bottom - drawingBounds.top : viewportHeight) + 40
    return `${left} ${top} ${width} ${height}`
  })()

  /** 以光标为锚点缩放：光标下的模型点保持不动，缩放后不会丢掉正在看的目标。 */
  const zoomAtCursor = useCallback((clientX: number, clientY: number, deltaY: number) => {
    const svg = svgRef.current
    if (!svg) {
      return
    }
    const point = svg.createSVGPoint()
    point.x = clientX
    point.y = clientY
    const matrix = svg.getScreenCTM()
    if (!matrix) {
      return
    }
    const anchor = point.matrixTransform(matrix.inverse())
    if (deltaY === 0) return
    const next = Number(clamp(zoom * (deltaY < 0 ? 1.12 : 1 / 1.12), ZOOM_MIN, ZOOM_MAX).toFixed(3))
    if (Math.abs(next - zoom) < 0.0001) {
      return
    }
    const ratio = zoom / next
    setPan(clampPan(
      anchor.x - (anchor.x - clampedPan.x) * ratio,
      anchor.y - (anchor.y - clampedPan.y) * ratio,
      next,
    ))
    setZoom(next)
  }, [zoom, clampedPan.x, clampedPan.y, clampPan])

  // 滚轮监听必须是非 passive 的原生监听：React 的 onWheel 走被动通道，preventDefault 无效。
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) {
      return
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      // 双指滚动 / 鼠标滚轮平移，捏合与 Ctrl/⌘+滚轮缩放：Chrome 把触摸板捏合报成带
      // ctrlKey 的滚轮事件，所以两条手势天然分得开，不必再让滚动去抢缩放。
      if (event.ctrlKey || event.metaKey) {
        zoomAtCursor(event.clientX, event.clientY, event.deltaY)
        return
      }
      // deltaMode=1 是「按行」计（部分鼠标滚轮），一行折 16 像素；触摸板给的就是像素。
      const scale = event.deltaMode === 1 ? 16 : 1
      panByPixels(event.deltaX * scale, event.deltaY * scale)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [activeViewId, zoomAtCursor, panByPixels])

  const handleCanvasPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (shapeResize || edgeDrag) return
    const onBackground = event.target === event.currentTarget
    const onFrame = event.target instanceof Element && event.target.hasAttribute('data-frame-pan')
    if (event.button === 0 && onBackground && event.pointerType !== 'touch' && !presentation) {
      if (relationTool) {
        if (!pickingSequenceEndpoint) setRelationSource(null)
        return
      }
      if (legendMatches) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      const start = toSvgPoint(event.clientX, event.clientY)
      setMarquee({ startX: start.x, startY: start.y, x: start.x, y: start.y })
      return
    }
    if (event.button !== 1 && !(event.button === 0 &&
      (onFrame || (onBackground && (presentation || event.pointerType === 'touch'))))) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setPanDrag({ startX: event.clientX, startY: event.clientY, origin: clampedPan })
  }

  const framePanHandle = ({ x, y, w, h }: RouteRect) => (
    <rect x={x} y={y} width={w} height={h} fill="none" stroke="transparent" strokeWidth={12}
      vectorEffect="non-scaling-stroke" pointerEvents="stroke" className="frame-pan-handle"
      data-frame-pan="true" data-export="omit" aria-hidden="true" />
  )

  const takePointer = () => {
    cancelAnimationFrame(gestureFrame.current)
    gestureFrame.current = 0
    const point = latestPointer.current
    latestPointer.current = null
    return point
  }

  const moveNodeTo = (gesture: DragState, client: RoutePoint): DragState => {
    const members = gesture.group ?? []
    const min = { x: -Math.min(gesture.originX, ...members.map(item => item.originX)),
      y: -Math.min(gesture.originY, ...members.map(item => item.originY)) }
    const max = { x: canvas.maxX - Math.max(gesture.originX, ...members.map(item => item.originX)),
      y: canvas.maxY - Math.max(gesture.originY, ...members.map(item => item.originY)) }
    // 选中后工具条可能换行。只将指针在屏幕上的位移换算到模型，忽略画布本身的偏移。
    const { clientStart, unitsPerPixel } = gesture
    const raw = {
      x: clamp((client.x - clientStart.x) * unitsPerPixel, min.x, max.x),
      y: clamp((client.y - clientStart.y) * unitsPerPixel, min.y, max.y),
    }
    if (Math.hypot(raw.x, raw.y) <= 2 * unitsPerPixel) {
      return { ...gesture, x: gesture.originX, y: gesture.originY, moved: false, guides: undefined }
    }
    const snapped = authoring.showGuides && gesture.alignment ? alignDrag(gesture.alignment.bounds, gesture.alignment.references, raw, min, max, 6 * unitsPerPixel) : undefined
    const offset = authoring.snapToGrid ? { x: clamp(Math.round((gesture.originX + raw.x) / authoring.gridSize) * authoring.gridSize - gesture.originX, min.x, max.x),
      y: clamp(Math.round((gesture.originY + raw.y) / authoring.gridSize) * authoring.gridSize - gesture.originY, min.y, max.y) }
      : snapped?.delta ?? { x: clamp(Math.round(raw.x), min.x, max.x), y: clamp(Math.round(raw.y), min.y, max.y) }
    return { ...gesture, x: gesture.originX + offset.x, y: gesture.originY + offset.y,
      moved: offset.x !== 0 || offset.y !== 0, guides: !authoring.snapToGrid && snapped ? snapped.guides : undefined }
  }

  const startShapeResize = (event: ReactPointerEvent<SVGRectElement>, elementId: string, handle: ResizeHandle) => {
    if (event.button !== 0 || !event.isPrimary || !canEditCanvas || positionLocked.has(elementId) || !activeDiagramId || shapeResize || drag || nudge) return
    const notation = notationPositions.find(position => position.element.id === elementId)
    if (!notation) return
    const display = positionById.get(elementId)
    const origin = display?.packageMembers ? { ...notation, h: display.h } : notation
    event.preventDefault()
    event.stopPropagation()
    gestureRoutes.current = baseRoutes
    const rows = fieldGroups.find(group => group.header.element.id === elementId)?.rows ?? []
    setShapeResize({
      elementId,
      pointerId: event.pointerId,
      handle,
      start: toSvgPoint(event.clientX, event.clientY),
      origin,
      rect: origin,
      rows: rows.map(row => ({ id: row.element.id, rect: row })),
    })
  }

  const moveShapeResize = (gesture: ShapeResizeState, point: RoutePoint, proportional: boolean) => {
    const delta = { x: point.x - gesture.start.x, y: point.y - gesture.start.y }
    const rect = Math.hypot(delta.x, delta.y) < pixelsToUnits(2) ? gesture.origin
      : resizeShape(gesture.origin, gesture.handle, delta, canvas, proportional)
    return rect.x === gesture.rect.x && rect.y === gesture.rect.y && rect.w === gesture.rect.w && rect.h === gesture.rect.h
      ? gesture : { ...gesture, rect }
  }

  const cancelShapeResize = () => {
    takePointer()
    gestureRoutes.current = null
    setShapeResize(null)
  }

  const cancelNodeDrag = () => {
    takePointer()
    gestureRoutes.current = null
    setDrag(null)
  }

  const cancelEdgeDrag = () => {
    takePointer()
    gestureRoutes.current = null
    setEdgeDrag(null)
  }

  const moveEdgeTo = (gesture: EdgeDragState, point: RoutePoint): EdgeDragState => {
    const delta = { x: point.x - gesture.startX, y: point.y - gesture.startY }
    if (gesture.endpoint) {
      const source = gesture.endpoint === 'source'
      const anchor = nearestRouteAnchor(point, source ? gesture.sourceRect : gesture.targetRect,
        source ? gesture.sourceFootprint : gesture.targetFootprint)
      const moved = Math.hypot(delta.x, delta.y) > 2 / zoom
      const previous = source ? gesture.sourceAnchor : gesture.targetAnchor
      return previous?.side === anchor.side && previous.ratio === anchor.ratio && moved === gesture.moved
        ? gesture : { ...gesture, [source ? 'sourceAnchor' : 'targetAnchor']: anchor, moved }
    }
    const points = Math.hypot(delta.x, delta.y) <= 2 / zoom ? gesture.orig :
      moveRouteSegment(gesture.orig, gesture.segment, delta,
        { rect: gesture.sourceRect, footprint: gesture.sourceFootprint },
        { rect: gesture.targetRect, footprint: gesture.targetFootprint }, gesture.straight)
    const moved = gesture.orig.length !== points.length || points.some(({x, y}, i) =>
      Math.hypot(x - gesture.orig[i].x, y - gesture.orig[i].y) > 0.05)
    if (gesture.moved === moved && gesture.points.length === points.length && points.every(({x, y}, i) =>
      x === gesture.points[i].x && y === gesture.points[i].y)) return gesture
    return { ...gesture, points, moved }
  }

  const saveCanvasMove = async (type: string, payload: Record<string, unknown>,
    geometry: Omit<PendingCanvasMove, 'scope' | 'id'>) => {
    const id = ++canvasMoveId.current
    setPendingCanvasMoves(previous => [...previous, { ...geometry, id, scope: canvasScope }])
    const write = { scope: canvasScope, result: runCommand(type, payload) }
    canvasWrite.current = write
    try {
      await write.result
    } finally {
      if (canvasWrite.current === write) canvasWrite.current = null
      setPendingCanvasMoves(previous => previous.filter(move => move.id !== id))
    }
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement> | PointerEvent) => {
    if (marquee) {
      const point = toSvgPoint(event.clientX, event.clientY)
      setMarquee({ ...marquee, x: point.x, y: point.y })
      return
    }
    if (seqDrag) {
      const moved = seqDrag.moved || Math.abs(event.clientY - seqDrag.startY) > 4
      const point = toSvgPoint(event.clientX, event.clientY)
      const rows = seqLayout?.messages ?? []
      const targetIndex = rows.reduce((nearest, row, index) =>
        Math.abs(row.y - point.y) < Math.abs(rows[nearest].y - point.y) ? index : nearest, rows.length ? 0 : seqDrag.fromIndex)
      if (moved !== seqDrag.moved || targetIndex !== seqDrag.targetIndex) {
        setSeqDrag({ ...seqDrag, moved, targetIndex })
      }
      return
    }
    if (panDrag) {
      const dx = event.clientX - panDrag.startX
      const dy = event.clientY - panDrag.startY
      setPan(panFrom(panDrag.origin, -pixelsToUnits(dx), -pixelsToUnits(dy)))
      return
    }
    if (shapeResize ? shapeResize.pointerId !== event.pointerId
      : edgeDrag ? edgeDrag.pointerId !== event.pointerId : drag?.pointerId !== event.pointerId) return
    latestPointer.current = { x: event.clientX, y: event.clientY, shift: event.shiftKey }
    if (gestureFrame.current) return
    gestureFrame.current = requestAnimationFrame(() => {
      const pointer = takePointer()
      if (!pointer) return
      if (drag) {
        setDrag(current => current && moveNodeTo(current, pointer))
        return
      }
      const point = toSvgPoint(pointer.x, pointer.y)
      if (shapeResize) setShapeResize(current => current && moveShapeResize(current, point, pointer.shift))
      else if (edgeDrag) setEdgeDrag(current => current && moveEdgeTo(current, point))
    })
  }

  const handlePointerUp = (event?: ReactPointerEvent<SVGSVGElement> | PointerEvent) => {
    if (shapeResize && event && event.pointerId !== shapeResize.pointerId) return
    if (edgeDrag && event && event.pointerId !== edgeDrag.pointerId) return
    if (drag && event && event.pointerId !== drag.pointerId) return
    const pointer = takePointer()
    gestureRoutes.current = null
    const client = event ? { x: event.clientX, y: event.clientY } : pointer
    const finalPoint = client && !drag ? toSvgPoint(client.x, client.y) : null
    if (shapeResize) {
      const finished = finalPoint ? moveShapeResize(shapeResize, finalPoint, event?.shiftKey ?? pointer?.shift ?? false) : shapeResize
      setShapeResize(null)
      if (canEdit && activeDiagramId && (finished.rect.w !== finished.origin.w || finished.rect.h !== finished.origin.h)) {
        const positions = new Map(resizedNotations(finished))
        const items = [...positions].map(([elementId, { x, y, w, h }]) => ({
          diagramId: activeDiagramId, elementId, x, y, width: w, height: h,
        }))
        void saveCanvasMove('SET_NOTATIONS', { items }, { positions })
      }
      return
    }
    if (marquee) {
      const finished = finalPoint ? { ...marquee, ...finalPoint } : marquee
      setMarquee(null)
      const left = Math.min(finished.startX, finished.x)
      const right = Math.max(finished.startX, finished.x)
      const top = Math.min(finished.startY, finished.y)
      const bottom = Math.max(finished.startY, finished.y)
      if (right - left < pixelsToUnits(3) && bottom - top < pixelsToUnits(3)) {
        selectCanvasPicks([])
        return
      }
      const selectionRect = { x: left, y: top, w: right - left, h: bottom - top }
      // 选框与前景图形或实际绘制的任意线段相交即可命中。
      const hits: CanvasPick[] = positions
        .filter((item) => !isBackdropShape(shapeOf(item.element.type))
          && !(seqLayout?.frame && seqLayout.frame.element.id === item.element.id)
          && !seqFragmentIds.has(item.element.id)
          && item.x < right && item.x + item.w > left
          && item.y < bottom && item.y + item.h > top)
        .map((item) => ({ kind: 'element', id: item.element.id }))
      const lines = visibleRelations.flatMap((relation): CanvasPick[] => {
        if (!legendAllowsRelation(relation)) return []
        const route = renderedRoutes.get(relation.id)
        const from = basePositionById.get(relation.sourceId)?.element
        const to = basePositionById.get(relation.targetId)?.element
        const source = routingById.get(relation.sourceId)
        const target = routingById.get(relation.targetId)
        if (!route || route.length < 2 || !from || !to || !source || !target) return []
        return routeIntersectsRect(diagramEdgePath(route, from.type, source.rect, to.type, target.rect), selectionRect)
          ? [{ kind: 'relation', id: relation.id }] : []
      })
      const messages = (seqLayout?.messages ?? []).filter(message => legendAllowsRelation(message.relation)
        && routeIntersectsRect(sequenceMessageGeometry(message).path, selectionRect))
        .map(messagePick).filter(({ kind, id }) => kind === 'relation' || !hits.some(hit => hit.id === id))
      selectCanvasPicks([...lines, ...messages, ...hits])
      return
    }
    if (edgeDrag) {
      const finished = finalPoint ? moveEdgeTo(edgeDrag, finalPoint) : edgeDrag
      setEdgeDrag(null)
      if (finished.moved && activeDiagramId) {
        let draft = finished.points
        if (finished.endpoint) {
          // Run the obstacle-aware search once for this edge on drop, using the other visible routes as reservations.
          const edges = [...diagramEdges, ...portLinks].map((edge): DiagramEdge => edge.id === finished.relationId
            ? { ...edge, manual: undefined, cached: undefined, sourceAnchor: finished.sourceAnchor, targetAnchor: finished.targetAnchor }
            : { ...edge, fixed: renderedRoutes.get(edge.id) })
          draft = routeDiagramEdges(routingNodes, edges).get(finished.relationId) ?? []
        }
        if (!draft || draft.length < 2) return
        const points = simplifyRoute(draft, 0)
        if (points.length < 2) return
        const first = points[0]
        const last = points[points.length - 1]
        const sourceAnchor = finished.endpoint ? finished.sourceAnchor
          : routeEndAnchor(first, points[1], finished.sourceRect, finished.sourceFootprint)
        const targetAnchor = finished.endpoint ? finished.targetAnchor
          : routeEndAnchor(last, points[points.length - 2], finished.targetRect, finished.targetFootprint)
        const value = points.map(({ x, y }, i) => i === 0 ? { x, y, anchor: sourceAnchor }
          : i === points.length - 1 ? { x, y, anchor: targetAnchor } : { x, y })
        void saveCanvasMove('UPDATE_PROPERTY', {
          id: finished.relationId,
          key: `route:${activeDiagramId}`,
          value,
        }, { routes: new Map([[finished.relationId, value]]) })
      }
      return
    }
    if (seqDrag) {
      const finished = seqDrag
      setSeqDrag(null)
      if (finished.moved && finished.targetIndex !== finished.fromIndex) {
        void moveMessageTo(finished.relationId, finished.targetIndex)
      }
      return
    }
    if (panDrag) {
      setPanDrag(null)
      return
    }
    if (!drag) {
      return
    }
    const finished = client ? moveNodeTo(drag, client) : drag
    setDrag(null)
    if (finished.moved && activeDiagramId) {
      setPan({ ...finished.viewport, anchored: true })
      const glyph = controlSizeOf(elementById.get(finished.elementId)?.type ?? '')
      if (finished.group && finished.group.length > 0) {
        // 整体拖动：主图形与组员同一增量，一条 SET_NOTATIONS 落库 = 一步撤销。
        const dx = finished.x - finished.originX
        const dy = finished.y - finished.originY
        const items = [{
          diagramId: activeDiagramId,
          elementId: finished.elementId,
          x: clamp(finished.originX + dx, 0, canvas.maxX),
          y: clamp(finished.originY + dy, 0, canvas.maxY),
          ...(glyph ? { width: glyph.w, height: glyph.h } : {}),
        }, ...finished.group.map((member) => {
          const memberGlyph = controlSizeOf(elementById.get(member.id)?.type ?? '')
          return {
            diagramId: activeDiagramId,
            elementId: member.id,
            x: clamp(member.originX + dx, 0, canvas.maxX),
            y: clamp(member.originY + dy, 0, canvas.maxY),
            ...(memberGlyph ? { width: memberGlyph.w, height: memberGlyph.h } : {}),
          }
        })]
        void saveCanvasMove('SET_NOTATIONS', { items }, { positions: new Map(items.map(item => [item.elementId, item])) })
      } else if (glyph) {
        // 控制节点图形宽高锁规范值：MOVE_NOTATION 会沿用旧大框，下次渲染居中收缩会再漂一次。
        const point = { x: finished.x, y: finished.y }
        void saveCanvasMove('SET_NOTATIONS', {
          items: [{ diagramId: activeDiagramId, elementId: finished.elementId, ...point, width: glyph.w, height: glyph.h }],
        }, { positions: new Map([[finished.elementId, point]]) })
      } else {
        const point = { x: finished.x, y: finished.y }
        void saveCanvasMove('MOVE_NOTATION', {
          diagramId: activeDiagramId, elementId: finished.elementId, ...point,
        }, { positions: new Map([[finished.elementId, point]]) })
      }
    }
  }

  useLayoutEffect(() => {
    const gesture = shapeResize ?? edgeDrag
    if (!gesture) return
    const cancel = shapeResize ? cancelShapeResize : cancelEdgeDrag
    // Keep tracking after a handle moves away from the pointer or the pointer leaves the canvas.
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === gesture.pointerId) cancel()
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', cancel)
    }
  })

  // 组件工具箱只显示「当前图」允许的元素与关系，清单全部来自后端 MetamodelRegistry，
  // 不再把九大图的分组一次性堆在面板里（参考 EA / StarUML 的按图联动工具箱）。
  const paletteEntries = useMemo<ElementTypeInfo[]>(
    () => (activeSpec?.allowedTypes ?? [])
      .map((code) => typeInfo.get(code))
      .filter((item): item is ElementTypeInfo => item !== undefined)
      // 序列图里的「消息」是两条生命线之间的一条关系箭头，不是画布上的方块：
      // 元模型把 MESSAGE 同时登记成元素类型，工具箱再给一次只会让人拖出一个没用的框。
      .filter((item) => !(activeDiagramKind === 'seq' && item.code === 'Message')),
    [activeSpec, typeInfo, activeDiagramKind],
  )
  /**
   * 工具箱分组拆两层：核心类型直接铺开，规范全量类型（§16 具体动作）收进「更多」。
   * 两档都由服务端下发 tier，前端不硬编码名单。
   */
  /**
   * 核心工具箱：默认收起 ADVANCED 类型，但扩展图例外——标签定义与图类型是
   * 扩展图的主角（构造型下挂标签、图类型画扩展），收进「更多」等于藏起来。
   */
  // code 是 ElementType 枚举名（TAG_DEFINITION / DIAGRAM_TYPE），不是 UML 名。
  const coreUplift = useMemo(() => activeDiagramKind === 'profile'
    ? new Set(['TAG_DEFINITION', 'DIAGRAM_TYPE'])
    : new Set<string>(), [activeDiagramKind])
  const paletteMatches = useCallback((entry: { code: string; label: string; labelEn?: string }) => {
    const search = paletteSearch.trim().toLowerCase()
    return !search || [entry.code, entry.label, entry.labelEn ?? ''].some(value => value.toLowerCase().includes(search))
  }, [paletteSearch])
  const corePalette = useMemo<ElementTypeInfo[]>(
    () => paletteEntries.filter(item => paletteMatches(item) && (item.tier !== 'ADVANCED' || coreUplift.has(item.code))),
    [paletteEntries, coreUplift, paletteMatches],
  )
  const advancedPalette = useMemo<ElementTypeInfo[]>(
    () => paletteEntries.filter(item => paletteMatches(item) && item.tier === 'ADVANCED' && !coreUplift.has(item.code)),
    [paletteEntries, coreUplift, paletteMatches],
  )
  const elementGroups = useMemo(() => {
    const groups: { key: string; label: string; items: ElementTypeInfo[] }[] = []
    for (const family of FAMILIES) {
      const items = corePalette.filter((item) => familyOfType(item.code) === family.key)
      if (items.length > 0) {
        groups.push({ key: family.key, label: pick(family.label, family.labelEn), items })
      }
    }
    return groups
  }, [corePalette, locale])

  /** 规范全量类型（UML §16 具体动作）：单独一组，默认收起。 */
  const advancedGroups = useMemo(() => {
    const groups: { key: string; label: string; items: ElementTypeInfo[] }[] = []
    for (const family of FAMILIES) {
      const items = advancedPalette.filter((item) => familyOfType(item.code) === family.key)
      if (items.length > 0) {
        groups.push({ key: family.key, label: pick(family.label, family.labelEn), items })
      }
    }
    return groups
  }, [advancedPalette, locale])

  const allRelations = useMemo(
    () => (relationCatalog.length > 0 ? relationCatalog : FALLBACK_RELATIONS),
    [relationCatalog],
  )
  const relationInfo = useMemo(
    () => new Map(allRelations.map((item) => [item.code, item])),
    [allRelations],
  )
  const relationEntries = useMemo<RelationshipTypeInfo[]>(
    () => (activeSpec?.allowedRelationships ?? []).map((code) => relationInfo.get(code) ?? {
      code, label: code, stereotype: code, family: 'structure',
    }),
    [activeSpec, relationInfo],
  )
  /** 当前激活的序列图消息种类：状态栏、连线提示都用它显示具体工具名。 */
  const activeSeqTool = useMemo(() => seqMessageToolOf(seqMessageTool), [seqMessageTool])
  const relationGroups = useMemo(() => {
    const order = ['requirement', 'namespace', 'structure', 'constraint',
      'activity', 'interaction', 'state', 'usecase']
    const groups: { key: string; label: string; items: RelationshipTypeInfo[] }[] = []
    const matching = relationEntries.filter(paletteMatches)
    for (const key of order) {
      const items = matching.filter((item) => item.family === key)
      if (items.length > 0) {
        groups.push({ key, label: t(RELATION_FAMILY_LABELS[key] ?? key), items })
      }
    }
    const grouped = new Set(groups.map((group) => group.key))
    const rest = matching.filter((item) => !grouped.has(item.family))
    if (rest.length > 0) {
      groups.push({ key: 'other', label: t('其他'), items: rest })
    }
    return groups
  }, [relationEntries, locale, paletteMatches])
  /** 关系类型显示名：服务端同时下发中英文，按当前语言取。 */
  /** 关系族名的双语显示名。身份要稳定：模型树行组件靠它判断自己是否需要重渲染。 */
  const relationLabel = useCallback(
    (code: string) => {
      const info = relationInfo.get(code)
      return info ? pick(info.label, info.labelEn) : code
    },
    [relationInfo],
  )

  const toggleToolGroup = (key: string) => {
    setOpenToolGroups((previous) => {
      const next = new Set(previous)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  /** 点选（或拖入）关系组件 → 进入连线模式，随后在画布上依次点击起点、终点。 */
  const activateRelationTool = (code: string) => {
    if (!canEditCanvas) return
    setRelationTool(code)
    setSeqMessageTool(null)
    setRelationSource(null)
    say('已选择「{relation}」：在画布上依次点击起点与终点（Esc 退出）', { relation: relationLabel(code) })
  }

  /** 序列图的消息种类工具：仍走 'message' 关系，只是预设 messageSort / 自消息端点。 */
  const activateSeqMessageTool = (key: string) => {
    if (!canEditCanvas) return
    const tool = seqMessageToolOf(key)
    if (!tool) {
      return
    }
    setRelationTool('message')
    setSeqMessageTool(key)
    setRelationSource(null)
    say('已选择「{tool}」：{hint}', { tool: pick(tool.label, tool.labelEn), hint: t(tool.hint) })
  }

  /** 工具箱里的线型缩略图：与画布共用 messageSortStyle，按钮上就能看出线型差别。 */
  const renderSeqToolIcon = (tool: SeqMessageToolDef): ReactNode => {
    const style = messageSortStyle(tool.sort)
    const dash = style.dashed ? style.dash : undefined
    const pen = { stroke: style.color, strokeWidth: 1.5, fill: 'none' as const }
    return (
      <svg className="seq-tool-glyph" width={18} height={16} viewBox="0 0 18 16" aria-hidden="true">
        {tool.self ? (
          <>
            <polyline points="3,3 13,3 13,11 3,11" {...pen} strokeDasharray={dash} />
            <polyline points="7,8 3,11 7,14" {...pen} />
          </>
        ) : tool.sort === 'createMessage' ? (
          <>
            <line x1={2} y1={5} x2={13} y2={10} {...pen} strokeDasharray={dash} />
            <rect x={12} y={10} width={5} height={5} {...pen} />
          </>
        ) : (
          <>
            <line x1={2} y1={8} x2={14} y2={8} {...pen} strokeDasharray={dash} />
            {style.arrow === 'filled'
              ? <polygon points="15,8 10,5 10,11" fill={style.color} stroke="none" />
              : <polyline points="10,5 15,8 10,11" {...pen} />}
          </>
        )}
      </svg>
    )
  }

  /**
   * 由连线工具建一条关系。
   *
   * <p>序列图消息保持工具激活以便连续画同类消息；其他关系（含泛化）一次只建一条，
   * 建完退出连线模式——反复点击同一个起点/终点正是在堆重复泛化。</p>
   */
  const createToolRelationship = async (tool: string, sourceId: string, targetId: string) => {
    if (relationCreatingRef.current) {
      return false
    }
    relationCreatingRef.current = true
    try {
      const id = `rel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const ok = await runCommand('CREATE_RELATIONSHIP', relationPayload(id, tool, sourceId, targetId))
      if (ok) {
        setRelationSource(null)
        const continuous = activeDiagramKind === 'seq' && tool === 'message'
        if (!continuous) {
          setRelationTool(null)
          setSeqMessageTool(null)
        }
        say(continuous
          ? (sourceId === targetId
            ? '已创建给自己的消息，可继续连线或按 Esc 退出'
            : '已创建 «{relation}» 关系，可继续连线或按 Esc 退出')
          : '已创建 «{relation}» 关系', { relation: relationLabel(tool) })
      }
      return ok
    } finally {
      relationCreatingRef.current = false
    }
  }

  const openRelationDialog = () => {
    setRelationDialog({
      sourceId: selectedId ?? relationSource ?? '',
      targetId: '',
      type: relationTool ?? relationEntries[0]?.code ?? 'trace',
    })
  }

  const relationTargetAllowed = (id: string) => {
    if (!relationTool) return true
    if (relationTool === 'message') return seqLifelineById.has(id)
    if (!relationSource) return true
    if (id === relationSource) return false
    if (['generalization', 'containment', 'profileApplication'].includes(relationTool)
      && model.relationships.some(edge => edge.type === relationTool && edge.sourceId === relationSource && edge.targetId === id)) return false
    if (relationTool !== 'generalization') return true
    const visited = new Set<string>()
    const queue = [id]
    while (queue.length) {
      const target = queue.pop()!
      if (target === relationSource) return false
      if (visited.has(target)) continue
      visited.add(target)
      for (const edge of model.relationships) {
        if (edge.type === 'generalization' && edge.sourceId === target) queue.push(edge.targetId)
      }
    }
    return true
  }

  const handleRelationPick = async (elementId: string) => {
    if (!relationTool || relationCreatingRef.current) {
      return
    }
    if (elementId !== relationSource && !relationTargetAllowed(elementId)) {
      say(pick('该图元不能作为当前关系的端点', 'This symbol cannot be used as the current relationship endpoint'))
      return
    }
    const tool = relationTool === 'message' ? seqMessageToolOf(seqMessageTool) : null
    // 自消息只点一条生命线：一步建成 source = target 的关系，不要逼用户点两次同一个目标。
    const selfTool = activeDiagramKind === 'seq' && !!tool?.self
    if (!relationSource) {
      if (selfTool) {
        await createToolRelationship(relationTool, elementId, elementId)
        return
      }
      setRelationSource(elementId)
      say('起点：{name}；请点击终点元素', { name: model.elements.find((e) => e.id === elementId)?.name ?? elementId })
      return
    }
    if (relationSource === elementId) {
      // 序列图里点回起点是画「给自己的消息」；但创建 / 销毁自己没有 UML 语义，
      // 这两类工具点回起点仍按取消处理，避免建出一条画不出表头 / X 的自反消息。
      const selfAllowed = !tool
        || (tool.sort !== 'createMessage' && tool.sort !== 'deleteMessage')
      if (activeDiagramKind === 'seq' && relationTool === 'message' && selfAllowed) {
        await createToolRelationship(relationTool, elementId, elementId)
        return
      }
      setRelationSource(null)
      say('已取消起点，请重新选择起点元素')
      return
    }
    await createToolRelationship(relationTool, relationSource, elementId)
  }

  /**
   * 从工具箱创建元素：owner 取当前图的语义宿主（块/交互/活动等），并加入当前图。
   * 坐标随 CREATE_ELEMENT 一条命令下发，由服务端在生成 Notation 时写入——
   * 不再补发 MOVE_NOTATION，避免连续命令的 409 竞态与「撤销两次才删掉元素」。
   */
  const paletteShape = (type: string): string => {
    const existing = selectedNotationsByType.get(type) ?? []
    const shapes = new Set(existing.map(({ style }) => shapeVariantOf(type, style)))
    if (shapes.size > 1) return 'mixed'
    return shapes.values().next().value ?? paletteShapes[type] ?? ''
  }

  const createElementFromPalette = async (typeCode: string, x: number, y: number) => {
    if (!activeDiagramObj || !activeDiagramId || !canEditCanvas || elementCreatingRef.current) {
      return
    }
    elementCreatingRef.current = true
    try {
      // 图的宿主必须是命名空间/分类器：不合法时不要发命令，否则元素会挂到元模型元素下。
      const diagramOwner = activeDiagramObj.ownerId ?? ''
      if (diagramOwner && namespaceHostId(diagramOwner) !== diagramOwner) {
        say('当前图的宿主不是命名空间，无法在此新建元素')
        return
      }
      const info = typeInfo.get(typeCode)
      const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const variant = paletteShape(typeCode)
      const shapeVariant = variant === 'mixed' ? paletteShapes[typeCode] : variant
      const payload: Record<string, unknown> = {
        id,
        type: info?.uml ?? typeCode,
        name: t('新建{label} {count}', { label: pick(info?.label, info?.labelEn) ?? typeCode, count: model.elements.length + 1 }),
        ownerId: diagramOwner,
        stereotypes: info?.stereotype ? [info.stereotype] : [],
        diagramId: activeDiagramId,
        x: Math.round(clamp(x, 0, canvas.maxX)),
        y: Math.round(clamp(y, 0, canvas.maxY)),
        ...(shapeVariant ? { style: { shapeVariant } } : {}),
      }
      const ok = await runCommand('CREATE_ELEMENT', payload)
      if (ok) {
        setSelectedId(id)
        say('已在 ({x}, {y}) 放置「{name}」', { x: payload.x, y: payload.y, name: payload.name })
      }
    } finally {
      elementCreatingRef.current = false
    }
  }

  const renderPaletteItem = (type: ElementTypeInfo) => {
    const options = shapeOptions(type.code)
    const label = pick(type.label, type.labelEn)
    const create = (
      <button
        key={type.code}
        type="button"
        className="tb-item"
        data-tb-type={type.code}
        draggable={canEdit}
        disabled={busy}
        onDragStart={(event) => event.dataTransfer.setData('text/scofen-type', type.code)}
        onClick={() => createFromPaletteAtCenter(type.code)}
        title={t('«{stereotype}» {label} · {uml}｜点击或拖入画布', { stereotype: type.stereotype, label, uml: type.uml })}
      >
        <TypeIcon code={type.code} size={16} />
        <span className="tb-item-label">{label}</span>
      </button>
    )
    if (!options) return create
    const selected = selectedNotationsByType.get(type.code) ?? []
    const current = paletteShape(type.code)
    return (
      <div key={type.code} className="tb-shape-row">
        {create}
        <select
          className="tb-shape-select"
          aria-label={t('{type}图形样式', { type: label })}
          title={selected.length ? t('更改选中图元的形状') : t('设置新建图元的形状')}
          data-tb-shape={type.code}
          disabled={!canEdit || busy}
          value={current}
          onChange={async (event) => {
            const shapeVariant = event.target.value
            if (selected.length && !await runCommand('SET_NOTATION_STYLE', {
              items: selected.map(({ id }) => ({ notationId: id, style: { shapeVariant } })),
            })) return
            setPaletteShapes((previous) => ({ ...previous, [type.code]: shapeVariant }))
          }}
        >
          <option value="">{t('标准')}</option>
          {current === 'mixed' && <option value="mixed" disabled>{t('混合样式')}</option>}
          {options.map(({ value, label: shapeLabel }) => <option key={value} value={value}>{t(shapeLabel)}</option>)}
        </select>
      </div>
    )
  }

  /** 工具箱点选：把新元素放在视口中心，尺寸按当前图种/类型取，避免扩展图节点偏移。 */
  const createFromPaletteAtCenter = (typeCode: string) => {
    const size = nodeSizeFor(typeCode)
    void createElementFromPalette(
      typeCode,
      clampedPan.x + viewWidth / 2 - size.width / 2,
      clampedPan.y + viewHeight / 2 - size.height / 2,
    )
  }

  const handleCanvasDrop = (event: ReactDragEvent<SVGSVGElement>) => {
    event.preventDefault()
    if (!canEdit) return
    const relationCode = event.dataTransfer.getData('text/scofen-relation')
    if (relationCode) {
      activateRelationTool(relationCode)
      return
    }
    const point = toSvgPoint(event.clientX, event.clientY)

    // 模型树里已有的元素：已在当前图 → 移动；未在当前图 → 加入图并落在指定位置。
    const elementId = event.dataTransfer.getData('text/scofen-element')
    if (elementId) {
      const existing = model.elements.find((element) => element.id === elementId)
      const size = existing ? nodeSizeFor(codeOf(existing.type)) : nodeSize
      const x = Math.round(clamp(point.x - size.width / 2, 0, canvas.maxX))
      const y = Math.round(clamp(point.y - size.height / 2, 0, canvas.maxY))
      const inCurrentDiagram = activeDiagramObj?.elementIds.includes(elementId) ?? false
      void runCommand(inCurrentDiagram ? 'MOVE_NOTATION' : 'ADD_TO_DIAGRAM', {
        diagramId: activeDiagramId,
        elementId,
        x,
        y,
      })
      setSelectedId(elementId)
      say('已把「{name}」放置在 ({x}, {y})', { name: existing?.name ?? elementId, x, y })
      return
    }

    const code = event.dataTransfer.getData('text/scofen-type')
    if (code) {
      // 以鼠标落点作为图形中心；尺寸随图种/类型变化（扩展图构造型是 100×50）。
      const size = nodeSizeFor(code)
      const x = Math.round(clamp(point.x - size.width / 2, 0, canvas.maxX))
      const y = Math.round(clamp(point.y - size.height / 2, 0, canvas.maxY))
      void createElementFromPalette(code, x, y)
    }
  }

  // ── 空间 / 项目导航（个人空间、团队空间、空间下的项目列表） ──
  const allProjects = useMemo(
    () => workspace?.spaces.flatMap((space) => space.projects) ?? [],
    [workspace],
  )
  const selectedProject = useMemo<WorkspaceProject | null>(
    () => allProjects.find((project) => project.id === activeProjectId)
      ?? allProjects.find((project) => project.current)
      ?? null,
    [allProjects, activeProjectId],
  )
  const currentSpaceLabel = useMemo(
    () => workspace?.spaces.find((space) => space.projects.some((project) => project.id === activeProjectId))?.label
      ?? t('个人空间'),
    [workspace, activeProjectId, locale],
  )

  const toggleSpace = (code: string) => {
    setOpenSpaces((previous) => {
      const next = new Set(previous)
      if (next.has(code)) {
        next.delete(code)
      } else {
        next.add(code)
      }
      return next
    })
  }

  /** 打开项目：切换请求头 → 切换 UI → effect 重新拉快照并重连 WS。 */
  const openProject = (project: WorkspaceProject) => {
    setProjectPickerOpen(false)
    setSpaceDrawerOpen(false)
    if (project.id === activeProjectId) {
      say('当前编辑项目：{name}', { name: project.name })
      return
    }
    activateProject(project.id)
    setProjectPanel(null)
    setRequirementImportOpen(false)
    setSelectedId(null)
    setSelectedDiagramId(null)
    setMenu(null)
    setRelationTool(null)
    setRelationSource(null)
    // 换项目后重新播种展开状态：否则新项目的树会沿用上一个项目的折叠集合。
    expandedSeeded.current = false
    relationMountsSeeded.current = false
    setExpanded(new Set())
    setCollapsedRelationGroups(new Set())
    const spaceLabel = workspace?.spaces.find((space) => space.code === project.spaceCode)?.label ?? ''
    say('已打开项目「{name}」· {space}', { name: project.name, space: spaceLabel })
  }

  const openSamples = () => {
    setSpaceDrawerOpen(false)
    setProjectPickerOpen(false)
    if (noAccessibleProjects && !newProjectDialog) {
      document.querySelector<HTMLInputElement>('.samples-home input[type=search]')?.focus()
      return
    }
    setSampleBrowser(true)
  }

  const openNewProject = (spaceCode: string) => {
    if (!canCreateProject) return
    setProjectSample(undefined)
    setProjectError('')
    setNewProjectSpace(spaceCode)
    setNewProjectName('')
    setNewProjectDesc('')
    setNewProjectDialog(true)
  }

  const suggestSampleName = (sample: SampleProject, space: string) => {
    const names = new Set(allProjects.filter(p => p.spaceCode === space).map(p => p.name.toLowerCase()))
    let name = sample.name
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `${sample.name} (${i})`
    return name
  }

  const copySample = (sample: SampleProject, diagramId: string) => {
    const space = newProjectDialog ? newProjectSpace : 'personal'
    if (!newProjectDialog || !newProjectName.trim()
      || (projectSample && newProjectName === suggestSampleName(projectSample.sample, space))) {
      setNewProjectName(suggestSampleName(sample, space))
    }
    setNewProjectSpace(space)
    if (!newProjectDialog) setNewProjectDesc('')
    setProjectSample({ sample, diagramId })
    setProjectError('')
    setSampleBrowser(false)
    setNewProjectDialog(true)
  }

  const sampleView = (popup: boolean) => <SampleProjects
    context={{ codeOf, typeInfo, nodeSize, frameDefaultOpen: false }}
    initialId={popup && newProjectDialog ? projectSample?.sample.id : undefined}
    onCopy={canCreateProject ? copySample : undefined}
    onBlank={!popup && canCreateProject ? () => openNewProject('personal') : undefined}
    onClose={popup ? () => setSampleBrowser(false) : undefined} />

  const submitNewProject = async () => {
    if (!canCreateProject || busy || !newProjectName.trim()) {
      return
    }
    beginBusy()
    try {
      const created = await createProject({
        spaceCode: newProjectSpace,
        name: newProjectName.trim(),
        description: newProjectDesc.trim(),
      }, projectSample?.sample.id)
      setNewProjectDialog(false)
      setOpenSpaces((previous) => new Set(previous).add(created.spaceCode))
      copiedDiagram.current = projectSample ? { project: created.id, id: projectSample.diagramId } : null
      activateProject(created.id)
      setProjectPickerOpen(false)
      setSpaceDrawerOpen(false)
      say('已创建并打开项目「{name}」', { name: created.name })
    } catch (error) {
      setProjectError(t('新建项目失败：{error}', { error: errorMessage(error) }))
    } finally {
      endBusy()
    }
  }

  /** 删除当前项目时优先切换到可访问的项目，目录为空则回到示例页。 */
  const confirmDeleteProject = async () => {
    const target = deleteProjectTarget
    if (!target || busy) {
      return
    }
    beginBusy()
    try {
      await deleteProject(target.id)
      setDeleteProjectTarget(null)
      const fallback = (workspace?.spaces ?? [])
        .flatMap((space) => space.projects)
        .find((project) => project.id !== target.id)
      if (target.id === activeProjectId) {
        if (fallback) {
          activateProject(fallback.id)
          setSelectedId(null)
          setSelectedDiagramId(null)
          setSelectedRelationId(null)
          setActiveViewId('')
          expandedSeeded.current = false
          relationMountsSeeded.current = false
          setExpanded(new Set())
          say('已删除项目「{name}」，已切换到「{next}」', { name: target.name, next: fallback.name })
        } else {
          say('已删除项目「{name}」', { name: target.name })
        }
      } else {
        say('已删除项目「{name}」', { name: target.name })
      }
      await refresh()
    } catch (error) {
      say('删除项目失败：{error}', { error: errorMessage(error) })
    } finally {
      endBusy()
    }
  }

  const toggleExpanded = (id: string) => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const toggleRelationGroup = (id: string) => {
    setCollapsedRelationGroups((previous) => {
      const next = new Set(previous)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  /**
   * 可见行序列：把「折叠状态 + 筛选 + 关系挂载」压成一个扁平数组。
   *
   * <p>顺序与旧的递归渲染一致（子元素 → 本节点下的图 → 「关系」虚拟分组），但 DOM
   * 不再按层嵌套，缩进交给 paddingLeft。这样每次状态变化只重建这份描述符数组
   * （每行几次查表、零 i18n、零 React 元素），真正要重渲染的行由 memo 挑出来：
   * 折叠一个节点时其余几千行原样跳过。行数再大也不会像递归渲染那样整树重画。</p>
   */
  const visibleRows = useMemo<TreeRowProps[]>(() => {
    const rows: TreeRowProps[] = []
    const hits = treeFilterHits
    // 筛选态强制全开：命中项的祖先链已在 hits 里，未命中的子树整棵剪掉。
    const isOpen = (id: string) => (hits ? true : expanded.has(id))
    const keep = (id: string) => !hits || hits.has(id)

    const pushRelationGroup = (ownerId: string, depth: number) => {
      const items = relationsByOwner.get(ownerId)
      if (!items || items.length === 0) {
        return
      }
      const groupId = relationGroupId(ownerId)
      const open = !collapsedRelationGroups.has(groupId)
      rows.push({
        kind: 'relationGroup', id: groupId, depth, childCount: items.length,
        isOpen: open, isSelected: false, isDropTarget: false, ownerId,
      })
      if (!open) {
        return
      }
      for (const item of items) {
        rows.push({
          kind: 'relation', id: item.relation.id, depth: depth + 1, childCount: 0,
          isOpen: false, isSelected: selectedRelationId === item.relation.id,
          isDropTarget: false,
          ownerId, direction: item.direction, peerId: item.peerId,
        })
      }
    }

    const pushExtensionElement = (element: ModelElement, depth: number) => {
      // 扩展包也参与名称筛选：未命中的分支整支剪掉，命中项在筛选态强制展开，
      // 否则用户搜到 Block 却只能看到折叠的 SysML 包。
      if (hits && !hits.has(element.id)) {
        return
      }
      const kids = extensionChildrenByOwner.get(element.id) ?? []
      const open = hits ? true : expanded.has(element.id)
      rows.push({
        kind: 'extensionElement', id: element.id, depth, childCount: kids.length,
        isOpen: open, isSelected: false, isDropTarget: false,
      })
      if (!open) {
        return
      }
      for (const kid of kids) {
        pushExtensionElement(kid, depth + 1)
      }
    }

    const emitted = new Set<string>()

    // 项目树按所有权组织。图引用的元素由画布和元素的「引用」页签展示。
    const pushDiagram = (diagram: Diagram, depth: number) => {
      if (!keep(diagram.id)) {
        return
      }
      rows.push({
        kind: 'diagram', id: diagram.id, depth, childCount: 0, isOpen: false,
        isSelected: selectedDiagramId === diagram.id,
        isDropTarget: treeDropTarget === diagram.id,
      })
    }

    function pushElement(element: ModelElement, depth: number): void {
      if (hiddenPresetTreeIds.has(element.id) || !keep(element.id) || emitted.has(element.id)) {
        return
      }
      const children = childrenByOwner.get(element.id) ?? []
      const kids = hiddenPresetTreeIds.size ? children.filter(child => !hiddenPresetTreeIds.has(child.id)) : children
      const diagrams = diagramsByOwner.get(element.id) ?? []
      const relationItems = relationsByOwner.get(element.id)
      const open = isOpen(element.id)
      rows.push({
        kind: 'element', id: element.id, depth,
        childCount: kids.length + diagrams.length + (relationItems ? 1 : 0), isOpen: open,
        isSelected: selectedId === element.id && treeElementSelectionId === element.id,
        isDropTarget: false,
      })
      emitted.add(element.id)
      if (!open) {
        return
      }
      for (const kid of kids) {
        pushElement(kid, depth + 1)
      }
      for (const diagram of diagrams) {
        pushDiagram(diagram, depth + 1)
      }
      // 关系分组是虚拟内容，不参与筛选命中。
      if (relationItems && !hits) {
        pushRelationGroup(element.id, depth + 1)
      }
    }

    for (const node of rootNodes) {
      // rootNodes 只可能是这两类；虚拟节点由下面的分组分支单独铺。
      if (node.type === 'element') {
        pushElement(node.ref, 0)
      } else if (node.type === 'diagram') {
        pushDiagram(node.ref, 0)
      }
    }
    // 扩展包与项目根同级：它是系统提供的独立内容，不是项目根的子节点。
    // 筛选态下只有命中扩展元素时才渲染该分组，并强制展开到命中项；
    // 即使扩展包平时被开关隐藏，搜索命中也要临时显示，否则 Block 元类“搜不到”。
    const extensionHits = !hits || extensionElements.some((element) => hits.has(element.id))
    if (extensionRoots.length > 0 && extensionHits && (showExtensions || hits)) {
      const open = hits ? true : expanded.has(EXTENSION_GROUP_ID)
      const roots = hits ? extensionRoots.filter((root) => hits.has(root.id)) : extensionRoots
      rows.push({
        kind: 'extensionGroup', id: EXTENSION_GROUP_ID, depth: 0,
        childCount: roots.length, isOpen: open, isSelected: false,
        isDropTarget: false,
      })
      if (open) {
        for (const root of roots) {
          pushExtensionElement(root, 1)
        }
      }
    }
    if (!hits) {
      pushRelationGroup(ORPHAN_RELATION_OWNER, 0)
    }
    return rows
  }, [
    childrenByOwner, collapsedRelationGroups, diagramsByOwner, expanded,
    extensionChildrenByOwner, extensionElements, extensionRoots, hiddenPresetTreeIds, relationsByOwner, rootNodes, selectedDiagramId,
    selectedId, selectedRelationId, showExtensions, treeDropTarget, treeFilterHits, treeElementSelectionId,
  ])
  // 定位大行号时按这份最新行表算 scrollTop（revealInTree 的定时器闭包读 ref，不读旧渲染）。
  visibleRowsRef.current = visibleRows

  /**
   * 模型树虚拟化：仅项目视图且行数超阈值时启用。上下占位 div 撑出总高度，
   * 只渲染视口附近（含 10 行余量）的行；行高由 CSS 强制统一为 TREE_ROW_H。
   * 小树保持整表渲染，scrollIntoView 等既有行为不受影响。
   */
  const treeVirtual = leftTab === 'project' && visibleRows.length > TREE_VIRTUAL_THRESHOLD
  const treeWindow = useMemo(() => {
    if (!treeVirtual) {
      return { start: 0, end: visibleRows.length, rows: visibleRows }
    }
    const start = Math.max(0, Math.min(
      Math.floor(treeViewport.top / TREE_ROW_H) - 10,
      Math.max(0, visibleRows.length - 1),
    ))
    const end = Math.max(start, Math.min(visibleRows.length, Math.ceil((treeViewport.top + treeViewport.height) / TREE_ROW_H) + 10))
    return { start, end, rows: visibleRows.slice(start, end) }
  }, [treeVirtual, visibleRows, treeViewport])

  /** 滚动取行：rAF 节流，一次滚动帧只 setState 一次。 */
  const handleTreeScroll = useCallback((event: ReactUIEvent<HTMLDivElement>) => {
    const node = event.currentTarget
    if (treeScrollRaf.current !== 0) {
      return
    }
    treeScrollRaf.current = window.requestAnimationFrame(() => {
      treeScrollRaf.current = 0
      setTreeViewport({ top: node.scrollTop, height: node.clientHeight })
    })
  }, [])
  useEffect(() => () => {
    if (treeScrollRaf.current !== 0) {
      window.cancelAnimationFrame(treeScrollRaf.current)
    }
  }, [])

  /**
   * 筛选词变化时把树滚回顶部。
   *
   * <p>大项目里用户往往已经滚到树的中后段；筛选后行数骤减，滚动位置却仍停在旧底部，
   * 视口落在命中列表的尾部甚至空白处，看起来就像筛选没生效。这里同时复位 DOM
   * 滚动与虚拟窗口起点，保证命中行第一时间出现在视野里。</p>
   */
  useEffect(() => {
    const node = browserRef.current
    if (node) {
      node.scrollTop = 0
    }
    setTreeViewport((previous) => (previous.top === 0 ? previous : { ...previous, top: 0 }))
  }, [treeFilter])

  /**
   * 树行的只读取数表。身份只在模型快照 / 目录 / 权限变化时更换，
   * 折叠与选中这类纯交互不碰它，行组件的 memo 才拦得住无关行。
   */
  const treeData = useMemo<TreeData>(() => ({
    elementById,
    diagramById,
    relationById,
    extensionElementById,
    codeOf,
    typeLabel,
    diagramLabel,
    relationLabel,
    rootId: projectRootId,
    extensionRootIds,
    canEdit,
  }), [
    elementById, diagramById, relationById, extensionElementById, codeOf, typeLabel,
    diagramLabel, relationLabel, projectRootId, extensionRootIds, canEdit,
  ])

  /**
   * 全局搜索打分：名称权重最高（精确 > 前缀 > 包含），其次构造型，再次文档 /
   * 标签值 / 属性值 / id。空输入时列出图作为快速导航。结果按分数降序、同分按名称，
   * 截断到上限——大项目敲一个字不至于渲染上千行。
   */
  const searchResults = useMemo<SearchResult[]>(() => {
    const needle = searchNeedle
    if (searchScope) {
      const byId = new Map(projectElements.map(element => [element.id, element]))
      return (searchScopeResult?.ids ?? []).flatMap((id): SearchResult[] => { const element = byId.get(id); return element && (!needle || normalizeName(element.name).includes(normalizeName(needle)))
        ? [{ kind: 'element', id, name: element.name, sub: typeLabel(element.type), score: 0 }] : [] }).slice(0, SEARCH_MAX_RESULTS)
    }
    if (!needle) {
      return model.diagrams.slice(0, 12).map((diagram) => ({
        kind: 'diagram' as const,
        id: diagram.id,
        name: diagram.name,
        sub: diagramLabel(diagram.kind),
        score: 0,
      }))
    }
    const results: SearchResult[] = []
    // 只按名称做模糊检索：归一化掉大小写与空白 / 分隔符后再比包含关系，
    // 不再扫文档、标签、属性值与 id（那些命中往往与用户输入的名称无关，噪音太大）。
    const normalizedNeedle = normalizeName(needle)
    const fieldScore = (text: string): number => {
      const normalized = normalizeName(text)
      if (!normalized) {
        return 0
      }
      if (normalized === normalizedNeedle) {
        return 100
      }
      if (normalized.startsWith(normalizedNeedle)) {
        return 60
      }
      return normalized.includes(normalizedNeedle) ? 40 : 0
    }
    for (const element of projectElements) {
      if (hiddenPresetTreeIds.has(element.id)) continue
      const score = fieldScore(element.name)
      if (score > 0) {
        results.push({ kind: 'element', id: element.id, name: element.name, sub: typeLabel(element.type), score })
      }
    }
    // 扩展包（SysML / UML 元模型）同样参与名称搜索：搜 Block 要能搜到元模型里的 Block。
    for (const element of extensionElements) {
      const score = fieldScore(element.name)
      if (score > 0) {
        results.push({ kind: 'element', id: element.id, name: element.name, sub: typeLabel(element.type), score })
      }
    }
    for (const diagram of model.diagrams) {
      const score = fieldScore(diagram.name)
      if (score > 0) {
        results.push({ kind: 'diagram', id: diagram.id, name: diagram.name, sub: diagramLabel(diagram.kind), score })
      }
    }
    for (const relation of model.relationships) {
      const label = relation.name?.trim() || relationLabel(relation.type)
      const score = fieldScore(label)
      if (score > 0) {
        const source = elementById.get(relation.sourceId)?.name ?? relation.sourceId
        const target = elementById.get(relation.targetId)?.name ?? relation.targetId
        results.push({
          kind: 'relation', id: relation.id, name: label,
          sub: `${relationLabel(relation.type)} · ${source} → ${target}`, score,
        })
      }
    }
    results.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    return results.slice(0, SEARCH_MAX_RESULTS)
  }, [searchNeedle, projectElements, hiddenPresetTreeIds, model.diagrams, model.relationships, elementById, typeLabel, diagramLabel, relationLabel, searchScope, searchScopeResult])

  // 结果集变化时把高亮行收回到第一条，避免停留在越界下标。
  useEffect(() => {
    setSearchIndex(0)
  }, [searchResults])

  // ↑↓ 移动高亮时把当前行滚进可视区（结果列表自身可滚动）。
  useEffect(() => {
    if (!searchOpen) {
      return
    }
    document.querySelector(`[data-search-index="${searchIndex}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [searchIndex, searchOpen, searchResults])

  const selectTreeElement = (elementId: string) => {
    setSelectedId(elementId)
    setTreeElementSelectionId(elementId)
    setSelectedDiagramId(null)
    setSelectedRelationId(null)
  }

  const selectTreeExtensionElement = (elementId: string) => {
    setSelectedId(elementId)
    setSelectedDiagramId(null)
    setSelectedRelationId(null)
  }

  const selectTreeRelation = (relationId: string) => {
    setSelectedRelationId(relationId)
    setSelectedId(null)
    setSelectedDiagramId(null)
  }

  const activateTreeDiagram = (diagramId: string, mode?: DiagramJump) => {
    jumpToDiagram(diagramId, mode)
    setSelectedDiagramId(diagramId)
    setSelectedId(null)
    setSelectedRelationId(null)
  }

  const locateProjectObject = (target: ObjectTarget) => {
    if (target.type === 'diagram' && model.diagrams.some(item => item.id === target.id)) {
      activateTreeDiagram(target.id)
    } else if (target.type === 'relationship' && model.relationships.some(item => item.id === target.id)) {
      selectTreeRelation(target.id)
    } else if (target.type === 'element' && model.elements.some(item => item.id === target.id)) {
      selectOnTree({ kind: 'element', id: target.id })
    }
  }

  useEffect(() => {
    if (!pendingObjectLink || pendingObjectLink.project !== activeProjectId || !workspaceReady || restoredProject !== activeProjectId) return
    const target = pendingObjectLink.target
    if (target && !pendingObjectLink.baseline) locateProjectObject(target)
    const scheduleLink = target?.type === 'diagram' && !pendingObjectLink.baseline
      && isScheduleDiagram(model.diagrams.find(diagram => diagram.id === target.id))
    if (!scheduleLink) {
      setProjectPanel({ section: pendingObjectLink.baseline ? 'baseline' : 'review', link: pendingObjectLink })
    }
    setPendingObjectLink(null)
  }, [pendingObjectLink, activeProjectId, model, workspaceReady, restoredProject])

  const selectedProjectTarget: ObjectTarget | undefined = selectedRelationId ? { type: 'relationship', id: selectedRelationId }
    : selectedDiagramId ? { type: 'diagram', id: selectedDiagramId }
      : selectedId ? { type: 'element', id: selectedId }
        : activeDiagramId && !activeViewId ? { type: 'diagram', id: activeDiagramId } : undefined

  const refreshProjectWorkflow = async (modelChanged = false) => {
    if (modelChanged) await refresh()
    await Promise.all([refreshProjectOverview(), loadValidation()])
  }

  /**
   * 行组件的动作集合：对象身份一次生成后不再更换，实现函数每次渲染写回 ref。
   *
   * <p>这些实现要读当前模型、布局与草稿状态，直接放进 context 会让 context 每次渲染
   * 换身份，从而把整棵树的行全部重渲染——正是这次要修的开销。</p>
   */
  /**
   * 用「图类型」元素建一张图并打开。
   *
   * <p>图类型只是定义（`DiagramType` 元素），点开它本身没有任何画面——这正是
   * 「扩展图库里的图打不开」的原因。这里补上缺的那一步：按定义的基底建一张空图、
   * 带上 `customTypeId`（图框标题 / 工具箱白名单靠它解析），然后激活它。
   * 同类型已经有图时直接打开第一张，不重复建。</p>
   */
  const openOrCreateDiagramOfType = async (definitionId: string) => {
    const definition = model.elements.find((element) => element.id === definitionId)
    if (!definition) {
      return
    }
    const existing = model.diagrams.find((diagram) => diagram.customTypeId === definitionId)
    if (existing) {
      jumpToDiagram(existing.id)
      setSelectedDiagramId(existing.id)
      setSelectedId(null)
      return
    }
    if (!canEdit) {
      say(t('当前账号只读，无法新建图'))
      return
    }
    // 基底取自服务端解析后的定制目录（与新建图对话框同一份数据），目录未到就落回模块定义图。
    const baseKind = customization?.diagramTypes.find((item) => item.id === definitionId)?.baseKind ?? 'bdd'
    const hostOwnerId = await ensureDiagramHost(baseKind, projectRootId ?? '')
    if (hostOwnerId === null) {
      return
    }
    const taken = new Set(model.diagrams.map((diagram) => diagram.name))
    let name = definition.name
    for (let index = 2; taken.has(name); index += 1) {
      name = `${definition.name} ${index}`
    }
    const id = `dg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const ok = await runCommand('CREATE_DIAGRAM', {
      id,
      kind: baseKind,
      name,
      ownerId: hostOwnerId,
      elementIds: [],
      customTypeId: definitionId,
    })
    if (ok) {
      jumpToDiagram(id, 'new')
      setSelectedDiagramId(id)
      setSelectedId(null)
      say(t('已用「{name}」新建一张图', { name: definition.name }))
    }
  }

  const treeActionsImpl = useRef<TreeActions>({
    toggleExpanded: () => undefined,
    toggleRelationGroup: () => undefined,
    selectElement: () => undefined,
    selectExtensionElement: () => undefined,
    selectRelation: () => undefined,
    activateDiagram: () => undefined,
    openDiagramOfType: () => undefined,
    addElementToDiagram: () => undefined,
    setDropTarget: () => undefined,
    openMenu: () => undefined,
  })
  treeActionsImpl.current = {
    toggleExpanded,
    toggleRelationGroup,
    selectElement: selectTreeElement,
    selectExtensionElement: selectTreeExtensionElement,
    selectRelation: selectTreeRelation,
    activateDiagram: activateTreeDiagram,
    openDiagramOfType: (id) => {
      void openOrCreateDiagramOfType(id)
    },
    addElementToDiagram: (diagramId, elementId) => {
      void addElementToDiagram(diagramId, elementId)
    },
    setDropTarget: setTreeDropTarget,
    openMenu,
  }
  const treeActions = useMemo<TreeActions>(() => ({
    toggleExpanded: (id) => treeActionsImpl.current.toggleExpanded(id),
    toggleRelationGroup: (id) => treeActionsImpl.current.toggleRelationGroup(id),
    selectElement: (id) => treeActionsImpl.current.selectElement(id),
    selectExtensionElement: (id) => treeActionsImpl.current.selectExtensionElement(id),
    selectRelation: (id) => treeActionsImpl.current.selectRelation(id),
    activateDiagram: (id) => treeActionsImpl.current.activateDiagram(id),
    openDiagramOfType: (id) => treeActionsImpl.current.openDiagramOfType(id),
    addElementToDiagram: (diagramId, elementId) =>
      treeActionsImpl.current.addElementToDiagram(diagramId, elementId),
    setDropTarget: (id) => treeActionsImpl.current.setDropTarget(id),
    openMenu: (event, target) => treeActionsImpl.current.openMenu(event, target),
  }), [])
  const menuTarget = menu?.target ?? null
  const menuTab = menuTarget?.kind === 'tab' ? tabs.find(tab => tabKey(tab) === menuTarget.id) : undefined
  const selectedDiagramOwnerId = selectedDiagram?.ownerId || projectRootId
  const menuElement =
    menuTarget?.kind === 'element'
      ? model.elements.find((element) => element.id === menuTarget.id) ?? null
      : null
  const menuDiagram =
    menuTarget?.kind === 'diagram'
      ? model.diagrams.find((diagram) => diagram.id === menuTarget.id) ?? null
      : null
  const menuRelation =
    menuTarget?.kind === 'relation'
      ? model.relationships.find((relation) => relation.id === menuTarget.id) ?? null
      : null
  const menuReference: ModelReference | null = menuTarget?.kind === 'reference'
    ? { kind: menuTarget.objectKind, id: menuTarget.id } : null
  const menuReferenceDetails = menuReference && referenceDetails(menuReference, 16)
  const menuReferenceDiagram = menuReferenceDetails && menuReference ? diagramForReference(menuReference) : undefined
  const removeReference = (removal: ReferenceRemoval) => {
    const spec = propEntry?.properties.find((item) => item.key === removal.key)
    if (!canEdit || !spec?.editable || removal.targetId !== propTargetId) return
    const isRelationship = selectedRelation !== null
    setMenu(null)
    void runCommandDeferred('UPDATE_PROPERTY', () => {
      const snapshot = modelRef.current
      const target = (isRelationship ? snapshot.relationships : snapshot.elements).find((item) => item.id === removal.targetId)
      const values = propertyItems(spec.key === 'stereotypes' ? target?.stereotypes : target?.properties?.[spec.key])
      if (values[removal.index] !== removal.value) throw new Error(t('引用值已变化，请重新选择'))
      const next = values.filter((_, index) => index !== removal.index)
      return {
        id: removal.targetId, key: spec.key,
        ...(spec.kind === 'REFERENCE' || next.length === 0 ? { remove: true } : { value: next }),
      }
    })
  }
  const menuChildCount = menuElement ? descendants(menuElement.id).length : 0
  const menuInDiagram = menuElement
    ? model.diagrams.some((diagram) => diagram.elementIds.includes(menuElement.id))
    : false
  const menuTypeAllowed = menuElement
    ? (activeSpec?.allowedTypes.includes(codeOf(menuElement.type)) ?? false)
    : false

  const quickNode = selectedId && !activeInstanceId && canEditCanvas && !relationTool && !moving && !panDrag && !marquee
    && canvasPicks.length <= 1 && !seqFragmentIds.has(selectedId) && seqLayout?.frame?.element.id !== selectedId
    ? positionById.get(selectedId) : undefined
  const resizeNode = quickNode && !positionLocked.has(quickNode.element.id) && activeDiagramId && !presentation && !nudge && !legendMatches &&
    !quickNode.compartmentRow && !controlSizeOf(quickNode.element.type) &&
    !isBackdropShape(shapeOf(quickNode.element.type)) && !['port', 'flowport'].includes(shapeOf(quickNode.element.type))
    ? quickNode : null
  const nodeShortcuts = quickNode && !quickNode.compartmentRow && !shapeResize ? (() => {
    const id = quickNode.element.id
    const canAdd = namespaceHostId(id) === id && childOptionsFor(id).length > 0
    const canConnect = relationEntries.length > 0
    if (!canAdd && !canConnect) return null

    const lifeline = seqLifelineById.get(id)
    const rect = lifeline ? { x: lifeline.x, y: lifeline.y, w: lifeline.width, h: lifeline.height }
      : diagramRouteRect(quickNode)
    const x = (rect.x - clampedPan.x) * zoom
    const y = (rect.y - clampedPan.y) * zoom
    const right = x + rect.w * zoom
    const bottom = y + rect.h * zoom
    if (right <= 0 || bottom <= 0 || x >= viewportWidth || y >= viewportHeight) return null

    // HTML 工具条随图形移动，尺寸使用屏幕像素。贴近画布边缘时换到另一侧。
    const width = canAdd && canConnect ? 72 : 38
    const height = 38
    const gap = 6
    const maxX = viewportWidth - width - gap
    const maxY = viewportHeight - height - gap
    if (maxX < gap || maxY < gap) return null
    const adjacentTop = clamp(y, gap, maxY)
    const alignedRight = clamp(right - width, gap, maxX)
    const candidates = [
      { left: right + gap, top: adjacentTop },
      { left: x - width - gap, top: adjacentTop },
      { left: alignedRight, top: y - height - gap },
      { left: alignedRight, top: bottom + gap },
    ].filter(({ left, top }) => left >= gap && left <= maxX && top >= gap && top <= maxY)
    const neighbors = positions.filter(position => position.element.id !== id && !position.compartmentRow
      && !isBackdropShape(shapeOf(position.element.type))).map(diagramRouteRect)
    const placement = candidates.find(({ left, top }) => {
      const toolbarX = clampedPan.x + left / zoom
      const toolbarY = clampedPan.y + top / zoom
      return !neighbors.some(node => toolbarX < node.x + node.w && toolbarX + width / zoom > node.x
        && toolbarY < node.y + node.h && toolbarY + height / zoom > node.y)
    }) ?? candidates[0] ?? { left: alignedRight, top: adjacentTop }
    return { id, canAdd, canConnect, width, height, left: placement.left, bottom: viewportHeight - height - placement.top }
  })() : null

  const nodeActions = useRef({ handlePointerDown, openMenu })
  useLayoutEffect(() => { nodeActions.current = { handlePointerDown, openMenu } })
  const laneLayout = activeDiagramKind === 'act' ? swimlaneLayoutOf(activeDiagramObj?.style) : undefined
  const activityLanes = laneLayout ? basePositions.filter(({ element }) => isPartitionType(element.type)) : []
  const selectedLane = laneLayout === 'grid' && activityLanes.find(({ element }) => element.id === selectedId
    && !activityLanes.some(lane => lane.element.id === element.ownerId))
  const canSetColumn = selectedLane && activityLanes.some(({ element, style }) => element.id !== selectedLane.element.id
    && style.swimlaneAxis !== 'column' && !activityLanes.some(lane => lane.element.id === element.ownerId))
  const renderNode = useCallback<CanvasNodeRenderer>((position, selected, multiSelected, isLinkSource, dragging, namePlacement) =>
    renderDiagramNode(position, { codeOf, typeInfo, seqLifelineById, childrenByOwner, elementById, swimlaneLayout: laneLayout, sharedStyles: projectStyles.nodes }, namePlacement, {
      selected, multiSelected, isLinkSource, pickingSequenceEndpoint, dragging,
      onDown: (event, element, x, y) => nodeActions.current.handlePointerDown(event, element, x, y),
      onMenu: (event, id) => nodeActions.current.openMenu(event, { kind: 'element', id }),
    }),
  [codeOf, typeInfo, seqLifelineById, childrenByOwner, elementById, locale, laneLayout, projectStyles, pickingSequenceEndpoint])

  /**
   * 序列图的一条消息：水平箭头落在自己的时间槽上，标签压在线上方（带时间轴序号）。
   * 激活条统一由 seqLayout 画——它们可能跨越多行，不能挂在某一条消息上。
   * 线型按 UML 规范的 messageSort：同步调用实心三角、异步开放箭头、信号/创建/删除/回复带构造型。
   */
  const edgeActions = useRef({ runCommand, say, openMenu, toSvgPoint, baseRoutes, renderedRoutes, viewBox, selectCanvasPicks, toggleCanvasPick })
  useLayoutEffect(() => {
    edgeActions.current = { runCommand, say, openMenu, toSvgPoint, baseRoutes, renderedRoutes, viewBox, selectCanvasPicks, toggleCanvasPick }
  })
  const renderEdge = useCallback<CanvasEdgeRenderer>(({ relation, route, labelPosition, from, to, source, target, selected: isSelected, primary }) => {
    const sourceRect = source.rect
    const targetRect = target.rect
    const startPoint = route[0]
    const endPoint = route[route.length - 1]
    const path = diagramEdgePath(route, from.type, sourceRect, to.type, targetRect)
    const sEdge = path[0]
    const tEdge = path[path.length - 1]
    const prevPoint = path[path.length - 2]
    const style = relationshipStyle(relation.type, activeDiagramKind)
    const ends = associationEnds(relation)
    const navigable = (end: 'source' | 'target') => relation.type.toLowerCase() === 'association'
      && [true, 'true'].includes(relation.properties?.[end + 'Navigable'] as string | boolean)
    const arrowStyle = navigable('target') ? 'open' : style.arrow
    const sourceArrow = navigable('source') ? arrowGeometry(path[1].x, path[1].y, sEdge.x, sEdge.y) : null
    // 用户连线样式按图挂在关系 properties 上，覆盖规范默认线型。
    const lineStyle = { ...projectStyles.edges[relation.id], ...relationStyleOf(relation, activeDiagramId) }
    const lineColor = colorOr(lineStyle, 'lineColor', style.color)
    const lineWidth = numberValue(lineStyle, 'lineWidth', style.width ?? 1)
    const lineDash = lineStyle.lineDash ? dashArray(lineStyle, 'lineDash') : style.dashed ? '5 4' : undefined
    const labelSize = numberValue(lineStyle, 'labelFontSize', 10.5)
    const labelText = relationshipCaption(relation.type, relation.name, activeDiagramKind)
    const label = layoutRelationshipLabel(labelText, labelSize)
    const arrow = arrowGeometry(prevPoint.x, prevPoint.y, tEdge.x, tEdge.y)
    const center = routeMidpoint(route)
    const mid = labelPosition ?? { x: center.x + numberValue(lineStyle, 'labelOffsetX', 0), y: center.y + numberValue(lineStyle, 'labelOffsetY', 0) }
    const midX = mid.x
    const midY = mid.y
    const routePoints = path.map((point) => `${point.x},${point.y}`).join(' ')
    const straight = relation.sourceId !== relation.targetId && (lineStyle.lineRouting === 'straight'
      || (route.length === 2 && startPoint.x !== endPoint.x && startPoint.y !== endPoint.y))
    const sourceName = from.name
    const targetName = to.name
    return (
      /*
       * 连线画在节点之上保证标签可读。容器整体不接收指针事件，只有末尾一条
       * 透明加粗线接收命中（pointerEvents="stroke"），这样关系可以点选，
       * 又不会在连线模式下挡住节点点选。
       */
      <g
        key={relation.id}
        data-canvas-relation-id={relation.id}
        data-canvas-selected={isSelected || undefined}
        className={isSelected ? 'canvas-edge selected' : 'canvas-edge'}
        pointerEvents="none"
        onDoubleClick={(event) => {
          event.stopPropagation()
          if (hasSelectionModifier(event)) return
          if (readRoute(relation.properties, activeDiagramId ?? '')) {
            void edgeActions.current.runCommand('UPDATE_PROPERTY', {
              id: relation.id,
              key: `route:${activeDiagramId}`,
              remove: true,
            })
            edgeActions.current.say('已恢复该连线的自动路由')
          }
        }}
      >
        <polyline
          className="edge-hover-cue"
          points={routePoints}
          fill="none"
          stroke="#1890ff"
          strokeWidth={lineWidth + 7}
          strokeLinecap="round"
          data-export="omit"
        />
        <polyline
          data-edge-path="true"
          points={routePoints}
          fill="none"
          stroke={lineColor}
          strokeWidth={isSelected ? lineWidth + 0.8 : lineWidth}
          strokeDasharray={lineDash}
        />
        {sourceArrow && <polyline data-navigation="source"
          points={sourceArrow.v1 + ' ' + sEdge.x + ',' + sEdge.y + ' ' + sourceArrow.v2}
          fill="none" stroke={lineColor} strokeWidth={lineWidth} />}
        {arrowStyle === 'filled' && (
          <polygon points={arrow.points} fill={lineColor} stroke="none" />
        )}
        {arrowStyle === 'hollow' && (
          <polygon points={arrow.points} fill={CANVAS_PAPER} stroke={lineColor} strokeWidth={1.4} />
        )}
        {arrowStyle === 'open' && (
          <polyline points={`${arrow.v1} ${tEdge.x},${tEdge.y} ${arrow.v2}`} fill="none" stroke={lineColor} strokeWidth={lineWidth} />
        )}
        <AssociationEndLabels ends={ends} path={path} fontSize={labelSize} color={lineColor} paper={CANVAS_PAPER}
          positionOf={end => baseRoutes.routes.get(relation.id) === route
            ? labelPositions.get(associationLabelKey(relation.id, end)) : undefined} />
        {labelText && (
          <g>
            <EdgeTextLeader route={path} color={lineColor}
              box={{ x: midX - label.width / 2, y: midY - label.height / 2, w: label.width, h: label.height }} />
            <rect
              x={midX - label.width / 2}
              y={midY - label.height / 2}
              width={label.width}
              height={label.height}
              rx={3}
              fill={CANVAS_PAPER}
              opacity={0.92}
            />
            <SvgTextLines lines={label.lines} step={label.step} x={midX} y={midY - (label.height - label.step) / 2 + 3}
              textAnchor="middle" dominantBaseline="central" className="edge-label"
              style={{ fill: lineColor, fontSize: labelSize }} />
          </g>
        )}
        <polyline
          data-edge-hit="true"
          points={routePoints}
          fill="none"
          stroke="#000000"
          strokeOpacity={0}
          strokeWidth={15}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          pointerEvents={relationTool ? 'none' : 'stroke'}
          data-export="omit"
          style={{ cursor: canEdit ? 'move' : 'pointer' }}
          onPointerDown={(event) => {
            if (event.button !== 0 || relationTool) return
            event.stopPropagation()
            if (hasSelectionModifier(event)) {
              event.preventDefault()
              edgeActions.current.toggleCanvasPick('relation', relation.id)
              return
            }
            if (!isSelected) {
              edgeActions.current.say('已选中连线：拖拽线段调整走线，双击恢复自动路由')
            }
            edgeActions.current.selectCanvasPicks([{ kind: 'relation', id: relation.id }])
            if (!canEditCanvas) return
            event.preventDefault()
            const start = edgeActions.current.toSvgPoint(event.clientX, event.clientY)
            gestureRoutes.current = { ...edgeActions.current.baseRoutes, routes: edgeActions.current.renderedRoutes }
            setEdgeDrag({
              relationId: relation.id,
              pointerId: event.pointerId,
              viewBox: edgeActions.current.viewBox,
              segment: nearestRouteSegment(path, start),
              straight,
              startX: start.x, startY: start.y,
              orig: route, points: route, moved: false,
              sourceRect, targetRect,
              sourceFootprint: source.footprint,
              targetFootprint: target.footprint,
            })
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            edgeActions.current.openMenu(event, { kind: 'relation', id: relation.id })
          }}
        >
          <title>
            {relation.name?.trim() || `«${relation.type}» ${relationLabel(relation.type)}`}
            {'：'}{sourceName} → {targetName}{t('｜点击查看 / 编辑关系属性')}
          </title>
        </polyline>
        {canEditCanvas && primary && !relationTool && (['source', 'target'] as const).map((endpoint) => {
          const point = endpoint === 'source' ? sEdge : tEdge
          const hint = endpoint === 'source'
            ? pick('拖动起点到图形任意边', 'Drag the source endpoint to any side')
            : pick('拖动终点到图形任意边', 'Drag the target endpoint to any side')
          return <circle key={endpoint} data-edge-endpoint={endpoint} data-export="omit"
            cx={point.x} cy={point.y} r={6 / zoom} fill="#ffffff"
            stroke="#1890ff" strokeWidth={1.5 / zoom}
            pointerEvents="all" style={{ cursor: 'grab' }}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.preventDefault()
              event.stopPropagation()
              if (hasSelectionModifier(event)) {
                edgeActions.current.toggleCanvasPick('relation', relation.id)
                return
              }
              const start = edgeActions.current.toSvgPoint(event.clientX, event.clientY)
              gestureRoutes.current = { ...edgeActions.current.baseRoutes, routes: edgeActions.current.renderedRoutes }
              setEdgeDrag({
                relationId: relation.id, endpoint, segment: 0, startX: start.x, startY: start.y,
                pointerId: event.pointerId, viewBox: edgeActions.current.viewBox,
                orig: route, points: route, moved: false, sourceRect, targetRect,
                sourceFootprint: source.footprint,
                targetFootprint: target.footprint,
                sourceAnchor: routeEndAnchor(startPoint, route[1], sourceRect, source.footprint),
                targetAnchor: routeEndAnchor(endPoint, route[route.length - 2], targetRect, target.footprint),
              })
            }}>
            <title>{hint}</title>
          </circle>
        })}
        {primary && !relationTool && route.slice(1, -1).map((point, index) => (
          <circle
            key={`vtx-${index}`}
            cx={point.x}
            cy={point.y}
            r={3.5}
            fill="#ffffff"
            stroke="#1890ff"
            strokeWidth={1.4}
            pointerEvents="none"
            data-export="omit"
          />
        ))}
      </g>
    )
  }, [activeDiagramId, activeDiagramKind, canEdit, canEditCanvas, locale, relationLabel, relationTool, zoom, projectStyles, baseRoutes.routes, labelPositions])

  const renderSeqMessage = (message: SeqMessage): ReactNode => {
    const style = messageSortStyle(message.sort)
    const notation = message.virtual ? { ...style, color: '#8a97a8' } : style
    const pick = messagePick(message)
    const isSelected = (pick.kind === 'relation' ? relationSelectionSet : selectionSet).has(pick.id)
      || seqDrag?.relationId === message.relation.id
    // 序列消息与通用连线共用同一份「按图的连线样式」。
    const lineStyle = { ...projectStyles.edges[message.relation.id], ...relationStyleOf(message.relation, activeDiagramId) }
    const lineColor = colorOr(lineStyle, 'lineColor', notation.color)
    const strokeWidth = isSelected ? 2.2 : numberValue(lineStyle, 'lineWidth', 1.4)
    const dash = lineStyle.lineDash ? dashArray(lineStyle, 'lineDash') : notation.dashed ? (notation.dash || '6 4') : undefined
    const { startX, endX, rowY, endY, selfY, path } = sequenceMessageGeometry(message)
    const points = path.map(({ x, y }) => `${x},${y}`).join(' ')
    const arrow = message.self
      ? arrowGeometry(startX + SEQ_SELF_BUMP, selfY, startX, selfY)
      : arrowGeometry(startX, rowY, endX, endY)
    const name = message.label.trim()
    const caption = message.caption
    const sourceName = seqLifelineById.get(message.relation.sourceId)?.element.name ?? ''
    const targetName = seqLifelineById.get(message.relation.targetId)?.element.name ?? ''
    const messageTip = (
      <title>
        {name || `«${message.relation.type}» ${relationLabel(message.relation.type)}`}
        {'：'}{sourceName} → {targetName}{t('｜点击查看 / 编辑关系属性')}
        {message.virtual ? t(' · 导入补全的只读消息') : t(' · 拖动或 Alt+↑/↓ 调整时间顺序')}
      </title>
    )
    const pickMessage = (event: ReactPointerEvent<SVGElement>) => {
      if (event.button !== 0 || relationTool) return
      event.stopPropagation()
      if (hasSelectionModifier(event)) {
        event.preventDefault()
        toggleCanvasPick(pick.kind, pick.id)
        return
      }
      selectCanvasPicks([pick])
      if (message.virtual) {
        say('这条消息由导入的 Message 元素补全，没有对应关系，不能改顺序')
        return
      }
      if (!canEdit || !seqLayout) {
        return
      }
      const fromIndex = seqLayout.messages.findIndex((item) => item.relation.id === message.relation.id)
      event.currentTarget.setPointerCapture(event.pointerId)
      setSeqDrag({
        relationId: message.relation.id,
        startY: event.clientY,
        fromIndex,
        targetIndex: fromIndex,
        moved: false,
      })
    }
    // 与通用关系连线一致：右键命中线弹出关系菜单（含「树上高亮」）；
    // 虚拟消息没有真实关系，改弹 Message 元素的元素菜单。
    const openMessageMenu = (event: ReactMouseEvent<SVGElement>) => {
      if (relationTool) {
        return
      }
      setSelectedId(null)
      setSelectedDiagramId(null)
      if (message.virtual) {
        setSelectedRelationId(null)
        setSelectedId(message.relation.id.slice('virtual:'.length))
        openMenu(event, { kind: 'element', id: message.relation.id.slice('virtual:'.length) })
        return
      }
      setSelectedRelationId(message.relation.id)
      openMenu(event, { kind: 'relation', id: message.relation.id })
    }
    return (
      /* 与通用连线同规矩：整组不吃指针，只有末尾透明粗线负责命中点选。 */
      <g
        key={message.relation.id}
        className={`seq-message sort-${message.sort}${message.self ? ' self' : ''}${message.virtual ? ' virtual' : ''}`}
        data-seq-sort={message.sort}
        data-canvas-selected={isSelected || undefined}
        pointerEvents="none"
      >
        {isSelected && (
          <line
            x1={Math.min(startX, endX)}
            y1={rowY}
            x2={Math.max(startX, endX)}
            y2={endY}
            stroke="#1890ff"
            strokeWidth={strokeWidth + 7}
            strokeOpacity={0.18}
            strokeLinecap="round"
            data-export="omit"
          />
        )}
        {message.self ? (
          <polyline className="seq-line" points={points} fill="none" stroke={lineColor} strokeWidth={strokeWidth} strokeDasharray={dash} />
        ) : (
          <line className="seq-line" x1={startX} y1={rowY} x2={endX} y2={endY} stroke={lineColor} strokeWidth={strokeWidth} strokeDasharray={dash} />
        )}
        {notation.arrow === 'filled' && (
          <polygon points={arrow.points} fill={lineColor} stroke="none" />
        )}
        {notation.arrow === 'open' && (
          <polyline
            points={`${arrow.v1} ${message.self ? startX : endX},${message.self ? selfY : endY} ${arrow.v2}`}
            fill="none"
            stroke={lineColor}
            strokeWidth={strokeWidth}
          />
        )}
        {caption && (
          <g>
            <rect className="seq-label" x={caption.x} y={caption.y} width={caption.w} height={caption.h}
              rx={3} fill={CANVAS_PAPER} opacity={0.92} />
            <SvgTextLines lines={caption.lines} step={caption.step} x={caption.textX} y={caption.y + 3 + caption.step / 2}
              textAnchor={message.self ? 'start' : 'middle'} dominantBaseline="central"
              className="edge-label" style={{ fill: 'var(--canvas-ink)', fontSize: caption.fontSize }} />
          </g>
        )}
        {message.self ? (
          <polyline
            className="seq-hit"
            points={points}
            fill="none"
            stroke="#000000"
            strokeOpacity={0}
            strokeWidth={12}
            pointerEvents={relationTool ? 'none' : 'stroke'}
            style={{ cursor: relationTool ? 'crosshair' : message.virtual ? 'default' : 'grab' }}
            onPointerDown={pickMessage}
            onContextMenu={openMessageMenu}
          >
            {messageTip}
          </polyline>
        ) : (
          <line
            className="seq-hit"
            x1={startX}
            y1={rowY}
            x2={endX}
            y2={endY}
            stroke="#000000"
            strokeOpacity={0}
            strokeWidth={12}
            strokeLinecap="round"
            pointerEvents={relationTool ? 'none' : 'stroke'}
            style={{ cursor: relationTool ? 'crosshair' : message.virtual ? 'default' : 'grab' }}
            onPointerDown={pickMessage}
            onContextMenu={openMessageMenu}
          >
            {messageTip}
          </line>
        )}
      </g>
    )
  }

  const renderSeqActivation = (activation: SeqActivation): ReactNode => {
    const lifeline = pickingSequenceEndpoint ? seqLifelineById.get(activation.lifelineId) : undefined
    return (
      <rect
        key={`act-${activation.lifelineId}-${activation.y}-${activation.depth}`}
        className="seq-bar"
        x={activation.x}
        y={activation.y}
        width={activation.width}
        height={activation.height}
        fill="#f4f8fd"
        stroke="#9db8d9"
        strokeWidth={1}
        pointerEvents={lifeline ? 'all' : 'none'}
        onPointerDown={lifeline ? event => handlePointerDown(event, lifeline.element, lifeline.x, lifeline.y) : undefined}
      />
    )
  }

  const pickSequenceShape = (event: ReactPointerEvent<SVGPathElement>, id: string) => {
    if (event.button !== 0) return
    event.stopPropagation()
    if (hasSelectionModifier(event)) {
      event.preventDefault()
      toggleCanvasPick('element', id)
    } else {
      selectCanvasPicks([{ kind: 'element', id }])
    }
  }

  /**
   * 交互图框：UML 里 Interaction 就是序列图的边框（左上五边形「sd 名称」），
   * 不是画布上可以随便拖的一个方块。图里有 Interaction 就按它框住整张图。
   *
   * <p>序列图只有这一层图框（通用图框会让开），所以样式面板里的图框样式在这里消费：
   * 框线颜色 / 粗细、标签底色、标签文字色、字号、自定义标题。</p>
   */
  const renderSeqFrame = (frame: NonNullable<typeof seqLayout>['frame']): ReactNode => {
    if (!frame) {
      return null
    }
    const border = colorOr(frameStyle, 'frameBorder', '#9aa5b1')
    const borderW = numberValue(frameStyle, 'frameBorderWidth', 1.2)
    const labelFill = colorOr(frameStyle, 'frameKindColor', 'var(--canvas-label-bg)')
    const labelColor = colorOr(frameStyle, 'frameText', 'var(--canvas-ink)')
    const { title, titleSize, tabHeight } = frame
    const tabWidth = Math.max(84, title.width + 34)
    const focused = selectionSet.has(frame.element.id)
    return (
      <g key="seq-frame" className="seq-frame" data-canvas-selected={focused || undefined} pointerEvents="none">
        <rect
          x={frame.x}
          y={frame.y}
          width={frame.width}
          height={frame.height}
          fill={CANVAS_PAPER}
          stroke={focused ? '#1890ff' : border}
          strokeWidth={focused ? 2 : borderW}
        />
        {framePanHandle({ x: frame.x, y: frame.y, w: frame.width, h: frame.height })}
        <path
          d={`M${frame.x},${frame.y} h${tabWidth - 12} l12,${tabHeight} h-${tabWidth} z`}
          fill={labelFill}
          stroke={focused ? '#1890ff' : border}
          strokeWidth={1}
          pointerEvents="auto"
          style={{ cursor: 'pointer' }}
          data-element-id={frame.element.id}
          onPointerDown={(event) => pickSequenceShape(event, frame.element.id)}
        />
        <SvgTextLines lines={title.lines} step={title.step}
          x={frame.x + 9} y={frame.y + (tabHeight - title.height + title.step) / 2} dominantBaseline="central"
          className="seq-frame-label"
          style={{ fill: labelColor, fontSize: titleSize }} />
      </g>
    )
  }

  /**
   * 组合片段：UML 的 alt / opt / loop 框。区间（起始/结束消息排位）与守卫都是模型属性，
   * 这里只把区间换算成图面矩形；每个操作数之间画一条水平虚线并标 [guard]。
   * 框体不吃指针，只有左上角的 operator 标签可选中（属性面板里改区间与守卫）。
   */
  const renderSeqFragment = (fragment: SeqFragment): ReactNode => {
    const focused = selectionSet.has(fragment.element.id)
    const stroke = focused ? '#1890ff' : '#8a97a8'
    const { title } = fragment
    const tabWidth = Math.max(58, title.width + 24)
    const tabHeight = title.height + 6
    return (
      <g key={`seq-fragment-${fragment.element.id}`} className="seq-fragment" data-canvas-selected={focused || undefined} pointerEvents="none">
        <rect
          x={fragment.x}
          y={fragment.y}
          width={fragment.width}
          height={fragment.height}
          fill={CANVAS_PAPER}
          fillOpacity={0.55}
          stroke={stroke}
          strokeWidth={focused ? 1.8 : 1.1}
        />
        {fragment.operandLines.map((y, index) => (
          <g key={`operand-${index}`}>
            <line
              x1={fragment.x}
              y1={y}
              x2={fragment.x + fragment.width}
              y2={y}
              stroke={stroke}
              strokeWidth={1}
              strokeDasharray="5 4"
              opacity={0.8}
            />
            <SvgTextLines lines={fragment.guardLabels[index].lines} step={fragment.guardLabels[index].step}
              x={fragment.x + 10} y={y + 4 + fragment.guardLabels[index].step / 2}
              dominantBaseline="central" className="seq-fragment-guard" />
          </g>
        ))}
        <path
          d={`M${fragment.x},${fragment.y} h${tabWidth - 10} l10,${tabHeight} h-${tabWidth} z`}
          fill="var(--canvas-label-bg)"
          stroke={stroke}
          strokeWidth={1}
          pointerEvents="auto"
          style={{ cursor: 'pointer' }}
          data-element-id={fragment.element.id}
          onPointerDown={(event) => pickSequenceShape(event, fragment.element.id)}
        />
        <SvgTextLines lines={title.lines} step={title.step}
          x={fragment.x + 8} y={fragment.y + 3 + title.step / 2}
          dominantBaseline="central" className="seq-fragment-label" />
      </g>
    )
  }

  // ── 顶部菜单栏：把原先散落在顶栏与画布工具条里的命令收进 8 个菜单 ──
  const renameSelection = () => {
    if (selected) {
      openNameDialog()
      return
    }
    if (selectedDiagram) {
      openDiagramDialog(selectedDiagram.ownerId, selectedDiagram)
    }
  }

  const relatedCandidates = (() => {
    if (!relatedDialog || !activeDiagramObj) return []
    const root = elementById.get(relatedDialog.id)
    const within = relatedDialog.local && root?.ownerId ? new Set([root.ownerId, ...descendants(root.ownerId)]) : null
    const visited = new Set([relatedDialog.id])
    let layer = [relatedDialog.id]
    const allowed = new Set(activeSpec?.allowedTypes ?? [])
    const result: ModelElement[] = []
    for (let depth = 0; layer.length && depth < relatedDialog.depth && result.length < 100; depth++) {
      const next: string[] = []
      const endpoints = new Set(layer)
      for (const edge of model.relationships) {
        if (relatedDialog.type && edge.type !== relatedDialog.type) continue
        const adjacent = [
          ...(relatedDialog.direction !== 'in' && endpoints.has(edge.sourceId) ? [edge.targetId] : []),
          ...(relatedDialog.direction !== 'out' && endpoints.has(edge.targetId) ? [edge.sourceId] : []),
        ]
        for (const id of adjacent) {
          const element = elementById.get(id)
          if (!element || visited.has(id) || (within && !within.has(id))) continue
          visited.add(id)
          next.push(id)
          if (allowed.has(codeOf(element.type))) result.push(element)
        }
      }
      layer = next
    }
    return result.filter(item => !activeDiagramObj.elementIds.includes(item.id)).slice(0, 100)
  })()

  const displayRelated = async () => {
    if (!activeDiagramObj || !relatedCandidates.length || !canEditCanvas) return
    const diagram = activeDiagramObj
    const existing = notationPositions.map(item => ({ x: item.x, y: item.y, w: item.w, h: item.h }))
    const expectedRevision = model.revision
    const arranged = placePartialLayout(relatedCandidates.map((item, index) => ({
      elementId: item.id, x: 48 + (index % 5) * (nodeSize.width + 28),
      y: 48 + Math.floor(index / 5) * (nodeSize.height + 28),
    })), new Map(), existing, () => ({ w: nodeSize.width, h: nodeSize.height }), canvas)
    if (!arranged) {
      say(pick('画布空间不足，无法放置关联元素', 'Insufficient space for related symbols'))
      return
    }
    const ok = await runCommandDeferred('SET_DIAGRAM_CONTENT', () => {
      if (revisionRef.current !== expectedRevision) throw new Error(pick('模型已更新，请重新预览', 'The model changed. Preview again.'))
      return {
        diagramId: diagram.id, elementIds: [...diagram.elementIds, ...relatedCandidates.map(item => item.id)],
        hiddenRelationshipIds: diagram.hiddenRelationshipIds ?? [],
        expectedElementIds: diagram.elementIds, expectedHiddenRelationshipIds: diagram.hiddenRelationshipIds ?? [],
        notations: arranged.map(item => ({ ...item, width: nodeSize.width, height: nodeSize.height, style: {} })),
      }
    })
    if (ok) setRelatedDialog(null)
  }

  const removeFromDiagram = (picks: CanvasPick[]) => {
    const diagram = activeDiagramObj
    if (!diagram || !canEditCanvas || !picks.length) return
    const remove = new Set(picks.filter(pick => pick.kind === 'element').map(pick => pick.id))
    const hide = picks.filter(pick => pick.kind === 'relation' && !pick.id.startsWith('virtual:')).map(pick => pick.id)
    void runCommandDeferred('SET_DIAGRAM_CONTENT', () => {
      const latest = modelRef.current.diagrams.find(item => item.id === diagram.id)
      if (!latest) throw new Error(pick('图已不存在', 'Diagram no longer exists'))
      return {
        diagramId: diagram.id,
        elementIds: latest.elementIds.filter(id => !remove.has(id)),
        hiddenRelationshipIds: [...new Set([...(latest.hiddenRelationshipIds ?? []), ...hide])],
        expectedElementIds: latest.elementIds, expectedHiddenRelationshipIds: latest.hiddenRelationshipIds ?? [],
      }
    }).then(ok => { if (ok) selectCanvasPicks([]) })
  }

  const reroute = async (relationIds: ReadonlySet<string>) => {
    if (!canEditCanvas || !activeDiagramObj || isScheduleDiagram(activeDiagramObj) || seqLayout || busy) return
    const diagramId = activeDiagramObj.id
    const refresh = new Set(diagramEdges.filter(edge => !edge.manual && (!relationIds.size || relationIds.has(edge.id))).map(edge => edge.id))
    if (!refresh.size) {
      say(pick('没有需要重算的自动连线', 'No automatic paths to reroute'))
      return
    }
    const edges = diagramEdges.map(edge => refresh.has(edge.id) ? { ...edge, cached: undefined }
      : { ...edge, manual: edge.manual ?? baseRoutes.routes.get(edge.id) })
    const routes = routeDiagramEdges(baseRoutingNodes, edges)
    const byId = new Map(baseRoutingNodes.map(node => [node.id, node]))
    const payload = edges.flatMap(edge => {
      const points = routes.get(edge.id)
      if (!refresh.has(edge.id)) return []
      const clear = points && points.length <= 256 && points.every(({ x, y }) => x >= 0 && y >= 0 && x <= canvas.maxX && y <= canvas.maxY)
        && routeClearsObstacles(points, byId.get(edge.sourceId)!, byId.get(edge.targetId)!, baseRoutingNodes)
      return clear ? [{ diagramId, relationId: edge.id, points }] : []
    })
    if (!payload.length) {
      say(pick('未找到可用走线', 'No clear routes found'))
      return
    }
    const expectedRevision = model.revision
    const ok = await runCommandDeferred('SET_NOTATIONS', () => {
      if (revisionRef.current !== expectedRevision) throw new Error(pick('模型已更新，请重新走线', 'The model changed. Reroute again.'))
      return { routes: payload }
    })
    if (ok) say(pick('已重算 {count} 条自动连线', 'Rerouted {count} automatic paths'), { count: payload.length })
  }

  const setPositionLock = (elementId: string) => {
    const notation = model.notations.find(item => item.diagramId === activeDiagramId && item.elementId === elementId && !isNotationInstance(item.id))
    if (!notation || !canEditCanvas) return
    void runCommand('SET_NOTATION_STYLE', { items: [{ notationId: notation.id,
      style: { positionLocked: notation.style?.positionLocked === 'on' ? '' : 'on' } }] })
    setMenu(null)
  }

  const canAddInstance = (element: ModelElement) => activeDiagramObj && !activeDiagramObj.customTypeId
    && !['seq', 'act', 'stm'].includes(activeDiagramKind)
    && !['port', 'flowport'].includes(shapeOf(element.type))

  const selectInstance = (id: string, elementId: string) => {
    selectCanvasPicks([{ kind: 'element', id: elementId }])
    setSelectedInstanceId(id)
  }

  const handleCanvasDoubleClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (event.button !== 0 || hasSelectionModifier(event) || event.altKey || !canEditCanvas || busy || relationTool) return
    if (!(event.target instanceof Element)) return

    // 拖动捕获指针后，双击可能落到引用图形的外层，而不是里面的模型节点。
    const instanceId = event.target.closest('[data-notation-instance-id]')?.getAttribute('data-notation-instance-id')
    const instance = instanceId ? notationInstances.find(item => item.id === instanceId) : undefined
    const elementId = event.target.closest('[data-element-id]')?.getAttribute('data-element-id')
    const element = instance?.position.element ?? (elementId ? elementById.get(elementId) : undefined)
    if (!element) return

    event.preventDefault()
    if (instance) selectInstance(instance.id, element.id)
    else selectCanvasPicks([{ kind: 'element', id: element.id }])
    openNameDialog(element)
  }

  const addInstance = async (elementId: string) => {
    const original = baseNotationPositions.find(position => position.element.id === elementId)
    if (!original || !canEditCanvas || !canAddInstance(original.element)) return
    const id = 'instance-' + requestId()
    const origin = { elementId, x: original.x + original.w + 36, y: original.y }
    const free = placePartialLayout([origin], new Map(), [...basePositions, ...notationInstances.map(item => item.position)],
      () => original, { maxX: canvas.maxX, maxY: canvas.maxY })?.[0]
    if (!free) {
      say(pick('画布内没有可放置引用图形的空间', 'No free space for the reference symbol'))
      return
    }
    const ok = await runCommand('CREATE_NOTATION_INSTANCE', { id, elementId, diagramId: activeDiagramId,
      x: free.x, y: free.y, width: original.w, height: original.h })
    if (ok) selectInstance(id, elementId)
  }

  const removeInstance = async (id: string) => {
    if (canEditCanvas && await runCommand('DELETE_NOTATION_INSTANCE', { id })) selectCanvasPicks([])
  }

  const deleteSelection = () => {
    // 多选命令同时删除显式选中的关系及图形的级联内容，一步撤销。
    const multi = [...selectionSet].filter((id) => {
      const element = elementById.get(id)
      return element !== undefined && !isProjectRoot(element) && !extensionRootIds.has(id)
        && positions.some((item) => item.element.id === id)
    })
    const relationshipIds = model.relationships.filter(({ id }) => relationSelectionSet.has(id)).map(({ id }) => id)
    if (canvasPicks.length > 1 && multi.length + relationshipIds.length > 0) {
      const count = multi.reduce((sum, id) => sum + descendants(id).length, 0)
      setDeleteDialog({
        name: t('{count} 个对象', { count: multi.length + relationshipIds.length }),
        count,
        ids: multi,
        relationshipIds,
      })
      return
    }
    if (selected) {
      if (isProjectRoot(selected)) {
        say('项目根节点不可删除')
        return
      }
      if (extensionRootIds.has(selected.id)) {
        say('通用扩展包随项目提供，不可删除；包内的元类与构造型可以删除')
        return
      }
      setDeleteDialog({ elementId: selected.id, name: selected.name, count: descendants(selected.id).length })
      return
    }
    if (selectedDiagram) {
      void submitDeleteDiagram(selectedDiagram.id)
      return
    }
    if (selectedRelation) {
      const id = selectedRelation.id
      setSelectedRelationId(null)
      void runCommand('DELETE_RELATIONSHIP', { id })
    }
  }
  removeCanvasSelectionRef.current = () => activeInstanceId ? void removeInstance(activeInstanceId) : removeFromDiagram(activePicks)
  deleteSelectionRef.current = deleteSelection
  renameSelectionRef.current = renameSelection

  const projectEntries: MenuDef['entries'] = [
    { label: '新建项目…', run: () => openNewProject('personal'), disabled: !canCreateProject },
    { label: pick('示例项目…', 'Example projects…'), run: openSamples },
    { label: '工作空间面板', run: () => setSpaceDrawerOpen(true) },
  ]
  const menus: MenuDef[] = [
    {
      label: '文件',
      entries: [
        ...projectEntries,
        'separator',
        { label: '新建元素…', run: () => openCreate(null) },
        { label: '新建图…', run: () => openDiagramDialog(null) },
        { label: '新建需求表', run: () => openTableView('requirement-table') },
        { label: '新建通用表', run: () => openTableView('generic-table') },
        { label: '新建通用矩阵', run: () => openTableView('generic-matrix') },
        { label: '新建需求满足矩阵', run: () => openTableView('satisfy-matrix') },
        { label: '新建需求验证矩阵', run: () => openTableView('verify-matrix') },
        { label: pick('导入需求 Excel / CSV / ReqIF…', 'Import Excel / CSV / ReqIF…'),
          run: () => setRequirementImportOpen(true), disabled: !canImport },
        { label: pick('导出需求 ReqIF', 'Export requirements (ReqIF)'), disabled: !canExport, run: () => {
          const name = workspace?.currentProjectName ?? projectRoot?.name ?? 'Scofen'
          const source = exportReqIf(model.elements.filter(element => !isExtensionId(element.id)), name)
          if (source) downloadBlob(new Blob([source], { type: 'application/xml;charset=utf-8' }), name + '.reqif')
          else say(pick('项目中没有需求', 'No requirements in the project'))
        } },
        { label: '新建关系…', run: openRelationDialog, disabled: !canEdit || !activeDiagramObj },
        'separator',
        { label: '标准交换（XMI / ReqIF）…', run: () => { setExchangeOpen(true); setProjectPanel(null); setMenu(null) }, disabled: !canImport && !canExport },
        { label: '导入旧版Scofen交换文件…', run: openImportDialog, disabled: !canImport },
        { label: '导出 XMI…', run: () => void runExport('xmi'), disabled: !canExport },
        { label: '导出布局侧车…', run: () => void runExport('sidecar'), disabled: !canExport },
        { label: '导出项目快照…', run: () => void runExport('native'), disabled: !canExport },
        'separator',
        { label: '导出当前图为 SVG', run: exportSvg, disabled: !canExport || !activeDiagramObj },
        { label: '导出当前图为 PNG', run: () => void exportPng(), disabled: !canExport || !activeDiagramObj },
        { label: '选区与高清导出…', run: () => setOutputDialog(true), disabled: !canExport || !activeDiagramObj },
        'separator',
        { label: '生成模型报告…', run: () => void openReport() },
        'separator',
        { label: '退出登录', run: onLogout, danger: true },
      ],
    },
    {
      label: '编辑',
      entries: [
        { label: '全局搜索…', hint: 'Ctrl/⌘ + K', run: openSearch },
        'separator',
        {
          label: '撤销',
          hint: 'Ctrl/⌘ + Z',
          run: () => void handleUndo(),
          disabled: !canUndo,
        },
        {
          label: '重做',
          hint: 'Ctrl + Y',
          run: () => void handleRedo(),
          disabled: !canRedo,
        },
        'separator',
        { label: pick('复制模型 / 图形', 'Copy model / symbols'), hint: 'Ctrl/⌘ + C', run: () => copySelection(), disabled: !canCopyModel },
        { label: '粘贴为副本', hint: 'Ctrl/⌘ + V', run: pasteClipboard, disabled: !canEdit || busy || !clipboard },
        { label: pick('粘贴为引用图形', 'Paste reference symbols'), hint: 'Ctrl/⌘ + Shift + V',
          run: () => pasteClipboard({ canvas: true, reference: true }), disabled: !canEditCanvas || busy || !clipboard },
        { label: '创建副本', hint: 'Ctrl/⌘ + D', run: duplicateSelection, disabled: !canEdit || busy || !canCopyModel },
        { label: '全选当前图图形', hint: 'Ctrl/⌘ + A', run: selectAllInDiagram, disabled: !activeDiagramObj },
        'separator',
        { label: '重命名选中对象', hint: 'F2', run: renameSelection, disabled: !canEdit || !selected && !selectedDiagram },
        {
          label: '删除选中对象',
          hint: 'Del',
          run: deleteSelection,
          disabled: !canEdit || !selected && !selectedDiagram && !selectedRelation && selectionSet.size === 0,
          danger: true,
        },
        'separator',
        { label: '左对齐', run: () => alignSelection('left'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '水平居中', run: () => alignSelection('centerH'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '右对齐', run: () => alignSelection('right'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '顶对齐', run: () => alignSelection('top'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '垂直居中', run: () => alignSelection('centerV'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '底对齐', run: () => alignSelection('bottom'), disabled: !canEdit || busy || alignableCount < 2 },
        { label: '横向等间距', run: () => alignSelection('distH'), disabled: !canEdit || busy || alignableCount < 3 },
        { label: '纵向等间距', run: () => alignSelection('distV'), disabled: !canEdit || busy || alignableCount < 3 },
        { label: '同宽', run: () => matchSelectionSize('width'), disabled: !canEditCanvas || busy || alignableCount < 2 },
        { label: '同高', run: () => matchSelectionSize('height'), disabled: !canEditCanvas || busy || alignableCount < 2 },
        { label: '同尺寸', run: () => matchSelectionSize('both'), disabled: !canEditCanvas || busy || alignableCount < 2 },
        { label: '按内容调整尺寸', run: sizeSelectionToContent, disabled: !canEditCanvas || busy || !selectionSet.size || !!activeInstanceId },
      ],
    },
    {
      label: '视图',
      entries: [
        { label: '左栏 · 项目', run: () => setLeftTab('project'), checked: leftTab === 'project' },
        { label: '左栏 · 图表', run: () => setLeftTab('charts'), checked: leftTab === 'charts' },
        { label: '左栏 · 表格', run: () => setLeftTab('tables'), checked: leftTab === 'tables' },
        { label: '左栏 · 模型库', run: () => setLeftTab('library'), checked: leftTab === 'library' },
        'separator',
        { label: '属性档位 · 标准', run: () => setPropView('STANDARD'), checked: propView === 'STANDARD' },
        { label: '属性档位 · 专家', run: () => setPropView('EXPERT'), checked: propView === 'EXPERT' },
        { label: '属性档位 · 全部', run: () => setPropView('ALL'), checked: propView === 'ALL' },
        'separator',
        {
          label: toolboxCollapsed ? '展开组件工具箱' : '收起组件工具箱',
          run: () => setToolboxCollapsed((previous) => !previous),
        },
        { label: '适应窗口', run: fitCanvas },
        { label: '小地图', run: () => setMinimapOpen((previous) => !previous), checked: minimapOpen },
        {
          label: 'SysML 图框',
          run: () => setFrameVisible(!frameEnabled),
          checked: frameEnabled,
          disabled: !!seqLayout?.frame,
          hint: seqLayout?.frame ? '序列图用 sd 图框，不再叠一层' : undefined,
        },
        { label: '缩放重置 100%', run: () => applyZoom(1), disabled: !canEdit || zoom === 1 && pan.x === 0 && pan.y === 0 },
      ],
    },
    {
      label: '模型',
      entries: [
        { label: '在项目根下新建元素…', run: () => openCreate(projectRootId) },
        { label: '新建关系…', run: openRelationDialog, disabled: !canEdit || !activeDiagramObj },
        'separator',
        {
          label: '把选中元素加入当前图',
          run: () => selectedId && void addToCurrentDiagram(selectedId),
          disabled: !canEdit || !selectedId || !activeDiagramId,
        },
        {
          label: '在图中定位选中元素',
          run: () => selectedId && locateInDiagram(selectedId),
          disabled: !canEdit || !selectedId,
        },
        'separator',
        {
          label: '自动排布…',
          run: () => setLayoutDialog(activeDiagramObj ? 'diagram' : 'all'),
          disabled: !canEdit || busy || model.diagrams.length === 0,
        },
        'separator',
        { label: '重新连接并刷新', run: () => void bootstrap() },
      ],
    },
    {
      label: '分析',
      entries: [
        {
          label: '校验问题面板',
          run: () => openBottomDock('problems'),
          checked: bottomDockOpen && bottomDockTab === 'problems',
        },
        {
          label: '需求覆盖矩阵',
          run: () => openBottomDock('coverage'),
          checked: bottomDockOpen && bottomDockTab === 'coverage',
        },
        { label: '生成模型报告…', run: () => void openReport() },
        'separator',
        {
          label: '模型统计',
          run: () => say('{elements} 元素 · {relations} 关系 · {diagrams} 图 · rev {revision}', {
            elements: model.elements.length,
            relations: model.relationships.length,
            diagrams: model.diagrams.length,
            revision: health?.revision ?? model.revision,
          }),
        },
        {
          label: '规范属性目录',
          run: () => say('元类 {types} · 元属性 {props} · 关系类型 {relations}', {
            types: propCatalog?.metaclasses.length ?? 0,
            props: Object.values(propCatalog?.types ?? {}).reduce((sum, entry) => sum + entry.properties.length, 0),
            relations: Object.keys(propCatalog?.relationships ?? {}).length,
          }),
        },
        'separator',
        { label: '重新校验并刷新', run: () => { void refresh(); void loadValidation() } },
      ],
    },
    {
      label: '工具',
      entries: [
        { label: '界面语言 · 中文', run: () => setLocale('zh'), checked: locale === 'zh' },
        { label: '界面语言 · English', run: () => setLocale('en'), checked: locale === 'en' },
        'separator',
        { label: '导出当前图为 SVG', run: exportSvg, disabled: !activeDiagramObj },
        { label: '导出当前图为 PNG', run: () => void exportPng(), disabled: !activeDiagramObj },
        { label: '适应窗口', run: fitCanvas },
      ],
    },
    {
      label: '窗口',
      entries: [
        { label: '全屏演示', run: enterPresentation, disabled: !activeDiagramObj || !!activeViewId || busy },
        'separator',
        ...tabs.slice(0, 12).map<MenuEntry>((tab) => ({
          label: tab.kind === 'diagram'
            ? `图 · ${model.diagrams.find((item) => item.id === tab.id)?.name ?? tab.id}`
            : tab.kind === 'view' ? tableViewLabel(tab.id as TableViewId) : `对象 · ${elementById.get(tab.id)?.name ?? tab.id}`,
          run: () => activateTab(tab),
          checked: activeTabKey === `${tab.kind}:${tab.id}`,
        })),
        ...(tabs.length > 0 ? ['separator' as const] : []),
        {
          label: '关闭其他标签',
          run: () => {
            const keep = tabs.find((tab) => `${tab.kind}:${tab.id}` === activeTabKey)
            if (keep) {
              closeOtherTabs(keep)
            }
          },
          disabled: tabs.length < 2,
        },
        { label: '关闭全部标签', run: () => closeOtherTabs(), disabled: !tabs.some(tab => !tab.pinned) },
        'separator',
        { label: '跳图 · 在新标签打开', run: () => setDiagramJump('new'), checked: diagramJump === 'new' },
        { label: '跳图 · 替换当前标签', run: () => setDiagramJump('replace'), checked: diagramJump === 'replace' },
        'separator',
        ...recentDiagrams.flatMap((id): MenuEntry[] => {
          const diagram = diagramById.get(id)
          return diagram ? [{ label: t('最近打开 · {name}', { name: diagram.name }),
            run: () => activateTreeDiagram(id, 'new') }] : []
        }),
      ],
    },
    {
      label: '帮助',
      entries: [
        {
          label: '快捷键',
          run: () => say('Ctrl/⌘+K 全局搜索 · Ctrl/⌘+Z 撤销 · Ctrl+Y 重做 · Ctrl/⌘ 或 Shift+点选图形与连线 · 空白处拖拽框选 · Ctrl/⌘+C/V/D 复制/粘贴/副本 · Ctrl/⌘+A 全选 · Del 删除 · F2 重命名 · 方向键微调（Shift ×10） · Esc 取消多选/退出连线 · 拖动图框边缘、中键拖动或双指滚动平移 · 捏合或 Ctrl/⌘+滚轮缩放'),
        },
        {
          label: '关于 Scofen Modeler Studio',
          run: () => say('Scofen Modeler Studio · SysML 1.6 / UML 2.5.1 轻量建模器 · 每个项目独立命令通道与撤销栈'),
        },
      ],
    },
  ]

  const visibleMenus: MenuDef[] = noAccessibleProjects
    ? [{ label: '文件', entries: projectEntries }, ...menus.filter(item => item.label === '帮助')]
    : menus
  const canChangeDiagram = canEditCanvas && !busy && !legendKey
  const selectedCanvasNodeCount = activeInstanceId ? 1
    : [...selectionSet].filter(id => basePositionById.has(id) || seqMessageIds.has('virtual:' + id)).length
  const hasDiagramSelection = selectedCanvasNodeCount > 0 || selectedLines.length > 0
  const diagramHistoryTools = <>
    <button type="button" className="tbi" aria-label={t('撤销')} title={t('撤销 · Ctrl/⌘ + Z')}
      disabled={!canUndo} onClick={() => void handleUndo()}>↶</button>
    <button type="button" className="tbi" aria-label={t('重做')} title={t('重做 · Ctrl + Y')}
      disabled={!canRedo} onClick={() => void handleRedo()}>↷</button>
  </>

  return (
    <div className={`app${presentation ? ' presenting' : ''}`} data-model-revision={model.revision}>
      {adminOpen && (
        <AdminPanel
          onClose={() => setAdminOpen(false)}
          onMessage={(key, vars) => say(key, vars)}
        />
      )}
      {connectionError && (
        <div className="connection-banner" role="alert">
          <span className="cb-dot" aria-hidden="true" />
          <span className="cb-text">{t('连接服务端失败：{error}', { error: connectionError })}</span>
          <span className="cb-retry">{t('自动重试第 {count} 次', { count: retryCount + 1 })}</span>
          <button type="button" onClick={() => void bootstrap()}>{t('立即重试')}</button>
        </div>
      )}
      <header className="topbar">
        <nav className="menubar" ref={menubarRef}>
          <span className="mb-brand">
            <span className="mark" aria-hidden="true" />
            <strong>Scofen Modeler Studio</strong>
          </span>
          {visibleMenus.map((menu) => (
            <div className="mb-item" key={menu.label}>
              <button
                type="button"
                className={`mb-btn ${menubarOpen === menu.label ? 'open' : ''}`}
                onClick={() => setMenubarOpen((previous) => (previous === menu.label ? null : menu.label))}
                onPointerEnter={() => { if (menubarOpen) { setMenubarOpen(menu.label) } }}
              >
                {t(menu.label)}
              </button>
              {menubarOpen === menu.label && (
                <div className="mb-drop" role="menu" ref={menubarPopupRef}>
                  {menu.entries.map((entry, index) => (
                    entry === 'separator'
                      ? <div className="mb-sep" key={`sep-${index}`} role="separator" />
                      : (
                        <button
                          type="button"
                          role="menuitem"
                          key={`${entry.label}-${index}`}
                          className={`mb-entry${entry.checked ? ' checked' : ''}${entry.danger ? ' danger' : ''}`}
                          disabled={entry.disabled}
                          title={entry.hint ? t(entry.hint) : undefined}
                          onClick={() => {
                            setMenubarOpen(null)
                            entry.run?.()
                          }}
                        >
                          <span className="mb-check">{entry.checked ? '✓' : ''}</span>
                          <span className="mb-entry-label">{t(entry.label)}</span>
                          {entry.hint && <span className="mb-hint">{t(entry.hint)}</span>}
                        </button>
                      )
                  ))}
                </div>
              )}
            </div>
          ))}
          <span className="mb-fill" />
          <button type="button" className="project-menu-button" hidden={noAccessibleProjects} disabled={!activeGrant?.canView}
            onClick={() => { setProjectPanel({ section: 'review' }); void refreshProjectOverview() }}>项目工作区</button>
          <LocaleSwitch compact />
          <ThemeSwitch />
          <div className="user-chip">
            <span className="user-avatar" aria-hidden="true">{session.user.username.slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{session.user.displayName}</span>
            {activeGrant?.canEdit === false && <span className="role-badge" title={t('当前角色只能查看，不能编辑模型')}>{t('只读')}</span>}
            {canManageUsers && (
              <button type="button" onClick={() => setAdminOpen((open) => !open)} title={t('用户与角色')}>
                {t('用户')}
              </button>
            )}
            <button type="button" onClick={onLogout} title={t('退出登录')}>{t('登出')}</button>
          </div>
        </nav>

        {!noAccessibleProjects && <div className="toolbar">
          <div className="tb-icons" role="toolbar" aria-label={pick('项目操作', 'Project tools')}>
            <button type="button" className="tbi wide" onClick={() => { setProjectPickerOpen(false); setSpaceDrawerOpen(true) }}>
              <TypeIcon code="PACKAGE" size={15} />{pick('打开项目', 'Open project')}
            </button>
            <button type="button" className="tbi wide" title={t('新建图…')} disabled={!canEdit} onClick={() => openDiagramDialog(null)}>
              <span aria-hidden="true">▧</span>{t('新建图')}
            </button>
            <button type="button" className="tbi wide" title={t('新建元素…')} disabled={!canEdit} onClick={() => openCreate(null)}>
              <span aria-hidden="true">＋</span>{pick('新建元素', 'New element')}
            </button>
            <button type="button" className="tbi wide" data-open-samples="toolbar"
              title={pick('示例项目', 'Example projects')} onClick={openSamples}>
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M10 5Q6 2 1.5 4v12q4.5-2 8.5 1 4-3 8.5-1V4Q14 2 10 5v12" />
              </svg>
              {pick('示例项目', 'Example projects')}
            </button>
          </div>

        {/* 空间 / 项目选择器：替代原来的常驻最左列与顶部九图切换条 */}
        <div className="project-picker" onPointerDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={`project-switch ${projectPickerOpen ? 'open' : ''}`}
            onClick={() => setProjectPickerOpen((open) => !open)}
            title={t('切换空间与项目')}
          >
            <span className="pp-space">{currentSpaceLabel}</span>
            <span className="crumb-sep">/</span>
            <TypeIcon code="PACKAGE" size={14} />
            <strong>{workspace?.currentProjectName ?? projectRoot?.name ?? t('未命名项目')}</strong>
            <span className="crumb-tag">{t('当前项目')}</span>
            <span className="pp-caret">▾</span>
          </button>
          {projectPickerOpen && (
            <div className="project-popover">
              <div className="pp-head">
                <span>{t('工作空间与项目')}</span>
                <button type="button" data-open-samples="picker" onClick={openSamples}>{pick('示例项目', 'Examples')}</button>
                <button
                  type="button"
                  onClick={() => { setSpaceDrawerOpen(true); setProjectPickerOpen(false) }}
                >{t('完整面板')}</button>
              </div>
              <div className="pp-scroll">
                {(workspace?.spaces ?? []).map((space) => (
                  <div className="pp-space-group" key={space.code}>
                    <div className="pp-space-title">
                      <span className={`space-glyph ${space.kind}`} aria-hidden="true">
                        {space.kind === 'personal' ? '◉' : '◎'}
                      </span>
                      <strong>{space.label}</strong>
                      <span className="space-count">{space.projectCount}</span>
                      <button
                        type="button"
                        title={t('在{space}新建项目', { space: space.label })}
                        disabled={!canCreateProject}
                        onClick={() => openNewProject(space.code)}
                      >＋</button>
                    </div>
                    {space.projects.map((project) => (
                      <div className="pp-project-row" key={project.id}>
                        <button
                          type="button"
                          className={`pp-project ${project.id === activeProjectId ? 'active' : ''}`}
                          onClick={() => openProject(project)}
                          title={`${project.name} · ${project.description || project.status}`}
                        >
                          <TypeIcon code="PACKAGE" size={15} />
                          <span className="pp-project-body">
                            <span className="pp-project-name">{project.name}</span>
                            <span className="pp-project-meta">
                              {project.opened
                                ? t('{diagrams} 图 · {elements} 元素 · rev {revision}', { diagrams: project.diagramCount, elements: project.elementCount, revision: project.revision })
                                : t('尚未打开 · 点击打开')}
                            </span>
                          </span>
                          {project.id === activeProjectId
                            ? <span className="pp-current">{t('已打开')}</span>
                            : <span className="pp-open">{t('打开')}</span>}
                        </button>
                        {project.deletable && (
                          <button
                            type="button"
                            className="pp-project-del"
                            data-project-delete={project.id}
                            title={t('删除项目「{name}」', { name: project.name })}
                            aria-label={t('删除项目「{name}」', { name: project.name })}
                            onClick={(event) => {
                              event.stopPropagation()
                              setDeleteProjectTarget(project)
                            }}
                          >×</button>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
                {!workspace && <p className="hint">{t('正在加载空间目录…')}</p>}
              </div>
              <div className="pp-foot">
                <span>{t('点击项目即可打开 · 新建后自动打开')}</span>
                <button
                  type="button"
                  onClick={() => { setSpaceDrawerOpen(true); setProjectPickerOpen(false) }}
                >{t('空间详情')}</button>
              </div>
            </div>
          )}
        </div>

        <div className="top-actions">
          <span className="pill">SysML 1.6 · UML 2.5.1</span>
          <span className="pill rev">{t('rev {revision}', { revision: health?.revision ?? model.revision })}</span>
        </div>
        </div>}
      </header>

      <div
        className={`workspace ${noAccessibleProjects ? 'empty-workspace ' : ''}${toolboxCollapsed ? 'toolbox-collapsed' : ''}${presentation ? ' presenting' : ''}`}
        style={{
          '--dock-left': `${Math.round(dockWidths.left)}px`,
          '--dock-tool': `${Math.round(dockWidths.tool)}px`,
        } as CSSProperties}
      >
        {/* 列宽拖拽手柄：贴在两列分隔线上（窄屏媒体查询会隐藏）。 */}
        <div
          className={`dock-resizer left${dockDrag?.kind === 'left' ? ' dragging' : ''}`}
          style={{ left: `${Math.round(dockWidths.left)}px` }}
          role="separator"
          aria-orientation="vertical"
          aria-label={t('拖动调整模型树宽度')}
          data-dock-resizer="left"
          onPointerDown={event => startDockResize(event, 'left')}
        />
        {!toolboxCollapsed && (
          <div
            className={`dock-resizer tool${dockDrag?.kind === 'tool' ? ' dragging' : ''}`}
            style={{ left: `${Math.round(dockWidths.left + 1 + dockWidths.tool)}px` }}
            role="separator"
            aria-orientation="vertical"
            aria-label={t('拖动调整工具箱宽度')}
            data-dock-resizer="tool"
            onPointerDown={event => startDockResize(event, 'tool')}
          />
        )}
        {/* 完整空间面板按需从左侧展开；平时只保留顶栏的项目选择器，不占画布宽度 */}
        {spaceDrawerOpen && (
          <>
            <div className="drawer-scrim" onPointerDown={() => setSpaceDrawerOpen(false)} />
            <aside className="space-drawer" aria-label={t('空间与项目导航')}>
          <div className="space-head">
            <span className="space-title">{t('工作空间')}</span>
            <button
              type="button"
              className="drawer-close"
              title={t('收起空间面板')}
              onClick={() => setSpaceDrawerOpen(false)}
            >×</button>
            <button
              type="button"
              className="space-add"
              title={t('新建项目')}
              disabled={!canCreateProject}
              onClick={() => openNewProject('personal')}
            >＋</button>
          </div>
          <button type="button" className="space-samples" data-open-samples="drawer" onClick={openSamples}>
            <DiagramIcon code="bdd" size={16} />{pick('示例项目', 'Example projects')}<span aria-hidden="true">›</span>
          </button>
          <div className="space-scroll">
            {(workspace?.spaces ?? []).map((space) => (
              <div className="space-group" key={space.code}>
                <button
                  type="button"
                  className={`space-group-head ${openSpaces.has(space.code) ? 'open' : ''}`}
                  onClick={() => toggleSpace(space.code)}
                >
                  <span className={`space-glyph ${space.kind}`} aria-hidden="true">
                    {space.kind === 'personal' ? '◉' : '◎'}
                  </span>
                  <span className="space-group-label">{space.label}</span>
                  <span className="space-count">{space.projectCount}</span>
                  <span className="space-caret">{openSpaces.has(space.code) ? '⌄' : '›'}</span>
                </button>
                {openSpaces.has(space.code) && (
                  <div className="space-projects">
                    <div className="space-owner">
                      {space.owner} · {t('{count} 成员', { count: space.memberCount })}
                      <button
                        type="button"
                        className="space-owner-add"
                        title={t('在{space}新建项目', { space: space.label })}
                        disabled={!canCreateProject}
                        onClick={() => openNewProject(space.code)}
                      >＋</button>
                    </div>
                    {space.projects.map((project) => (
                      <div className="space-project-row" key={project.id}>
                        <button
                          type="button"
                          className={`space-project ${project.id === activeProjectId ? 'selected' : ''} ${project.current ? 'current' : ''}`}
                          onClick={() => openProject(project)}
                          title={`${project.name} · ${project.description || project.status}`}
                        >
                          <TypeIcon code={project.current ? 'MODEL' : 'PACKAGE'} size={15} />
                          <span className="space-project-body">
                            <span className="space-project-name">{project.name}</span>
                            <span className="space-project-meta">
                              {project.opened
                                ? t('{diagrams} 图 · {elements} 元素 · rev {revision}', { diagrams: project.diagramCount, elements: project.elementCount, revision: project.revision })
                                : t('尚未打开 · {owner}', { owner: project.owner })}
                            </span>
                          </span>
                          {project.current && <span className="space-current-dot" title={t('当前编辑项目')} />}
                        </button>
                        {project.deletable && (
                          <button
                            type="button"
                            className="space-project-del"
                            data-project-delete={project.id}
                            title={t('删除项目「{name}」', { name: project.name })}
                            aria-label={t('删除项目「{name}」', { name: project.name })}
                            onClick={(event) => {
                              event.stopPropagation()
                              setDeleteProjectTarget(project)
                            }}
                          >×</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {!workspace && <p className="hint">{t('正在加载空间目录…')}</p>}

            {/* 项目详情与目录说明跟随列表一起滚动，不占用项目列表的可视高度 */}
            {selectedProject && (
              <div className="space-detail">
                <div className="space-detail-head">
                  <TypeIcon code={selectedProject.current ? 'MODEL' : 'PACKAGE'} size={16} />
                  <strong>{selectedProject.name}</strong>
                </div>
                <p className="space-detail-desc">{selectedProject.description || t('暂无描述')}</p>
                <div className="kv"><span>{t('所属空间')}</span><code>{workspace?.spaces.find((s) => s.code === selectedProject.spaceCode)?.label ?? '—'}</code></div>
                <div className="kv"><span>{t('负责人')}</span><code>{selectedProject.owner}</code></div>
                <div className="kv"><span>{t('状态')}</span><code>{selectedProject.status}</code></div>
                {selectedProject.current ? (
                  <>
                    <div className="kv"><span>{t('图 / 元素')}</span><code>{selectedProject.diagramCount} / {selectedProject.elementCount}</code></div>
                    <div className="kv"><span>{t('关系 / 修订')}</span><code>{selectedProject.relationshipCount} / rev {selectedProject.revision}</code></div>
                  </>
                ) : (
                  <p className="space-detail-note">{t('点击项目即可打开并编辑；M0 内存态模型在服务重启后回到初始基线。')}</p>
                )}
              </div>
            )}
            <div className="space-foot">{workspace?.note ?? t('空间目录加载中…')}</div>
          </div>
        </aside>
          </>
        )}

        <div className="left-dock" ref={leftDockRef}>
        <aside className="tree">
          <div className="tree-head" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'project'}
              className={`tree-head-tab ${leftTab === 'project' ? 'active' : ''}`}
              onClick={() => setLeftTab('project')}
            >{t('项目')}</button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'charts'}
              className={`tree-head-tab ${leftTab === 'charts' ? 'active' : ''}`}
              onClick={() => setLeftTab('charts')}
            >{t('图表')}</button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'tables'}
              className={`tree-head-tab ${leftTab === 'tables' ? 'active' : ''}`}
              onClick={() => setLeftTab('tables')}
            >{t('表格')}</button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'library'}
              className={`tree-head-tab ${leftTab === 'library' ? 'active' : ''}`}
              onClick={() => setLeftTab('library')}
            >{t('模型库')}</button>
            {leftTab !== 'charts' && <span className="tree-head-count" title={t('项目元素数（不含隔离的扩展包）')}>{projectElements.length}</span>}
            <button
              type="button"
              className="tree-head-search"
              title={t('全局搜索（Ctrl/⌘+K）')}
              aria-label={t('全局搜索')}
              onClick={openSearch}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="6.8" cy="6.8" r="4.2" /><path d="M10 10l3.6 3.6" />
              </svg>
            </button>
          </div>
          {leftTab === 'project' ? (
            <div className="browser-filter">
              <input
                value={treeFilter}
                onChange={(event) => setTreeFilter(event.target.value)}
                placeholder={t('按名称筛选元素 / 图…')}
                aria-label={t('筛选模型树')}
              />
              {treeFilter && (
                <button type="button" className="clear-filter" onClick={() => setTreeFilter('')} title={t('清除筛选')}>×</button>
              )}
              {/* 扩展包显示 / 隐藏：与项目隔离的系统内容，切换是否内嵌到项目树 */}
              <button
                type="button"
                className={`ext-toggle${showExtensions ? ' active' : ''}`}
                aria-pressed={showExtensions}
                aria-label={showExtensions ? t('隐藏扩展包') : t('显示扩展包')}
                title={t('{action} · UML / SysML 扩展包与项目隔离，由系统内嵌提供', {
                  action: showExtensions ? t('隐藏扩展包') : t('显示扩展包'),
                })}
                data-tree-kind="ext-toggle"
                onClick={() => setShowExtensions((previous) => !previous)}
              >
                <TypeIcon code="PROFILE" size={15} />
                <span className="ext-toggle-mark" aria-hidden="true">{showExtensions ? '◉' : '○'}</span>
              </button>
            </div>
          ) : leftTab === 'tables' ? (
            <div className="panel-title">{t('表格与矩阵 · 双击打开视图')}</div>
          ) : leftTab === 'library' && (
            <div className="panel-title">
              {t('通用扩展包 · 元类 / 构造型 / 关系')}
            </div>
          )}
          {leftTab === 'project' && <CollectionsNav key={activeProjectId} project={activeProjectId} revision={model.revision} catalog={queryCatalog} elements={projectElements} onSelect={id => selectOnTree({ kind: 'element', id })} />}
          <div
            className={`browser${treeVirtual ? ' virtualized' : ''}${leftTab === 'charts' ? ' diagram-browser' : ''}`}
            ref={browserRef}
            onScroll={handleTreeScroll}
            onContextMenu={(event) => openMenu(event, { kind: 'root', id: null })}
          >
            {leftTab === 'charts' ? (
              <DiagramBrowser key={JSON.stringify([session.user.username, activeProjectId])}
                account={session.user.username} project={activeProjectId}
                diagrams={model.diagrams} elements={elementById} activeId={activeDiagramId}
                label={diagramLabel} open={activateTreeDiagram}
                menu={(event, id) => openMenu(event, { kind: 'diagram', id })} />
            ) : leftTab === 'tables' ? (
              <>
                {TABLE_VIEWS.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`chart-row chart-item ${activeViewId === item.id ? 'active' : ''}`}
                    data-table-view-id={item.id}
                    title={item.labelEn}
                    onClick={() => openTableView(item.id)}
                  >
                    <img src={svgUrl(item.icon)} width={15} height={15} alt="" aria-hidden="true" />
                    <span className="chart-row-name">{t(item.label)}</span>
                  </button>
                ))}
                <p className="browser-note">
                  {t('需求表、通用表与通用矩阵直接读取当前模型；属性与关系的修改仍走模型命令，可撤销。')}
                </p>
              </>
            ) : leftTab === 'library' ? (
              <>
                {libraryPackages.map(({ pkg, metaclasses, stereotypes, relationships }) => (
                  <section className="chart-group" key={pkg.id}>
                    <button
                      type="button"
                      className={`chart-row ${pkg.id === selectedId ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedId(pkg.id)
                        setSelectedDiagramId(null)
                        setSelectedRelationId(null)
                      }}
                    >
                      <TypeIcon code="PACKAGE" size={14} />
                      <span className="chart-row-name">{pkg.name}</span>
                      <span className="chart-row-count">{metaclasses} / {stereotypes} / {relationships}</span>
                    </button>
                    <p className="chart-group-note">
                      {t('元类 {metaclasses} · 构造型 {stereotypes} · 关系 {relationships}',
                        { metaclasses, stereotypes, relationships })}
                    </p>
                  </section>
                ))}
                {libraryPackages.length === 0 && <p className="hint">{t('扩展包清单加载中…')}</p>}
                <p className="browser-note">
                  {t('扩展包随项目提供、整体不可删；包内元类、构造型与关系可增删。')}
                </p>
              </>
            ) : (
              <>
            <TreeDataContext.Provider value={treeData}>
              <TreeActionsContext.Provider value={treeActions}>
                {treeVirtual && <div className="tree-spacer" style={{ height: treeWindow.start * TREE_ROW_H }} aria-hidden="true" />}
                {treeWindow.rows.map((row) => (
                  <TreeRow key={`${row.kind}:${row.id}:${row.ownerId ?? ''}`} {...row} />
                ))}
                {treeVirtual && <div className="tree-spacer" style={{ height: (visibleRows.length - treeWindow.end) * TREE_ROW_H }} aria-hidden="true" />}
              </TreeActionsContext.Provider>
            </TreeDataContext.Provider>
            {rootNodes.length === 0 && <p className="hint">{t('暂无元素，右键空白处新建元素')}</p>}
            {treeFilterHits && treeFilterHits.size === 0 && (
              <p className="hint">{t('没有匹配「{keyword}」的元素或图', { keyword: treeFilter })}</p>
            )}
            <div className="browser-foot">
              <span>{t('{elements} 元素 · {diagrams} 图', { elements: projectElements.length, diagrams: model.diagrams.length })}</span>
              <span>{t('{count} 关系', { count: model.relationships.length })}</span>
            </div>
              </>
            )}
          </div>

        </aside>

        <aside
          className="props-dock"
          aria-label={t('属性窗口（常驻左下角）')}
          onContextMenu={(event) => {
            // 属性栏正文也接受关系右键：顶部对象头已有菜单，但用户常常直接右键正文，
            // 这里按当前展示的关系补一个同款菜单；输入框 / 按钮保留原生右键。
            if (!selectedRelation) {
              return
            }
            const target = event.target as HTMLElement
            if (target.closest('input, textarea, select, button, a, .props-object')) {
              return
            }
            event.preventDefault()
            event.stopPropagation()
            openMenu(event, { kind: 'relation', id: selectedRelation.id })
          }}
          style={propsHeight == null
            ? undefined
            : { height: `${Math.round(propsHeight)}px`, maxHeight: 'none' }}
        >
          {/* 上下分隔把手：拖拽调整属性窗口高度，双击恢复默认 */}
          <div
            className={`props-grip${dockDrag?.kind === 'props' ? ' dragging' : ''}`}
            role="separator"
            aria-orientation="horizontal"
            aria-label={t('拖动调整属性窗口高度')}
            title={t('上下拖动调整属性窗口高度，双击恢复默认')}
            data-dock-resizer="props"
            onPointerDown={event => startDockResize(event, 'props')}
            onDoubleClick={() => setPropsHeight(null)}
          />
          <div className="props-head">
            {([
              ['attrs', '属性'],
              ['tags', '标签'],
              ['relations', '关系'],
              ['whereused', '引用面板'],
              ['notation', '记法'],
            ] as const).map(([code, label]) => (
              <button
                key={code}
                type="button"
                role="tab"
                aria-selected={propsTab === code}
                className={`props-tab ${propsTab === code ? 'active' : ''}`}
                onClick={() => setPropsTab(code)}
              >{t(label)}</button>
            ))}
          </div>
          <div
            className="props-object"
            title={t('右键可在模型树中高亮当前对象')}
            onContextMenu={(event) => {
              // 属性框顶部对象头与模型树 / 画布同源：按当前展示的对象派发对应右键菜单，
              // 让「图上选一个图形 → 属性框右键 → 树中持久高亮」这条链路可用。
              if (selectedDiagram) {
                openMenu(event, { kind: 'diagram', id: selectedDiagram.id })
              } else if (selectedRelation) {
                openMenu(event, { kind: 'relation', id: selectedRelation.id })
              } else if (selected) {
                openMenu(event, { kind: 'element', id: selected.id })
              }
            }}
          >
            {selectedDiagram ? (
              <DiagramIcon code={selectedDiagram.kind} size={20} />
            ) : selectedRelation ? (
              <RelationIcon code={selectedRelation.type} size={20} />
            ) : selected ? (
              <TypeIcon code={codeOf(selected.type)} size={20} />
            ) : (
              <span className="props-placeholder" aria-hidden="true">—</span>
            )}
            <span className="props-object-name">
              {selectedDiagram?.name
                ?? selected?.name
                ?? (selectedRelation
                  ? (selectedRelation.name?.trim() || `«${selectedRelation.type}» ${relationLabel(selectedRelation.type)}`)
                  : t('未选择对象'))}
            </span>
            <span className="props-object-kind">
              {selectedDiagram
                ? diagramLabel(selectedDiagram.customTypeId ?? selectedDiagram.kind)
                : selectedRelation
                  ? t('关系 · {relation}', { relation: relationLabel(selectedRelation.type) })
                  : selected
                    ? typeLabel(selected.type)
                    : ''}
            </span>
          </div>
          {propsTab === 'attrs' && selectionSet.size > 1 && !relationSelectionSet.size && <form className="project-fields"
            onSubmit={event => { event.preventDefault(); void runCommand('SET_COMMON_PROPERTY', {
              ids: [...selectionSet], key: 'documentation', value: commonDocumentation,
            }) }}>
            <label>{pick('共有文档', 'Common documentation')}
              <textarea value={commonDocumentation} onChange={event => setCommonDocumentation(event.target.value)} />
            </label>
            <button type="submit" disabled={!canEdit || busy || selectionSet.size > 100}>{pick('应用到选中元素', 'Apply to selected elements')}</button>
          </form>}
          {propsTab === 'attrs' ? (
            selectedDiagram ? (
              <>
                <div className="kv"><span>{t('类型')}</span><code>{t('图 · {label}', { label: diagramLabel(selectedDiagram.customTypeId ?? selectedDiagram.kind) })}</code></div>
                <label className="field">
                  <span>{t('图名称')}</span>
                  <input
                    defaultValue={selectedDiagram.name}
                    key={selectedDiagram.id}
                    onBlur={(event) => handleRenameDiagram(selectedDiagram.id, event.target.value)}
                  />
                </label>
                <div className="kv">
                  <span>{t('所有者')}</span>
                  {selectedDiagramOwnerId
                    ? renderModelReference({ kind: 'element', id: selectedDiagramOwnerId }, 'diagram-owner')
                    : <code>{t('项目根')}</code>}
                </div>
                <div className="kv"><span>{t('元素数')}</span><code>{t('{count} 个', { count: selectedDiagram.elementIds.length })}</code></div>
                <div className="kv"><span>ID</span><code>{selectedDiagram.id}</code></div>
              </>
            ) : (selected || selectedRelation) ? (
              <>
                <div className="prop-toolbar">
                  <button
                    type="button"
                    className={`prop-tool${propSearchOpen || propQuery ? ' on' : ''}`}
                    title={t('按属性 key 搜索')}
                    aria-label={t('按属性 key 搜索')}
                    onClick={() => setPropSearchOpen((previous) => !previous || !!propQuery)}
                  >
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <circle cx="6.8" cy="6.8" r="4.2" /><path d="M10 10l3.6 3.6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`prop-tool prop-sort-tool${propSort !== 'CATALOG' ? ' on' : ''}`}
                    title={propSort === 'CATALOG'
                      ? t('按属性 key 排序（当前：规范顺序）')
                      : propSort === 'KEY_ASC'
                        ? t('按属性 key 升序（点击切换降序）')
                        : t('按属性 key 降序（点击恢复规范顺序）')}
                    onClick={() => setPropSort((previous) =>
                      previous === 'CATALOG' ? 'KEY_ASC' : previous === 'KEY_ASC' ? 'KEY_DESC' : 'CATALOG')}
                  >{propSort === 'CATALOG' ? '⇅' : propSort === 'KEY_ASC' ? 'A↓Z' : 'Z↓A'}</button>
                  <button
                    type="button"
                    className="prop-tool"
                    title={t('展开 / 收起全部属性分组')}
                    aria-label={t('展开 / 收起全部属性分组')}
                    onClick={() => setCollapsedPropGroups((previous) =>
                      previous.size >= propGroups.length && propGroups.length > 0
                        ? new Set<string>()
                        : new Set(propGroups.map((group) => group.code)))}
                  >▤</button>
                  <span className="prop-tool-spacer" />
                  <select
                    className="prop-view-select"
                    value={propView}
                    title={t('属性档位')}
                    aria-label={t('属性档位')}
                    onChange={(event) => setPropView(event.target.value as PropertyView)}
                  >
                    {(propCatalog?.levels ?? [
                      { code: 'STANDARD' as PropertyView, label: t('标准'), labelEn: 'Standard' },
                      { code: 'EXPERT' as PropertyView, label: t('专家'), labelEn: 'Expert' },
                      { code: 'ALL' as PropertyView, label: t('全部'), labelEn: 'All' },
                    ]).map((level) => (
                      <option key={level.code} value={level.code}>
                        {pick(level.label, level.labelEn)} · {propViewCount(level.code)}
                      </option>
                    ))}
                  </select>
                </div>
                {propSearchOpen && (
                  <div className="prop-search-row">
                    <input
                      autoFocus
                      value={propQuery}
                      spellCheck={false}
                      placeholder={t('搜索属性 key，如 name / visibility')}
                      onChange={(event) => setPropQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          setPropQuery('')
                          setPropSearchOpen(false)
                        }
                      }}
                    />
                    <span className="prop-search-count">
                      {t('{matched} / {total} 项', {
                        matched: propVisibleCount, total: propViewCount(propView),
                      })}
                    </span>
                    <button
                      type="button"
                      className="prop-search-close"
                      title={t('关闭搜索')}
                      aria-label={t('关闭搜索')}
                      onClick={() => { setPropQuery(''); setPropSearchOpen(false) }}
                    >×</button>
                  </div>
                )}
                {selectedRelation && (
                  <div className="rel-endpoints">
                    <button
                      type="button"
                      className="rel-endpoint"
                      title={t('选中源元素')}
                      onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: selectedRelation.sourceId })}
                      onClick={() => {
                        setSelectedId(selectedRelation.sourceId)
                        setSelectedRelationId(null)
                        setSelectedDiagramId(null)
                      }}
                    >
                      <span className="rel-endpoint-tag">{t('源')}</span>
                      {model.elements.find((element) => element.id === selectedRelation.sourceId)?.name
                        ?? selectedRelation.sourceId}
                    </button>
                    <span className="rel-arrow" aria-hidden="true">→</span>
                    <button
                      type="button"
                      className="rel-endpoint"
                      title={t('选中目标元素')}
                      onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: selectedRelation.targetId })}
                      onClick={() => {
                        setSelectedId(selectedRelation.targetId)
                        setSelectedRelationId(null)
                        setSelectedDiagramId(null)
                      }}
                    >
                      <span className="rel-endpoint-tag">{t('目标')}</span>
                      {model.elements.find((element) => element.id === selectedRelation.targetId)?.name
                        ?? selectedRelation.targetId}
                    </button>
                  </div>
                )}
                <div className="prop-list">
                  {propGroups.length === 0 && (
                    <p className="hint">{propQuery.trim()
                      ? t('没有匹配的属性 key')
                      : t('该类型暂无属性定义（属性目录加载中或服务端未登记）')}</p>
                  )}
                  {propGroups.map((group) => {
                    const collapsed = collapsedPropGroups.has(group.code)
                    return (
                      <section className={`prop-group${collapsed ? ' collapsed' : ''}`} key={group.code}>
                        <button
                          type="button"
                          className="prop-group-head"
                          onClick={() => setCollapsedPropGroups((previous) => {
                            const next = new Set(previous)
                            if (next.has(group.code)) {
                              next.delete(group.code)
                            } else {
                              next.add(group.code)
                            }
                            return next
                          })}
                        >
                          <span className="prop-group-twisty">{collapsed ? '▸' : '▾'}</span>
                          <span className="prop-group-label">{group.label}</span>
                          <span className="prop-group-count">{group.specs.length}</span>
                        </button>
                        {!collapsed && group.specs.map((spec) => renderPropertyRow(spec))}
                      </section>
                    )
                  })}
                </div>
                {selectedRelation && (
                  <div className="prop-actions">
                    <button
                      type="button"
                      className="danger"
                      disabled={busy}
                      title={t('删除该关系（可通过撤销恢复）')}
                      onClick={() => {
                        const id = selectedRelation.id
                        setSelectedRelationId(null)
                        void runCommand('DELETE_RELATIONSHIP', { id })
                      }}
                    >{t('删除关系')}</button>
                  </div>
                )}
              </>
            ) : (
              <p className="hint">{t('在左侧模型树或画布中选择一个元素、关系或图')}</p>
            )
          ) : propsTab === 'tags' ? (
            <div className="tags-panel">
              {(selected || selectedRelation) ? (
                <>
                  <div className="kv">
                    <span>{t('构造型')}</span>
                    <div className="prop-value-cards">
                      {(selectedRelation ?? selected)!.stereotypes.length > 0
                        ? (selectedRelation ?? selected)!.stereotypes.map((name, index) => renderStereotypeChip(name, index))
                        : <code>—</code>}
                    </div>
                  </div>
                  <div className="kv">
                    <span>{t('语义族')}</span>
                    <code>
                      {selectedRelation
                        ? t(RELATION_FAMILY_LABELS[relationInfo.get(selectedRelation.type)?.family ?? ''] ?? '—')
                        : pick(FAMILIES.find((f) => f.key === familyOfType(codeOf(selected!.type)))?.label, FAMILIES.find((f) => f.key === familyOfType(codeOf(selected!.type)))?.labelEn) ?? '—'}
                    </code>
                  </div>
                  {selectedRelation && (
                    <div className="kv">
                      <span>{t('关系')}</span>
                      <code>{t('{relation}（«{code}»）', { relation: relationLabel(selectedRelation.type), code: selectedRelation.type })}</code>
                    </div>
                  )}
                  <div className="kv"><span>{t('文档')}</span><code>{(selectedRelation ?? selected)!.documentation || '—'}</code></div>
                  <div className="kv"><span>XMI ID</span><code>{selected?.xmiId || '—'}</code></div>
                  <TypedTagsEditor
                    targetId={(selectedRelation ?? selected)!.id}
                    stereotypes={(selectedRelation ?? selected)!.stereotypes ?? []}
                    elements={model.elements}
                    taggedValues={(selectedRelation ?? selected)!.taggedValues ?? {}}
                    canEdit={canEdit}
                    readLatest={readLatestTagged}
                    onCommit={commitTaggedValues}
                    onNotice={say}
                  />
                  <TaggedValuesEditor
                    targetId={(selectedRelation ?? selected)!.id}
                    taggedValues={(selectedRelation ?? selected)!.taggedValues ?? {}}
                    canEdit={canEdit}
                    readLatest={readLatestTagged}
                    onCommit={commitTaggedValues}
                    onNotice={say}
                  />
                </>
              ) : (
                <p className="hint">{t('选择一个模型元素或关系以查看其构造型、文档与标签值')}</p>
              )}
            </div>
          ) : propsTab === 'relations' ? (
            <div className="rel-tab">
              {selected ? (
                selectionRelations.outgoing.length + selectionRelations.incoming.length === 0
                  ? <p className="hint">{t('该元素尚未参与任何关系')}</p>
                  : (
                    <>
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('出边 {count}', { count: selectionRelations.outgoing.length })}</div>
                        {selectionRelations.outgoing.map((relation) => renderRelationLink(relation, 'out'))}
                      </div>
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('入边 {count}', { count: selectionRelations.incoming.length })}</div>
                        {selectionRelations.incoming.map((relation) => renderRelationLink(relation, 'in'))}
                      </div>
                    </>
                  )
              ) : selectedRelation ? (
                <>
                  <div className="kv"><span>{t('类型')}</span><code>{relationLabel(selectedRelation.type)}（«{selectedRelation.type}»）</code></div>
                  {renderRelationLink(selectedRelation, 'out')}
                  {renderRelationLink(selectedRelation, 'in')}
                  <p className="hint">{t('关系也是模型对象：选中连线后可在「属性」页签按关系元类编辑属性。')}</p>
                </>
              ) : (
                <p className="hint">{t('选择一个元素或关系以查看它的连线')}</p>
              )}
            </div>
          ) : propsTab === 'whereused' ? (
            <div className="rel-tab whereused-tab">
              {selected && whereUsed ? (
                whereUsed.total === 0 ? (
                  <p className="hint">{t('该元素尚未被任何图、关系或属性引用')}</p>
                ) : (
                  <>
                    {whereUsed.owner && (
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('所有者')}</div>
                        <button type="button" className="rel-link-row" onClick={() => locateInTree(whereUsed.owner!.id)}
                          onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: whereUsed.owner!.id })}>
                          <TypeIcon code={codeOf(whereUsed.owner.type)} size={14} />
                          <span className="rel-link-other">{whereUsed.owner.name}</span>
                        </button>
                      </div>
                    )}
                    {whereUsed.diagrams.length > 0 && (
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('所在图 {count}', { count: whereUsed.diagrams.length })}</div>
                        {whereUsed.diagrams.map((diagram) => (
                          <button
                            type="button"
                            key={diagram.id}
                            className="rel-link-row"
                            title={t('在「{diagram}」中定位', { diagram: diagram.name })}
                            onClick={() => focusElementInDiagram(selected.id, diagram.id)}
                            onContextMenu={(event) => openReferenceMenu(event, { kind: 'diagram', id: diagram.id })}
                          >
                            <DiagramIcon code={diagram.kind} size={14} />
                            <span className="rel-link-other">{diagram.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {whereUsed.incoming.length > 0 && (
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('被引用 {count}', { count: whereUsed.incoming.length })}</div>
                        {whereUsed.incoming.map((relation) => renderRelationLink(relation, 'in'))}
                      </div>
                    )}
                    {whereUsed.referrers.length > 0 && (
                      <div className="rel-tab-group">
                        <div className="rel-tab-head">{t('属性引用 {count}', { count: whereUsed.referrers.length })}</div>
                        {whereUsed.referrers.map((referrer) => (
                          <button
                            type="button"
                            key={`${referrer.kind}-${referrer.id}-${referrer.key}`}
                            className="rel-link-row"
                            title={t('{name} 的属性「{key}」引用了此对象', { name: referrer.name, key: referrer.key })}
                            onContextMenu={(event) => openReferenceMenu(event, referrer)}
                            onClick={() => {
                              if (referrer.kind === 'relation') {
                                setSelectedRelationId(referrer.id)
                                setSelectedId(null)
                                setSelectedDiagramId(null)
                              } else {
                                locateInTree(referrer.id)
                              }
                            }}
                          >
                            {referrer.kind === 'relation'
                              ? <RelationIcon code={model.relationships.find((item) => item.id === referrer.id)?.type ?? 'dependency'} size={14} />
                              : <TypeIcon code={codeOf(elementById.get(referrer.id)?.type ?? 'BLOCK')} size={14} />}
                            <span className="rel-link-other">{referrer.name}</span>
                            <span className="whereused-key">{referrer.key}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )
              ) : selectedRelation && whereUsed ? (
                <>
                  <div className="rel-tab-group">
                    <div className="rel-tab-head">{t('端点')}</div>
                    {whereUsed.endpoints.map((endpoint) => (
                      <button type="button" key={endpoint.id} className="rel-link-row" onClick={() => locateInTree(endpoint.id)}
                        onContextMenu={(event) => openReferenceMenu(event, { kind: 'element', id: endpoint.id })}>
                        <TypeIcon code={codeOf(endpoint.type)} size={14} />
                        <span className="rel-link-other">{endpoint.name}</span>
                      </button>
                    ))}
                  </div>
                  {whereUsed.diagrams.length > 0 && (
                    <div className="rel-tab-group">
                      <div className="rel-tab-head">{t('所在图 {count}', { count: whereUsed.diagrams.length })}</div>
                      {whereUsed.diagrams.map((diagram) => (
                        <button
                          type="button"
                          key={diagram.id}
                          className="rel-link-row"
                          onContextMenu={(event) => openReferenceMenu(event, { kind: 'diagram', id: diagram.id })}
                          onClick={() => activateTreeDiagram(diagram.id)}
                        >
                          <DiagramIcon code={diagram.kind} size={14} />
                          <span className="rel-link-other">{diagram.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {whereUsed.total === 0 && <p className="hint">{t('该关系尚未出现在任何图中')}</p>}
                </>
              ) : (
                <p className="hint">{t('选择一个对象以查看它被哪些图、关系与属性引用')}</p>
              )}
            </div>
          ) : (
            <div className="notation-panel">
              {selectedDiagram ? (
                <>
                  <div className="kv"><span>{t('画布')}</span><code>{Math.round(viewportWidth)} × {Math.round(viewportHeight)} px</code></div>
                  <div className="kv"><span>{t('节点默认')}</span><code>{nodeSize.width} × {nodeSize.height}</code></div>
                  <div className="kv"><span>{t('图内元素')}</span><code>{selectedDiagram.elementIds.length}</code></div>
                  <div className="kv"><span>{t('缩放')}</span><code>{Math.round(zoom * 100)}%</code></div>
                  <p className="hint">{t('记法样式（坐标、尺寸、线型）由服务端 Notation 对象保存，经 WS Patch 广播给所有会话。')}</p>
                </>
              ) : selected ? (
                selectionNotation ? (
                  <>
                    <div className="kv"><span>{t('所在图')}</span><code>{diagramLabel(activeDiagramKind)}</code></div>
                    <div className="kv"><span>{t('坐标')}</span><code>{Math.round(selectionNotation.x)}, {Math.round(selectionNotation.y)}</code></div>
                    <div className="kv"><span>{t('尺寸')}</span><code>{Math.round(selectionNotation.width ?? nodeSize.width)} × {Math.round(selectionNotation.height ?? nodeSize.height)}</code></div>
                    <div className="kv"><span>{t('记法 ID')}</span><code>{selectionNotation.id}</code></div>
                    <p className="hint">{t('拖动图形只会改动记法坐标，不改变模型元素本身。')}</p>
                  </>
                ) : (
                  <p className="hint">{t('该元素不在当前图中：切到包含它的图，或右键「加入当前图」')}</p>
                )
              ) : (
                <p className="hint">{t('选择一个元素或图以查看它的记法信息')}</p>
              )}
            </div>
          )}
          <div className="props-foot">
            <span>
              {!selectedDiagram && !selected && !selectedRelation
                ? t('未选择对象')
                : propsTab === 'attrs'
                  ? t('共 {count} 项', { count: propVisibleCount })
                  : propsTab === 'relations'
                    ? t('{count} 条连线', { count: selectionRelations.outgoing.length + selectionRelations.incoming.length })
                    : propsTab === 'whereused'
                      ? t('{count} 处引用', { count: whereUsed?.total ?? 0 })
                      : selectedDiagram
                      ? t('图 · {count} 元素', { count: selectedDiagram.elementIds.length })
                      : selected
                        ? typeLabel(selected.type)
                        : selectedRelation
                          ? relationLabel(selectedRelation.type)
                          : t('未选择对象')}
            </span>
            <span className="props-foot-note">
              {propEntry
                ? t('{count} 个元类', { count: propEntry.metaclasses.length })
                : propCatalog?.specification ?? 'UML 2.5.1 + SysML 1.6'}
            </span>
          </div>
        </aside>
        </div>

        {/* 模型树右侧的垂直组件工具箱：只展示当前图相关元素 + 关系组件（对齐参考截图） */}
        <aside className={`toolbox ${toolboxCollapsed ? 'collapsed' : ''}`} aria-label={t('组件工具箱（模型树右侧）')}>
          <div className="tb-tabs">
            <button
              type="button"
              className={toolboxTab === 'components' ? 'active' : ''}
              onClick={() => setToolboxTab('components')}
            >{t('组件')}</button>
            <button
              type="button"
              className={toolboxTab === 'styles' ? 'active' : ''}
              onClick={() => setToolboxTab('styles')}
            >{t('样式')}</button>
            <button
              type="button"
              className={toolboxTab === 'custom' ? 'active' : ''}
              onClick={() => setToolboxTab('custom')}
            >{t('定制')}</button>
            <button
              type="button"
              className="tb-collapse"
              title={toolboxCollapsed ? t('展开工具箱') : t('收起工具箱（把宽度还给画布）')}
              onClick={() => setToolboxCollapsed((previous) => !previous)}
            >{toolboxCollapsed ? '»' : '«'}</button>
          </div>
          {toolboxCollapsed ? (
            <div className="tb-rail">
              {paletteEntries.map((type) => (
                <button
                  key={type.code}
                  type="button"
                  className="tb-rail-item"
                  disabled={busy}
                  title={t('«{stereotype}» {label} · {uml}｜点击或拖入画布', { stereotype: type.stereotype, label: pick(type.label, type.labelEn), uml: type.uml })}
                  draggable={canEdit}
                  onDragStart={(event) => event.dataTransfer.setData('text/scofen-type', type.code)}
                  onClick={() => createFromPaletteAtCenter(type.code)}
                >
                  <TypeIcon code={type.code} size={16} />
                </button>
              ))}
            </div>
          ) : (
          <>
          {toolboxTab === 'components' ? (
            <>
              <div className="tb-current">
                {activeDiagramKind && <DiagramIcon code={activeDiagramKind} size={15} />}
                <span className="tb-current-name" title={toolboxDiagramKindLabel}>{toolboxDiagramKindLabel}</span>
                {activeDiagramObj && (
                  <span className="tb-current-diagram" title={activeDiagramObj.name}>{activeDiagramObj.name}</span>
                )}
              </div>
              <label className="browser-filter tb-search">
                <input type="search" value={paletteSearch} onChange={event => setPaletteSearch(event.target.value)}
                  aria-label={pick('搜索本图组件', 'Search diagram palette')} placeholder={pick('搜索本图组件', 'Search palette')} />
              </label>
              <div className="tb-scroll">
                {/* 序列图把七种消息组件置顶：画时序图时最常用，不该藏在关系组底部让人滚半天 */}
                {activeDiagramKind === 'seq' && (
                  <div className={`tb-group current seq-message-group ${openToolGroups.has('seqMessages') ? 'open' : ''}`}>
                    <button type="button" className="tb-group-head" onClick={() => toggleToolGroup('seqMessages')}>
                      <RelationIcon code="message" size={16} />
                      <span className="tb-group-label">{t('消息种类')}</span>
                      <span className="tb-count">{SEQ_MESSAGE_TOOLS.length}</span>
                      <span className="tb-caret">{openToolGroups.has('seqMessages') ? '⌄' : '›'}</span>
                    </button>
                    {openToolGroups.has('seqMessages') && (
                      <div className="tb-items">
                        {SEQ_MESSAGE_TOOLS.map((tool) => (
                          <button
                            key={tool.key}
                            type="button"
                            data-seq-tool={tool.key}
                            className={`tb-item relation seq-msg-tool ${relationTool === 'message' && seqMessageTool === tool.key ? 'tool-active' : ''}`}
                            disabled={busy || !canEditCanvas}
                            onClick={() => activateSeqMessageTool(tool.key)}
                            title={t('{label}｜{hint}', { label: pick(tool.label, tool.labelEn), hint: t(tool.hint) })}
                          >
                            {renderSeqToolIcon(tool)}
                            <span className="tb-item-label">{pick(tool.label, tool.labelEn)}</span>
                          </button>
                        ))}
                        <p className="tb-tip">{t('选一种消息点起点与终点生命线；「给自己的消息」只点一条')}</p>
                      </div>
                    )}
                  </div>
                )}
                {/* 元素：仅当前图允许的类型，按语义族分小节 */}
                <div className={`tb-group current ${openToolGroups.has('elements') ? 'open' : ''}`}>
                  <button type="button" className="tb-group-head" onClick={() => toggleToolGroup('elements')}>
                    {activeDiagramKind && <DiagramIcon code={activeDiagramKind} size={16} />}
                    <span className="tb-group-label">{t('元素 · {label}', { label: activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : t('当前图') })}</span>
                    <span className="tb-count">{corePalette.length}</span>
                    <span className="tb-caret">{openToolGroups.has('elements') ? '⌄' : '›'}</span>
                  </button>
                  {openToolGroups.has('elements') && (
                    <div className="tb-items">
                      {elementGroups.map((group) => (
                        <div className="tb-sect" key={group.key}>
                          <div className="tb-sect-label">{group.label}</div>
                          {group.items.map(renderPaletteItem)}
                        </div>
                      ))}
                      <p className="tb-tip">{t('仅显示当前图允许的 {count} 类元素 · 点击 / 拖入画布', { count: corePalette.length })}</p>
                    </div>
                  )}
                </div>

                {/*
                  更多规范类型：UML 2.5.1 §16 有四十余个具体动作，全平铺会把工具箱淹掉。
                  它们仍然可建、可校验、可导入导出，只是默认收起。
                */}
                {advancedGroups.length > 0 && (
                  <div className={`tb-group ${openToolGroups.has('advanced') ? 'open' : ''}`}>
                    <button type="button" className="tb-group-head" onClick={() => toggleToolGroup('advanced')}>
                      <TypeIcon code="CALL_BEHAVIOR_ACTION" size={16} />
                      <span className="tb-group-label">{t('更多规范类型')}</span>
                      <span className="tb-count">{advancedPalette.length}</span>
                      <span className="tb-caret">{openToolGroups.has('advanced') ? '⌄' : '›'}</span>
                    </button>
                    {openToolGroups.has('advanced') && (
                      <div className="tb-items">
                        {advancedGroups.map((group) => (
                          <div className="tb-sect" key={`advanced:${group.key}`}>
                            <div className="tb-sect-label">{group.label}</div>
                            {group.items.map(renderPaletteItem)}
                          </div>
                        ))}
                        <p className="tb-tip">{t('UML 2.5.1 §16 具体动作：默认收起，避免撑爆工具箱')}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* 关系：当前图规范允许的关系组件，点选后在画布依次点击起点与终点 */}
                <div className={`tb-group current ${openToolGroups.has('relations') ? 'open' : ''}`}>
                  <button type="button" className="tb-group-head" onClick={() => toggleToolGroup('relations')}>
                    <RelationIcon code={relationEntries[0]?.code ?? 'trace'} size={16} />
                    <span className="tb-group-label">{t('关系')}</span>
                    <span className="tb-count">{relationEntries.length}</span>
                    <span className="tb-caret">{openToolGroups.has('relations') ? '⌄' : '›'}</span>
                  </button>
                  {openToolGroups.has('relations') && (
                    <div className="tb-items">
                      {/* 序列图的七种消息组件已置顶成独立分组，这里只列其余关系。 */}
                      {relationGroups.map((group) => {
                        // 序列图里通用「消息」已被上面七种组件取代，别再列一个不带种类的空壳。
                        const items = activeDiagramKind === 'seq'
                          ? group.items.filter((rel) => rel.code.toLowerCase() !== 'message')
                          : group.items
                        if (items.length === 0) {
                          return null
                        }
                        return (
                        <div className="tb-sect" key={group.key}>
                          <div className="tb-sect-label">{group.label}</div>
                          {items.map((rel) => (
                            <button
                              key={rel.code}
                              type="button"
                              className={`tb-item relation ${relationTool === rel.code && !seqMessageTool ? 'tool-active' : ''}`}
                              draggable={canEdit}
                              disabled={busy}
                              onDragStart={(event) => event.dataTransfer.setData('text/scofen-relation', rel.code)}
                              onClick={() => activateRelationTool(rel.code)}
                              title={t('«{stereotype}» {label}｜点选后在画布依次点击起点与终点', { stereotype: rel.stereotype, label: pick(rel.label, rel.labelEn) })}
                            >
                              <RelationIcon code={rel.code} size={16} />
                              <span className="tb-item-label">{pick(rel.label, rel.labelEn)}</span>
                            </button>
                          ))}
                        </div>
                        )
                      })}
                      {relationTool && (
                        <div className="tb-link-hint">
                          <span>{t('连线中 · «{relation}»', {
                            relation: activeSeqTool
                              ? pick(activeSeqTool.label, activeSeqTool.labelEn)
                              : relationLabel(relationTool),
                          })}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRelationTool(null)
                              setRelationSource(null)
                            }}
                          >{t('退出')}</button>
                        </div>
                      )}
                      <button type="button" className="tb-item action" onClick={openRelationDialog}>
                        <span className="tb-action-glyph" aria-hidden="true">↔</span>
                        <span className="tb-item-label">{t('关系向导（选两端）…')}</span>
                      </button>
                      <p className="tb-tip">{t('按当前图规范过滤；选中关系后在画布点起点、再点终点即可连线')}</p>
                    </div>
                  )}
                </div>

                {/* 通用：与图无关的动作类工具 */}
                <div className={`tb-group ${openToolGroups.has('generic') ? 'open' : ''}`}>
                  <button type="button" className="tb-group-head" onClick={() => toggleToolGroup('generic')}>
                    <span className="tb-action-glyph" aria-hidden="true">◇</span>
                    <span className="tb-group-label">{t('通用')}</span>
                    <span className="tb-count">4</span>
                    <span className="tb-caret">{openToolGroups.has('generic') ? '⌄' : '›'}</span>
                  </button>
                  {openToolGroups.has('generic') && (
                    <div className="tb-items">
                      <button
                        type="button"
                        className="tb-item action"
                        disabled={busy}
                        onClick={() => openCreate(null)}
                      >
                        <span className="tb-action-glyph" aria-hidden="true">＋</span>
                        <span className="tb-item-label">{t('新建元素…')}</span>
                      </button>
                      <button
                        type="button"
                        className="tb-item action"
                        disabled={busy}
                        onClick={() => openDiagramDialog(null)}
                      >
                        <span className="tb-action-glyph" aria-hidden="true">▧</span>
                        <span className="tb-item-label">{t('新建图…')}</span>
                      </button>
                      <button type="button" className="tb-item action" onClick={openRelationDialog}>
                        <span className="tb-action-glyph" aria-hidden="true">↔</span>
                        <span className="tb-item-label">{t('新建关系…')}</span>
                      </button>
                      <button
                        type="button"
                        className="tb-item action"
                        disabled={!selectedId || busy}
                        onClick={() => selectedId && void addToCurrentDiagram(selectedId)}
                      >
                        <span className="tb-action-glyph" aria-hidden="true">＋</span>
                        <span className="tb-item-label">{t('把选中元素加入当前图')}</span>
                      </button>
                      <p className="tb-tip">{t('新建元素 / 新建图 / 关系向导在此；元素与关系组件随当前图联动。')}</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : toolboxTab === 'styles' ? (
            <div className="tb-scroll tb-style-scroll">
              <div className="tb-style-head">
                {activeDiagramKind && <DiagramIcon code={activeDiagramKind} size={18} />}
                <span>{activeDiagramObj?.name ?? t('未选择图')}</span>
                <code>{activeSpec?.layout ?? '—'}</code>
              </div>
              <StylePanel
                catalog={styleCatalog}
                canEdit={canEditCanvas}
                busy={busy}
                diagram={activeDiagramObj}
                frameEnabled={frameEnabled}
                frameToggleDisabled={!!seqLayout?.frame}
                gantt={ganttRows && {
                  selected: ganttRows.find(row => row.notation && row.element.id === selectedId),
                  onGroupColors: ganttRows.some(row => row.notation) ? applyGanttPalette : undefined,
                }}
                hasNodes={styleTargetIds.length > 0}
                hasLines={selectedLines.length > 0}
                selectionLabel={selected?.name || (activeLine
                  ? `${t('关系')} · ${activeLine.relation.name || relationLabel(activeLine.relation.type)}`
                  : styleTargetIds.length > 1 ? t('{count} 个图形', { count: styleTargetIds.length }) : '')}
                selectionCount={styleTargetIds.length + selectedLines.length}
                numberTargetKey={JSON.stringify([canvasScope, styleTargetIds, [...relationSelectionSet]])}
                nodeStyle={nodeNotationStyle(selected?.type ?? '', selectionNotation?.style ?? {})}
                lineStyle={activeLine?.style}
                lineStyleOverridden={selectedLines.some(({ style }) => Object.keys(style).length > 0)}
                routing={lineRouting}
                frameStyle={frameStyle}
                frameSizing={fittedFrame && { fixed: savedFrame, overflow: frameOverflow,
                  onFixed: setFrameFixed }}
                onApplyNode={applyNodeStyle}
                onApplyLine={applyLineStyle}
                onApplyFrame={applyFrameStyle}
                onToggleFrame={(visible) => setFrameVisible(visible)}
              />
            </div>
          ) : (
            <div className="tb-scroll tb-custom-scroll">
              <CustomizationPanel
                customization={customization}
                elements={model.elements}
                specs={specs}
                containment={containment}
                relations={relationCatalog}
                canEdit={canEdit}
                busy={busy}
                runCommand={runCommand}
                onNotice={say}
                ownerId={projectRootId ?? ''}
                onSelectElement={(id) => setSelectedId(id)}
              />
            </div>
          )}
          <div className="tb-foot">
            <span>{activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : '—'}</span>
            <span>{t('{count} 元素 · {relations} 关系', { count: paletteEntries.length, relations: relationEntries.length })}</span>
          </div>
          </>
          )}
        </aside>

        <main className={`canvas${presentation ? ' presentation' : ''}`} ref={canvasRef}>
          {noAccessibleProjects ? sampleView(false) : <>
          <div className="doc-tabs" role="tablist" aria-label={t('已打开的标签页')}>
            {restoredProject === activeProjectId && tabs.map((tab) => {
              const key = tabKey(tab)
              const active = key === activeTabKey
              const label = tab.kind === 'view'
                ? tableViewLabel(tab.id as TableViewId)
                : tab.kind === 'diagram'
                  ? (model.diagrams.find((item) => item.id === tab.id)?.name ?? tab.id)
                  : (elementById.get(tab.id)?.name ?? tab.id)
              return (
                <div
                  key={key}
                  className={`doc-tab ${tab.kind} ${active ? 'active' : ''}${tab.pinned ? ' pinned' : ''}`}
                  data-tab-id={tab.id}
                  data-tab-key={key}
                  data-tab-pinned={tab.pinned || undefined}
                  role="tab"
                  aria-selected={active}
                  tabIndex={0}
                  title={label}
                  onClick={() => activateTab(tab)}
                  onKeyDown={event => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      activateTab(tab)
                    }
                    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                      event.preventDefault()
                      const rect = event.currentTarget.getBoundingClientRect()
                      setMenu({ x: rect.left, y: rect.bottom, target: { kind: 'tab', id: key } })
                    }
                  }}
                  onAuxClick={(event) => { if (event.button === 1) { event.preventDefault(); closeTab(tab) } }}
                  onContextMenu={event => openTabMenu(event, tab)}
                  draggable={!tab.pinned}
                  onDragStart={event => {
                    draggedTab.current = key
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('application/x-scofen-tab', key)
                  }}
                  onDragEnd={() => { draggedTab.current = null }}
                  onDragOver={event => {
                    if (!tab.pinned && draggedTab.current && draggedTab.current !== key) {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                    }
                  }}
                  onDrop={event => {
                    const from = draggedTab.current
                    if (!from || !event.dataTransfer.types.includes('application/x-scofen-tab')) return
                    event.preventDefault()
                    draggedTab.current = null
                    const rect = event.currentTarget.getBoundingClientRect()
                    const after = event.clientX > rect.left + rect.width / 2
                    setTabs(previous => moveDocTab(previous, from, key, after))
                  }}
                >
                  {tab.kind === 'view'
                    ? <img src={svgUrl(tableViewIcon(tab.id as TableViewId))} width={13} height={13} alt="" aria-hidden="true" />
                    : tab.kind === 'diagram'
                      ? <DiagramIcon code={model.diagrams.find((item) => item.id === tab.id)?.kind ?? ''} size={13} />
                      : <TypeIcon code={codeOf(elementById.get(tab.id)?.type ?? '')} size={13} />}
                  <span className="doc-tab-label">{label}</span>
                  {tab.pinned ? <button type="button" className="doc-tab-pin" title={t('已固定标签')}
                    aria-label={t('已固定标签')} onClick={event => openTabMenu(event, tab)}>
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
                      <path d="M9.8 2.4 13.6 6.2 11.7 6.8 9.7 8.8 9.5 11 5 6.5 7.2 6.3 9.2 4.3ZM7.2 8.8l-3.7 3.7" strokeLinejoin="round" />
                    </svg>
                  </button> : <button
                    type="button"
                    className="doc-tab-x"
                    title={t('关闭标签')}
                    onClick={(event) => { event.stopPropagation(); closeTab(tab) }}
                  >×</button>}
                </div>
              )
            })}
            <button
              type="button"
              className="doc-tab-add"
              title={t('新建图…')}
              onClick={() => openDiagramDialog(null)}
            >＋</button>
            <span className="doc-tabs-meta">
              {pick(String(tabs.length) + ' 个标签页', String(tabs.length) + ' tabs')}
            </span>
          </div>
          {activeViewId ? (
            <TableView
              key={`${activeProjectId}/${activeViewId}`}
              view={activeViewId}
              elements={projectElements}
              relationships={model.relationships}
              relations={relationCatalog}
              containment={containment}
              validation={validationReport?.revision === model.revision ? validationReport : null}
              projectRootId={projectRootId}
              selectedId={selectedId}
              busy={busy}
              canEdit={canEdit}
              canImport={canImport}
              canExport={canExport}
              canDelete={canEdit && permissions.has('model.delete')}
              typeInfo={typeInfo}
              sharedStyles={projectStyles.nodes}
              savedViews={overview?.views ?? []}
              onSaveView={async view => { const saved = await projectApi(activeProjectId).saveView(view); await refreshProjectOverview(); return saved }}
              onDeleteView={async id => { await projectApi(activeProjectId).deleteView(id); await refreshProjectOverview() }}
              onImport={() => setRequirementImportOpen(true)}
              onSelectElement={(id) => selectOnTree({ kind: 'element', id })}
              onSelectRelation={selectTreeRelation}
              onReferenceContextMenu={(event, kind, id) => openReferenceMenu(event, { kind, id })}
              onRename={(id, name) => { void runCommand('RENAME_ELEMENT', { id, name }) }}
              onDocumentation={(id, documentation) => { void runCommand('UPDATE_DOCUMENTATION', { id, documentation }) }}
              onProperty={(id, key, value) => { void runCommand('UPDATE_PROPERTY', { id, key, value }) }}
              onOpenCreate={(ownerId) => openCreate(ownerId)}
              onCreateQuickElement={(kind, ownerId, typeCode) => { void createTableElement(kind, ownerId, typeCode) }}
              onMatrix={async links => { await projectApi(activeProjectId).matrix(model.revision, links); await refresh() }}
              revision={model.revision}
              onRefresh={refresh}
            />
          ) : activeDiagramObj && ganttRows ? (
            <>
              <div className="diagram-toolbar" role="toolbar" aria-label={pick('当前图工具', 'Diagram tools')}>
                <div className="diagram-tool-group">{diagramHistoryTools}</div>
              </div>
              <GanttView key={`${activeProjectId}/${activeDiagramObj.id}`}
                rows={ganttRows}
                diagram={activeDiagramObj}
                elements={projectElements}
                relationships={model.relationships}
                selectedId={selectedId}
                canEdit={canEdit}
                busy={busy}
                onSelect={(id) => selectOnTree({ kind: 'element', id })}
                command={runCommand}
              />
            </>
          ) : (
          <>
          <div className="diagram-chrome" key={canvasScope}>
            {presentation ? (
              <div className="diagram-toolbar" role="toolbar" aria-label={pick('演示工具', 'Presentation tools')}>
                <strong className="diagram-presentation-name">{activeDiagramObj?.name}</strong>
                <button type="button" className="tbi wide" onClick={fitCanvas}>{t('适应窗口')}</button>
                <button type="button" className="tbi wide" onClick={exitPresentation}>{t('退出演示')} · Esc</button>
              </div>
            ) : activeDiagramObj && <>
              <div className="diagram-toolbar" role="toolbar" aria-label={pick('当前图工具', 'Diagram tools')}>
                <div className="diagram-tool-group">
                  <button type="button" className="tbi wide" title={t('新建关系…')} disabled={!canChangeDiagram}
                    onClick={openRelationDialog}><span aria-hidden="true">↔</span>{pick('新建关系', 'New relationship')}</button>
                  {diagramHistoryTools}
                </div>
                <div className="diagram-tool-group">
                  <ToolbarDropdown name="layout" label={t('排布')}>
                    <button type="button" disabled={!canChangeDiagram} data-diagram-action="auto-layout"
                      onClick={() => setLayoutDialog('diagram')}>{pick('自动排布当前图', 'Lay out current diagram')}</button>
                    <button type="button" disabled={!canChangeDiagram || !movableSelection.size}
                      onClick={() => setLayoutDialog('selection')}>{pick('排布选区', 'Layout selection')}</button>
                    {!seqLayout && <button type="button" disabled={!canChangeDiagram} data-diagram-action="reroute"
                      onClick={() => void reroute(new Set())}>{pick('只重走线', 'Reroute diagram')}</button>}
                    {!!activeDiagramObj.hiddenRelationshipIds?.length && <button type="button" disabled={!canChangeDiagram}
                      onClick={() => void runCommand('SET_DIAGRAM_CONTENT', { diagramId: activeDiagramObj.id,
                        elementIds: activeDiagramObj.elementIds, hiddenRelationshipIds: [] })}>
                      {pick('恢复隐藏连线', 'Show hidden paths')}
                    </button>}
                    {canEdit && <button type="button" disabled={busy || !!legendKey} aria-pressed={diagramFrozen}
                      onClick={() => void applyFrameStyle({ frozen: diagramFrozen ? '' : 'on' })}>
                      {diagramFrozen ? pick('解冻图面', 'Unfreeze diagram') : pick('冻结图面', 'Freeze diagram')}
                    </button>}
                    {laneLayout && activityLanes.length > 0 && <>
                      <label>
                        {pick('泳道布局', 'Swimlane layout')}
                        <select value={laneLayout} disabled={!canChangeDiagram}
                          onChange={event => void runAutoLayout('auto', 'diagram', { layout: event.target.value as SwimlaneLayout })}>
                          {SWIMLANE_LAYOUTS.map(mode => <option key={mode} value={mode}>{mode === 'vertical'
                            ? pick('纵向泳道', 'Vertical swimlanes') : mode === 'horizontal'
                              ? pick('横向泳道', 'Horizontal swimlanes') : pick('网格泳道', 'Swimlane grid')}</option>)}
                        </select>
                      </label>
                      {selectedLane && <label>
                        {pick('泳道分区轴', 'Swimlane axis')}
                        <select value={selectedLane.style.swimlaneAxis === 'column' ? 'column' : 'row'} disabled={!canChangeDiagram}
                          onChange={event => void runAutoLayout('auto', 'diagram', { layout: 'grid',
                            axis: { id: selectedLane.element.id, value: event.target.value as 'column' | 'row' } })}>
                          <option value="row">{pick('行分区', 'Row partition')}</option>
                          <option value="column" disabled={!canSetColumn && selectedLane.style.swimlaneAxis !== 'column'}>{pick('列分区', 'Column partition')}</option>
                        </select>
                      </label>}
                    </>}
                  </ToolbarDropdown>
                  <ToolbarDropdown name="display" label={pick('显示', 'Display')}>
                    <button type="button" data-diagram-action="toggle-frame" aria-pressed={frameEnabled || !!seqLayout?.frame}
                      title={t(seqLayout?.frame ? '序列图用 sd 图框，不再叠一层' : '显示 SysML 标准图框（图种与图名）')}
                      onClick={() => setFrameVisible(!frameEnabled)} disabled={!canChangeDiagram || !!seqLayout?.frame}>
                      {t('SysML 图框')}
                    </button>
                    <button type="button" data-diagram-action="fix-frame" aria-pressed={!!savedFrame}
                      disabled={!canChangeDiagram || !fittedFrame} onClick={() => setFrameFixed(!savedFrame)}>
                      {t('固定图框')}
                    </button>
                    <button type="button" aria-expanded={legendOpen} aria-controls="diagram-legend"
                      disabled={!legendEntries.size} onClick={() => setLegendOpen(previous => !previous)}>{t('图例')}</button>
                    {activeDiagramKind !== 'seq' && <button type="button" aria-pressed={showLibraryTraces}
                      onClick={() => setShowLibraryTraces(value => !value)}>{pick('共享库追溯', 'Library traces')}</button>}
                    <button type="button" aria-pressed={minimapOpen} disabled={!positions.length}
                      onClick={() => setMinimapOpen(value => !value)}>{t('小地图')}</button>
                    <button type="button" disabled={busy} onClick={enterPresentation}>{t('演示')}</button>
                  </ToolbarDropdown>
                  {['act', 'stm'].includes(activeDiagramKind) && <button type="button" className="tbi wide"
                    onClick={() => setSimulateId(activeDiagramObj.id)}>{pick('单步运行', 'Step simulation')}</button>}
                  {activeDiagramKind === 'par' && <button type="button" className="tbi wide"
                    onClick={() => setSimulateId(activeDiagramObj.id)}>{pick('约束求值', 'Evaluate constraints')}</button>}
                </div>
                <div className="diagram-tool-group diagram-viewport-tools">
                  <div className="diagram-tool-group diagram-zoom">
                    <button type="button" className="tbi" aria-label={t('缩小')} title={t('缩小')}
                      onClick={() => applyZoom(zoom / 1.25)}>−</button>
                    <button type="button" className="tbi wide diagram-zoom-level" title={t('缩放重置 100%')}
                      onClick={() => applyZoom(1)}>{Math.round(zoom * 100)}%</button>
                    <button type="button" className="tbi" aria-label={t('放大')} title={t('放大')}
                      onClick={() => applyZoom(zoom * 1.25)}>＋</button>
                    <button type="button" className="tbi wide" title={t('适应窗口')} onClick={fitCanvas}>{t('适应')}</button>
                  </div>
                  {canExport && <div className="diagram-export">
                    <ToolbarDropdown name="export" label={pick('导出', 'Export')} alignEnd>
                      <button type="button" title={t('导出当前图为 SVG')} onClick={exportSvg}>{pick('SVG 矢量图', 'SVG vector image')}</button>
                      <button type="button" title={t('导出当前图为 PNG')} onClick={() => void exportPng()}>{pick('PNG 图片', 'PNG image')}</button>
                      <button type="button" onClick={() => setOutputDialog(true)}>{t('选区与高清导出…')}</button>
                    </ToolbarDropdown>
                  </div>}
                </div>
              </div>

              <div className={hasDiagramSelection ? 'diagram-selection-tools has-selection' : 'diagram-selection-tools'}
                role="toolbar" aria-label={pick('选区工具', 'Selection tools')}>
                {hasDiagramSelection ? <>
                  <strong className="diagram-selection-count">
                    {pick('已选', 'Selected')}{' '}
                    {selectedCanvasNodeCount > 0 && t('{count} 个图形', { count: selectedCanvasNodeCount })}
                    {selectedCanvasNodeCount > 0 && selectedLines.length > 0 && ' · '}
                    {selectedLines.length > 0 && t('{count} 条连线', { count: selectedLines.length })}
                  </strong>
                  {canEdit && <>
                    {alignableCount >= 2 && <div className="diagram-tool-group">
                      <ToolbarDropdown name="alignment" label={pick('对齐', 'Align')}>
                        {([
                          ['left', '左对齐'], ['centerH', '水平居中'], ['right', '右对齐'],
                          ['top', '顶对齐'], ['centerV', '垂直居中'], ['bottom', '底对齐'],
                          ['distH', '横向等间距'], ['distV', '纵向等间距'],
                        ] as const).map(([mode, label]) => (
                          <button key={mode} type="button"
                            disabled={!canChangeDiagram || (mode.startsWith('dist') && alignableCount < 3)}
                            onClick={() => alignSelection(mode)}>{t(label)}</button>
                        ))}
                      </ToolbarDropdown>
                      {alignableCount >= 3 && <button type="button" className="tbi wide" disabled={!canChangeDiagram}
                        onClick={() => alignSelection('distV')}>{pick('纵向等距', 'Distribute vertically')}</button>}
                      <ToolbarDropdown name="size" label={pick('同尺寸', 'Match size')}>
                        <button type="button" disabled={!canChangeDiagram} onClick={() => matchSelectionSize('width')}>{pick('同宽', 'Same width')}</button>
                        <button type="button" disabled={!canChangeDiagram} onClick={() => matchSelectionSize('height')}>{pick('同高', 'Same height')}</button>
                        <button type="button" disabled={!canChangeDiagram} onClick={() => matchSelectionSize('both')}>{pick('同宽同高', 'Same width and height')}</button>
                      </ToolbarDropdown>
                    </div>}
                    {lineRouting && <div className="diagram-line-modes" role="group" aria-label={t('走线方式')}
                      title={lineRouting.mode === null ? pick('所选连线的走线方式不同', 'Selected connectors use different routing modes') : undefined}>
                      {LINE_ROUTING_OPTIONS.map(({ value, label }) => (
                        <button type="button" key={value} className="tbi wide" data-diagram-routing={value}
                          aria-pressed={lineRouting.mode === value} disabled={!canChangeDiagram}
                          onClick={() => void applyLineStyle({ lineRouting: value })}>
                          {value === '' ? pick('自动', 'Auto') : t(label)}
                        </button>
                      ))}
                    </div>}
                    {selectedLines.length > 0 && !seqLayout && <button type="button" className="tbi wide"
                      disabled={!canChangeDiagram} onClick={() => void reroute(relationSelectionSet)}>
                      {pick('重走选中', 'Reroute selected')}
                    </button>}
                    {selectedCanvasNodeCount > 0 && <button type="button" className="tbi wide" disabled={busy}
                      title={t('复制（Ctrl/⌘+C）')} onClick={() => copySelection()}>{t('复制')}</button>}
                    <button type="button" className="tbi wide" disabled={!canChangeDiagram}
                      onClick={() => removeCanvasSelectionRef.current()}>
                      {activeInstanceId ? pick('移除引用图形', 'Remove reference symbol') : pick('从图中移除', 'Remove from diagram')}
                    </button>
                  </>}
                  <button type="button" className="tbi diagram-deselect" aria-label={pick('取消选择', 'Clear selection')}
                    title={pick('取消选择（Esc）', 'Clear selection (Esc)')} onClick={() => selectCanvasPicks([])}>×</button>
                </> : <>
                  <span className="diagram-current-kind">
                    {activeDiagramKind && <DiagramIcon code={activeDiagramKind} size={15} />}
                    {activeSpec && pick(activeSpec.label, activeSpec.labelEn)}
                  </span>
                  <strong className="diagram-current-name" title={activeDiagramObj.name}>{activeDiagramObj.name}</strong>
                  <span className="diagram-count">
                    {activeDiagramObj.elementIds.length} {pick('个图元', 'symbols')} · {visibleRelations.length + (seqLayout?.messages.length ?? 0)} {pick('条连线', 'relationships')}
                  </span>
                </>}
                {diagramFrozen && <span className="diagram-state">{pick('图面已冻结', 'Frozen')}</span>}
                {relationTool && <span className="diagram-link-state">{t(' · 连线中 «{relation}»（Esc 退出）', {
                  relation: activeSeqTool ? pick(activeSeqTool.label, activeSeqTool.labelEn) : relationLabel(relationTool),
                })}</span>}
                {showLibraryTraces && libraryTraceError && <span role="alert">{pick('读取共享库追溯失败', 'Could not load library traces')}</span>}
              </div>
            </>}
            {!presentation && legendOpen && <aside className="diagram-legend" id="diagram-legend" aria-label={t('图例')}>
              <div className="diagram-legend-heading"><strong>{t('图例')}</strong>
                {legendKey && <button type="button" onClick={() => setLegendFilter(null)}>{t('清除筛选')}</button>}
                <button type="button" onClick={() => setLegendOpen(false)} aria-label={t('关闭图例')}>×</button>
              </div>
              {legendKey && <p role="status">{t('筛选中 · 画布只读')}</p>}
              {[...legendEntries].map(([key, entry]) => <div key={key} className="diagram-legend-item">
                <span>{entry.type && <TypeIcon code={entry.type} size={14} />}{entry.color && <i title="规则匹配颜色；局部样式可覆盖" style={{ display: 'inline-block', width: 14, height: 14, background: entry.color, border: '1px solid currentColor', marginRight: 6 }} />}{entry.label} <small>{entry.ids.length}</small></span>
                <button type="button" aria-pressed={legendKey === key} onClick={() => {
                  setRelationTool(null)
                  setRelationSource(null)
                  selectCanvasPicks([])
                  setLegendFilter(legendKey === key ? null : { diagram: activeDiagramId, key })
                }}>{t('筛选')}</button>
                <button type="button" onClick={() => {
                  if (legendKey && legendKey !== key) setLegendFilter(null)
                  selectCanvasPicks(entry.ids.map(id => ({ kind: 'element', id })))
                }}>{t('选中')}</button>
              </div>)}
            </aside>}
          </div>
          <svg
            ref={svgRef}
            data-framed={diagramFrame || seqLayout?.frame ? 'true' : undefined}
            className={`${relationTool ? 'linking' : ''}${panDrag ? ' panning' : ''}`.trim() || undefined}
            viewBox={viewBox}
            role="img"
            tabIndex={-1}
            aria-label={t('模型画布，图形可拖拽；Ctrl/⌘ 或 Shift+点选图形与连线，空白处拖拽框选；拖动图框边缘、中键拖动或双指滚动平移，捏合或 Ctrl/⌘+滚轮缩放')}
            onPointerDown={handleCanvasPointerDown}
            onDoubleClick={handleCanvasDoubleClick}
            onPointerMove={shapeResize || edgeDrag ? undefined : handlePointerMove}
            onPointerUp={shapeResize || edgeDrag ? undefined : handlePointerUp}
            onPointerCancel={() => {
              if (shapeResize || edgeDrag) return
              takePointer()
              gestureRoutes.current = null
              setMarquee(null)
              setPanDrag(null)
              setEdgeDrag(null)
              setDrag(null)
              setSeqDrag(null)
            }}
            onDragOver={(event) => {
              if (!canEdit) return
              event.preventDefault()
              event.dataTransfer.dropEffect = event.dataTransfer.types.includes('text/scofen-element')
                ? 'link'
                : 'copy'
            }}
            onDrop={handleCanvasDrop}
          >
            <defs>
              <pattern id="authoring-grid" width={authoring.gridSize} height={authoring.gridSize} patternUnits="userSpaceOnUse" data-export="omit">
                <path d={`M ${authoring.gridSize} 0 H 0 V ${authoring.gridSize}`} fill="none" stroke="#8495a9" strokeOpacity=".3" strokeWidth=".5" />
              </pattern>
              {CANVAS_GRADIENTS.map((g) => (
                <linearGradient key={g.id} id={g.id}
                  x1="0" y1="0" x2={g.vertical ? '0' : '1'} y2={g.vertical ? '1' : '0'}>
                  <stop offset="0%" stopColor={g.from} />
                  <stop offset="100%" stopColor={g.to} />
                </linearGradient>
              ))}
            </defs>
            {authoring.gridVisible && <rect x={0} y={0} width={canvas.maxX} height={canvas.maxY} fill="url(#authoring-grid)" pointerEvents="none" data-authoring-grid="true" data-export="omit" />}
            {diagramFrame ? (
              <g
                className={`diagram-frame${toolboxTab === 'styles' && !selectedId && !selectedRelationId ? ' frame-focused' : ''}`}
                pointerEvents="none"
                data-frame="true"
                data-frame-fixed={savedFrame ? 'true' : undefined}
                data-frame-title={diagramFrame.name}
              >
                <rect
                  x={diagramFrame.x}
                  y={diagramFrame.y}
                  width={diagramFrame.w}
                  height={diagramFrame.h}
                  fill={CANVAS_PAPER}
                  stroke={diagramFrame.border}
                  strokeWidth={diagramFrame.borderW}
                />
                {framePanHandle(diagramFrame)}
                {/* 首页标签可点：选中图框并切到「样式」页签，标题与配色可直接编辑。 */}
                <path
                  d={`M ${diagramFrame.x} ${diagramFrame.y} H ${diagramFrame.x + diagramFrame.headerW - diagramFrame.notch} L ${diagramFrame.x + diagramFrame.headerW} ${diagramFrame.y + diagramFrame.headerH} H ${diagramFrame.x} Z`}
                  fill={diagramFrame.kindColor}
                  fillOpacity={0.1}
                  stroke={diagramFrame.border}
                  strokeWidth={diagramFrame.borderW}
                  strokeLinejoin="round"
                  pointerEvents="all"
                  data-frame-header="true"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    selectCanvasPicks([])
                    setToolboxTab('styles')
                    say('已选中图框，可在「样式」页签调整')
                  }}
                />
                <SvgTextLines lines={diagramFrame.kindCaption.lines} step={diagramFrame.kindCaption.step}
                  x={diagramFrame.x + 12}
                  y={diagramFrame.y + 6 + diagramFrame.kindCaption.step / 2}
                  dominantBaseline="central"
                  fontSize={diagramFrame.kindSize}
                  fontWeight={700}
                  fill={diagramFrame.kindColor}
                />
                <SvgTextLines lines={diagramFrame.caption.lines} step={diagramFrame.caption.step}
                  x={diagramFrame.x + 12}
                  y={diagramFrame.y + 6 + diagramFrame.kindCaption.height + diagramFrame.caption.step / 2}
                  dominantBaseline="central"
                  fontSize={diagramFrame.nameSize}
                  fontWeight={700}
                  fill={diagramFrame.titleColor}
                />
              </g>
            ) : null}
            {portLinks.map((link) => {
              const route = renderedRoutes.get(link.id)
              return route && passesLegend(link.sourceId) && passesLegend(link.targetId) && <polyline
                key={link.id}
                data-port-leader={link.targetId}
                points={route.map(({ x, y }) => x + ',' + y).join(' ')}
                fill="none"
                stroke="#9aa5b1"
                strokeWidth={1.2}
                strokeDasharray="2 2"
                pointerEvents="none"
              />
            })}
            {seqLayout?.frame ? renderSeqFrame(seqLayout.frame) : null}
            {seqLayout?.fragments.filter(fragment => passesLegend(fragment.element.id)).map(renderSeqFragment)}
            {positions.map((position) => {
              const id = position.element.id
              if (!passesLegend(id) || seqLayout?.frame?.element.id === id || seqFragmentIds.has(id)) return null
              return <CanvasNode key={id} position={position} render={renderNode}
                selected={!activeInstanceId && selectedId === id} multiSelected={canvasPicks.length > 1 && selectionSet.has(id)}
                isLinkSource={relationSource === id} dragging={moving?.elementId === id}
                interfaceNamePlacement={interfaceNamePlacements.get(id) ?? 'below'} />
            })}
            {notationInstances.filter(({ position }) => passesLegend(position.element.id)).map(({ id, position }) =>
              <DiagramNotationInstance key={id} id={id} position={position} selected={activeInstanceId === id}
                label={pick('引用图形', 'Reference symbol') + ' · ' + position.element.name}
                resizeLabel={pick('调整引用图形尺寸', 'Resize reference symbol')}
                canMove={canEditCanvas && !busy && position.style.positionLocked !== 'on'}
                bounds={canvas} toPoint={toSvgPoint} layout={fitSymbol} onSelect={() => selectInstance(id, position.element.id)}
                onCommit={({ x, y, w, h }) => void saveCanvasMove('MOVE_NOTATION_INSTANCE', { id, x, y, width: w, height: h }, {})}
                render={(shape, selected) => renderDiagramNode(shape, { codeOf, typeInfo, seqLifelineById, childrenByOwner, elementById, sharedStyles: projectStyles.nodes },
                  interfaceNamePlacements.get(shape.element.id) ?? 'below', { selected })} />)}
            {!!libraryTraceTargets.length && <LibraryTraceOverlay
              targets={libraryTraceTargets.filter(item => passesLegend(item.trace.localElementId))}
              label={pick('打开共享库基线', 'Open library baseline')} />}
            {laneLayout === 'grid' && <SwimlaneGrid positions={positions.filter(({ element }) => passesLegend(element.id))} />}
            {seqLayout?.activations.filter(activation => passesLegend(activation.lifelineId)).map(renderSeqActivation)}
            {seqDrag?.moved && seqLayout?.messages[seqDrag.targetIndex] && (
              <g className="seq-drop-marker" pointerEvents="none">
                <rect
                  x={seqLayout.box.left}
                  y={seqLayout.messages[seqDrag.targetIndex].y - SEQ_ROW_PITCH / 2 + 3}
                  width={Math.max(80, seqLayout.box.right - seqLayout.box.left)}
                  height={SEQ_ROW_PITCH - 6}
                  rx={4}
                  fill="#1890ff"
                  opacity={0.08}
                />
                <line
                  x1={seqLayout.box.left}
                  y1={seqLayout.messages[seqDrag.targetIndex].y - SEQ_ROW_PITCH / 2}
                  x2={seqLayout.box.right}
                  y2={seqLayout.messages[seqDrag.targetIndex].y - SEQ_ROW_PITCH / 2}
                  stroke="#1890ff"
                  strokeWidth={1.6}
                  strokeDasharray="7 4"
                />
                <text
                  x={seqLayout.box.left + 6}
                  y={seqLayout.messages[seqDrag.targetIndex].y - SEQ_ROW_PITCH / 2 - 5}
                  className="seq-drop-label"
                >
                  {t('放到第 {index} 条', { index: seqDrag.targetIndex + 1 })}
                </text>
              </g>
            )}
            {seqLayout?.messages.filter(message => legendAllowsRelation(message.relation)).map(renderSeqMessage)}
            {positions.length === 0 && (
              <text x={clampedPan.x + viewWidth / 2} y={clampedPan.y + viewHeight / 2}
                textAnchor="middle" className="empty" pointerEvents="none" data-export="omit">
                {activeDiagramObj
                  ? t('当前图暂无元素')
                  : t('未打开图 · 项目共 {count} 个元素，规模过大不再铺开总览', { count: projectElements.length })}
              </text>
            )}
            {visibleRelations.map((relation) => {
              if (!legendAllowsRelation(relation)) return null
              const route = renderedRoutes.get(relation.id)
              const from = basePositionById.get(relation.sourceId)?.element
              const to = basePositionById.get(relation.targetId)?.element
              const source = routingById.get(relation.sourceId)
              const target = routingById.get(relation.targetId)
              if (!route || route.length < 2 || !from || !to || !source || !target) return null
              return <CanvasEdge key={relation.id} relation={relation} route={route} from={from} to={to}
                labelPosition={baseRoutes.routes.get(relation.id) === route ? labelPositions.get(relation.id) : undefined}
                source={source} target={target} selected={relationSelectionSet.has(relation.id)}
                primary={selectedRelationId === relation.id} render={renderEdge} />
            })}
            {resizeNode && (() => {
              const { element, x, y, w, h, compartments } = resizeNode
              const size = pixelsToUnits(9)
              const handles = compartments ? RESIZE_HANDLES.filter(handle => handle.y === 0) : RESIZE_HANDLES
              const hint = compartments ? pick('拖动调整宽度', 'Drag to resize width')
                : pick('拖动调整大小 · Shift + 拖动角点保持比例', 'Drag to resize · Shift-drag a corner to preserve proportions')
              return <g data-export="omit" data-resize-for={element.id} className="node-resize-handles">
                <rect x={x} y={y} width={w} height={h} className="node-resize-outline" vectorEffect="non-scaling-stroke" />
                {handles.map(handle => (
                  <rect key={handle.key} data-resize-handle={handle.key} className="node-resize-handle"
                    x={x + w * (handle.x + 1) / 2 - size / 2} y={y + h * (handle.y + 1) / 2 - size / 2}
                    width={size} height={size} vectorEffect="non-scaling-stroke" style={{ cursor: handle.cursor }}
                    onPointerDown={event => startShapeResize(event, element.id, handle)}>
                    <title>{hint}</title>
                  </rect>
                ))}
              </g>
            })()}
              {relationTool && relationSource && positions.filter(item =>
                item.element.id !== relationSource && !item.compartmentRow && relationTargetAllowed(item.element.id)).map(item =>
                <rect key={'legal-target-' + item.element.id} x={item.x - 3} y={item.y - 3}
                  width={item.w + 6} height={item.h + 6} rx={5} fill="none" stroke="#12866f"
                  strokeDasharray="4 4" vectorEffect="non-scaling-stroke" pointerEvents="none" data-export="omit" />)}
              {drag?.guides?.map(({ axis, at, start, end }) => (
                <line key={axis} data-alignment-guide={axis} data-export="omit" pointerEvents="none"
                  x1={axis === 'x' ? at : start} x2={axis === 'x' ? at : end}
                  y1={axis === 'y' ? at : start} y2={axis === 'y' ? at : end}
                  stroke="var(--accent-text)" strokeWidth={1.25} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
              ))}
              {marquee && (
              <rect
                x={Math.min(marquee.startX, marquee.x)}
                y={Math.min(marquee.startY, marquee.y)}
                width={Math.abs(marquee.x - marquee.startX)}
                height={Math.abs(marquee.y - marquee.startY)}
                fill="#1890ff"
                fillOpacity={0.08}
                stroke="#1890ff"
                strokeWidth={1}
                strokeDasharray="5 3"
                pointerEvents="none"
                data-marquee="true"
                data-export="omit"
              />
            )}
          </svg>
          {nodeShortcuts && (
            <div className="node-quick-actions" role="group" aria-label={t('图形快捷操作')}
              data-element-id={nodeShortcuts.id}
              style={{ left: nodeShortcuts.left, bottom: nodeShortcuts.bottom, width: nodeShortcuts.width, height: nodeShortcuts.height }}>
              {nodeShortcuts.canAdd && (
                <button type="button" className="node-quick-add" title={t('添加子元素')} aria-label={t('添加子元素')}
                  aria-expanded={quickMenu?.mode === 'child' && quickMenu.targetId === nodeShortcuts.id}
                  onClick={event => openQuickMenu(event, nodeShortcuts.id, 'child')}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12" /></svg>
                </button>
              )}
              {nodeShortcuts.canConnect && (
                <button type="button" className="node-quick-connect" title={t('从此图形创建连线')} aria-label={t('从此图形创建连线')}
                  aria-expanded={quickMenu?.mode === 'relation' && quickMenu.targetId === nodeShortcuts.id}
                  onClick={event => openQuickMenu(event, nodeShortcuts.id, 'relation')}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 15h5V6h7m-3-3 3 3-3 3" /></svg>
                </button>
              )}
            </div>
          )}
          {activeDiagramObj && positions.length > 0 && (
            minimapOpen ? (
              <div className="minimap" aria-label={t('小地图')}>
                <div className="minimap-head">
                  <span>{t('小地图')}</span>
                  <button
                    type="button"
                    className="minimap-close"
                    title={t('关闭小地图')}
                    aria-label={t('关闭小地图')}
                    onClick={() => setMinimapOpen(false)}
                  >×</button>
                </div>
                <svg
                  ref={minimapRef}
                  viewBox={minimapViewBox}
                  preserveAspectRatio="xMidYMid meet"
                  onPointerDown={(event) => {
                    event.stopPropagation()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    minimapDragRef.current = true
                    minimapJump(event.clientX, event.clientY)
                  }}
                  onPointerMove={(event) => {
                    if (minimapDragRef.current) {
                      minimapJump(event.clientX, event.clientY)
                    }
                  }}
                  onPointerUp={() => { minimapDragRef.current = false }}
                  onPointerCancel={() => { minimapDragRef.current = false }}
                >
                  {positions.map((item) => (
                    <rect
                      key={item.element.id}
                      x={item.x}
                      y={item.y}
                      width={item.w}
                      height={item.h}
                      className={`minimap-node${isBackdropShape(shapeOf(item.element.type)) ? ' backdrop' : ''}${selectionSet.has(item.element.id) ? ' selected' : ''}`}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  <rect
                    className="minimap-view"
                    x={clampedPan.x}
                    y={clampedPan.y}
                    width={viewWidth}
                    height={viewHeight}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              </div>
            ) : (
              <button
                type="button"
                className="minimap-reopen"
                title={t('打开小地图')}
                aria-label={t('打开小地图')}
                onClick={() => setMinimapOpen(true)}
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                  <rect x="8.5" y="7.5" width="5" height="4.5" rx="0.8" fill="currentColor" stroke="none" />
                </svg>
              </button>
            )
          )}
          </>
          )}
          </>}
        </main>
      </div>

      {bottomDockOpen && !noAccessibleProjects && (
        <section className="bottom-dock" aria-label={t('校验与追溯')}>
          <div className="bd-head">
            <div className="bd-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={bottomDockTab === 'problems'}
                className={`bd-tab ${bottomDockTab === 'problems' ? 'active' : ''}`}
                onClick={() => setBottomDockTab('problems')}
              >
                {t('校验问题')}
                {totalProblems > 0 && <span className="bd-tab-count">{totalProblems}</span>}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bottomDockTab === 'coverage'}
                className={`bd-tab ${bottomDockTab === 'coverage' ? 'active' : ''}`}
                onClick={() => setBottomDockTab('coverage')}
              >
                {t('需求覆盖')}
                {coverageSummary.total > 0 && <span className="bd-tab-count">{coverageSummary.total}</span>}
              </button>
            </div>
            <div className="bd-actions">
              {bottomDockTab === 'problems' ? (
                <div className="bd-filter" role="group" aria-label={t('按严重度筛选')}>
                  <button type="button" className={`bd-chip ${problemFilter === 'all' ? 'active' : ''}`} onClick={() => setProblemFilter('all')}>{t('全部')} {totalProblems}</button>
                  <button type="button" className={`bd-chip err ${problemFilter === 'error' ? 'active' : ''}`} onClick={() => setProblemFilter('error')}>{t('错误')} {validationCounts.error}</button>
                  <button type="button" className={`bd-chip warn ${problemFilter === 'warning' ? 'active' : ''}`} onClick={() => setProblemFilter('warning')}>{t('警告')} {validationCounts.warning}</button>
                </div>
              ) : (
                <div className="bd-filter" role="group" aria-label={t('按覆盖筛选')}>
                  <button type="button" className={`bd-chip ${coverageFilter === 'all' ? 'active' : ''}`} onClick={() => setCoverageFilter('all')}>{t('全部')}</button>
                  <button type="button" className={`bd-chip warn ${coverageFilter === 'unsatisfied' ? 'active' : ''}`} onClick={() => setCoverageFilter('unsatisfied')}>{t('未满足')}</button>
                  <button type="button" className={`bd-chip warn ${coverageFilter === 'unverified' ? 'active' : ''}`} onClick={() => setCoverageFilter('unverified')}>{t('未验证')}</button>
                  <button type="button" className={`bd-chip err ${coverageFilter === 'uncovered' ? 'active' : ''}`} onClick={() => setCoverageFilter('uncovered')}>{t('有缺口')}</button>
                </div>
              )}
              <button type="button" className="bd-icon" title={t('重新校验')} disabled={validationLoading} onClick={() => void loadValidation()}>⟳</button>
              <button type="button" className="bd-icon" title={t('收起面板')} onClick={() => setBottomDockOpen(false)}>▾</button>
            </div>
          </div>

          <div className="bd-body">
            {validationError ? (
              <div className="bd-empty err">{t('校验加载失败：{error}', { error: validationError })}</div>
            ) : bottomDockTab === 'problems' ? (
              filteredProblems.length === 0 ? (
                <div className={`bd-empty ${totalProblems === 0 && !validationLoading ? 'ok' : ''}`}>
                  {validationLoading
                    ? t('正在校验…')
                    : totalProblems === 0
                      ? t('模型校验通过，没有发现问题')
                      : t('当前筛选下没有问题')}
                </div>
              ) : (
                <ul className="problem-list">
                  {filteredProblems.map((issue, index) => (
                    <li key={`${issue.code}-${issue.targetId}-${index}`}>
                      <button type="button" className={`problem-row ${issue.severity}`} title={issue.message} onClick={() => locateProblem(issue)}>
                        <span className={`problem-sev ${issue.severity}`} aria-hidden="true">
                          {issue.severity === 'error' ? '✕' : issue.severity === 'warning' ? '⚠' : 'ℹ'}
                        </span>
                        <span className="problem-msg">{issue.message}</span>
                        <span className="problem-target">{issue.targetType === 'diagram' ? t('图') : t('元素')} · {issue.targetName}</span>
                        <span className="problem-go" aria-hidden="true">→</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <div className="coverage-wrap">
                <table className="coverage-table">
                  <thead>
                    <tr>
                      <th className="cov-req">{t('需求')}</th>
                      <th className="cov-col">{t('满足 satisfy')}</th>
                      <th className="cov-col">{t('验证 verify')}</th>
                      <th className="cov-state">{t('状态')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCoverage.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`bd-empty ${coverageSummary.total === 0 && !validationLoading ? 'ok' : ''}`}>
                          {validationLoading
                            ? t('正在校验…')
                            : coverageSummary.total === 0
                              ? t('模型中没有需求元素')
                              : t('当前筛选下没有需求')}
                        </td>
                      </tr>
                    ) : filteredCoverage.map((item) => (
                      <tr key={item.id} className={!item.satisfied || !item.verified ? 'gap' : ''}>
                        <td className="cov-req">
                          <button type="button" className="cov-link" onClick={() => locateCoverageRef(item.id, item.name)}>{item.name}</button>
                        </td>
                        <td className="cov-col">
                          {item.satisfied ? (
                            <span className="cov-refs">
                              {item.satisfiedBy.map((ref) => (
                                <button key={ref.id} type="button" className="cov-ref sat" onClick={() => locateCoverageRef(ref.id, ref.name)}>{ref.name}</button>
                              ))}
                            </span>
                          ) : <span className="cov-none">{t('未满足')}</span>}
                        </td>
                        <td className="cov-col">
                          {item.verified ? (
                            <span className="cov-refs">
                              {item.verifiedBy.map((ref) => (
                                <button key={ref.id} type="button" className="cov-ref ver" onClick={() => locateCoverageRef(ref.id, ref.name)}>{ref.name}</button>
                              ))}
                            </span>
                          ) : <span className="cov-none">{t('未验证')}</span>}
                        </td>
                        <td className="cov-state">
                          <span className={`cov-badge ${item.satisfied && item.verified ? 'full' : item.satisfied || item.verified ? 'partial' : 'none'}`}>
                            {item.satisfied && item.verified ? t('已覆盖') : item.satisfied || item.verified ? t('部分') : t('缺口')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {bottomDockTab === 'coverage' && !validationError && coverageSummary.total > 0 && (
            <div className="bd-foot">
              <span className="cov-stat">{t('需求 {n}', { n: coverageSummary.total })}</span>
              <span className="cov-stat sat">{t('满足 {n}/{total}', { n: coverageSummary.satisfied, total: coverageSummary.total })}</span>
              <span className="cov-stat ver">{t('验证 {n}/{total}', { n: coverageSummary.verified, total: coverageSummary.total })}</span>
              <span className="cov-stat full">{t('全覆盖 {n}/{total}', { n: coverageSummary.fullyCovered, total: coverageSummary.total })}</span>
              <span className="cov-bar" aria-hidden="true">
                <span className="cov-bar-fill" style={{ width: `${coverageSummary.total ? Math.round(coverageSummary.fullyCovered / coverageSummary.total * 100) : 0}%` }} />
              </span>
            </div>
          )}
        </section>
      )}

      <footer className="statusbar">
        {noAccessibleProjects ? <div className="sb-group sb-left">
          <span className="sb-item">{pick('示例预览不会在工作空间中创建项目', 'Previewing examples does not create a workspace project.')}</span>
        </div> : <>
        {sharedStyleError && <span role="alert" title={sharedStyleError}>共享样式加载失败</span>}
        <div className="sb-group sb-left">
          <span className="sb-item sb-selected">
            <span className="sb-dot" data-kind={selectedDiagram ? 'diagram' : selectedRelation ? 'relation' : selected ? 'element' : 'none'} aria-hidden="true" />
            {selectedDiagram
              ? `${t('图')} · ${selectedDiagram.name}`
              : selected
                ? `${typeLabel(selected.type)} · ${selected.name}${selectionNotation ? ` · ${Math.round(selectionNotation.x)}, ${Math.round(selectionNotation.y)}` : ''}`
                : selectedRelation
                  ? `${t('关系')} · ${relationLabel(selectedRelation.type)}`
                  : t('未选择对象')}
          </span>
          <span className="sb-item sb-message">{t(message.key, message.vars)}</span>
        </div>
        <div className="sb-group sb-right">
          <button
            type="button"
            className={`sb-problems${validationCounts.error > 0 ? ' has-error' : validationCounts.warning > 0 ? ' has-warning' : ' clean'}${bottomDockOpen ? ' active' : ''}`}
            title={t('校验问题面板')}
            onClick={() => (bottomDockOpen ? setBottomDockOpen(false) : openBottomDock('problems'))}
          >
            {validationCurrent && validationCounts.error > 0 && <span className="sb-badge err">✕ {validationCounts.error}</span>}
            {validationCurrent && validationCounts.warning > 0 && <span className="sb-badge warn">⚠ {validationCounts.warning}</span>}
            {validationCurrent && validationCounts.info > 0 && <span className="sb-badge">ⓘ {validationCounts.info}</span>}
            {validationCurrent && totalProblems === 0 && <span className="sb-badge ok">✓ {t('校验通过')} · rev {model.revision}</span>}
            {!validationCurrent && <span className="sb-badge">{validationError
              ? pick('校验请求失败', 'Validation failed')
              : validationLoading ? pick('校验中…', 'Validating…') : pick('校验待更新', 'Validation pending')}</span>}
          </button>
          {relationTool && (
            <span className="sb-item link-status">
              {t('连线 «{relation}» · {hint} · Esc 退出', {
                relation: activeSeqTool ? pick(activeSeqTool.label, activeSeqTool.labelEn) : relationLabel(relationTool),
                hint: activeSeqTool?.self
                  ? t('点击一条生命线即可建出给自己的消息')
                  : relationSource ? t('点击终点元素') : t('点击起点元素'),
              })}
            </span>
          )}
          <span className="sb-item">
            {t('{elements} 元素 · {relations} 关系 · {diagrams} 图', {
              elements: model.elements.length,
              relations: model.relationships.length,
              diagrams: model.diagrams.length,
            })}
          </span>
          <span className="sb-item">rev {health?.revision ?? model.revision}</span>
          <span className={`sb-item sb-online ${health?.status === 'UP' ? 'up' : ''}`}>
            {health?.status === 'UP' ? t('在线') : t('未连接')}
          </span>
        </div>
        </>}
      </footer>

      {menu && (
        <div
          className={menuReference ? 'context-menu reference-menu' : 'context-menu'}
          ref={contextMenuRef}
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="menu-title">
            {menuDiagram && <DiagramIcon code={menuDiagram.kind} size={16} />}
            {menuRelation && <RelationIcon code={menuRelation.type} size={16} />}
            {menuElement && <TypeIcon code={codeOf(menuElement.type)} size={16} />}
            {menuTarget?.kind === 'root' && projectRoot && <TypeIcon code="Model" size={16} />}
            {menuReferenceDetails && menuReferenceDetails.icon}
            <span>{menuDiagram
              ? menuDiagram.name
              : menuRelation
                ? (menuRelation.name?.trim() || relationLabel(menuRelation.type))
                : menuElement
                  ? menuElement.name
                  : menuTarget?.kind === 'reference'
                    ? menuReferenceDetails?.name ?? t('引用目标')
                    : t(menuTab ? '标签页' : '项目根')}</span>
          </div>
          {(menuElement || menuDiagram || menuTarget?.kind === 'root') && <>
            {(menuElement && !isProjectRoot(menuElement) || menuDiagram || menu?.fromCanvas && selectionSet.size > 0) &&
              <button type="button" onClick={() => copySelection(menuDiagram ? { diagramId: menuDiagram.id, canvas: false }
                : { elementId: menuElement?.id, canvas: menu?.fromCanvas })}>
                {pick('复制模型 / 图形', 'Copy model / symbols')}
              </button>}
            <button type="button" disabled={!canEdit || busy || !clipboard || !!menu?.fromCanvas && !canEditCanvas}
              onClick={() => pasteClipboard({ canvas: menu?.fromCanvas ?? false,
                ownerId: menu?.fromCanvas ? undefined : menuElement ? namespaceHostId(menuElement.id) : menuDiagram?.ownerId ?? projectRootId,
                point: menu?.fromCanvas && menuTarget?.kind === 'root' ? toSvgPoint(menu.x, menu.y) : undefined })}>
              {pick('粘贴为副本', 'Paste as clone')}
            </button>
            {menu?.fromCanvas && <button type="button" disabled={!canEditCanvas || busy || !clipboard}
              onClick={() => pasteClipboard({ canvas: true, reference: true,
                point: menuTarget?.kind === 'root' ? toSvgPoint(menu.x, menu.y) : undefined })}>
              {pick('粘贴为引用图形', 'Paste reference symbols')}
            </button>}
          </>}
          {menuTab && <>
            {menuTab.kind === 'diagram' && <button type="button" onClick={() => {
              setTabs(previous => togglePin(previous, menuTab))
              setMenu(null)
            }}>{t(menuTab.pinned ? '取消固定标签' : '固定标签')}</button>}
            <button type="button" disabled={menuTab.pinned} onClick={() => { closeTab(menuTab); setMenu(null) }}>{t('关闭标签')}</button>
            <button type="button" onClick={() => { closeOtherTabs(menuTab); setMenu(null) }}>{t('关闭其他标签')}</button>
            <button type="button" onClick={() => { closeOtherTabs(); setMenu(null) }}>{t('关闭全部标签')}</button>
          </>}
          {menuTarget?.kind === 'element' && (
            <>
              {menu?.fromCanvas && <>
                {menuElement && canAddInstance(menuElement) && <button type="button" disabled={!canEditCanvas || busy} onClick={() => {
                  setMenu(null)
                  void addInstance(menuTarget.id)
                }}>{pick('添加引用图形', 'Add reference symbol')}</button>}
                <button type="button" disabled={!canEditCanvas} onClick={() => {
                  setRelatedDialog({ id: menuTarget.id, type: '', direction: 'both', depth: 1, local: false })
                  setMenu(null)
                }}>{pick('显示相关元素…', 'Display related elements…')}</button>
                <button type="button" disabled={!canEditCanvas} onClick={() => {
                  removeFromDiagram([{ kind: 'element', id: menuTarget.id }]); setMenu(null)
                }}>{pick('从当前图移除图形', 'Remove symbol from diagram')}</button>
                <button type="button" disabled={!canEditCanvas} onClick={() => setPositionLock(menuTarget.id)}>
                  {model.notations.find(item => item.diagramId === activeDiagramId && item.elementId === menuTarget.id && !isNotationInstance(item.id))?.style?.positionLocked === 'on'
                    ? pick('解除图元固定', 'Unlock position') : pick('固定图元位置', 'Lock position')}
                </button>
              </>}
              <button type="button" onClick={() => openCreate(menuElement!.id)}>{t('新建子元素…')}</button>
              <button type="button" onClick={() => openDiagramDialog(menuElement!.id)}>{t('在此新建图…')}</button>
              <div className="menu-section">{t('表格与矩阵')}</div>
              {TABLE_VIEWS.map((item) => (
                <button type="button" key={item.id} onClick={() => openTableView(item.id)}>{t(item.label)}</button>
              ))}
              {isDiagramType(menuElement!) && (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null)
                    void openOrCreateDiagramOfType(menuElement!.id)
                  }}
                >{t('用此类型新建图')}</button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedId(menuElement!.id)
                  setSelectedRelationId(null)
                  setSelectedDiagramId(null)
                  setMenu(null)
                  window.setTimeout(() => openNameDialogRef.current(), 30)
                }}
              >{t('重命名')}</button>
              {!menuInDiagram && menuTypeAllowed && activeDiagramId && (
                <button type="button" onClick={() => void addToCurrentDiagram(menuElement!.id)}>{t('加入当前图')}</button>
              )}
              {menuInDiagram && (
                <button type="button" onClick={() => locateInDiagram(menuElement!.id)}>{t('在图中定位')}</button>
              )}
              <button
                type="button"
                onClick={() => { selectOnTree({ kind: 'element', id: menuElement!.id }); setMenu(null) }}
              >{t('树上高亮')}</button>
              {menuInDiagram && (
                <button
                  type="button"
                  onClick={(event) => openQuickMenu(event, menuElement!.id, 'relation')}
                >{t('快捷创建关系…')}</button>
              )}
              {isProjectRoot(menuElement) ? (
                <button type="button" className="disabled-hint" disabled title={t('项目根节点不可删除')}>
                  {t('项目根节点 · 不可删除')}
                </button>
              ) : extensionRootIds.has(menuElement!.id) ? (
                // 通用扩展包随项目提供，服务端也会拒绝删除：这里直接给出不可用提示。
                <button
                  type="button"
                  className="disabled-hint"
                  disabled
                  title={t('通用扩展包：SysML / UML 的元类与构造型随项目提供')}
                >
                  {t('通用扩展包 · 不可删除')}
                </button>
              ) : (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    setDeleteDialog({
                      elementId: menuElement!.id,
                      name: menuElement!.name,
                      count: menuChildCount,
                    })
                    setMenu(null)
                  }}
                >{t('删除')}{menuChildCount > 0 ? t('（含 {count} 个后代）', { count: menuChildCount }) : ''}</button>
              )}
            </>
          )}
          {menuTarget?.kind === 'diagram' && (
            <>
              <button type="button" onClick={() => { activateTreeDiagram(menuDiagram!.id); setMenu(null) }}>{t('在图中定位')}</button>
              <button type="button" onClick={() => { activateTreeDiagram(menuDiagram!.id, 'new'); setMenu(null) }}>{t('在新标签打开')}</button>
              <button
                type="button"
                onClick={() => { selectOnTree({ kind: 'diagram', id: menuDiagram!.id }); setMenu(null) }}
              >{t('树上高亮')}</button>
              <button
                type="button"
                onClick={() => {
                  openDiagramDialog(menuDiagram!.ownerId, menuDiagram!)
                  setMenu(null)
                }}
              >{t('重命名图')}</button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  const id = menuDiagram!.id
                  setMenu(null)
                  void submitDeleteDiagram(id)
                }}
              >{t('删除图')}</button>
            </>
          )}
          {menuTarget?.kind === 'relation' && (
            <>
              {menu?.fromCanvas && <>
                <button type="button" disabled={!canEditCanvas} onClick={() => {
                  removeFromDiagram([{ kind: 'relation', id: menuTarget.id }]); setMenu(null)
                }}>{pick('从当前图隐藏连线', 'Hide path in this diagram')}</button>
                <button type="button" disabled={!canEditCanvas || Boolean(seqLayout)} onClick={() => {
                  void reroute(new Set([menuTarget.id])); setMenu(null)
                }}>{pick('重新自动走线', 'Reroute path')}</button>
              </>}
              <button
                type="button"
                onClick={() => { selectOnTree({ kind: 'relation', id: menuRelation!.id }); setMenu(null) }}
              >{t('树上高亮')}</button>
              <button
                type="button"
                onClick={() => {
                  setSelectedRelationId(menuRelation!.id)
                  setSelectedId(null)
                  setSelectedDiagramId(null)
                  setPropsTab('attrs')
                  setMenu(null)
                }}
              >{t('查看关系属性')}</button>
            </>
          )}
          {menuTarget?.kind === 'reference' && menuReference && menuReferenceDetails && (
            <>
              <button type="button" onClick={() => { selectOnTree(menuReference); setMenu(null) }}>
                {t('树上高亮')}
              </button>
              <button
                type="button"
                className={menuReferenceDiagram ? undefined : 'disabled-hint'}
                disabled={!menuReferenceDiagram}
                title={menuReferenceDiagram ? undefined : t(menuReference.kind === 'relation'
                  ? '该关系尚未出现在任何图中' : '该元素尚未加入任何图，可用右键「加入当前图」')}
                onClick={() => {
                  if (menuReferenceDiagram) focusReferenceInDiagram(menuReference, menuReferenceDiagram)
                  setMenu(null)
                }}
              >{t('画上高亮')}</button>
              {menuTarget.removal && canEdit && (
                <button type="button" className="danger" onClick={() => removeReference(menuTarget.removal!)}>{t('移除')}</button>
              )}
            </>
          )}
          {menuTarget?.kind === 'root' && (
            <>
              <button type="button" onClick={() => openCreate(null)}>{t('在项目根下新建元素…')}</button>
              <button type="button" onClick={() => openDiagramDialog(null)}>{t('在项目根下新建图…')}</button>
              <div className="menu-section">{t('表格与矩阵')}</div>
              {TABLE_VIEWS.map((item) => (
                <button type="button" key={item.id} onClick={() => openTableView(item.id)}>{t(item.label)}</button>
              ))}
            </>
          )}
        </div>
      )}

      {quickMenu && (() => {
        const target = elementById.get(quickMenu.targetId)
        const targetName = target?.name ?? quickMenu.targetId
        return (
          <div
            className="quick-menu"
            ref={quickMenuRef}
            onPointerDown={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div className="menu-title">
              {target && <TypeIcon code={codeOf(target.type)} size={16} />}
              <span>{quickMenu.mode === 'child'
                ? t('为「{name}」添加子元素', { name: targetName })
                : t('以「{name}」为起点', { name: targetName })}</span>
            </div>
            {quickMenu.mode === 'child' ? (
              quickChildGroups.length === 0 ? (
                <div className="quick-menu-empty">{t('该图形不允许再包含子元素')}</div>
              ) : quickChildGroups.flatMap((group) => [
                <div className="menu-section" key={`${group.name}-head`}>{t(group.name)}</div>,
                ...group.items.map((item) => (
                  <button
                    type="button"
                    key={item.code}
                    title={`${item.uml} · ${item.labelEn ?? item.label}`}
                    onClick={() => void createQuickChild(item.code)}
                  >
                    <TypeIcon code={item.code} size={14} />
                    <span>{pick(item.label, item.labelEn)}</span>
                  </button>
                )),
              ])
            ) : (
              relationEntries.length === 0 ? (
                <div className="quick-menu-empty">{t('当前图未开放关系类型')}</div>
              ) : relationEntries.map((rel) => (
                <button
                  type="button"
                  key={rel.code}
                  onClick={() => {
                    activateRelationTool(rel.code)
                    setRelationSource(quickMenu.targetId)
                    setQuickMenu(null)
                    say('起点：{name}；请点击终点元素', { name: targetName })
                  }}
                >
                  <RelationIcon code={rel.code} size={14} />
                  <span>{pick(rel.label, rel.labelEn)}</span>
                </button>
              ))
            )}
          </div>
        )
      })()}

      {/* Ctrl/⌘+K 全局搜索：名称 / 文档 / 标签 / 属性值打分，↑↓ 选择、Enter 跳转 */}
      {searchOpen && (
        <div className="search-overlay" onPointerDown={(event) => { if (event.target === event.currentTarget) closeSearch() }}>
          <div className="search-palette" role="dialog" aria-label={t('全局搜索')} onPointerDown={(event) => event.stopPropagation()}>
            <div className="search-input-row">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="6.8" cy="6.8" r="4.2" /><path d="M10 10l3.6 3.6" />
              </svg>
              <input
                autoFocus
                value={searchQuery}
                spellCheck={false}
                placeholder={t('按名称搜索元素、图、关系…')}
                aria-label={t('全局搜索')}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  const count = searchResults.length
                  if (event.key === 'ArrowDown' && count > 0) {
                    event.preventDefault()
                    setSearchIndex((previous) => (previous + 1) % count)
                  } else if (event.key === 'ArrowUp' && count > 0) {
                    event.preventDefault()
                    setSearchIndex((previous) => (previous - 1 + count) % count)
                  } else if (event.key === 'Enter') {
                    event.preventDefault()
                    const result = searchResults[searchIndex]
                    if (result) {
                      activateSearchResult(result)
                    }
                  }
                }}
              />
              <kbd className="search-esc">Esc</kbd>
            </div>
            <label className="search-scope">查询范围<select aria-label="全局搜索查询范围" value={searchScope} onChange={event => setSearchScope(event.target.value)}>
              <option value="">全项目名称搜索</option>{queryCatalog.queries.map(q => <option key={q.id} value={'q:' + q.id}>{q.name}</option>)}{queryCatalog.collections.map(c => <option key={c.id} value={'c:' + c.id}>智能包 · {c.name}</option>)}
            </select></label>
            {searchScopeError && <p role="alert">{searchScopeError}</p>}
            {searchScopeResult && <p>查询返回 {searchScopeResult.total} 项 · rev {searchScopeResult.revision} · 列表显示前 {SEARCH_MAX_RESULTS} 项</p>}
            <div className="search-results" role="listbox" aria-label={t('搜索结果')}>
              {searchResults.map((result, index) => (
                <button
                  type="button"
                  key={`${result.kind}:${result.id}`}
                  role="option"
                  aria-selected={index === searchIndex}
                  data-search-index={index}
                  className={`search-row${index === searchIndex ? ' active' : ''}`}
                  onMouseEnter={() => setSearchIndex(index)}
                  onClick={() => activateSearchResult(result)}
                >
                  {result.kind === 'diagram'
                    ? <DiagramIcon code={model.diagrams.find((item) => item.id === result.id)?.kind ?? 'bdd'} size={15} />
                    : result.kind === 'relation'
                      ? <RelationIcon code={model.relationships.find((item) => item.id === result.id)?.type ?? 'dependency'} size={15} />
                      : <TypeIcon code={codeOf(elementById.get(result.id)?.type ?? 'BLOCK')} size={15} />}
                  <span className="search-name">{result.name}</span>
                  <span className="search-sub">{result.sub}</span>
                  <span className="search-kind">{t(result.kind === 'diagram' ? '图' : result.kind === 'relation' ? '关系' : '元素')}</span>
                </button>
              ))}
              {searchNeedle && searchResults.length === 0 && (
                <p className="hint search-empty">{t('没有匹配「{keyword}」的模型对象', { keyword: searchQuery.trim() })}</p>
              )}
              {!searchNeedle && searchResults.length === 0 && (
                <p className="hint search-empty">{t('暂无图可快速打开')}</p>
              )}
            </div>
            <div className="search-foot">
              <span><kbd>↑</kbd><kbd>↓</kbd> {t('选择')}</span>
              <span><kbd>Enter</kbd> {t('打开')}</span>
              <span className="search-count">{t('{count} 个结果', { count: searchResults.length })}</span>
            </div>
          </div>
        </div>
      )}

      {/* B4 模型交付报告：iframe srcDoc 预览自包含 HTML，导出即同一份字符串。 */}
      {reportOpen && (
        <div className="report-overlay" onPointerDown={(event) => { if (event.target === event.currentTarget) closeReport() }}>
          <div className="report-shell" role="dialog" aria-label={t('模型交付报告')} onPointerDown={(event) => event.stopPropagation()}>
            <div className="report-bar">
              <div className="report-bar-title">
                <span className="report-bar-mark" aria-hidden="true">▤</span>
                <div className="report-bar-text">
                  <strong>{t('模型交付报告')}</strong>
                  <span className="report-bar-sub">{workspace?.currentProjectName ?? projectRoot?.name ?? t('未命名项目')} · rev {model.revision}</span>
                </div>
              </div>
              <div className="report-bar-actions">
                <button type="button" className="report-btn" onClick={() => void openReport()} title={t('用最新模型与校验数据重新生成')}>↻ {t('刷新')}</button>
                <button type="button" className="report-btn" onClick={printReport} disabled={!reportHtml} title={t('打印 / 另存为 PDF')}>⎙ {t('打印')}</button>
                <button type="button" className="report-btn primary" onClick={exportReportHtml} disabled={!reportHtml} title={t('导出自包含 HTML 文件')}>⇩ {t('导出 HTML')}</button>
                <button type="button" className="report-close" onClick={closeReport} aria-label={t('关闭')}>✕</button>
              </div>
            </div>
            {reportError && <div className="report-error">{t('校验数据加载失败：{error}', { error: reportError })}</div>}
            <div className="report-body">
              {reportHtml
                ? <iframe ref={reportFrameRef} className="report-frame" title={t('模型交付报告')} srcDoc={reportHtml} />
                : reportError
                  ? <div className="report-loading">{t('报告生成失败，请点「刷新」重试。')}</div>
                  : <div className="report-loading"><span className="report-spinner" aria-hidden="true" />{t('正在装配报告…')}</div>}
            </div>
          </div>
        </div>
      )}

      {projectPanel && <ProjectPanel onRepairPort={(id, type) =>
        runCommand('UPDATE_PROPERTY', { id, key: 'type', value: type })} currentUser={session.user.username} key={`${activeProjectId}/${projectPanel.link?.baseline ?? ''}`}
        project={activeProjectId} name={selectedProject?.name ?? projectRoot?.name ?? ''} model={model}
        target={projectPanel.link?.target ?? selectedProjectTarget} link={projectPanel.link} section={projectPanel.section}
        diagramContext={{ codeOf, typeInfo, nodeSize, frameDefaultOpen, projectStyles }}
        overview={overview} validation={validationReport} onRefresh={refreshProjectWorkflow}
        onClose={() => setProjectPanel(null)} onLocate={target => { locateProjectObject(target); setProjectPanel(null) }} />}
      {requirementImportOpen && canImport && projectRootId && <RequirementImportPanel key={activeProjectId}
        project={activeProjectId} revision={model.revision} rootId={projectRootId}
        packages={projectElements.filter(element => element.type.toLowerCase() === 'package')}
        onClose={() => setRequirementImportOpen(false)} onCommitted={refresh} />}

      {/* 属性编辑弹框：行尾「⋯」打开，控件由元属性的值类型决定 */}
      {propDialogSpec && propDialogSpec.editable && canEdit && (
        <div className="modal-overlay" onPointerDown={closePropDialog}>
          <div className="modal prop-dialog" role="dialog" aria-labelledby="property-dialog-title"
            onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title" id="property-dialog-title">
              <span className="prop-dlg-mark" aria-hidden="true">⋯</span>
              {t('编辑属性 · {label}', { label: pick(propDialogSpec.label, propDialogSpec.labelEn) })}
            </h2>
            <p className="modal-sub">
              {t('{metaclass} · {umlName} · {spec}', {
                metaclass: pick(propDialogSpec.metaclassLabel, propDialogSpec.metaclassLabelEn),
                umlName: propDialogSpec.umlName,
                spec: propDialogSpec.spec,
              })}
            </p>
            <div className="prop-dlg-meta">
              <span>{t('值类型 {kind}', { kind: propDialogSpec.kind })}</span>
              <code>{propDialogSpec.key}</code>
              {propDialogLive(propDialogSpec) && <span className="prop-dlg-live">{t('即时生效')}</span>}
            </div>
            {renderPropDialogEditor(propDialogSpec)}
            <div className="modal-actions">
              {propDialogLive(propDialogSpec)
                ? <button type="button" className="primary" onClick={closePropDialog}>{t('完成')}</button>
                : <button type="button" onClick={closePropDialog}>{t('取消')}</button>}
              {propertyText(propDialogSpec).trim() !== '' && propDialogSpec.key !== 'name' && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => clearPropValue(propDialogSpec)}
                >{t('清除值')}</button>
              )}
              {!propDialogLive(propDialogSpec) && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => applyPropDraft(propDialogSpec)}
                >{t('应用')}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteProjectTarget && (
        <div className="modal-overlay" onPointerDown={() => setDeleteProjectTarget(null)}>
          <div className="modal" role="alertdialog" onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title">
              <TypeIcon code="PACKAGE" size={18} />
              {t('删除项目')}
            </h2>
            <p className="modal-sub">{t('删除后该项目目录项与落库快照一并移除，不可恢复。')}</p>
            <div className="danger-target">
              <TypeIcon code="PACKAGE" size={16} />
              <strong>{deleteProjectTarget.name}</strong>
              <span>{deleteProjectTarget.description || deleteProjectTarget.status}</span>
            </div>
            {deleteProjectTarget.id === activeProjectId && (
              <p className="hint">{t('这是当前编辑项目，删除后会切换到目录里的第一个项目。')}</p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setDeleteProjectTarget(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary danger"
                data-confirm="delete-project"
                disabled={busy}
                onClick={() => void confirmDeleteProject()}
              >{t('永久删除')}</button>
            </div>
          </div>
        </div>
      )}

      {sampleBrowser && sampleView(true)}
      {newProjectDialog && (
        <div className="modal-overlay" onPointerDown={() => { if (!busy) setNewProjectDialog(false) }}>
          <form className="modal project-create" role="dialog" aria-modal="true" aria-label={t('新建项目')}
            onSubmit={event => { event.preventDefault(); void submitNewProject() }}
            onKeyDown={event => {
              event.stopPropagation()
              if (event.key === 'Escape' && !busy) setNewProjectDialog(false)
            }}
            onPointerDown={event => event.stopPropagation()}>
            <h2 className="modal-title">
              <TypeIcon code="PACKAGE" size={18} />
              {t('新建项目')}
            </h2>
            <div className="project-source">
              <span>{projectSample ? pick('示例来源', 'Example') : pick('空白项目', 'Blank project')}</span>
              {projectSample && <strong>{projectSample.sample.name}</strong>}
              <button type="button" disabled={busy} onClick={openSamples}>{projectSample ? pick('更换示例', 'Change') : pick('浏览示例', 'Browse examples')}</button>
              {projectSample && <button type="button" disabled={busy} onClick={() => { setProjectSample(undefined); setProjectError('') }}>{pick('改为空白', 'Use blank')}</button>}
            </div>
            <label className="field">
              <span>{t('所属空间')}</span>
              <select value={newProjectSpace} disabled={busy} onChange={(event) => {
                if (projectSample && newProjectName === suggestSampleName(projectSample.sample, newProjectSpace)) {
                  setNewProjectName(suggestSampleName(projectSample.sample, event.target.value))
                }
                setNewProjectSpace(event.target.value)
                setProjectError('')
              }}>
                {(workspace?.spaces ?? []).map((space) => (
                  <option key={space.code} value={space.code}>{space.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('项目名称')}</span>
              <input
                autoFocus disabled={busy} maxLength={80} value={newProjectName}
                onChange={(event) => { setNewProjectName(event.target.value); setProjectError('') }}
                placeholder={t('例如：制动系统模型')}
              />
            </label>
            <label className="field">
              <span>{t('描述（可选）')}</span>
              <input
                disabled={busy} maxLength={1024} value={newProjectDesc}
                onChange={(event) => setNewProjectDesc(event.target.value)}
                placeholder={t('一句话说明项目范围')}
              />
            </label>
            {projectError && <p role="alert" className="project-error">{projectError}</p>}
            <div className="modal-actions">
              <button type="button" disabled={busy} onClick={() => setNewProjectDialog(false)}>{t('取消')}</button>
              <button type="submit" className="primary" disabled={busy || !newProjectName.trim()}>
                {projectSample ? pick('创建并打开副本', 'Create and open copy') : t('创建')}
              </button>
            </div>
          </form>
        </div>
      )}

      {simulateId && activeDiagramObj?.id === simulateId && (activeDiagramKind === 'par'
        ? <ParametricSimulation key={simulateId} diagram={activeDiagramObj} elements={model.elements}
          relations={currentDiagramRelationships} onClose={() => setSimulateId('')} />
        : <DiagramSimulation key={simulateId} diagram={activeDiagramObj} elements={model.elements}
          relations={currentDiagramRelationships} onLocate={id => selectCanvasPicks([{ kind: 'element', id }])}
          onClose={() => setSimulateId('')} />)}
      {relatedDialog && <div className="modal-overlay" onPointerDown={() => setRelatedDialog(null)}>
        <div className="modal" role="dialog" aria-label={pick('显示相关元素', 'Display related elements')}
          onPointerDown={event => event.stopPropagation()}>
          <h2 className="modal-title">{pick('显示相关元素', 'Display related elements')} · {elementById.get(relatedDialog.id)?.name}</h2>
          <label className="field">{pick('关系类型', 'Relationship type')}
            <select value={relatedDialog.type} onChange={event => setRelatedDialog({ ...relatedDialog, type: event.target.value })}>
              <option value="">{pick('全部关系', 'All relationships')}</option>
              {allRelations.map(item => <option key={item.code} value={item.code}>{pick(item.label, item.labelEn)}</option>)}
            </select>
          </label>
          <label className="field">{pick('方向', 'Direction')}
            <select value={relatedDialog.direction} onChange={event =>
              setRelatedDialog({ ...relatedDialog, direction: event.target.value as 'in' | 'out' | 'both' })}>
              <option value="both">{pick('双向', 'Both')}</option>
              <option value="out">{pick('出边', 'Outgoing')}</option>
              <option value="in">{pick('入边', 'Incoming')}</option>
            </select>
          </label>
          <label className="field">{pick('层数', 'Depth')}
            <input type="number" min="1" max="5" value={relatedDialog.depth} onChange={event =>
              setRelatedDialog({ ...relatedDialog, depth: clamp(Number(event.target.value) || 1, 1, 5) })} />
          </label>
          <label><input type="checkbox" checked={relatedDialog.local}
            onChange={event => setRelatedDialog({ ...relatedDialog, local: event.target.checked })} />{pick('限所在包', 'Current package only')}</label>
          <p className="hint">{pick('可加入 ' + relatedCandidates.length + ' 个图元', relatedCandidates.length + ' matching symbols')}</p>
          <ul>{relatedCandidates.slice(0, 12).map(item => <li key={item.id}>{item.name}</li>)}</ul>
          <div className="modal-actions">
            <button type="button" onClick={() => setRelatedDialog(null)}>{t('取消')}</button>
            <button type="button" className="primary" disabled={busy || !relatedCandidates.length}
              onClick={() => void displayRelated()}>{pick('加入当前图', 'Add to diagram')}</button>
          </div>
        </div>
      </div>}
      {outputDialog && <div className="modal-overlay" onPointerDown={() => setOutputDialog(false)}><div className="modal" onPointerDown={event => event.stopPropagation()}><h2 className="modal-title">选区与高清导出</h2>
        <label className="field">范围<select aria-label="图形导出范围" value={outputScope} onChange={e => setOutputScope(e.target.value)}><option value="diagram">完整图表</option><option value="selection" disabled={!activePicks.length}>仅选中的图形与连线</option></select></label>
        <label className="field">格式<select aria-label="图形导出格式" value={outputFormat} onChange={e => setOutputFormat(e.target.value)}><option value="png">PNG 图片</option><option value="svg">SVG 矢量图</option></select></label>
        <label className="field">输出精度<select aria-label="图形导出DPI" disabled={outputFormat === 'svg'} value={outputDpi} onChange={e => setOutputDpi(Number(e.target.value))}>{[96, 144, 192, 300, 600].map(dpi => <option key={dpi} value={dpi}>{dpi} DPI</option>)}</select></label>
        <p>SVG 可无损缩放。PNG 按精度转换，单边最多4000像素、总量最多1600万像素；超出时等比缩小。选区导出会移除其他图形及操作手柄。</p>
        <div className="modal-actions"><button type="button" onClick={() => setOutputDialog(false)}>取消</button><button type="button" disabled={!canExport} onClick={() => void exportConfigured()}>导出所选范围</button></div></div></div>}
      {layoutDialog && (
        <div className="modal-overlay" onPointerDown={() => setLayoutDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title">
              <span className="mark" aria-hidden="true">▦</span>
              {t('自动排布')}
            </h2>
            <label className="field">
              <span>{t('范围')}</span>
              <select
                value={layoutDialog}
                onChange={(event) => setLayoutDialog(event.target.value as LayoutScope)}
              >
                <option value="diagram">{t('仅当前图')}{activeDiagramObj ? ` · ${activeDiagramObj.name}` : ''}</option>
                <option value="selection" disabled={!movableSelection.size}>{pick('仅选中图元', 'Selected symbols')}</option>
                <option value="all">{t('全部图表')} · {model.diagrams.length}</option>
              </select>
            </label>
            <label className="field">
              <span>{t('策略')}</span>
              <select
                value={layoutStrategy}
                onChange={(event) => setLayoutStrategy(event.target.value as LayoutChoice)}
              >
                <option value="auto">{t('自动：减少连线交叉并选择方向')}</option>
                <option value="layered">{t('分层：按关系层次和指定方向排布')}</option>
                <option value="hubbed">{t('枢纽：中心节点贴边，其余按簇分块')}</option>
                <option value="grouped">{t('分组：按父子归属成块，适合结构图')}</option>
                <option value="spaced">{t('拉开间距：保留现有行列和分组')}</option>
              </select>
            </label>
            <label className="field">
              <span>{t('排布方向')}</span>
              <select
                value={layoutDirection}
                disabled={layoutStrategy === 'spaced'}
                onChange={(event) => setLayoutDirection(event.target.value as LayoutDirection)}
              >
                <option value="auto">{t('自动')}</option>
                <option value="down">{t('向下')}</option>
                <option value="right">{t('向右')}</option>
                <option value="up">{t('向上')}</option>
                <option value="left">{t('向左')}</option>
              </select>
            </label>
            <label className="field">
              <span>{t('层内次序')}</span>
              <select
                value={layoutNameOrder}
                disabled={layoutStrategy === 'spaced'}
                onChange={(event) => setLayoutNameOrder(event.target.value as LayoutNameOrder)}
              >
                <option value="none">{t('默认：优先减少交叉')}</option>
                <option value="asc">{t('名称正序')}</option>
                <option value="desc">{t('名称倒序')}</option>
              </select>
            </label>
            <p className="hint">
              {t('排布会调整图形位置和自动连线，保留手动走线。序列图按生命线和消息顺序排布。')}
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setLayoutDialog(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary"
                disabled={busy || (layoutDialog !== 'all' && (!activeDiagramObj || diagramFrozen))}
                onClick={() => void runAutoLayout(layoutStrategy, layoutDialog)}
              >{t('开始排布')}</button>
            </div>
          </div>
        </div>
      )}

      {exchangeOpen && <Suspense fallback={<div className="modal-overlay">正在加载标准交换…</div>}><ExchangePanel project={activeProjectId} model={model} canImport={canImport} canExport={canExport} canEdit={canEdit} onClose={() => setExchangeOpen(false)} onChanged={async () => { setSelectedId(null);setSelectedDiagramId(null);setSelectedRelationId(null);setActiveViewId('');await refresh() }} /></Suspense>}
      {importDialog && (
        <div className="modal-overlay" onPointerDown={() => setImportDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title">
              <TypeIcon code="MODEL" size={18} />
              {t('导入 XMI')}
            </h2>
            <p className="modal-sub">{t('导入会整包替换当前项目的内容（通用扩展包保留）')}</p>
            <label className="field">
              <span>{t('XMI 语义文件（.xmi，必选）')}</span>
              <input
                type="file"
                accept=".xmi,text/xml,application/xml"
                onChange={(event) => void pickImportFile('semantic', event.target.files?.[0])}
              />
              {importDialog.semanticName && (
                <span className="hint">{importDialog.semanticName}</span>
              )}
            </label>
            <label className="field">
              <span>{t('布局侧车（.di.json，可选）')}</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(event) => void pickImportFile('sidecar', event.target.files?.[0])}
              />
              {importDialog.sidecarName && (
                <span className="hint">{importDialog.sidecarName}</span>
              )}
            </label>
            <p className="hint">
              {t('标准 XMI 不承载图类型、图名与坐标；没有侧车时语义完整，但规范图布局由服务端重新排布。导入后可通过「撤销」一步回到导入前。')}
            </p>
            <div className="modal-actions">
              <button type="button" onClick={() => setImportDialog(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary"
                disabled={busy || !importDialog.semantic.trim()}
                onClick={() => void submitImport()}
              >{t('导入')}</button>
            </div>
          </div>
        </div>
      )}

      {createDialog && (
        <div className="modal-overlay" onPointerDown={() => setCreateDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title">
              <TypeIcon code={createType || 'PACKAGE'} size={18} />
              {t('新建元素')}
            </h2>
            <p className="modal-sub">{t('父节点：{name}', { name: createDialog.ownerName })}</p>
            {!containment ? (
              <p className="hint">{t('元模型规则尚未加载，请检查网络连接；页面会自动重试。')}</p>
            ) : createOptions.length === 0 ? (
              <p className="hint">{t('按元模型规则，该父类型不允许再包含子元素。')}</p>
            ) : (
              <>
                <div className="choose-element">
                  <div className="ce-head">
                    <TypeIcon code={createType || 'PACKAGE'} size={15} />
                    {t('元素类型（按规范过滤）')}
                    <input
                      className="ce-search"
                      value={createQuery}
                      placeholder={t('搜索元素种类…')}
                      aria-label={t('搜索元素种类')}
                      onChange={(event) => setCreateQuery(event.target.value)}
                    />
                  </div>
                  <div className="ce-groups" role="listbox" aria-label={t('元素种类')}>
                    {createGroups.map((group) => (
                      <section className="ce-group" key={group.name}>
                        <h3>{t(group.name)}</h3>
                        <div className="ce-items">
                          {group.items.map((option) => (
                            <button
                              type="button"
                              role="option"
                              aria-selected={option.code === createType}
                              key={option.code}
                              className={`ce-item${option.code === createType ? ' selected' : ''}`}
                              title={`${option.uml} · ${option.labelEn ?? option.label}`}
                              onClick={() => {
                                setCreateType(option.code)
                                setCreateStereotype(option.stereotype)
                                setCreateName(t('新建{label} {count}', {
                                  label: pick(option.label, option.labelEn),
                                  count: model.elements.length + 1,
                                }))
                              }}
                            >
                              <TypeIcon code={option.code} size={16} />
                              <span>{pick(option.label, option.labelEn)}</span>
                              <small>{option.uml}</small>
                            </button>
                          ))}
                        </div>
                      </section>
                    ))}
                    {createGroups.length === 0 && <p className="hint">{t('没有匹配的元素种类。')}</p>}
                  </div>
                  {createType && (
                    <p className="ce-current">
                      {t('已选择：«{stereotype}» {label}（{uml}）', {
                        stereotype: typeInfo.get(createType)?.stereotype ?? '',
                        label: typeInfo.get(createType) ? pick(typeInfo.get(createType)!.label, typeInfo.get(createType)!.labelEn) : createType,
                        uml: typeInfo.get(createType)?.uml ?? createType,
                      })}
                    </p>
                  )}
                </div>
                <label className="field">
                  <span>{t('名称（同命名空间内唯一，不区分大小写）')}</span>
                  <input value={createName} onChange={(event) => setCreateName(event.target.value)} />
                </label>
                <label className="field">
                  <span>{t('构造型')}</span>
                  <input
                    value={createStereotype}
                    onChange={(event) => setCreateStereotype(event.target.value)}
                  />
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={joinDiagram && canJoinDiagram}
                    disabled={!canJoinDiagram}
                    onChange={(event) => setJoinDiagram(event.target.checked)}
                  />
                  {t('同时加入当前图（{label}）', { label: activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : '—' })}
                </label>
                {!canJoinDiagram && (
                  <p className="hint">
                    {t('该元素类型不允许出现在当前图，服务端会拒绝；仅创建到模型树中。')}
                  </p>
                )}
              </>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setCreateDialog(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary"
                disabled={busy || !containment || createOptions.length === 0 || !createName.trim()}
                onClick={() => void submitCreate()}
              >
                {t('创建')}
              </button>
            </div>
          </div>
        </div>
      )}

      {diagramDialog && (
        <div className="modal-overlay" onPointerDown={() => setDiagramDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2 className="modal-title">
              <DiagramIcon
                code={customization?.diagramTypes.find((item) => item.id === diagramDialog.kind)?.baseKind
                  ?? diagramDialog.kind}
                size={18}
              />
              {t('新建图')}
            </h2>
            <p className="modal-sub">{t('所属：{name}', { name: diagramDialog.ownerName })}</p>
            {/* 华望 NewGraph：分组标签 + 搜索 + 缩略图卡片墙，点击卡片直接选类型。 */}
            <div className="new-graph">
              <div className="ng-labels">
                {(['all', 'spec', 'custom'] as const).map((group) => {
                  if (group === 'custom' && (customization?.diagramTypes.length ?? 0) === 0) {
                    return null
                  }
                  const label = group === 'all' ? t('全部图表') : group === 'spec' ? t('规范图') : t('自定义图')
                  return (
                    <button
                      type="button"
                      key={group}
                      className={`ng-label${newGraphGroup === group ? ' selected' : ''}`}
                      onClick={() => setNewGraphGroup(group)}
                    >{label}</button>
                  )
                })}
                <input
                  className="ng-search"
                  value={newGraphQuery}
                  placeholder={t('搜索想要创建的图')}
                  onChange={(event) => setNewGraphQuery(event.target.value)}
                />
              </div>
              <div className="ng-grid">
                {allSpecs
                  .filter((option) => newGraphGroup === 'all'
                    || (newGraphGroup === 'spec' ? specs.some((spec) => spec.code === option.code)
                      : specs.every((spec) => spec.code !== option.code)))
                  .filter((option) => {
                    const q = newGraphQuery.trim().toLowerCase()
                    return !q || `${pick(option.label, option.labelEn)} ${option.code} ${option.labelEn ?? ''}`
                      .toLowerCase().includes(q)
                  })
                  .map((option) => (
                    <button
                      type="button"
                      key={option.code}
                      className={`ng-card${diagramDialog.kind === option.code ? ' selected' : ''}`}
                      title={option.labelEn ? `${option.label} · ${option.labelEn}` : option.label}
                      onClick={() => setDiagramDialog({ ...diagramDialog, kind: option.code })}
                    >
                      <span className="ng-thumb">
                        <DiagramIcon
                          code={customization?.diagramTypes.find((item) => item.id === option.code)?.baseKind ?? option.code}
                          size={52}
                        />
                      </span>
                      <span className="ng-name">{pick(option.label, option.labelEn)}</span>
                      <span className="ng-en">{option.labelEn ?? option.code}</span>
                    </button>
                  ))}
              </div>
            </div>
            {/* select 保留为同状态的兼容入口：脚本按 optgroup 选取自定义图类型，卡片与它双向同步。 */}
            <label className="field ng-compat-field">
              <span>{t('图类型')}</span>
              <select
                value={diagramDialog.kind}
                onChange={(event) => setDiagramDialog({ ...diagramDialog, kind: event.target.value })}
              >
                <optgroup label={t('规范图')}>
                  {specs.map((option) => (
                    <option key={option.code} value={option.code}>{pick(option.label, option.labelEn)}</option>
                  ))}
                </optgroup>
                {(customization?.diagramTypes.length ?? 0) > 0 && (
                  <optgroup label={t('自定义图')}>
                    {customization!.diagramTypes.map((option) => (
                      <option key={option.id} value={option.id}>{pick(option.label, option.labelEn)}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="field">
              <span>{t('图名称')}</span>
              <input
                value={diagramDialog.name}
                onChange={(event) => setDiagramDialog({ ...diagramDialog, name: event.target.value })}
              />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setDiagramDialog(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary"
                disabled={busy || !diagramDialog.name.trim()}
                onClick={() => void submitDiagram()}
              >
                {t('创建')}
              </button>
            </div>
          </div>
        </div>
      )}

      {relationDialog && (
        <div className="modal-overlay" onPointerDown={() => setRelationDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2>{t('新建关系')}</h2>
            <p className="modal-sub">
              {t('在「{label}」中建立语义关系 · 类型按当前图规范过滤', { label: activeSpec ? pick(activeSpec.label, activeSpec.labelEn) : t('当前图') })}
            </p>
            <label className="field">
              <span>{t('源元素')}</span>
              <select
                value={relationDialog.sourceId}
                onChange={(event) => setRelationDialog({ ...relationDialog, sourceId: event.target.value })}
              >
                <option value="">{t('— 选择源 —')}</option>
                {model.elements.map((element) => (
                  <option key={element.id} value={element.id}>{t('{name}（{type}）', { name: element.name, type: element.type })}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('目标元素')}</span>
              <select
                value={relationDialog.targetId}
                onChange={(event) => setRelationDialog({ ...relationDialog, targetId: event.target.value })}
              >
                <option value="">{t('— 选择目标 —')}</option>
                {model.elements.map((element) => (
                  <option key={element.id} value={element.id}>{t('{name}（{type}）', { name: element.name, type: element.type })}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('关系类型')}</span>
              <select
                value={relationDialog.type}
                onChange={(event) => setRelationDialog({ ...relationDialog, type: event.target.value })}
              >
                {(relationEntries.length > 0 ? relationEntries : allRelations).map((rel) => (
                  <option key={rel.code} value={rel.code}>{t('{label}（«{code}»）', { label: pick(rel.label, rel.labelEn), code: rel.code })}</option>
                ))}
              </select>
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setRelationDialog(null)}>{t('取消')}</button>
              <button
                type="button"
                className="primary"
                disabled={busy || !relationDialog.sourceId || !relationDialog.targetId}
                onClick={() => void submitRelation()}
              >
                {t('创建')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteDialog && (
        <div className="modal-overlay" onPointerDown={() => setDeleteDialog(null)}>
          <div className="modal" onPointerDown={(event) => event.stopPropagation()}>
            <h2>{t('删除元素')}</h2>
            <p className="modal-sub">
              {t('确认删除「{name}」？', { name: deleteDialog.name })}
              {deleteDialog.count > 0 && t(' 将级联删除 {count} 个后代元素、相关关系与图形记法。', { count: deleteDialog.count })}
            </p>
            <p className="hint">{t('可以一次撤销恢复本次删除的内容。')}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => setDeleteDialog(null)}>{t('取消')}</button>
              <button type="button" className="primary danger" disabled={busy} onClick={() => void submitDelete()}>
                {t('确认删除')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
