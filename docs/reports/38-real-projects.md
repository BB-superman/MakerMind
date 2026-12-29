# M10.1 实际工程联调（部分通过）

基线 fb480b97。复用 EasyEdaCliAdapter、MutationService、TaskManager、BlockService，无新增依赖。使用本机嘉立创专业版和源码运行时，未对用户正在运行的安装窗口执行写操作。

执行 node scripts/check-project-switch.mjs <EDA程序> local-data/Cases/M9-Passive-Divider.eprj3 local-data/Cases/M9-Climate-Case.eprj3。脚本复制到独立目录，A/B/A 回读的 PCB 器件数、网络数依次为 4/3、8/5、4/3。两原件目录 SHA-256 清单指纹前后一致。

- A 1c8c4b32902c4a02a9488cb4b4c2f7a0825b737eff07b08716991b81865b7c94
- B a0478ac41bd6345167edea5e3fb2fe4a2789e224dff334a8461c8197d1ebc571

本机证据 local-data/Tests/m101-13e5d2281c634967872603e884f1605b 下 run3、run6 脚本及 m3/m6-real-result.json。R1 改值和 R2 移动之间取消，继续后完成。取消、继续、重复应用后的累计写入调用数为 1、2、2。重建服务读取 completed，恢复检查点后指纹与基线相同。默认 RC 与分压器组合、LED 与 RC 组合均通过回读。M1 原件指纹 ad30d490a6bdfa99523a715c9d677c56d8a2fb56ad605fe4bec97c462158bf59 未变。

仍待安装版单独验证历史对话、跨工程界面切换、失败重试、进程重启、面板检查摘要与检查台一致性。运行时结果不能代替这些测试。

## 打包版补测

在独立配置目录通过 Electron 渲染进程调用实际应用接口。体检结果和导航摘要 A/B/A 均为 2/5/2，默认 RC 模块通过回读。首次变更提案遇到 EDA 就绪探测超时。修复为已选工程借用现有会话检查，副本继续使用 CLI 独立会话，并在就绪探测失败时释放本次打开的会话。未对前台工程执行写入。

补测日志 local-data/m11test2.log。双操作提案 e08054fc-d1f6-49af-9c11-ab2e5c95f7c9 取消后关闭应用，重启恢复需求卡和只讨论状态，任务 0a4b3251-a47d-4c76-9c5d-f5b95c6a0993 重试完成，恢复检查点后副本与基线一致，三份原件复核通过。该次为取消后重试，实际异常后重试只由自动化测试覆盖。尚未实测已关闭标签的完整模型会话回放。
