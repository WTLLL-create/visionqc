package com.visionqc.backend.stats;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.visionqc.backend.support.TestSupport;
import com.visionqc.backend.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 统计接口集成测试：走完整审核闭环后核对指标口径。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StatisticsIntegrationTest {

    @Autowired MockMvc mockMvc;
    @Autowired TestSupport support;
    @Autowired ObjectMapper objectMapper;

    private User admin;
    private User inspector;
    private User reviewer;
    private Long taskId;

    private RequestPostProcessor asAdmin() {
        return user(TestSupport.appUser(admin, "ADMIN"));
    }

    private RequestPostProcessor asInspector() {
        return user(TestSupport.appUser(inspector, "INSPECTOR"));
    }

    private RequestPostProcessor asReviewer() {
        return user(TestSupport.appUser(reviewer, "REVIEWER"));
    }

    @BeforeEach
    void setUp() throws Exception {
        support.cleanBusinessTables();
        admin = support.createUser("ADMIN");
        inspector = support.createUser("INSPECTOR");
        reviewer = support.createUser("REVIEWER");

        var batch = support.createBatch();
        String uploadBody = mockMvc.perform(multipart("/api/v1/images/upload/" + batch.getId())
                        .file(new MockMultipartFile("files", "p.png", "image/png",
                                TestSupport.pngBytes(800, 600)))
                        .with(asAdmin()).with(csrf()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        taskId = objectMapper.readTree(uploadBody).get(0).get("taskId").asLong();
    }

    /** 分配 → 开始 → 标注 2 框（划痕+凹陷）→ 提交 → 通过 */
    private void approveWithTwoDefects() throws Exception {
        postAction("assign", asAdmin(), "{\"inspectorId\":" + inspector.getId() + ",\"version\":0}");
        postAction("start", asInspector(), "{\"version\":1}");
        String annotations = """
                {"annotations":[
                 {"categoryId":1,"x":0.1,"y":0.1,"w":0.2,"h":0.2,"imgWidth":800,"imgHeight":600,"note":"划痕"},
                 {"categoryId":2,"x":0.4,"y":0.4,"w":0.2,"h":0.2,"imgWidth":800,"imgHeight":600,"note":"凹陷"}]}
                """;
        mockMvc.perform(put("/api/v1/tasks/{id}/annotations", taskId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(annotations)
                        .with(asInspector()).with(csrf()))
                .andExpect(status().isOk());
        postAction("submit", asInspector(), "{\"version\":2}");
        postAction("approve", asReviewer(), "{\"version\":3,\"comment\":\"通过\"}");
    }

    private void postAction(String action, RequestPostProcessor actor, String body)
            throws Exception {
        mockMvc.perform(post("/api/v1/tasks/{id}/{action}", taskId, action)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .with(actor).with(csrf()))
                .andExpect(status().isOk());
    }

    private JsonNode getJson(String path, RequestPostProcessor actor) throws Exception {
        // MockHttpServletResponse 默认 ISO-8859-1，中文需显式按 UTF-8 解码
        return objectMapper.readTree(mockMvc.perform(get(path).with(actor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test
    void 审核通过后各项统计口径正确() throws Exception {
        // 提交待审：pendingReview=1，缺陷数不计（口径只认已通过任务）
        postAction("assign", asAdmin(), "{\"inspectorId\":" + inspector.getId() + ",\"version\":0}");
        postAction("start", asInspector(), "{\"version\":1}");
        mockMvc.perform(put("/api/v1/tasks/{id}/annotations", taskId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"annotations\":[{\"categoryId\":1,\"x\":0.1,\"y\":0.1,\"w\":0.2,\"h\":0.2,\"imgWidth\":800,\"imgHeight\":600}]}")
                        .with(asInspector()).with(csrf()))
                .andExpect(status().isOk());
        postAction("submit", asInspector(), "{\"version\":2}");

        JsonNode before = getJson("/api/v1/stats/overview", asReviewer());
        assertThat(before.get("totalImages").asLong()).isEqualTo(1);
        assertThat(before.get("approved").asLong()).isZero();
        assertThat(before.get("pendingReview").asLong()).isEqualTo(1);
        assertThat(before.get("defectImages").asLong()).isZero();

        // 通过后：approved=1、待审清零、缺陷图片数=1（多框只计一次）
        postAction("approve", asReviewer(), "{\"version\":3,\"comment\":\"通过\"}");

        JsonNode overview = getJson("/api/v1/stats/overview", asReviewer());
        assertThat(overview.get("approved").asLong()).isEqualTo(1);
        assertThat(overview.get("pendingReview").asLong()).isZero();
        assertThat(overview.get("defectImages").asLong()).isEqualTo(1);

        // 分布：审核通过的任务上有 1 个划痕标注
        JsonNode dist = getJson("/api/v1/stats/defect-distribution", asReviewer());
        List<String> names = new java.util.ArrayList<>();
        dist.forEach(n -> names.add(n.get("category").asText()));
        assertThat(names).contains("划痕");
        JsonNode scratch = findCategory(dist, "划痕");
        assertThat(scratch.get("count").asLong()).isEqualTo(1);

        // 趋势：今天恰好 +1，且区间天数与请求一致
        JsonNode trend = getJson("/api/v1/stats/defect-trend?days=7", asReviewer());
        assertThat(trend.size()).isEqualTo(7);
        assertThat(trend.get(6).get("date").asText()).isEqualTo(LocalDate.now().toString());
        assertThat(trend.get(6).get("count").asLong()).isEqualTo(1);
        assertThat(trend.get(0).get("count").asLong()).isZero();
    }

    @Test
    void 两个缺陷类别的分布计数正确() throws Exception {
        approveWithTwoDefects();
        JsonNode dist = getJson("/api/v1/stats/defect-distribution", asReviewer());
        assertThat(findCategory(dist, "划痕").get("count").asLong()).isEqualTo(1);
        assertThat(findCategory(dist, "凹陷").get("count").asLong()).isEqualTo(1);
        // 未用到的类别计 0，保证看板坐标轴完整
        assertThat(findCategory(dist, "裂纹").get("count").asLong()).isZero();
    }

    @Test
    void 质检员无权访问统计() throws Exception {
        mockMvc.perform(get("/api/v1/stats/overview").with(asInspector()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/stats/defect-trend").with(asInspector()))
                .andExpect(status().isForbidden());
    }

    private JsonNode findCategory(JsonNode dist, String name) {
        for (JsonNode n : dist) {
            if (name.equals(n.get("category").asText())) {
                return n;
            }
        }
        throw new AssertionError("分布中缺少类别: " + name);
    }
}
