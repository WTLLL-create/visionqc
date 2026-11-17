package com.visionqc.backend.stats;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 质量统计查询。
 *
 * 指标口径（前端看板与后端统一）：
 * - 缺陷图片数：存在标注且已审核通过的任务数，多框只计一次；
 * - 每日缺陷趋势：按审核通过时间（任务 updated_at）统计的缺陷图片数/日。
 *
 * 统计直接走 SQL 聚合，不把业务行拉进内存再过滤。
 */
@Service
public class StatisticsService {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ISO_LOCAL_DATE;

    private final JdbcTemplate jdbc;

    public StatisticsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Overview overview() {
        long totalImages = requireLong(
                "SELECT COUNT(*) FROM image_assets WHERE status = 'ACTIVE'");
        long approved = requireLong(
                "SELECT COUNT(*) FROM inspection_tasks WHERE status = 'APPROVED'");
        long pendingReview = requireLong(
                "SELECT COUNT(*) FROM inspection_tasks WHERE status = 'SUBMITTED'");
        long defectImages = requireLong("""
                SELECT COUNT(DISTINCT t.id)
                FROM inspection_tasks t
                JOIN annotations a ON a.task_id = t.id
                WHERE t.status = 'APPROVED'
                """);
        return new Overview(totalImages, approved, pendingReview, defectImages);
    }

    /** 已通过审核任务上的标注按类别计数；未用到的启用类别计 0，便于看板画满坐标轴 */
    @Transactional(readOnly = true)
    public List<CategoryCount> defectDistribution() {
        return jdbc.query("""
                        SELECT c.name AS category, COUNT(t.id) AS count
                        FROM defect_categories c
                        LEFT JOIN annotations a ON a.category_id = c.id
                        LEFT JOIN inspection_tasks t ON t.id = a.task_id AND t.status = 'APPROVED'
                        WHERE c.enabled = 1 AND c.deleted = 0
                        GROUP BY c.id, c.name
                        ORDER BY count DESC, c.name
                        """,
                (rs, i) -> new CategoryCount(rs.getString("category"), rs.getLong("count")));
    }

    /** 近 N 天缺陷图片趋势：区间内每天一行，无数据的日期补 0 */
    @Transactional(readOnly = true)
    public List<DailyCount> defectTrend(int days) {
        LocalDate today = LocalDate.now();
        LocalDate start = today.minusDays(days - 1L);
        Map<LocalDate, Long> byDay = new LinkedHashMap<>();
        for (LocalDate d = start; !d.isAfter(today); d = d.plusDays(1)) {
            byDay.put(d, 0L);
        }
        jdbc.query("""
                        SELECT DATE(updated_at) AS d, COUNT(DISTINCT t.id) AS cnt
                        FROM inspection_tasks t
                        WHERE t.status = 'APPROVED' AND updated_at >= ?
                        GROUP BY DATE(updated_at)
                        """,
                rs -> {
                    LocalDate day = rs.getDate("d").toLocalDate();
                    byDay.put(day, rs.getLong("cnt"));
                },
                start.atStartOfDay());
        List<DailyCount> result = new ArrayList<>(byDay.size());
        byDay.forEach((day, count) -> result.add(new DailyCount(day.format(DATE), count)));
        return result;
    }

    private long requireLong(String sql) {
        Long value = jdbc.queryForObject(sql, Long.class);
        return value == null ? 0 : value;
    }

    public record Overview(long totalImages, long approved, long pendingReview, long defectImages) {}

    public record CategoryCount(String category, long count) {}

    public record DailyCount(String date, long count) {}
}
