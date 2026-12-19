package postgres

import (
	"bytes"
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (r *Repository) MatchesCommittedInventoryClosure(ctx context.Context, id uuid.UUID, incoming *domain.InventoryClosure) (bool, error) {
	var version string
	var saved []byte
	err := r.pool.QueryRow(ctx, `SELECT version_terminos, firma_png FROM cierres_inventario_privados WHERE establecimiento_id=$1`, id).Scan(&version, &saved)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	signature, err := domain.ValidateInventoryClosure(incoming)
	return err == nil && incoming.VersionTerminos == version && bytes.Equal(signature, saved), nil
}

func (r *Repository) ReadCommittedInventorySignature(ctx context.Context, id uuid.UUID) ([]byte, error) {
	var saved []byte
	err := r.pool.QueryRow(ctx, `SELECT firma_png FROM cierres_inventario_privados WHERE establecimiento_id=$1`, id).Scan(&saved)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	return saved, err
}

func (r *Repository) HasCommittedInventorySignature(ctx context.Context, id uuid.UUID) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM cierres_inventario_privados WHERE establecimiento_id=$1)`, id).Scan(&exists)
	return exists, err
}
