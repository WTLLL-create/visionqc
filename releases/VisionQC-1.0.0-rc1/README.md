# VisionQC 1.0.0-rc.1｜发布候选

受控账号登录的工业视觉质检系统。支持设备与批次、采集上传、工单分配、标注、驳回返工、审核通过、审核追溯、任务统计、公开样本和正确率盲测。没有内置默认账号、模拟认证或已跑好的 AI 分数。

## 目录

- app/：Vue 前端、Spring Boot 后端、Flyway 数据库迁移及本机部署入口。
- release-samples/：120 张可分发 VisA JPEG、原始来源和逐图校验清单、许可声明。6 类，每类 10 张正常、10 张缺陷。
- RELEASE-CHECKLIST.md：发布验收边界和上线核对项。

## 本机或服务器部署

1. 安装 Docker 和 Compose。在 app/ 将 .env.example 复制为 .env，只在目标机器存放。
2. 分别生成 MySQL root、业务数据库和管理员三套独立密码。其中管理员密码至少 16 字符、含字母和数字、最多 72 字节。不要重复使用，不要把 .env 加进分发包。首次部署填写 VQC_BOOTSTRAP_USERNAME 和 VQC_BOOTSTRAP_PASSWORD；非空数据库不会自动重置管理员。
3. 执行 docker compose config --quiet，再执行 docker compose up -d --build。前端默认只在 127.0.0.1:8088 监听，后端与 MySQL 不映射宿主端口。
4. 正式服务器使用可信 HTTPS 反向代理转发到 127.0.0.1:8088，由代理覆盖 X-Forwarded-Proto 并启用 HTTPS；保持 VQC_SECURE_COOKIE=true。仅本机 HTTP 验收，才可临时配置 VQC_SECURE_COOKIE=false，禁止沿用这项配置上线。
5. 用初始管理员登录，在「人员管理」建独立的质检员和审核员账号；用实际的两个账号分别验收分配、提交和复核。没有公共注册或共享演示账号。

样本库是只读的，与企业上传和结果隔离。想在业务流程里测试实际图片，可建一个测试设备和批次，再从 release-samples/images 中通过「采集图片」上传选定图片（操作不自动写入生产工作批次）。盲测会对已提交的判定计正确率、覆盖率、漏检和误报，没有预先写入的模型或人员成绩。公开测试图的刻意配比不得用作生产不良率。

## 数据许可与隐私

VisA 来自 Amazon Science，CC BY 4.0。分发时随包保留 release-samples/ATTRIBUTION.txt 和 manifest.json，注明缩放、重编码与改名。示例不含任何项目客户照片、账户数据库、实际工作日志或旧 MVTec AD 非商业测试集。发布代码的许可证、用户隐私说明及业务数据的保存和删除政策，由产品所有者在对外发布前确认。
