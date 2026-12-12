# Modelo Entidad-Relación (PostgreSQL + PostGIS)

## 1. Diagrama ER

```mermaid
erDiagram
    roles ||--o{ usuarios : "asigna"
    comunas_corregimientos ||--o{ barrios : "contiene"
    comunas_corregimientos ||--o{ establecimientos : "ubica"
    barrios ||--o{ establecimientos : "clasifica_opcional"
    usuarios ||--o{ establecimientos : "creado_por"
    establecimientos ||--o{ archivos : "adjunta"
    establecimientos ||--o| consentimientos : "respalda"
    archivos ||--o| consentimientos : "firma_archivo"
    establecimientos ||--o{ auditoria : "registra"
    usuarios ||--o{ auditoria : "ejecuta"
    establecimientos ||--o{ trabajos_sincronizacion : "cola_arcgis"

    roles {
        varchar codigo PK
        varchar nombre
    }
    usuarios {
        uuid id PK
        varchar email UK
        varchar nombre
        varchar password_hash
        varchar rol_codigo FK
        boolean activo
        timestamptz creado_en
    }
    comunas_corregimientos {
        varchar codigo PK
        varchar nombre
        varchar tipo
        varchar identifica
    }
    barrios {
        varchar codigo PK
        varchar comuna_codigo FK
        varchar nombre
        varchar tipo_oficial
    }
    establecimientos {
        uuid id PK
        varchar codigo UK
        varchar nombre
        varchar responsable
        varchar comuna_codigo FK
        varchar barrio_codigo FK
        geometry ubicacion
        double precision_gps
        timestamptz fecha_captura
        timestamptz fecha_sincronizacion
        uuid creado_por FK
        timestamptz actualizado_en
        varchar estado
        bigint arcgis_object_id
        uuid arcgis_global_id
    }
    archivos {
        uuid id PK
        uuid establecimiento_id FK
        varchar tipo
        varchar storage_key
        varchar mime_type
        bigint tamano
        varchar checksum
        boolean es_privado
        timestamptz fecha_creacion
    }
    consentimientos {
        uuid id PK
        uuid establecimiento_id UK
        varchar nombre_firmante
        boolean aceptado
        varchar version_terminos
        varchar hash_contenido
        uuid firma_archivo_id FK
        timestamptz fecha_aceptacion
    }
    auditoria {
        uuid id PK
        uuid establecimiento_id FK
        uuid usuario_id FK
        varchar accion
        jsonb detalle_anterior
        jsonb detalle_nuevo
        timestamptz creado_en
    }
    trabajos_sincronizacion {
        uuid id PK
        uuid establecimiento_id FK
        varchar destino
        varchar estado
        integer intentos
        text ultimo_error
        timestamptz proximo_reintento
        timestamptz creado_en
        timestamptz actualizado_en
    }
```

## 2. Reglas de Integridad y Espacialidad

1. **Coordenadas derivadas de geometría:** `ubicacion` se almacena como `geometry(Point, 4326)` con índice espacial `GIST (ubicacion)` y restricción `CHECK (ST_SRID(ubicacion) = 4326 AND ST_X(ubicacion) BETWEEN -180 AND 180 AND ST_Y(ubicacion) BETWEEN -90 AND 90 AND NOT (ST_X(ubicacion) = 0 AND ST_Y(ubicacion) = 0))`. Las columnas/vistas o proyecciones API `longitud` y `latitud` se derivan siempre con `ST_X(ubicacion)` y `ST_Y(ubicacion)` para garantizar consistencia única.
2. **Código consecutivo:** `codigo VARCHAR(4) NOT NULL UNIQUE` con restricción `CHECK (codigo ~ '^[1-9][0-9]{3}$' AND codigo::integer BETWEEN 1001 AND 9999)`, asignado transaccionalmente mediante tabla `secuencia_codigos`.
3. **Barrio opcional controlado:** `barrio_codigo VARCHAR(16) NULL REFERENCES barrios(codigo)` junto con clave compuesta o validación de coherencia territorial `(barrio_codigo IS NULL OR barrio pertenece a comuna_codigo)`. Esto permite almacenar establecimientos del corregimiento de Santa Elena (`90`) sin inventar barrios falsos.
4. **Cero Base64 en tablas principales:** `archivos` almacena únicamente metadatos (`storage_key`, `mime_type`, `tamano`, `checksum` SHA-256) y apunta al adaptador de almacenamiento privado.
5. **Privacidad de firmas:** `archivos.es_privado = TRUE` para todo registro con `tipo = 'firma'`, y `consentimientos` + `establecimientos.responsable` están excluidos de cualquier consulta pública.
6. **Tablas auxiliares de operación:**
   - `secuencia_codigos (nombre PK, ultimo_valor INT)` inicializada en `1000` (el primer consecutivo asignado es `1001`, tope `9999`).
   - `sync_staging (establecimiento_id PK, payload JSONB, expected_hashes JSONB, uploaded_files JSONB, creado_por UUID, expires_at TIMESTAMPTZ)` para soportar subida parcial reanudable sin dejar registros huérfanos en `establecimientos`.
