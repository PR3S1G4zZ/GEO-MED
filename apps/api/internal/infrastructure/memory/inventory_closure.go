package memory

import (
	"bytes"
	"context"

	"github.com/google/uuid"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

func (m *Repo) MatchesCommittedInventoryClosure(_ context.Context, id uuid.UUID, incoming *domain.InventoryClosure) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	saved, ok := m.inventoryClosures[id]
	if !ok {
		return false, nil
	}
	signature, err := domain.ValidateInventoryClosure(incoming)
	return err == nil && saved.version == incoming.VersionTerminos && bytes.Equal(saved.firmaPNG, signature), nil
}

func (m *Repo) ReadCommittedInventorySignature(_ context.Context, id uuid.UUID) ([]byte, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	saved, ok := m.inventoryClosures[id]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return bytes.Clone(saved.firmaPNG), nil
}

func (m *Repo) HasCommittedInventorySignature(_ context.Context, id uuid.UUID) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.inventoryClosures[id]
	return ok, nil
}
