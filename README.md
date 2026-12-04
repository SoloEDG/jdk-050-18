# 云室粒子轨迹实验台

```sh
npm ci
npm run dev
npm run typecheck
npm run build
```

```sh
docker compose up --build
```

Docker 启动后打开 http://127.0.0.1:8020 。

## JDK-050 迭代：可旋转长形像元与双弧重叠判定

- **探测器采样**：方形方格升级为可旋转的长形像元阵列，可分别设置
  长轴尺寸（8–44 px）、短轴尺寸（3–长轴）、格方向旋转角（0–180°）、
  相邻像元电荷共享比例（0–70%）与单像元饱和限值（0.2–4 CU）。
  旧版 `resolution` 方形记录会自动迁移为轴对齐等轴像元。
- **电荷核算**：每个沉积电荷按 `1−s` 入核心格、`s` 按格内边界邻近度
  分给四个边邻格，五次分配权重和恒为 1；像元同时保留饱和前 `raw` 与
  削顶后输出 `charge = min(raw, saturation)`，核算面板给出沉积总量、
  核心/邻格分配、饱和前总量、实际输出、削顶量与逐像元明细，守恒误差为浮点量级。
- **双弧对照**：左侧「双弧重叠对照」提供两组中心相同、两轨总亮度相等的
  确定性双弧对：
  - 「弱邻信号可分」：跨格微弱邻信号未饱和，筛选栏判定卡给出 **可分离** 及证据链；
  - 「饱和多解」：决定性邻格触及饱和限值，输出只剩「≥ 限值」下界，判定为 **仍有多解**。
  拖动饱和限值滑块可实时看到两种结论翻转。
- **成像视图**：工具栏三段切换「重建轨迹 / 原始像元 / 证据区域」。
  原始像元视图绘制旋转矩形与饱和斜线标记；证据区域视图高亮区分两轨的
  跨格证据像元、弧假设中心线与共同重叠中心。
- **保存与重演**：实验记录保存格方向与完整原始像元证据（`Trial.evidence`）；
  打开记录时用同一对确定性粒子重新采样并复算判定，状态栏提示重演结论是否一致；
  旧版方形记录与含证据的新记录均可导入校验。
- **边缘安全性**：旋转格坐标用 `floor` 唯一映射，0–180° 全角度下每个点
  只属于一个核心格，格线绘制经画布裁剪，边缘不重复采样。

## 本地核算/判定脚本（不参与应用构建）

```sh
./node_modules/.bin/esbuild scripts/verify-detector.ts --bundle --platform=node --format=esm --outfile=/tmp/verify-detector.mjs
node /tmp/verify-detector.mjs
./node_modules/.bin/esbuild scripts/verify-records.ts --bundle --platform=node --format=esm --outfile=/tmp/verify-records.mjs
node /tmp/verify-records.mjs
```

脚本断言电荷守恒、两轨等量、旋转映射唯一、两个案例的判定结论、
确定性重演与存档证据重放一致，以及记录校验/迁移行为。
