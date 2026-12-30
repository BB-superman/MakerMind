# 122 非官方布局布线策略与 C3 迁移建议

仅静态阅读四个非官方仓库的指定附属文件，以固定版本的 Git blob 核对下载内容。未执行第三方脚本，未引入依赖，未改变 C3 工程或制造规则。以下是迁移建议与上游条件，未作性能验证。wujian47 根目录未见许可，仅作方法调研，不复制代码。

共 21 个附属文件、39 个证据段，其中函数实现 24 段。同一函数拆分多项，不能按段数统计独立算法。

## 优先次序

1. 先用 LuweiLiao 的模块边界和保护对象约束改动。按 [C3 当前电路](../../runtime/mm/c3-board.mjs#L54-L64)，U2 的 26、27 脚分别经 R11、R12 接 J2 的两组数据端。R9、R10 属于 CC 支路。
2. 用 spiderman991 的引脚试摆与空通道错角求解作为局部候选生成思路。[项目规则](../../runtime/mm/c3-rules.mjs#L2) 记录线宽下限 8 mil、安全间距 10 mil、轨间字段 6 mil、边距 12 mil。下表用更保守的 10 mil 作为空通道算例，非阻抗设计值。原 J2 自身的异网间距见 [113](113-usbc.md)，移阻容无法消除此问题。
3. 用 wujian47 的实铜回流及硬约束优先原则剔除失败方案。再参考 WuXiaoMuer 进行同预算候选比较。当前不宣称有完整通过的候选。

## LuweiLiao/jlceda-skill

固定提交 7c3bf1b428ad28224d98bc971328ec8eb66d39a4 · [MIT](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/LICENSE)

| 位置与函数 | 策略 | 条件与数值 | 限制 | C3 建议 |
|---|---|---|---|---|
| [module-workflow.md 5–17](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/references/module-workflow.md#L5-L17) · 文档 | 摆位 · 先按真实脚网确定服务对象，再比较外围朝向、共面及出口 | 电路已知且可追溯物理焊盘。26/27为C3脚序 | 不能把源端电阻挪到负载端来求对齐 | 依U2的26/27脚与R11/R12的实际连接比较成组旋转，同号地盘按物理盘保存 |
| [module-workflow.md 21–26](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/references/module-workflow.md#L21-L26) · 文档 | 布线 · 先尝试同层直达，再换出口、调位置或短距换层 | 普通信号可在主干引短支。不规定固定孔数 | 时序支路和热孔不能机械套普通过孔规范 | SDA和SCL评估共同通道，USB差分按实际拓扑单独走 |
| [module-workflow.md 30–34](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/references/module-workflow.md#L30-L34) · 文档 | 变更 · 按完整线路辨认跨模块铜段和边界接点 | 只改已指定局部。按图元ID对账 | 不能按网名批删，移孔需处理所有相接层 | J2换型前标记VBUS及GND通向U3的受保护部分 |
| [tool-verification.md 5–9](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/references/tool-verification.md#L5-L9) · 文档 | 几何 · 以不对称封装校准镜像且按对象类型量间距 | 接口可能直接返回世界坐标。区分6mil轨间字段和10mil安全间距 | 不能把原生世界坐标重复旋转，矩形包络仅筛查 | 用J2实盘复算异网最小距 |
| [tool-verification.md 13–17](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/references/tool-verification.md#L13-L17) · 文档 | 恢复 · 把删除原因、修改前状态和重接写成计划，超时后先回读 | 仅在可恢复副本处理。无默认次数 | 不重放已完成步骤，动作日志不等于验收 | 对R11移位与旧线重接整组恢复 |
| [record_utils.py 39–43](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/scripts/record_utils.py#L39-L43) · object_digest | 证据 · 对排序的紧凑JSON计算对象指纹 | 须保持数值与文本序列化一致。SHA256 | 对象摘要不代表实际连通 | 对比候选前后的锁定对象 |
| [check_edit_scope.py 11–59](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/scripts/check_edit_scope.py#L11-L59) · check_edit_scope | 变更 · 检查可编辑集与保护集、旧对象摘要和跨界重接记录 | 输入需完整分类并声明删除图元。至少1条删除记录 | 对纯新增计划不直接适用，也未执行重接 | 比较替换J2时哪些关联铜段必须保留 |
| [check_review.py 14–35](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/scripts/check_review.py#L14-L35) · check_review | 覆盖 · 全板模式要求请求覆盖清单全部网络，延期另列 | 需要网络清单及审查对象。全网集合相等 | 无法发现清单上游漏采网络 | 和原理图脚网再交叉核对，不用USB局部结果替代整板 |
| [check_review.py 56–101](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/scripts/check_review.py#L56-L101) · check_review | 证据 · 校核图元摘要、证据层、图像头和文件哈希 | 实际对象与截图记录必须可关联。PNG或JPEG | 不能识别图片中电路是否正确 | 逐层留存J2槽、天线下方和传感器回流证据 |

## wujian47/easyeda-pcb-layout-skill

固定提交 fcd646fb5e664d7e623cd62cfedd64f94ebf4599 · 根目录未见许可

| 位置与函数 | 策略 | 条件与数值 | 限制 | C3 建议 |
|---|---|---|---|---|
| [layout-patterns.md 29–34](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/references/layout-patterns.md#L29-L34) · 文档 | 回流 · 按截面和层叠决定差分几何，沿实际覆盖检查回流 | 需知道具体参考层。双层优先保留一面地 | 不能由平面名或两条等长线推导阻抗 | C3优先保留USB下方连续地，逐段检查下层切割 |
| [component_collision.py 6–44](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/component_collision.py#L6-L44) · analyze | 几何 · 区分本体、焊盘、缺失边界和不完整快照 | 需声明检查范围。数据不全保留未知 | 代理框不等于实体 | J2开槽和屏幕插拔需要额外机械包络 |
| [component_collision.py 48–94](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/component_collision.py#L48-L94) · analyze | 几何 · 按同面关系区分实体接触、交叠、净距不足及越界 | 需实际器件轮廓和板框。接触和重叠分别计 | 不逐一比较同一器件内部焊盘 | 不能用它清除原J2内部10mil间距问题 |
| [layout_score.py 10–58](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/layout_score.py#L10-L58) · analyze | 评分 · 以焊盘坐标求网络半周长、脚间距离、对齐跨度与实体间隙 | 引脚距离要求端点唯一。HPWL等于横纵跨度之和 | 同号多盘时目标可能无法求值，半周长不等于实线长 | 分开评分U3输入电容、输出电容及USB通道 |
| [layout_score.py 61–90](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/layout_score.py#L61-L90) · analyze | 评分 · 按目标比值截顶后加权，另判断硬限和输入缺失 | 间隙越大越好，其余距离越小越好。100分封顶，默认权重1 | 软分即使存在也不能覆盖硬错误 | C3先去掉冲突候选再比较局部指标 |
| [compare_routes.py 24–89](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/compare_routes.py#L24-L89) · net_geometry | 连通 · 根据线宽扩张中心线，将盘与过孔按层求几何可达 | 需要明确端点和过孔覆盖层。最少2个不同端点 | 仅建模传入铜对象，不能替代铺铜后的完整连通 | 对比串阻前后各段，另查GND实铺 |
| [compare_routes.py 139–179](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/compare_routes.py#L139-L179) · analyze | 对比 · 先查同修订DRC、未连、覆盖，再量线长、过孔、重叠和配对偏差 | 需要明确同一批网络。违规和飞线要求0 | 有分支的差分候选不能简单做总长度差 | J2双插向分支与U2串阻后主干分开量 |
| [compare_routes.py 212–242](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/compare_routes.py#L212-L242) · analyze | 对比 · 核端点签名后仅按合格候选的多指标非支配集选优 | 指标方向统一按小者优。至少2个合格候选 | 不足两个合格结果不输出前沿 | 先查全部18网适用性，再比较绕行与孔数 |
| [return_path.py 94–131](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/return_path.py#L94-L131) · analyze | 回流 · 将中心线与具有实际线宽的带状路径分别投影，计算未覆盖长度、面积与最长缺口 | 需有实际参考铜边界。长度mm，面积mm² | 不能拿铺铜边界替代重建后的填充体 | 检查USB_DP与USB_DM底层地缺口 |
| [return_path.py 165–211](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/return_path.py#L165-L211) · analyze | 回流 · 校验换层端点与参考网，找两层孔环都有铜接触的最近回流孔 | 必须知道孔径、直径、层和参考网。端点容差1e-5模型单位 | 不同参考网转为人工检查，未证实不等于无风险 | 区分信号孔和能承担回流的地孔 |
| [trace_corners.py 13–25](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/trace_corners.py#L13-L25) · angle | 布线 · 用两向量叉积绝对值及点积求夹角 | 已知同一接点的两条出边。默认偏好120度 | 倾向角是审查参数，不自动设为板厂规则 | 保留C3当前方向约束并记录急折 |
| [trace_corners.py 48–98](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/scripts/trace_corners.py#L48-L98) · analyze | 布线 · 将重复长度、支路接点、盘孔附近事件和普通转角分开 | 需要完整的盘孔及线数据。节点度大于2视为分叉 | 节点附近缺几何只能报未知 | 对R11和R12出线避免把盘内接点误报为普通折角 |

## spiderman991/easyeda-pcb-craft

固定提交 1d9ac97873409c71a5340164cab31485761d0669 · [MIT](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/LICENSE)

| 位置与函数 | 策略 | 条件与数值 | 限制 | C3 建议 |
|---|---|---|---|---|
| [place_by_pin.py 79–110](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/place_by_pin.py#L79-L110) · prepare | 摆位 · 以固定源脚为参照筛选另一端朝外的两脚贴片件旋转姿态 | 同面、可移动、方向正交。0、90、180、270度 | 底面仅平移且须唯一姿态 | 用于R11和R12，不适用于多脚J2 |
| [place_by_pin.py 113–131](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/place_by_pin.py#L113-L131) · prepare.at | 摆位 · 沿出线轴和法向偏置目标脚，再围绕该脚变换锚点与外框 | 已知源脚、目标脚和器件姿态。mil坐标 | 不按中心对齐替代脚对齐 | 保持USB串阻靠芯片端，重算另一脚余量 |
| [place_by_pin.py 134–174](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/place_by_pin.py#L134-L174) · plan | 搜索 · 枚举整组共享的轴向距离与横移量 | 快照要求mil、Y向上、无过期标记。轴距最多64，偏移9，可动件32，组合最多576 | 各器件共享位移参数，不能独立设置每颗的搜索值 | 将串阻作为一组，将充电识别下拉单独分组 |
| [place_by_pin.py 175–207](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/place_by_pin.py#L175-L207) · plan | 搜索 · 比较同面外框最近间隙和窗口边界，输出拒绝原因 | 仅用于候选排序。以输入minBoxGap判定 | 缺铜、通孔、禁区与连接验证，不能直接写回 | 候选再过实际盘、USB槽和天线禁区 |
| [channel_plan.py 56–101](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/channel_plan.py#L56-L101) · plan | 布线 · 按主轴归一方向，检验起终顺序与横向节距 | 需要等宽、同层、无障碍、同向的一组线。2至64网，层1或2 | 不混用直行与需侧移的通道，端点反序则拒绝 | 适合USB串阻到U2的空通道，不能包办J2合流 |
| [channel_plan.py 103–143](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/channel_plan.py#L103-L143) · plan | 布线 · 从两端收紧斜段截距区间，取中值并复算所有线段对净距 | 先尝试原端距，失败退至指定节距。整数步长为floor(√2×节距)+1个最小刻度 | 不检查邻网、器件盘或原生规则 | 保守试算8mil线宽加10mil铜间距，水平中心距18mil，45度截距差须略大于25.4558mil |
| [check_channel.py 66–117](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/check_channel.py#L66-L117) · audit | 回读 · 用新增线在计划腿上的区间覆盖识别断口、重叠、漏尾与意外改动 | 同一PCB、只增直线。容差小于宽距较小者的四分之一且每腿长大于两倍容差 | 旧图元自动分裂可能被标为变化，不能证明盘或铜面连接 | 重开核USB拐角被拆段后是否覆盖全长 |
| [project_traces.py 33–82](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/scripts/project_traces.py#L33-L82) · project | 减孔 · 将一段同网同层线投影到另一外层，比对异网线段净距 | 已明确完整支路对象。1至128条不同线段 | 不校验弧、盘、孔、覆铜和时序，不可直接删孔 | 对短暂下底又回顶的信号查能否原层通过 |
| [route-feedback.md 14–16](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/references/route-feedback.md#L14-L16) · 文档 | 重排 · 分辨临时换层、局部缩颈和参考面割裂，再决定调整出口或整组位置 | 需要完整支路与填充几何。不固定孔数 | 地孔不能弥补缺失的整片参考铜 | 先查阻塞来源再调R11及R12，保留承担回流的过孔 |
| [motion-environment.md 31–33](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/references/motion-environment.md#L31-L33) · 文档 | 结构 · 区分环境空气测量与板温测量，检查传导、热风、辐射与通风 | 测环境温湿度时才优先避热。无固定距离 | 没有给出适用于当前壳体的温差保证 | 传感器避开U3和U2热源并与通风口联动 |
| [rf-antennas.md 14–19](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/references/rf-antennas.md#L14-L19) · 文档 | 结构 · 先检查天线和板边关系，底板改变需另行确认 | 原文示例是ESP32-S3。原文15mm不能套用 | 不将其他型号壳内空间当作C3切口 | C3采用项目禁布区和当前型号资料 |

## WuXiaoMuer/pcb-craft

固定提交 ac5b94190b9559aedaa2b84f5207db276ae46038 · [MIT](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/LICENSE)

| 位置与函数 | 策略 | 条件与数值 | 限制 | C3 建议 |
|---|---|---|---|---|
| [validate_skill.py 13–45](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/scripts/validate_skill.py#L13-L45) · validate | 校验 · 校验技能元数据、内部链接及SVG语法 | 用于检查分发包。入口少于500行，描述1至1024字符 | 该函数不读取电路，不作摆位、寻路或DRC | 仅可作为打包质量思路，不能列为可运行布线基线 |
| [multi-candidate-layout.md 14–18](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/references/multi-candidate-layout.md#L14-L18) · 文档 | 基线 · 冻结原板指纹、板框、规则、固定器件及关键网络 | 适合整板对照。原布局单独保留 | 不擅改器件封装和引脚 | 以同一份C3副本派生候选，换J2须另列实验组 |
| [multi-candidate-layout.md 22–31](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/references/multi-candidate-layout.md#L22-L31) · 文档 | 摆位 · 分别重点优化关键链路、跨区通道、电源回路及装配 | 候选必须在模块位置、姿态或通道拓扑上有差异。默认4案 | 小幅挪阻容或仅换顺序不能算新布局，不为凑数解锁 | C3按USB、I2C、电源和传感器气流划分目标 |
| [multi-candidate-layout.md 35–38](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/references/multi-candidate-layout.md#L35-L38) · 文档 | 搜索 · 先检查裸盘，再依次加入孔与邻网定位最早阻塞点 | 局部试布在副本进行。分阶段加障碍 | 不能把局部试走当作整板结束 | 记录USB首个堵点是封装还是先布的电源网 |
| [multi-candidate-layout.md 42–46](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/references/multi-candidate-layout.md#L42-L46) · 文档 | 对比 · 每案同预算多顺序试走，记录最佳实板与平均值 | 相同路由器及补布机会。每案3种顺序，每序补布1次 | 禁止拼接跨轮最优指标 | 可设计四案十二轮实验，未实际运行 |
| [multi-candidate-layout.md 92–98](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/references/multi-candidate-layout.md#L92-L98) · 文档 | 对比 · 对齐共同已通网比较长度及孔数，关键链路同时量局部与总长 | 须另行报告全板未通网络。未知保持空值 | 预测不产生真实铜，不得以共同子集宣称验收 | 比较USB两侧串阻前后总路径，单列地孔和信号孔 |
| [sensor-board.md 5–11](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/examples/sensor-board.md#L5-L11) · 文档 | 结构 · 环境监测示例固定板尺寸和安装空间后再布置USB | 该例以S3四层板为对象。80×60mm，板厚1.6mm，限高15mm | 不能将示例尺寸复制到当前双层C3 | 仅借鉴机械约束先行的顺序 |
