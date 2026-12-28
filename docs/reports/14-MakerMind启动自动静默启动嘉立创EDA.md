# MakerMind 启动自动静默启动嘉立创 EDA

## 行为

MakerMind 主进程启动时自动执行嘉立创 EDA 环境准备：

1. 自动扫描本机嘉立创 EDA 专业版可执行文件。
2. 如果客户端服务尚未运行，调用官方 CLI `open --headless` 启动隐藏渲染会话。
3. 如果已有后台或可见客户端会话，直接复用，不重复启动。
4. 连接后开始常规的 8 秒会话状态检测。
5. 自动启动不会打开登录窗口；登录仍由左下角头像菜单手动发起。

自动启动只发生在 MakerMind 启动阶段。用户之后手动关闭嘉立创 EDA 时，MakerMind 不会反复强制重新启动它。

## 边界

- 未检测到嘉立创 EDA 专业版时保持“未检测到”状态，不安装软件、不下载非官方客户端。
- 启动隐藏会话不会创建可见编辑器窗口。
- 若用户本来就有可见嘉立创 EDA 窗口，MakerMind 复用该服务，不改变用户已经打开的项目。
- MakerMind 退出时不会主动终止用户可能仍在使用的嘉立创 EDA 服务。

## 代码位置

- 启动流程：`runtime/mm/main.mjs` 的 `autoStartEasyEda()`。
- 隐藏会话与复用逻辑：`runtime/mm/eda.mjs` 的 `startHeadless()`。
- 相关测试：`runtime/mm/test.mjs` 的 “background login starts EasyEDA headless without creating a visible editor window”。
