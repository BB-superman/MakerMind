# M19.1 离线成果页双层走线和器件定位

沿用现有 WebGL、STL、嘉立创 PCB 文本与 CAD 任务，无新增依赖。仅解析 PCB 文档内顶底层有网络的 LINE 及 VIA。用矩形板框中心统一 mil 和毫米坐标。按实际线宽显示矩形线段，以圆环显示过孔，未建孔壁和钻孔。器件使用原生位置、角度和模型标题中的长宽高生成近似包络，缺尺寸使用中心标记。未显示焊盘、铺铜、圆弧、真实封装实体或外接显示屏，不作为装配或制造依据。

使用报告 69 两份基线重新导出开发包，未替换成后续未经采用的布线候选。两份 manifest 逐项校验通过。初测顶层误用侧视角，修正后用 Edge 截图检查正反面板体面积、对应线色和三种视图差异。物料报价仍未知，未放行生产。

|版本|走线|过孔|包络|中心标记|ZIP SHA-256|
|---|---:|---:|---:|---:|---|
|V1|267|13|7|18|7d0b06bf0c82333458f2adac24efa9c72c8b9695acca0293bf5e0afa82143105|
|V2|321|18|7|20|632c144b558c98aa6909ef9945a9f23be2023cfee15ad7a12f17586d3c21e07a|

复现使用 node scripts/export-c3.mjs local-data/c3-route-xNgCNO local-data/c3-revision-aebbaf7e，随后 node scripts/check-c3-scene.mjs local-data/deliveries/V1-WhLuWX local-data/deliveries/V2-wuYVDO，替换为新导出的目录。node --test runtime/mm/c3-delivery.test.mjs 两项通过。
