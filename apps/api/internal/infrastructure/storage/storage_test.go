package storage

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidateAndHashImage(t *testing.T) {
	jpegBytes := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	data, mime, sum, err := ValidateAndHashImage(bytes.NewReader(jpegBytes), 1024)
	if err != nil {
		t.Fatalf("expected valid jpeg, got %v", err)
	}
	if mime != "image/jpeg" || len(data) != len(jpegBytes) || len(sum) != 64 {
		t.Fatalf("unexpected validation output: mime=%s len=%d sum=%s", mime, len(data), sum)
	}

	// Reject script disguised as image
	_, _, _, err = ValidateAndHashImage(strings.NewReader("<script>alert(1)</script>"), 1024)
	if err != ErrInvalidMime {
		t.Fatalf("expected ErrInvalidMime, got %v", err)
	}

	// Reject oversized file
	_, _, _, err = ValidateAndHashImage(bytes.NewReader(jpegBytes), 3)
	if err != ErrFileTooLarge {
		t.Fatalf("expected ErrFileTooLarge, got %v", err)
	}
}

func TestLocalStorageTraversalAndRoundTrip(t *testing.T) {
	ls, err := NewLocalStorage(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	if err := ls.Put(ctx, "../../etc/passwd", strings.NewReader("bad"), 3, "text/plain"); err == nil {
		t.Fatalf("expected path traversal rejection")
	}

	if err := ls.Put(ctx, "establishments/test/photo.jpg", strings.NewReader("abc"), 3, "image/jpeg"); err != nil {
		t.Fatalf("put failed: %v", err)
	}
	rc, err := ls.Open(ctx, "establishments/test/photo.jpg")
	if err != nil {
		t.Fatalf("open failed: %v", err)
	}
	_ = rc.Close()
}

func TestS3CompatibleStoragePutSigned(t *testing.T) {
	var seenAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAuth = r.Header.Get("Authorization")
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	s3 := NewS3CompatibleStorage(srv.URL, "geo-bucket", "us-east-1", "AKIA", "SECRET")
	if err := s3.Put(context.Background(), "a/b.jpg", strings.NewReader("hello"), 5, "image/jpeg"); err != nil {
		t.Fatalf("s3 put failed: %v", err)
	}
	if !strings.Contains(seenAuth, "AWS4-HMAC-SHA256") {
		t.Fatalf("expected AWS4 signature header, got %q", seenAuth)
	}
}
