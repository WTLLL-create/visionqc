package com.visionqc.backend.image;

import com.visionqc.backend.batch.ProductionBatch;
import com.visionqc.backend.batch.BatchRepository;
import com.visionqc.backend.common.BusinessException;
import com.visionqc.backend.storage.FileStorageService;
import com.visionqc.backend.task.TaskRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 上传失败路径的单测：不依赖数据库，专门覆盖"文件与数据库状态不一致"的分支。
 * 集成测试（ImageUploadIntegrationTest）跑真实 MySQL，覆盖正常链路与校验拒绝；
 * 这里补的是磁盘/移动失败后的补偿动作，以及未激活、文件缺失时的读取拦截。
 */
@ExtendWith(MockitoExtension.class)
class ImageServiceFailureTest {

    private static final long BATCH_ID = 20L;

    @Mock
    private ImageAssetRepository imageAssetRepository;
    @Mock
    private ImageTransactionalOps ops;
    @Mock
    private FileStorageService storage;
    @Mock
    private BatchRepository batchRepository;
    @Mock
    private TaskRepository taskRepository;

    private ImageService service;

    @BeforeEach
    void setUp() {
        service = new ImageService(imageAssetRepository, ops, storage, batchRepository, taskRepository);
        ReflectionTestUtils.setField(service, "maxImageBytes", 10L * 1024 * 1024);
        ReflectionTestUtils.setField(service, "maxImagePixels", 25_000_000L);
    }

    /** 上传用例前置：批次存在且为 OPEN */
    private void stubOpenBatch() {
        ProductionBatch openBatch = mock(ProductionBatch.class);
        when(openBatch.getStatus()).thenReturn("OPEN");
        when(batchRepository.findByIdAndDeletedFalse(BATCH_ID)).thenReturn(Optional.of(openBatch));
    }

    private MockMultipartFile imageFile() {
        return new MockMultipartFile("files", "part.png", "image/png", new byte[]{1, 2, 3});
    }

    private void stubValidPng(Path staged) throws IOException {
        when(storage.saveToStaging(any(), anyString())).thenReturn(staged);
        when(storage.detectImageFormat(staged)).thenReturn("png");
        when(storage.readImageSize(staged)).thenReturn(new int[]{800, 600});
        when(storage.decodeMatches(staged, 800, 600)).thenReturn(true);
        try {
            when(storage.sha256(staged)).thenReturn("hash-1");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("暂存写入失败：返回失败结果，不写数据库")
    void stagingWriteFailureDoesNotTouchDatabase() throws IOException {
        stubOpenBatch();
        when(storage.saveToStaging(any(), anyString())).thenThrow(new IOException("disk full"));

        var results = service.upload(BATCH_ID, new MockMultipartFile[]{imageFile()});

        assertFalse(results.get(0).success());
        assertEquals("文件写入失败", results.get(0).message());
        verify(ops, never()).saveStaged(any());
        verify(taskRepository, never()).save(any());
    }

    @Test
    @DisplayName("落盘失败：记录标记 FAILED、清理暂存、不建任务")
    void promoteFailureRollsBackToFailed() throws IOException {
        stubOpenBatch();
        Path staged = Paths.get("tmp", "staged.tmp");
        stubValidPng(staged);
        when(imageAssetRepository.findFirstByBatchIdAndSha256(BATCH_ID, "hash-1")).thenReturn(Optional.empty());

        ImageAsset saved = mock(ImageAsset.class);
        when(saved.getId()).thenReturn(9L);
        when(ops.saveStaged(any())).thenReturn(saved);
        try {
            when(storage.promoteToFinal(any(), eq(BATCH_ID), anyString()))
                    .thenThrow(new IOException("move failed"));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }

        var results = service.upload(BATCH_ID, new MockMultipartFile[]{imageFile()});

        assertFalse(results.get(0).success());
        assertEquals("文件落盘失败，已回滚记录状态", results.get(0).message());
        verify(ops).markFailed(9L);
        verify(storage).deleteQuietly(staged);
        verify(ops, never()).markActive(anyLong());
        verify(taskRepository, never()).save(any());
    }

    @Test
    @DisplayName("同批次重复上传：返回已有记录，不产生新文件")
    void duplicateUploadReturnsExisting() throws IOException {
        stubOpenBatch();
        Path staged = Paths.get("tmp", "dup.tmp");
        stubValidPng(staged);
        ImageAsset existing = mock(ImageAsset.class);
        when(existing.getId()).thenReturn(33L);
        when(existing.getOriginalName()).thenReturn("part.png");
        when(existing.getStatus()).thenReturn("ACTIVE");
        when(imageAssetRepository.findFirstByBatchIdAndSha256(BATCH_ID, "hash-1"))
                .thenReturn(Optional.of(existing));

        var results = service.upload(BATCH_ID, new MockMultipartFile[]{imageFile()});

        assertTrue(results.get(0).success());
        assertTrue(results.get(0).duplicate());
        assertEquals(33L, results.get(0).imageId());
        verify(storage).deleteQuietly(staged);
        verify(ops, never()).saveStaged(any());
    }

    @Test
    @DisplayName("历史 FAILED 记录重复上传：拒绝并提示清理，避免复用半成品")
    void duplicateOfFailedRecordIsRejected() throws IOException {
        stubOpenBatch();
        Path staged = Paths.get("tmp", "failed.tmp");
        stubValidPng(staged);
        ImageAsset failed = mock(ImageAsset.class);
        when(failed.getStatus()).thenReturn("FAILED");
        when(imageAssetRepository.findFirstByBatchIdAndSha256(BATCH_ID, "hash-1"))
                .thenReturn(Optional.of(failed));

        var results = service.upload(BATCH_ID, new MockMultipartFile[]{imageFile()});

        assertFalse(results.get(0).success());
        assertEquals("该文件此前上传失败，请联系管理员清理后重试", results.get(0).message());
        verify(storage).deleteQuietly(staged);
        verify(ops, never()).saveStaged(any());
    }

    @Test
    @DisplayName("批次已关闭：直接拒绝，不落暂存")
    void closedBatchIsRejected() throws IOException {
        ProductionBatch closed = mock(ProductionBatch.class);
        when(closed.getStatus()).thenReturn("CLOSED");
        when(closed.getBatchCode()).thenReturn("B-2026-002");
        when(batchRepository.findByIdAndDeletedFalse(30L)).thenReturn(Optional.of(closed));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.upload(30L, new MockMultipartFile[]{imageFile()}));

        assertEquals(409, ex.getHttpStatus());
        verify(storage, never()).saveToStaging(any(), anyString());
    }

    @Test
    @DisplayName("读取非 ACTIVE 图片：按不存在处理，避免读到 STAGED/FAILED 的半成品")
    void resolveFileRejectsNonActiveImage() {
        when(imageAssetRepository.findByIdAndStatus(77L, "ACTIVE")).thenReturn(Optional.empty());

        BusinessException ex = assertThrows(BusinessException.class, () -> service.resolveFile(77L));

        assertEquals(404, ex.getHttpStatus());
        verify(storage, never()).resolveFinal(anyLong(), anyString());
    }

    @Test
    @DisplayName("数据库有记录但文件丢失（孤儿记录）：返回 404 而不是 500")
    void resolveFileHandlesOrphanRecord() {
        ImageAsset asset = mock(ImageAsset.class);
        when(asset.getBatchId()).thenReturn(BATCH_ID);
        when(asset.getFileKey()).thenReturn("missing.png");
        when(imageAssetRepository.findByIdAndStatus(88L, "ACTIVE")).thenReturn(Optional.of(asset));
        when(storage.resolveFinal(BATCH_ID, "missing.png"))
                .thenReturn(Paths.get("definitely", "not", "here", "missing.png"));

        BusinessException ex = assertThrows(BusinessException.class, () -> service.resolveFile(88L));

        assertEquals(404, ex.getHttpStatus());
        assertTrue(ex.getMessage().contains("图片文件缺失"));
    }
}
