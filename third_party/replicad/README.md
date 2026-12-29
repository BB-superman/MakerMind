# replicad 来源说明

- 上游：<https://github.com/sgenoud/replicad>
- npm 包：`replicad@1.2.2`
- 许可证：MIT，原文见同目录 `LICENSE`
- 集成方式：直接依赖，固定版本写入 `runtime/package.json` 与锁文件。
- 使用范围：MakerMind 在独立 Node Worker 中调用 `replicad` 的固定实体建模 API，
  生成下壳、上盖、固定柱、M8 螺孔与按键开孔，并导出 STEP/STL。

MakerMind 不把模型文本转换成任意 Replicad/JavaScript。CAD Worker 只接收通过
数值和范围校验的固定参数对象，脚本本身随产品源码受控发布。

OCCT 内核来自 `replicad-opencascadejs@1.2.1`，其许可证与来源说明位于
`third_party/replicad-opencascadejs/`。

决策记录：`docs/reuse-decisions/M8-跨专业版本结构与固件协同.md`。
