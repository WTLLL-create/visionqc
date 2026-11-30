package com.visionqc.backend.storage;

import com.visionqc.backend.image.ImageAsset;
import com.visionqc.backend.image.ImageAssetRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 定时清理任务单测：覆盖"上传中途进程退出 / 落盘失败"留下的 STAGED、FAILED 记录。
 * 这是数据库事务无法覆盖文件系统时的兜底路径：不清理会留下永久孤儿文件。
 */
@ExtendWith(MockitoExtension.class)
class StorageCleanupJobTest {

    @Mock
    private ImageAssetRepository imageAssetRepository;
    @Mock
    private FileStorageService storage;

    @Test
    @DisplayName("超过 1 小时的 STAGED：标记 FAILED 并删除暂存文件")
    void staleStagedIsMarkedFailed() {
        ImageAsset asset = mock(ImageAsset.class);
        when(asset.getId()).thenReturn(11L);
        when(asset.getBatchId()).thenReturn(2L);
        when(asset.getFileKey()).thenReturn("half-written.png");
        when(imageAssetRepository.findByStatusAndCreatedAtBefore(eq("STAGED"), any(LocalDateTime.class)))
                .thenReturn(List.of(asset));
        when(storage.resolveFinal(2L, "half-written.png")).thenReturn(Path.of("data", "2", "half-written.png"));

        new StorageCleanupJob(imageAssetRepository, storage).cleanup();

        verify(asset).setStatus("FAILED");
        verify(imageAssetRepository).save(asset);
        verify(storage).deleteQuietly(Path.of("data", "2", "half-written.png"));
    }

    @Test
    @DisplayName("超过 24 小时的 FAILED：删文件并删除记录")
    void oldFailedRecordIsPurged() {
        ImageAsset asset = mock(ImageAsset.class);
        when(asset.getId()).thenReturn(12L);
        when(asset.getBatchId()).thenReturn(2L);
        when(asset.getFileKey()).thenReturn("broken.png");
        when(imageAssetRepository.findByStatusAndCreatedAtBefore(eq("STAGED"), any(LocalDateTime.class)))
                .thenReturn(List.of());
        when(imageAssetRepository.findByStatusAndCreatedAtBefore(eq("FAILED"), any(LocalDateTime.class)))
                .thenReturn(List.of(asset));
        when(storage.resolveFinal(2L, "broken.png")).thenReturn(Path.of("data", "2", "broken.png"));

        new StorageCleanupJob(imageAssetRepository, storage).cleanup();

        verify(storage).deleteQuietly(Path.of("data", "2", "broken.png"));
        verify(imageAssetRepository).deleteById(12L);
        verify(imageAssetRepository, never()).save(any());
    }

    @Test
    @DisplayName("没有超时记录时不产生任何写操作")
    void nothingToCleanup() {
        when(imageAssetRepository.findByStatusAndCreatedAtBefore(anyString(), any(LocalDateTime.class)))
                .thenReturn(List.of());

        new StorageCleanupJob(imageAssetRepository, storage).cleanup();

        verify(imageAssetRepository, never()).save(any());
        verify(imageAssetRepository, never()).deleteById(any(Long.class));
        verify(storage, never()).deleteQuietly(any());
    }
}
