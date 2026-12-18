package memory

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func TestRetrySyncJobOnlyRequeuesFailedOrPending(t *testing.T) {
	repo, err := NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	for estado, wantErr := range map[string]bool{"fallido": false, "pendiente": false, "completado": true, "procesando": true} {
		id := uuid.New()
		repo.syncJobs[id] = &domain.SyncJob{ID: id, Estado: estado}
		job, err := repo.RetrySyncJob(ctx, id)
		if wantErr {
			if !errors.Is(err, domain.ErrConflict) {
				t.Fatalf("%s: se esperaba ErrConflict, llegó %v", estado, err)
			}
			if repo.syncJobs[id].Intentos != 0 || repo.syncJobs[id].Estado != estado {
				t.Fatalf("%s: el trabajo no debía modificarse", estado)
			}
		} else if err != nil || job.Estado != "pendiente" || job.Intentos != 1 {
			t.Fatalf("%s: reencolado inválido: %+v %v", estado, job, err)
		}
	}
	if _, err := repo.RetrySyncJob(ctx, uuid.New()); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("se esperaba ErrNotFound, llegó %v", err)
	}
}
