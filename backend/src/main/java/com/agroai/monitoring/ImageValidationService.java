package com.agroai.monitoring;

import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.util.Iterator;

/**
 * Shared image validation and sanitization helper enforcing size, dimension,
 * pixel-count, MIME-type, and ImageIO re-encoding checks across all image workflows.
 */
public final class ImageValidationService {
    public static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final int MIN_SIDE = 64;
    private static final int MAX_SIDE = 10000;
    private static final long MAX_PIXELS = 16_000_000L;

    private ImageValidationService() {
    }

    public static ValidatedImage validateAndSanitize(MultipartFile file) throws IOException {
        return validateAndSanitize(file, MAX_BYTES);
    }

    public static ValidatedImage validateAndSanitize(MultipartFile file, int maxBytes) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Image file is required");
        }
        if (file.getSize() > maxBytes) {
            throw new IllegalArgumentException("Image exceeds the " + (maxBytes / (1024 * 1024)) + " MiB limit");
        }
        byte[] bytes = file.getBytes();
        if (bytes.length == 0 || bytes.length > maxBytes) {
            throw new IllegalArgumentException("Image must be between 1 byte and " + (maxBytes / (1024 * 1024)) + " MiB");
        }
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase();
        boolean pngExtension = name.endsWith(".png");
        boolean jpgExtension = name.endsWith(".jpg") || name.endsWith(".jpeg");
        if (!pngExtension && !jpgExtension) {
            throw new IllegalArgumentException("Only PNG and JPEG files are accepted");
        }
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new IllegalArgumentException("Image bytes are not a supported PNG or JPEG image");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String format = reader.getFormatName().toLowerCase();
                String contentType = format.equals("png") ? "image/png"
                        : (format.equals("jpeg") || format.equals("jpg") ? "image/jpeg" : "");
                if (contentType.isEmpty() || (pngExtension != contentType.equals("image/png"))
                        || (file.getContentType() != null && !file.getContentType().isBlank()
                        && !file.getContentType().equalsIgnoreCase(contentType))) {
                    throw new IllegalArgumentException("File extension or declared MIME type does not match image content");
                }
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (Math.min(width, height) < MIN_SIDE || Math.max(width, height) > MAX_SIDE
                        || (long) width * height > MAX_PIXELS) {
                    throw new IllegalArgumentException("Image dimensions are outside allowed limits");
                }
                BufferedImage decoded = reader.read(0);
                if (decoded == null) {
                    throw new IllegalArgumentException("Image is empty or corrupt");
                }
                ByteArrayOutputStream sanitized = new ByteArrayOutputStream();
                if (!ImageIO.write(decoded, contentType.equals("image/png") ? "png" : "jpeg", sanitized)) {
                    throw new IllegalArgumentException("Image format could not be safely re-encoded");
                }
                byte[] sanitizedBytes = sanitized.toByteArray();
                String extension = contentType.equals("image/png") ? "png" : "jpg";
                return new ValidatedImage(sanitizedBytes, contentType, extension, width, height, sha256(sanitizedBytes));
            } finally {
                reader.dispose();
            }
        }
    }

    public static String safeFilename(String filename) {
        if (filename == null || filename.isBlank()) {
            return "upload";
        }
        String leaf = filename.replace('\\', '/');
        leaf = leaf.substring(leaf.lastIndexOf('/') + 1).replaceAll("[^A-Za-z0-9._-]", "_");
        return leaf.length() > 120 ? leaf.substring(0, 120) : leaf;
    }

    public static String sha256(byte[] value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value);
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    public record ValidatedImage(
            byte[] sanitizedBytes,
            String contentType,
            String extension,
            int width,
            int height,
            String sha256
    ) {
    }
}
