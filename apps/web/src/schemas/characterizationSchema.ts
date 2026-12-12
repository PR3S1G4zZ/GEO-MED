import { z } from 'zod';
import { getBarriosByComuna, getTerritorioByCodigo } from '../data/medellinTerritories';

export const MIN_GPS_ACCURACY_METERS = Number(
  import.meta.env.VITE_MIN_GPS_ACCURACY_METERS || 50
);

export const coordinatesSchema = z
  .object({
    latitud: z
      .number({ invalid_type_error: 'La latitud es obligatoria' })
      .min(-90, 'Latitud fuera de rango WGS84')
      .max(90, 'Latitud fuera de rango WGS84'),
    longitud: z
      .number({ invalid_type_error: 'La longitud es obligatoria' })
      .min(-180, 'Longitud fuera de rango WGS84')
      .max(180, 'Longitud fuera de rango WGS84'),
    precision_gps: z
      .number({ invalid_type_error: 'La precisión GPS es obligatoria' })
      .min(0, 'La precisión GPS no puede ser negativa'),
  })
  .refine((c) => !(c.latitud === 0 && c.longitud === 0), {
    message: 'Coordenadas nulas (0, 0) no válidas',
  });

export const characterizationSchema = z
  .object({
    nombre: z
      .string()
      .trim()
      .min(2, 'Ingresa el nombre del establecimiento (mínimo 2 caracteres)')
      .max(255, 'Máximo 255 caracteres'),
    responsable: z
      .string()
      .trim()
      .min(2, 'Ingresa el nombre de la persona responsable (mínimo 2 caracteres)')
      .max(255, 'Máximo 255 caracteres'),
    comuna_codigo: z
      .string()
      .min(1, 'Selecciona una comuna o corregimiento oficial'),
    barrio_codigo: z.string().nullable(),
    derechos_aceptados: z.literal(true, {
      errorMap: () => ({
        message: 'Debes aceptar la autorización de derechos de autor para guardar el registro.',
      }),
    }),
    has_foto: z.literal(true, {
      errorMap: () => ({
        message: 'La fotografía del establecimiento es obligatoria.',
      }),
    }),
    has_firma: z.literal(true, {
      errorMap: () => ({
        message: 'La firma manuscrita de aceptación es obligatoria.',
      }),
    }),
    coordinates: coordinatesSchema.nullable(),
  })
  .superRefine((data, ctx) => {
    const territorio = getTerritorioByCodigo(data.comuna_codigo);
    if (!territorio) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['comuna_codigo'],
        message: 'Territorio fuera del catálogo oficial de Medellín',
      });
      return;
    }

    const barrios = getBarriosByComuna(data.comuna_codigo);
    if (barrios.length > 0) {
      if (!data.barrio_codigo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['barrio_codigo'],
          message: `Selecciona un barrio oficial de ${territorio.nombre}`,
        });
      } else if (!barrios.some((b) => b.codigo === data.barrio_codigo)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['barrio_codigo'],
          message: 'El barrio seleccionado no corresponde a la comuna elegida',
        });
      }
    } else if (data.barrio_codigo !== null && data.barrio_codigo !== '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['barrio_codigo'],
        message: `${territorio.nombre} no cuenta con barrios urbanos oficiales en catálogo`,
      });
    }

    if (!data.coordinates) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['coordinates'],
        message: 'Captura coordenadas GPS válidas antes de guardar el registro definitivo.',
      });
    }
  });

export type CharacterizationFormValues = z.infer<typeof characterizationSchema>;

export function isWithinMedellinBounds(lat: number, lng: number): boolean {
  // Bounding box amplio del Valle de Aburrá y corregimientos de Medellín (advertencia suave, no bloqueo rígido si el cliente prueba fuera)
  return lat >= 6.0 && lat <= 6.45 && lng >= -75.8 && lng <= -75.35;
}
