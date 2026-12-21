import { describe, expect, it, vi } from 'vitest';
import { uploadRaw } from '../../api/client';
import { uploadFile } from './filesApi';

vi.mock('../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/client')>();
  return { ...actual, uploadRaw: vi.fn() };
});

describe('filesApi uploads', () => {
  it('uses PUT because the files endpoint does not accept POST raw bodies', async () => {
    const picked = { name: 'powrot_low.png' } as File;

    await uploadFile(4, picked);

    expect(uploadRaw).toHaveBeenCalledWith(
      '/files/resources/4/files/powrot_low.png',
      picked,
      undefined,
      'PUT',
    );
  });
});
