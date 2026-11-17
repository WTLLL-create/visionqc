package com.visionqc.backend.stats;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/stats")
public class StatisticsController {

    private final StatisticsService statisticsService;

    public StatisticsController(StatisticsService statisticsService) {
        this.statisticsService = statisticsService;
    }

    @GetMapping("/overview")
    public StatisticsService.Overview overview() {
        return statisticsService.overview();
    }

    @GetMapping("/defect-distribution")
    public List<StatisticsService.CategoryCount> defectDistribution() {
        return statisticsService.defectDistribution();
    }

    /** 近 N 天缺陷图片趋势；days 收敛到 1~90，避免恶意大区间拖库 */
    @GetMapping("/defect-trend")
    public List<StatisticsService.DailyCount> defectTrend(@RequestParam(defaultValue = "14") int days) {
        return statisticsService.defectTrend(Math.min(Math.max(days, 1), 90));
    }
}
