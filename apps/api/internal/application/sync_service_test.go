package application_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/application"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
	"github.com/medellin-pilot/establecimientos-api/internal/infrastructure/memory"
)

// overwriteStorage deliberately models S3 PUT semantics: writing an existing
// key replaces its bytes. The test blocks one payload to reproduce concurrent
// uploads that both observed an empty staging slot.
type overwriteStorage struct {
	mu             sync.Mutex
	objects        map[string][]byte
	writes         map[string]int
	blockedBytes   []byte
	blocked        chan struct{}
	releaseBlocked chan struct{}
}

func newOverwriteStorage(blockedBytes []byte) *overwriteStorage {
	return &overwriteStorage{
		objects:        make(map[string][]byte),
		writes:         make(map[string]int),
		blockedBytes:   append([]byte(nil), blockedBytes...),
		blocked:        make(chan struct{}, 1),
		releaseBlocked: make(chan struct{}),
	}
}

func (s *overwriteStorage) Put(ctx context.Context, key string, r io.Reader, _ int64, _ string) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	if bytes.Equal(data, s.blockedBytes) {
		s.blocked <- struct{}{}
		select {
		case <-s.releaseBlocked:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.objects[key] = append([]byte(nil), data...)
	s.writes[key]++
	return nil
}

func (s *overwriteStorage) Open(_ context.Context, key string) (io.ReadCloser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, exists := s.objects[key]
	if !exists {
		return nil, fmt.Errorf("object %q not found", key)
	}
	return io.NopCloser(bytes.NewReader(append([]byte(nil), data...))), nil
}

func (s *overwriteStorage) Delete(_ context.Context, key string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.objects, key)
	return nil
}

func (s *overwriteStorage) writeCount(key string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.writes[key]
}

func (s *overwriteStorage) objectCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.objects)
}

func imageChecksum(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func TestUploadStagedFileConflictDoesNotOverwriteEarlierEvidence(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	repo, err := memory.NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	user, err := repo.FindByEmail(ctx, "recolector.demo@medellin.local")
	if err != nil {
		t.Fatal(err)
	}
	actorID := user.ID
	establishmentID := uuid.New()
	if _, err := repo.UpsertSyncStaging(ctx, domain.SyncStagingPayload{
		EstablecimientoID: establishmentID,
		Nombre:            "Captura de prueba",
	}, &actorID, false); err != nil {
		t.Fatal(err)
	}

	firstImage := []byte{0xFF, 0xD8, 0xFF, 0xA1}
	secondImage := []byte{0xFF, 0xD8, 0xFF, 0xB2}
	store := newOverwriteStorage(secondImage)
	service := application.NewSyncService(repo, store, 1024)
	secondResult := make(chan error, 1)
	go func() {
		_, uploadErr := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
			imageChecksum(secondImage), &actorID, domain.RoleRecolector, bytes.NewReader(secondImage))
		secondResult <- uploadErr
	}()
	select {
	case <-store.blocked:
	case <-ctx.Done():
		t.Fatal("second upload did not reach storage")
	}

	first, err := service.UploadStagedFile(ctx, establishmentID, domain.TipoFotografia,
		imageChecksum(firstImage), &actorID, domain.RoleRecolector, bytes.NewReader(firstImage))
	if err != nil {
		t.Fatalf("first upload failed: %v", err)
	}
	close(store.releaseBlocked)
	if err := <-secondResult; !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("concurrent upload with a different checksum should conflict, got %v", err)
	}

	staged, err := repo.GetSyncStaging(ctx, establishmentID)
	if err != nil {
		t.Fatal(err)
	}
	accepted := staged.UploadedFiles[domain.TipoFotografia]
	if accepted.Checksum != imageChecksum(firstImage) {
		t.Fatalf("staging should retain the accepted checksum %s, got %s", imageChecksum(firstImage), accepted.Checksum)
	}
	stored, err := store.Open(ctx, accepted.StorageKey)
	if err != nil {
		t.Fatal(err)
	}
	defer stored.Close()
	storedBytes, err := io.ReadAll(stored)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(storedBytes, firstImage) || imageChecksum(storedBytes) != accepted.Checksum {
		t.Fatalf("conflicting upload replaced accepted evidence: storage_key=%q bytes=%x", accepted.StorageKey, storedBytes)
	}
	if first.StorageKey != accepted.StorageKey || store.writeCount(accepted.StorageKey) != 1 || store.objectCount() != 2 {
		t.Fatalf("content-addressed uploads should preserve both immutable objects: accepted=%q writes=%d objects=%d",
			accepted.StorageKey, store.writeCount(accepted.StorageKey), store.objectCount())
	}
}
