# 小宇会议

这是小宇会议的 PWA 外壳第一阶段。首页只保留「登录」和「加入会议」两个入口；进入表单后使用管理员分配的账号或会议号。

## 当前真实状态

- 已移除之前错误版本中跳转到公共 Jitsi 的逻辑。
- 首页与登录/加入会议交互已搭建。
- PWA 清单和离线外壳已加入，可部署为网页并由 Android 浏览器安装。
- **认证 API、管理员后台、私有会议服务、音视频和屏幕共享尚未接通。** 当前提交表单会明确提示服务未接通，不会假装登录成功或进入第三方会议。
- 图标目前是临时占位图，待替换为用户之前提供的个人图片。

## 下一阶段架构

按此前确认的方案接入管理员账号和员工权限（Supabase Auth/数据库）以及私有实时会议服务（LiveKit），限制每场最多 5 人。需要配置对应服务项目与密钥后，才能真实测试通话和屏幕共享。

## Deploy

GitHub Actions Pages workflow publishes this PWA from the repository root. Android users can open the Pages URL in Chrome and choose “Add to Home screen” / “Install app”.
