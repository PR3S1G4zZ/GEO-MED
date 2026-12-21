import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminEvidenceGallery } from './AdminEvidenceGallery';
import { apiClient } from '../../services/apiClient';

const replacement = Object.assign(new Blob(['prepared jpg'], { type: 'image/jpeg' }), {
  arrayBuffer: async () => new ArrayBuffer(10),
});
vi.mock('../../utils/imageProcessing', () => ({
  processEstablishmentPhoto: vi.fn(async () => ({
    photoBlob: replacement,
    photoDataUrl: 'data:image/jpeg;base64,cHJlcGFyZWQ=',
  })),
}));
vi.mock('../../data/consentTerms', () => ({ sha256Hex: vi.fn(async () => 'checksum') }));

const photos = [
  { id: 'previous-cover', orden: 1 },
  { id: 'other-photo', orden: 2 },
] as Parameters<typeof AdminEvidenceGallery>[0]['photos'];

describe('AdminEvidenceGallery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'fetchPrivateInventoryPhoto').mockRejectedValue(new Error('Unneeded fixture'));
  });

  it('previsualiza el reemplazo y no sube el archivo hasta confirmar', async () => {
    const user = userEvent.setup();
    const upload = vi.spyOn(apiClient, 'uploadInventoryPhoto').mockResolvedValue({} as never);
    const refresh = vi.fn(async () => {});
    render(<AdminEvidenceGallery establishmentId="record" token="authorized" photos={photos} onPhotosUpdated={refresh} coverState={{ status: 'ready', src: 'blob:cover' }} />);
    await user.click(screen.getByRole('button', { name: 'Editar fotos' }));
    await user.upload(screen.getByLabelText('Reemplazar foto 1'), new File(['jpg'], 'casa.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('img', { name: 'Vista previa del reemplazo de la foto 1' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Foto 1' })).toHaveAttribute('src', 'blob:cover');
    expect(upload).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Guardar reemplazo' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(upload).toHaveBeenCalledExactlyOnceWith('record', expect.any(String), replacement, 'checksum', 'authorized', 'previous-cover');
    expect(screen.queryByRole('img', { name: 'Vista previa del reemplazo de la foto 1' })).not.toBeInTheDocument();
  });

  it('descarta la propuesta sin subir ni quitar la foto actual', async () => {
    const user = userEvent.setup();
    const upload = vi.spyOn(apiClient, 'uploadInventoryPhoto');
    render(<AdminEvidenceGallery establishmentId="record" token="authorized" photos={photos} onPhotosUpdated={vi.fn(async () => {})} coverState={{ status: 'ready', src: 'blob:cover' }} />);
    await user.click(screen.getByRole('button', { name: 'Editar fotos' }));
    await user.upload(screen.getByLabelText('Reemplazar foto 1'), new File(['jpg'], 'casa.jpg', { type: 'image/jpeg' }));
    await screen.findByRole('img', { name: 'Vista previa del reemplazo de la foto 1' });
    await user.click(screen.getByRole('button', { name: 'Descartar reemplazo' }));
    expect(upload).not.toHaveBeenCalled();
    expect(screen.queryByText('Guardar reemplazo')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Foto 1' })).toHaveAttribute('src', 'blob:cover');
  });
});
