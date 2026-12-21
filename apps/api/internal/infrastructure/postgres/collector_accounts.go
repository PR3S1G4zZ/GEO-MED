package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/medellin-pilot/establecimientos-api/internal/domain"
)

// The account DTO is intentionally projected without password hashes or session versions.
const collectorProjection = "id, email, nombre, rol_codigo, activo, creado_en"

func (r *Repository) ListCollectors(ctx context.Context, limit, offset int) ([]domain.User, error) {
	rows, err := r.pool.Query(ctx, "SELECT "+collectorProjection+" FROM usuarios WHERE rol_codigo = $1 ORDER BY lower(nombre), id LIMIT $2 OFFSET $3", domain.RoleRecolector, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]domain.User, 0)
	for rows.Next() {
		var u domain.User
		if err := rows.Scan(&u.ID, &u.Email, &u.Nombre, &u.Rol, &u.Activo, &u.CreadoEn); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

func (r *Repository) CreateCollector(ctx context.Context, actor uuid.UUID, user domain.User) (*domain.User, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, "INSERT INTO usuarios (email, nombre, password_hash, rol_codigo) VALUES ($1,$2,$3,$4) RETURNING "+collectorProjection,
		user.Email, user.Nombre, user.PasswordHash, domain.RoleRecolector).Scan(&user.ID, &user.Email, &user.Nombre, &user.Rol, &user.Activo, &user.CreadoEn)
	if err != nil {
		return nil, collectorDBError(err)
	}
	if err := recordCollectorAudit(ctx, tx, actor, user.ID, "crear"); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, collectorDBError(err)
	}
	user.PasswordHash = ""
	return &user, nil
}

func (r *Repository) UpdateCollector(ctx context.Context, actor, id uuid.UUID, update domain.CollectorAccountUpdate) (*domain.User, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var current domain.User
	err = tx.QueryRow(ctx, "SELECT "+collectorProjection+" FROM usuarios WHERE id=$1 AND rol_codigo=$2 FOR UPDATE", id, domain.RoleRecolector).
		Scan(&current.ID, &current.Email, &current.Nombre, &current.Rol, &current.Activo, &current.CreadoEn)
	if err != nil {
		return nil, collectorDBError(err)
	}
	action := "editar"
	if update.Active != current.Activo {
		if update.Active {
			action = "activar"
		} else {
			action = "desactivar"
		}
	}
	if current.Email == update.Email && current.Nombre == update.Name && current.Activo == update.Active {
		return &current, nil
	}
	revoke := current.Activo != update.Active || current.Email != update.Email
	_, err = tx.Exec(ctx, `UPDATE usuarios SET email=$2,nombre=$3,activo=$4,actualizado_en=now(),
  sesion_version=sesion_version+(CASE WHEN $5::boolean THEN 1 ELSE 0 END) WHERE id=$1`, id, update.Email, update.Name, update.Active, revoke)
	if err != nil {
		return nil, collectorDBError(err)
	}
	if err := recordCollectorAudit(ctx, tx, actor, id, action); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, collectorDBError(err)
	}
	current.Email, current.Nombre, current.Activo = update.Email, update.Name, update.Active
	return &current, nil
}

func (r *Repository) ResetCollectorPassword(ctx context.Context, actor, id uuid.UUID, hash string) (*domain.User, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var u domain.User
	err = tx.QueryRow(ctx, `UPDATE usuarios SET password_hash=$3,sesion_version=sesion_version+1,actualizado_en=now()
  WHERE id=$1 AND rol_codigo=$2 AND activo RETURNING `+collectorProjection, id, domain.RoleRecolector, hash).
		Scan(&u.ID, &u.Email, &u.Nombre, &u.Rol, &u.Activo, &u.CreadoEn)
	if err != nil {
		return nil, collectorDBError(err)
	}
	if err := recordCollectorAudit(ctx, tx, actor, id, "restablecer_acceso"); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, collectorDBError(err)
	}
	return &u, nil
}

// ChangeOwnPassword guarda el hash nuevo de una cuenta activa y cierra sus demás sesiones.
func (r *Repository) ChangeOwnPassword(ctx context.Context, id uuid.UUID, hash string) error {
	tag, err := r.pool.Exec(ctx, `UPDATE usuarios SET password_hash=$2,sesion_version=sesion_version+1,actualizado_en=now()
  WHERE id=$1 AND activo`, id, hash)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func recordCollectorAudit(ctx context.Context, tx pgx.Tx, actor, id uuid.UUID, action string) error {
	_, err := tx.Exec(ctx, "INSERT INTO auditoria_usuarios (usuario_id,administrador_id,accion) VALUES ($1,$2,$3)", id, actor, action)
	return err
}

func collectorDBError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgError *pgconn.PgError
	if errors.As(err, &pgError) && pgError.Code == "23505" &&
		(pgError.ConstraintName == "uq_usuarios_email_normalizado" || pgError.ConstraintName == "usuarios_email_key") {
		return fmt.Errorf("%w: este correo ya está en uso", domain.ErrConflict)
	}
	return err
}
