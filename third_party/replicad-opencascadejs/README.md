# replicad-opencascadejs 来源说明

- 上游：<https://www.npmjs.com/package/replicad-opencascadejs>
- npm 包：`replicad-opencascadejs@1.2.1`
- 代码来源：Replicad 的 OpenCascade.js 定制构建
- 许可证：LGPL-2.1-only，原文见同目录 `LICENSE`
- 内核上游：Open CASCADE Technology（OCCT）
- 集成方式：未修改的独立 WASM/JavaScript 文件，作为外部 Node Worker 的运行时依赖。

发行包位置：

```text
resources/mm-runtime/node_modules/replicad-opencascadejs/dist/replicad_single.wasm
resources/mm-runtime/node_modules/replicad-opencascadejs/LICENSE
```

MakerMind 没有把 OCCT 静态链接进 Electron 主进程或渲染端。WASM 文件保持独立、
可替换，许可原文随包保留。Worker 只提交固定外壳参数，不执行模型生成的 CAD 脚本。

完整选用理由、候选对比和实机验证结果见
`docs/reuse-decisions/M8-跨专业版本结构与固件协同.md`。
