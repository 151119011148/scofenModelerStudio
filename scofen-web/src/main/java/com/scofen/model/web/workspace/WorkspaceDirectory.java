package com.scofen.model.web.workspace;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 个人空间 / 团队空间下的项目目录。
 *
 * <p>目录元数据不属于模型四对象（Element / Relationship / Diagram / Notation），
 * 因此不走 CommandExecutor 与全局 revision；项目统计由
 * {@code WorkspaceController} 从对应项目的模型快照实时取出。</p>
 *
 * <p>每个项目都可以打开，打开后由 ProjectRegistry 分配独立的模型运行时；
 * 所有项目共用同一套元模型与校验规则。</p>
 *
 * <p><b>落库模式</b>：目录本身也要持久化。模型快照按项目 id 落库，
 * 若目录只在内存里，重启后项目列表复位，先前落库的模型就再也回不来，
 * 「重启不丢」就成了空话。因此落库模式下目录从 {@link ProjectDirectoryStore} 读取，
 * 空目录也是有效状态。内置示例在独立的示例库提供，创建副本才进入目录。</p>
 */
@Component
public final class WorkspaceDirectory {

    public static final String PERSONAL = "personal";
    public static final String TEAM = "team";
    public static final String CURRENT_PROJECT_ID = "project-vehicle";

    public record Space(String code, String label, String kind, String owner, int memberCount) {
    }

    public record Project(String id, String name, String description, String owner,
                          String updatedAt, String status, boolean current, boolean editable,
                          String spaceCode) {
    }

    private final List<Space> spaces = List.of(
            new Space(PERSONAL, "个人空间", "personal", "我", 1),
            new Space(TEAM, "团队空间", "team", "系统工程组", 6));

    private final Map<String, CopyOnWriteArrayList<Project>> projects = new ConcurrentHashMap<>();
    private final ProjectDirectoryStore store;

    public WorkspaceDirectory() {
        this(new NoopProjectDirectoryStore(), true);
    }

    public WorkspaceDirectory(ProjectDirectoryStore store) {
        this(store, false);
    }

    /** 仅显式开启的演示环境和旧版验收用例预装可写项目。 */
    @Autowired
    public WorkspaceDirectory(ProjectDirectoryStore store,
                              @Value("${scofen.workspace.seed-demo:false}") boolean seedDemo) {
        this.store = store == null ? new NoopProjectDirectoryStore() : store;
        if (this.store.enabled()) this.store.loadAll().forEach(row -> put(row, false));
        if (seedDemo && projects.isEmpty()) seedDefaults();
    }

    /** 内置默认目录；落库模式下首次启动会写入库，之后由库接管。 */
    private void seedDefaults() {
        put(new ProjectDirectoryStore.ProjectRow(CURRENT_PROJECT_ID, "车载动力系统工程模型",
                "SysML 1.6 十图示例 · 需求 → 功能 → 架构 → 扩展", "我", PERSONAL, "编辑中", true), true);
        put(new ProjectDirectoryStore.ProjectRow("project-req", "需求工程样例",
                "需求条目化与满足 / 验证追溯样例", "我", PERSONAL, "可打开", true), true);
        put(new ProjectDirectoryStore.ProjectRow("project-eea", "整车电子电气架构",
                "系统工程组 · 架构基线", "系统工程组", TEAM, "可打开", true), true);
        put(new ProjectDirectoryStore.ProjectRow("project-thermal", "热管理系统模型",
                "动力总成组 · 参数图与约束", "动力总成组", TEAM, "可打开", true), true);
        put(new ProjectDirectoryStore.ProjectRow("project-charge", "充电互操作性基线",
                "系统工程组 · 接口控制", "系统工程组", TEAM, "可打开", true), true);
    }

    private void put(ProjectDirectoryStore.ProjectRow row, boolean persist) {
        CopyOnWriteArrayList<Project> list = projects.computeIfAbsent(row.spaceCode(),
                key -> new CopyOnWriteArrayList<>());
        Project project = new Project(row.id(), row.name(), row.description(), row.owner(),
                LocalDate.now().toString(), row.status(),
                row.id().equals(CURRENT_PROJECT_ID), row.editable(), row.spaceCode());
        list.add(project);
        if (persist && store.enabled()) {
            store.save(row);
        }
    }

    public List<Space> spaces() {
        return spaces;
    }

    public List<Project> projects(String spaceCode) {
        CopyOnWriteArrayList<Project> list = projects.get(spaceCode);
        return list == null ? List.of() : List.copyOf(list);
    }

    public Optional<Project> findProject(String id) {
        if (id == null || id.isBlank()) {
            return Optional.empty();
        }
        return projects.values().stream()
                .flatMap(List::stream)
                .filter(project -> project.id().equals(id))
                .findFirst();
    }

    /**
     * 删除项目目录项。
     *
     * <p>保留旧版内置运行时的保护。用户创建的示例副本使用普通项目 ID。</p>
     *
     * <p>目录行删除后，落库模式下 {@code scofen_model_snapshot} 由外键
     * {@code ON DELETE CASCADE} 一并清掉，不会留下取不回来的孤儿快照。</p>
     */
    public Project removeProject(String id) {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("缺少项目 id");
        }
        if (CURRENT_PROJECT_ID.equals(id)) {
            throw new IllegalArgumentException("主示例项目不可删除");
        }
        Project found = findProject(id)
                .orElseThrow(() -> new IllegalArgumentException("项目不存在：" + id));
        if (store.enabled()) {
            store.delete(id);
        }
        CopyOnWriteArrayList<Project> list = projects.get(found.spaceCode());
        if (list != null) {
            list.removeIf(item -> item.id().equals(id));
        }
        return found;
    }

    public Project addProject(String spaceCode, String name, String description) {
        return addProject(spaceCode, name, description, PERSONAL.equals(spaceCode) ? "我" : "系统工程组");
    }

    public Project addProject(String spaceCode, String name, String description, String owner) {
        return addProject(spaceCode, name, description, owner, project -> {});
    }

    synchronized Project addProject(String spaceCode, String name, String description, String owner,
                                    Consumer<Project> initialize) {
        if (spaces.stream().noneMatch(space -> space.code().equals(spaceCode))) {
            throw new IllegalArgumentException("未知空间：" + spaceCode);
        }
        CopyOnWriteArrayList<Project> list = projects.computeIfAbsent(spaceCode, key -> new CopyOnWriteArrayList<>());
        String trimmed = name == null ? "" : name.trim();
        if (trimmed.isEmpty() || trimmed.length() > 80) {
            throw new IllegalArgumentException("项目名称不得为空且不超过 80 字");
        }
        if (list.stream().anyMatch(item -> item.name().equalsIgnoreCase(trimmed))) {
            throw new IllegalArgumentException("该空间下已存在同名项目");
        }
        String id = "project-" + UUID.randomUUID().toString().substring(0, 8);
        ProjectDirectoryStore.ProjectRow row = new ProjectDirectoryStore.ProjectRow(
                id, trimmed, description == null ? "" : description.trim(),
                owner, spaceCode, "可打开", true);
        if (store.enabled()) {
            store.save(row);
        }
        Project project = new Project(id, trimmed, row.description(), owner,
                LocalDate.now().toString(), "可打开", false, true, spaceCode);
        // 完成首个快照后才对其他会话可见，避免打开到空白项目。
        try {
            initialize.accept(project);
        } catch (RuntimeException failure) {
            if (store.enabled()) store.delete(id);
            throw failure;
        }
        list.add(0, project);
        return project;
    }
}
