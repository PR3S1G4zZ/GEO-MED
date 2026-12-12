package storage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
)

var (
	ErrInvalidMime  = errors.New("formato de archivo no permitido; solo JPG, PNG o WebP")
	ErrFileTooLarge = errors.New("archivo supera el tamaño máximo permitido")
	ErrEmptyFile    = errors.New("archivo vacío")
)

// ValidateAndHashImage reads up to maxBytes+1, checks true magic bytes (not just filename),
// enforces JPEG/PNG/WebP, and returns the exact bytes, detected MIME type, and SHA-256 hex.
func ValidateAndHashImage(r io.Reader, maxBytes int64) ([]byte, string, string, error) {
	limited := io.LimitReader(r, maxBytes+1)
	data, err := io.ReadAll(limited)
	if err != nil {
		return nil, "", "", fmt.Errorf("error leyendo archivo: %w", err)
	}
	if len(data) == 0 {
		return nil, "", "", ErrEmptyFile
	}
	if int64(len(data)) > maxBytes {
		return nil, "", "", ErrFileTooLarge
	}

	detected := detectImageMime(data)
	if detected == "" {
		return nil, "", "", ErrInvalidMime
	}

	sum := sha256.Sum256(data)
	return data, detected, hex.EncodeToString(sum[:]), nil
}

func detectImageMime(data []byte) string {
	// Check JPEG SOI marker FF D8 FF
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return "image/jpeg"
	}
	// Check PNG signature
	if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}) {
		return "image/png"
	}
	// Check WebP RIFF....WEBP
	if len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return "image/webp"
	}
	// Fallback to Go's net/http sniff only if one of those 3 matches
	sniffed := http.DetectContentType(data)
	switch sniffed {
	case "image/jpeg", "image/png", "image/webp":
		return sniffed
	default:
		return ""
	}
}
