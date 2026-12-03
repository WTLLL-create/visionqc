package com.visionqc.backend.sample;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.visionqc.backend.common.BusinessException;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/v1/sample-library")
public class SampleLibraryController {
    private final ObjectMapper json;
    private final Path root;
    private final Map<Long, Sample> samples = new LinkedHashMap<>();
    private JsonNode manifest;

    public SampleLibraryController(ObjectMapper json, @Value("${VQC_SAMPLE_DIR:}") String directory) {
        this.json=json;
        this.root=directory.isBlank() ? null : Path.of(directory).toAbsolutePath().normalize();
    }

    @PostConstruct
    void load() throws Exception {
        if(root==null) return;
        manifest=json.readTree(root.resolve("manifest.json").toFile());
        for(JsonNode item:manifest.path("items")) {
            long id=item.path("id").asLong();
            String name=item.path("filename").asText();
            if(id<=0 || !name.matches("VQC-[0-9]{3}\\.jpg")) throw new IOException("Invalid release sample record");
            Path file=root.resolve("images").resolve(name).normalize();
            byte[] bytes=Files.readAllBytes(file);
            String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
            if(!hash.equals(item.path("sha256").asText())) throw new IOException("Release sample checksum mismatch");
            Sample old=samples.putIfAbsent(id,new Sample(id,item.path("category").asText(),item.path("categoryLabel").asText(),
                item.path("normal").asBoolean(),hash,file));
            if(old!=null) throw new IOException("Duplicate release sample identifier");
        }
        if(samples.size()!=120 || samples.values().stream().filter(Sample::normal).count()!=60)
            throw new IOException("Release sample inventory failed validation");
    }

    @GetMapping
    public Map<String,Object> gallery() {
        var groups=new LinkedHashMap<String,List<Sample>>();
        samples.values().forEach(x->groups.computeIfAbsent(x.category(),k->new ArrayList<>()).add(x));
        var cards=new ArrayList<Group>();
        for(var entry:groups.entrySet()) {
            var rows=entry.getValue();
            int normal=(int)rows.stream().filter(Sample::normal).count();
            var preferred=rows.stream().filter(a->!a.normal()).findFirst().orElse(rows.get(0));
            cards.add(new Group(entry.getKey(),rows.get(0).categoryLabel(),normal,rows.size()-normal,preferred.id()));
        }
        return Map.of("total",samples.size(),"normal",samples.values().stream().filter(Sample::normal).count(),
           "title","Visual Anomaly (VisA)","source","https://registry.opendata.aws/visa/",
           "publication","https://github.com/amazon-science/spot-diff","license","CC BY 4.0",
           "licenseUrl","https://creativecommons.org/licenses/by/4.0/","groups",cards,
           "items",samples.values().stream().map(s->new GalleryItem(s.id(),s.category(),s.categoryLabel(),s.normal())).toList());
    }

    @GetMapping("/blind")
    public Map<String,Object> blind() {
        var shuffled=samples.values().stream().sorted(Comparator.comparing(Sample::hash)).toList();
        var items=new ArrayList<BlindItem>();
        for(int i=0;i<shuffled.size();i++) {
            var s=shuffled.get(i);
            items.add(new BlindItem(s.id(),String.format(Locale.ROOT,"BLIND-%03d",i+1),s.categoryLabel()));
        }
        return Map.of("total",samples.size(),"items",items);
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> file(@PathVariable long id) {
        var s=samples.get(id);
        if(s==null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
            .cacheControl(CacheControl.maxAge(10,TimeUnit.MINUTES).cachePrivate()).body(new FileSystemResource(s.file()));
    }

    @PostMapping("/score")
    public Score score(@RequestBody Submission submission) {
        var decisions=submission.decisions();
        if(decisions==null || decisions.isEmpty() || decisions.size()>samples.size())
            throw BusinessException.badRequest("判定数量无效");
        var seen=new HashSet<Long>();
        var details=new ArrayList<Outcome>();
        int tp=0,tn=0,fp=0,fn=0;
        for(var d:decisions) {
            if (d==null || !seen.add(d.id()) || !samples.containsKey(d.id()) ||
                !("NORMAL".equals(d.predicted()) || "DEFECT".equals(d.predicted()))) throw BusinessException.badRequest("判定重复或无效");
            var s=samples.get(d.id());
            boolean predictedDefect="DEFECT".equals(d.predicted()), defect=!s.normal();
            if(defect) {if(predictedDefect)tp++;else fn++;}
            else {if(predictedDefect)fp++;else tn++;}
            details.add(new Outcome(d.id(),d.predicted(),defect?"DEFECT":"NORMAL",defect==predictedDefect));
        }
        return new Score(samples.size(),details.size(),tp+tn,(double)(tp+tn)/details.size(),tp,tn,fp,fn,
            tp+fn==0?null:(double)fn/(tp+fn),tn+fp==0?null:(double)fp/(tn+fp),details);
    }

    private record Sample(long id,String category,String categoryLabel,boolean normal,String hash,Path file) {}
    public record GalleryItem(long id,String category,String categoryLabel,boolean normal) {}
    public record Group(String category,String title,int normal,int anomaly,long heroId) {}
    public record BlindItem(long id,String code,String categoryLabel) {}
    public record Submission(List<Decision> decisions) {}
    public record Decision(long id,String predicted) {}
    public record Outcome(long id,String predicted,String expected,boolean correct) {}
    public record Score(int total,int answered,int correct,double accuracy,int tp,int tn,int fp,int fn,
                        Double missedRate,Double falseAlarmRate,List<Outcome> details) {}
}
