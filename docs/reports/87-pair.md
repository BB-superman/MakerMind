# M15.2 / S4–S5 固定端点重布

[回读与前后指纹](87-pair.json)。复用报告 83 已记录的 MIT pcbGeometry、MakerMind 铜间距和嘉立创副本回读，无新增依赖。固定布局、线宽、层叠和两端坐标，搜索水平出线、45° 斜线和可选竖直段。按两个网络顺序求解，保留对方铜障碍，未做联合拆线。只用于当前温湿度计矩形板的局部实验。

无键版两个网络均无更短可行解。带键版 USB_DM 从 8 段降至 2 段，缩短 5.161 mm，USB_DP 未找到替换。原生重开 137 脚匹配，DRC 通过，未连接 0。独立 D001 从 86 降至 75，INTRA 仍有 20 项争议，原件和候选哈希核对通过。正负总铜长差由 −5.100 变为 +0.061 mm，分段差 −2.917 和 +2.978 mm，最大绝对分段差较原先 2.917 mm 略增。过孔仍为 4 对 0，未做时延、阻抗、回流或铺铜复核。只保留实验副本，不自动采用。

复现用 node scripts/repair-c3-bends.mjs local-data/c3-fanout-cyV93u local-data/c3-placed-KvkL77 (Get-Command lceda-pro).Source --pair。无键替换为 c3-fanout-4RcYB3 与 c3-placed-vgZGuP。无改动时返回 2。回归用 node --test runtime/mm/shorten-pairs.test.mjs runtime/mm/whole-board.test.mjs runtime/mm/c3-audit.test.mjs，共 12 项通过。
