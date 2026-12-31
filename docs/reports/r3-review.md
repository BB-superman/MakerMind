# R3 生成前决策

通用离线入口 pcbReference 调用 planBoardDesign，工程意图随评分参考及检查点指纹保存。服务图传给布局搜索，手册与用户对同一引脚对取较严距离，缺手册值不设置统一距离。锁定矛盾和服务证据冲突阻止候选。机械区域沿用原有坐标和单位，未知螺柱尺寸不推定。电气回路按供电和回流域规划，verified 始终为 false，后续以铜面实测判断。

用户文本只产生用途线索，手册和参考设计需结构化来源。未自动读手册。决策优先序供评价、布局和复评共用，R4 起逐步接入。温湿度计专用入口和聊天统一接入仍属 R9。

运行 node --test runtime/mm/engineering-intent.test.mjs runtime/mm/component-relations.test.mjs runtime/mm/mechanical-intent.test.mjs runtime/mm/loop-intent.test.mjs runtime/mm/placement-search.test.mjs runtime/mm/pcb-loop.test.mjs，36 项离线通过。未写入嘉立创。
