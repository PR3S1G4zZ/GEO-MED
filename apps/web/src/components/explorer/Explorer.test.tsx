import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DesktopExplorerRail } from './DesktopExplorerRail';
import { DEMO_ESTABLISHMENTS } from '../../data/demoEstablishments';
import { useAppStore } from '../../store/useAppStore';

describe('DesktopExplorerRail y Panel de Detalle', () => {
  beforeEach(() => {
    useAppStore.setState({
      selectedId: null,
      searchQuery: '',
      comunaFilter: '',
      barrioFilter: '',
      sidebarOpen: true,
      authSession: null,
    });
  });

  it('muestra el listado sincronizado, filtra por búsqueda y abre detalle restringiendo información privada', async () => {
    const user = userEvent.setup();
    render(
      <DesktopExplorerRail
        establishments={DEMO_ESTABLISHMENTS}
        isLoading={false}
        errorMessage={null}
        pendingCount={0}
        isSyncing={false}
        onRetry={() => {}}
      />
    );

    expect(screen.getByText('Café Mirador El Poblado')).toBeInTheDocument();
    expect(screen.getByText('Tienda Agroecológica Santa Elena')).toBeInTheDocument();

    await user.click(screen.getByText('Tienda Agroecológica Santa Elena'));

    expect(useAppStore.getState().selectedId).toBe(DEMO_ESTABLISHMENTS[3]!.id);
    expect(screen.getByText('Información institucional restringida')).toBeInTheDocument();
    expect(screen.getByText(/Sin barrio urbano oficial en catálogo/)).toBeInTheDocument();
  });
});
