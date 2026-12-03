package com.visionqc.backend.sample;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.visionqc.backend.common.BusinessException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SampleLibraryControllerTest {
    private static SampleLibraryController library;

    @BeforeAll static void loadReleaseSamples() throws Exception {
        Path samples = Path.of("..", "release-samples").toAbsolutePath().normalize();
        library = new SampleLibraryController(new ObjectMapper(), samples.toString());
        library.load();
    }

    @Test void verifiesInventoryAndBlindListings() {
        var gallery = library.gallery();
        assertEquals(120, gallery.get("total"));
        assertEquals(60L, gallery.get("normal"));
        assertEquals(6, ((List<?>)gallery.get("groups")).size());
        assertEquals(120, ((List<?>)library.blind().get("items")).size());
        var fields = new ObjectMapper().convertValue(((List<?>)library.blind().get("items")).get(0), Map.class);
        assertEquals(3, fields.size());
        assertFalse(fields.containsKey("normal"));
        assertEquals(200, library.file(1).getStatusCode().value());
        assertEquals(404, library.file(9999).getStatusCode().value());
    }

    @Test void reportsAccuracyWithoutTreatingUnansweredSamplesAsWrong() {
        var result = library.score(new SampleLibraryController.Submission(List.of(
            new SampleLibraryController.Decision(1, "NORMAL"),
            new SampleLibraryController.Decision(2, "DEFECT"),
            new SampleLibraryController.Decision(11, "DEFECT"),
            new SampleLibraryController.Decision(12, "NORMAL")
        )));
        assertEquals(4, result.answered());
        assertEquals(0.5, result.accuracy());
        assertEquals(1, result.tp());
        assertEquals(1, result.tn());
        assertEquals(1, result.fp());
        assertEquals(1, result.fn());
        assertThrows(BusinessException.class, () -> library.score(new SampleLibraryController.Submission(List.of(
            new SampleLibraryController.Decision(1, "NORMAL"),
            new SampleLibraryController.Decision(1, "DEFECT")
        ))));
    }
}
