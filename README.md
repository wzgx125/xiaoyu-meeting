# 小宇会议

这是小宇会议的第一阶段应用外壳。首页只保留「登录」和「加入会议」两个入口。

## 当前真实状态

- 已移除旧版本中跳转到公共 Jitsi 的逻辑。
- 首页、登录表单和加入会议表单已搭建。
- PWA 清单和离线外壳已加入。
- 已新增 `supabase/migrations/001_meeting_core.sql`：用户资料表、会议表、参会记录、登录用户加入/离开会议函数，以及数据库层最多 5 人的并发人数限制。
- 数据库迁移尚未部署；登录和加入会议页面尚未连接认证 API。
- 管理员创建员工账号接口与 LiveKit 令牌接口代码已写入仓库，但尚未部署或验证。
- LiveKit 音视频/屏幕共享客户端尚未接入；Android 原生工程、APK 构建和真机测试尚未完成。
- 图标资源目前仍需核验是否为用户最终确认的个人照片。

## 后续必须完成

1. 创建并配置 Supabase 项目，部署数据库迁移。
2. 部署并测试现有的管理员员工账号创建接口；补充员工停用功能，并确保普通员工不能自行注册或提升权限。
3. 配置 LiveKit 服务和服务端令牌签发；客户端不得持有服务端密钥。
4. 将登录、建会、入会、离会和参会者状态接入前后端。
5. 完成 Android 原生权限、音视频与屏幕共享实现，构建 APK 并在真实设备上测试。

## 安全说明

会议人数限制由数据库事务锁和服务端函数执行，不能只依赖前端计数。Supabase service-role key 与 LiveKit secret 只能放在受保护的服务端环境变量中，不能提交到仓库或放进 APK。

## Android / PWA

当前仓库尚无可供分发的正式 APK。旧的 Jitsi 壳 APK 不属于本项目正式版本，不应分享。


## 已新增的服务端代码（尚未部署）

- `supabase/functions/admin-create-employee`：已编写，验证当前登录用户的管理员角色后才允许创建员工账号；新账号固定为 employee（尚未部署测试）。
- `supabase/functions/livekit-token`：已编写，只有已登录且已加入有效会议的员工才能取得短时 LiveKit 房间令牌；服务端密钥不会发给客户端（尚未部署测试）。
- `supabase/config.toml`：Edge Functions 启用 JWT 验证。
- 数据库迁移中新增 `create_meeting`，为主持人创建会议并加入参会名单。

### 首次部署仍需外部服务凭据

需要创建 Supabase 项目并部署迁移和 Edge Functions；再配置 `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`LIVEKIT_URL`、`LIVEKIT_API_KEY`、`LIVEKIT_API_SECRET`。这些值必须通过 Supabase 的安全环境变量设置，不可提交到 GitHub。

首次管理员需要在 Supabase SQL Editor 中由项目所有者手动提升一个已创建账号：
```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = '你的管理员邮箱');
```

当前尚未完成前端接线、服务部署、Android 原生音视频/屏幕共享和 APK 构建测试。数据库迁移中的 `create_meeting` 函数美元引用语法已修正，但仍需在 Supabase 项目中实际执行验证。