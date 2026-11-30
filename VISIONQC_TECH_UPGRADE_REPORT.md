# VisionQC 轻量化技术升级报告

本次任务书四项要求：Vue 3 + TypeScript 类型化、Playwright 浏览器端验收、图片文件状态与异常恢复、GitHub Actions CI。
改动前的实际状态是：TypeScript 只覆盖了 api / store / router / 两个页面，Fabric 标注页仍是 JS；Playwright 与 CI 都不存在；文件异常恢复的代码已经写了，但失败分支基本没有测试。下面按"改了什么、为什么改、怎么验证"记录，所有数字都是本机实测。

## 1. 基线审计（改动前）

- 分支 `main`，提交 `32c3b78`，工作树干净。
- 前端：`vue-tsc --noEmit` 0 错误，`npm run build` 通过；`AnnotateView.vue` 640 行仍是 `<script setup>`（无 lang="ts"），Fabric 相关逻辑全部无类型。
- 后端：29 项测试，跑真实 MySQL（Docker，3307）。上传成功/格式校验/EXIF/像素上限/角色拒绝有覆盖，失败回滚与孤儿清理没有。
- 仓库没有 `.github/`，没有任何 CI。
- 仓库已有一套 PowerShell 端到端脚本（真实 HTTP + 容器重启 + 审核闭环），不在本次改动范围内。

任务书里"复用现有 Playwright 测试"的前提不成立：仓库里没有 Playwright，也没有任何 spec 文件，这套测试是从零搭的。

## 2. 改动一：Fabric 标注页 TypeScript 化与坐标契约

### 新增 `frontend/src/types/canvas.ts`

把三层坐标系写成可执行的类型和函数，不再散落在组件里：

| 坐标系 | 类型 | 单位 / 范围 | 用途 |
| --- | --- | --- | --- |
| 原图像素坐标 | `PixelRect` | px，x∈[0,imgWidth]，y∈[0,imgHeight] | Fabric 物体几何、拖动/缩放计算 |
| 归一化坐标 | `NormRect` | 0~1，6 位小数 | 唯一入库形态，与窗口/缩放无关 |
| 屏幕坐标 | 事件 `clientX/Y` | CSS px | 只用于鼠标事件，经 viewportTransform 反算 |

文件头注释写明三者换算关系、`viewportTransform = [scaleX, 0, 0, scaleY, tx, ty]` 的反变换公式，以及后端校验边界（`0 ≤ x ≤ 0.999999`、`0 < w ≤ 1`）。`clampPixelRect`、`isValidNormRect`、`toNormRect`、`toPixelRect` 都由这里统一提供，组件只调函数。

### `AnnotateView.vue` 迁移到 `lang="ts"`

- 画布、底图、任务、类别、标注列表、当前选中框全部显式类型；Fabric 事件对象用局部 `PointerEventLike` 收敛，避免依赖 Fabric 内部泛型。
- 保存前用 `isValidNormRect` 做整批校验，越界框直接拦在本地，不发请求。
- `vue-tsc` 的 `noUnusedLocals` / `noUnusedParameters` 打开，改造过程中确实抓到问题（见下）。

### 改造中发现并修掉的问题

**1）Fabric 7 把 `originX/originY` 的默认值改成了 `center`（v6 是 `left/top`）。**

代码一直按"`left/top` 是矩形左上角"来算，实际运行时时 `left/top` 是中心点，后果是：

- 从库里读出的框，画在画布上整体偏移半个宽高；
- 新画的框，入库的 `xNorm = left / imgWidth` 其实是中心点除以宽，坐标比真实左上角大 `w/2`；
- 审核预览层按百分比定位（`left: xNorm*100%`），和标注页看到的框对不上。

这个问题是被 Playwright 用例逼出来的：在画布上按"框中心"拖动，结果框没移动、反而被放大了——因为那个点在 Fabric 眼里是右下角控制点。修复方式是在 `baseRectStyle()` 里显式固定 `originX: 'left'`、`originY: 'top'`，绘制与回读共用同一份样式。

**2）画布尺寸变化后不重新适配视图。**

原来只在 `window.resize` 时改画布尺寸，`viewportTransform` 保持不变：窗口变宽或变窄之后，底图不再居中，极端情况下会有一截落在可视区外；`onMounted` 里如果容器还没完成布局，`fitView` 也没有第二次重算的机会。修复：用 `ResizeObserver` 监听容器，尺寸变化时同步画布并在用户没手动调过视图时重新 fit；用户手动缩放/平移过则保留当前视图（`userAdjustedView` 标记）。

**3）类型镜像与后端契约不一致（改造时才暴露）。**

`AnnotationInput` 少了后端 `@NotNull` 的 `imgWidth`、`imgHeight`。JS 页面直接透传对象，类型检查不出来；迁移后按后端 `AnnotationBatchRequest` 补齐。

## 3. 改动二：Playwright 真实浏览器验收

### 结构

- `frontend/playwright.config.ts`：Chromium，`webServer` 自动起 Vite（127.0.0.1:5173），失败留 trace + 截图。
- `e2e/support/png.ts`：手写 PNG 编码器生成固定 800×600 网格底图，不引第三方依赖，像素每次一致。
- `e2e/support/mock-api.ts`：用 `page.route` 固定接口返回（任务、图片二进制、类别、标注读写、审核动作），并记录每次保存的 payload。
- `e2e/support/canvas.ts`：复刻 `fitView` 的换算、解析右侧列表的 `x=…,y=…` 文本、等待 `data-ready` 与两帧渲染。
- `e2e/annotate.spec.ts`：9 条用例。

### 用例与断言

| 用例 | 验证点 |
| --- | --- |
| 矩形框选 → 保存 → 刷新回读 | 画的 200×150 原图像素区域，归一化值误差 <0.005；入库 payload 与界面显示 3 位小数一致；刷新后完全一致 |
| 缩放 + 平移只影响显示 | 1.2× 缩放两次、平移 60/40px 后再保存，payload 与缩放前逐位相同（1e-6） |
| 缩放平移后新画框 | 按 viewport 反算目标屏幕点，落点对应原图 (100,100,120,90)，误差 <0.006 |
| 拖动已有框 | 位移换算回原图坐标误差 <0.006，宽高不变（<0.002） |
| 拖拽右下角缩放 | 左上角不动（<0.003），宽高增量符合屏幕位移/缩放比（<0.008） |
| 换窗口尺寸回读 | 1280×800 画、1680×960 回读，画布宽度确实变了，归一化坐标不变 |
| 审核预览坐标 | 预览层 `.defect-box` 相对图片的 left/top/width/height 比例与 `xNorm/yNorm/wNorm/hNorm` 误差 <0.01 |
| 保存失败重试 | 后端 500 时弹错误提示、画布标注不丢、payload 未提交；再点保存成功 |
| 驳回后继续修改 | 审核页填原因驳回 → 状态 REJECTED；换回质检员进标注页，原框仍在且可编辑，补框保存后 payload 为 2 个框 |

### 边界说明

后端接口是 route mock，不是真实后端联调。这样能稳定验证前端坐标链路与交互，后端的落库精度、权限、状态机由 40 项 Java 测试覆盖，两边是分开验证的，报告里不合并成"全链路已验证"。

产物：`frontend/test-results/<用例>/trace.zip`（9 份，`--trace on` 那轮）、`annotate-saved.png`、`review-preview.png`。目录已 gitignore。

## 4. 改动三：文件状态与异常恢复

代码里原本已有 `STAGED → ACTIVE / FAILED / DELETED` 状态机、暂存目录、原子移动、SHA-256 去重和定时清理任务，缺的是失败路径的测试。这次按任务书列的 7 类场景补齐：

| 场景 | 现有实现 | 本次验证 |
| --- | --- | --- |
| 上传中进程中断 | STAGED 记录由 `StorageCleanupJob` 超 1 小时标记 FAILED 并删文件 | 新增 `StorageCleanupJobTest`（3 项） |
| 落盘失败 | `promoteToFinal` 抛错 → `markFailed` + 删暂存 + 返回失败 | 新增单测，断言标记 FAILED、清暂存、不建任务 |
| 重复上传 | 批次内按 SHA-256 幂等返回已有记录 | 已有集成测试；新增"命中 FAILED 记录时拒绝复用" |
| 状态不一致 | 只有 ACTIVE 可读，STAGED/FAILED 一律 404 | 新增单测 `resolveFileRejectsNonActiveImage` |
| 孤儿记录（库有文件没了） | `Files.isReadable` 失败 → 404 并提示联系管理员 | 新增单测 `resolveFileHandlesOrphanRecord` |
| 越权跨任务读取 | `assertCanView` / `assertInspectorOwns` | 新增集成测试：另一质检员读、写均 403，且未落库 |
| 网络中断 | 前端 axios 拦截器提示错误，画布状态不丢 | 新增 E2E：500 后重试成功 |

后端测试从 29 项增加到 40 项：`ImageServiceFailureTest` 7 项、`StorageCleanupJobTest` 3 项、`AnnotationIntegrationTest` 增加 1 项越权用例。

## 5. 改动四：GitHub Actions

`.github/workflows/ci.yml`，push 到 `main` 与所有 PR 触发，两个 job：

- **backend**：JDK 17（temurin）+ Maven 缓存 + MySQL 8.4 service（映射 3307，与 docker-compose 一致），`mvn -B -ntp verify`，上传 surefire 报告。
- **frontend**：Node 22 + `npm ci` → `npm run typecheck` → `npm run build` → `npx playwright install --with-deps chromium` → `npx playwright test`，上传 `playwright-report` 与 `test-results`。

没有 `continue-on-error`，没有静默跳过：任一步失败 job 就红。

## 6. 实测结果（本机）

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 后端 | `mvn test`（MySQL 8.4 容器） | 40 通过 / 0 失败 / 0 跳过，测试执行约 20s |
| 前端类型 | `npm run typecheck` | 0 错误 |
| 前端构建 | `npm run build` | 成功（有 echarts 造成的 >500kB chunk 警告，非错误） |
| 依赖一致性 | `npm ci` | 183 包，lockfile 与 package.json 一致 |
| 浏览器验收 | `npx playwright test` | 9 通过 / 0 失败，约 12s |
| Workflow 语法 | PyYAML 解析 | 两个 job、push/PR 触发器均正确 |
| CI 远端 | GitHub Actions #1–#4（#4 为 9 条 E2E 的 c6ce90f） | 4 次全部成功，单次 1m01s–1m16s |

## 7. 尚未验证 / 已知边界

1. **CI 只在 push 场景跑过**。远端 #1–#4 全部成功（最新一次含 9 条 E2E）；PR 触发已配置，但还没有真实 PR 验证。
2. **Playwright 的后端是 mock**。真实后端联调仍依赖 `scripts/e2e-upload-regression.ps1`、`scripts/e2e-review-workflow.ps1`（需要整套 compose 起后端，本轮未重跑）和 40 项 Java 测试。
3. **只测了 Chromium**。Safari / Firefox 未测，Canvas 事件在触屏设备上的行为也未测。
4. **"上传中重启"是定时任务兜底验证**，不是真的 kill -9 进程注入；进程被杀时正在写的暂存文件在 1 小时后才会被清。
5. **大图性能未测**。上限 25MP，Fabric 在这种尺寸下的缩放帧率没有数据。
6. **审核通过与再次提交的 UI 路径没有单独 E2E**：驳回→回标注页→补框保存已覆盖，通过（approve）与 SUBMITTED 之后的再次提交只有后端状态机测试（`ReviewWorkflowIntegrationTest`、`TaskStatusTest`）。
7. **并发重复上传**只有数据库唯一约束兜底，没有并行请求的测试。

## 8. 三个可以如实写进简历的亮点

**一、标注坐标链路：三层坐标系 + 归一化入库，用浏览器测试锁死精度**

问题：画布缩放/平移后坐标容易漂，审核预览和标注页对不上。
技术：TypeScript 类型系统 + Fabric.js v7 + Playwright。
实现：把原图像素坐标、归一化坐标、屏幕坐标拆成独立类型与纯函数，入库只存 6 位小数的归一化值；组件层只做事件与渲染。
验证：9 条真实浏览器用例，框选、拖动、角点缩放、缩放平移后绘制、换窗口尺寸回读的坐标误差均在 0.008 以内（原图 800px 下约 6px），并借此发现并修复 Fabric 7 origin 默认值变更导致的半框偏移。

**二、上传一致性：状态机 + 补偿 + 定时兜底，失败路径有测试**

问题：文件系统和数据库两个存储，事务回滚不了已写入的文件。
技术：Spring Boot + JPA + 定时任务 + Mockito。
实现：STAGED → ACTIVE/FAILED 状态机，落盘失败标记 FAILED 并清暂存，STAGED 超时由清理任务回收，读取只认 ACTIVE。
验证：后端 40 项测试（真实 MySQL），其中 11 项专门覆盖失败分支与越权读取。

**三、CI 门禁：类型、构建、接口、浏览器四层都在 PR 上跑**

问题：前端改动靠人工点，坐标类回归肉眼看不出来。
技术：GitHub Actions + Maven + Playwright。
实现：两个并行 job，后端接 MySQL service 跑 `mvn verify`，前端 `npm ci → typecheck → build → playwright`，失败上传 trace。
验证：本地按同款命令全绿（40 + 9），远端 CI 连续四次通过（1m01s–1m16s）。

## 9. 复现命令

```powershell
# 后端（需要 Docker MySQL 3307，或 docker compose up -d mysql）
cd backend
mvn test

# 前端
cd frontend
npm ci
npm run typecheck
npm run build
npx playwright install chromium
npx playwright test

# 单独看某条浏览器用例的 trace
npx playwright show-trace test-results/<用例目录>/trace.zip
```

## 10. 修改文件与回滚

新增：

- `frontend/src/types/canvas.ts`
- `frontend/playwright.config.ts`
- `frontend/e2e/annotate.spec.ts`
- `frontend/e2e/support/{png,mock-api,canvas}.ts`
- `backend/src/test/java/com/visionqc/backend/image/ImageServiceFailureTest.java`
- `backend/src/test/java/com/visionqc/backend/storage/StorageCleanupJobTest.java`
- `.github/workflows/ci.yml`

修改：

- `frontend/src/views/AnnotateView.vue`（TS 化 + origin 修复 + ResizeObserver + data-ready）
- `frontend/src/api/types.ts`（`AnnotationInput` 补 `imgWidth/imgHeight`）
- `frontend/package.json`、`frontend/package-lock.json`（`@playwright/test`、`test:e2e`）
- `backend/src/test/java/com/visionqc/backend/annotation/AnnotationIntegrationTest.java`（+1 越权用例）
- `README.md`（Playwright 与 CI 说明）
- `.gitignore`（Playwright 产物）

回滚：以上改动集中在一次提交，`git revert <commit>` 即可；没有数据库迁移，没有接口契约变更（`AnnotationInput` 只是把后端已有的必填字段补进类型）。
