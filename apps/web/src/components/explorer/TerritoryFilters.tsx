import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { useBoundaryData } from '../map/useTerritorialBoundaries';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';

const ALL_VALUE = '__all__';

interface TerritoryFiltersProps {
  comunaCodigo: string;
  barrioCodigo: string;
  onComunaChange: (codigo: string) => void;
  onBarrioChange: (codigo: string) => void;
  veredaCodigo?: string;
  onVeredaChange?: (codigo: string) => void;
  inventoryInVereda?: number;
  compact?: boolean;
}

export function TerritoryFilters({
  comunaCodigo,
  barrioCodigo,
  onComunaChange,
  onBarrioChange,
  veredaCodigo = '',
  onVeredaChange,
  inventoryInVereda,
  compact = false,
}: TerritoryFiltersProps) {
  const barrios = comunaCodigo ? getBarriosByComuna(comunaCodigo) : [];
  const selectedTerritorio = comunaCodigo ? getTerritorioByCodigo(comunaCodigo) : undefined;
  const isRural = selectedTerritorio?.tipo === 'corregimiento';
  const showVeredas = Boolean(isRural && onVeredaChange);
  const ruralData = useBoundaryData('barrios-veredas', showVeredas);
  const veredas = showVeredas
    ? (ruralData.data?.features ?? [])
      .filter(({ properties }) => properties.comunaCodigo === comunaCodigo)
      .map(({ properties }) => properties)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    : [];
  const disabled = !comunaCodigo || (showVeredas ? veredas.length === 0 : Boolean(isRural && !barrios.length));
  const allLabel = showVeredas ? 'Todas las veredas' : 'Todos los barrios';
  const areaLabel = showVeredas ? 'Vereda' : 'Barrio';
  const displayedCode = showVeredas ? veredaCodigo : barrioCodigo;
  const optionRows = showVeredas ? veredas : barrios;
  const selectLabel = !comunaCodigo
    ? 'Elige territorio primero'
    : showVeredas && ruralData.isLoading
      ? 'Cargando veredas…'
      : disabled
        ? showVeredas ? 'Veredas no disponibles' : 'Sin barrios oficiales'
        : allLabel;

  return (
    <div className={`grid gap-2 ${compact || showVeredas ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-secondary">
          Comuna o corregimiento
        </label>
        <Select.Root
          value={comunaCodigo || ALL_VALUE}
          onValueChange={(v) => onComunaChange(v === ALL_VALUE ? '' : v)}
        >
          <Select.Trigger
            aria-label="Filtrar por comuna o corregimiento"
            className="flex min-h-[42px] w-full items-center justify-between gap-2 overflow-hidden rounded-xl border border-border-strong bg-surface px-3 py-2 text-left text-sm text-ink-primary transition hover:border-brand-blue"
          >
            <span className="truncate">
              <Select.Value placeholder="Toda el área" />
            </span>
            <Select.Icon>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Content
              position="popper"
              sideOffset={4}
              collisionPadding={16}
              className="z-[2000] flex max-h-[min(16rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] min-w-[200px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
            >
              <Select.ScrollUpButton className="flex h-6 items-center justify-center border-b border-border-subtle bg-surface text-ink-secondary">
                <ChevronUp className="h-3.5 w-3.5" />
              </Select.ScrollUpButton>
              <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                <SelectItem value={ALL_VALUE}>Toda el área</SelectItem>
                {COMUNAS_CORREGIMIENTOS.map((t) => (
                  <SelectItem key={t.codigo} value={t.codigo}>
                    {t.codigo} · {t.nombre}
                  </SelectItem>
                ))}
              </Select.Viewport>
              <Select.ScrollDownButton className="flex h-6 items-center justify-center border-t border-border-subtle bg-surface text-ink-secondary">
                <ChevronDown className="h-3.5 w-3.5" />
              </Select.ScrollDownButton>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-secondary">
          {areaLabel}
        </label>
        <Select.Root
          value={displayedCode || (disabled ? '' : ALL_VALUE)}
          onValueChange={(v) => (showVeredas ? onVeredaChange : onBarrioChange)?.(v === ALL_VALUE ? '' : v)}
          disabled={disabled}
        >
          <Select.Trigger
            aria-label={'Filtrar por ' + areaLabel.toLowerCase()}
            className="flex min-h-[42px] w-full items-center justify-between gap-2 overflow-hidden rounded-xl border border-border-strong bg-surface px-3 py-2 text-left text-sm text-ink-primary transition hover:border-brand-blue disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted"
          >
            <span className="truncate">
              <Select.Value placeholder={selectLabel} />
            </span>
            <Select.Icon>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Content
              position="popper"
              sideOffset={4}
              collisionPadding={16}
              className="z-[2000] flex max-h-[min(16rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] min-w-[200px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
            >
              <Select.ScrollUpButton className="flex h-6 items-center justify-center border-b border-border-subtle bg-surface text-ink-secondary">
                <ChevronUp className="h-3.5 w-3.5" />
              </Select.ScrollUpButton>
              <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                <SelectItem value={ALL_VALUE}>{allLabel}</SelectItem>
                {optionRows.map((b) => (
                  <SelectItem key={b.codigo} value={b.codigo}>
                    {b.nombre}
                  </SelectItem>
                ))}
              </Select.Viewport>
              <Select.ScrollDownButton className="flex h-6 items-center justify-center border-t border-border-subtle bg-surface text-ink-secondary">
                <ChevronDown className="h-3.5 w-3.5" />
              </Select.ScrollDownButton>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
      </div>

      {showVeredas && ruralData.isError && (
        <button type="button" onClick={() => void ruralData.refetch()} className="col-span-full min-h-10 text-left text-xs font-semibold text-accent">
          No se pudieron cargar las veredas. Reintentar
        </button>
      )}
      {showVeredas && veredaCodigo && inventoryInVereda !== undefined && (
        <p role="status" className="col-span-full text-xs text-ink-secondary">
          {inventoryInVereda} {inventoryInVereda === 1 ? 'ficha de inventario en esta vereda' : 'fichas de inventario en esta vereda'}
        </p>
      )}
      {isRural && !showVeredas && !barrios.length && (
        <p className="col-span-full flex items-start gap-1.5 rounded-lg border border-border-subtle bg-muted px-2.5 py-2 text-xs text-ink-secondary">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <span>Para consultar veredas, usa los filtros del mapa.</span>
        </p>
      )}
    </div>
  );
}

function SelectItem({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <Select.Item
      value={value}
      className="relative flex cursor-pointer select-none items-center rounded-lg py-2 pl-8 pr-3 text-sm text-ink-primary outline-none data-[highlighted]:bg-accent-soft data-[highlighted]:text-accent"
    >
      <span className="absolute left-2 flex h-4 w-4 items-center justify-center">
        <Select.ItemIndicator>
          <Check className="h-3.5 w-3.5 text-accent" />
        </Select.ItemIndicator>
      </span>
      <Select.ItemText>{children}</Select.ItemText>
    </Select.Item>
  );
}
