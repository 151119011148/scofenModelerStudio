package com.scofen.model.web.config;

import com.scofen.model.core.CommandExecutor;
import com.scofen.model.core.ExtensionSeeder;
import com.scofen.model.core.InMemoryModelRepository;
import com.scofen.model.core.NoopPersistenceService;
import com.scofen.model.core.PersistenceService;
import com.scofen.model.core.ProjectRoot;
import com.scofen.model.core.UndoStack;
import com.scofen.model.core.ValidationEngine;
import com.scofen.model.web.auth.AuthService;
import com.scofen.model.web.persistence.PersistenceServiceFactory;
import com.scofen.model.web.project.ProjectAccess;
import com.scofen.model.web.workspace.BuiltInModel;
import com.scofen.model.web.workspace.WorkspaceDirectory;
import com.scofen.model.web.ws.PatchBroker;
import com.scofen.model.web.ws.PatchWebSocketHandler;
import com.scofen.model.xmi.XmiExchangeService;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RepositoryConfiguration {

    @Bean
    public InMemoryModelRepository modelRepository() {
        return new InMemoryModelRepository();
    }

    @Bean
    public PatchWebSocketHandler patchWebSocketHandler(AuthService authService, ProjectAccess projectAccess) {
        return new PatchWebSocketHandler(authService, projectAccess);
    }

    @Bean
    public PatchBroker patchBroker(PatchWebSocketHandler handler) {
        return new PatchBroker(handler);
    }

    @Bean
    public CommandExecutor commandExecutor(InMemoryModelRepository repository, PatchBroker broker,
                                          PersistenceServiceFactory factory) {
        // 主项目也按项目隔离绑定持久化实例：多个项目各写各的快照，不会互相覆盖。
        return new CommandExecutor(repository, new ValidationEngine(), broker, new UndoStack(),
                factory.forProject(WorkspaceDirectory.CURRENT_PROJECT_ID));
    }

    @Bean
    public XmiExchangeService xmiExchangeService() {
        return new XmiExchangeService();
    }

    /**
     * 示例项目：唯一的项目根 Package → 三层父子模型树 + 覆盖全部规范图，
     * 且每张图只引用自身允许的元素类型。
     * 所有写入仍走 CommandExecutor，保证种子数据与用户编辑同一条协议。
     */
    @Bean
    public ApplicationRunner sampleModel(CommandExecutor executor, PersistenceServiceFactory factory,
                                         WorkspaceDirectory directory) {
        return args -> {
            // 新库由目录初始化示例。已有目录移除示例后，不能再通过快照写入重建项目。
            if (directory.findProject(WorkspaceDirectory.CURRENT_PROJECT_ID).isEmpty()) {
                return;
            }
            PersistenceService persistence = factory.forProject(WorkspaceDirectory.CURRENT_PROJECT_ID);
            // 持久化模式：若已有快照则直接回载，跳过种子（做到重启不丢）
            if (persistence.isEnabled()) {
                persistence.loadLatest().ifPresent(snapshot -> {
                    executor.repository().load(snapshot);
                    System.out.println("[scofen] 已从 MySQL 回载模型快照，revision=" + snapshot.revision());
                });
                if (executor.repository().revision() > 0) {
                    // 存量项目（老版本的根是 Model）就地归一为 Package，并重写一次当前快照。
                    if (ProjectRoot.normalize(executor.repository())) {
                        persistence.save(executor.repository().snapshot());
                        System.out.println("[scofen] 项目根已归一为 Package，project="
                                + WorkspaceDirectory.CURRENT_PROJECT_ID);
                    }
                    // 扩展包随版本演进：升级后新增的元类 / 构造型 / 原始类型库 / 单位库
                    // 要给存量项目补齐一次——否则用户升级后仍然见不到 String 这类值类型。
                    if (ExtensionSeeder.sync(executor, ProjectRoot.ID)) {
                        persistence.save(executor.repository().snapshot());
                        System.out.println("[scofen] 扩展包已补齐到当前版本，project="
                                + WorkspaceDirectory.CURRENT_PROJECT_ID);
                    }
                    return;
                }
                // 播种期间先摘掉持久化，避免每条种子命令都写一份整包快照。
                executor.setPersistence(new NoopPersistenceService(WorkspaceDirectory.CURRENT_PROJECT_ID));
            }
            BuiltInModel.populate(executor);

            // 种子完成后立即落库，保证持久化模式首启即有基线
            executor.setPersistence(persistence);
            if (persistence.isEnabled()) {
                persistence.save(executor.snapshot());
            }
            System.out.println("[scofen] 种子模型已生成，revision=" + executor.revision());
        };
    }
}
