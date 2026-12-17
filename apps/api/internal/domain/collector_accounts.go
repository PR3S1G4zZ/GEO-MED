package domain

import (
	"context"

	"github.com/google/uuid"
)

// CollectorAccountUpdate carries trusted values validated by the application service.
type CollectorAccountUpdate struct {
	Name   string
	Email  string
	Active bool
}

// CollectorAccountRepository deliberately has no role parameter. It only manages
// collectors and writes account mutations and audit records atomically.
type CollectorAccountRepository interface {
	ListCollectors(context.Context, int, int) ([]User, error)
	FindByID(context.Context, uuid.UUID) (*User, error)
	CreateCollector(context.Context, uuid.UUID, User) (*User, error)
	UpdateCollector(context.Context, uuid.UUID, uuid.UUID, CollectorAccountUpdate) (*User, error)
	ResetCollectorPassword(context.Context, uuid.UUID, uuid.UUID, string) (*User, error)
}
