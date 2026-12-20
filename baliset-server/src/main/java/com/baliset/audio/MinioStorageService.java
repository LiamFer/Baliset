package com.baliset.audio;

import io.minio.BucketExistsArgs;
import io.minio.GetObjectArgs;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.StatObjectArgs;
import io.minio.StatObjectResponse;
import io.minio.http.Method;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
public class MinioStorageService {

    private final MinioClient client;
    private final String bucket;
    private final int presignExpirySec;
    private volatile boolean bucketReady = false;

    public MinioStorageService(
            @Value("${baliset.minio.endpoint}") String endpoint,
            @Value("${baliset.minio.access-key}") String accessKey,
            @Value("${baliset.minio.secret-key}") String secretKey,
            @Value("${baliset.minio.bucket}") String bucket,
            @Value("${baliset.minio.presign-expiry-sec}") int presignExpirySec
    ) {
        this.client = MinioClient.builder()
                .endpoint(endpoint)
                .credentials(accessKey, secretKey)
                .build();
        this.bucket = bucket;
        this.presignExpirySec = presignExpirySec;
    }

    @PostConstruct
    public void initBucketSafe() {
        try {
            ensureBucket();
        } catch (Exception ex) {
            log.warn("MinIO ainda indisponível no startup (bucket '{}' será verificado sob demanda): {}", bucket, ex.getMessage());
        }
    }

    public synchronized void ensureBucket() throws Exception {
        if (bucketReady) return;
        boolean exists = client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build());
        if (!exists) {
            client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
            log.info("Bucket MinIO '{}' criado.", bucket);
        }
        bucketReady = true;
    }

    public Map<String, String> presignStems(Map<String, String> stemKeys) {
        Map<String, String> urls = new LinkedHashMap<>();
        if (stemKeys == null || stemKeys.isEmpty()) return urls;
        try {
            ensureBucket();
            for (Map.Entry<String, String> entry : stemKeys.entrySet()) {
                String url = client.getPresignedObjectUrl(
                        GetPresignedObjectUrlArgs.builder()
                                .method(Method.GET)
                                .bucket(bucket)
                                .object(entry.getValue())
                                .expiry(presignExpirySec, TimeUnit.SECONDS)
                                .build()
                );
                urls.put(entry.getKey(), url);
            }
        } catch (Exception ex) {
            log.error("Erro ao gerar URLs pré-assinadas do MinIO: {}", ex.getMessage(), ex);
            throw new IllegalStateException("Falha ao acessar armazenamento de áudio.", ex);
        }
        return urls;
    }

    public StatObjectResponse statObject(String objectKey) {
        try {
            ensureBucket();
            return client.statObject(StatObjectArgs.builder().bucket(bucket).object(objectKey).build());
        } catch (Exception ex) {
            throw new IllegalStateException("Áudio não encontrado no armazenamento.", ex);
        }
    }

    public java.io.InputStream getObjectRange(String objectKey, long offset, long length) {
        try {
            ensureBucket();
            return client.getObject(
                    GetObjectArgs.builder()
                            .bucket(bucket)
                            .object(objectKey)
                            .offset(offset)
                            .length(length)
                            .build()
            );
        } catch (Exception ex) {
            throw new IllegalStateException("Falha ao ler áudio do armazenamento.", ex);
        }
    }
}
