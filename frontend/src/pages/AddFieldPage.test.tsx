import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AddFieldPage } from './AddFieldPage';

vi.mock('../context/FarmContext', () => ({
  useFarm: () => ({ activeFarm: { farmId: 'farm-1', name: 'North Farm' } }),
}));

describe('AddFieldPage creation choices', () => {
  it('offers regular and Automatic IoT field creation without removing the existing field form', () => {
    const html = renderToStaticMarkup(<MemoryRouter><AddFieldPage /></MemoryRouter>);
    expect(html).toContain('Regular Field');
    expect(html).toContain('Automatic IoT Field');
    expect(html).toContain('Field / Zone Identifier');
    expect(html).toContain('Create Field Zone');
  });
});
