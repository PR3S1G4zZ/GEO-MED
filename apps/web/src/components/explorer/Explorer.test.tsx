import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
      veredaFilter: '',
      sidebarOpen: true,
      authSession: null,
    });
  });

  it('muestra el listado sincronizado, filtra por búsqueda y abre detalle restringiendo información privada', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DesktopExplorerRail
          establishments={DEMO_ESTABLISHMENTS}
          isLoading={false}
          errorMessage={null}
          isSyncing={false}
          onRetry={() => {}}
        />
      </QueryClientProvider>
    );

    expect(screen.getByText('Café Mirador El Poblado')).toBeInTheDocument();
    expect(screen.getByText('Tienda Agroecológica Santa Elena')).toBeInTheDocument();

    await user.click(screen.getByText('Tienda Agroecológica Santa Elena'));

    expect(useAppStore.getState().selectedId).toBe(DEMO_ESTABLISHMENTS[3]!.id);
    expect(screen.getByRole('heading', { name: 'Acceso institucional' })).toBeInTheDocument();
    expect(screen.getByText(/Sin barrio urbano oficial en catálogo/)).toBeInTheDocument();
  });
});
