package com.scofen.model.core;

import com.scofen.model.metamodel.ModelSnapshot;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 唯一的写入入口：baseRevision 乐观锁 → 服务端规则校验 → 原子写 Repository
 * → revision / seq 递增 → 增量校验 → WebSocket Patch 广播 → session 级撤销栈。
 */
public final class CommandExecutor {
    static final String APPLY_SNAPSHOT = "APPLY_PREPARED_SNAPSHOT";

    private final InMemoryModelRepository repository;
    private final ValidationEngine validation;
    private final PatchSink sink;
    private final UndoStack undoStack;
    private PersistenceService persistence;
    private final java.util.ArrayDeque<AuditRecord> journal = new java.util.ArrayDeque<>();
    private int journalChanges;
    private final Map<String,SuspectLink> suspects=new java.util.LinkedHashMap<>();
    private WriteGuard writeGuard;
    private java.util.function.BiFunction<ModelSnapshot,Command,Command> preparation;
    public synchronized void setPreparation(java.util.function.BiFunction<ModelSnapshot,Command,Command> preparation) { this.preparation=preparation; }
    private Command prepare(ModelSnapshot model,Command command) {return preparation==null?command:preparation.apply(model,command);}
    private boolean preparesCreation(Command command){return preparation!=null&&(command.type().equals("CREATE_ELEMENT")||command.type().equals("CREATE_ELEMENTS"));}

    @FunctionalInterface
    public interface WriteGuard {
        void check(String session, ModelSnapshot before, ModelSnapshot after, List<Change> changes);
    }

    public synchronized void setWriteGuard(WriteGuard guard) {
        writeGuard = guard;
    }
    private final Map<String, Patch> idempotency = new java.util.LinkedHashMap<>();
    private Patch cached(String session,String id,long baseRevision){
        var patch=idempotency.get(session+":"+id);if(patch!=null)return patch;
        if(persistence.isEnabled()&&baseRevision<repository.revision())return persistence.commandRecord(session,id).map(a -> new Patch(a.revision(),a.revision(),a.affectedIds(),a.changes(),null,"replayed",a.requestId())).orElse(null);
        return null;
    }

    public CommandExecutor(InMemoryModelRepository repository, ValidationEngine validation, PatchSink sink) {
        this(repository, validation, sink, new UndoStack(), new NoopPersistenceService());
    }

    public CommandExecutor(InMemoryModelRepository repository, ValidationEngine validation,
                           PatchSink sink, UndoStack undoStack) {
        this(repository, validation, sink, undoStack, new NoopPersistenceService());
    }

    public CommandExecutor(InMemoryModelRepository repository, ValidationEngine validation,
                           PatchSink sink, UndoStack undoStack, PersistenceService persistence) {
        this.repository = repository;
        this.validation = validation;
        this.sink = sink;
        this.undoStack = undoStack;
        this.persistence = persistence;
    }

    /**
     * 替换持久化实现。<b>仅限初始化期</b>（播种模型之前挂 {@link NoopPersistenceService}，
     * 播种完成后换成真实实现并整包落库一次）——避免种子阶段的每条命令都写一份整包快照。
     * 运行期调用会与正在进行的 apply 交错，不应使用。
     */
    public void setPersistence(PersistenceService replacement) {
        synchronized (this) {
            this.persistence = replacement == null ? new NoopPersistenceService() : replacement;
        }
    }

    public synchronized Patch execute(String sessionId, Command cmd) {
        if (APPLY_SNAPSHOT.equals(cmd.type())) throw new ValidationException("内部命令");
        var cached = cached(sessionId,idempotencyKey(cmd),cmd.baseRevision());
        if(cached!=null)return cached;
        if(cmd.baseRevision()!=repository.revision())throw new RevisionConflictException(cmd.baseRevision(),repository.revision());
        return executeInternal(sessionId, preparesCreation(cmd)?prepare(repository.snapshot(),cmd):cmd, true);
    }

    /** Validate every operation against a disposable repository before committing one revision. */
    public synchronized Patch executeBatch(String sessionId, long baseRevision, String id, List<Command> operations) {
        return executeBatch(sessionId,baseRevision,id,operations,"");
    }
    public synchronized Patch executeBatch(String sessionId,long baseRevision,String id,List<Command> operations,String reason) {
        Patch cached = cached(sessionId,id,baseRevision);
        if (cached != null) return cached;
        ModelSnapshot before = snapshotAt(baseRevision);
        InMemoryModelRepository staged = new InMemoryModelRepository();
        staged.load(before);
        long deadline=System.nanoTime()+java.util.concurrent.TimeUnit.SECONDS.toNanos(10);
        for (Command operation : operations) {
            checkBatchBudget(deadline);
            if (APPLY_SNAPSHOT.equals(operation.type())) throw new ValidationException("内部命令");
            if(preparesCreation(operation))operation=prepare(staged.snapshot(),operation);
            validation.validate(operation, staged);
            staged.apply(operation);
        }
        checkBatchBudget(deadline);
        return commitSnapshot(sessionId, id, before, staged.snapshot(),reason);
    }

    /** Same validation and edit policies as a real batch, without persistence, history or notifications. */
    public synchronized ModelSnapshot previewBatch(String sessionId, long baseRevision, List<Command> operations) {
        ModelSnapshot before = snapshotAt(baseRevision);
        InMemoryModelRepository staged = new InMemoryModelRepository();
        staged.load(before);
        var changes = new java.util.ArrayList<Change>();
        long deadline=System.nanoTime()+java.util.concurrent.TimeUnit.SECONDS.toNanos(10);
        for (Command operation : operations) {
            checkBatchBudget(deadline);
            if (APPLY_SNAPSHOT.equals(operation.type())) throw new ValidationException("内部命令");
            if(preparesCreation(operation))operation=prepare(staged.snapshot(),operation);
            validation.validate(operation, staged);
            changes.addAll(staged.apply(operation).changes());
        }
        checkBatchBudget(deadline);
        var after = staged.snapshot();
        SemanticModel.assertTransition(before, after);
        if (writeGuard != null) writeGuard.check(sessionId, before, after, changes);
        return after;
    }
    private static void checkBatchBudget(long deadline){if(Thread.currentThread().isInterrupted()||System.nanoTime()-deadline>=0)throw new ValidationException("批量事务已取消或超过10秒准备时间；没有提交任何修改，请缩小范围后重试");}

    public synchronized Patch restoreSnapshot(String sessionId, long baseRevision, String id, ModelSnapshot snapshot) {
        Patch cached = cached(sessionId,id,baseRevision);
        return cached != null ? cached : commitSnapshot(sessionId, id, snapshotAt(baseRevision), snapshot);
    }

    public synchronized ModelSnapshot previewSnapshot(String session, long revision, ModelSnapshot proposed) {
        var before = snapshotAt(revision);
        SemanticModel.assertTransition(before, proposed);
        var staged = new InMemoryModelRepository(); staged.load(before);
        var patch = staged.apply(snapshotCommand(revision, "preview", before, proposed));
        if (writeGuard != null) writeGuard.check(session, before, proposed, patch.changes());
        return proposed;
    }

    public synchronized Patch transformSnapshot(String session, long revision, String id, java.util.function.UnaryOperator<ModelSnapshot> transform) {
        var cached = cached(session,id,revision);
        if (cached != null) return cached;
        var before = snapshotAt(revision);
        return commitSnapshot(session, id, before, transform.apply(before));
    }

    private ModelSnapshot snapshotAt(long revision) {
        ModelSnapshot snapshot = repository.snapshot();
        if (snapshot.revision() != revision) throw new RevisionConflictException(revision, snapshot.revision());
        return snapshot;
    }

    private Patch commitSnapshot(String sessionId, String id, ModelSnapshot before, ModelSnapshot after) {
        return commitSnapshot(sessionId,id,before,after,"");
    }
    private Patch commitSnapshot(String sessionId,String id,ModelSnapshot before,ModelSnapshot after,String reason) {
        var payload=new java.util.LinkedHashMap<String,Object>(snapshotCommand(before.revision(),id,before,after).payload());payload.put("reason",java.util.Objects.toString(reason,""));
        return executeInternal(sessionId,Command.of(APPLY_SNAPSHOT,before.revision(),id,payload),true);
    }

    static Command snapshotCommand(long revision, String id, ModelSnapshot before, ModelSnapshot after) {
        return Command.of(APPLY_SNAPSHOT, revision, id, Map.of("before", before, "after", after));
    }

    public synchronized Patch undo(String sessionId) {
        UndoStack.UndoEntry entry = undoStack.peekUndo(sessionId)
                .orElseThrow(() -> new IllegalStateException("Nothing to undo for session " + sessionId));
        Command rebased = new Command(entry.inverse().type(), entry.inverse().payload(), repository.revision(),
                "undo-" + UUID.randomUUID());
        Patch patch = executeInternal(sessionId, rebased, false);
        undoStack.popUndo(sessionId);
        undoStack.pushRedo(sessionId, entry);
        return patch;
    }

    public synchronized Patch redo(String sessionId) {
        UndoStack.UndoEntry entry = undoStack.peekRedo(sessionId)
                .orElseThrow(() -> new IllegalStateException("Nothing to redo for session " + sessionId));
        Command rebased = new Command(entry.forward().type(), entry.forward().payload(), repository.revision(),
                "redo-" + UUID.randomUUID());
        Patch patch = executeInternal(sessionId, rebased, false);
        undoStack.popRedo(sessionId);
        undoStack.pushUndo(sessionId, entry);
        return patch;
    }

    private Patch executeInternal(String sessionId, Command cmd, boolean recordUndo) {
        // 幂等键先于 CAS：网络重试会带着同一个 baseRevision 重发，命中即返回原 Patch。
        String key = sessionId + ":" + idempotencyKey(cmd);
        Patch cached = cached(sessionId,idempotencyKey(cmd),cmd.baseRevision());
        if (cached != null) {
            return cached;
        }
        long current = repository.revision();
        if (cmd.baseRevision() != current) {
            throw new RevisionConflictException(cmd.baseRevision(), current);
        }

        if (!APPLY_SNAPSHOT.equals(cmd.type())) validation.validate(cmd, repository);
        ModelSnapshot previous = repository.snapshot();
        Patch raw;
        String delta;
        try {
            raw = repository.apply(cmd);
            ModelSnapshot snapshot = repository.snapshot();
            SemanticModel.assertTransition(previous, snapshot);
            if (writeGuard != null) writeGuard.check(sessionId, previous, snapshot, raw.changes());
            delta = validation.validateIncremental(snapshot, raw.affectedIds());
            String actor=sessionId.contains("/")?sessionId.substring(0,sessionId.indexOf('/')):sessionId;
            String reason=java.util.Objects.toString(cmd.payload().get("reason"),"");if(reason.length()>2000)throw new ValidationException("变更原因过长");
            var changedLinks=SuspectLink.detect(previous,snapshot);var affected=new java.util.LinkedHashSet<>(raw.affectedIds());changedLinks.forEach(link -> affected.add(link.relationId()));
            var audit=new AuditRecord(snapshot.revision(),previous.revision(),actor,sessionId,java.time.Instant.now().toString(),cmd.type(),cmd.clientCmdId(),reason,List.copyOf(affected),List.copyOf(raw.changes()),changedLinks);
            if (persistence.isEnabled()) persistence.save(snapshot,audit);
            else {journal.addFirst(audit);journalChanges+=audit.changes().size();while(journal.size()>1&&(journal.size()>2000||journalChanges>50000))journalChanges-=journal.removeLast().changes().size();changedLinks.forEach(link -> suspects.put(link.id(),link));}
        } catch (RuntimeException ex) {
            if (previous != null) repository.load(previous);
            throw ex;
        }
        Patch patch = new Patch(raw.seq(), raw.revision(), raw.affectedIds(), raw.changes(),
                raw.inverse(), delta, cmd.clientCmdId());

        idempotency.put(key, patch);
        while(idempotency.size()>2048)idempotency.remove(idempotency.keySet().iterator().next());
        if (recordUndo && patch.inverse() != null) {
            undoStack.push(sessionId, cmd, patch.inverse());
        }
        sink.publish(patch);
        return patch;
    }

    private String idempotencyKey(Command cmd) {
        return cmd.clientCmdId() == null
                ? "anon:" + cmd.type() + ":" + cmd.baseRevision() + ":" + cmd.payload().hashCode()
                : cmd.clientCmdId();
    }

    public synchronized long revision() {
        return repository.revision();
    }
    public synchronized List<AuditRecord> history(String objectId,long beforeRevision,int limit) {
        if(limit<1||limit>100)throw new ValidationException("历史每页须为1–100项");
        if(persistence.isEnabled())return persistence.history(objectId,beforeRevision,limit);
        return journal.stream().filter(e -> e.revision()<beforeRevision&&(objectId==null||objectId.isBlank()||e.affectedIds().contains(objectId))).limit(limit).toList();
    }
    public synchronized List<SuspectLink> suspects() {return persistence.isEnabled()?persistence.suspects():List.copyOf(suspects.values());}
    public synchronized java.util.OptionalLong receipt(String session,String requestId){
        var cached=idempotency.get(session+":"+requestId);if(cached!=null)return java.util.OptionalLong.of(cached.revision());
        var record=persistence.isEnabled()?persistence.commandRecord(session,requestId):journal.stream().filter(a -> a.session().equals(session)&&java.util.Objects.equals(a.requestId(),requestId)).findFirst();
        return record.isPresent()?java.util.OptionalLong.of(record.get().revision()):java.util.OptionalLong.empty();
    }

    public synchronized ModelSnapshot snapshot() {
        return repository.snapshot();
    }

    /** 全量校验当前快照：结构 ERROR + 需求追溯 WARNING，供校验问题面板拉取。 */
    public synchronized java.util.List<ValidationIssue> validateFull() {
        return validation.validateFull(repository.snapshot());
    }

    /** 需求 satisfy / verify 覆盖明细，供需求覆盖矩阵渲染（与校验 WARNING 同源）。 */
    public synchronized java.util.List<RequirementCoverage> requirementCoverage() {
        return validation.requirementCoverage(repository.snapshot());
    }

    public InMemoryModelRepository repository() {
        return repository;
    }

    public synchronized int undoDepth(String sessionId) {
        return undoStack.undoSize(sessionId);
    }

    public synchronized int redoDepth(String sessionId) {
        return undoStack.redoSize(sessionId);
    }
}
