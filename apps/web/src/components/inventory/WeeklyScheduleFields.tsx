import type { InventoryDiaHorario, InventoryDiaSemana, InventoryTurnoHorario } from '../../types/inventory';

export const DAYS_OF_WEEK = [
  { key: 'lunes', label: 'Lunes', short: 'Lun' },
  { key: 'martes', label: 'Martes', short: 'Mar' },
  { key: 'miercoles', label: 'Miércoles', short: 'Mié' },
  { key: 'jueves', label: 'Jueves', short: 'Jue' },
  { key: 'viernes', label: 'Viernes', short: 'Vie' },
  { key: 'sabado', label: 'Sábado', short: 'Sáb' },
  { key: 'domingo', label: 'Domingo', short: 'Dom' },
] as const;
const dayKeys = DAYS_OF_WEEK.map(({ key }) => key);
const weekdays = dayKeys.slice(0, 5);

export interface ScheduleGroup {
  days: InventoryDiaSemana[];
  turns: InventoryTurnoHorario[];
}

const emptyTurn = () => ({ inicio: '', fin: '' });
export const emptyScheduleGroup = (): ScheduleGroup => ({ days: [], turns: [emptyTurn()] });

export function groupWeeklySchedule(days: InventoryDiaHorario[]): ScheduleGroup[] {
  const groups = new Map<string, ScheduleGroup>();
  for (const key of dayKeys) {
    const day = days.find((item) => item.dia === key && item.activo);
    if (!day) continue;
    const turns = day.turnos?.length ? day.turnos.map((t) => ({ ...t })) : [emptyTurn()];
    const signature = JSON.stringify(turns.map(({ inicio, fin }) => [inicio, fin]));
    const group = groups.get(signature);
    if (group) group.days.push(key);
    else groups.set(signature, { days: [key], turns });
  }
  return groups.size ? [...groups.values()] : [emptyScheduleGroup()];
}

// UI groups are only a shortcut: drafts and the API keep the existing per-day shape.
export function expandWeeklySchedule(groups: ScheduleGroup[]): InventoryDiaHorario[] {
  return dayKeys.map((dia) => {
    const group = groups.find(({ days }) => days.includes(dia));
    return group
      ? {
          dia, activo: true,
          turnos: group.turns.map(({ inicio, fin }) => ({ inicio: inicio.trim(), fin: fin.trim() })),
        }
      : { dia, activo: false };
  });
}

interface Props {
  groups: ScheduleGroup[];
  onChange: (groups: ScheduleGroup[]) => void;
  errors: Record<string, string | undefined>;
  validateTurns: (label: string, turns: InventoryTurnoHorario[]) => string | null;
}

export function WeeklyScheduleFields({ groups, onChange, errors, validateTurns }: Props) {
  const allAssigned = dayKeys.every((day) => groups.some((g) => g.days.includes(day)));
  const update = (index: number, change: Partial<ScheduleGroup>) =>
    onChange(groups.map((group, i) => i === index ? { ...group, ...change } : group));

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-semibold text-ink-primary">Días y horarios de atención</p>
        <p className="text-xs text-ink-secondary">
          Marca los días que comparten horario. Agrega otro grupo si tienen horas distintas.
        </p>
      </div>
      {errors['operacion-dias'] && (
        <p role="alert" className="text-xs font-semibold text-status-error">{errors['operacion-dias']}</p>
      )}
      {groups.map((group, index) => {
        const name = 'Horario ' + (index + 1);
        const errorId = 'op-horario-error-' + index;
        const assignedElsewhere = (day: InventoryDiaSemana) =>
          groups.some((g, i) => i !== index && g.days.includes(day));
        const select = (days: InventoryDiaSemana[]) =>
          update(index, { days: dayKeys.filter((day) => days.includes(day) && !assignedElsewhere(day)) });
        const fullTurns = group.turns.every((turn) => turn.inicio && turn.fin);
        const error = errors['operacion-grupo-' + index] ||
          (group.days.length > 0 && fullTurns ? validateTurns(name, group.turns) : null);

        return (
          <fieldset key={index} className="min-w-0 space-y-3 rounded-xl border border-border-subtle bg-canvas p-3">
            <legend className="px-1 text-sm font-semibold text-ink-primary">{name}</legend>
            <div className="flex flex-wrap gap-2">
              {([{ name: 'Lunes a viernes', days: weekdays }, { name: 'Todos los días', days: dayKeys }]).map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  disabled={preset.days.some(assignedElsewhere)}
                  onClick={() => select([...group.days, ...preset.days])}
                  className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
                >{preset.name}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DAYS_OF_WEEK.map(({ key, label, short }) => {
                const locked = assignedElsewhere(key);
                return (
                  <label key={key} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2 text-sm text-ink-primary has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:disabled]:opacity-50">
                    <input
                      type="checkbox"
                      aria-label={label}
                      disabled={locked}
                      title={locked ? 'Asignado a otro horario' : label}
                      checked={group.days.includes(key)}
                      onChange={(e) => select(e.target.checked ? [...group.days, key] : group.days.filter((day) => day !== key))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span aria-hidden="true">{short}</span>
                  </label>
                );
              })}
            </div>
            {group.turns.map((turn, turnIndex) => (
              <div key={turnIndex} className="flex flex-wrap items-end gap-2">
                {(['inicio', 'fin'] as const).map((field) => {
                  const id = 'op-grupo-' + index + '-' + turnIndex + '-' + field;
                  return (
                    <div key={field}>
                      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-secondary">
                        Hora de {field} turno {turnIndex + 1}
                      </label>
                      <input
                        id={id}
                        type="time"
                        value={turn[field]}
                        onChange={(event) => update(index, {
                          turns: group.turns.map((t, j) => j === turnIndex ? { ...t, [field]: event.target.value } : t),
                        })}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : undefined}
                        className="min-h-11 rounded-xl border border-border-strong bg-surface px-2 text-base text-ink-primary md:text-sm"
                      />
                    </div>
                  );
                })}
                {group.turns.length > 1 && (
                  <button type="button" onClick={() => update(index, { turns: group.turns.filter((_, j) => j !== turnIndex) })}
                    aria-label={'Quitar turno ' + (turnIndex + 1)}
                    className="min-h-11 px-2 text-xs font-semibold text-status-error">Quitar turno</button>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => update(index, { turns: [...group.turns, emptyTurn()] })}
                className="min-h-11 px-2 text-xs font-semibold text-accent">Agregar turno</button>
              {groups.length > 1 && (
                <button type="button" onClick={() => onChange(groups.filter((_, i) => i !== index))}
                  className="min-h-11 px-2 text-xs font-semibold text-status-error">Quitar {name.toLowerCase()}</button>
              )}
            </div>
            {error && <p id={errorId} role="alert" className="text-xs font-semibold text-status-error">{error}</p>}
          </fieldset>
        );
      })}
      {allAssigned ? (
        <p className="text-xs text-ink-secondary">Para dar otro horario a un día, desmárcalo primero de su grupo.</p>
      ) : groups.every(({ days }) => days.length > 0) && (
        <button type="button" onClick={() => onChange([...groups, emptyScheduleGroup()])}
          className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold text-accent">
          Agregar horario distinto
        </button>
      )}
    </div>
  );
}
