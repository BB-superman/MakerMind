# H4 离线评价接口与证据

基于 1ff5083e 后的 H4 变更。仅使用构造几何与合成检查记录。未执行任何真实工程测试。正式工作流接入属于 H7。

## 使用约定

由评价方调用 runtime/mm/board-evaluation.mjs 的 scoringReference(original,rules) 保存冻结基线，向 evaluateBoard 传入独立的 reference、board、stage、id 和 evidence。候选没有选择豁免项的权限。固定摘要覆盖规则、版本、尺寸上限、器件、局部焊盘偏移、料号封装标识与网络。候选几何摘要独立记录。阶段标识依次为 placement、prePour、postPour、final。

所有长度均为毫米，板原点 (0,0)，矩形板框，层为 1 至 layers，器件与焊盘使用绝对中心。具体规则见 measure-placement、measure-routing、measure-process 三个模块首部和对应测试。显式空清单代表该专项无适用对象，未声明的适用测量不计满分。普通地网也须由基线明确指定 planes、入口 anchor、目标 layers 和 minNeck。温湿度计另启用 forbidPlaneTracks。实铜输入为每层 filled 多边形的 outer 与 holes，非铺铜命令。参考层由 referenceLayers 映射。禁止仅凭铜区数量放行。

最终报告要求版本、参考摘要、几何摘要和来源相符，完整的网表、独立检查、DRC 错误清单为空，并有保存、关闭、重开及回读摘要。入口调用方负责提供可信回读，合成样本通过只说明判定逻辑成立。productionEligible 保持 false。

## 离线检查记录

- node --test runtime/mm/measure-*.test.mjs runtime/mm/board-evaluation.test.mjs runtime/mm/evaluator-v2.test.mjs 通过 49 项，跳过 0 项。
- Python 3.13 以 -I -X utf8 运行 runtime/mm/measure-copper.test.py 通过 7 项。复用已有 Shapely 与仓库铜连通分组，不新增依赖。
- 正常、违规、边界、缺证、规避类示例覆盖板框扩张、焊盘丢失、局部移动、规则替换、拆分反向斜线、参考面缺口、地孔与双面铜岛、过期报告等。测试项数不等于独立策略数。

## 测量限制

- 本体与丝印按旋转矩形测量，穿件取中心线。四分区均衡度为几何指标。温度、绝对阻抗和载流极限不由几何分数推断。
- 电源路径为声明工况下的独立回路估算。平面回流电阻及阻抗依赖外部同版证据。多负载共享回流、盲埋孔、异形板和未支持封装不得作为已验证。
- 几何相交不能代替原生检查。孔壁接触、辐条及实际回流优化留在 H6，正式入口与原生适配留在 H7，真实重开在集中验收执行。

## 追加规则组审计

新增规则组矩阵后再运行 node scripts/verify-h4.mjs，最终 263 项 Node 测试、9 项 Python 测试通过。57 个规则组分别登记正常、违规、边界、缺证、规避用例，允许一个用例提供多项断言。实际名称及源文件摘要见 [H4 结果](h4-results.json)。前面的 49 + 7 是首轮子集，不能相加。
