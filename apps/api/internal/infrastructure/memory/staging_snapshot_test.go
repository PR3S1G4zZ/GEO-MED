package memory

import (
	"testing"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func TestSyncStagingReadDoesNotChangeAfterLaterWrites(t *testing.T) {
	repo, err := NewRepo(1001)
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	id, actor := uuid.New(), uuid.New()
	payload := domain.SyncStagingPayload{EstablecimientoID: id, Nombre: "Ficha original"}
	_, err = repo.UpsertSyncStaging(ctx, payload, &actor, false)
	if err != nil {
		t.Fatal(err)
	}
	original, err := repo.GetSyncStaging(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	payload.Nombre = "Ficha actualizada"
	_, err = repo.UpsertSyncStaging(ctx, payload, &actor, false)
	if err != nil {
		t.Fatal(err)
	}
	_, err = repo.RecordStagedFile(ctx, id, domain.StagedFileInfo{Tipo: domain.TipoFotografia, Checksum: "test"}, &actor, false)
	if err != nil {
		t.Fatal(err)
	}
	if original.Payload.Nombre != "Ficha original" || len(original.UploadedFiles) != 0 {
		t.Fatal("la lectura de staging debe ser independiente de las escrituras posteriores")
	}
}
