package com.scofen.model.web.auth;
import com.scofen.model.core.ValidationException;
import com.scofen.model.web.project.*;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.*;
@Component
public final class ProjectServiceTokens {
    public static final String PREFIX="scofen_sk_";
    private static final Set<String> ALLOWED=Set.of("model.view","model.edit","model.export","model.delete");
    public record Input(String name,Set<String> permissions,Integer days) {}
    record Stored(String id,String name,String digest,String username,Set<String> permissions,String expires,String creator,String at) {}
    public record Info(String id,String name,String username,Set<String> permissions,String expires,String creator,String at) {}
    public record Issued(Info account,String token) {}
    private final ProjectRecords records;
    public ProjectServiceTokens(ProjectRecords records){this.records=records;}
    private static String digest(String token){try{return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(token.getBytes(java.nio.charset.StandardCharsets.UTF_8)));}catch(java.security.NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}}
    private static Info info(Stored s){return new Info(s.id(),s.name(),s.username(),s.permissions(),s.expires(),s.creator(),s.at());}
    public List<Info> list(String project){return records.list(project,"service-token",Stored.class).stream().map(ProjectServiceTokens::info).toList();}
    public Issued create(String project,AuthService.Principal creator,Input input){
        if(input==null||input.name()==null||input.name().isBlank()||input.name().length()>120||input.permissions()==null||!input.permissions().contains("model.view")||!ALLOWED.containsAll(input.permissions())||!creator.permissions().containsAll(input.permissions()))throw new ValidationException("服务账号须有查看权限，且只能授予当前用户持有的模型权限");
        int days=input.days()==null?30:input.days();if(days<1||days>365)throw new ValidationException("凭据有效期须为1–365天");if(list(project).size()>=100)throw new ValidationException("每项目最多100个服务凭据");
        byte[] random=new byte[32];new java.security.SecureRandom().nextBytes(random);String token=PREFIX+Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        String id=UUID.randomUUID().toString(),username="svc-"+id;String now=Instant.now().toString();
        var stored=new Stored(id,input.name().trim(),digest(token),username,Set.copyOf(input.permissions()),Instant.now().plusSeconds(days*86400L).toString(),creator.username(),now);
        return records.atomic(() -> {records.save(project,"member",username,new ProjectAccess.Member(username,input.permissions().contains("model.edit")?"service-editor":"service-viewer",false));records.save(project,"service-token",stored.digest(),stored);return new Issued(info(stored),token);});
    }
    public void revoke(String project,String id){var stored=records.list(project,"service-token",Stored.class).stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow(() -> new ValidationException("服务凭据不存在"));records.atomic(() -> {records.delete(project,"service-token",stored.digest());records.delete(project,"member",stored.username());return true;});}
    public AuthService.Principal authenticate(String project,String token){
        if(project==null||token==null||!token.startsWith(PREFIX)||token.length()>100)return null;
        var account=records.find(project,"service-token",digest(token),Stored.class).orElse(null);
        if(account==null||!Instant.parse(account.expires()).isAfter(Instant.now()))return null;
        return new AuthService.Principal(account.username(),account.name(),false,Set.of("service"),account.permissions());
    }
}
